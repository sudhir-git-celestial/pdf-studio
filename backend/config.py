"""Application configuration loaded from environment variables."""

from __future__ import annotations

import os
import secrets
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

_DEFAULT_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5175",
    "http://127.0.0.1:5175",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "http://localhost:7860",
    "http://127.0.0.1:7860",
]

_PROCESS_SECRET = secrets.token_hex(32)


def _parse_origins(raw: str | None) -> list[str]:
    if not raw:
        return list(_DEFAULT_ORIGINS)
    # Security rule: never allow wildcard '*' CORS origins
    parsed = [
        origin.strip()
        for origin in raw.split(",")
        if origin.strip() and origin.strip() != "*"
    ]
    return parsed or list(_DEFAULT_ORIGINS)


def _parse_bool(raw: str | None, default: bool = False) -> bool:
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _env_first(*names: str) -> str | None:
    for name in names:
        val = os.getenv(name)
        if val is not None and val.strip() != "":
            return val.strip()
    return None


def _resolve_max_file_bytes() -> int:
    mb_raw = _env_first("MAX_UPLOAD_MB")
    if mb_raw is not None:
        return max(1, int(mb_raw)) * 1024 * 1024
    return int(_env_first("PDF_STUDIO_MAX_FILE_BYTES") or str(15 * 1024 * 1024))


def _resolve_session_secret() -> tuple[str, bool]:
    explicit = _env_first("SESSION_SECRET", "PDF_STUDIO_SESSION_SECRET")
    if explicit and explicit != "change-this-to-a-long-random-secret-in-production":
        return explicit, True
    return _PROCESS_SECRET, False


@dataclass
class Settings:
    """Runtime settings for the PDF Studio backend."""

    is_production: bool = field(
        default_factory=lambda: _parse_bool(os.getenv("PDF_STUDIO_PRODUCTION"), False)
        or (os.getenv("ENVIRONMENT", "").strip().lower() == "production")
        or bool(os.getenv("SPACE_ID"))
    )
    max_file_size_bytes: int = field(default_factory=_resolve_max_file_bytes)
    max_upload_pages: int = int(os.getenv("PDF_STUDIO_MAX_UPLOAD_PAGES", "300"))
    max_page_dimension_pt: float = float(
        os.getenv("PDF_STUDIO_MAX_PAGE_DIMENSION_PT", "14400.0")
    )
    max_render_dpi: int = int(os.getenv("PDF_STUDIO_MAX_RENDER_DPI", "600"))
    max_render_pixels: int = int(
        os.getenv("PDF_STUDIO_MAX_RENDER_PIXELS", "40000000")
    )
    max_image_upload_bytes: int = int(
        os.getenv("PDF_STUDIO_MAX_IMAGE_BYTES", str(5 * 1024 * 1024))
    )
    max_image_dimension_px: int = int(
        os.getenv("PDF_STUDIO_MAX_IMAGE_DIM_PX", "4000")
    )
    rembg_max_dimension_px: int = int(
        os.getenv("PDF_STUDIO_REMBG_MAX_DIM_PX", "2048")
    )
    max_image_tools_file_bytes: int = int(
        os.getenv("PDF_STUDIO_MAX_IMAGE_TOOLS_BYTES", str(25 * 1024 * 1024))
    )
    max_image_tools_pixels: int = int(
        os.getenv("PDF_STUDIO_MAX_IMAGE_TOOLS_PIXELS", "50000000")
    )
    image_tools_retention_mode: str = os.getenv(
        "PDF_STUDIO_IMAGE_TOOLS_RETENTION", "auto_30m"
    ).strip().lower()
    file_ttl_seconds: int = int(os.getenv("PDF_STUDIO_FILE_TTL_SECONDS", str(30 * 60)))
    cleanup_interval_seconds: int = int(
        os.getenv("PDF_STUDIO_CLEANUP_INTERVAL_SECONDS", "300")
    )
    temp_dir: Path = Path(
        os.getenv(
            "PDF_STUDIO_TMP_DIR",
            str(Path(tempfile.gettempdir()) / "pdf_studio_store"),
        )
    )
    static_dir: Path | None = field(
        default_factory=lambda: Path(os.environ["PDF_STUDIO_STATIC_DIR"])
        if _env_first("PDF_STUDIO_STATIC_DIR")
        else None
    )
    cors_origins: list[str] = field(
        default_factory=lambda: _parse_origins(_env_first("ALLOWED_ORIGIN", "PDF_STUDIO_CORS_ORIGINS"))
    )
    session_secret: str = field(default_factory=lambda: _resolve_session_secret()[0])
    session_secret_configured: bool = field(default_factory=lambda: _resolve_session_secret()[1])
    cookie_secure: bool = _parse_bool(os.getenv("PDF_STUDIO_COOKIE_SECURE"), False)
    download_url_ttl_seconds: int = int(
        os.getenv("PDF_STUDIO_DOWNLOAD_URL_TTL_SECONDS", "300")
    )
    rate_limit_requests: int = int(
        os.getenv("PDF_STUDIO_RATE_LIMIT_REQUESTS", "180")
    )
    session_rate_limit_requests: int = int(
        os.getenv("PDF_STUDIO_SESSION_RATE_LIMIT_REQUESTS", "180")
    )
    rate_limit_window_seconds: int = int(
        os.getenv("PDF_STUDIO_RATE_LIMIT_WINDOW_SECONDS", "60")
    )
    gemini_api_key: str | None = field(
        default_factory=lambda: (os.getenv("GEMINI_API_KEY") or "").strip() or None
    )
    gemini_model: str = field(
        default_factory=lambda: (os.getenv("GEMINI_MODEL") or "gemini-2.5-flash").strip()
    )
    ai_provider: str = field(
        default_factory=lambda: (os.getenv("PDF_STUDIO_AI_PROVIDER") or "auto").strip().lower()
    )
    ai_rate_limit_requests: int = int(
        os.getenv("PDF_STUDIO_AI_RATE_LIMIT_REQUESTS", "30")
    )
    ai_rate_limit_window_seconds: int = int(
        os.getenv("PDF_STUDIO_AI_RATE_LIMIT_WINDOW_SECONDS", "60")
    )
    ai_daily_quota: int = int(os.getenv("PDF_STUDIO_AI_DAILY_QUOTA", "100"))
    max_concurrent_jobs_per_session: int = int(
        os.getenv("PDF_STUDIO_MAX_CONCURRENT_JOBS_PER_SESSION", "2")
    )
    max_global_jobs: int = int(
        _env_first("PDF_STUDIO_MAX_HEAVY_JOBS", "PDF_STUDIO_MAX_GLOBAL_JOBS") or "2"
    )
    turnstile_enabled: bool = _parse_bool(
        _env_first("TURNSTILE_ENABLED", "PDF_STUDIO_TURNSTILE_ENABLED"), False
    )
    turnstile_secret_key: str | None = field(
        default_factory=lambda: _env_first("TURNSTILE_SECRET_KEY", "PDF_STUDIO_TURNSTILE_SECRET_KEY")
    )
    abuse_contact_email: str = os.getenv(
        "PDF_STUDIO_ABUSE_EMAIL", "abuse@pdfstudio.local"
    )
    models_dir: Path = field(
        default_factory=lambda: Path(
            _env_first("PDF_STUDIO_MODELS_DIR")
            or str(Path(__file__).resolve().parent.parent / "models")
        )
    )
    photo_provider: str = field(
        default_factory=lambda: (_env_first("PDF_STUDIO_PHOTO_PROVIDER") or "auto").strip().lower()
    )
    photo_max_output_dim_px: int = field(
        default_factory=lambda: int(_env_first("PDF_STUDIO_PHOTO_MAX_OUTPUT_DIM_PX") or "8000")
    )
    photo_job_timeout_seconds: int = field(
        default_factory=lambda: int(_env_first("PDF_STUDIO_PHOTO_JOB_TIMEOUT_SECONDS") or "180")
    )
    photo_idle_unload_seconds: int = field(
        default_factory=lambda: int(_env_first("PDF_STUDIO_PHOTO_IDLE_UNLOAD_SECONDS") or "180")
    )


def validate_startup_config(settings: Settings) -> None:
    """Fail fast in production if mandatory security settings are missing or unsafe."""
    if settings.is_production and not settings.session_secret_configured:
        raise RuntimeError(
            "FATAL: SESSION_SECRET must be set to a strong secret when running in production."
        )


def get_settings() -> Settings:
    """Return a fresh Settings instance reflecting current environment variables."""
    return Settings()
