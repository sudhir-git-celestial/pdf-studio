"""Routes for uploading, editing (versioned), inspecting, and downloading PDFs."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, File, Query, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field

from middleware import error_response
from services.pdf_ops import (
    PdfOperationError,
    PdfValidationError,
    add_annotation,
    add_bates_stamp,
    add_blank_page,
    add_embedded_file,
    add_form_field,
    add_header_footer,
    add_image_watermark,
    add_link,
    add_page_numbers,
    add_text_watermark,
    add_textbox,
    apply_nup_layout,
    compare_pdfs_text,
    count_form_fields,
    crop_pages,
    decrypt_pdf,
    delete_annotation,
    delete_image_by_xref,
    delete_link,
    delete_pages,
    duplicate_page,
    edit_text_block,
    encrypt_pdf,
    export_pages_as_images,
    export_tables_csv,
    export_tables_xlsx,
    extract_all_images_zip,
    extract_embedded_file,
    extract_tables,
    extract_text_by_format,
    fill_form_fields,
    flatten_forms,
    get_image_preview,
    get_page_labels,
    get_pdf_metadata,
    get_text_blocks,
    get_toc_entries,
    ingest_upload,
    insert_image_on_page,
    insert_pages_from_pdf,
    inspect_pdf_safe,
    list_annotations,
    list_embedded_files,
    list_form_fields,
    list_images,
    list_links,
    list_ocg_layers,
    markup_to_pdf,
    merge_pdfs,
    optimize_pdf,
    parse_page_ranges,
    redact_pdf,
    reorder_pages,
    replace_image_by_xref,
    rotate_pages,
    scrub_pdf,
    search_and_replace_text,
    set_page_labels,
    set_pdf_metadata,
    set_toc_entries,
    split_pdf_by_range,
    toggle_ocg_layer,
    update_annotation,
    update_link,
    validate_image_asset,
)
from services.store import FileNotFoundInStoreError, InvalidFileIdError, TempFileStore

router = APIRouter()


class CropBox(BaseModel):
    x: float
    y: float
    width: float
    height: float


class EditRequest(BaseModel):
    file_id: str
    # add_blank
    index: int | None = None
    width: float | None = None
    height: float | None = None
    # delete / rotate / crop
    pages: list[int] | None = None
    # duplicate
    page: int | None = None
    insert_at: int | None = None
    # reorder
    order: list[int] | None = None
    # rotate
    angle: int | None = None
    # crop
    box: CropBox | None = None
    # merge
    other_file_ids: list[str] | None = None
    # split
    range: str | None = None
    # insert
    source_file_id: str | None = None
    at_page: int | None = None
    source_pages: list[int] | None = Field(default=None)
    # search_replace
    search_text: str | None = None
    replace_text: str | None = None
    case_sensitive: bool = False
    # add_textbox / edit_text_block
    text: str | None = None
    new_text: str | None = None
    font: str | None = None
    size: float | None = None
    color: str | None = None
    align: str | None = None
    # images
    asset_id: str | None = None
    xref: int | None = None
    # annotations & watermarks
    annot_type: str | None = None
    content: str | None = None
    fill_color: str | None = None
    opacity: float | None = None
    points: list[list[float]] | None = None
    strokes: list[list[list[float]]] | None = None
    stamp_name: str | None = None
    scale: float | None = None
    # pages extras
    position: str | None = None
    format: str | None = None
    start_number: int | None = None
    digits: int | None = None
    prefix: str | None = None
    header_left: str | None = None
    header_center: str | None = None
    header_right: str | None = None
    footer_left: str | None = None
    footer_center: str | None = None
    footer_right: str | None = None
    labels: list[dict[str, Any]] | None = None
    cols: int | None = None
    rows: int | None = None
    landscape: bool | None = None
    # forms
    values: dict[str, Any] | None = None
    field_name: str | None = None
    field_type: str | None = None
    options: list[str] | None = None
    default_value: str | None = None
    # links & toc
    kind: str | None = None
    uri: str | None = None
    target_page: int | None = None
    entries: list[dict[str, Any]] | None = None
    # security
    user_pw: str | None = None
    owner_pw: str | None = None
    password: str | None = None
    allow_print: bool = True
    allow_copy: bool = True
    allow_modify: bool = True
    allow_annotate: bool = True
    reset_fields: bool = False
    metadata: dict[str, str] | None = None
    xmp: str | None = None
    # optimize
    subset_fonts: bool = True
    clean_contents: bool = True
    remove_embedded_files: bool = False
    use_ez_save: bool = True
    # more (embedded, layers)
    desc: str | None = None
    number: int | None = None
    visible: bool | None = None


class MarkupConvertRequest(BaseModel):
    content: str
    mode: str = "markdown"


class CompareRequest(BaseModel):
    file_id_a: str
    file_id_b: str


class OcrStartRequest(BaseModel):
    file_id: str
    language: str = "eng"
    output_mode: str = "searchable_pdf"
    dpi: int = 250
    page_range: str | None = None


def _get_store(request: Request) -> TempFileStore:
    return request.app.state.store


async def _read_upload_limited(upload: UploadFile, max_bytes: int) -> bytes:
    """Read upload stream up to max_bytes + 1 without buffering huge payloads."""
    chunks: list[bytes] = []
    total = 0
    chunk_size = 256 * 1024
    while True:
        chunk = await upload.read(chunk_size)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            limit_mb = max_bytes // (1024 * 1024)
            raise PdfValidationError(
                f"File exceeds maximum allowed size of {limit_mb} MB.",
                code="FILE_TOO_LARGE",
            )
        chunks.append(chunk)
    return b"".join(chunks)


@router.post("/upload")
async def upload_file(
    request: Request,
    file: UploadFile = File(...),
    allow_encrypted: bool = Query(default=False),
) -> Any:
    """Validate (size, magic bytes, fitz open) or convert supported file, and store by UUID."""
    settings = request.app.state.settings
    store = _get_store(request)

    raw_bytes = await _read_upload_limited(file, settings.max_file_size_bytes)
    pdf_bytes, converted_from = ingest_upload(
        raw_bytes,
        file.filename,
        settings.max_file_size_bytes,
        allow_encrypted=allow_encrypted,
    )
    info = inspect_pdf_safe(pdf_bytes)
    record = store.save_pdf(
        pdf_bytes,
        page_count=info["page_count"],
        pages=info["pages"],
        is_scanned_hint=info["is_scanned_hint"],
        forms_count=info["forms_count"],
        is_encrypted=info["is_encrypted"],
        op="upload",
        converted_from=converted_from,
    )
    return record.to_metadata()


@router.post("/upload_asset")
async def upload_asset(request: Request, file: UploadFile = File(...)) -> Any:
    """Validate and store a temporary image asset by UUID (used for insert/replace image)."""
    settings = request.app.state.settings
    store = _get_store(request)
    raw_bytes = await _read_upload_limited(file, settings.max_file_size_bytes)
    img_bytes, ext = validate_image_asset(raw_bytes, file.filename, settings.max_file_size_bytes)
    asset = store.save_asset(img_bytes, ext, original_name=file.filename)
    return {
        "asset_id": asset.asset_id,
        "ext": asset.ext,
        "size_bytes": asset.size_bytes,
    }


@router.post("/upload_raw_asset")
async def upload_raw_asset(request: Request, file: UploadFile = File(...)) -> Any:
    """Store a generic file attachment asset (<= 15 MB) under a UUID."""
    settings = request.app.state.settings
    store = _get_store(request)
    raw_bytes = await _read_upload_limited(file, settings.max_file_size_bytes)
    if not raw_bytes:
        raise PdfValidationError("Uploaded attachment is empty.", code="EMPTY_FILE")
    from pathlib import Path

    ext = Path(file.filename or "attachment.bin").suffix.lower().lstrip(".") or "bin"
    asset = store.save_asset(raw_bytes, ext, original_name=file.filename)
    return {
        "asset_id": asset.asset_id,
        "ext": asset.ext,
        "size_bytes": asset.size_bytes,
        "original_name": asset.original_name,
    }


@router.post("/edit/{op}")
async def edit_pdf(op: str, payload: EditRequest, request: Request) -> Any:
    """Apply a page/document operation and emit a new immutable UUID version."""
    store = _get_store(request)
    source_bytes = store.read_bytes(payload.file_id)

    if op == "add_blank":
        result_bytes = add_blank_page(
            source_bytes,
            index=payload.index,
            width=payload.width,
            height=payload.height,
        )
    elif op == "delete":
        if payload.pages is None:
            raise PdfOperationError("Field 'pages' is required for delete.")
        result_bytes = delete_pages(source_bytes, payload.pages)
    elif op == "duplicate":
        if payload.page is None:
            raise PdfOperationError("Field 'page' is required for duplicate.")
        result_bytes = duplicate_page(
            source_bytes,
            page=payload.page,
            insert_at=payload.insert_at,
        )
    elif op == "reorder":
        if payload.order is None:
            raise PdfOperationError("Field 'order' is required for reorder.")
        result_bytes = reorder_pages(source_bytes, payload.order)
    elif op == "rotate":
        if payload.pages is None or payload.angle is None:
            raise PdfOperationError("Fields 'pages' and 'angle' are required for rotate.")
        result_bytes = rotate_pages(source_bytes, payload.pages, payload.angle)
    elif op == "crop":
        if payload.pages is None or payload.box is None:
            raise PdfOperationError("Fields 'pages' and 'box' are required for crop.")
        result_bytes = crop_pages(source_bytes, payload.pages, payload.box.model_dump())
    elif op == "merge":
        if not payload.other_file_ids:
            raise PdfOperationError("Field 'other_file_ids' is required for merge.")
        all_pdfs = [source_bytes] + [
            store.read_bytes(other_id) for other_id in payload.other_file_ids
        ]
        result_bytes = merge_pdfs(all_pdfs)
    elif op == "split":
        if not payload.range:
            raise PdfOperationError("Field 'range' is required for split.")
        result_bytes = split_pdf_by_range(source_bytes, payload.range)
    elif op == "insert":
        if payload.source_file_id is None or payload.at_page is None:
            raise PdfOperationError(
                "Fields 'source_file_id' and 'at_page' are required for insert."
            )
        inserted_bytes = store.read_bytes(payload.source_file_id)
        result_bytes = insert_pages_from_pdf(
            source_bytes,
            inserted_bytes,
            at_page=payload.at_page,
            source_pages=payload.source_pages,
        )
    elif op == "search_replace":
        if payload.search_text is None or payload.replace_text is None:
            raise PdfOperationError(
                "Fields 'search_text' and 'replace_text' are required for search_replace."
            )
        result_bytes, replacements_count = search_and_replace_text(
            source_bytes,
            search_text=payload.search_text,
            replace_text=payload.replace_text,
            pages=payload.pages,
            case_sensitive=payload.case_sensitive,
        )
        info = inspect_pdf_safe(result_bytes)
        new_record = store.save_pdf(
            result_bytes,
            page_count=info["page_count"],
            pages=info["pages"],
            is_scanned_hint=info["is_scanned_hint"],
            forms_count=info["forms_count"],
            is_encrypted=info["is_encrypted"],
            parent_id=payload.file_id,
            op=op,
        )
        meta = new_record.to_metadata()
        meta["replacements_count"] = replacements_count
        return meta
    elif op == "edit_text_block":
        if payload.page is None or payload.box is None or payload.new_text is None:
            raise PdfOperationError(
                "Fields 'page', 'box', and 'new_text' are required for edit_text_block."
            )
        result_bytes = edit_text_block(
            source_bytes,
            page=payload.page,
            box=payload.box.model_dump(),
            new_text=payload.new_text,
            font=payload.font,
            size=payload.size,
            color=payload.color,
            align=payload.align or "left",
        )
    elif op == "add_textbox":
        if payload.page is None or payload.box is None or payload.text is None:
            raise PdfOperationError(
                "Fields 'page', 'box', and 'text' are required for add_textbox."
            )
        result_bytes = add_textbox(
            source_bytes,
            page=payload.page,
            box=payload.box.model_dump(),
            text=payload.text,
            font=payload.font or "noto-sans",
            size=payload.size or 14.0,
            color=payload.color or "#111827",
            align=payload.align or "left",
        )
    elif op == "insert_image":
        if payload.page is None or payload.asset_id is None or payload.box is None:
            raise PdfOperationError(
                "Fields 'page', 'asset_id', and 'box' are required for insert_image."
            )
        img_bytes = store.read_asset(payload.asset_id)
        result_bytes = insert_image_on_page(
            source_bytes,
            page=payload.page,
            image_bytes=img_bytes,
            box=payload.box.model_dump(),
        )
    elif op == "replace_image":
        if payload.page is None or payload.xref is None or payload.asset_id is None:
            raise PdfOperationError(
                "Fields 'page', 'xref', and 'asset_id' are required for replace_image."
            )
        img_bytes = store.read_asset(payload.asset_id)
        result_bytes = replace_image_by_xref(
            source_bytes,
            page=payload.page,
            xref=payload.xref,
            image_bytes=img_bytes,
        )
    elif op == "delete_image":
        if payload.page is None or payload.xref is None:
            raise PdfOperationError(
                "Fields 'page' and 'xref' are required for delete_image."
            )
        result_bytes = delete_image_by_xref(
            source_bytes,
            page=payload.page,
            xref=payload.xref,
        )
    elif op == "add_annotation":
        if payload.page is None or not payload.annot_type:
            raise PdfOperationError(
                "Fields 'page' and 'annot_type' are required for add_annotation."
            )
        att_bytes = None
        att_name = None
        if payload.annot_type == "file_attachment" and payload.asset_id:
            att_rec = store.get_asset_record(payload.asset_id)
            att_bytes = store.read_asset(payload.asset_id)
            att_name = att_rec.original_name
        result_bytes = add_annotation(
            source_bytes,
            page=payload.page,
            annot_type=payload.annot_type,
            box=payload.box.model_dump() if payload.box else None,
            search_text=payload.search_text,
            content=payload.content or "",
            color=payload.color or "#f59e0b",
            fill_color=payload.fill_color,
            opacity=payload.opacity if payload.opacity is not None else 0.85,
            points=payload.points,
            strokes=payload.strokes,
            stamp_name=payload.stamp_name or "Approved",
            font_size=payload.size or 12.0,
            attachment_bytes=att_bytes,
            attachment_name=att_name,
        )
    elif op == "update_annotation":
        if payload.page is None or payload.xref is None:
            raise PdfOperationError(
                "Fields 'page' and 'xref' are required for update_annotation."
            )
        result_bytes = update_annotation(
            source_bytes,
            page=payload.page,
            xref=payload.xref,
            content=payload.content,
            color=payload.color,
            opacity=payload.opacity,
        )
    elif op == "delete_annotation":
        if payload.page is None or payload.xref is None:
            raise PdfOperationError(
                "Fields 'page' and 'xref' are required for delete_annotation."
            )
        result_bytes = delete_annotation(
            source_bytes,
            page=payload.page,
            xref=payload.xref,
        )
    elif op == "watermark_text":
        if not payload.text:
            raise PdfOperationError("Field 'text' is required for watermark_text.")
        result_bytes = add_text_watermark(
            source_bytes,
            text=payload.text,
            font_size=payload.size or 44.0,
            color=payload.color or "#64748b",
            opacity=payload.opacity if payload.opacity is not None else 0.25,
            angle=float(payload.angle) if payload.angle is not None else 45.0,
            pages=payload.pages,
        )
    elif op == "watermark_image":
        if not payload.asset_id:
            raise PdfOperationError("Field 'asset_id' is required for watermark_image.")
        wm_bytes = store.read_asset(payload.asset_id)
        result_bytes = add_image_watermark(
            source_bytes,
            image_bytes=wm_bytes,
            opacity=payload.opacity if payload.opacity is not None else 0.25,
            scale=payload.scale if payload.scale is not None else 0.45,
            pages=payload.pages,
        )
    elif op == "page_numbers":
        result_bytes = add_page_numbers(
            source_bytes,
            position=payload.position or "bottom-center",
            fmt=payload.format or "Page {n} of {total}",
            start_number=payload.start_number if payload.start_number is not None else 1,
            font_size=payload.size or 10.0,
            color=payload.color or "#334155",
            pages=payload.pages,
        )
    elif op == "header_footer":
        result_bytes = add_header_footer(
            source_bytes,
            header_left=payload.header_left or "",
            header_center=payload.header_center or "",
            header_right=payload.header_right or "",
            footer_left=payload.footer_left or "",
            footer_center=payload.footer_center or "",
            footer_right=payload.footer_right or "",
            font_size=payload.size or 10.0,
            color=payload.color or "#334155",
            pages=payload.pages,
        )
    elif op == "bates_stamp":
        result_bytes = add_bates_stamp(
            source_bytes,
            prefix=payload.prefix if payload.prefix is not None else "DOC-",
            start_number=payload.start_number if payload.start_number is not None else 1,
            digits=payload.digits if payload.digits is not None else 6,
            position=payload.position or "bottom-right",
            font_size=payload.size or 10.0,
            color=payload.color or "#1e293b",
            pages=payload.pages,
        )
    elif op == "page_labels":
        if payload.labels is None:
            raise PdfOperationError("Field 'labels' is required for page_labels.")
        result_bytes = set_page_labels(source_bytes, payload.labels)
    elif op == "nup":
        result_bytes = apply_nup_layout(
            source_bytes,
            cols=payload.cols if payload.cols is not None else 2,
            rows=payload.rows if payload.rows is not None else 1,
            landscape=payload.landscape if payload.landscape is not None else True,
        )
    elif op == "fill_form":
        if payload.values is None:
            raise PdfOperationError("Field 'values' is required for fill_form.")
        result_bytes = fill_form_fields(source_bytes, payload.values)
    elif op == "add_form_field":
        if (
            payload.page is None
            or not payload.field_name
            or not payload.field_type
            or payload.box is None
        ):
            raise PdfOperationError(
                "Fields 'page', 'field_name', 'field_type', and 'box' are required for add_form_field."
            )
        result_bytes = add_form_field(
            source_bytes,
            page=payload.page,
            field_name=payload.field_name,
            field_type=payload.field_type,
            box=payload.box.model_dump(),
            options=payload.options,
            default_value=payload.default_value or "",
        )
    elif op == "flatten_forms":
        result_bytes = flatten_forms(source_bytes)
    elif op == "add_link":
        if payload.page is None or payload.box is None:
            raise PdfOperationError("Fields 'page' and 'box' are required for add_link.")
        result_bytes = add_link(
            source_bytes,
            page=payload.page,
            box=payload.box.model_dump(),
            kind=payload.kind or "uri",
            uri=payload.uri,
            target_page=payload.target_page,
        )
    elif op == "update_link":
        if payload.page is None or payload.index is None:
            raise PdfOperationError("Fields 'page' and 'index' are required for update_link.")
        result_bytes = update_link(
            source_bytes,
            page=payload.page,
            index=payload.index,
            kind=payload.kind,
            uri=payload.uri,
            target_page=payload.target_page,
            box=payload.box.model_dump() if payload.box else None,
        )
    elif op == "delete_link":
        if payload.page is None or payload.index is None:
            raise PdfOperationError("Fields 'page' and 'index' are required for delete_link.")
        result_bytes = delete_link(source_bytes, page=payload.page, index=payload.index)
    elif op == "set_toc":
        if payload.entries is None:
            raise PdfOperationError("Field 'entries' is required for set_toc.")
        result_bytes = set_toc_entries(source_bytes, payload.entries)
    elif op == "encrypt":
        result_bytes = encrypt_pdf(
            source_bytes,
            user_pw=payload.user_pw or "",
            owner_pw=payload.owner_pw or "",
            allow_print=payload.allow_print,
            allow_copy=payload.allow_copy,
            allow_modify=payload.allow_modify,
            allow_annotate=payload.allow_annotate,
        )
    elif op == "decrypt":
        result_bytes = decrypt_pdf(source_bytes, payload.password or "")
    elif op == "redact":
        result_bytes, redactions_count = redact_pdf(
            source_bytes,
            search_text=payload.search_text,
            page=payload.page,
            box=payload.box.model_dump() if payload.box else None,
            pages=payload.pages,
            fill_color=payload.fill_color or "#000000",
        )
        info = inspect_pdf_safe(result_bytes)
        new_record = store.save_pdf(
            result_bytes,
            page_count=info["page_count"],
            pages=info["pages"],
            is_scanned_hint=info["is_scanned_hint"],
            forms_count=info["forms_count"],
            is_encrypted=info["is_encrypted"],
            parent_id=payload.file_id,
            op=op,
        )
        meta = new_record.to_metadata()
        meta["redactions_count"] = redactions_count
        return meta
    elif op == "scrub":
        result_bytes = scrub_pdf(source_bytes, reset_fields=payload.reset_fields)
    elif op == "set_metadata":
        if payload.metadata is None:
            raise PdfOperationError("Field 'metadata' is required for set_metadata.")
        result_bytes = set_pdf_metadata(source_bytes, payload.metadata, xmp=payload.xmp)
    elif op == "compress":
        result_bytes, stats = optimize_pdf(
            source_bytes,
            subset_fonts=payload.subset_fonts,
            clean_contents=payload.clean_contents,
            remove_embedded_files=payload.remove_embedded_files,
            use_ez_save=payload.use_ez_save,
        )
        info = inspect_pdf_safe(result_bytes)
        new_record = store.save_pdf(
            result_bytes,
            page_count=info["page_count"],
            pages=info["pages"],
            is_scanned_hint=info["is_scanned_hint"],
            forms_count=info["forms_count"],
            is_encrypted=info["is_encrypted"],
            parent_id=payload.file_id,
            op=op,
        )
        meta = new_record.to_metadata()
        meta["optimize_stats"] = stats
        return meta
    elif op == "add_embedded_file":
        if not payload.asset_id:
            raise PdfOperationError("Field 'asset_id' is required for add_embedded_file.")
        att_rec = store.get_asset_record(payload.asset_id)
        att_bytes = store.read_asset(payload.asset_id)
        result_bytes = add_embedded_file(
            source_bytes,
            name=att_rec.original_name,
            data=att_bytes,
            desc=payload.desc or "",
        )
    elif op == "toggle_layer":
        if payload.number is None or payload.visible is None:
            raise PdfOperationError("Fields 'number' and 'visible' are required for toggle_layer.")
        result_bytes = toggle_ocg_layer(source_bytes, payload.number, payload.visible)
    else:
        return error_response(
            status_code=404,
            code="UNKNOWN_OPERATION",
            message=f"Unsupported edit operation '{op}'.",
        )

    info = inspect_pdf_safe(result_bytes)
    new_record = store.save_pdf(
        result_bytes,
        page_count=info["page_count"],
        pages=info["pages"],
        is_scanned_hint=info["is_scanned_hint"],
        forms_count=info["forms_count"],
        is_encrypted=info["is_encrypted"],
        parent_id=payload.file_id,
        op=op,
    )
    return new_record.to_metadata()


@router.get("/files/{file_id}/info")
async def get_file_info(file_id: str, request: Request) -> Any:
    """Return safe operational metadata for a stored PDF UUID."""
    store = _get_store(request)
    record = store.get_record(file_id)
    return record.to_metadata()


@router.get("/files/{file_id}/annotations")
async def get_pdf_annotations(
    file_id: str,
    request: Request,
    page: int | None = Query(default=None),
) -> Any:
    """List annotations across pages or on a single page."""
    store = _get_store(request)
    pdf_bytes = store.read_bytes(file_id)
    return {"annotations": list_annotations(pdf_bytes, page=page)}


@router.get("/files/{file_id}/page_labels")
async def get_pdf_page_labels(file_id: str, request: Request) -> Any:
    """List PDF page label definitions."""
    store = _get_store(request)
    pdf_bytes = store.read_bytes(file_id)
    return {"labels": get_page_labels(pdf_bytes)}


@router.get("/files/{file_id}/forms")
async def get_pdf_forms(
    file_id: str,
    request: Request,
    page: int | None = Query(default=None),
) -> Any:
    """List detected AcroForm widgets with current values and options."""
    store = _get_store(request)
    pdf_bytes = store.read_bytes(file_id)
    return {"fields": list_form_fields(pdf_bytes, page=page)}


@router.get("/files/{file_id}/links")
async def get_pdf_links(
    file_id: str,
    request: Request,
    page: int | None = Query(default=None),
) -> Any:
    """List URI and internal page-jump links."""
    store = _get_store(request)
    pdf_bytes = store.read_bytes(file_id)
    return {"links": list_links(pdf_bytes, page=page)}


@router.get("/files/{file_id}/toc")
async def get_pdf_toc(file_id: str, request: Request) -> Any:
    """Return bookmarks / Table of Contents entries."""
    store = _get_store(request)
    pdf_bytes = store.read_bytes(file_id)
    return {"entries": get_toc_entries(pdf_bytes)}


@router.get("/files/{file_id}/metadata")
async def get_pdf_meta(file_id: str, request: Request) -> Any:
    """Return standard metadata fields and raw XMP XML."""
    store = _get_store(request)
    pdf_bytes = store.read_bytes(file_id)
    return get_pdf_metadata(pdf_bytes)


@router.get("/files/{file_id}/embedded")
async def list_pdf_embedded(file_id: str, request: Request) -> Any:
    """List files embedded inside the PDF."""
    store = _get_store(request)
    pdf_bytes = store.read_bytes(file_id)
    return {"files": list_embedded_files(pdf_bytes)}


@router.get("/files/{file_id}/embedded/{name}")
async def download_pdf_embedded(file_id: str, name: str, request: Request) -> Response:
    """Download an embedded file by name."""
    store = _get_store(request)
    pdf_bytes = store.read_bytes(file_id)
    content = extract_embedded_file(pdf_bytes, name)
    return Response(
        content=content,
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{name}"'},
    )


@router.get("/files/{file_id}/layers")
async def list_pdf_layers(file_id: str, request: Request) -> Any:
    """List Optional Content Group (OCG) layers."""
    store = _get_store(request)
    pdf_bytes = store.read_bytes(file_id)
    return {"layers": list_ocg_layers(pdf_bytes)}


@router.post("/convert/markup")
async def convert_markup_to_pdf(payload: MarkupConvertRequest, request: Request) -> Any:
    """Convert HTML or Markdown content into a new stored PDF version."""
    store = _get_store(request)
    pdf_bytes = markup_to_pdf(payload.content, mode=payload.mode)
    info = inspect_pdf_safe(pdf_bytes)
    record = store.save_pdf(
        pdf_bytes,
        page_count=info["page_count"],
        pages=info["pages"],
        is_scanned_hint=info["is_scanned_hint"],
        forms_count=info["forms_count"],
        is_encrypted=info["is_encrypted"],
        op="markup_to_pdf",
        converted_from=payload.mode.lower(),
    )
    return record.to_metadata()


@router.post("/compare")
async def compare_two_pdfs(payload: CompareRequest, request: Request) -> Any:
    """Compare text across two stored PDF versions page-by-page."""
    store = _get_store(request)
    bytes_a = store.read_bytes(payload.file_id_a)
    bytes_b = store.read_bytes(payload.file_id_b)
    return compare_pdfs_text(bytes_a, bytes_b)


@router.get("/ocr/status")
async def get_ocr_status(request: Request) -> Any:
    """Return Tesseract OCR startup diagnostics and supported languages."""
    return request.app.state.tesseract_info


@router.post("/ocr/start")
async def start_ocr_job(payload: OcrStartRequest, request: Request) -> Any:
    """Start a background Tesseract OCR job (max 30 pages, 200-300 DPI)."""
    store = _get_store(request)
    manager = request.app.state.ocr_manager
    job = manager.start_job(
        store,
        payload.file_id,
        language=payload.language,
        output_mode=payload.output_mode,
        dpi=payload.dpi,
        page_range=payload.page_range,
    )
    return job.to_dict()


@router.get("/ocr/jobs/{job_id}")
async def get_ocr_job_status(job_id: str, request: Request) -> Any:
    """Poll background OCR job progress and results."""
    manager = request.app.state.ocr_manager
    return manager.get_job(job_id).to_dict()


@router.get("/files/{file_id}/text_blocks")
async def get_pdf_text_blocks(
    file_id: str,
    request: Request,
    page: int | None = Query(default=None),
) -> Any:
    """List clickable text blocks with bounding boxes and font/color style metadata."""
    store = _get_store(request)
    pdf_bytes = store.read_bytes(file_id)
    return {"blocks": get_text_blocks(pdf_bytes, page=page)}


@router.get("/files/{file_id}/extract_text")
async def extract_pdf_text(
    file_id: str,
    request: Request,
    format: str = Query(default="plain"),
    page: int | None = Query(default=None),
) -> Any:
    """Extract text in plain, blocks, words, html, or json format."""
    store = _get_store(request)
    pdf_bytes = store.read_bytes(file_id)
    data = extract_text_by_format(pdf_bytes, fmt=format, page=page)
    return {"format": format.lower(), "data": data}


@router.get("/files/{file_id}/tables")
async def list_pdf_tables(
    file_id: str,
    request: Request,
    page: int | None = Query(default=None),
) -> Any:
    """Detect structured tables using PyMuPDF find_tables()."""
    store = _get_store(request)
    pdf_bytes = store.read_bytes(file_id)
    return {"tables": extract_tables(pdf_bytes, page=page)}


@router.get("/files/{file_id}/tables/export")
async def export_pdf_tables(
    file_id: str,
    request: Request,
    format: str = Query(default="csv"),
    page: int | None = Query(default=None),
) -> Response:
    """Export detected tables as CSV or Excel (.xlsx)."""
    store = _get_store(request)
    pdf_bytes = store.read_bytes(file_id)
    fmt_low = format.lower()
    short_id = file_id.split("-")[0]
    if fmt_low == "csv":
        content = export_tables_csv(pdf_bytes, page=page)
        return Response(
            content=content,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="tables-{short_id}.csv"'},
        )
    if fmt_low in ("xlsx", "excel"):
        content = export_tables_xlsx(pdf_bytes, page=page)
        return Response(
            content=content,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f'attachment; filename="tables-{short_id}.xlsx"'},
        )
    raise PdfOperationError("Export format must be 'csv' or 'xlsx'.")


@router.get("/files/{file_id}/images")
async def list_pdf_images(
    file_id: str,
    request: Request,
    page: int | None = Query(default=None),
) -> Any:
    """List embedded images with xref, dimensions, and normalized bbox."""
    store = _get_store(request)
    pdf_bytes = store.read_bytes(file_id)
    return {"images": list_images(pdf_bytes, page=page)}


@router.get("/files/{file_id}/images/extract")
async def extract_all_pdf_images(file_id: str, request: Request) -> Response:
    """Download a ZIP archive containing all embedded images."""
    store = _get_store(request)
    pdf_bytes = store.read_bytes(file_id)
    zip_bytes, _count = extract_all_images_zip(pdf_bytes)
    short_id = file_id.split("-")[0]
    return Response(
        content=zip_bytes,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="images-{short_id}.zip"'},
    )


@router.get("/files/{file_id}/images/{xref}/preview")
async def preview_pdf_image(file_id: str, xref: int, request: Request) -> Response:
    """Stream an embedded image by xref for thumbnail preview."""
    store = _get_store(request)
    pdf_bytes = store.read_bytes(file_id)
    img_bytes, ext = get_image_preview(pdf_bytes, xref)
    media = "image/jpeg" if ext in ("jpg", "jpeg") else f"image/{ext}"
    return Response(content=img_bytes, media_type=media)


@router.get("/files/{file_id}/export_images")
async def export_pdf_pages_as_images(
    file_id: str,
    request: Request,
    format: str = Query(default="png"),
    dpi: int = Query(default=150),
    grayscale: bool = Query(default=False),
    pages: str | None = Query(default=None),
) -> Response:
    """Render pages to PNG or JPG (single image or ZIP archive) with DPI & grayscale options."""
    store = _get_store(request)
    record = store.get_record(file_id)
    pdf_bytes = store.read_bytes(file_id)
    parsed_pages = parse_page_ranges(pages, record.page_count) if pages and pages.strip() else None
    payload, media_type, filename = export_pages_as_images(
        pdf_bytes,
        fmt=format,
        dpi=dpi,
        grayscale=grayscale,
        pages=parsed_pages,
    )
    return Response(
        content=payload,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/download/{file_id}")
async def download_file(
    file_id: str,
    request: Request,
    inline: bool = Query(default=False),
) -> Response:
    """Stream the PDF associated with UUID `file_id`."""
    store = _get_store(request)
    pdf_bytes = store.read_bytes(file_id)
    disposition = "inline" if inline else "attachment"
    short_id = file_id.split("-")[0]
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'{disposition}; filename="pdf-studio-{short_id}.pdf"',
            "Cache-Control": "no-store",
        },
    )


def register_exception_handlers(app: Any) -> None:
    """Attach consistent JSON exception handlers on the FastAPI app."""
    from fastapi.exceptions import HTTPException, RequestValidationError

    @app.exception_handler(PdfValidationError)
    async def handle_pdf_validation(_request: Request, exc: PdfValidationError):
        status = 413 if exc.code == "FILE_TOO_LARGE" else 400
        return error_response(status, exc.code, exc.message)

    @app.exception_handler(PdfOperationError)
    async def handle_pdf_operation(_request: Request, exc: PdfOperationError):
        return error_response(400, exc.code, exc.message)

    @app.exception_handler(InvalidFileIdError)
    async def handle_invalid_id(_request: Request, exc: InvalidFileIdError):
        return error_response(400, "INVALID_FILE_ID", str(exc))

    @app.exception_handler(FileNotFoundInStoreError)
    async def handle_not_found(_request: Request, exc: FileNotFoundInStoreError):
        return error_response(404, "FILE_NOT_FOUND", str(exc))

    @app.exception_handler(RequestValidationError)
    async def handle_validation(_request: Request, _exc: RequestValidationError):
        return error_response(
            422,
            "VALIDATION_ERROR",
            "Request payload is missing required fields or has invalid types.",
        )

    @app.exception_handler(HTTPException)
    async def handle_http(_request: Request, exc: HTTPException):
        return error_response(
            exc.status_code,
            "HTTP_ERROR",
            str(exc.detail) if exc.detail else "Request failed.",
        )

    @app.exception_handler(Exception)
    async def handle_unexpected(_request: Request, _exc: Exception):
        return error_response(
            500,
            "INTERNAL_ERROR",
            "An unexpected server error occurred.",
        )
