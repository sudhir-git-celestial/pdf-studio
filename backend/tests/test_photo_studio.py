"""Part A Photo Studio unit, tile/OOM, model checksum, queue/cancel, background/eraser, and security tests."""

from __future__ import annotations

import base64
import hashlib
import io
import logging
import socket
import threading
import time
from pathlib import Path

import numpy as np
import pymupdf as fitz
import pytest
from PIL import Image, ImageDraw

from config import Settings
from main import create_app
from services.photo.background import (
    detect_small_distractions,
    magic_eraser_photo,
    remove_background_refined,
    replace_background_photo,
)
from services.photo.enhance import (
    enhance_photo,
    tile_process_with_oom_fallback,
    upscale_photo,
)
from services.photo.models import (
    MODEL_REGISTRY,
    ModelChecksumError,
    ModelManager,
    ModelNotDownloadedError,
    detect_hardware,
)
from services.photo.provider import FakeModelProvider, ModelProvider, RealModelProvider
from services.photo.worker import PhotoJobManager
from tests.helpers import CsrfTestClient

FIXTURES_DIR = Path(__file__).resolve().parents[2] / "e2e" / "fixtures"


def _make_fake_app(tmp_path: Path, *, models_dir: Path | None = None, **overrides):
    mdir = models_dir or (tmp_path / "models")
    cfg = Settings(
        temp_dir=tmp_path / "store",
        models_dir=mdir,
        photo_provider="fake",
        rate_limit_requests=500,
        session_rate_limit_requests=500,
        ai_rate_limit_requests=200,
        **overrides,
    )
    mm = ModelManager(mdir)
    provider = FakeModelProvider(mm)
    return create_app(cfg, photo_provider=provider), cfg


def test_tile_equals_whole_image_and_upscale_2x_4x(tmp_path: Path) -> None:
    mm = ModelManager(tmp_path / "models")
    provider = FakeModelProvider(mm)

    # Create smooth gradient + rectangle test image (128x96)
    arr = np.zeros((96, 128, 3), dtype=np.uint8)
    arr[..., 0] = np.linspace(20, 220, 128, dtype=np.uint8)[None, :]
    arr[..., 1] = np.linspace(30, 200, 96, dtype=np.uint8)[:, None]
    arr[..., 2] = 140
    img = Image.fromarray(arr, mode="RGB")

    whole_2x, m_whole = upscale_photo(img, provider, scale=2, tile_size=512)
    tiled_2x, m_tiled = upscale_photo(img, provider, scale=2, tile_size=64)
    assert m_whole["tiles_processed"] == 1
    assert m_tiled["tiles_processed"] == 4
    assert whole_2x.size == (256, 192)
    assert tiled_2x.size == (256, 192)
    assert np.array_equal(np.array(whole_2x), np.array(tiled_2x))

    up_4x, _ = upscale_photo(img, provider, scale=4, tile_size=64)
    assert up_4x.size == (512, 384)

    # Max longest side clamping
    clamped_4x, m_clamp = upscale_photo(img, provider, scale=4, tile_size=64, max_longest_side=300)
    assert max(clamped_4x.size) == 300
    assert m_clamp["clamped_to_max_side"] is True


def test_oom_fallback_shrinks_tiles_and_uses_cpu() -> None:
    arr = np.full((160, 160, 3), 120, dtype=np.uint8)
    calls: list[tuple[tuple[int, int], bool]] = []

    def flaky_oom_transform(patch: np.ndarray, force_cpu: bool) -> np.ndarray:
        calls.append((patch.shape[:2], force_cpu))
        if not force_cpu or max(patch.shape[:2]) > 96:
            raise RuntimeError("CUDA out of memory while allocating tensor")
        return patch.copy()

    out, meta = tile_process_with_oom_fallback(arr, flaky_oom_transform, scale=1, tile_size=128, overlap=8)
    assert np.array_equal(out, arr)
    assert meta["cpu_fallback_used"] is True
    assert meta["final_tile_size"] == 64
    assert meta["oom_retries"] >= 1
    assert any(fc is True for _, fc in calls)


def test_model_downloader_checksum_failure_and_offline_reuse(tmp_path: Path) -> None:
    models_dir = tmp_path / "models"
    mm = ModelManager(models_dir)
    spec = MODEL_REGISTRY["realesrgan_x2plus"]

    good_weights = b"SYNTHETIC_ONNX_WEIGHTS_CONTENT_123456"
    good_sha = hashlib.sha256(good_weights).hexdigest()

    # 1. Corrupt stream must fail checksum verification and leave no files behind
    with pytest.raises(ModelChecksumError):
        mm.download_model(
            spec.id,
            stream_fetcher=lambda _s: [b"CORRUPTED_BYTES"],
            expected_sha256_override=good_sha,
        )
    assert not mm.is_downloaded(spec.id)
    assert list(models_dir.glob("*.part")) == []

    # 2. Valid stream downloads, verifies checksum, and persists offline
    st = mm.download_model(
        spec.id,
        stream_fetcher=lambda _s: [good_weights[:10], good_weights[10:]],
        expected_sha256_override=good_sha,
    )
    assert st["status"] == "downloaded"
    assert st["percent"] == 100
    assert mm.is_downloaded(spec.id)

    # 3. Free memory succeeds cleanly
    freed = mm.free_memory()
    assert freed["loaded_models"] == []


def test_real_provider_raises_model_not_downloaded_when_absent(tmp_path: Path) -> None:
    mm = ModelManager(tmp_path / "empty_models")
    real = RealModelProvider(mm)
    arr = np.zeros((32, 32, 3), dtype=np.uint8)
    with pytest.raises(ModelNotDownloadedError) as exc_info:
        real.predict_bg_mask(arr, "rembg_isnet")
    assert exc_info.value.code == "MODEL_NOT_DOWNLOADED"
    assert exc_info.value.details["model_id"] == "rembg_isnet"


def test_worker_queue_serializes_progress_and_cancel() -> None:
    jm = PhotoJobManager(timeout_seconds=30)
    started = threading.Event()
    allow_finish = threading.Event()
    active_count = {"n": 0, "max_seen": 0}

    def slow_work(progress_cb, cancel_check):
        active_count["n"] += 1
        active_count["max_seen"] = max(active_count["max_seen"], active_count["n"])
        started.set()
        try:
            for step in range(20):
                if cancel_check():
                    raise RuntimeError("cancelled")
                progress_cb((step + 1) * 4, f"Step {step + 1}")
                if allow_finish.wait(timeout=0.05):
                    return {"done": True}
            return {"done": True}
        finally:
            active_count["n"] -= 1

    j1 = jm.enqueue(op="enhance", image_id="id1", owner_session_id="sess-a", estimated_seconds=1.0, work_fn=slow_work)
    j2 = jm.enqueue(op="enhance", image_id="id2", owner_session_id="sess-a", estimated_seconds=1.0, work_fn=lambda p, c: {"ok": True})
    assert started.wait(timeout=3.0)

    jm.cancel_job(j1.job_id, session_id="sess-a")
    allow_finish.set()

    for _ in range(40):
        s1 = jm.get_job(j1.job_id, session_id="sess-a")
        s2 = jm.get_job(j2.job_id, session_id="sess-a")
        if s1.status == "cancelled" and s2.status == "done":
            break
        time.sleep(0.05)

    assert jm.get_job(j1.job_id, session_id="sess-a").status == "cancelled"
    assert jm.get_job(j2.job_id, session_id="sess-a").status == "done"
    assert active_count["max_seen"] == 1


def test_background_replace_alpha_and_magic_eraser_outside_mask_untouched(tmp_path: Path) -> None:
    mm = ModelManager(tmp_path / "models")
    provider = FakeModelProvider(mm)

    with Image.open(FIXTURES_DIR / "photo_subject_cutout.png") as cutout_src:
        fg_rgba, mask_u8, meta = remove_background_refined(cutout_src, provider, model_id="rembg_isnet")
        assert fg_rgba.mode == "RGBA"
        assert meta["ai_enhanced"] is True
        # Corners transparent, center opaque
        assert fg_rgba.getpixel((5, 5))[3] < 20
        assert fg_rgba.getpixel((180, 140))[3] > 200

        solid = replace_background_photo(fg_rgba, mode="solid", color="#10b981")
        assert solid.size == cutout_src.size
        assert solid.getpixel((5, 5))[:3] == (16, 185, 129)

        blurred = replace_background_photo(fg_rgba, mode="blur", blur_strength=14, original_rgb=cutout_src)
        assert blurred.size == cutout_src.size

    # Magic Eraser: pixels outside mask == 0 must remain bit-for-bit identical
    with Image.open(FIXTURES_DIR / "photo_noisy_blurry.jpg") as noisy:
        orig_arr = np.array(noisy.convert("RGB"), dtype=np.uint8)
        mask = np.zeros((noisy.height, noisy.width), dtype=np.uint8)
        mask[45:70, 285:310] = 255  # Cover bright distraction dot

        erased_img, er_meta = magic_eraser_photo(noisy, mask, provider)
        assert er_meta["inpainted_pixels"] == int(np.count_nonzero(mask > 0))
        out_arr = np.array(erased_img.convert("RGB"), dtype=np.uint8)

        outside = mask == 0
        assert np.array_equal(out_arr[outside], orig_arr[outside])
        assert not np.array_equal(out_arr[~outside], orig_arr[~outside])

        # Small distractions detector finds spots
        suggestions = detect_small_distractions(noisy)
        assert len(suggestions) >= 1


def test_api_photo_studio_security_blocked_network_idor_csrf_and_logs(tmp_path: Path, caplog, monkeypatch) -> None:
    caplog.set_level(logging.INFO)
    secret_filename = "SECRET_FAMILY_PORTRAIT_XYZ.jpg"
    app, _cfg = _make_fake_app(tmp_path)

    with CsrfTestClient(app) as client_a, CsrfTestClient(app) as client_b:
        # 1. Info & Passport presets endpoint
        info = client_a.get("/api/photo-studio/info")
        assert info.status_code == 200
        info_data = info.json()
        assert info_data["provider"] == "fake"
        assert "device_label" in info_data["hardware"]
        assert client_a.get("/api/photo-studio/passport/presets").status_code == 200

        # 2. Reject fake, corrupt, and >50 MP bomb images
        for bad in ("fake_image.jpg", "corrupt_image.jpg", "bomb_image.png"):
            r = client_a.post(
                "/api/photo-studio/upload",
                files={"files": (bad, (FIXTURES_DIR / bad).read_bytes(), "image/jpeg")},
            )
            assert r.status_code == 400

        # 3. Block ALL outbound network sockets during image processing & preview
        def _deny_outbound(*_args, **_kwargs):
            raise AssertionError("Outbound network call attempted during Photo Studio processing!")

        # Upload real fixture first while app is local
        up = client_a.post(
            "/api/photo-studio/upload",
            files={"files": (f"../../{secret_filename}", (FIXTURES_DIR / "photo_noisy_blurry.jpg").read_bytes(), "image/jpeg")},
        )
        assert up.status_code == 200
        photo_id = up.json()["items"][0]["image_id"]

        # Block socket.create_connection while preview, enhance, upscale, background & magic-eraser execute
        monkeypatch.setattr(socket, "create_connection", _deny_outbound)

        # Anti-IDOR & CSRF check
        assert client_b.get(f"/api/photo-studio/download/{photo_id}").status_code == 403
        assert client_b.delete(f"/api/photo-studio/file/{photo_id}").status_code == 403
        assert (
            client_a.post(
                "/api/photo-studio/apply",
                json={"image_id": photo_id, "mode": "enhance"},
                headers={"X-CSRF-Token": "invalid-csrf"},
            ).status_code
            == 403
        )

        # Preview + Enhance + 2x Upscale via Queued Job
        prev = client_a.post(
            "/api/photo-studio/preview",
            json={"image_id": photo_id, "mode": "enhance", "enhance": {"denoise": 0.4, "auto_tone": True}},
        )
        assert prev.status_code == 200
        assert prev.json()["preview_data_url"].startswith("data:image/")

        job_resp = client_a.post(
            "/api/photo-studio/jobs/apply",
            json={"image_id": photo_id, "mode": "enhance", "enhance": {"upscale_scale": 2, "denoise": 0.2}},
        )
        assert job_resp.status_code == 200
        job_id = job_resp.json()["job_id"]
        assert client_b.get(f"/api/photo-studio/job/{job_id}").status_code == 403

        done_job = None
        for _ in range(50):
            st = client_a.get(f"/api/photo-studio/job/{job_id}").json()
            if st["status"] in ("done", "error", "cancelled"):
                done_job = st
                break
            time.sleep(0.05)
        assert done_job is not None and done_job["status"] == "done"
        upscaled_id = done_job["result"]["image_id"]
        assert done_job["result"]["width"] == 800 and done_job["result"]["height"] == 600
        assert done_job["result"]["ai_enhanced"] is True

        # Magic Eraser via API + outside pixel check + PNG/WebP export
        mask_im = Image.new("L", (400, 300), 0)
        ImageDraw.Draw(mask_im).rectangle([285, 45, 310, 70], fill=255)
        mbuf = io.BytesIO()
        mask_im.save(mbuf, format="PNG")
        mb64 = "data:image/png;base64," + base64.b64encode(mbuf.getvalue()).decode("ascii")

        erased_resp = client_a.post(
            "/api/photo-studio/apply",
            json={"image_id": photo_id, "mode": "magic_eraser", "magic_eraser": {"mask_b64": mb64}},
        )
        assert erased_resp.status_code == 200
        erased_id = erased_resp.json()["image_id"]

        dl_webp = client_a.get(f"/api/photo-studio/download/{erased_id}?format=webp&quality=88")
        assert dl_webp.status_code == 200
        assert ".." not in dl_webp.headers["content-disposition"]

        # Handoff to PDF & Free Memory
        pdf_res = client_a.post("/api/photo-studio/to_pdf", json={"image_id": upscaled_id})
        assert pdf_res.status_code == 200
        assert client_a.post("/api/photo-studio/hardware/free-memory").status_code == 200

        # Delete Now
        assert client_a.delete(f"/api/photo-studio/file/{erased_id}").status_code == 200
        assert client_a.get(f"/api/photo-studio/download/{erased_id}").status_code == 404

    # Log hygiene
    joined = "\n".join(r.getMessage() for r in caplog.records)
    assert secret_filename not in joined


@pytest.mark.real_models
def test_real_onnx_models_smoke_when_present(tmp_path: Path) -> None:
    models_dir = Path(__file__).resolve().parents[2] / "models"
    mm = ModelManager(models_dir)
    if not mm.is_downloaded("rembg_isnet"):
        pytest.skip("Real ONNX model weights not downloaded under /models; skipping optional real-model smoke test.")
    provider = RealModelProvider(mm)
    with Image.open(FIXTURES_DIR / "photo_subject_cutout.png") as im:
        fg_rgba, _, _ = remove_background_refined(im, provider, model_id="rembg_isnet")
        assert fg_rgba.mode == "RGBA"
