"""Tests for Tesseract OCR background job runner, language support, limits, and timeouts."""

from __future__ import annotations

import time
from pathlib import Path

import pymupdf as fitz
import pytest

from services.ocr import MAX_OCR_PAGES, OcrJobManager, check_tesseract_startup
from services.pdf_ops import PdfOperationError, extract_text_by_format, inspect_pdf_safe
from services.store import TempFileStore

FIXTURES_DIR = Path(__file__).resolve().parents[2] / "e2e" / "fixtures"


def _wait_for_job(manager: OcrJobManager, job_id: str, timeout: float = 20.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        job = manager.get_job(job_id)
        if job.status in ("completed", "failed"):
            return job
        time.sleep(0.1)
    raise AssertionError("OCR job did not finish within timeout")


def test_tesseract_startup_check() -> None:
    info = check_tesseract_startup()
    assert info["available"] is True
    assert info["has_eng"] is True
    assert info["has_hin"] is True


def test_ocr_limits_and_dpi_validation(tmp_path: Path) -> None:
    store = TempFileStore(tmp_path)
    manager = OcrJobManager()

    # Build a 31-page PDF to test MAX_OCR_PAGES = 30 enforcement
    doc = fitz.open()
    for _ in range(MAX_OCR_PAGES + 1):
        doc.new_page()
    pdf_bytes = doc.tobytes()
    doc.close()
    info = inspect_pdf_safe(pdf_bytes)
    rec = store.save_pdf(
        pdf_bytes,
        page_count=info["page_count"],
        pages=info["pages"],
        is_scanned_hint=True,
    )

    with pytest.raises(PdfOperationError) as cap_exc:
        manager.start_job(store, rec.file_id, language="eng", output_mode="text_only", dpi=200)
    assert cap_exc.value.code == "OCR_PAGE_LIMIT_EXCEEDED"

    with pytest.raises(PdfOperationError):
        manager.start_job(store, rec.file_id, language="eng", dpi=100, page_range="1")


def test_ocr_searchable_pdf_and_text_only_on_scanned_fixture(tmp_path: Path) -> None:
    store = TempFileStore(tmp_path)
    manager = OcrJobManager()
    scanned_bytes = (FIXTURES_DIR / "scanned.pdf").read_bytes()
    info = inspect_pdf_safe(scanned_bytes)
    rec = store.save_pdf(
        scanned_bytes,
        page_count=info["page_count"],
        pages=info["pages"],
        is_scanned_hint=True,
    )

    # Searchable PDF mode
    job_pdf = manager.start_job(
        store,
        rec.file_id,
        language="eng",
        output_mode="searchable_pdf",
        dpi=200,
    )
    done_pdf = _wait_for_job(manager, job_pdf.job_id)
    assert done_pdf.status == "completed"
    assert done_pdf.progress_percent == 100
    assert done_pdf.result_file_id is not None

    out_bytes = store.read_bytes(done_pdf.result_file_id)
    assert "SCANNED DOCUMENT" in extract_text_by_format(out_bytes, "plain")

    # Text-only mode with eng+hin
    job_txt = manager.start_job(
        store,
        rec.file_id,
        language="eng+hin",
        output_mode="text_only",
        dpi=200,
    )
    done_txt = _wait_for_job(manager, job_txt.job_id)
    assert done_txt.status == "completed"
    assert done_txt.extracted_text and "Receipt" in done_txt.extracted_text


def test_ocr_timeout_handling(tmp_path: Path) -> None:
    store = TempFileStore(tmp_path)
    # 1ms timeout triggers deterministic timeout failure
    manager = OcrJobManager(page_timeout_seconds=0.001)
    scanned_bytes = (FIXTURES_DIR / "scanned.pdf").read_bytes()
    info = inspect_pdf_safe(scanned_bytes)
    rec = store.save_pdf(
        scanned_bytes,
        page_count=info["page_count"],
        pages=info["pages"],
        is_scanned_hint=True,
    )

    job = manager.start_job(store, rec.file_id, language="eng", output_mode="text_only", dpi=200)
    done = _wait_for_job(manager, job.job_id)
    assert done.status == "failed"
    assert done.error and "timed out" in done.error.lower()
