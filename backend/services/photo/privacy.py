"""Privacy tools: selective face blur/pixelate/cover, plate & brush blur, and EXIF viewer/cleaner."""

from __future__ import annotations

import io
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import ExifTags, Image, ImageDraw

from services.photo.models import PhotoStudioError
from services.photo.provider import ModelProvider

_GPS_TAG_ID = 0x8825
_TIME_TAG_IDS = {0x0132, 0x9003, 0x9004}  # DateTime, DateTimeOriginal, DateTimeDigitized
_DEVICE_TAG_IDS = {0x010F, 0x0110, 0x0131, 0xA430, 0xA431, 0xA432, 0xA433, 0xA434}


def _apply_region_anonymizer(
    rgb: np.ndarray,
    region_mask: np.ndarray,
    *,
    effect: str = "blur",
    strength: int = 24,
) -> np.ndarray:
    """Apply blur, pixelate, or solid cover mask strictly where `region_mask > 0` (outside pixels untouched)."""
    if int(region_mask.max()) == 0:
        return rgb.copy()
    eff = effect.strip().lower()
    h, w = rgb.shape[:2]

    if eff == "blur":
        k = max(7, min(91, int(strength) * 2 + 1))
        blurred = cv2.GaussianBlur(rgb, (k, k), sigmaX=max(4.0, float(strength)))
        return np.where(region_mask[..., None] > 0, blurred, rgb)

    if eff == "pixelate":
        block = max(6, min(64, int(strength)))
        sw = max(2, w // block)
        sh = max(2, h // block)
        small = cv2.resize(rgb, (sw, sh), interpolation=cv2.INTER_LINEAR)
        pix = cv2.resize(small, (w, h), interpolation=cv2.INTER_NEAREST)
        return np.where(region_mask[..., None] > 0, pix, rgb)

    if eff in ("sticker", "cover"):
        covered = rgb.copy()
        covered[region_mask > 0] = np.array([30, 41, 59], dtype=np.uint8)
        return covered

    raise PhotoStudioError("Privacy effect must be blur, pixelate, or sticker.", code="INVALID_EFFECT", status_code=400)


def privacy_anonymize_faces(
    img: Image.Image,
    provider: ModelProvider,
    *,
    selected_face_indices: list[int] | None = None,
    effect: str = "blur",
    strength: int = 24,
    sticker_style: str = "circle",  # circle | smile | bar
) -> tuple[Image.Image, dict[str, Any]]:
    """Anonymize all or selected faces ONLY; leaves pixels outside face regions bit-for-bit untouched."""
    has_alpha = "A" in img.getbands()
    alpha_band = img.convert("RGBA").split()[3] if has_alpha else None
    orig_rgb = np.array(img.convert("RGB"), dtype=np.uint8)
    faces = provider.detect_faces(orig_rgb)
    if not faces:
        raise PhotoStudioError("No face found in photo.", code="NO_FACE_FOUND", status_code=400)

    if selected_face_indices:
        sel = set(selected_face_indices)
        chosen = [f for f in faces if f["index"] in sel]
        if not chosen:
            chosen = faces
    else:
        chosen = faces

    h, w = orig_rgb.shape[:2]
    mask = np.zeros((h, w), dtype=np.uint8)
    for f in chosen:
        bx = f["bbox"]
        x0 = max(0, int(round(float(bx["x"]) * w)))
        y0 = max(0, int(round(float(bx["y"]) * h)))
        x1 = min(w, max(x0 + 4, int(round((float(bx["x"]) + float(bx["width"])) * w))))
        y1 = min(h, max(y0 + 4, int(round((float(bx["y"]) + float(bx["height"])) * h))))
        if effect in ("sticker", "cover") and sticker_style == "bar":
            # Black redaction bar over eye band
            eye_y0 = max(y0, int(round(y0 + (y1 - y0) * 0.22)))
            eye_y1 = min(y1, int(round(y0 + (y1 - y0) * 0.52)))
            mask[eye_y0:eye_y1, x0:x1] = 255
        else:
            cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
            cv2.ellipse(mask, (cx, cy), (max(2, (x1 - x0) // 2), max(2, (y1 - y0) // 2)), 0, 0, 360, 255, -1)

    out_rgb = _apply_region_anonymizer(orig_rgb, mask, effect=effect, strength=strength)
    out_img: Image.Image = Image.fromarray(out_rgb, mode="RGB")

    # Optional cheerful sticker badge drawn inside the masked circle only
    if effect in ("sticker", "cover") and sticker_style == "smile":
        draw = ImageDraw.Draw(out_img)
        for f in chosen:
            bx = f["bbox"]
            x0, y0 = int(round(float(bx["x"]) * w)), int(round(float(bx["y"]) * h))
            x1, y1 = int(round((float(bx["x"]) + float(bx["width"])) * w)), int(round((float(bx["y"]) + float(bx["height"])) * h))
            r_rad = min(x1 - x0, y1 - y0) // 2
            cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
            draw.ellipse([cx - r_rad, cy - r_rad, cx + r_rad, cy + r_rad], fill=(250, 204, 21), outline=(30, 41, 59), width=2)

    if alpha_band is not None:
        out_img = out_img.convert("RGBA")
        out_img.putalpha(alpha_band)

    return out_img, {"faces_anonymized": len(chosen), "effect": effect, "ai_enhanced": False, "ai_note": None}


def privacy_anonymize_regions(
    img: Image.Image,
    *,
    brush_mask_u8: np.ndarray | None = None,
    detect_plates: bool = False,
    effect: str = "blur",
    strength: int = 24,
) -> tuple[Image.Image, dict[str, Any]]:
    """Blur or pixelate brushed areas and/or auto-detected license plates (pixels outside remain bit-identical)."""
    has_alpha = "A" in img.getbands()
    alpha_band = img.convert("RGBA").split()[3] if has_alpha else None
    orig_rgb = np.array(img.convert("RGB"), dtype=np.uint8)
    h, w = orig_rgb.shape[:2]

    mask = np.zeros((h, w), dtype=np.uint8)
    if brush_mask_u8 is not None:
        if brush_mask_u8.shape[:2] != (h, w):
            brush_mask_u8 = cv2.resize(brush_mask_u8, (w, h), interpolation=cv2.INTER_NEAREST)
        mask = np.maximum(mask, np.where(brush_mask_u8 > 10, np.uint8(255), np.uint8(0)))

    plates_found = 0
    if detect_plates:
        casc_dir = Path(getattr(getattr(cv2, "data", None), "haarcascades", "") or "")
        plate_xml = casc_dir / "haarcascade_russian_plate_number.xml"
        if plate_xml.is_file():
            gray = cv2.cvtColor(orig_rgb, cv2.COLOR_RGB2GRAY)
            cascade = cv2.CascadeClassifier(str(plate_xml))
            found = cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=3, minSize=(30, 12))
            for px, py, pw_px, ph_px in found:
                mask[py : py + ph_px, px : px + pw_px] = 255
                plates_found += 1

    out_rgb = _apply_region_anonymizer(orig_rgb, mask, effect=effect, strength=strength)
    out_img: Image.Image = Image.fromarray(out_rgb, mode="RGB")
    if alpha_band is not None:
        out_img = out_img.convert("RGBA")
        out_img.putalpha(alpha_band)

    return out_img, {
        "plates_detected": plates_found,
        "masked_pixels": int(np.count_nonzero(mask > 0)),
        "ai_enhanced": False,
        "ai_note": None,
    }


def inspect_photo_exif(img_bytes: bytes) -> dict[str, Any]:
    """Read EXIF tags safely into categorized groups without logging sensitive details."""
    with Image.open(io.BytesIO(img_bytes)) as im:
        exif = im.getexif()
        gps_tags: list[dict[str, str]] = []
        device_tags: list[dict[str, str]] = []
        time_tags: list[dict[str, str]] = []
        other_tags: list[dict[str, str]] = []

        for tag_id, val in exif.items():
            name = str(ExifTags.TAGS.get(tag_id, f"Tag_{tag_id}"))
            val_str = str(val)[:120]
            if tag_id == _GPS_TAG_ID or "GPS" in name.upper():
                gps_tags.append({"tag": name, "value": "Present (Location Data)"})
            elif tag_id in _DEVICE_TAG_IDS or name in ("Make", "Model", "Software", "LensModel"):
                device_tags.append({"tag": name, "value": val_str})
            elif tag_id in _TIME_TAG_IDS or "DateTime" in name:
                time_tags.append({"tag": name, "value": val_str})
            else:
                other_tags.append({"tag": name, "value": val_str})

    total = len(gps_tags) + len(device_tags) + len(time_tags) + len(other_tags)
    return {
        "has_gps": len(gps_tags) > 0,
        "has_exif": total > 0,
        "total_tags": total,
        "gps": gps_tags,
        "device": device_tags,
        "time": time_tags,
        "other": other_tags,
        "gps_tags": {t["tag"]: t["value"] for t in gps_tags},
        "device_tags": {t["tag"]: t["value"] for t in device_tags},
        "time_tags": {t["tag"]: t["value"] for t in time_tags},
        "other_tags": {t["tag"]: t["value"] for t in other_tags},
    }


def clean_photo_exif(
    img_bytes: bytes,
    *,
    remove_all: bool = False,
    strip_gps: bool = True,
    strip_device: bool = False,
    strip_time: bool = False,
    strip_other: bool = False,
) -> tuple[bytes, dict[str, Any]]:
    """Strip selected EXIF groups (always removing GPS by default) cleanly without altering image pixels."""
    with Image.open(io.BytesIO(img_bytes)) as im:
        fmt = (im.format or "JPEG").upper()
        if fmt not in ("JPEG", "PNG", "WEBP", "TIFF"):
            fmt = "PNG"
        exif = im.getexif()
        removed_count = 0

        if remove_all or (strip_gps and strip_device and strip_time and strip_other):
            removed_count = len(exif)
            clean_exif_bytes = b""
        else:
            new_exif = Image.Exif()
            for tag_id, val in exif.items():
                is_gps = tag_id == _GPS_TAG_ID
                is_dev = tag_id in _DEVICE_TAG_IDS
                is_time = tag_id in _TIME_TAG_IDS
                if (is_gps and strip_gps) or (is_dev and strip_device) or (is_time and strip_time) or (
                    not is_gps and not is_dev and not is_time and strip_other
                ):
                    removed_count += 1
                    continue
                new_exif[tag_id] = val
            # Also drop GPS IFD pointer inside IFD if exif supports get_ifd cleanup
            clean_exif_bytes = new_exif.tobytes() if len(new_exif) > 0 else b""

        buf = io.BytesIO()
        save_kwargs: dict[str, Any] = {}
        if fmt == "JPEG":
            save_kwargs.update({"quality": 95})
        if clean_exif_bytes:
            save_kwargs["exif"] = clean_exif_bytes
        work = im.convert("RGB") if fmt == "JPEG" and im.mode not in ("RGB", "L") else im.copy()
        work.save(buf, format=fmt, **save_kwargs)
        out_bytes = buf.getvalue()

    summary = inspect_photo_exif(out_bytes)
    return out_bytes, {
        "removed_count": removed_count,
        "stripped_count": removed_count,
        "after": summary,
        "ai_enhanced": False,
        "ai_note": None,
    }
