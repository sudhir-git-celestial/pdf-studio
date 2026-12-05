"""Classical creative photo filters, vignette, grain, split-tone, .cube LUT, artistic effects, frames, watermark & collage."""

from __future__ import annotations

import math
from typing import Any

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

from services.image_ops import encode_image_bytes, image_to_pdf_bytes
from services.photo.models import PhotoStudioError

CREATIVE_FILTERS = ("none", "natural", "warm", "cool", "bw", "film", "vivid")
ARTISTIC_EFFECTS = ("none", "sketch", "pencil", "cartoon", "oil_paint")


def parse_cube_lut(cube_text: str) -> np.ndarray:
    """Parse standard 3D `.cube` LUT file safely into `(N, N, N, 3)` float32 table."""
    if not cube_text or len(cube_text) > 8 * 1024 * 1024:
        raise PhotoStudioError("Invalid or oversized .cube LUT file.", code="INVALID_LUT", status_code=400)
    size: int | None = None
    entries: list[list[float]] = []
    for raw_line in cube_text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.upper().startswith("LUT_3D_SIZE"):
            parts = line.split()
            if len(parts) >= 2:
                try:
                    size = int(parts[1])
                except ValueError as exc:
                    raise PhotoStudioError("Malformed LUT_3D_SIZE.", code="INVALID_LUT", status_code=400) from exc
            continue
        if any(line.upper().startswith(k) for k in ("TITLE", "DOMAIN_MIN", "DOMAIN_MAX", "LUT_1D_SIZE")):
            continue
        cols = line.split()
        if len(cols) >= 3:
            try:
                entries.append([float(cols[0]), float(cols[1]), float(cols[2])])
            except ValueError:
                continue
    if size is None or size < 2 or size > 65 or len(entries) != size * size * size:
        raise PhotoStudioError(
            "Unsupported .cube LUT (must contain valid LUT_3D_SIZE and RGB triplets).",
            code="INVALID_LUT",
            status_code=400,
        )
    # .cube index order: R fastest, G middle, B slowest -> transpose to (R, G, B, 3) for lookup
    arr = np.array(entries, dtype=np.float32).reshape((size, size, size, 3))
    arr = np.transpose(arr, (2, 1, 0, 3))
    return np.clip(arr, 0.0, 1.0)


def _apply_3d_lut(rgb: np.ndarray, lut: np.ndarray) -> np.ndarray:
    n = lut.shape[0]
    f = (rgb.astype(np.float32) / 255.0) * (n - 1)
    r0 = np.floor(f[..., 0]).astype(np.int32)
    g0 = np.floor(f[..., 1]).astype(np.int32)
    b0 = np.floor(f[..., 2]).astype(np.int32)
    r1 = np.minimum(r0 + 1, n - 1)
    g1 = np.minimum(g0 + 1, n - 1)
    b1 = np.minimum(b0 + 1, n - 1)
    dr = (f[..., 0] - r0)[..., None]
    dg = (f[..., 1] - g0)[..., None]
    db = (f[..., 2] - b0)[..., None]

    c000 = lut[r0, g0, b0]
    c100 = lut[r1, g0, b0]
    c010 = lut[r0, g1, b0]
    c110 = lut[r1, g1, b0]
    c001 = lut[r0, g0, b1]
    c101 = lut[r1, g0, b1]
    c011 = lut[r0, g1, b1]
    c111 = lut[r1, g1, b1]

    c00 = c000 * (1 - dr) + c100 * dr
    c01 = c001 * (1 - dr) + c101 * dr
    c10 = c010 * (1 - dr) + c110 * dr
    c11 = c011 * (1 - dr) + c111 * dr
    c0 = c00 * (1 - dg) + c10 * dg
    c1 = c01 * (1 - dg) + c11 * dg
    out = c0 * (1 - db) + c1 * db
    return np.clip(np.rint(out * 255.0), 0, 255).astype(np.uint8)


def _hex_to_rgb(hx: str, default: tuple[int, int, int]) -> tuple[int, int, int]:
    raw = (hx or "").strip().lstrip("#")
    if len(raw) == 3:
        raw = "".join(c * 2 for c in raw)
    if len(raw) != 6:
        return default
    try:
        return (int(raw[0:2], 16), int(raw[2:4], 16), int(raw[4:6], 16))
    except ValueError:
        return default


def apply_creative_effects(
    img: Image.Image,
    *,
    filter_preset: str = "none",
    artistic: str = "none",
    vignette: float = 0.0,
    grain: float = 0.0,
    split_tone_strength: float = 0.0,
    split_shadow_hex: str = "#1e3a8a",
    split_highlight_hex: str = "#fde68a",
    lut_text: str | None = None,
    border_px: int = 0,
    border_color: str = "#ffffff",
    watermark_text: str | None = None,
    watermark_opacity: float = 0.35,
) -> tuple[Image.Image, dict[str, Any]]:
    """Apply non-identity-altering classical filters, OpenCV artistic styles, LUT, frames & watermarks."""
    has_alpha = "A" in img.getbands()
    alpha_band = img.convert("RGBA").split()[3] if has_alpha else None
    work = np.array(img.convert("RGB"), dtype=np.uint8)

    # 1. Color Filter Preset
    fp = (filter_preset or "none").strip().lower()
    if fp == "warm":
        f = work.astype(np.float32)
        f[..., 0] = np.clip(f[..., 0] * 1.10 + 6, 0, 255)
        f[..., 2] = np.clip(f[..., 2] * 0.90, 0, 255)
        work = np.rint(f).astype(np.uint8)
    elif fp == "cool":
        f = work.astype(np.float32)
        f[..., 0] = np.clip(f[..., 0] * 0.90, 0, 255)
        f[..., 2] = np.clip(f[..., 2] * 1.12 + 5, 0, 255)
        work = np.rint(f).astype(np.uint8)
    elif fp == "bw":
        g = cv2.cvtColor(work, cv2.COLOR_RGB2GRAY)
        work = cv2.cvtColor(g, cv2.COLOR_GRAY2RGB)
    elif fp == "film":
        # Lifted blacks + warm midtones + crisp contrast
        f = work.astype(np.float32)
        f = np.clip(f * 1.06 + 8.0, 12.0, 248.0)
        f[..., 2] = np.clip(f[..., 2] * 0.94, 0, 255)
        work = np.rint(f).astype(np.uint8)
    elif fp == "vivid":
        hsv = cv2.cvtColor(work, cv2.COLOR_RGB2HSV).astype(np.float32)
        hsv[..., 1] = np.clip(hsv[..., 1] * 1.32, 0, 255)
        hsv[..., 2] = np.clip(hsv[..., 2] * 1.05, 0, 255)
        work = cv2.cvtColor(np.rint(hsv).astype(np.uint8), cv2.COLOR_HSV2RGB)
    elif fp == "natural":
        work = cv2.convertScaleAbs(work, alpha=1.04, beta=2)

    # 2. Optional 3D .cube LUT
    if lut_text and lut_text.strip():
        lut_arr = parse_cube_lut(lut_text)
        work = _apply_3d_lut(work, lut_arr)

    # 3. Split-tone highlights / shadows
    st_s = max(0.0, min(1.0, float(split_tone_strength)))
    if st_s > 0.0:
        sh_col = np.array(_hex_to_rgb(split_shadow_hex, (30, 58, 138)), dtype=np.float32)
        hi_col = np.array(_hex_to_rgb(split_highlight_hex, (253, 230, 138)), dtype=np.float32)
        f = work.astype(np.float32)
        lum = (0.299 * f[..., 0] + 0.587 * f[..., 1] + 0.114 * f[..., 2]) / 255.0
        sh_w = np.clip(1.0 - lum * 2.0, 0.0, 1.0)[..., None] * st_s * 0.32
        hi_w = np.clip((lum - 0.5) * 2.0, 0.0, 1.0)[..., None] * st_s * 0.32
        f = f * (1.0 - sh_w - hi_w) + sh_col * sh_w + hi_col * hi_w
        work = np.clip(np.rint(f), 0, 255).astype(np.uint8)

    # 4. Classical OpenCV Artistic Effects (sketch, pencil, cartoon, oil_paint)
    art = (artistic or "none").strip().lower()
    if art == "sketch":
        gray = cv2.cvtColor(work, cv2.COLOR_RGB2GRAY)
        inv = 255 - gray
        blur = cv2.GaussianBlur(inv, (21, 21), 0)
        dodge = cv2.divide(gray, 255 - blur, scale=256.0)
        work = cv2.cvtColor(dodge, cv2.COLOR_GRAY2RGB)
    elif art == "pencil":
        bgr = cv2.cvtColor(work, cv2.COLOR_RGB2BGR)
        _gray_s, color_s = cv2.pencilSketch(bgr, sigma_s=50, sigma_r=0.07, shade_factor=0.04)
        work = cv2.cvtColor(color_s, cv2.COLOR_BGR2RGB)
    elif art == "cartoon":
        bgr = cv2.cvtColor(work, cv2.COLOR_RGB2BGR)
        smooth = cv2.bilateralFilter(bgr, d=9, sigmaColor=75, sigmaSpace=75)
        gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
        edges = cv2.adaptiveThreshold(
            cv2.medianBlur(gray, 5), 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY, 9, 4
        )
        cart = cv2.bitwise_and(smooth, smooth, mask=edges)
        work = cv2.cvtColor(cart, cv2.COLOR_BGR2RGB)
    elif art == "oil_paint":
        bgr = cv2.cvtColor(work, cv2.COLOR_RGB2BGR)
        stylized = cv2.stylization(bgr, sigma_s=55, sigma_r=0.45)
        work = cv2.cvtColor(stylized, cv2.COLOR_BGR2RGB)

    # 5. Vignette
    vig = max(0.0, min(1.0, float(vignette)))
    if vig > 0.0:
        h, w = work.shape[:2]
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        dist = np.sqrt(((xx - w / 2.0) / max(1.0, w / 2.0)) ** 2 + ((yy - h / 2.0) / max(1.0, h / 2.0)) ** 2)
        v_mask = np.clip(1.0 - (dist ** 1.8) * vig * 0.72, 0.15, 1.0)[..., None]
        work = np.clip(np.rint(work.astype(np.float32) * v_mask), 0, 255).astype(np.uint8)

    # 6. Film Grain
    gr = max(0.0, min(1.0, float(grain)))
    if gr > 0.0:
        rng = np.random.default_rng(2026)
        noise = rng.normal(0.0, 4.0 + 18.0 * gr, size=(work.shape[0], work.shape[1], 1)).astype(np.float32)
        work = np.clip(np.rint(work.astype(np.float32) + noise), 0, 255).astype(np.uint8)

    out_img: Image.Image = Image.fromarray(work, mode="RGB")
    if alpha_band is not None and border_px <= 0:
        out_img = out_img.convert("RGBA")
        out_img.putalpha(alpha_band)

    # 7. Frame / Border
    bp = max(0, min(200, int(border_px)))
    if bp > 0:
        b_col = _hex_to_rgb(border_color, (255, 255, 255))
        out_img = ImageOps.expand(out_img.convert("RGB"), border=bp, fill=b_col)

    # 8. Optional Text Watermark
    wm = (watermark_text or "").strip()
    if wm:
        base_rgba = out_img.convert("RGBA")
        overlay = Image.new("RGBA", base_rgba.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(overlay)
        op_alpha = int(round(max(0.05, min(1.0, float(watermark_opacity))) * 255))
        # Tile diagonally / corner stamp cleanly
        w_im, h_im = base_rgba.size
        d.text((max(16, w_im // 18), max(16, h_im - max(36, h_im // 10))), wm[:64], fill=(255, 255, 255, op_alpha))
        out_img = Image.alpha_composite(base_rgba, overlay).convert("RGB" if border_px > 0 or not has_alpha else "RGBA")

    return out_img, {
        "filter": fp,
        "artistic": art,
        "lut_applied": bool(lut_text and lut_text.strip()),
        "ai_enhanced": False,
        "ai_note": None,
    }


def create_collage_or_contact_sheet(
    images: list[Image.Image],
    *,
    cols: int = 2,
    tile_w: int = 600,
    tile_h: int = 600,
    gap_px: int = 16,
    bg_color: str = "#ffffff",
    as_pdf: bool = False,
) -> tuple[Image.Image, bytes, str, dict[str, Any]]:
    """Combine multiple photos cleanly into a grid collage or printable PDF contact sheet."""
    if not images:
        raise PhotoStudioError("Select at least 1 photo for collage.", code="EMPTY_COLLAGE", status_code=400)
    capped = images[:16]
    c = max(1, min(4, int(cols)))
    r = math.ceil(len(capped) / c)
    tw = max(120, min(1600, int(tile_w)))
    th = max(120, min(1600, int(tile_h)))
    gap = max(0, min(64, int(gap_px)))

    canvas_w = c * tw + (c + 1) * gap
    canvas_h = r * th + (r + 1) * gap
    bg_rgb = _hex_to_rgb(bg_color, (255, 255, 255))
    board = Image.new("RGB", (canvas_w, canvas_h), bg_rgb)

    for idx, im in enumerate(capped):
        rr, cc = divmod(idx, c)
        fitted = ImageOps.fit(im.convert("RGB"), (tw, th), method=Image.Resampling.LANCZOS)
        board.paste(fitted, (gap + cc * (tw + gap), gap + rr * (th + gap)))

    if as_pdf:
        png_bytes, _, _ = encode_image_bytes(board, "png")
        out_bytes = image_to_pdf_bytes(png_bytes)
        mime = "application/pdf"
    else:
        out_bytes, _, mime = encode_image_bytes(board, "jpg", quality=92)

    return board, out_bytes, mime, {
        "cols": c,
        "rows": r,
        "count": len(capped),
        "width": canvas_w,
        "height": canvas_h,
    }
