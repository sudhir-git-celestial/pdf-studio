"""PDF Studio FastAPI application entrypoint and Hugging Face Spaces SPA host."""

from __future__ import annotations

import asyncio
import logging
import sys
from contextlib import asynccontextmanager, suppress
from pathlib import Path

_BACKEND_DIR = str(Path(__file__).resolve().parent)
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from fastapi import APIRouter, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from config import Settings, get_settings, validate_startup_config
from middleware import (
    RateLimitMiddleware,
    RateLimiter,
    RequestSizeLimitMiddleware,
    SecurityHeadersMiddleware,
    SessionAndCsrfMiddleware,
    error_response,
)
from routers.files import register_exception_handlers, router as files_router
from routers.image import router as image_router
from routers.image_tools import router as image_tools_router
from routers.photo_studio import router as photo_studio_router
from services.ai import AIProvider, resolve_ai_provider
from services.fonts import list_available_fonts
from services.ocr import OcrJobManager, check_tesseract_startup
from services.photo import PhotoBatchManager
from services.photo.models import ModelManager
from services.photo.provider import ModelProvider, resolve_photo_provider
from services.photo.worker import PhotoJobManager
from services.security import ConcurrencyTracker, DailyQuotaTracker
from services.store import TempFileStore
from services.translate import TranslateJobManager

# Operational logger only: never log file contents, prompts, or secrets.
logger = logging.getLogger("pdf_studio")


def _verify_temp_dir_writable(temp_dir: Path) -> bool:
    """Confirm the temporary upload directory exists and is writable."""
    temp_dir.mkdir(parents=True, exist_ok=True)
    probe = temp_dir / ".write_probe"
    try:
        probe.write_bytes(b"ok")
        probe.unlink(missing_ok=True)
        return True
    except OSError:
        return False


def _resolve_static_dir(static_dir: Path | None, settings: Settings) -> Path | None:
    """Locate built frontend directory (`frontend/dist` or `backend/static`)."""
    candidates = [
        static_dir,
        settings.static_dir,
        Path(__file__).resolve().parents[1] / "frontend" / "dist",
        Path(__file__).resolve().parent / "static",
    ]
    for cand in candidates:
        if cand is not None and cand.is_dir() and (cand / "index.html").is_file():
            return cand.resolve()
    return None


async def _cleanup_loop(store: TempFileStore, interval_seconds: int) -> None:
    while True:
        await asyncio.sleep(max(1, interval_seconds))
        removed = store.cleanup_expired()
        if removed:
            logger.info("Expired file cleanup removed %d file(s).", removed)


def create_app(
    custom_settings: Settings | None = None,
    static_dir: Path | None = None,
    ai_provider: AIProvider | None = None,
    photo_provider: ModelProvider | None = None,
) -> FastAPI:
    """Create and configure a FastAPI instance (used in runtime and tests)."""
    settings = custom_settings or get_settings()
    validate_startup_config(settings)

    store = TempFileStore(settings.temp_dir, ttl_seconds=settings.file_ttl_seconds)
    limiter = RateLimiter(
        max_requests=settings.rate_limit_requests,
        window_seconds=settings.rate_limit_window_seconds,
    )
    session_limiter = RateLimiter(
        max_requests=settings.session_rate_limit_requests,
        window_seconds=settings.rate_limit_window_seconds,
    )
    ocr_limiter = RateLimiter(
        max_requests=max(10, settings.ai_rate_limit_requests),
        window_seconds=settings.rate_limit_window_seconds,
    )
    ai_limiter = RateLimiter(
        max_requests=settings.ai_rate_limit_requests,
        window_seconds=settings.ai_rate_limit_window_seconds,
    )
    ocr_manager = OcrJobManager()
    tesseract_info = check_tesseract_startup()
    resolved_ai_provider = resolve_ai_provider(settings, override_provider=ai_provider)
    translate_manager = TranslateJobManager()
    daily_quota = DailyQuotaTracker(settings.ai_daily_quota)
    concurrency_tracker = ConcurrencyTracker(
        max_per_session=settings.max_concurrent_jobs_per_session,
        max_global=settings.max_global_jobs,
    )
    photo_model_manager = ModelManager(
        settings.models_dir,
        idle_unload_seconds=settings.photo_idle_unload_seconds,
    )
    resolved_photo_provider = resolve_photo_provider(
        settings,
        photo_model_manager,
        override_provider=photo_provider,
    )
    photo_job_manager = PhotoJobManager(
        timeout_seconds=settings.photo_job_timeout_seconds,
    )
    photo_batch_manager = PhotoBatchManager()
    resolved_static = _resolve_static_dir(static_dir, settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        writable = _verify_temp_dir_writable(settings.temp_dir)
        removed_startup = store.cleanup_expired()
        available_fonts = sum(1 for f in list_available_fonts() if f["available"])
        total_fonts = len(list_available_fonts())
        logger.info(
            "Startup check: tesseract=%s langs=%s fonts=%d/%d ai_configured=%s provider=%s tmp_writable=%s expired_cleaned=%d spa=%s",
            tesseract_info.get("available"),
            tesseract_info.get("languages"),
            available_fonts,
            total_fonts,
            bool(resolved_ai_provider.is_configured()),
            resolved_ai_provider.name,
            writable,
            removed_startup,
            resolved_static is not None,
        )
        if not writable:
            raise RuntimeError(f"Temporary upload directory is not writable: {settings.temp_dir}")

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
    app.state.session_limiter = session_limiter
    app.state.ocr_limiter = ocr_limiter
    app.state.ai_limiter = ai_limiter
    app.state.ocr_manager = ocr_manager
    app.state.tesseract_info = tesseract_info
    app.state.ai_provider = resolved_ai_provider
    app.state.translate_manager = translate_manager
    app.state.daily_quota = daily_quota
    app.state.concurrency_tracker = concurrency_tracker
    app.state.photo_model_manager = photo_model_manager
    app.state.photo_provider = resolved_photo_provider
    app.state.photo_job_manager = photo_job_manager
    app.state.photo_batch_manager = photo_batch_manager

    # Middleware ordering (last added runs outermost)
    app.add_middleware(
        RateLimitMiddleware,
        limiter=limiter,
        ai_limiter=ai_limiter,
        session_limiter=session_limiter,
        ocr_limiter=ocr_limiter,
    )
    app.add_middleware(SessionAndCsrfMiddleware, settings=settings)
    app.add_middleware(
        RequestSizeLimitMiddleware,
        max_request_bytes=settings.max_file_size_bytes + 512 * 1024,
        image_tools_max_request_bytes=settings.max_image_tools_file_bytes * 10 + 1024 * 1024,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=["*"],
        expose_headers=["X-CSRF-Token"],
    )
    app.add_middleware(SecurityHeadersMiddleware)

    @app.middleware("http")
    async def static_cache_headers_middleware(request: Request, call_next):
        response = await call_next(request)
        p = request.url.path
        if p.startswith("/assets/"):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        elif p in ("/", "/index.html", "/sw.js", "/manifest.webmanifest") or p.startswith("/workbox-"):
            response.headers["Cache-Control"] = "no-cache"
        return response

    register_exception_handlers(app)

    api_router = APIRouter(prefix="/api")

    @api_router.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    api_router.include_router(files_router)
    api_router.include_router(image_router)
    api_router.include_router(image_tools_router)
    api_router.include_router(photo_studio_router)
    app.include_router(api_router)

    @app.api_route(
        "/api",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"],
        include_in_schema=False,
    )
    @app.api_route(
        "/api/{full_path:path}",
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"],
        include_in_schema=False,
    )
    async def unknown_api_route(full_path: str = "") -> JSONResponse:
        return error_response(404, "NOT_FOUND", "API endpoint not found.")

    if resolved_static is not None:
        assets_dir = resolved_static / "assets"
        if assets_dir.is_dir():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

        @app.get("/", include_in_schema=False)
        async def serve_spa_root() -> FileResponse:
            return FileResponse(
                resolved_static / "index.html",
                headers={"Cache-Control": "no-cache"},
            )

        @app.get("/{full_path:path}", include_in_schema=False)
        async def serve_spa_fallback(full_path: str) -> FileResponse:
            clean_rel = full_path.lstrip("/")
            if clean_rel and ".." not in clean_rel.split("/"):
                candidate = (resolved_static / clean_rel).resolve()
                try:
                    candidate.relative_to(resolved_static)
                except ValueError:
                    candidate = resolved_static / "index.html"
                if candidate.is_file():
                    no_cache = (
                        clean_rel in ("index.html", "sw.js", "manifest.webmanifest")
                        or clean_rel.startswith("workbox-")
                    )
                    headers = (
                        {"Cache-Control": "no-cache"}
                        if no_cache
                        else {"Cache-Control": "public, max-age=3600"}
                    )
                    return FileResponse(candidate, headers=headers)
            return FileResponse(
                resolved_static / "index.html",
                headers={"Cache-Control": "no-cache"},
            )

    return app


app = create_app()
