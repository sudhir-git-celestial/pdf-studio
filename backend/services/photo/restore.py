"""Old photo repair (scratch/crease auto-detect + LaMa), DDColor colorization, defade, and scan cleanup."""

from __future__ import annotations

from typing import Any

import cv2
import numpy as np
from PIL import Image

from services.photo.background import magic_eraser_photo
from services.photo.face import detect_faces_and_landmarks, restore_faces_pipeline
from services.photo.models import AI_ENHANCED_NOTE
from services.photo.provider import ModelProvider

COLORIZE_DISCLAIMER = "Colors are AI guesses and may not match historical reality."


def detect_scratches_mask(img: Image.Image) -> np.ndarray:
    """Detect thin high-contrast bright/dark scratches, creases, and dust specks into a uint8 mask."""
    gray = cv2.cvtColor(np.array(img.convert("RGB"), dtype=np.uint8), cv2.COLOR_RGB2GRAY)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    tophat = cv2.morphologyEx(gray, cv2.MORPH_TOPHAT, k)
    blackhat = cv2.morphologyEx(gray, cv2.MORPH_BLACKHAT, k)
    combined = np.maximum(tophat, blackhat)
    thresh = max(30, int(np.percentile(combined, 99.0)))
    _, mask = cv2.threshold(combined, thresh, 255, cv2.THRESH_BINARY)
    # Remove tiny noise (<4 px) and slightly dilate scratches
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    mask = cv2.dilate(mask, np.ones((3, 3), np.uint8), iterations=1)
    return mask.astype(np.uint8)


def _auto_crop_scan_borders(rgb: np.ndarray) -> np.ndarray:
    """Trim uniform bright or dark flatbed scanner borders safely."""
    h, w = rgb.shape[:2]
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).astype(np.float32)
    row_std = gray.std(axis=1)
    col_std = gray.std(axis=0)
    # Content rows/cols have noticeable variance (>4.0)
    active_r = np.where(row_std > 4.0)[0]
    active_c = np.where(col_std > 4.0)[0]
    if len(active_r) < max(16, h // 3) or len(active_c) < max(16, w // 3):
        return rgb
    y0, y1 = max(0, int(active_r[0])), min(h, int(active_r[-1]) + 1)
    x0, x1 = max(0, int(active_c[0])), min(w, int(active_c[-1]) + 1)
    if (x1 - x0) < 32 or (y1 - y0) < 32:
        return rgb
    return rgb[y0:y1, x0:x1]


def _deskew_scan(rgb: np.ndarray) -> tuple[np.ndarray, float]:
    """Estimate small tilt angle (<= 12 deg) via Hough lines and deskew cleanly."""
    h, w = rgb.shape[:2]
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    edges = cv2.Canny(gray, 50, 150)
    lines = cv2.HoughLinesP(edges, 1, np.pi / 180.0, threshold=80, minLineLength=max(40, w // 4), maxLineGap=10)
    if lines is None:
        return rgb, 0.0
    angles: list[float] = []
    for ln in lines[:40]:
        x1, y1, x2, y2 = [float(v) for v in ln[0]]
        ang = float(np.degrees(np.arctan2(y2 - y1, x2 - x1)))
        if -12.0 <= ang <= 12.0:
            angles.append(ang)
    if not angles:
        return rgb, 0.0
    med_ang = float(np.median(angles))
    if abs(med_ang) < 0.4:
        return rgb, 0.0
    mat = cv2.getRotationMatrix2D((w / 2.0, h / 2.0), med_ang, 1.0)
    deskewed = cv2.warpAffine(rgb, mat, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    return deskewed, round(med_ang, 2)


def restore_old_photo(
    img: Image.Image,
    provider: ModelProvider,
    *,
    auto_scratches: bool = False,
    brush_mask_u8: np.ndarray | None = None,
    defade: float = 0.0,
    scan_deskew: bool = False,
    scan_crop_borders: bool = False,
    colorize_strength: float = 0.0,
    face_restore: bool = False,
    codeformer_fidelity: float = 0.7,
) -> tuple[Image.Image, dict[str, Any]]:
    """Restore old/scanned photos: deskew/crop -> scratch/crease LaMa repair -> defade -> colorize -> face restore."""
    work = img.convert("RGB")
    ai_used = False
    warnings: list[str] = []
    deskew_deg = 0.0

    if scan_deskew or scan_crop_borders:
        arr = np.array(work, dtype=np.uint8)
        if scan_crop_borders:
            arr = _auto_crop_scan_borders(arr)
        if scan_deskew:
            arr, deskew_deg = _deskew_scan(arr)
        work = Image.fromarray(arr, mode="RGB")

    # Combine manual scratch brush + optional auto-detected scratches into one LaMa pass
    combined_mask = np.zeros((work.height, work.width), dtype=np.uint8)
    if auto_scratches:
        combined_mask = np.maximum(combined_mask, detect_scratches_mask(work))
    if brush_mask_u8 is not None:
        m = brush_mask_u8
        if m.shape[:2] != (work.height, work.width):
            m = cv2.resize(m, (work.width, work.height), interpolation=cv2.INTER_NEAREST)
        combined_mask = np.maximum(combined_mask, np.where(m > 10, np.uint8(255), np.uint8(0)))

    repaired_px = int(np.count_nonzero(combined_mask > 0))
    if repaired_px > 0:
        work, er_meta = magic_eraser_photo(work, combined_mask, provider)
        ai_used = ai_used or bool(er_meta.get("ai_enhanced"))

    # Fade & contrast restore (stretch 2%..98% per channel + gentle LAB CLAHE)
    df = max(0.0, min(1.0, float(defade)))
    if df > 0.0:
        arr = np.array(work, dtype=np.float32)
        stretched = arr.copy()
        for c in range(3):
            lo, hi = np.percentile(arr[..., c], (2.0, 98.0))
            if hi > lo + 8.0:
                stretched[..., c] = np.clip((arr[..., c] - lo) * (255.0 / (hi - lo)), 0.0, 255.0)
        lab = cv2.cvtColor(np.rint(stretched).astype(np.uint8), cv2.COLOR_RGB2LAB)
        l_ch, a_ch, b_ch = cv2.split(lab)
        l_ch = cv2.createCLAHE(clipLimit=1.8, tileGridSize=(8, 8)).apply(l_ch)
        defaded = cv2.cvtColor(cv2.merge((l_ch, a_ch, b_ch)), cv2.COLOR_LAB2RGB).astype(np.float32)
        work_arr = np.rint(arr * (1.0 - df) + defaded * df).astype(np.uint8)
        work = Image.fromarray(work_arr, mode="RGB")

    # Colorize B&W via DDColor
    cs = max(0.0, min(1.0, float(colorize_strength)))
    if cs > 0.0:
        orig_arr = np.array(work, dtype=np.uint8)
        col_rgb = provider.colorize_photo(orig_arr)
        blended = np.rint(col_rgb.astype(np.float32) * cs + orig_arr.astype(np.float32) * (1.0 - cs)).astype(np.uint8)
        work = Image.fromarray(blended, mode="RGB")
        ai_used = ai_used or provider.is_ai_neural
        warnings.append(COLORIZE_DISCLAIMER)

    # Restore faces on old portraits if requested & faces exist
    faces_restored = 0
    if face_restore and detect_faces_and_landmarks(work, provider):
        work, f_meta = restore_faces_pipeline(
            work,
            provider,
            method="codeformer",
            fidelity=codeformer_fidelity,
        )
        faces_restored = int(f_meta.get("faces_restored", 0))
        ai_used = ai_used or bool(f_meta.get("ai_enhanced"))

    return work, {
        "repaired_pixels": repaired_px,
        "deskew_deg": deskew_deg,
        "faces_restored": faces_restored,
        "colorized": cs > 0.0,
        "colorize_note": COLORIZE_DISCLAIMER if cs > 0.0 else None,
        "warnings": warnings,
        "ai_enhanced": ai_used,
        "ai_note": AI_ENHANCED_NOTE if ai_used else None,
    }
