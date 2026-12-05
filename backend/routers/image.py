"""Routes for the Image Editor tab: upload, OCR text detection/editing, AI translate, filters, layers, export, and PDF conversion."""

from __future__ import annotations

import logging
import time
from typing import Any, Literal

from fastapi import APIRouter, File, Query, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field

from routers.files import _check_turnstile, _get_session_id, _get_store, _read_upload_limited
from services.ai import (
    AI_CONSENT_NOTICE,
    AINotConfiguredError,
    AIProviderError,
    UNCONFIGURED_MESSAGE,
)
from services.fonts import is_rtl_language, normalize_language, pick_font_for_language
from services.image_ops import (
    IMAGE_DISCLAIMER_TEXT,
    adjust_image,
    apply_image_layers,
    crop_image,
    detect_image_text_boxes,
    erase_and_render_text_boxes,
    export_image_format,
    filter_image,
    flip_image,
    image_to_pdf_bytes,
    apply_region_effect,
    remove_background_optional,
    resize_image,
    rotate_image,
    validate_and_ingest_image,
)
from services.pdf_ops import inspect_pdf_safe
from services.security import sign_download_params, verify_download_params

logger = logging.getLogger("pdf_studio.image")

router = APIRouter(prefix="/image", tags=["image"])


class NormalizedBoxModel(BaseModel):
    x: float = Field(..., ge=0.0, le=1.0)
    y: float = Field(..., ge=0.0, le=1.0)
    width: float = Field(..., gt=0.0, le=1.0)
    height: float = Field(..., gt=0.0, le=1.0)


class ImageOcrRequest(BaseModel):
    language: Literal["eng", "hin", "eng+hin"] = "eng+hin"


class ImageTextReplacementItem(BaseModel):
    bbox: NormalizedBoxModel
    new_text: str = Field(..., max_length=2000)
    font_id: str | None = Field(default="auto", max_length=64)
    color: str | None = Field(default="auto", max_length=32)
    align: Literal["left", "center", "right"] | None = None
    rtl: bool | None = None
    bold: bool = False


class ImageReplaceTextRequest(BaseModel):
    image_id: str = Field(..., min_length=32, max_length=128)
    replacements: list[ImageTextReplacementItem] = Field(..., min_length=1, max_length=100)


class ImageLayerItem(BaseModel):
    kind: Literal["text", "rect", "circle", "line", "arrow", "sticker"]
    x: float = Field(default=0.1, ge=-0.5, le=1.5)
    y: float = Field(default=0.1, ge=-0.5, le=1.5)
    width: float = Field(default=0.25, gt=0.0, le=2.0)
    height: float = Field(default=0.1, gt=0.0, le=2.0)
    rotation: float = Field(default=0.0, ge=-360.0, le=360.0)
    color: str | None = Field(default="#111827", max_length=32)
    fill_color: str | None = Field(default=None, max_length=32)
    stroke_width: float = Field(default=4.0, ge=1.0, le=40.0)
    points: list[float] | None = Field(default=None, max_length=8)
    # Text layer properties
    text: str | None = Field(default=None, max_length=2000)
    font_id: str | None = Field(default="noto-sans", max_length=64)
    font_size: float = Field(default=32.0, ge=8.0, le=260.0)
    bold: bool = False
    italic: bool = False
    outline_color: str | None = Field(default="#ffffff", max_length=32)
    outline_width: int = Field(default=0, ge=0, le=12)
    shadow: bool = False
    rtl: bool = False
    # Sticker properties
    sticker_id: str | None = Field(default="star", max_length=32)


class ImageApplyLayersRequest(BaseModel):
    image_id: str = Field(..., min_length=32, max_length=128)
    layers: list[ImageLayerItem] = Field(..., min_length=1, max_length=60)


class ImageCropRequest(BaseModel):
    image_id: str = Field(..., min_length=32, max_length=128)
    box: NormalizedBoxModel


class ImageRotateRequest(BaseModel):
    image_id: str = Field(..., min_length=32, max_length=128)
    angle: float = Field(..., ge=-360.0, le=360.0)


class ImageFlipRequest(BaseModel):
    image_id: str = Field(..., min_length=32, max_length=128)
    direction: Literal["horizontal", "vertical"]


class ImageResizeRequest(BaseModel):
    image_id: str = Field(..., min_length=32, max_length=128)
    width: int = Field(..., ge=1, le=4000)
    height: int = Field(..., ge=1, le=4000)


class ImageAdjustRequest(BaseModel):
    image_id: str = Field(..., min_length=32, max_length=128)
    brightness: float = Field(default=1.0, ge=0.1, le=3.0)
    contrast: float = Field(default=1.0, ge=0.1, le=3.0)
    saturation: float = Field(default=1.0, ge=0.0, le=3.0)


class ImageFilterRequest(BaseModel):
    image_id: str = Field(..., min_length=32, max_length=128)
    filter_name: Literal["none", "grayscale", "sepia", "invert", "sharpen", "soft_blur"]


class ImageRegionEffectRequest(BaseModel):
    image_id: str = Field(..., min_length=32, max_length=128)
    mode: Literal["blur", "pixelate"]
    box: NormalizedBoxModel
    strength: int = Field(default=14, ge=2, le=48)


class ImageRemoveBgRequest(BaseModel):
    image_id: str = Field(..., min_length=32, max_length=128)


class ImageTranslatePreviewRequest(BaseModel):
    target_language: str = Field(default="Hindi", min_length=2, max_length=64)
    ocr_language: Literal["eng", "hin", "eng+hin"] = "eng+hin"
    preserve_entities: bool = True
    turnstile_token: str | None = Field(default=None, max_length=4096)


class ImageTranslateApplyItem(BaseModel):
    bbox: NormalizedBoxModel
    translated_text: str = Field(..., max_length=2000)
    color: str | None = Field(default="auto", max_length=32)


class ImageTranslateApplyRequest(BaseModel):
    target_language: str = Field(default="Hindi", min_length=2, max_length=64)
    items: list[ImageTranslateApplyItem] = Field(..., min_length=1, max_length=100)


def _save_edited_image(
    request: Request,
    *,
    result: dict[str, Any],
    parent_id: str,
    op: str,
) -> dict[str, Any]:
    store = _get_store(request)
    rec = store.save_image(
        result["bytes"],
        ext=result["ext"],
        mime_type=result["mime_type"],
        width=result["width"],
        height=result["height"],
        mode=result["mode"],
        has_alpha=result["has_alpha"],
        parent_id=parent_id,
        op=op,
    )
    meta = rec.to_metadata()
    meta["disclaimer"] = IMAGE_DISCLAIMER_TEXT
    return meta


@router.post("/upload")
async def upload_image(
    request: Request,
    file: UploadFile = File(...),
) -> Any:
    """Validate and ingest a JPG/PNG/WebP image (max 5 MB, max 4000px) with EXIF stripped."""
    _check_turnstile(request)
    settings = request.app.state.settings
    raw_bytes = await _read_upload_limited(file, settings.max_image_upload_bytes)
    ingested = validate_and_ingest_image(
        raw_bytes,
        filename=file.filename or "upload.png",
        max_bytes=settings.max_image_upload_bytes,
        max_dim_px=settings.max_image_dimension_px,
    )
    store = _get_store(request)
    record = store.save_image(
        ingested["bytes"],
        ext=ingested["ext"],
        mime_type=ingested["mime_type"],
        width=ingested["width"],
        height=ingested["height"],
        mode=ingested["mode"],
        has_alpha=ingested["has_alpha"],
        op="upload",
    )
    logger.info(
        "Image uploaded: id=%s dims=%dx%d bytes=%d",
        record.image_id.split(".", 1)[0],
        record.width,
        record.height,
        record.size_bytes,
    )
    meta = record.to_metadata()
    meta["disclaimer"] = IMAGE_DISCLAIMER_TEXT
    return meta


@router.post("/delete_all")
async def delete_session_images_now(request: Request) -> Any:
    """Immediately delete all files/images belonging to the caller's session."""
    removed = _get_store(request).delete_session()
    return {"deleted": True, "removed_count": removed}


@router.get("/{image_id}/info")
async def get_image_info(image_id: str, request: Request) -> Any:
    rec = _get_store(request).get_image_record(image_id)
    meta = rec.to_metadata()
    meta["disclaimer"] = IMAGE_DISCLAIMER_TEXT
    return meta


@router.get("/{image_id}/view")
async def view_image(image_id: str, request: Request) -> Response:
    """Stream the active image version cleanly to the owning session's Konva canvas."""
    store = _get_store(request)
    rec = store.get_image_record(image_id)
    raw = store.read_image_bytes(image_id)
    return Response(
        content=raw,
        media_type=rec.mime_type,
        headers={"Cache-Control": "private, max-age=300"},
    )


@router.get("/{image_id}/download_url")
async def create_image_download_url(
    image_id: str,
    request: Request,
    format: Literal["png", "jpg", "webp"] = Query(default="png"),
    quality: int = Query(default=92, ge=50, le=100),
) -> Any:
    """Issue a short-lived HMAC-signed download URL for exporting PNG/JPG/WebP."""
    settings = request.app.state.settings
    _get_store(request).get_image_record(image_id)
    expires_at = int(time.time()) + settings.download_url_ttl_seconds
    sig = sign_download_params(image_id, expires_at, settings.session_secret)
    return {
        "url": f"/api/image/download/{image_id}?exp={expires_at}&sig={sig}&format={format}&quality={quality}",
        "expires_at": expires_at,
    }


@router.get("/download/{image_id}")
async def download_image(
    image_id: str,
    request: Request,
    format: Literal["png", "jpg", "webp"] = Query(default="png"),
    quality: int = Query(default=92, ge=50, le=100),
    exp: str | None = Query(default=None),
    sig: str | None = Query(default=None),
) -> Response:
    """Stream exported PNG/JPG/WebP after checking HMAC signature or session ownership."""
    settings = request.app.state.settings
    if exp is not None or sig is not None:
        verify_download_params(image_id, exp, sig, settings.session_secret)
        raw = request.app.state.store.read_image_bytes(image_id)
    else:
        raw = _get_store(request).read_image_bytes(image_id)

    payload, ext, mime = export_image_format(raw, fmt=format, quality=quality)
    short_id = image_id.split("-")[0]
    return Response(
        content=payload,
        media_type=mime,
        headers={
            "Content-Disposition": f'attachment; filename="pdf-studio-image-{short_id}.{ext}"',
            "Cache-Control": "no-store",
        },
    )


@router.post("/{image_id}/ocr")
async def detect_text_in_image(
    image_id: str,
    request: Request,
    payload: ImageOcrRequest | None = None,
) -> Any:
    """Detect text bounding boxes in image using isolated Tesseract eng+hin OCR."""
    req = payload or ImageOcrRequest()
    session_id = _get_session_id(request)
    concurrency = request.app.state.concurrency_tracker
    concurrency.acquire(session_id)
    try:
        raw = _get_store(request).read_image_bytes(image_id)
        res = detect_image_text_boxes(raw, language=req.language)
    finally:
        concurrency.release(session_id)

    logger.info("Image OCR complete: id=%s boxes=%d", image_id.split(".", 1)[0], len(res["boxes"]))
    return {
        "image_id": image_id,
        "language": res["language"],
        "boxes": res["boxes"],
        "full_text": res["full_text"],
        "disclaimer": IMAGE_DISCLAIMER_TEXT,
    }


@router.get("/{image_id}/extract_text")
async def extract_image_text(
    image_id: str,
    request: Request,
    language: Literal["eng", "hin", "eng+hin"] = Query(default="eng+hin"),
) -> Any:
    """Extract plain OCR text from an uploaded/edited image."""
    raw = _get_store(request).read_image_bytes(image_id)
    res = detect_image_text_boxes(raw, language=language)
    return {
        "image_id": image_id,
        "language": res["language"],
        "text": res["full_text"],
    }


@router.post("/edit/replace_text")
async def edit_replace_text(request: Request, payload: ImageReplaceTextRequest) -> Any:
    """Erase detected text boxes via OpenCV inpainting and render replacement Noto text."""
    raw = _get_store(request).read_image_bytes(payload.image_id)
    repls = [r.model_dump() for r in payload.replacements]
    result = erase_and_render_text_boxes(raw, repls)
    return _save_edited_image(request, result=result, parent_id=payload.image_id, op="replace_text")


@router.post("/edit/layers")
async def edit_apply_layers(request: Request, payload: ImageApplyLayersRequest) -> Any:
    """Composite added text layers, shapes, arrows, and stickers onto a new image version."""
    raw = _get_store(request).read_image_bytes(payload.image_id)
    layers = [layer.model_dump() for layer in payload.layers]
    result = apply_image_layers(raw, layers)
    return _save_edited_image(request, result=result, parent_id=payload.image_id, op="layers")


@router.post("/edit/crop")
async def edit_crop(request: Request, payload: ImageCropRequest) -> Any:
    raw = _get_store(request).read_image_bytes(payload.image_id)
    result = crop_image(raw, payload.box.model_dump())
    return _save_edited_image(request, result=result, parent_id=payload.image_id, op="crop")


@router.post("/edit/rotate")
async def edit_rotate(request: Request, payload: ImageRotateRequest) -> Any:
    raw = _get_store(request).read_image_bytes(payload.image_id)
    result = rotate_image(raw, payload.angle)
    return _save_edited_image(request, result=result, parent_id=payload.image_id, op="rotate")


@router.post("/edit/flip")
async def edit_flip(request: Request, payload: ImageFlipRequest) -> Any:
    raw = _get_store(request).read_image_bytes(payload.image_id)
    result = flip_image(raw, payload.direction)
    return _save_edited_image(request, result=result, parent_id=payload.image_id, op="flip")


@router.post("/edit/resize")
async def edit_resize(request: Request, payload: ImageResizeRequest) -> Any:
    settings = request.app.state.settings
    raw = _get_store(request).read_image_bytes(payload.image_id)
    result = resize_image(
        raw,
        width=payload.width,
        height=payload.height,
        max_dim_px=settings.max_image_dimension_px,
    )
    return _save_edited_image(request, result=result, parent_id=payload.image_id, op="resize")


@router.post("/edit/adjust")
async def edit_adjust(request: Request, payload: ImageAdjustRequest) -> Any:
    raw = _get_store(request).read_image_bytes(payload.image_id)
    result = adjust_image(
        raw,
        brightness=payload.brightness,
        contrast=payload.contrast,
        saturation=payload.saturation,
    )
    return _save_edited_image(request, result=result, parent_id=payload.image_id, op="adjust")


@router.post("/edit/filter")
async def edit_filter(request: Request, payload: ImageFilterRequest) -> Any:
    raw = _get_store(request).read_image_bytes(payload.image_id)
    result = filter_image(raw, payload.filter_name)
    return _save_edited_image(request, result=result, parent_id=payload.image_id, op="filter")


@router.post("/edit/region_effect")
async def edit_region_effect(request: Request, payload: ImageRegionEffectRequest) -> Any:
    raw = _get_store(request).read_image_bytes(payload.image_id)
    result = apply_region_effect(
        raw,
        mode=payload.mode,
        box=payload.box.model_dump(),
        strength=payload.strength,
    )
    return _save_edited_image(request, result=result, parent_id=payload.image_id, op=payload.mode)


@router.post("/edit/remove_bg")
async def edit_remove_bg(request: Request, payload: ImageRemoveBgRequest) -> Any:
    settings = request.app.state.settings
    session_id = _get_session_id(request)
    concurrency = request.app.state.concurrency_tracker
    concurrency.acquire(session_id)
    try:
        raw = _get_store(request).read_image_bytes(payload.image_id)
        result = remove_background_optional(raw, max_dim_px=settings.rembg_max_dimension_px)
    finally:
        concurrency.release(session_id)
    return _save_edited_image(request, result=result, parent_id=payload.image_id, op="remove_bg")


@router.post("/{image_id}/translate/preview")
async def preview_image_translation(
    image_id: str,
    request: Request,
    payload: ImageTranslatePreviewRequest,
) -> Any:
    """Detect text in image and preview Gemini translation with prompt-injection defense."""
    _check_turnstile(request, payload.turnstile_token)
    ai_provider = request.app.state.ai_provider
    if ai_provider is None or not ai_provider.is_configured():
        raise AINotConfiguredError(UNCONFIGURED_MESSAGE)

    session_id = _get_session_id(request)
    request.app.state.daily_quota.check_and_increment(session_id)
    concurrency = request.app.state.concurrency_tracker
    concurrency.acquire(session_id)
    try:
        raw = _get_store(request).read_image_bytes(image_id)
        ocr_res = detect_image_text_boxes(raw, language=payload.ocr_language)
        boxes = ocr_res.get("boxes", [])
        if not boxes:
            return {
                "image_id": image_id,
                "target_language": normalize_language(payload.target_language).name,
                "consent_notice": AI_CONSENT_NOTICE,
                "preview": [],
            }

        lang_spec = normalize_language(payload.target_language)
        ai_blocks = [{"block_id": b["box_id"], "text": b["text"]} for b in boxes]
        translated_map = ai_provider.translate_batch(
            ai_blocks,
            target_language=lang_spec.name,
            preserve_entities=payload.preserve_entities,
        )

        target_font = pick_font_for_language(lang_spec.name)
        target_rtl = is_rtl_language(lang_spec.name)
        preview_items = [
            {
                "box_id": b["box_id"],
                "original_text": b["text"],
                "translated_text": translated_map.get(b["box_id"], b["text"]),
                "bbox": b["bbox"],
                "color": b["color"],
                "font_id": target_font,
                "rtl": target_rtl,
            }
            for b in boxes
        ]
        return {
            "image_id": image_id,
            "target_language": lang_spec.name,
            "font_id": target_font,
            "rtl": target_rtl,
            "consent_notice": AI_CONSENT_NOTICE,
            "preview": preview_items,
        }
    except AIProviderError:
        raise
    finally:
        concurrency.release(session_id)


@router.post("/{image_id}/translate/apply")
async def apply_image_translation(
    image_id: str,
    request: Request,
    payload: ImageTranslateApplyRequest,
) -> Any:
    """Erase original text boxes and render translated target-script Noto text in place."""
    raw = _get_store(request).read_image_bytes(image_id)
    lang_spec = normalize_language(payload.target_language)
    font_id = pick_font_for_language(lang_spec.name)
    rtl = is_rtl_language(lang_spec.name)
    replacements = [
        {
            "bbox": item.bbox.model_dump(),
            "new_text": item.translated_text,
            "font_id": font_id,
            "color": item.color or "auto",
            "rtl": rtl,
            "align": "right" if rtl else "left",
        }
        for item in payload.items
    ]
    result = erase_and_render_text_boxes(raw, replacements)
    return _save_edited_image(request, result=result, parent_id=image_id, op="translate_image")


@router.post("/{image_id}/to_pdf")
async def convert_image_to_pdf(image_id: str, request: Request) -> Any:
    """Convert the current image version into a single-page PDF in the same user session."""
    store = _get_store(request)
    raw = store.read_image_bytes(image_id)
    pdf_bytes = image_to_pdf_bytes(raw)
    meta = inspect_pdf_safe(pdf_bytes)
    rec = store.save_pdf(
        pdf_bytes,
        page_count=meta["page_count"],
        pages=meta["pages"],
        is_scanned_hint=meta["is_scanned_hint"],
        forms_count=meta["forms_count"],
        is_encrypted=meta["is_encrypted"],
        op="image_to_pdf",
        converted_from="image",
    )
    return rec.to_metadata()
