"""Offline local Photo Studio services (models, worker queue, providers, enhance, background, face, retouch, passport, privacy, restore, creative, batch)."""

from services.photo.batch import MAX_BATCH_FILES, BatchItemResult, PhotoBatchJob, PhotoBatchManager
from services.photo.creative import (
    ARTISTIC_EFFECTS,
    CREATIVE_FILTERS,
    apply_creative_effects,
    create_collage_or_contact_sheet,
    parse_cube_lut,
)
from services.photo.enhance import auto_enhance_chain, enhance_photo, estimate_enhance_time_sec, upscale_photo
from services.photo.face import (
    auto_crop_headshot,
    detect_faces_and_landmarks,
    polish_face_features,
    restore_faces_pipeline,
)
from services.photo.models import (
    MODEL_REGISTRY,
    ModelChecksumError,
    ModelManager,
    ModelNotDownloadedError,
    ModelSpec,
    PhotoStudioError,
    detect_hardware,
)
from services.photo.passport import (
    PASSPORT_DISCLAIMER,
    PASSPORT_PRESETS,
    compute_passport_dimensions,
    create_passport_photo,
    generate_print_sheet,
)
from services.photo.privacy import (
    clean_photo_exif,
    inspect_photo_exif,
    privacy_anonymize_faces,
    privacy_anonymize_regions,
)
from services.photo.provider import (
    FakeModelProvider,
    ModelProvider,
    RealModelProvider,
    resolve_photo_provider,
)
from services.photo.restore import COLORIZE_DISCLAIMER, detect_scratches_mask, restore_old_photo
from services.photo.retouch import RETOUCH_PRESETS, retouch_faces
from services.photo.worker import PhotoJob, PhotoJobManager

__all__ = [
    "ARTISTIC_EFFECTS",
    "BatchItemResult",
    "COLORIZE_DISCLAIMER",
    "CREATIVE_FILTERS",
    "FakeModelProvider",
    "MAX_BATCH_FILES",
    "MODEL_REGISTRY",
    "ModelChecksumError",
    "ModelManager",
    "ModelNotDownloadedError",
    "ModelProvider",
    "ModelSpec",
    "PASSPORT_DISCLAIMER",
    "PASSPORT_PRESETS",
    "PhotoBatchJob",
    "PhotoBatchManager",
    "PhotoJob",
    "PhotoJobManager",
    "PhotoStudioError",
    "RETOUCH_PRESETS",
    "RealModelProvider",
    "apply_creative_effects",
    "auto_crop_headshot",
    "auto_enhance_chain",
    "clean_photo_exif",
    "compute_passport_dimensions",
    "create_collage_or_contact_sheet",
    "create_passport_photo",
    "detect_faces_and_landmarks",
    "detect_hardware",
    "detect_scratches_mask",
    "enhance_photo",
    "estimate_enhance_time_sec",
    "generate_print_sheet",
    "inspect_photo_exif",
    "parse_cube_lut",
    "polish_face_features",
    "privacy_anonymize_faces",
    "privacy_anonymize_regions",
    "resolve_photo_provider",
    "restore_faces_pipeline",
    "restore_old_photo",
    "retouch_faces",
    "upscale_photo",
]
