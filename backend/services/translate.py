"""PDF translation pipeline, preview helper, and background job manager."""

from __future__ import annotations

import logging
import threading
import time
import uuid
from dataclasses import dataclass
from typing import Any

import pymupdf as fitz

from services.ai import AI_CONSENT_NOTICE, AINotConfiguredError, AIProvider, AIProviderError
from services.fonts import is_rtl_language, normalize_language, pick_font_for_language
from services.pdf_ops import (
    PdfOperationError,
    _normalized_box_to_rect,
    _save_doc_bytes,
    get_text_blocks,
    insert_htmlbox_fit,
    inspect_pdf_safe,
    parse_page_ranges,
)
from services.security import AccessDeniedError, ConcurrencyTracker
from services.store import TempFileStore

logger = logging.getLogger("pdf_studio.translate")

MAX_TRANSLATE_PAGES = 20
BATCH_SIZE = 12
ALLOWED_TRANSLATE_SCOPES = {"whole", "range", "block"}
ALLOWED_TRANSLATE_MODES = {"replace", "copy", "bilingual"}


def _resolve_scope_and_blocks(
    pdf_bytes: bytes,
    *,
    scope: str,
    page_range: str | None = None,
    block_id: str | None = None,
) -> tuple[list[int], list[dict[str, Any]]]:
    """Validate translation scope, 20-page limit, and return (pages, extracted_blocks)."""
    scope_key = (scope or "whole").strip().lower()
    if scope_key not in ALLOWED_TRANSLATE_SCOPES:
        raise PdfOperationError(f"Unsupported translation scope '{scope}'.")

    meta = inspect_pdf_safe(pdf_bytes)
    if meta.get("is_encrypted"):
        raise PdfOperationError("Decrypt the PDF before translating.", code="PDF_ENCRYPTED")

    total_doc_pages = int(meta["page_count"])
    if scope_key == "whole":
        if total_doc_pages > MAX_TRANSLATE_PAGES:
            raise PdfOperationError(
                f"Translation is limited to at most {MAX_TRANSLATE_PAGES} pages per job (document has {total_doc_pages}). Use a page range.",
                code="TRANSLATE_LIMIT_EXCEEDED",
            )
        target_pages = list(range(1, total_doc_pages + 1))
        blocks = get_text_blocks(pdf_bytes)
    elif scope_key == "range":
        if not page_range or not page_range.strip():
            raise PdfOperationError("Please enter a page range (e.g., 1-5).")
        target_pages = parse_page_ranges(page_range, total_doc_pages)
        if len(target_pages) > MAX_TRANSLATE_PAGES:
            raise PdfOperationError(
                f"Translation is limited to at most {MAX_TRANSLATE_PAGES} pages per job.",
                code="TRANSLATE_LIMIT_EXCEEDED",
            )
        blocks = []
        for pno in target_pages:
            blocks.extend(get_text_blocks(pdf_bytes, page=pno))
    else:
        if not block_id or not block_id.strip():
            raise PdfOperationError("Select a text block first for single-block translation.")
        all_blocks = get_text_blocks(pdf_bytes)
        matched = [b for b in all_blocks if b["block_id"] == block_id.strip()]
        if not matched:
            raise PdfOperationError(f"Selected text block '{block_id}' was not found.")
        target_pages = [int(matched[0]["page"])]
        blocks = matched

    if not blocks:
        raise PdfOperationError(
            "No extractable text blocks found. If this is a scanned PDF, run OCR first.",
            code="SCANNED_PDF_REQUIRES_OCR",
        )
    return target_pages, blocks


def preview_translation(
    pdf_bytes: bytes,
    provider: AIProvider,
    *,
    target_language: str,
    scope: str = "whole",
    page_range: str | None = None,
    block_id: str | None = None,
    preserve_entities: bool = True,
    max_samples: int = 4,
) -> list[dict[str, Any]]:
    """Translate up to `max_samples` blocks for live user preview before committing."""
    if not provider.is_configured():
        raise AINotConfiguredError()
    lang_spec = normalize_language(target_language)
    _, blocks = _resolve_scope_and_blocks(
        pdf_bytes,
        scope=scope,
        page_range=page_range,
        block_id=block_id,
    )
    sample_blocks = blocks[: max(1, min(max_samples, 8))]
    payload = [{"block_id": b["block_id"], "text": b["text"]} for b in sample_blocks]
    translations = provider.translate_batch(
        payload,
        lang_spec.code,
        preserve_entities=preserve_entities,
    )
    font_id = pick_font_for_language(lang_spec.code)
    rtl = is_rtl_language(lang_spec.code)
    return [
        {
            "block_id": b["block_id"],
            "page": b["page"],
            "original_text": b["text"],
            "translated_text": translations.get(b["block_id"], b["text"]),
            "font_id": font_id,
            "rtl": rtl,
        }
        for b in sample_blocks
    ]


def apply_translations_to_pdf(
    pdf_bytes: bytes,
    blocks: list[dict[str, Any]],
    translations: dict[str, str],
    *,
    target_language: str,
    mode: str = "replace",
) -> bytes:
    """Render translated blocks onto PDF in replace, copy, or bilingual mode."""
    mode_key = (mode or "replace").strip().lower()
    if mode_key not in ALLOWED_TRANSLATE_MODES:
        raise PdfOperationError(f"Unsupported translation mode '{mode}'.")

    lang_spec = normalize_language(target_language)
    target_font_id = pick_font_for_language(lang_spec.code)
    rtl = lang_spec.rtl

    blocks_by_page: dict[int, list[dict[str, Any]]] = {}
    for b in blocks:
        if b["block_id"] in translations:
            blocks_by_page.setdefault(int(b["page"]), []).append(b)

    with fitz.open(stream=pdf_bytes, filetype="pdf") as translated_doc:
        for pno, page_blocks in blocks_by_page.items():
            page_obj = translated_doc[pno - 1]
            # Redact original regions cleanly first so multiple blocks don't overlap before redraw
            rects_to_insert: list[tuple[fitz.Rect, dict[str, Any]]] = []
            for blk in page_blocks:
                rect = _normalized_box_to_rect(page_obj, blk["bbox"])
                page_obj.add_redact_annot(rect, fill=(1, 1, 1))
                rects_to_insert.append((rect, blk))
            page_obj.apply_redactions(images=fitz.PDF_REDACT_IMAGE_NONE)

            for rect, blk in rects_to_insert:
                new_text = translations[blk["block_id"]]
                insert_htmlbox_fit(
                    page_obj,
                    rect,
                    new_text,
                    font_id=target_font_id,
                    fontsize=float(blk.get("size") or 12.0),
                    color_hex=str(blk.get("color") or "#111827"),
                    align=str(blk.get("align") or "left"),
                    rtl=rtl,
                    allow_expand=False,
                )

        if mode_key in ("replace", "copy"):
            return _save_doc_bytes(translated_doc)

        # Side-by-side bilingual (original on top + translation below per translated page)
        translated_bytes = _save_doc_bytes(translated_doc)

    with fitz.open(stream=pdf_bytes, filetype="pdf") as orig_doc, fitz.open(
        stream=translated_bytes, filetype="pdf"
    ) as trans_doc, fitz.open() as bilingual_doc:
        translated_page_set = set(blocks_by_page.keys())
        gap = 28.0
        for idx in range(orig_doc.page_count):
            pno = idx + 1
            orig_page = orig_doc[idx]
            w = float(orig_page.rect.width)
            h = float(orig_page.rect.height)
            if pno not in translated_page_set:
                bilingual_doc.insert_pdf(orig_doc, from_page=idx, to_page=idx)
                continue
            sheet = bilingual_doc.new_page(width=w, height=h * 2.0 + gap)
            sheet.show_pdf_page(fitz.Rect(0, 0, w, h), orig_doc, idx)
            # Subtle divider strip indicating translated section below
            sheet.draw_line(
                fitz.Point(16, h + gap / 2.0),
                fitz.Point(w - 16, h + gap / 2.0),
                color=(0.75, 0.78, 0.84),
                width=0.75,
            )
            sheet.insert_text(
                fitz.Point(18, h + gap - 6),
                f"Translation ({lang_spec.name})",
                fontsize=9,
                color=(0.25, 0.35, 0.55),
            )
            sheet.show_pdf_page(fitz.Rect(0, h + gap, w, h * 2.0 + gap), trans_doc, idx)
        return _save_doc_bytes(bilingual_doc)


@dataclass
class TranslateJob:
    job_id: str
    file_id: str
    target_language: str
    scope: str
    mode: str
    page_range: str | None
    block_id: str | None
    preserve_entities: bool
    total_pages: int
    total_batches: int
    status: str = "running"  # running | completed | cancelled | failed
    completed_batches: int = 0
    progress: int = 0
    cancel_requested: bool = False
    result_file_id: str | None = None
    result_metadata: dict[str, Any] | None = None
    error: str | None = None
    created_at: float = 0.0
    owner_session_id: str = "default"

    def to_dict(self) -> dict[str, Any]:
        return {
            "job_id": self.job_id,
            "file_id": self.file_id,
            "target_language": self.target_language,
            "scope": self.scope,
            "mode": self.mode,
            "status": self.status,
            "progress": self.progress,
            "completed_batches": self.completed_batches,
            "total_batches": self.total_batches,
            "total_pages": self.total_pages,
            "result_file_id": self.result_file_id,
            "result_metadata": self.result_metadata,
            "error": self.error,
            "consent_notice": AI_CONSENT_NOTICE,
        }


class TranslateJobManager:
    """In-memory background translation job runner with cooperative cancellation & progress."""

    def __init__(self) -> None:
        self._jobs: dict[str, TranslateJob] = {}
        self._lock = threading.Lock()

    def start_job(
        self,
        *,
        file_id: str,
        pdf_bytes: bytes,
        store: TempFileStore,
        provider: AIProvider,
        target_language: str,
        scope: str = "whole",
        page_range: str | None = None,
        block_id: str | None = None,
        mode: str = "replace",
        preserve_entities: bool = True,
        session_id: str | None = None,
        concurrency: ConcurrencyTracker | None = None,
    ) -> TranslateJob:
        if not provider.is_configured():
            raise AINotConfiguredError()

        mode_key = (mode or "replace").strip().lower()
        if mode_key not in ALLOWED_TRANSLATE_MODES:
            raise PdfOperationError(f"Unsupported translation mode '{mode}'.")

        lang_spec = normalize_language(target_language)
        pages, blocks = _resolve_scope_and_blocks(
            pdf_bytes,
            scope=scope,
            page_range=page_range,
            block_id=block_id,
        )
        batches = [blocks[i : i + BATCH_SIZE] for i in range(0, len(blocks), BATCH_SIZE)]

        owner_sid = session_id or "default"
        if concurrency is not None:
            concurrency.acquire(owner_sid)

        job_id = str(uuid.uuid4())
        job = TranslateJob(
            job_id=job_id,
            file_id=file_id,
            target_language=lang_spec.code,
            scope=(scope or "whole").strip().lower(),
            mode=mode_key,
            page_range=page_range,
            block_id=block_id,
            preserve_entities=preserve_entities,
            total_pages=len(pages),
            total_batches=len(batches),
            created_at=time.time(),
            owner_session_id=owner_sid,
        )
        with self._lock:
            self._jobs[job_id] = job

        thread = threading.Thread(
            target=self._run_job,
            args=(job_id, pdf_bytes, blocks, batches, store, provider, lang_spec.code, mode_key, preserve_entities, concurrency),
            daemon=True,
        )
        thread.start()
        return job

    def get_job(self, job_id: str, *, session_id: str | None = None) -> TranslateJob:
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None:
                raise PdfOperationError("Translation job not found.", code="JOB_NOT_FOUND")
            if session_id is not None and job.owner_session_id != session_id:
                raise AccessDeniedError("Access denied: translation job belongs to another session.")
            return job

    def cancel_job(self, job_id: str, *, session_id: str | None = None) -> TranslateJob:
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None:
                raise PdfOperationError("Translation job not found.", code="JOB_NOT_FOUND")
            if session_id is not None and job.owner_session_id != session_id:
                raise AccessDeniedError("Access denied: translation job belongs to another session.")
            if job.status == "running":
                job.cancel_requested = True
                job.status = "cancelled"
                job.error = "Translation cancelled by user."
            return job

    def _run_job(
        self,
        job_id: str,
        pdf_bytes: bytes,
        blocks: list[dict[str, Any]],
        batches: list[list[dict[str, Any]]],
        store: TempFileStore,
        provider: AIProvider,
        target_language: str,
        mode: str,
        preserve_entities: bool,
        concurrency: ConcurrencyTracker | None = None,
    ) -> None:
        all_translations: dict[str, str] = {}
        try:
            total = max(1, len(batches))
            for idx, batch in enumerate(batches, start=1):
                with self._lock:
                    if self._jobs[job_id].cancel_requested:
                        self._jobs[job_id].status = "cancelled"
                        return

                payload = [{"block_id": b["block_id"], "text": b["text"]} for b in batch]
                translated_map = provider.translate_batch(
                    payload,
                    target_language,
                    preserve_entities=preserve_entities,
                )
                all_translations.update(translated_map)

                with self._lock:
                    job = self._jobs[job_id]
                    if job.cancel_requested:
                        job.status = "cancelled"
                        return
                    job.completed_batches = idx
                    job.progress = min(90, int((idx / total) * 90))

            with self._lock:
                if self._jobs[job_id].cancel_requested:
                    self._jobs[job_id].status = "cancelled"
                    return

            out_bytes = apply_translations_to_pdf(
                pdf_bytes,
                blocks,
                all_translations,
                target_language=target_language,
                mode=mode,
            )
            info = inspect_pdf_safe(out_bytes)
            record = store.save_pdf(
                out_bytes,
                page_count=info["page_count"],
                pages=info["pages"],
                is_scanned_hint=info["is_scanned_hint"],
                forms_count=info["forms_count"],
                is_encrypted=info["is_encrypted"],
                parent_id=self._jobs[job_id].file_id,
                op=f"translate_{mode}",
                owner_session_id=self._jobs[job_id].owner_session_id,
            )
            meta = record.to_metadata()

            with self._lock:
                job = self._jobs[job_id]
                if job.cancel_requested:
                    store.delete(record.file_id)
                    job.status = "cancelled"
                    return
                job.result_file_id = record.file_id
                job.result_metadata = meta
                job.progress = 100
                job.status = "completed"
                logger.info(
                    "Translation job %s completed (%d blocks -> %s, mode=%s).",
                    job_id,
                    len(all_translations),
                    target_language,
                    mode,
                )
        except (AINotConfiguredError, AIProviderError, PdfOperationError) as exc:
            with self._lock:
                job = self._jobs[job_id]
                if not job.cancel_requested:
                    job.status = "failed"
                    job.error = exc.message
        except Exception as exc:
            logger.exception("Translation job %s failed unexpectedly: %s", job_id, type(exc).__name__)
            with self._lock:
                job = self._jobs[job_id]
                if not job.cancel_requested:
                    job.status = "failed"
                    job.error = "Translation failed unexpectedly. Please retry."
        finally:
            if concurrency is not None:
                concurrency.release(self._jobs[job_id].owner_session_id)
