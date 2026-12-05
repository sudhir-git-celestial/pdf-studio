"""Phase 10 Hugging Face Spaces deployment, SPA serving, config, and free-tier safety tests."""

from __future__ import annotations

import logging
import sys
import time
import types
from pathlib import Path

import pytest

from config import Settings
from main import create_app
from services.ai import FakeProvider
from services.security import ConcurrencyTracker, QuotaExceededError
from tests.helpers import CsrfTestClient


def test_production_requires_session_secret_and_works_without_gemini_key(tmp_path: Path, caplog) -> None:
    caplog.set_level(logging.INFO)

    # 1. Fail fast when production mode lacks SESSION_SECRET
    with pytest.raises(RuntimeError, match="SESSION_SECRET"):
        create_app(
            Settings(
                temp_dir=tmp_path,
                is_production=True,
                session_secret_configured=False,
            )
        )

    # 2. Starts cleanly with SESSION_SECRET and NO GEMINI_API_KEY
    app = create_app(
        Settings(
            temp_dir=tmp_path,
            is_production=True,
            session_secret="a" * 64,
            session_secret_configured=True,
            gemini_api_key=None,
            ai_provider="auto",
        )
    )
    with CsrfTestClient(app) as client:
        st = client.get("/api/ai/status")
        assert st.status_code == 200
        assert st.json()["configured"] is False
        assert st.json()["message"] == "AI not configured"

        # Simulate fresh browser hit via HTTPS reverse proxy (e.g. https://<user>-pdf-studio.hf.space)
        client.cookies.clear()
        sess = client.get("/api/session", headers={"X-Forwarded-Proto": "https"})
        assert sess.status_code == 200
        set_cookies = sess.headers.get_list("set-cookie")
        joined_cookies = "; ".join(set_cookies).lower()
        assert "pdf_studio_session=" in joined_cookies
        assert "httponly" in joined_cookies
        assert "secure" in joined_cookies
        assert "samesite=lax" in joined_cookies

    logs = "\n".join(r.getMessage() for r in caplog.records)
    assert "Startup check:" in logs
    assert "tesseract=" in logs
    assert "tmp_writable=True" in logs
    assert "a" * 64 not in logs


def test_spa_serving_cache_headers_deep_routes_and_api_404(tmp_path: Path) -> None:
    dist_dir = tmp_path / "dist"
    (dist_dir / "assets").mkdir(parents=True)
    (dist_dir / "index.html").write_text("<!doctype html><html><body>SPA Shell</body></html>", encoding="utf-8")
    (dist_dir / "sw.js").write_text("self.addEventListener('fetch', () => {});", encoding="utf-8")
    (dist_dir / "manifest.webmanifest").write_text('{"name":"PDF Studio"}', encoding="utf-8")
    (dist_dir / "assets" / "app-abc123.js").write_text("console.log('ok');", encoding="utf-8")

    # Pre-seed an old stale file in tmp_path to verify startup cleanup runs immediately
    store_dir = tmp_path / "tmp_store"
    store_dir.mkdir(parents=True)
    stale_file = store_dir / "old-stale.pdf"
    stale_file.write_bytes(b"%PDF-1.4\nstale")
    old_ts = time.time() - 3600
    import os
    os.utime(stale_file, (old_ts, old_ts))

    app = create_app(
        Settings(temp_dir=store_dir, file_ttl_seconds=1800, rate_limit_requests=300),
        static_dir=dist_dir,
        ai_provider=FakeProvider(),
    )
    with CsrfTestClient(app) as client:
        # Stale upload cleaned during lifespan startup
        assert not stale_file.exists()

        # Deep SPA route refresh returns index.html with no-cache
        deep = client.get("/workspace/deep/folder/page-2")
        assert deep.status_code == 200
        assert "SPA Shell" in deep.text
        assert "no-cache" in deep.headers.get("cache-control", "")

        # Hashed assets get long immutable cache headers
        asset = client.get("/assets/app-abc123.js")
        assert asset.status_code == 200
        assert "max-age=31536000" in asset.headers.get("cache-control", "")
        assert "immutable" in asset.headers.get("cache-control", "")

        # Service worker and manifest get no-cache
        sw = client.get("/sw.js")
        assert sw.status_code == 200
        assert "no-cache" in sw.headers.get("cache-control", "")

        manifest = client.get("/manifest.webmanifest")
        assert manifest.status_code == 200
        assert "no-cache" in manifest.headers.get("cache-control", "")

        # Unknown /api/* paths return JSON 404 (not SPA HTML!)
        api_404 = client.get("/api/does-not-exist/foo")
        assert api_404.status_code == 404
        assert api_404.json()["error"]["code"] == "NOT_FOUND"

        # SSE streaming chat works without compression buffering
        fixtures = Path(__file__).resolve().parents[2] / "e2e" / "fixtures"
        up = client.post(
            "/api/upload",
            files={"file": ("small.pdf", (fixtures / "small.pdf").read_bytes(), "application/pdf")},
        ).json()
        sse = client.post("/api/ai/chat", json={"file_id": up["file_id"], "message": "Summarize"})
        assert sse.status_code == 200
        assert "text/event-stream" in sse.headers.get("content-type", "")
        assert sse.headers.get("x-accel-buffering") == "no"
        assert "content-encoding" not in {k.lower() for k in sse.headers.keys()}


def test_heavy_job_global_queue_and_restart_session_recovery(tmp_path: Path, monkeypatch) -> None:
    tracker = ConcurrencyTracker(max_per_session=2, max_global=2)
    tracker.acquire("sess-1", wait_seconds=0.01)
    tracker.acquire("sess-2", wait_seconds=0.01)
    with pytest.raises(QuotaExceededError) as exc_info:
        tracker.acquire("sess-3", wait_seconds=0.05)
    assert exc_info.value.code == "GLOBAL_QUEUE_FULL"
    assert "busy" in exc_info.value.message.lower()
    tracker.release("sess-1")
    tracker.acquire("sess-3", wait_seconds=0.05)

    # Verify missing file after ephemeral container restart returns clear session expired message
    app = create_app(Settings(temp_dir=tmp_path, rate_limit_requests=300))
    with CsrfTestClient(app) as client:
        missing = client.get("/api/download/00000000-0000-4000-8000-000000000000.token1234567890")
        assert missing.status_code == 404
        assert missing.json()["error"]["code"] == "FILE_NOT_FOUND"
        assert "upload again" in missing.json()["error"]["message"].lower()

    # Verify rembg caches loaded session across repeated calls
    calls = {"new_session": 0, "remove": 0}

    class _DummyRembg:
        @staticmethod
        def new_session(_name="u2netp"):
            calls["new_session"] += 1
            return "cached-session"

        @staticmethod
        def remove(data, session=None):
            assert session == "cached-session"
            calls["remove"] += 1
            return data

    import services.image_ops as image_ops
    monkeypatch.setattr(image_ops, "_REMBG_SESSION", None)
    monkeypatch.setitem(sys.modules, "rembg", _DummyRembg)

    sample_png = (Path(__file__).resolve().parents[2] / "e2e" / "fixtures" / "sample.png").read_bytes()
    image_ops.remove_background_optional(sample_png)
    image_ops.remove_background_optional(sample_png)
    assert calls["new_session"] == 1
    assert calls["remove"] == 2
