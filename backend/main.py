"""PDF Studio FastAPI application entrypoint."""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from config import Settings, get_settings
from middleware import RateLimitMiddleware, RateLimiter
from routers.files import register_exception_handlers, router as files_router
from services.ocr import OcrJobManager, check_tesseract_startup
from services.store import TempFileStore

# Operational logger only: never log PDF contents or uploaded file bytes.
logger = logging.getLogger("pdf_studio")


async def _cleanup_loop(store: TempFileStore, interval_seconds: int) -> None:
    while True:
        await asyncio.sleep(max(1, interval_seconds))
        removed = store.cleanup_expired()
        if removed:
            logger.info("Expired file cleanup removed %d file(s).", removed)


def create_app(custom_settings: Settings | None = None, static_dir: Path | None = None) -> FastAPI:
    """Create and configure a FastAPI instance (used in runtime and tests)."""
    settings = custom_settings or get_settings()
    store = TempFileStore(settings.temp_dir, ttl_seconds=settings.file_ttl_seconds)
    limiter = RateLimiter(
        max_requests=settings.rate_limit_requests,
        window_seconds=settings.rate_limit_window_seconds,
    )
    ocr_manager = OcrJobManager()
    tesseract_info = check_tesseract_startup()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        cleanup_task = asyncio.create_task(
            _cleanup_loop(store, settings.cleanup_interval_seconds)
        )
        try:
            yield
        finally:
            cleanup_task.cancel()
            with suppress(asyncio.CancelledError):
                await cleanup_task

    app = FastAPI(
        title="PDF Studio API",
        version="0.1.0",
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.store = store
    app.state.limiter = limiter
    app.state.ocr_manager = ocr_manager
    app.state.tesseract_info = tesseract_info

    app.add_middleware(RateLimitMiddleware, limiter=limiter)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
    )

    register_exception_handlers(app)

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    app.include_router(files_router)

    # Optional static frontend mount when built inside Docker (port 7860)
    resolved_static = static_dir if static_dir is not None else Path(__file__).resolve().parent / "static"
    if resolved_static.is_dir():
        app.mount("/", StaticFiles(directory=str(resolved_static), html=True), name="static")

    return app


app = create_app()
