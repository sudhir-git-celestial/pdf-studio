"""Sequential 1-at-a-time Batch processor (up to 50 photos) with per-file fault isolation & ZIP output."""

from __future__ import annotations

import io
import logging
import queue
import threading
import time
import uuid
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

from services.image_ops import compress_to_target, encode_image_bytes, transform_image_pipeline
from services.photo.models import PhotoStudioError
from services.photo.provider import ModelProvider
from services.security import AccessDeniedError
from services.store import TempFileStore

logger = logging.getLogger("pdf_studio.photo.batch")

MAX_BATCH_FILES = 50


@dataclass
class BatchItemResult:
    image_id: str
    display_name: str
    status: str  # pending | ok | error | skipped
    output_image_id: str | None = None
    output_filename: str | None = None
    size_bytes: int | None = None
    error: str | None = None


@dataclass
class PhotoBatchJob:
    batch_id: str
    owner_session_id: str
    total: int
    completed: int = 0
    succeeded: int = 0
    failed: int = 0
    status: str = "queued"  # queued | running | done | cancelled | error
    current_step: str = "Queued"
    items: list[BatchItemResult] = field(default_factory=list)
    zip_bytes: bytes | None = field(default=None, repr=False)
    cancel_event: threading.Event = field(default_factory=threading.Event, repr=False)

    def to_status_dict(self) -> dict[str, Any]:
        pct = int(round((self.completed / max(1, self.total)) * 100)) if self.status != "done" else 100
        return {
            "batch_id": self.batch_id,
            "status": self.status,
            "total": self.total,
            "completed": self.completed,
            "succeeded": self.succeeded,
            "failed": self.failed,
            "progress": pct,
            "current_step": self.current_step,
            "has_zip": bool(self.zip_bytes),
            "items": [
                {
                    "image_id": it.image_id,
                    "display_name": it.display_name,
                    "status": it.status,
                    "output_image_id": it.output_image_id,
                    "output_filename": it.output_filename,
                    "size_bytes": it.size_bytes,
                    "error": it.error,
                }
                for it in self.items
            ],
        }


class PhotoBatchManager:
    """Sequential memory-safe batch runner processing one photo at a time with fault isolation."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._jobs: dict[str, PhotoBatchJob] = {}
        self._q: queue.Queue[tuple[PhotoBatchJob, Callable[[PhotoBatchJob], None]]] = queue.Queue()
        self._started = False

    def _ensure_worker(self) -> None:
        with self._lock:
            if self._started:
                return
            self._started = True
            threading.Thread(target=self._loop, name="photo-batch-worker", daemon=True).start()

    def _loop(self) -> None:
        while True:
            job, fn = self._q.get()
            try:
                if job.cancel_event.is_set():
                    with self._lock:
                        job.status = "cancelled"
                    continue
                with self._lock:
                    job.status = "running"
                fn(job)
            except Exception as exc:
                with self._lock:
                    job.status = "error"
                    job.current_step = f"Batch error: {exc}"
            finally:
                self._q.task_done()

    def enqueue_batch(
        self,
        *,
        image_items: list[tuple[str, str]],  # (image_id, display_name)
        owner_session_id: str,
        chain_fn: Callable[[str], tuple[bytes, str, dict[str, Any]]],
        store: TempFileStore,
        naming_prefix: str = "edited_",
    ) -> PhotoBatchJob:
        if not image_items or len(image_items) > MAX_BATCH_FILES:
            raise PhotoStudioError(
                f"Batch supports between 1 and {MAX_BATCH_FILES} photos.",
                code="INVALID_BATCH_COUNT",
                status_code=400,
            )
        self._ensure_worker()
        bid = str(uuid.uuid4())
        batch = PhotoBatchJob(
            batch_id=bid,
            owner_session_id=owner_session_id or "default",
            total=len(image_items),
            items=[BatchItemResult(image_id=iid, display_name=dname, status="pending") for iid, dname in image_items],
        )
        with self._lock:
            self._jobs[bid] = batch

        def _run(b: PhotoBatchJob) -> None:
            zbuf = io.BytesIO()
            seen_names: set[str] = set()
            with zipfile.ZipFile(zbuf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                for idx, item in enumerate(b.items):
                    if b.cancel_event.is_set():
                        item.status = "skipped"
                        continue
                    with self._lock:
                        b.current_step = f"Processing {idx + 1}/{b.total}"
                    try:
                        out_bytes, out_ext, meta = chain_fn(item.image_id)
                        stem = Path(item.display_name).stem or f"photo_{idx + 1}"
                        fname = f"{naming_prefix}{stem}.{out_ext}"
                        if fname in seen_names:
                            fname = f"{naming_prefix}{stem}_{idx + 1}.{out_ext}"
                        seen_names.add(fname)

                        target_store = getattr(store, "raw", store)
                        out_rec = target_store.save_image(
                            out_bytes,
                            ext=out_ext,
                            mime_type=f"image/{'jpeg' if out_ext == 'jpg' else out_ext}",
                            width=int(meta.get("width", 1)),
                            height=int(meta.get("height", 1)),
                            mode="RGB",
                            has_alpha=bool(meta.get("has_alpha", False)),
                            parent_id=item.image_id,
                            op="photo_studio_batch",
                            owner_session_id=b.owner_session_id,
                            extra={"display_name": fname},
                        )
                        zf.writestr(fname, out_bytes)
                        item.status = "ok"
                        item.output_image_id = out_rec.image_id
                        item.output_filename = fname
                        item.size_bytes = len(out_bytes)
                        with self._lock:
                            b.succeeded += 1
                    except Exception as exc:
                        # Isolate failure cleanly so one bad file NEVER stops the batch
                        item.status = "error"
                        item.error = getattr(exc, "message", str(exc)) or "Processing error"
                        with self._lock:
                            b.failed += 1
                    finally:
                        with self._lock:
                            b.completed += 1

            with self._lock:
                if b.cancel_event.is_set():
                    b.status = "cancelled"
                    b.current_step = "Cancelled by user"
                else:
                    b.status = "done"
                    b.current_step = f"Finished ({b.succeeded} ok, {b.failed} failed)"
                if b.succeeded > 0:
                    b.zip_bytes = zbuf.getvalue()

        self._q.put((batch, _run))
        return batch

    def get_batch(self, batch_id: str, *, session_id: str | None = None) -> PhotoBatchJob:
        with self._lock:
            b = self._jobs.get(batch_id)
            if b is None:
                raise PhotoStudioError("Batch job not found.", code="BATCH_NOT_FOUND", status_code=404)
            if session_id is not None and b.owner_session_id != session_id:
                raise AccessDeniedError("Access denied: batch belongs to another session.")
            return b

    def cancel_batch(self, batch_id: str, *, session_id: str | None = None) -> PhotoBatchJob:
        b = self.get_batch(batch_id, session_id=session_id)
        b.cancel_event.set()
        with self._lock:
            if b.status in ("queued", "running"):
                b.status = "cancelled"
                b.current_step = "Cancelled by user"
        return b
