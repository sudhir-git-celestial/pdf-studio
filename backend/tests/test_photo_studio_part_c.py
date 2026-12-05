"""Unit, workflow & security tests for Photo Studio Part C (Passport, Privacy, Restore, Creative & Batch)."""

from __future__ import annotations

import io
import logging
import socket
import time
import zipfile
from pathlib import Path

import numpy as np
from fastapi.testclient import TestClient
from PIL import Image, TiffImagePlugin

from config import Settings
from main import create_app
from services.photo import (
    COLORIZE_DISCLAIMER,
    PASSPORT_DISCLAIMER,
    FakeModelProvider,
    ModelManager,
    ModelNotDownloadedError,
    RealModelProvider,
    apply_creative_effects,
    clean_photo_exif,
    compute_passport_dimensions,
    create_collage_or_contact_sheet,
    create_passport_photo,
    detect_faces_and_landmarks,
    detect_scratches_mask,
    generate_print_sheet,
    inspect_photo_exif,
    parse_cube_lut,
    privacy_anonymize_faces,
    restore_old_photo,
)
from tests.test_security import CsrfTestClient

FIXTURES_DIR = Path(__file__).resolve().parents[2] / "e2e" / "fixtures"


def _make_fake_app(tmp_path: Path):
    cfg = Settings(
        temp_dir=tmp_path / "tmp_storage",
        models_dir=tmp_path / "models",
        ai_provider="fake",
        photo_provider="fake",
        rate_limit_requests=600,
        session_rate_limit_requests=600,
    )
    mm = ModelManager(cfg.models_dir)
    provider = FakeModelProvider(mm)
    return create_app(custom_settings=cfg, photo_provider=provider), cfg


def _make_jpeg_with_gps_exif() -> bytes:
    """Create a valid JPEG carrying synthetic GPS, Camera Make, and DateTimeOriginal tags."""
    img = Image.new("RGB", (320, 240), (120, 145, 175))
    exif = Image.Exif()
    exif[0x010F] = "SecretCamModel99"  # Make
    exif[0x0110] = "LensX1"            # Model
    exif[0x9003] = "2026:12:05 14:30:00"  # DateTimeOriginal
    exif[0x0131] = "CustomFirmware_v2"    # Software
    gps_ifd = {
        1: "N",
        2: (
            TiffImagePlugin.IFDRational(28, 1),
            TiffImagePlugin.IFDRational(36, 1),
            TiffImagePlugin.IFDRational(50, 1),
        ),
        3: "E",
        4: (
            TiffImagePlugin.IFDRational(77, 1),
            TiffImagePlugin.IFDRational(12, 1),
            TiffImagePlugin.IFDRational(32, 1),
        ),
    }
    exif[0x8825] = gps_ifd  # GPSInfo IFD
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=90, exif=exif.tobytes())
    return buf.getvalue()


def test_passport_dimensions_framing_sheet_and_target_kb(tmp_path: Path) -> None:
    assert compute_passport_dimensions(preset="india_passport_35x45", dpi=300) == (413, 531, 300)
    assert compute_passport_dimensions(preset="india_visa_2x2", dpi=300) == (600, 600, 300)
    assert compute_passport_dimensions(preset="exam_form", dpi=300) == (200, 230, 300)

    mm = ModelManager(tmp_path / "models")
    provider = FakeModelProvider(mm)

    with Image.open(FIXTURES_DIR / "photo_face_synthetic.png") as src:
        out_img, meta = create_passport_photo(
            src,
            provider,
            preset="india_passport_35x45",
            dpi=300,
            bg_choice="white",
            target_kb=50,
        )
        assert out_img.size == (413, 531)
        assert PASSPORT_DISCLAIMER in meta["disclaimer"]
        comp = meta["compressed_jpg_bytes"]
        assert isinstance(comp, (bytes, bytearray))
        assert len(comp) <= 50 * 1024
        # Corner studio background should be nearly pure white
        arr = np.array(out_img)
        assert int(arr[5, 5].mean()) >= 240

        _sheet_img, jpg_bytes, mime, s_meta = generate_print_sheet(
            out_img,
            sheet_size="4x6",
            copies=8,
            cut_lines=True,
            dpi=300,
            output_format="jpg",
        )
        assert mime == "image/jpeg"
        assert set(_sheet_img.size) == {1200, 1800}
        assert s_meta["placed_copies"] == 8
        assert len(jpg_bytes) > 1000

        _sheet_pdf_img, pdf_bytes, pdf_mime, _ = generate_print_sheet(
            out_img,
            sheet_size="a4",
            copies=6,
            output_format="pdf",
        )
        assert pdf_mime == "application/pdf"
        assert pdf_bytes.startswith(b"%PDF")


def test_privacy_face_blur_and_exif_strip(tmp_path: Path) -> None:
    mm = ModelManager(tmp_path / "models")
    provider = FakeModelProvider(mm)

    with Image.open(FIXTURES_DIR / "photo_multi_face.png") as src:
        faces = detect_faces_and_landmarks(src, provider)
        assert len(faces) == 2
        blurred, meta = privacy_anonymize_faces(
            src,
            provider,
            selected_face_indices=[1],
            effect="blur",
            strength=24,
        )
        assert meta["faces_anonymized"] == 1
        src_arr = np.array(src.convert("RGB"), dtype=np.int16)
        out_arr = np.array(blurred.convert("RGB"), dtype=np.int16)

        f0 = faces[0]["bbox"]
        f1 = faces[1]["bbox"]
        x0, y0 = int(f0["x"] * src.width), int(f0["y"] * src.height)
        w0, h0 = int(f0["width"] * src.width), int(f0["height"] * src.height)
        x1, y1 = int(f1["x"] * src.width), int(f1["y"] * src.height)
        w1, h1 = int(f1["width"] * src.width), int(f1["height"] * src.height)

        # Selected face #0 changed cleanly; unselected face #1 and outer corners untouched
        mae_f0 = float(np.abs(out_arr[y0 : y0 + h0, x0 : x0 + w0] - src_arr[y0 : y0 + h0, x0 : x0 + w0]).mean())
        mae_f1 = float(np.abs(out_arr[y1 : y1 + h1, x1 : x1 + w1] - src_arr[y1 : y1 + h1, x1 : x1 + w1]).mean())
        mae_corner = float(np.abs(out_arr[:15, :15] - src_arr[:15, :15]).mean())
        assert mae_f0 > 2.0
        assert mae_f1 == 0.0
        assert mae_corner == 0.0

    # EXIF inspect & cleaning tests
    raw_gps = _make_jpeg_with_gps_exif()
    summary = inspect_photo_exif(raw_gps)
    assert summary["has_exif"] is True
    assert summary["has_gps"] is True
    assert "Make" in summary["device_tags"]

    no_gps, meta_gps = clean_photo_exif(raw_gps, remove_all=False, strip_gps=True, strip_device=False)
    after_gps = inspect_photo_exif(no_gps)
    assert after_gps["has_gps"] is False
    assert "Make" in after_gps["device_tags"]
    assert meta_gps["stripped_count"] >= 1

    stripped_all, _ = clean_photo_exif(raw_gps, remove_all=True)
    after_all = inspect_photo_exif(stripped_all)
    assert after_all["has_exif"] is False
    assert after_all["total_tags"] == 0


def test_restore_scratches_defade_colorize_and_real_gate(tmp_path: Path) -> None:
    mm = ModelManager(tmp_path / "models")
    fake_provider = FakeModelProvider(mm)
    real_provider = RealModelProvider(mm)

    with Image.open(FIXTURES_DIR / "photo_bw_scratched.jpg") as src:
        sc_mask = detect_scratches_mask(src)
        assert int(np.count_nonzero(sc_mask > 0)) > 0

        restored, r_meta = restore_old_photo(
            src,
            fake_provider,
            auto_scratches=True,
            defade=0.7,
            scan_crop_borders=True,
            colorize_strength=0.85,
            face_restore=False,
        )
        assert r_meta["repaired_pixels"] > 0
        assert r_meta["colorized"] is True
        assert r_meta["colorize_note"] == COLORIZE_DISCLAIMER
        # Dark 20px border should be trimmed so output is smaller than 400x320
        assert restored.width < src.width or restored.height < src.height
        # Colorization adds actual RGB channel separation vs pure grayscale
        arr = np.array(restored, dtype=np.int16)
        chroma_spread = float(np.abs(arr[..., 0] - arr[..., 2]).mean())
        assert chroma_spread > 2.0

        # Real provider without cached ddcolor raises clean ModelNotDownloadedError (HTTP 424 in router)
        try:
            restore_old_photo(src, real_provider, colorize_strength=0.8)
            raise AssertionError("Expected ModelNotDownloadedError for missing ddcolor")
        except ModelNotDownloadedError as exc:
            assert exc.details["model_id"] == "ddcolor"


def test_creative_lut_artistic_border_and_collage(tmp_path: Path) -> None:
    # Minimal 2x2x2 valid identity/warm-tinted .cube LUT
    cube = "\n".join(
        [
            "TITLE TestWarm",
            "LUT_3D_SIZE 2",
            "0.0 0.0 0.0",
            "1.0 0.1 0.1",
            "0.1 1.0 0.1",
            "1.0 1.0 0.1",
            "0.0 0.0 0.9",
            "1.0 0.1 0.9",
            "0.1 1.0 0.9",
            "1.0 1.0 0.9",
        ]
    )
    lut = parse_cube_lut(cube)
    assert lut is not None and lut.shape == (2, 2, 2, 3)

    with Image.open(FIXTURES_DIR / "photo_noisy_blurry.jpg") as src:
        for style in ("sketch", "pencil", "cartoon", "oil_paint"):
            styled, _ = apply_creative_effects(src, artistic=style)
            assert styled.size == src.size

        framed, c_meta = apply_creative_effects(
            src,
            filter_preset="film",
            vignette=0.35,
            grain=0.25,
            split_tone_strength=0.3,
            lut_text=cube,
            border_px=12,
            watermark_text="Sample Studio",
        )
        assert c_meta["lut_applied"] is True
        assert framed.size == (src.width + 24, src.height + 24)

        _c_img, pdf_bytes, mime, _ = create_collage_or_contact_sheet(
            [src, framed],
            cols=2,
            tile_w=240,
            tile_h=240,
            as_pdf=True,
        )
        assert mime == "application/pdf"
        assert pdf_bytes.startswith(b"%PDF")


def test_part_c_end_to_end_api_batch_idor_and_no_offline_calls(tmp_path: Path, monkeypatch, caplog) -> None:
    caplog.set_level(logging.INFO)
    app, _cfg = _make_fake_app(tmp_path)

    def _deny_network(*args, **kwargs):  # type: ignore[no-untyped-def]
        raise AssertionError("Offline Part C made an unexpected network call!")

    monkeypatch.setattr(socket, "create_connection", _deny_network)

    with CsrfTestClient(app) as client_a, CsrfTestClient(app) as client_b:
        # Upload EXIF JPEG explicitly preserving EXIF for inspect/clean workflow
        raw_exif = _make_jpeg_with_gps_exif()
        up_exif = client_a.post(
            "/api/photo-studio/upload?keep_exif=true",
            files=[("files", ("SECRET_GPS_TRIP_IMG.jpg", raw_exif, "image/jpeg"))],
        )
        assert up_exif.status_code == 200
        exif_id = up_exif.json()["items"][0]["image_id"]

        # Upload face + monochrome photos
        up_face = client_a.post(
            "/api/photo-studio/upload",
            files=[
                ("files", ("face.png", (FIXTURES_DIR / "photo_multi_face.png").read_bytes(), "image/png")),
                ("files", ("bw.jpg", (FIXTURES_DIR / "photo_bw_scratched.jpg").read_bytes(), "image/jpeg")),
            ],
        )
        assert up_face.status_code == 200
        face_id = up_face.json()["items"][0]["image_id"]
        bw_id = up_face.json()["items"][1]["image_id"]

        # Passport crop + target KB + 4x6 PDF print sheet
        p_crop = client_a.post(
            "/api/photo-studio/passport/crop",
            json={"image_id": face_id, "mode": "passport", "passport": {"preset": "india_passport_35x45", "dpi": 300, "target_kb": 40}},
        )
        assert p_crop.status_code == 200
        assert p_crop.json()["width"] == 413 and p_crop.json()["height"] == 531

        p_dl = client_a.post(
            "/api/photo-studio/passport/download-target",
            json={"image_id": face_id, "mode": "passport", "passport": {"preset": "india_passport_35x45", "target_kb": 40}},
        )
        assert p_dl.status_code == 200
        assert len(p_dl.content) <= 40 * 1024

        p_sheet = client_a.post(
            "/api/photo-studio/passport/sheet",
            json={"image_id": p_crop.json()["image_id"], "sheet_size": "4x6", "copies": 8, "output_format": "pdf"},
        )
        assert p_sheet.status_code == 200
        assert p_sheet.content.startswith(b"%PDF")

        # EXIF inspect & remove-all clean (upload strips GPS by default even when keep_exif=true, preserving non-GPS EXIF)
        insp = client_a.post("/api/photo-studio/privacy/exif/inspect", json={"image_id": exif_id})
        assert insp.status_code == 200
        assert insp.json()["has_gps"] is False
        assert insp.json()["has_exif"] is True
        assert "Make" in insp.json()["device_tags"]

        cleaned = client_a.post("/api/photo-studio/privacy/exif/clean", json={"image_id": exif_id, "remove_all": True})
        assert cleaned.status_code == 200
        insp_after = client_a.post("/api/photo-studio/privacy/exif/inspect", json={"image_id": cleaned.json()["image_id"]})
        assert insp_after.json()["has_exif"] is False

        # Restore + DDColor apply + Scratch detection
        sc = client_a.post("/api/photo-studio/restore/scratches/detect", json={"image_id": bw_id})
        assert sc.status_code == 200
        assert sc.json()["scratch_pixels"] > 0

        res_apply = client_a.post(
            "/api/photo-studio/apply",
            json={"image_id": bw_id, "mode": "restore", "restore": {"auto_scratches": True, "defade": 0.6, "colorize_strength": 0.8}},
        )
        assert res_apply.status_code == 200

        # Collage PDF across session photos
        col_pdf = client_a.post(
            "/api/photo-studio/creative/collage",
            json={"image_ids": [face_id, bw_id], "cols": 2, "as_pdf": True},
        )
        assert col_pdf.status_code == 200
        assert col_pdf.content.startswith(b"%PDF")

        # Batch run over valid photos + ZIP download + IDOR 403 check
        batch_start = client_a.post(
            "/api/photo-studio/batch",
            json={
                "image_ids": [face_id, bw_id],
                "steps": [{"kind": "creative", "params": {"filter_preset": "warm"}}, {"kind": "resize", "params": {"max_side": 300}}],
                "output_format": "jpg",
            },
        )
        assert batch_start.status_code == 200
        batch_id = batch_start.json()["batch_id"]

        # IDOR: session B cannot read or download session A's batch
        assert client_b.get(f"/api/photo-studio/batch/{batch_id}").status_code == 403
        assert client_b.get(f"/api/photo-studio/batch/{batch_id}/download-zip").status_code == 403

        status_data = None
        for _ in range(40):
            r = client_a.get(f"/api/photo-studio/batch/{batch_id}")
            assert r.status_code == 200
            status_data = r.json()
            if status_data["status"] in ("done", "cancelled", "error"):
                break
            time.sleep(0.05)

        assert status_data is not None and status_data["status"] == "done"
        assert status_data["succeeded"] == 2 and status_data["failed"] == 0

        zip_resp = client_a.get(f"/api/photo-studio/batch/{batch_id}/download-zip")
        assert zip_resp.status_code == 200
        with zipfile.ZipFile(io.BytesIO(zip_resp.content)) as zf:
            names = zf.namelist()
            assert len(names) == 2

    joined = "\n".join(r.getMessage() for r in caplog.records)
    assert "SECRET_GPS_TRIP_IMG" not in joined
    assert "SecretCamModel99" not in joined
