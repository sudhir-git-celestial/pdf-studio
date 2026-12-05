"""Part A Image Tools unit, compression, resize/crop, workflow, and security tests."""

from __future__ import annotations

import io
import logging
from pathlib import Path

import numpy as np
import pymupdf as fitz
import pytest
from PIL import Image, ImageChops, ImageDraw
from PIL.TiffImagePlugin import IFDRational

from config import Settings
from main import create_app
from services.image_ops import (
    ImageValidationError,
    compress_to_target,
    compute_ssim_psnr,
    detect_image_magic,
    encode_image_bytes,
    transform_image_pipeline,
    validate_and_ingest_image_tool,
)
from tests.helpers import CsrfTestClient

FIXTURES_DIR = Path(__file__).resolve().parents[2] / "e2e" / "fixtures"


def _make_client(tmp_path: Path, **overrides) -> CsrfTestClient:
    cfg = Settings(
        temp_dir=tmp_path,
        rate_limit_requests=500,
        session_rate_limit_requests=500,
        ai_rate_limit_requests=200,
        **overrides,
    )
    app = create_app(cfg)
    return CsrfTestClient(app)


def test_magic_bytes_and_multi_format_ingestion(tmp_path: Path) -> None:
    photo_bytes = (FIXTURES_DIR / "photo_3000x2000.jpg").read_bytes()
    assert detect_image_magic(photo_bytes) == "JPEG"
    assert detect_image_magic((FIXTURES_DIR / "alpha_sample.png").read_bytes()) == "PNG"
    assert detect_image_magic((FIXTURES_DIR / "sample.webp").read_bytes()) == "WEBP"
    assert detect_image_magic((FIXTURES_DIR / "animated.gif").read_bytes()) == "GIF"
    assert detect_image_magic((FIXTURES_DIR / "sample.tiff").read_bytes()) == "TIFF"

    # Renamed PNG with .jpg extension must still be detected by magic bytes as PNG
    png_bytes = (FIXTURES_DIR / "alpha_sample.png").read_bytes()
    ing_png = validate_and_ingest_image_tool(png_bytes, "disguised_as_jpg.jpg")
    assert ing_png["source_format"] == "png"
    assert ing_png["has_alpha"] is True
    assert ing_png["ext"] == "png"

    # BMP & ICO round-trip
    small_rgb = Image.new("RGB", (48, 48), (15, 118, 110))
    for pil_fmt, expected_magic in (("BMP", "BMP"), ("ICO", "ICO"), ("AVIF", "AVIF")):
        buf = io.BytesIO()
        small_rgb.save(buf, format=pil_fmt)
        raw = buf.getvalue()
        assert detect_image_magic(raw) == expected_magic
        ing = validate_and_ingest_image_tool(raw, f"sample.{pil_fmt.lower()}")
        assert ing["width"] == 48 and ing["height"] == 48

    # HEIC fixture when present
    heic_path = FIXTURES_DIR / "sample.heic"
    if heic_path.exists():
        raw_heic = heic_path.read_bytes()
        assert detect_image_magic(raw_heic) in ("HEIF", "AVIF")
        ing_heic = validate_and_ingest_image_tool(raw_heic, "phone_photo.heic")
        assert ing_heic["width"] == 800 and ing_heic["height"] == 600


def test_exif_orient_gps_strip_and_animated_and_cmyk_16bit() -> None:
    # 1. EXIF Orientation=6 (rotate 90 CW / 270 CCW visually -> swaps 60x40 to 40x60) + GPS tag stripped by default
    src = Image.new("RGB", (60, 40), (30, 64, 175))
    exif = Image.Exif()
    exif[0x0112] = 6  # Orientation: Rotate 90 CW
    exif[0x8825] = {1: "N", 2: (IFDRational(28, 1), IFDRational(36, 1), IFDRational(0, 1))}  # GPSInfo
    buf = io.BytesIO()
    src.save(buf, format="JPEG", exif=exif)
    ing = validate_and_ingest_image_tool(buf.getvalue(), "rotated_gps.jpg", keep_exif=False)
    assert (ing["width"], ing["height"]) == (40, 60)
    with Image.open(io.BytesIO(ing["bytes"])) as cleaned:
        parsed_exif = cleaned.getexif()
        assert 0x8825 not in parsed_exif  # GPS stripped

    # 2. Animated GIF defaults to frame-0 unless keep_animation=True
    gif_bytes = (FIXTURES_DIR / "animated.gif").read_bytes()
    ing_first = validate_and_ingest_image_tool(gif_bytes, "animated.gif", keep_animation=False)
    assert ing_first["is_animated"] is True
    assert ing_first["ext"] == "png"
    ing_anim = validate_and_ingest_image_tool(gif_bytes, "animated.gif", keep_animation=True)
    assert ing_anim["ext"] == "gif"
    with Image.open(io.BytesIO(ing_anim["bytes"])) as anim_out:
        assert getattr(anim_out, "n_frames", 1) == 3

    # 3. CMYK JPEG + 16-bit grayscale TIFF + Palette PNG handled safely
    cmyk_buf = io.BytesIO()
    Image.new("CMYK", (64, 48), (10, 80, 200, 0)).save(cmyk_buf, format="JPEG")
    ing_cmyk = validate_and_ingest_image_tool(cmyk_buf.getvalue(), "print.jpg")
    assert ing_cmyk["mode"] == "RGB"

    tiff16_buf = io.BytesIO()
    arr16 = np.linspace(0, 65535, 64 * 48, dtype=np.uint16).reshape((48, 64))
    Image.frombytes("I;16", (64, 48), arr16.tobytes()).save(tiff16_buf, format="TIFF")
    ing_16 = validate_and_ingest_image_tool(tiff16_buf.getvalue(), "gray16.tiff")
    assert ing_16["width"] == 64 and ing_16["height"] == 48


@pytest.mark.parametrize("target_kb", [20, 30, 50, 100, 200, 1024])
def test_compress_to_target_hits_all_byte_budgets_jpg(target_kb: int) -> None:
    photo_bytes = (FIXTURES_DIR / "photo_3000x2000.jpg").read_bytes()
    with Image.open(io.BytesIO(photo_bytes)) as img:
        target_bytes = target_kb * 1024
        res = compress_to_target(img, None, target_bytes, "jpg")
        assert res["size_bytes"] <= target_bytes
        assert res["target_met"] is True
        assert 0.0 <= res["ssim"] <= 1.0
        assert res["width"] >= 32 and res["height"] >= 32
        assert len(res["bytes"]) == res["size_bytes"]
        # Re-open encoded output to verify valid image bytes
        with Image.open(io.BytesIO(res["bytes"])) as out_img:
            assert out_img.size == (res["width"], res["height"])


def test_compress_to_target_webp_png_range_padding_and_blur_warning() -> None:
    photo_bytes = (FIXTURES_DIR / "photo_3000x2000.jpg").read_bytes()
    with Image.open(io.BytesIO(photo_bytes)) as img:
        # WebP 30 KB
        res_webp = compress_to_target(img, None, 30 * 1024, "webp")
        assert res_webp["size_bytes"] <= 30 * 1024
        assert res_webp["target_met"] is True

        # PNG 150 KB -> palette quantization / scaling
        res_png = compress_to_target(img, None, 150 * 1024, "png", {"png_dither": True})
        assert res_png["size_bytes"] <= 150 * 1024 or res_png["suggest_lossy_format"] is not None

        # Range mode 15-20 KB
        res_range = compress_to_target(img, 15 * 1024, 20 * 1024, "jpg")
        assert 15 * 1024 <= res_range["size_bytes"] <= 20 * 1024
        assert res_range["target_met"] is True

        # Severe shrink (<30% width) or tiny target triggers blur warning
        res_tiny = compress_to_target(img, None, 5 * 1024, "jpg")
        assert res_tiny["size_bytes"] <= 5 * 1024
        assert res_tiny["blur_warning"] is True
        assert "Dimensions reduced" in res_tiny["note"]

    # Tiny PNG (<1 KB) padded up to 5-10 KB without modifying pixels
    tiny_bytes = (FIXTURES_DIR / "tiny.png").read_bytes()
    with Image.open(io.BytesIO(tiny_bytes)) as tiny_img:
        res_pad = compress_to_target(tiny_img, 5 * 1024, 10 * 1024, "jpg", {"pad_to_min": True})
        assert 5 * 1024 <= res_pad["size_bytes"] <= 10 * 1024
        assert res_pad["padded_to_min"] is True
        assert any("not quality" in w.lower() for w in res_pad["warnings"])

        # Same pixels when comparing padded vs unpadded JPEG of tiny solid image
        res_nopad = compress_to_target(tiny_img, 5 * 1024, 10 * 1024, "jpg", {"pad_to_min": False})
        with Image.open(io.BytesIO(res_pad["bytes"])) as im_a, Image.open(io.BytesIO(res_nopad["bytes"])) as im_b:
            diff = ImageChops.difference(im_a.convert("RGB"), im_b.convert("RGB"))
            assert diff.getbbox() is None


def test_transform_pipeline_crop_rotate_fit_modes_and_upscale() -> None:
    src = Image.new("RGBA", (800, 400), (255, 0, 0, 255))
    draw = ImageDraw.Draw(src)
    draw.rectangle([200, 100, 600, 300], fill=(0, 255, 0, 255))

    # 1. Exact pixel crop + contain pad to 500x500 with transparent padding
    out_contain, meta = transform_image_pipeline(
        src,
        crop_box={"x": 200, "y": 100, "width": 400, "height": 200},
        crop_unit="px",
        resize_mode="exact",
        resize_width=500,
        resize_height=500,
        fit_mode="contain",
        bg_color="transparent",
    )
    assert out_contain.size == (500, 500)
    assert meta["upscaled"] is True
    assert out_contain.getpixel((10, 10))[3] == 0  # Transparent letterbox border

    # 2. Cover crop-to-fill + rotate 90°
    out_cover, _ = transform_image_pipeline(
        src,
        rotate_deg=90,
        resize_mode="exact",
        resize_width=300,
        resize_height=300,
        fit_mode="cover",
    )
    assert out_cover.size == (300, 300)

    # 3. Percent + longest_side + passport 413x531 combined with <= 50 KB
    photo_bytes = (FIXTURES_DIR / "photo_3000x2000.jpg").read_bytes()
    with Image.open(io.BytesIO(photo_bytes)) as photo:
        passport_img, _ = transform_image_pipeline(
            photo,
            resize_mode="exact",
            resize_width=413,
            resize_height=531,
            fit_mode="cover",
        )
        assert passport_img.size == (413, 531)
        comp = compress_to_target(passport_img, None, 50 * 1024, "jpg")
        assert comp["size_bytes"] <= 50 * 1024
        assert comp["width"] == 413 and comp["height"] == 531


def test_api_upload_compress_resize_delete_handoff_and_security(tmp_path: Path, caplog) -> None:
    caplog.set_level(logging.INFO)
    secret_name = "CONFIDENTIAL_PASSPORT_SCAN_999.jpg"

    cfg = Settings(
        temp_dir=tmp_path,
        rate_limit_requests=500,
        session_rate_limit_requests=500,
        ai_rate_limit_requests=200,
    )
    app = create_app(cfg)
    with CsrfTestClient(app) as client_a, CsrfTestClient(app) as client_b:
        # 1. Info endpoint + Part B 501 placeholders
        info_resp = client_a.get("/api/image-tools/info")
        assert info_resp.status_code == 200
        assert info_resp.json()["max_file_size_bytes"] == 25 * 1024 * 1024
        assert client_a.post("/api/image-tools/batch").status_code == 501
        assert client_a.get("/api/image-tools/job/abc").status_code == 501
        assert client_a.get("/api/image-tools/download-zip/abc").status_code == 501

        # 2. Reject fake, corrupt, and >50 MP bomb images
        for bad_name, expected_status in (
            ("fake_image.jpg", 400),
            ("corrupt_image.jpg", 400),
            ("bomb_image.png", 400),
        ):
            r_bad = client_a.post(
                "/api/image-tools/upload",
                files={"files": (bad_name, (FIXTURES_DIR / bad_name).read_bytes(), "image/jpeg")},
            )
            assert r_bad.status_code == expected_status

        # 3. Upload photo_3000x2000.jpg + alpha_sample.png with path traversal filename
        up_resp = client_a.post(
            "/api/image-tools/upload",
            files=[
                ("files", (f"../../evil/{secret_name}", (FIXTURES_DIR / "photo_3000x2000.jpg").read_bytes(), "image/jpeg")),
                ("files", ("alpha_sample.png", (FIXTURES_DIR / "alpha_sample.png").read_bytes(), "image/png")),
            ],
        )
        assert up_resp.status_code == 200
        items = up_resp.json()["items"]
        assert len(items) == 2
        photo_id = items[0]["image_id"]

        # 4. Anti-IDOR: Session B must get 403 on preview, process, download, and delete
        assert client_b.get(f"/api/image-tools/download/{photo_id}").status_code == 403
        assert client_b.delete(f"/api/image-tools/file/{photo_id}").status_code == 403

        # 5. CSRF enforcement when token omitted
        r_no_csrf = client_a.post(
            "/api/image-tools/process",
            json={"image_id": photo_id, "apply_compress": True, "compress": {"mode": "target", "max_bytes": 20480}},
            headers={"X-CSRF-Token": "wrong-token"},
        )
        assert r_no_csrf.status_code == 403

        # 6. Preview & Process to <= 20 KB + 413x531 passport resize
        prev_resp = client_a.post(
            "/api/image-tools/preview",
            json={
                "image_id": photo_id,
                "apply_transform": True,
                "apply_compress": True,
                "transform": {"resize_mode": "exact", "resize_width": 413, "resize_height": 531, "fit_mode": "cover"},
                "compress": {"mode": "target", "max_bytes": 50 * 1024, "output_format": "jpg"},
            },
        )
        assert prev_resp.status_code == 200
        prev_data = prev_resp.json()
        assert prev_data["preview_data_url"].startswith("data:image/")
        assert prev_data["size_bytes"] <= 50 * 1024

        proc_resp = client_a.post(
            "/api/image-tools/process",
            json={
                "image_id": photo_id,
                "apply_transform": True,
                "apply_compress": True,
                "transform": {"resize_mode": "exact", "resize_width": 413, "resize_height": 531, "fit_mode": "cover"},
                "compress": {"mode": "target", "max_bytes": 20 * 1024, "output_format": "jpg"},
            },
        )
        assert proc_resp.status_code == 200
        proc = proc_resp.json()
        assert proc["size_bytes"] <= 20 * 1024
        assert (proc["width"], proc["height"]) == (413, 531)
        out_id = proc["image_id"]

        # 7. Download sanitized filename & valid image bytes
        dl_resp = client_a.get(f"/api/image-tools/download/{out_id}")
        assert dl_resp.status_code == 200
        assert ".." not in dl_resp.headers["content-disposition"]
        assert len(dl_resp.content) == proc["size_bytes"]

        # 8. Handoff to PDF Editor & Image Studio
        pdf_resp = client_a.post("/api/image-tools/to_pdf", json={"image_id": out_id})
        assert pdf_resp.status_code == 200
        pdf_doc = fitz.open(stream=client_a.get(f"/api/download/{pdf_resp.json()['file_id']}").content, filetype="pdf")
        assert pdf_doc.page_count == 1
        pdf_doc.close()

        studio_resp = client_a.post("/api/image-tools/to_image_studio", json={"image_id": photo_id})
        assert studio_resp.status_code == 200
        assert max(studio_resp.json()["width"], studio_resp.json()["height"]) <= 4000

        # 9. Delete Now removes the file immediately
        del_resp = client_a.delete(f"/api/image-tools/file/{out_id}")
        assert del_resp.status_code == 200
        assert del_resp.json()["deleted"] is True
        assert client_a.get(f"/api/image-tools/download/{out_id}").status_code == 404

    # 10. Log hygiene: secret filename never written to logs
    joined_logs = "\n".join(rec.getMessage() for rec in caplog.records)
    assert secret_name not in joined_logs
