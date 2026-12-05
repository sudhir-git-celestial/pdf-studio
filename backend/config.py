"""Application configuration loaded from environment variables."""

from __future__ import annotations

import os
import tempfile
from dataclasses import dataclass, field
from pathlib import Path


def _parse_origins(raw: str | None) -> list[str]:
    if not raw:
        return [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
            "http://127.0.0.1:4173",
            "http://localhost:7860",
            "http://127.0.0.1:7860",
        ]
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


@dataclass
class Settings:
    """Runtime settings for the PDF Studio backend."""

    max_file_size_bytes: int = int(
        os.getenv("PDF_STUDIO_MAX_FILE_BYTES", str(15 * 1024 * 1024))
    )
    file_ttl_seconds: int = int(os.getenv("PDF_STUDIO_FILE_TTL_SECONDS", str(30 * 60)))
    cleanup_interval_seconds: int = int(
        os.getenv("PDF_STUDIO_CLEANUP_INTERVAL_SECONDS", "60")
    )
    temp_dir: Path = Path(
        os.getenv(
            "PDF_STUDIO_TMP_DIR",
            str(Path(tempfile.gettempdir()) / "pdf_studio_store"),
        )
    )
    cors_origins: list[str] = field(
        default_factory=lambda: _parse_origins(os.getenv("PDF_STUDIO_CORS_ORIGINS"))
    )
    rate_limit_requests: int = int(
        os.getenv("PDF_STUDIO_RATE_LIMIT_REQUESTS", "180")
    )
    rate_limit_window_seconds: int = int(
        os.getenv("PDF_STUDIO_RATE_LIMIT_WINDOW_SECONDS", "60")
    )


def get_settings() -> Settings:
    """Return a fresh Settings instance reflecting current environment variables."""
    return Settings()
