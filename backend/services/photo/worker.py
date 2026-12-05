"""Single-file-at-a-time queued Photo Studio job manager with progress, timeout & cancel."""

from __future__ import annotations

import logging
import queue
import threading
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Callable

from services.photo.models import PhotoStudioError, detect_hardware
from services.security import AccessDeniedError, ConcurrencyTracker
from services.store import TempFileStore

logger = logging.getLogger("pdf_studio.photo.worker")


@dataclass
class PhotoJob:
    job_id: str
    op: str
    image_id: str
    owner_session_id: str
    estimated_seconds: float
    device: str
    created_at: float = field(default_factory=time.time)
    status: str = "queued"  # queued | running | done | error | cancelled
    progress: int = 0
    stage: str = "Queued"
    result_meta: dict[str, Any] | None = None
    error_code: str | None = None
    error_message: str | None = None
    error_details: dict[str, Any] | None = None
    cancel_event: threading.Event = field(default_factory=threading.Event, repr=False)

    def to_status_dict(self) -> dict[str, Any]:
        return {
            "job_id": self.job_id,
            "op": self.op,
            "image_id": self.image_id,
            "status": self.status,
            "progress": self.progress,
            "stage": self.stage,
            "estimated_seconds": self.estimated_seconds,
            "device": self.device,
            "result": self.result_meta,
            "error": (
                {
                    "code": self.error_code or "JOB_FAILED",
                    "message": self.error_message or "Photo Studio job failed.",
                    "details": self.error_details or {},
                }
                if self.error_message
                else None
            ),
        }


class PhotoJobManager:
    """Sequential (1-at-a-time) queued background job runner for heavy Photo Studio operations."""

    def __init__(self, *, timeout_seconds: int = 180) -> None:
        self.timeout_seconds = max(10, int(timeout_seconds))
        self._lock = threading.Lock()
        self._jobs: dict[str, PhotoJob] = {}
        self._queue: queue.Queue[tuple[PhotoJob, Callable[..., dict[str, Any]], ConcurrencyTracker | None]] = queue.Queue()
        self._worker_started = False

    def _ensure_worker(self) -> None:
        with self._lock:
            if self._worker_started:
                return
            self._worker_started = True
            t = threading.Thread(target=self._worker_loop, name="photo-studio-queue", daemon=True)
            t.start()

    def queue_stats(self) -> dict[str, int]:
        with self._lock:
            queued = sum(1 for j in self._jobs.values() if j.status == "queued")
            running = sum(1 for j in self._jobs.values() if j.status == "running")
        return {"queued": queued, "running": running, "max_concurrent_workers": 1}

    def enqueue(
        self,
        *,
        op: str,
        image_id: str,
        owner_session_id: str,
        estimated_seconds: float,
        work_fn: Callable[[Callable[[int, str], None], Callable[[], bool]], dict[str, Any]],
        concurrency: ConcurrencyTracker | None = None,
    ) -> PhotoJob:
        self._ensure_worker()
        sid = owner_session_id or "default"
        if concurrency is not None:
            concurrency.acquire(sid)

        hw = detect_hardware()
        job = PhotoJob(
            job_id=str(uuid.uuid4()),
            op=op,
            image_id=image_id,
            owner_session_id=sid,
            estimated_seconds=estimated_seconds,
            device=hw["device_label"],
        )
        with self._lock:
            self._jobs[job.job_id] = job
        self._queue.put((job, work_fn, concurrency))
        logger.info("Queued Photo Studio job %s op=%s", job.job_id[:8], op)
        return job

    def get_job(self, job_id: str, *, session_id: str | None = None) -> PhotoJob:
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None:
                raise PhotoStudioError("Photo Studio job not found.", code="JOB_NOT_FOUND", status_code=404)
            if session_id is not None and job.owner_session_id != session_id:
                raise AccessDeniedError("Access denied: job belongs to another session.")
            return job

    def cancel_job(self, job_id: str, *, session_id: str | None = None) -> PhotoJob:
        job = self.get_job(job_id, session_id=session_id)
        job.cancel_event.set()
        with self._lock:
            if job.status in ("queued", "running"):
                job.status = "cancelled"
                job.stage = "Cancelled by user"
                job.error_code = "JOB_CANCELLED"
                job.error_message = "Job was cancelled."
        return job

    def _worker_loop(self) -> None:
        while True:
            job, work_fn, concurrency = self._queue.get()
            started = time.monotonic()
            try:
                if job.cancel_event.is_set() or job.status == "cancelled":
                    continue
                with self._lock:
                    job.status = "running"
                    job.progress = 5
                    job.stage = "Starting"

                def _progress(pct: int, stage: str) -> None:
                    with self._lock:
                        if job.status == "running":
                            job.progress = max(0, min(99, int(pct)))
                            job.stage = stage

                def _is_cancelled() -> bool:
                    if job.cancel_event.is_set():
                        return True
                    if (time.monotonic() - started) > self.timeout_seconds:
                        return True
                    return False

                result = work_fn(_progress, _is_cancelled)
                with self._lock:
                    if job.cancel_event.is_set():
                        job.status = "cancelled"
                        job.stage = "Cancelled by user"
                    else:
                        job.status = "done"
                        job.progress = 100
                        job.stage = "Completed"
                        job.result_meta = result
            except PhotoStudioError as exc:
                with self._lock:
                    if job.cancel_event.is_set() or exc.code == "JOB_CANCELLED":
                        job.status = "cancelled"
                        job.stage = "Cancelled by user"
                    else:
                        job.status = "error"
                        job.stage = "Failed"
                    job.error_code = exc.code
                    job.error_message = exc.message
                    job.error_details = exc.details
            except Exception:
                with self._lock:
                    if job.cancel_event.is_set():
                        job.status = "cancelled"
                        job.stage = "Cancelled by user"
                    else:
                        job.status = "error"
                        job.stage = "Failed"
                    job.error_code = "JOB_FAILED"
                    job.error_message = "Photo processing failed unexpectedly."
            finally:
                if concurrency is not None:
                    concurrency.release(job.owner_session_id)
                self._queue.task_done()
