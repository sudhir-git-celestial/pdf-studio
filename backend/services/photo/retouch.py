"""Natural, non-geometric portrait retouch (landmark skin mask + frequency separation)."""

from __future__ import annotations

from typing import Any

import cv2
import numpy as np
from PIL import Image

from services.photo.face import _ensure_faces, _feathered_ellipse_mask
from services.photo.provider import ModelProvider

RETOUCH_PRESETS: dict[str, dict[str, float]] = {
    "natural": {
        "blemish": 0.2,
        "tone_evenness": 0.15,
        "shine_reduction": 0.15,
        "portrait_light": 0.1,
        "shadow_fill": 0.1,
    },
    "clean": {
        "blemish": 0.4,
        "tone_evenness": 0.3,
        "shine_reduction": 0.35,
        "portrait_light": 0.25,
        "shadow_fill": 0.25,
    },
    "studio": {
        "blemish": 0.55,
        "tone_evenness": 0.45,
        "shine_reduction": 0.5,
        "portrait_light": 0.45,
        "shadow_fill": 0.4,
    },
}


def _build_skin_and_face_masks(
    img_shape: tuple[int, int],
    faces: list[dict[str, Any]],
) -> tuple[np.ndarray, np.ndarray]:
    """Return `(skin_mask, face_mask)` float32 in `[0.0, 1.0]` strictly `0.0` outside face bounds."""
    h, w = img_shape
    face_mask = np.zeros((h, w), dtype=np.float32)
    skin_mask = np.zeros((h, w), dtype=np.float32)

    for face in faces:
        bx = face["bbox"]
        lm = face["landmarks"]
        fx = float(bx["x"]) * w
        fy = float(bx["y"]) * h
        fw = max(16.0, float(bx["width"]) * w)
        fh = max(16.0, float(bx["height"]) * h)
        cx, cy = fx + fw / 2.0, fy + fh / 2.0

        f_m = _feathered_ellipse_mask(h, w, cx, cy, fw * 0.46, fh * 0.52)
        face_mask = np.maximum(face_mask, f_m)

        # Exclude eyes & mouth cleanly from smoothing so iris & lip detail never softens
        exclude = np.zeros((h, w), dtype=np.float32)
        for ek in ("left_eye", "right_eye"):
            ex, ey = float(lm[ek][0]) * w, float(lm[ek][1]) * h
            exclude = np.maximum(exclude, _feathered_ellipse_mask(h, w, ex, ey, max(5.0, fw * 0.14), max(4.0, fh * 0.09)))
        mx = ((float(lm["mouth_left"][0]) + float(lm["mouth_right"][0])) * 0.5) * w
        my = ((float(lm["mouth_left"][1]) + float(lm["mouth_right"][1])) * 0.5) * h
        mw = max(8.0, abs(float(lm["mouth_right"][0]) - float(lm["mouth_left"][0])) * w * 0.65)
        exclude = np.maximum(exclude, _feathered_ellipse_mask(h, w, mx, my, mw, max(5.0, fh * 0.08)))

        s_m = np.clip(f_m * (1.0 - exclude), 0.0, 1.0)
        skin_mask = np.maximum(skin_mask, s_m)

    return skin_mask, face_mask


def retouch_faces(
    img: Image.Image,
    provider: ModelProvider,
    *,
    selected_indices: list[int] | None = None,
    blemish: float = 0.2,
    tone_evenness: float = 0.15,
    shine_reduction: float = 0.15,
    portrait_light: float = 0.1,
    shadow_fill: float = 0.1,
) -> tuple[Image.Image, dict[str, Any]]:
    """Apply natural skin retouch using frequency separation inside skin masks (no geometric face reshaping)."""
    b_s = max(0.0, min(1.0, float(blemish)))
    te_s = max(0.0, min(1.0, float(tone_evenness)))
    sh_s = max(0.0, min(1.0, float(shine_reduction)))
    pl_s = max(0.0, min(1.0, float(portrait_light)))
    sf_s = max(0.0, min(1.0, float(shadow_fill)))

    # Strict identity check at strength 0 across all controls
    if b_s == 0.0 and te_s == 0.0 and sh_s == 0.0 and pl_s == 0.0 and sf_s == 0.0:
        return img.copy(), {"faces_retouched": 0, "ai_enhanced": False, "ai_note": None}

    has_alpha = "A" in img.getbands()
    alpha_band = img.convert("RGBA").split()[3] if has_alpha else None
    orig_rgb = np.array(img.convert("RGB"), dtype=np.uint8)
    _, chosen = _ensure_faces(orig_rgb, provider, selected_indices)

    h, w = orig_rgb.shape[:2]
    skin_mask, face_mask = _build_skin_and_face_masks((h, w), chosen)
    work = orig_rgb.astype(np.float32)

    # 1. Blemish & spot removal via frequency separation (low-freq smooth + high-freq pore texture preserved)
    if b_s > 0.0:
        # High-frequency fine pore detail
        fine_blur = cv2.GaussianBlur(work, (5, 5), sigmaX=1.0)
        high_freq = work - fine_blur
        # Broad smooth base to eliminate spot/blemish variations
        med_k = max(5, min(19, int(round(min(h, w) * 0.025)) | 1))
        broad_smooth = cv2.medianBlur(orig_rgb, med_k).astype(np.float32)
        broad_smooth = cv2.GaussianBlur(broad_smooth, (9, 9), sigmaX=3.0)
        reconstructed = np.clip(broad_smooth + high_freq * 0.88, 0.0, 255.0)
        w3 = (skin_mask * b_s * 0.78)[..., None]
        work = work * (1.0 - w3) + reconstructed * w3

    # 2. Skin tone even-out in LAB chroma channels only
    if te_s > 0.0:
        lab = cv2.cvtColor(np.clip(np.rint(work), 0, 255).astype(np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32)
        a_smooth = cv2.GaussianBlur(lab[..., 1], (15, 15), sigmaX=5.0)
        b_smooth = cv2.GaussianBlur(lab[..., 2], (15, 15), sigmaX=5.0)
        m = skin_mask * te_s * 0.65
        lab[..., 1] = lab[..., 1] * (1.0 - m) + a_smooth * m
        lab[..., 2] = lab[..., 2] * (1.0 - m) + b_smooth * m
        work = cv2.cvtColor(np.clip(np.rint(lab), 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB).astype(np.float32)

    # 3. Shine reduction (compress bright specular forehead/nose highlights inside skin mask)
    if sh_s > 0.0:
        lum = 0.299 * work[..., 0] + 0.587 * work[..., 1] + 0.114 * work[..., 2]
        spec_weight = np.clip((lum - 185.0) / 70.0, 0.0, 1.0) * skin_mask * sh_s * 0.45
        darkened = work * (1.0 - spec_weight[..., None]) + cv2.GaussianBlur(work, (11, 11), 3.0) * 0.86 * spec_weight[..., None]
        work = np.clip(darkened, 0.0, 255.0)

    # 4. Soft portrait light & facial shadow fill (strictly inside face_mask)
    if pl_s > 0.0 or sf_s > 0.0:
        lum = (0.299 * work[..., 0] + 0.587 * work[..., 1] + 0.114 * work[..., 2]) / 255.0
        lift = np.zeros((h, w), dtype=np.float32)
        if pl_s > 0.0:
            lift += 0.12 * pl_s * face_mask
        if sf_s > 0.0:
            shadow_w = np.clip(1.0 - lum * 2.1, 0.0, 1.0)
            lift += 0.24 * sf_s * shadow_w * face_mask
        work = np.clip(work * (1.0 + lift[..., None]), 0.0, 255.0)

    # Guarantee every pixel strictly outside face_mask == 0 remains untouched bit-for-bit
    out_u8 = np.clip(np.rint(work), 0, 255).astype(np.uint8)
    out_u8 = np.where((face_mask > 0.0)[..., None], out_u8, orig_rgb)

    out_img: Image.Image = Image.fromarray(out_u8, mode="RGB")
    if alpha_band is not None:
        out_img = out_img.convert("RGBA")
        out_img.putalpha(alpha_band)

    return out_img, {"faces_retouched": len(chosen), "ai_enhanced": False, "ai_note": None}
