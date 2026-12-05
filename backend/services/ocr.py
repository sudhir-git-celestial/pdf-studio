"""Tesseract OCR service, startup diagnostics, and background job runner."""

from __future__ import annotations

import concurrent.futures
import logging
import os
import shutil
import subprocess
import tempfile
import threading
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pymupdf as fitz

from services.pdf_ops import (
    PdfOperationError,
    inspect_pdf_safe,
    parse_page_ranges,
)
from services.store import TempFileStore

logger = logging.getLogger("pdf_studio.ocr")

MAX_OCR_PAGES = 30
MIN_OCR_DPI = 200
MAX_OCR_DPI = 300
ALLOWED_OCR_LANGUAGES = {"eng", "hin", "eng+hin"}
ALLOWED_OCR_OUTPUT_MODES = {"searchable_pdf", "text_only"}
OCR_WARNING_TEXT = "OCR 100% accurate nahi hota, output check kar lo"


def find_tesseract_binary() -> str | None:
    """Locate the `tesseract` executable on PATH or standard Homebrew/Linux locations."""
    found = shutil.which("tesseract")
    if found:
        return found
    for candidate in ("/opt/homebrew/bin/tesseract", "/usr/local/bin/tesseract", "/usr/bin/tesseract"):
        if Path(candidate).exists():
            return candidate
    return None


def find_tessdata_dir() -> str | None:
    """Locate tessdata directory from TESSDATA_PREFIX or common install paths."""
    env_dir = os.getenv("TESSDATA_PREFIX")
    if env_dir and Path(env_dir).is_dir():
        return env_dir
    for candidate in (
        "/opt/homebrew/share/tessdata",
        "/usr/local/share/tessdata",
        "/usr/share/tesseract-ocr/5/tessdata",
        "/usr/share/tesseract-ocr/4.00/tessdata",
        "/usr/share/tessdata",
    ):
        if Path(candidate).is_dir():
            return candidate
    return None


def check_tesseract_startup() -> dict[str, Any]:
    """Inspect Tesseract availability, version, tessdata path, and eng/hin languages at startup."""
    binary = find_tesseract_binary()
    tessdata = find_tessdata_dir()
    info: dict[str, Any] = {
        "available": False,
        "binary": binary,
        "tessdata": tessdata,
        "version": None,
        "languages": [],
        "has_eng": False,
        "has_hin": False,
    }
    if not binary:
        logger.warning("Tesseract binary not found on system; OCR will be unavailable.")
        return info

    env = os.environ.copy()
    if tessdata:
        env["TESSDATA_PREFIX"] = tessdata

    try:
        ver = subprocess.run(
            [binary, "--version"],
            capture_output=True,
            text=True,
            timeout=5,
            env=env,
        )
        first_line = (ver.stdout or ver.stderr or "").splitlines()[0:1]
        info["version"] = first_line[0] if first_line else "unknown"
        info["available"] = ver.returncode == 0

        langs_res = subprocess.run(
            [binary, "--list-langs"],
            capture_output=True,
            text=True,
            timeout=5,
            env=env,
        )
        langs = [
            ln.strip()
            for ln in (langs_res.stdout or "").splitlines()[1:]
            if ln.strip()
        ]
        info["languages"] = langs
        info["has_eng"] = "eng" in langs
        info["has_hin"] = "hin" in langs
        logger.info(
            "Tesseract startup check: available=%s version=%s tessdata=%s eng=%s hin=%s",
            info["available"],
            info["version"],
            tessdata,
            info["has_eng"],
            info["has_hin"],
        )
    except Exception as exc:
        logger.warning("Tesseract startup check failed: %s", exc)
    return info


@dataclass
class OcrJob:
    """State of a background OCR job."""

    job_id: str
    file_id: str
    language: str
    output_mode: str
    dpi: int
    total_pages: int
    processed_pages: int = 0
    status: str = "running"
    progress_percent: int = 0
    result_file_id: str | None = None
    result_metadata: dict[str, Any] | None = None
    extracted_text: str | None = None
    error: str | None = None
    created_at: float = 0.0

    def to_dict(self) -> dict[str, Any]:
        return {
            "job_id": self.job_id,
            "file_id": self.file_id,
            "language": self.language,
            "output_mode": self.output_mode,
            "dpi": self.dpi,
            "status": self.status,
            "processed_pages": self.processed_pages,
            "total_pages": self.total_pages,
            "progress_percent": self.progress_percent,
            "result_file_id": self.result_file_id,
            "result_metadata": self.result_metadata,
            "extracted_text": self.extracted_text,
            "error": self.error,
            "warning": OCR_WARNING_TEXT,
        }


def _ocr_single_page_pdf_bytes(
    pix: fitz.Pixmap,
    language: str,
    tessdata: str | None,
) -> bytes:
    """Run PyMuPDF Tesseract pdfocr_tobytes on a page Pixmap."""
    return bytes(pix.pdfocr_tobytes(compress=True, language=language, tessdata=tessdata))


def _ocr_single_page_text(
    pix: fitz.Pixmap,
    binary: str,
    language: str,
    tessdata: str | None,
    timeout_seconds: float,
) -> str:
    """Run tesseract CLI directly for text-only output with explicit subprocess timeout."""
    env = os.environ.copy()
    if tessdata:
        env["TESSDATA_PREFIX"] = tessdata

    with tempfile.NamedTemporaryFile(suffix=".png") as tmp_png:
        tmp_png.write(pix.tobytes("png"))
        tmp_png.flush()
        proc = subprocess.run(
            [binary, tmp_png.name, "stdout", "-l", language],
            capture_output=True,
            text=True,
            timeout=timeout_seconds,
            env=env,
        )
        if proc.returncode != 0:
            err_msg = (proc.stderr or "Tesseract OCR failed.").strip()
            raise PdfOperationError(err_msg, code="OCR_FAILED")
        return (proc.stdout or "").strip()


class OcrJobManager:
    """Manage background OCR jobs with progress tracking, page cap, and timeout handling."""

    def __init__(self, page_timeout_seconds: float = 45.0) -> None:
        self.page_timeout_seconds = page_timeout_seconds
        self._jobs: dict[str, OcrJob] = {}
        self._lock = threading.Lock()

    def start_job(
        self,
        store: TempFileStore,
        file_id: str,
        *,
        language: str = "eng",
        output_mode: str = "searchable_pdf",
        dpi: int = 250,
        page_range: str | None = None,
    ) -> OcrJob:
        """Validate OCR parameters and launch a background thread job."""
        lang = language.strip().lower()
        if lang not in ALLOWED_OCR_LANGUAGES:
            raise PdfOperationError(
                f"Unsupported OCR language '{language}'. Choose eng, hin, or eng+hin."
            )
        mode = output_mode.strip().lower()
        if mode not in ALLOWED_OCR_OUTPUT_MODES:
            raise PdfOperationError(
                "OCR output_mode must be 'searchable_pdf' or 'text_only'."
            )
        if dpi < MIN_OCR_DPI or dpi > MAX_OCR_DPI:
            raise PdfOperationError(
                f"OCR DPI must be between {MIN_OCR_DPI} and {MAX_OCR_DPI}."
            )

        binary = find_tesseract_binary()
        tessdata = find_tessdata_dir()
        if not binary:
            raise PdfOperationError(
                "Tesseract OCR is not installed on this server.",
                code="TESSERACT_UNAVAILABLE",
            )

        pdf_bytes = store.read_bytes(file_id)
        with fitz.open(stream=pdf_bytes, filetype="pdf") as doc:
            target_pages = (
                parse_page_ranges(page_range, doc.page_count)
                if page_range and page_range.strip()
                else list(range(1, doc.page_count + 1))
            )

        if len(target_pages) > MAX_OCR_PAGES:
            raise PdfOperationError(
                f"OCR supports a maximum of {MAX_OCR_PAGES} pages per job (requested {len(target_pages)}).",
                code="OCR_PAGE_LIMIT_EXCEEDED",
            )

        job_id = str(uuid.uuid4())
        job = OcrJob(
            job_id=job_id,
            file_id=file_id,
            language=lang,
            output_mode=mode,
            dpi=dpi,
            total_pages=len(target_pages),
            created_at=time.time(),
        )
        with self._lock:
            self._jobs[job_id] = job

        worker = threading.Thread(
            target=self._run_job,
            args=(job, store, pdf_bytes, target_pages, binary, tessdata),
            daemon=True,
        )
        worker.start()
        return job

    def get_job(self, job_id: str) -> OcrJob:
        with self._lock:
            job = self._jobs.get(job_id)
            if not job:
                raise PdfOperationError("OCR job not found.", code="OCR_JOB_NOT_FOUND")
            return job

    def _run_job(
        self,
        job: OcrJob,
        store: TempFileStore,
        pdf_bytes: bytes,
        target_pages: list[int],
        binary: str,
        tessdata: str | None,
    ) -> None:
        try:
            with fitz.open(stream=pdf_bytes, filetype="pdf") as src_doc:
                if job.output_mode == "searchable_pdf":
                    out_doc = fitz.open()
                    target_set = set(target_pages)
                    for idx in range(src_doc.page_count):
                        pno = idx + 1
                        if pno not in target_set:
                            out_doc.insert_pdf(src_doc, from_page=idx, to_page=idx)
                            continue

                        pix = src_doc[idx].get_pixmap(dpi=job.dpi, colorspace=fitz.csRGB, alpha=False)
                        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
                            fut = pool.submit(
                                _ocr_single_page_pdf_bytes,
                                pix,
                                job.language,
                                tessdata,
                            )
                            try:
                                ocr_page_bytes = fut.result(timeout=self.page_timeout_seconds)
                            except concurrent.futures.TimeoutError as exc:
                                raise TimeoutError(
                                    f"OCR timed out on page {pno} after {self.page_timeout_seconds}s."
                                ) from exc

                        with fitz.open(stream=ocr_page_bytes, filetype="pdf") as ocr_page_doc:
                            out_doc.insert_pdf(ocr_page_doc)

                        with self._lock:
                            job.processed_pages += 1
                            job.progress_percent = int(
                                round((job.processed_pages / max(1, job.total_pages)) * 100)
                            )

                    result_bytes = out_doc.tobytes(garbage=3, deflate=True)
                    out_doc.close()
                    meta = inspect_pdf_safe(result_bytes)
                    rec = store.save_pdf(
                        result_bytes,
                        page_count=meta["page_count"],
                        pages=meta["pages"],
                        is_scanned_hint=meta["is_scanned_hint"],
                        forms_count=meta["forms_count"],
                        is_encrypted=meta["is_encrypted"],
                        parent_id=job.file_id,
                        op="ocr",
                    )
                    with self._lock:
                        job.result_file_id = rec.file_id
                        job.result_metadata = rec.to_metadata()
                        job.status = "completed"
                        job.progress_percent = 100
                else:
                    text_chunks: list[str] = []
                    for pno in target_pages:
                        pix = src_doc[pno - 1].get_pixmap(dpi=job.dpi, colorspace=fitz.csRGB, alpha=False)
                        try:
                            page_text = _ocr_single_page_text(
                                pix,
                                binary,
                                job.language,
                                tessdata,
                                self.page_timeout_seconds,
                            )
                        except subprocess.TimeoutExpired as exc:
                            raise TimeoutError(
                                f"OCR timed out on page {pno} after {self.page_timeout_seconds}s."
                            ) from exc
                        text_chunks.append(f"--- Page {pno} ---\n{page_text}")
                        with self._lock:
                            job.processed_pages += 1
                            job.progress_percent = int(
                                round((job.processed_pages / max(1, job.total_pages)) * 100)
                            )

                    with self._lock:
                        job.extracted_text = "\n\n".join(text_chunks).strip()
                        job.status = "completed"
                        job.progress_percent = 100
        except Exception as exc:
            logger.warning("OCR job %s failed: %s", job.job_id, exc)
            with self._lock:
                job.status = "failed"
                job.error = str(exc)
