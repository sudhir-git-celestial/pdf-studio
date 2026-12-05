"""Routes for Image Tools (Compress to Target Size, Resize/Crop; Convert & Batch in Part B)."""

from __future__ import annotations

import base64
import io
import logging
import re
import time
from typing import Any, Literal

from fastapi import APIRouter, File, Query, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field

from middleware import error_response
from routers.files import _check_turnstile, _get_session_id, _get_store, _read_upload_limited
from services.image_ops import (
    IMAGE_DISCLAIMER_TEXT,
    IMAGE_TOOLS_COMPRESS_PRESETS,
    ImageOperationError,
    ImageValidationError,
    _open_image,
    compress_to_target,
    compute_ssim_psnr,
    encode_image_bytes,
    image_to_pdf_bytes,
    transform_image_pipeline,
    validate_and_ingest_image_tool,
)
from services.pdf_ops import inspect_pdf_safe
from services.security import sign_download_params, verify_download_params

# Operational logger only: never log client filenames or raw image bytes.
logger = logging.getLogger("pdf_studio.image_tools")

router = APIRouter(prefix="/image-tools", tags=["image-tools"])


class CropBoxInput(BaseModel):
    x: float = Field(..., ge=0.0)
    y: float = Field(..., ge=0.0)
    width: float = Field(..., gt=0.0)
    height: float = Field(..., gt=0.0)


class ImageToolsTransformParams(BaseModel):
    crop_box: CropBoxInput | None = None
    crop_unit: Literal["norm", "px"] = "norm"
    rotate_deg: float = Field(default=0.0, ge=-360.0, le=360.0)
    straighten_deg: float = Field(default=0.0, ge=-45.0, le=45.0)
    flip_h: bool = False
    flip_v: bool = False
    resize_mode: Literal["none", "exact", "percent", "longest_side", "shortest_side"] = "none"
    resize_width: int | None = Field(default=None, ge=1, le=20000)
    resize_height: int | None = Field(default=None, ge=1, le=20000)
    resize_percent: float | None = Field(default=None, ge=1.0, le=500.0)
    longest_side: int | None = Field(default=None, ge=1, le=20000)
    shortest_side: int | None = Field(default=None, ge=1, le=20000)
    lock_aspect: bool = True
    fit_mode: Literal["contain", "cover", "stretch"] = "stretch"
    bg_color: str = Field(default="#ffffff", max_length=32)
    resample: Literal["lanczos", "bicubic", "bilinear", "nearest"] = "lanczos"
    sharpen: float = Field(default=0.0, ge=0.0, le=2.5)
    dpi: int | None = Field(default=None, ge=36, le=2400)


class ImageToolsCompressParams(BaseModel):
    mode: Literal["target", "quality", "preset", "lossless"] = "target"
    min_bytes: int | None = Field(default=None, ge=1024, le=20 * 1024 * 1024)
    max_bytes: int | None = Field(default=None, ge=5 * 1024, le=20 * 1024 * 1024)
    quality: int = Field(default=82, ge=1, le=100)
    preset: Literal["web", "email", "whatsapp", "print", "thumbnail"] | None = None
    min_quality: int = Field(default=30, ge=1, le=80)
    subsampling: Literal["4:2:0", "4:2:2", "4:4:4"] = "4:2:0"
    progressive: bool = True
    optimize: bool = True
    strip_exif: bool = True
    max_longest_side: int | None = Field(default=None, ge=32, le=20000)
    png_dither: bool = True
    oxipng_optimize: bool = True
    pad_to_min: bool = False
    output_format: Literal["auto", "jpg", "jpeg", "png", "webp", "avif", "bmp", "tiff", "gif"] = "auto"


class ImageToolsProcessRequest(BaseModel):
    image_id: str = Field(..., min_length=32, max_length=128)
    transform: ImageToolsTransformParams = Field(default_factory=ImageToolsTransformParams)
    compress: ImageToolsCompressParams = Field(default_factory=ImageToolsCompressParams)
    apply_compress: bool = True
    apply_transform: bool = True


class ImageToolsSingleRefRequest(BaseModel):
    image_id: str = Field(..., min_length=32, max_length=128)


def _sanitize_download_filename(raw_name: str | None, ext: str) -> str:
    safe_ext = re.sub(r"[^a-z0-9]", "", ext.lower()) or "jpg"
    base = (raw_name or "image").replace("\\", "/").rsplit("/", 1)[-1]
    base = re.sub(r"\.[^.]+$", "", base)
    base = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._-") or "image"
    return f"{base[:64]}.{safe_ext}"


def _pick_output_format(record_ext: str, req_fmt: str) -> str:
    if req_fmt and req_fmt != "auto":
        return req_fmt
    ext = (record_ext or "jpg").lower()
    if ext in ("jpg", "jpeg", "png", "webp", "avif", "bmp", "tiff", "gif"):
        return ext
    return "jpg"


def _run_image_tools_pipeline(
    src_bytes: bytes,
    src_ext: str,
    src_format: str,
    req: ImageToolsProcessRequest,
    *,
    preview_only: bool = False,
) -> dict[str, Any]:
    with _open_image(src_bytes) as opened:
        orig_w, orig_h = opened.size
        work_img = opened.copy()

    t = req.transform
    c = req.compress
    preset_cfg = IMAGE_TOOLS_COMPRESS_PRESETS.get(c.preset or "", {}) if (req.apply_compress and c.mode == "preset") else {}
    max_longest = c.max_longest_side or preset_cfg.get("max_longest_side")
    if preview_only:
        cap_preview = 1000
        if max_longest is None or max_longest > cap_preview:
            max_longest = cap_preview

    warnings: list[str] = []
    transform_meta: dict[str, Any] = {
        "input_width": orig_w,
        "input_height": orig_h,
        "output_width": orig_w,
        "output_height": orig_h,
        "upscaled": False,
        "warnings": [],
    }
    if req.apply_transform or max_longest is not None:
        work_img, transform_meta = transform_image_pipeline(
            work_img,
            crop_box=t.crop_box.model_dump() if (req.apply_transform and t.crop_box is not None) else None,
            crop_unit=t.crop_unit,
            rotate_deg=t.rotate_deg if req.apply_transform else 0.0,
            straighten_deg=t.straighten_deg if req.apply_transform else 0.0,
            flip_h=t.flip_h if req.apply_transform else False,
            flip_v=t.flip_v if req.apply_transform else False,
            resize_mode=t.resize_mode if (req.apply_transform and t.resize_mode != "none") else None,
            resize_width=t.resize_width,
            resize_height=t.resize_height,
            resize_percent=t.resize_percent,
            longest_side=t.longest_side,
            shortest_side=t.shortest_side,
            lock_aspect=t.lock_aspect,
            fit_mode=t.fit_mode,
            bg_color=t.bg_color,
            resample=t.resample,
            sharpen=t.sharpen if req.apply_transform else 0.0,
            max_longest_side=max_longest,
        )
        warnings.extend(transform_meta.get("warnings", []))

    out_fmt = _pick_output_format(src_ext, c.output_format)

    if req.apply_compress and c.mode == "target" and c.max_bytes is not None:
        comp_res = compress_to_target(
            work_img,
            min_bytes=c.min_bytes,
            max_bytes=c.max_bytes,
            format=out_fmt,
            options={
                "source_format": src_format,
                "min_quality": c.min_quality,
                "subsampling": c.subsampling,
                "progressive": c.progressive,
                "optimize": c.optimize,
                "strip_exif": c.strip_exif,
                "bg_color": t.bg_color,
                "png_dither": c.png_dither,
                "oxipng_optimize": c.oxipng_optimize,
                "pad_to_min": c.pad_to_min,
                "dpi": t.dpi,
            },
        )
        out_bytes = comp_res["bytes"]
        out_ext = comp_res["ext"]
        out_mime = comp_res["mime_type"]
        final_w = comp_res["width"]
        final_h = comp_res["height"]
        quality_used = comp_res["quality_used"]
        ssim_val = comp_res["ssim"]
        psnr_val = comp_res["psnr"]
        blur_warning = comp_res["blur_warning"]
        suggest_lossy = comp_res["suggest_lossy_format"]
        target_met = comp_res["target_met"]
        padded_to_min = comp_res["padded_to_min"]
        note = comp_res["note"]
        warnings.extend(comp_res["warnings"])
    else:
        quality_used = int(preset_cfg.get("quality", c.quality if req.apply_compress else 92))
        subsampling_used = str(preset_cfg.get("subsampling", c.subsampling))
        progressive_used = bool(preset_cfg.get("progressive", c.progressive))
        is_lossless_png = req.apply_compress and c.mode == "lossless"
        if is_lossless_png:
            out_fmt = "png"
        out_bytes, out_ext, out_mime = encode_image_bytes(
            work_img,
            out_fmt,
            quality=quality_used,
            subsampling=subsampling_used,
            progressive=progressive_used,
            optimize=True,
            bg_color=t.bg_color,
            dpi=t.dpi,
            oxipng_optimize=bool(is_lossless_png or c.oxipng_optimize),
        )
        final_w, final_h = work_img.size
        decoded = _open_image(out_bytes)
        ssim_val, psnr_val = compute_ssim_psnr(work_img, decoded)
        blur_warning = ssim_val < 0.85
        if blur_warning:
            warnings.append("Image will look soft or blurry")
        suggest_lossy = None
        target_met = True
        padded_to_min = False
        note = f"Processed {final_w}x{final_h} {out_ext.upper()} ({round(len(out_bytes) / 1024, 1):g} KB, quality {quality_used})."

    saved_pct = round(max(-999.0, ((len(src_bytes) - len(out_bytes)) / max(1, len(src_bytes))) * 100.0), 1)

    return {
        "bytes": out_bytes,
        "ext": out_ext,
        "mime_type": out_mime,
        "original_width": orig_w,
        "original_height": orig_h,
        "width": final_w,
        "height": final_h,
        "original_size_bytes": len(src_bytes),
        "size_bytes": len(out_bytes),
        "saved_percent": saved_pct,
        "quality_used": quality_used,
        "ssim": ssim_val,
        "psnr": psnr_val,
        "upscaled": bool(transform_meta.get("upscaled", False)),
        "blur_warning": blur_warning,
        "suggest_lossy_format": suggest_lossy,
        "target_met": target_met,
        "padded_to_min": padded_to_min,
        "warnings": list(dict.fromkeys(warnings)),
        "note": note,
    }


@router.get("/info")
async def image_tools_info(request: Request) -> dict[str, Any]:
    settings = request.app.state.settings
    return {
        "max_file_size_bytes": settings.max_image_tools_file_bytes,
        "max_pixels": settings.max_image_tools_pixels,
        "retention_mode": settings.image_tools_retention_mode,
        "supported_inputs": ["jpg", "jpeg", "png", "webp", "bmp", "tiff", "gif", "heic", "heif", "avif", "ico"],
        "supported_outputs": ["jpg", "jpeg", "png", "webp", "bmp", "tiff", "gif", "ico", "avif", "pdf"],
        "disclaimer": IMAGE_DISCLAIMER_TEXT,
    }


@router.post("/upload")
async def upload_image_tools_files(
    request: Request,
    files: list[UploadFile] = File(...),
    keep_exif: bool = Query(default=False),
    keep_animation: bool = Query(default=False),
    keep_until_deleted: bool = Query(default=False),
) -> dict[str, Any]:
    """Upload one or more images (up to 25 MB / 50 MP each), validate magic bytes, and store under UUID."""
    _check_turnstile(request)
    if not files or len(files) > 100:
        raise ImageValidationError("Please upload between 1 and 100 images.", code="INVALID_BATCH_COUNT")

    settings = request.app.state.settings
    store = _get_store(request)
    sid = _get_session_id(request)
    allow_no_expire = (not settings.is_production) and (
        keep_until_deleted or settings.image_tools_retention_mode == "until_deleted"
    )

    uploaded_items: list[dict[str, Any]] = []
    for f in files:
        raw = await _read_upload_limited(f, settings.max_image_tools_file_bytes)
        ingested = validate_and_ingest_image_tool(
            raw,
            f.filename or "image.png",
            max_bytes=settings.max_image_tools_file_bytes,
            max_pixels=settings.max_image_tools_pixels,
            keep_exif=keep_exif,
            keep_animation=keep_animation,
        )
        record = store.raw.save_image(
            ingested["bytes"],
            ext=ingested["ext"],
            mime_type=ingested["mime_type"],
            width=ingested["width"],
            height=ingested["height"],
            mode=ingested["mode"],
            has_alpha=ingested["has_alpha"],
            op="image_tools_upload",
            owner_session_id=sid,
            no_expire=allow_no_expire,
            extra={
                "source_format": ingested["source_format"],
                "is_animated": ingested["is_animated"],
                "frame_count": ingested["frame_count"],
                "original_size_bytes": ingested["original_size_bytes"],
                "display_name": _sanitize_download_filename(f.filename, ingested["ext"]),
            },
        )
        uploaded_items.append(record.to_metadata())

    logger.info("Image Tools uploaded %d image(s).", len(uploaded_items))
    return {"items": uploaded_items, "disclaimer": IMAGE_DISCLAIMER_TEXT}


@router.post("/preview")
async def preview_image_tools(request: Request, payload: ImageToolsProcessRequest) -> dict[str, Any]:
    """Generate a fast reduced-resolution preview + exact telemetry for before/after comparison."""
    store = _get_store(request)
    rec = store.get_image_record(payload.image_id)
    src_bytes = store.read_image_bytes(payload.image_id)
    src_fmt = str(rec.extra.get("source_format") or rec.ext)

    # Compute fast reduced-res preview image + accurate full-res target/size telemetry when in target mode
    preview_res = _run_image_tools_pipeline(src_bytes, rec.ext, src_fmt, payload, preview_only=True)
    preview_b64 = base64.b64encode(preview_res["bytes"]).decode("ascii")

    if payload.apply_compress and payload.compress.mode == "target" and payload.compress.max_bytes is not None:
        full_res = _run_image_tools_pipeline(src_bytes, rec.ext, src_fmt, payload, preview_only=False)
        metrics_src = full_res
    else:
        metrics_src = preview_res

    return {
        "preview_data_url": f"data:{preview_res['mime_type']};base64,{preview_b64}",
        "original_width": rec.width,
        "original_height": rec.height,
        "width": metrics_src["width"],
        "height": metrics_src["height"],
        "original_size_bytes": metrics_src["original_size_bytes"],
        "size_bytes": metrics_src["size_bytes"],
        "saved_percent": metrics_src["saved_percent"],
        "quality_used": metrics_src["quality_used"],
        "ssim": metrics_src["ssim"],
        "psnr": metrics_src["psnr"],
        "upscaled": metrics_src["upscaled"],
        "blur_warning": metrics_src["blur_warning"],
        "suggest_lossy_format": metrics_src["suggest_lossy_format"],
        "target_met": metrics_src["target_met"],
        "padded_to_min": metrics_src["padded_to_min"],
        "warnings": metrics_src["warnings"],
        "note": metrics_src["note"],
        "ext": metrics_src["ext"],
    }


@router.post("/process")
async def process_image_tools(request: Request, payload: ImageToolsProcessRequest) -> dict[str, Any]:
    """Execute full-resolution transform & compression and persist a new UUID output version."""
    settings = request.app.state.settings
    store = _get_store(request)
    sid = _get_session_id(request)
    rec = store.get_image_record(payload.image_id)
    src_bytes = store.read_image_bytes(payload.image_id)
    src_fmt = str(rec.extra.get("source_format") or rec.ext)

    res = _run_image_tools_pipeline(src_bytes, rec.ext, src_fmt, payload, preview_only=False)
    base_display = str(rec.extra.get("display_name") or "image")
    out_rec = store.raw.save_image(
        res["bytes"],
        ext=res["ext"],
        mime_type=res["mime_type"],
        width=res["width"],
        height=res["height"],
        mode=rec.mode,
        has_alpha=rec.has_alpha,
        parent_id=rec.image_id,
        op="image_tools_process",
        owner_session_id=sid,
        no_expire=rec.no_expire,
        extra={
            "source_format": res["ext"],
            "original_size_bytes": rec.extra.get("original_size_bytes", len(src_bytes)),
            "display_name": _sanitize_download_filename(base_display, res["ext"]),
            "quality_used": res["quality_used"],
            "ssim": res["ssim"],
            "psnr": res["psnr"],
            "saved_percent": res["saved_percent"],
            "note": res["note"],
            "warnings": res["warnings"],
        },
    )
    meta = out_rec.to_metadata()
    meta.update(
        {
            "original_width": res["original_width"],
            "original_height": res["original_height"],
            "original_size_bytes": res["original_size_bytes"],
            "saved_percent": res["saved_percent"],
            "quality_used": res["quality_used"],
            "ssim": res["ssim"],
            "psnr": res["psnr"],
            "upscaled": res["upscaled"],
            "blur_warning": res["blur_warning"],
            "suggest_lossy_format": res["suggest_lossy_format"],
            "target_met": res["target_met"],
            "padded_to_min": res["padded_to_min"],
            "warnings": res["warnings"],
            "note": res["note"],
            "download_url": f"/api/image-tools/download/{out_rec.image_id}",
        }
    )
    if settings.session_secret:
        exp = int(time.time()) + int(settings.download_url_ttl_seconds)
        sig = sign_download_params(
            out_rec.image_id,
            exp,
            settings.session_secret,
        )
        meta["signed_download_url"] = f"/api/image-tools/download/{out_rec.image_id}?exp={exp}&sig={sig}"
    return meta


@router.get("/download/{image_id}")
async def download_image_tools_file(
    request: Request,
    image_id: str,
    inline: bool = Query(default=False),
    name: str | None = Query(default=None),
    exp: int | None = Query(default=None),
    sig: str | None = Query(default=None),
) -> Response:
    """Download or inline-preview an Image Tools file (enforces session ownership or signed URL)."""
    settings = request.app.state.settings
    store = _get_store(request)
    if exp is not None or sig is not None:
        verify_download_params(
            image_id,
            str(exp) if exp is not None else None,
            sig,
            settings.session_secret,
        )
        rec = store.raw.get_image_record(image_id, session_id=None)
        img_bytes = store.raw.read_image_bytes(image_id, session_id=None)
    else:
        rec = store.get_image_record(image_id)
        img_bytes = store.read_image_bytes(image_id)

    fname = _sanitize_download_filename(name or str(rec.extra.get("display_name") or "output"), rec.ext)
    disp = "inline" if inline else "attachment"
    return Response(
        content=img_bytes,
        media_type=rec.mime_type,
        headers={"Content-Disposition": f'{disp}; filename="{fname}"'},
    )


@router.delete("/file/{image_id}")
async def delete_image_tools_file(request: Request, image_id: str) -> dict[str, Any]:
    """Immediately delete a single Image Tools file owned by the current session."""
    deleted = _get_store(request).delete_image(image_id)
    if not deleted:
        raise ImageValidationError("Image not found or already deleted.", code="FILE_NOT_FOUND")
    return {"deleted": True, "image_id": image_id}


@router.post("/to_pdf")
async def image_tools_to_pdf(request: Request, payload: ImageToolsSingleRefRequest) -> dict[str, Any]:
    """Send an active Image Tools file directly into the PDF Editor session store."""
    store = _get_store(request)
    rec = store.get_image_record(payload.image_id)
    img_bytes = store.read_image_bytes(payload.image_id)
    pdf_bytes = image_to_pdf_bytes(img_bytes)
    info = inspect_pdf_safe(pdf_bytes)
    pdf_rec = store.save_pdf(
        pdf_bytes,
        page_count=info["page_count"],
        pages=info["pages"],
        is_scanned_hint=info["is_scanned_hint"],
        forms_count=info["forms_count"],
        is_encrypted=info["is_encrypted"],
        op="from_image_tools",
        converted_from=rec.ext,
    )
    return pdf_rec.to_metadata()


@router.post("/to_image_studio")
async def image_tools_to_image_studio(request: Request, payload: ImageToolsSingleRefRequest) -> dict[str, Any]:
    """Hand off an Image Tools image to the Image Studio editor (auto-fitting within 4000px if needed)."""
    settings = request.app.state.settings
    store = _get_store(request)
    sid = _get_session_id(request)
    rec = store.get_image_record(payload.image_id)
    src_bytes = store.read_image_bytes(payload.image_id)
    with _open_image(src_bytes) as opened:
        work = opened
        if max(work.size) > settings.max_image_dimension_px:
            work, _ = transform_image_pipeline(work, max_longest_side=settings.max_image_dimension_px)
        clean_bytes, ext, mime = encode_image_bytes(work, "png", optimize=True)
        studio_rec = store.raw.save_image(
            clean_bytes,
            ext=ext,
            mime_type=mime,
            width=work.width,
            height=work.height,
            mode="RGBA" if "A" in work.getbands() else "RGB",
            has_alpha="A" in work.getbands(),
            parent_id=rec.image_id,
            op="from_image_tools",
            owner_session_id=sid,
        )
        return studio_rec.to_metadata()


# Part B endpoints (Convert + Batch) reserved cleanly
@router.post("/batch")
async def image_tools_batch_placeholder():
    return error_response(501, "COMING_SOON", "Batch processing will be implemented in Part B.")


@router.get("/job/{job_id}")
async def image_tools_job_placeholder(job_id: str):
    return error_response(501, "COMING_SOON", "Batch job status will be implemented in Part B.")


@router.get("/download-zip/{job_id}")
async def image_tools_zip_placeholder(job_id: str):
    return error_response(501, "COMING_SOON", "Batch ZIP download will be implemented in Part B.")
