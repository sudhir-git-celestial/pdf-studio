"""Passport & ID photo framing, compliance guide checks, print sheet generator, and target-KB export."""

from __future__ import annotations

import math
from typing import Any

import cv2
import numpy as np
from PIL import Image, ImageDraw

from services.image_ops import compress_to_target, encode_image_bytes, image_to_pdf_bytes
from services.photo.background import remove_background_refined, replace_background_photo
from services.photo.models import PhotoStudioError
from services.photo.provider import ModelProvider

PASSPORT_DISCLAIMER = "Check the official requirements of the authority you are applying to."

PASSPORT_PRESETS: dict[str, dict[str, Any]] = {
    "india_passport_35x45": {"label": "India Passport / Visa (35×45 mm)", "width_mm": 35.0, "height_mm": 45.0, "dpi": 300},
    "india_visa_2x2": {"label": "India Visa / OCI (2×2 in)", "width_mm": 50.8, "height_mm": 50.8, "dpi": 300},
    "us_2x2": {"label": "US Passport / Visa (2×2 in)", "width_mm": 50.8, "height_mm": 50.8, "dpi": 300},
    "schengen_35x45": {"label": "Schengen / UK / EU (35×45 mm)", "width_mm": 35.0, "height_mm": 45.0, "dpi": 300},
    "aadhaar_pan": {"label": "Aadhaar / PAN (25×35 mm)", "width_mm": 25.0, "height_mm": 35.0, "dpi": 300},
    "exam_form": {"label": "Exam Form (200×230 px @ 300 DPI)", "width_px": 200, "height_px": 230, "dpi": 300},
}

PRINT_SHEET_SIZES: dict[str, tuple[int, int]] = {
    "4x6": (1200, 1800),   # 4x6 in at 300 DPI
    "a4": (2480, 3508),    # A4 (210x297 mm) at 300 DPI
}


def compute_passport_dimensions(
    *,
    preset: str = "india_passport_35x45",
    width_mm: float | None = None,
    height_mm: float | None = None,
    width_px: int | None = None,
    height_px: int | None = None,
    dpi: int = 300,
) -> tuple[int, int, int]:
    """Resolve exact output `(width_px, height_px, dpi)` from preset or custom mm/px."""
    eff_dpi = max(72, min(1200, int(dpi)))
    if width_px is not None and height_px is not None and width_px >= 64 and height_px >= 64:
        return int(width_px), int(height_px), eff_dpi
    if width_mm is not None and height_mm is not None and width_mm >= 10.0 and height_mm >= 10.0:
        px_w = max(64, int(round((float(width_mm) * eff_dpi) / 25.4)))
        px_h = max(64, int(round((float(height_mm) * eff_dpi) / 25.4)))
        return px_w, px_h, eff_dpi

    cfg = PASSPORT_PRESETS.get(preset) or PASSPORT_PRESETS["india_passport_35x45"]
    if "width_px" in cfg and "height_px" in cfg:
        return int(cfg["width_px"]), int(cfg["height_px"]), eff_dpi
    px_w = max(64, int(round((float(cfg["width_mm"]) * eff_dpi) / 25.4)))
    px_h = max(64, int(round((float(cfg["height_mm"]) * eff_dpi) / 25.4)))
    return px_w, px_h, eff_dpi


def create_passport_photo(
    img: Image.Image,
    provider: ModelProvider,
    *,
    preset: str = "india_passport_35x45",
    width_mm: float | None = None,
    height_mm: float | None = None,
    width_px: int | None = None,
    height_px: int | None = None,
    dpi: int = 300,
    bg_choice: str = "white",  # keep | white | light_blue | custom hex
    target_kb: int | None = None,
) -> tuple[Image.Image, dict[str, Any]]:
    """Auto-crop user's portrait using landmarks to exact mm/px passport size, optional plain backdrop & compliance checks."""
    out_w, out_h, eff_dpi = compute_passport_dimensions(
        preset=preset,
        width_mm=width_mm,
        height_mm=height_mm,
        width_px=width_px,
        height_px=height_px,
        dpi=dpi,
    )

    rgb = np.array(img.convert("RGB"), dtype=np.uint8)
    h, w = rgb.shape[:2]
    faces = provider.detect_faces(rgb)
    if not faces:
        raise PhotoStudioError("No face found in photo for passport framing.", code="NO_FACE_FOUND", status_code=400)

    face = faces[0]
    bx = face["bbox"]
    lm = face["landmarks"]
    fx = float(bx["x"]) * w
    fy = float(bx["y"]) * h
    fw = max(24.0, float(bx["width"]) * w)
    fh = max(24.0, float(bx["height"]) * h)
    fcx = fx + fw / 2.0
    fcy = fy + fh / 2.0

    lx, ly = float(lm["left_eye"][0]) * w, float(lm["left_eye"][1]) * h
    rx, ry = float(lm["right_eye"][0]) * w, float(lm["right_eye"][1]) * h
    tilt_deg = math.degrees(math.atan2(ry - ly, max(1e-4, rx - lx)))

    issues: list[str] = []
    if abs(tilt_deg) > 4.0:
        issues.append(f"Head appears tilted ({round(tilt_deg, 1)}°). Keep head straight.")

    # Compute uneven lighting across left vs right halves of face
    x0_l, x1_l = max(0, int(fx)), min(w, int(fcx))
    x0_r, x1_r = max(0, int(fcx)), min(w, int(fx + fw))
    y0_f, y1_f = max(0, int(fy)), min(h, int(fy + fh))
    if x1_l > x0_l and x1_r > x0_r and y1_f > y0_f:
        left_lum = float(cv2.cvtColor(rgb[y0_f:y1_f, x0_l:x1_l], cv2.COLOR_RGB2GRAY).mean())
        right_lum = float(cv2.cvtColor(rgb[y0_f:y1_f, x0_r:x1_r], cv2.COLOR_RGB2GRAY).mean())
        if abs(left_lum - right_lum) > 22.0:
            issues.append("Uneven lighting or shadow detected across face.")

    if fh / max(1.0, float(h)) < 0.18:
        issues.append("Face is small in original frame; quality may soften after crop.")

    # Target head height ~62% of passport frame, eyes positioned around ~42% from top
    aspect = out_w / max(1.0, float(out_h))
    eye_y_center = (ly + ry) / 2.0
    desired_crop_h = fh / 0.62
    desired_crop_w = desired_crop_h * aspect

    # Ensure crop fits cleanly inside image without black borders by scaling crop box proportionally if needed
    fit_scale = min(1.0, w / max(1.0, desired_crop_w), h / max(1.0, desired_crop_h))
    crop_h = max(32.0, desired_crop_h * fit_scale)
    crop_w = max(32.0, desired_crop_w * fit_scale)

    ideal_y0 = eye_y_center - crop_h * 0.42
    y0 = int(round(max(0.0, min(float(h) - crop_h, ideal_y0))))
    x0 = int(round(max(0.0, min(float(w) - crop_w, fcx - crop_w / 2.0))))
    x1 = min(w, max(x0 + 16, int(round(x0 + crop_w))))
    y1 = min(h, max(y0 + 16, int(round(y0 + crop_h))))

    # Where did the head box land inside the resulting normalized crop?
    norm_head_h = round(min(1.0, fh / max(1.0, float(y1 - y0))), 3)
    norm_eye_y = round(max(0.05, min(0.95, (eye_y_center - y0) / max(1.0, float(y1 - y0)))), 3)
    if norm_head_h < 0.45:
        issues.append("Face occupies less than recommended 50% head height.")
    elif norm_head_h > 0.85:
        issues.append("Face is cropped too tightly; leave more headroom.")

    cropped_im = img.convert("RGB").crop((x0, y0, x1, y1)).resize((out_w, out_h), Image.Resampling.LANCZOS)

    bg_mode_clean = (bg_choice or "keep").strip().lower()
    if bg_mode_clean != "keep":
        fg_rgba, _mask, _meta = remove_background_refined(cropped_im, provider, model_id="rembg_isnet", feather=1.0)
        bg_hex = "#ffffff" if bg_mode_clean == "white" else ("#dbeafe" if bg_mode_clean == "light_blue" else bg_choice)
        cropped_im = replace_background_photo(fg_rgba, mode="solid", color=bg_hex).convert("RGB")

    # Optional target-KB compression reusing Image Tools compress_to_target
    comp_bytes: bytes | None = None
    if target_kb is not None and target_kb >= 5:
        comp_res = compress_to_target(
            cropped_im,
            None,
            int(target_kb) * 1024,
            "jpg",
            {"dpi": eff_dpi, "allow_downscale": False},
        )
        # If fixed dimensions still exceed tiny KB, allow compress_to_target default or re-open result cleanly
        if len(comp_res["bytes"]) <= int(target_kb) * 1024:
            comp_bytes = comp_res["bytes"]
        else:
            comp_res2 = compress_to_target(cropped_im, None, int(target_kb) * 1024, "jpg", {"dpi": eff_dpi})
            comp_bytes = comp_res2["bytes"]

    return cropped_im, {
        "width": out_w,
        "height": out_h,
        "dpi": eff_dpi,
        "head_height_ratio": norm_head_h,
        "eye_line_y": norm_eye_y,
        "head_tilt_deg": round(tilt_deg, 2),
        "compliance_issues": issues,
        "disclaimer": PASSPORT_DISCLAIMER,
        "guides": {
            "eye_y": norm_eye_y,
            "top_y": max(0.05, round((fy - y0) / max(1.0, float(y1 - y0)), 3)),
            "chin_y": min(0.95, round((fy + fh - y0) / max(1.0, float(y1 - y0)), 3)),
        },
        "compressed_jpg_bytes": comp_bytes,
        "compressed_size_bytes": len(comp_bytes) if comp_bytes else None,
        "ai_enhanced": bg_mode_clean != "keep" and provider.is_ai_neural,
        "ai_note": None,
    }


def generate_print_sheet(
    photo_img: Image.Image,
    *,
    sheet_size: str = "4x6",  # 4x6 | a4
    copies: int = 8,
    cut_lines: bool = True,
    margin_px: int = 36,
    gap_px: int = 24,
    dpi: int = 300,
    output_format: str = "jpg",  # jpg | png | pdf
) -> tuple[Image.Image, bytes, str, dict[str, Any]]:
    """Arrange N copies of a passport photo onto a 4x6 in or A4 sheet at 300 DPI with optional cut lines."""
    key = sheet_size.strip().lower()
    if key not in PRINT_SHEET_SIZES:
        raise PhotoStudioError("Print sheet size must be '4x6' or 'a4'.", code="INVALID_SHEET_SIZE", status_code=400)

    sheet_w, sheet_h = PRINT_SHEET_SIZES[key]
    pw, ph = photo_img.size
    count = max(1, min(36, int(copies)))

    avail_w = max(pw, sheet_w - 2 * margin_px)
    avail_h = max(ph, sheet_h - 2 * margin_px)
    cols = max(1, (avail_w + gap_px) // (pw + gap_px))
    rows = max(1, (avail_h + gap_px) // (ph + gap_px))
    # Try landscape sheet if that fits strictly more slots
    if cols * rows < count:
        cols_l = max(1, (sheet_h - 2 * margin_px + gap_px) // (pw + gap_px))
        rows_l = max(1, (sheet_w - 2 * margin_px + gap_px) // (ph + gap_px))
        if cols_l * rows_l > cols * rows:
            sheet_w, sheet_h = sheet_h, sheet_w
            cols, rows = cols_l, rows_l

    sheet = Image.new("RGB", (sheet_w, sheet_h), (255, 255, 255))
    draw = ImageDraw.Draw(sheet)

    grid_w = cols * pw + (cols - 1) * gap_px
    grid_h = rows * ph + (rows - 1) * gap_px
    start_x = max(0, (sheet_w - grid_w) // 2)
    start_y = max(0, (sheet_h - grid_h) // 2)

    placed = 0
    rgb_tile = photo_img.convert("RGB")
    for r in range(rows):
        for c in range(cols):
            if placed >= count:
                break
            x = start_x + c * (pw + gap_px)
            y = start_y + r * (ph + gap_px)
            sheet.paste(rgb_tile, (x, y))
            if cut_lines:
                draw.rectangle([x - 1, y - 1, x + pw, y + ph], outline=(148, 163, 184), width=2)
            placed += 1

    fmt = output_format.strip().lower()
    if fmt == "pdf":
        png_bytes, _, _ = encode_image_bytes(sheet, "png", dpi=dpi)
        out_bytes = image_to_pdf_bytes(png_bytes)
        mime = "application/pdf"
    else:
        fmt_clean = "png" if fmt == "png" else "jpg"
        out_bytes, _, mime = encode_image_bytes(sheet, fmt_clean, quality=95, dpi=dpi)

    return sheet, out_bytes, mime, {
        "sheet_size": key,
        "page_width": sheet_w,
        "page_height": sheet_h,
        "cols": cols,
        "rows": rows,
        "placed_copies": placed,
        "requested_copies": count,
        "dpi": dpi,
        "cut_lines": cut_lines,
    }
