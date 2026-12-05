"""Part B Photo Studio unit, Face HD paste-back, Retouch mask, Auto Enhance, and security tests."""

from __future__ import annotations

import logging
import socket
from pathlib import Path

import numpy as np
import pytest
from PIL import Image, ImageDraw

from config import Settings
from main import create_app
from services.photo.enhance import auto_enhance_chain
from services.photo.face import (
    STRONGER_WARNING,
    auto_crop_headshot,
    detect_faces_and_landmarks,
    polish_face_features,
    restore_faces_pipeline,
)
from services.photo.models import ModelManager, PhotoStudioError
from services.photo.provider import FakeModelProvider, RealModelProvider
from services.photo.retouch import RETOUCH_PRESETS, _build_skin_and_face_masks, retouch_faces
from tests.helpers import CsrfTestClient

FIXTURES_DIR = Path(__file__).resolve().parents[2] / "e2e" / "fixtures"


def _make_fake_app(tmp_path: Path):
    mdir = tmp_path / "models"
    cfg = Settings(
        temp_dir=tmp_path / "store",
        models_dir=mdir,
        photo_provider="fake",
        rate_limit_requests=500,
        session_rate_limit_requests=500,
        ai_rate_limit_requests=200,
    )
    mm = ModelManager(mdir)
    return create_app(cfg, photo_provider=FakeModelProvider(mm))


def test_face_detection_no_face_error_and_paste_back_mask_invariance(tmp_path: Path) -> None:
    mm = ModelManager(tmp_path / "models")
    provider = FakeModelProvider(mm)

    # 1. Synthetic non-face landscape -> 0 faces, restore raises NO_FACE_FOUND
    with Image.open(FIXTURES_DIR / "photo_noisy_blurry.jpg") as landscape:
        assert detect_faces_and_landmarks(landscape, provider) == []
        with pytest.raises(PhotoStudioError) as exc_info:
            restore_faces_pipeline(landscape, provider)
        assert exc_info.value.code == "NO_FACE_FOUND"

    # 2. Synthetic face illustration -> 1 numbered face, paste-back preserves far corner/background pixels bit-for-bit
    with Image.open(FIXTURES_DIR / "photo_face_synthetic.png") as face_im:
        faces = detect_faces_and_landmarks(face_im, provider)
        assert len(faces) == 1
        assert faces[0]["index"] == 1

        orig_arr = np.array(face_im.convert("RGB"), dtype=np.uint8)
        out_nat, meta_nat = restore_faces_pipeline(
            face_im,
            provider,
            method="codeformer",
            fidelity=0.7,
            stronger_mode=False,
            include_face_compares=True,
        )
        assert meta_nat["faces_restored"] == 1
        assert meta_nat["warning"] is None
        assert len(meta_nat["face_compares"]) == 1

        out_arr = np.array(out_nat.convert("RGB"), dtype=np.uint8)
        # Corners and bottom clothing region outside face ellipse mask must remain bit-for-bit untouched
        assert np.array_equal(out_arr[:30, :30], orig_arr[:30, :30])
        assert np.array_equal(out_arr[-30:, -30:], orig_arr[-30:, -30:])

        # Stronger mode attaches AI detail warning
        _out_strong, meta_strong = restore_faces_pipeline(
            face_im,
            provider,
            method="gfpgan_v1_4",
            strength=0.9,
            stronger_mode=True,
        )
        assert meta_strong["warning"] == STRONGER_WARNING


def test_headshot_crop_and_landmark_polish(tmp_path: Path) -> None:
    mm = ModelManager(tmp_path / "models")
    provider = FakeModelProvider(mm)

    with Image.open(FIXTURES_DIR / "photo_face_synthetic.png") as face_im:
        sq, _ = auto_crop_headshot(face_im, provider, preset="square", headroom=0.3, level_eyes=True)
        assert abs(sq.width - sq.height) <= 2

        port, _ = auto_crop_headshot(face_im, provider, preset="4:5", headroom=0.25)
        ratio = port.width / max(1, port.height)
        assert 0.72 <= ratio <= 0.88

        # Red-eye fix & eye brighten stay strictly outside the top-left corner
        # Draw a bright red pupil inside left eye for testing red-eye removal
        red_eye_im = face_im.copy()
        d = ImageDraw.Draw(red_eye_im)
        d.ellipse([126, 131, 134, 139], fill=(245, 20, 20))
        polished, pmeta = polish_face_features(
            red_eye_im,
            provider,
            red_eye=1.0,
            eye_brighten=0.3,
            teeth_whiten=0.3,
            under_eye_soften=0.3,
        )
        assert pmeta["faces_polished"] == 1
        assert polished.getpixel((130, 135))[0] < 200  # Red pixel neutralized
        # Outer background pixels completely untouched
        assert polished.getpixel((5, 5)) == red_eye_im.getpixel((5, 5))


def test_retouch_zero_strength_identical_and_outside_mask_untouched(tmp_path: Path) -> None:
    mm = ModelManager(tmp_path / "models")
    provider = FakeModelProvider(mm)

    with Image.open(FIXTURES_DIR / "photo_face_synthetic.png") as face_im:
        orig_arr = np.array(face_im.convert("RGB"), dtype=np.uint8)

        # 1. Strength 0 across all controls MUST return bit-identical image
        zero_out, z_meta = retouch_faces(
            face_im,
            provider,
            blemish=0.0,
            tone_evenness=0.0,
            shine_reduction=0.0,
            portrait_light=0.0,
            shadow_fill=0.0,
        )
        assert z_meta["faces_retouched"] == 0
        assert np.array_equal(np.array(zero_out.convert("RGB")), orig_arr)

        # 2. Clean/Studio preset retouch leaves all pixels strictly outside face mask untouched
        faces = detect_faces_and_landmarks(face_im, provider)
        _skin_m, face_m = _build_skin_and_face_masks((face_im.height, face_im.width), faces)
        studio_cfg = RETOUCH_PRESETS["studio"]
        ret_out, r_meta = retouch_faces(face_im, provider, **studio_cfg)
        assert r_meta["faces_retouched"] == 1
        ret_arr = np.array(ret_out.convert("RGB"), dtype=np.uint8)
        outside = face_m == 0.0
        assert np.array_equal(ret_arr[outside], orig_arr[outside])


def test_auto_enhance_chain_toggleable_steps(tmp_path: Path) -> None:
    mm = ModelManager(tmp_path / "models")
    provider = FakeModelProvider(mm)

    with Image.open(FIXTURES_DIR / "photo_face_synthetic.png") as face_im:
        out, meta = auto_enhance_chain(
            face_im,
            provider,
            enable_denoise=True,
            enable_face_restore=True,
            enable_upscale=True,
            enable_tone=True,
            enable_sharpen=False,
            upscale_scale=2,
        )
        assert out.size == (face_im.width * 2, face_im.height * 2)
        assert meta["steps_applied"] == ["denoise", "face_restore", "upscale_2x", "tone"]
        assert meta["ai_enhanced"] is True


def test_part_b_api_security_blocked_network_idor_and_no_landmark_logs(tmp_path: Path, caplog, monkeypatch) -> None:
    caplog.set_level(logging.INFO)
    app = _make_fake_app(tmp_path)

    with CsrfTestClient(app) as client_a, CsrfTestClient(app) as client_b:
        up = client_a.post(
            "/api/photo-studio/upload",
            files={"files": ("PRIVATE_HEADSHOT_123.png", (FIXTURES_DIR / "photo_face_synthetic.png").read_bytes(), "image/png")},
        )
        assert up.status_code == 200
        img_id = up.json()["items"][0]["image_id"]

        # Block outbound network sockets
        monkeypatch.setattr(
            socket,
            "create_connection",
            lambda *a, **kw: (_ for _ in ()).throw(AssertionError("Outbound network blocked!")),
        )

        # Anti-IDOR
        assert client_b.post("/api/photo-studio/face/detect", json={"image_id": img_id}).status_code == 403

        # Detect faces
        det = client_a.post("/api/photo-studio/face/detect", json={"image_id": img_id})
        assert det.status_code == 200
        assert det.json()["count"] == 1

        # Face HD + Retouch + Auto Enhance via API
        r_face = client_a.post(
            "/api/photo-studio/apply",
            json={
                "image_id": img_id,
                "mode": "face",
                "face": {"action": "restore", "restore_method": "codeformer", "fidelity": 0.7, "stronger_mode": True},
            },
        )
        assert r_face.status_code == 200
        assert r_face.json()["meta"]["warning"] == STRONGER_WARNING

        r_retouch = client_a.post(
            "/api/photo-studio/apply",
            json={"image_id": img_id, "mode": "retouch", "retouch": {"preset": "natural"}},
        )
        assert r_retouch.status_code == 200

        r_ae = client_a.post(
            "/api/photo-studio/apply",
            json={
                "image_id": img_id,
                "mode": "auto_enhance",
                "auto_enhance": {"enable_upscale": True, "upscale_scale": 2},
            },
        )
        assert r_ae.status_code == 200
        assert r_ae.json()["width"] == 640 and r_ae.json()["height"] == 720

        # Part C presets & routes are active
        assert client_a.get("/api/photo-studio/passport/presets").status_code == 200

    joined = "\n".join(r.getMessage() for r in caplog.records)
    assert "PRIVATE_HEADSHOT_123" not in joined
    assert "left_eye" not in joined


@pytest.mark.real_models
def test_real_faces_optional_smoke(tmp_path: Path) -> None:
    faces_dir = FIXTURES_DIR / "faces"
    user_portraits = [p for p in faces_dir.glob("*") if p.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp")] if faces_dir.is_dir() else []
    if not user_portraits:
        pytest.skip("No user-supplied portraits found in /e2e/fixtures/faces; skipping optional real-face smoke test.")
    mm = ModelManager(Path(__file__).resolve().parents[2] / "models")
    provider = RealModelProvider(mm)
    with Image.open(user_portraits[0]) as portrait:
        found = detect_faces_and_landmarks(portrait, provider)
        assert isinstance(found, list)
