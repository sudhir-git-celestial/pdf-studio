"""UUID-keyed temporary file and version store with automatic TTL expiration."""

from __future__ import annotations

import os
import re
import secrets
import threading
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from services.security import AccessDeniedError


class FileNotFoundInStoreError(Exception):
    """Raised when a requested file UUID is missing or expired."""


class InvalidFileIdError(Exception):
    """Raised when a supplied file ID is not a valid UUID."""


@dataclass
class FileRecord:
    """Metadata for a single stored PDF version."""

    file_id: str
    path: Path
    page_count: int
    pages: list[dict[str, Any]]
    size_bytes: int
    is_scanned_hint: bool
    created_at: float
    last_accessed: float
    forms_count: int = 0
    is_encrypted: bool = False
    parent_id: str | None = None
    op: str | None = None
    converted_from: str | None = None
    owner_session_id: str = "default"
    stripped_active_content: dict[str, int] = field(default_factory=dict)
    extra: dict[str, Any] = field(default_factory=dict)

    def to_metadata(self) -> dict[str, Any]:
        """Serialize safe operational metadata (never file contents)."""
        return {
            "file_id": self.file_id,
            "page_count": self.page_count,
            "pages": self.pages,
            "size_bytes": self.size_bytes,
            "is_scanned_hint": self.is_scanned_hint,
            "forms_count": self.forms_count,
            "is_encrypted": self.is_encrypted,
            "parent_id": self.parent_id,
            "op": self.op,
            "converted_from": self.converted_from,
            "stripped_active_content": self.stripped_active_content,
        }


@dataclass
class AssetRecord:
    """Metadata for a temporary image/asset stored by UUID."""

    asset_id: str
    path: Path
    ext: str
    size_bytes: int
    created_at: float
    last_accessed: float
    original_name: str = "attachment.bin"
    owner_session_id: str = "default"


@dataclass
class ImageRecord:
    """Metadata for a temporary image version stored by UUID."""

    image_id: str
    path: Path
    ext: str
    mime_type: str
    width: int
    height: int
    size_bytes: int
    mode: str
    has_alpha: bool
    created_at: float
    last_accessed: float
    parent_id: str | None = None
    op: str | None = None
    owner_session_id: str = "default"
    no_expire: bool = False
    extra: dict[str, Any] = field(default_factory=dict)

    def to_metadata(self) -> dict[str, Any]:
        """Serialize safe operational metadata (never image contents)."""
        data = {
            "image_id": self.image_id,
            "ext": self.ext,
            "mime_type": self.mime_type,
            "width": self.width,
            "height": self.height,
            "size_bytes": self.size_bytes,
            "mode": self.mode,
            "has_alpha": self.has_alpha,
            "parent_id": self.parent_id,
            "op": self.op,
        }
        if self.extra:
            data.update(self.extra)
        return data


_TOKEN_PART_RE = re.compile(r"^[A-Za-z0-9_-]{12,64}$")


def validate_uuid(file_id: str) -> str:
    """Validate an unguessable `{uuid4}.{token}` or bare `uuid4` identifier to block path traversal."""
    if not file_id or not isinstance(file_id, str):
        raise InvalidFileIdError("Invalid file identifier.")
    if "." in file_id:
        uuid_part, token_part = file_id.split(".", 1)
        if not _TOKEN_PART_RE.match(token_part):
            raise InvalidFileIdError("Invalid file identifier.")
    else:
        uuid_part = file_id
    try:
        parsed = uuid.UUID(uuid_part)
    except (ValueError, AttributeError, TypeError) as exc:
        raise InvalidFileIdError("Invalid file identifier.") from exc
    return f"{parsed}.{token_part}" if "." in file_id else str(parsed)


class TempFileStore:
    """Thread-safe temporary PDF store with UUID filenames and TTL cleanup."""

    def __init__(self, base_dir: Path, ttl_seconds: int = 1800) -> None:
        self.base_dir = Path(base_dir).resolve()
        self.ttl_seconds = ttl_seconds
        self._records: dict[str, FileRecord] = {}
        self._assets: dict[str, AssetRecord] = {}
        self._images: dict[str, ImageRecord] = {}
        self._lock = threading.RLock()
        self.base_dir.mkdir(parents=True, exist_ok=True)
        try:
            os.chmod(self.base_dir, 0o700)
        except OSError:
            pass

    def save_pdf(
        self,
        pdf_bytes: bytes,
        *,
        page_count: int,
        pages: list[dict[str, Any]],
        is_scanned_hint: bool,
        forms_count: int = 0,
        is_encrypted: bool = False,
        parent_id: str | None = None,
        op: str | None = None,
        converted_from: str | None = None,
        owner_session_id: str = "default",
        stripped_active_content: dict[str, int] | None = None,
    ) -> FileRecord:
        """Persist validated PDF bytes under a new UUID filename with unguessable token ID."""
        disk_uuid = str(uuid.uuid4())
        file_id = f"{disk_uuid}.{secrets.token_urlsafe(16)}"
        target_path = self.base_dir / f"{disk_uuid}.pdf"
        tmp_path = self.base_dir / f".{disk_uuid}.tmp"
        now = time.time()

        tmp_path.write_bytes(pdf_bytes)
        tmp_path.replace(target_path)

        record = FileRecord(
            file_id=file_id,
            path=target_path,
            page_count=page_count,
            pages=pages,
            size_bytes=len(pdf_bytes),
            is_scanned_hint=is_scanned_hint,
            created_at=now,
            last_accessed=now,
            forms_count=forms_count,
            is_encrypted=is_encrypted,
            parent_id=parent_id,
            op=op,
            converted_from=converted_from,
            owner_session_id=owner_session_id,
            stripped_active_content=stripped_active_content or {},
        )
        with self._lock:
            self._records[file_id] = record
        return record

    def get_record(self, file_id: str, *, session_id: str | None = None) -> FileRecord:
        """Retrieve metadata for an active, unexpired file ID while enforcing session ownership."""
        normalized_id = validate_uuid(file_id)
        with self._lock:
            record = self._records.get(normalized_id)
            if record is None:
                raise FileNotFoundInStoreError("Session expired or file not found, please upload again.")
            if session_id is not None and record.owner_session_id != session_id:
                raise AccessDeniedError("Access denied: file belongs to another session.")
            now = time.time()
            if now - record.last_accessed > self.ttl_seconds:
                self._delete_unlocked(normalized_id)
                raise FileNotFoundInStoreError("File has expired.")
            if not record.path.exists():
                self._records.pop(normalized_id, None)
                raise FileNotFoundInStoreError("File is no longer available.")
            record.last_accessed = now
            return record

    def read_bytes(self, file_id: str, *, session_id: str | None = None) -> bytes:
        """Read raw PDF bytes for an active file ID owned by `session_id`."""
        record = self.get_record(file_id, session_id=session_id)
        try:
            return record.path.read_bytes()
        except FileNotFoundError as exc:
            with self._lock:
                self._records.pop(record.file_id, None)
            raise FileNotFoundInStoreError("File is no longer available.") from exc

    def delete(self, file_id: str, *, session_id: str | None = None) -> bool:
        """Delete a file ID from memory and disk."""
        normalized_id = validate_uuid(file_id)
        with self._lock:
            if session_id is not None:
                rec = self._records.get(normalized_id)
                if rec is not None and rec.owner_session_id != session_id:
                    raise AccessDeniedError("Access denied: file belongs to another session.")
            return self._delete_unlocked(normalized_id)

    def delete_session(self, session_id: str) -> int:
        """Immediately wipe all PDF versions and assets owned by `session_id` from memory & disk."""
        removed = 0
        with self._lock:
            fids = [fid for fid, r in self._records.items() if r.owner_session_id == session_id]
            for fid in fids:
                if self._delete_unlocked(fid):
                    removed += 1
            aids = [aid for aid, a in self._assets.items() if a.owner_session_id == session_id]
            for aid in aids:
                rec = self._assets.pop(aid, None)
                if rec and rec.path.exists():
                    try:
                        rec.path.unlink()
                        removed += 1
                    except OSError:
                        pass
            iids = [iid for iid, img in self._images.items() if img.owner_session_id == session_id]
            for iid in iids:
                if self._delete_image_unlocked(iid):
                    removed += 1
        return removed

    def _delete_image_unlocked(self, image_id: str) -> bool:
        record = self._images.pop(image_id, None)
        removed = record is not None
        if record and record.path.exists():
            try:
                record.path.unlink()
                removed = True
            except OSError:
                pass
        return removed

    def _delete_unlocked(self, file_id: str) -> bool:
        record = self._records.pop(file_id, None)
        removed = record is not None
        disk_uuid = file_id.split(".", 1)[0]
        target = record.path if record else (self.base_dir / f"{disk_uuid}.pdf")
        try:
            if target.exists():
                target.unlink()
                removed = True
        except OSError:
            pass
        return removed

    def cleanup_expired(self, now: float | None = None) -> int:
        """Remove all expired records and stale orphaned files from temp dir."""
        current = time.time() if now is None else now
        removed_count = 0
        with self._lock:
            expired_ids = [
                fid
                for fid, rec in self._records.items()
                if current - rec.last_accessed > self.ttl_seconds
            ]
            for fid in expired_ids:
                if self._delete_unlocked(fid):
                    removed_count += 1

            expired_assets = [
                aid
                for aid, rec in self._assets.items()
                if current - rec.last_accessed > self.ttl_seconds
            ]
            for aid in expired_assets:
                rec = self._assets.pop(aid, None)
                if rec and rec.path.exists():
                    try:
                        rec.path.unlink()
                        removed_count += 1
                    except OSError:
                        pass

            expired_images = [
                iid
                for iid, rec in self._images.items()
                if not rec.no_expire and (current - rec.last_accessed > self.ttl_seconds)
            ]
            for iid in expired_images:
                if self._delete_image_unlocked(iid):
                    removed_count += 1

            # Also clean any orphaned files left in base_dir past TTL
            known_paths = (
                {rec.path for rec in self._records.values()}
                | {rec.path for rec in self._assets.values()}
                | {rec.path for rec in self._images.values()}
            )
            if self.base_dir.exists():
                for entry in self.base_dir.iterdir():
                    if entry in known_paths:
                        continue
                    try:
                        age = current - entry.stat().st_mtime
                        if age > self.ttl_seconds and entry.is_file():
                            entry.unlink()
                            removed_count += 1
                    except OSError:
                        pass
        return removed_count

    def save_asset(
        self,
        data: bytes,
        ext: str,
        original_name: str | None = None,
        owner_session_id: str = "default",
    ) -> AssetRecord:
        """Persist a validated auxiliary asset under a UUID filename with unguessable token."""
        disk_uuid = str(uuid.uuid4())
        asset_id = f"{disk_uuid}.{secrets.token_urlsafe(16)}"
        safe_ext = "".join(ch for ch in ext.lower() if ch.isalnum()) or "bin"
        target_path = self.base_dir / f"{disk_uuid}.{safe_ext}"
        tmp_path = self.base_dir / f".{disk_uuid}.tmp"
        now = time.time()

        tmp_path.write_bytes(data)
        tmp_path.replace(target_path)

        raw_basename = Path((original_name or "").replace("\\", "/")).name
        cleaned_name = "".join(
            ch for ch in raw_basename if ch.isalnum() or ch in ("-", "_", ".", " ")
        ).strip(". ")
        safe_name = cleaned_name[:120] or f"attachment.{safe_ext}"
        record = AssetRecord(
            asset_id=asset_id,
            path=target_path,
            ext=safe_ext,
            size_bytes=len(data),
            created_at=now,
            last_accessed=now,
            original_name=safe_name,
            owner_session_id=owner_session_id,
        )
        with self._lock:
            self._assets[asset_id] = record
        return record

    def get_asset_record(self, asset_id: str, *, session_id: str | None = None) -> AssetRecord:
        """Retrieve metadata for an active, unexpired asset ID while enforcing session ownership."""
        normalized_id = validate_uuid(asset_id)
        with self._lock:
            rec = self._assets.get(normalized_id)
            if rec is None:
                raise FileNotFoundInStoreError("Asset not found or expired.")
            if session_id is not None and rec.owner_session_id != session_id:
                raise AccessDeniedError("Access denied: asset belongs to another session.")
            now = time.time()
            if now - rec.last_accessed > self.ttl_seconds:
                self._assets.pop(normalized_id, None)
                try:
                    if rec.path.exists():
                        rec.path.unlink()
                except OSError:
                    pass
                raise FileNotFoundInStoreError("Asset has expired.")
            rec.last_accessed = now
            return rec

    def read_asset(self, asset_id: str, *, session_id: str | None = None) -> bytes:
        """Read raw bytes for an active, unexpired asset ID."""
        rec = self.get_asset_record(asset_id, session_id=session_id)
        try:
            return rec.path.read_bytes()
        except FileNotFoundError as exc:
            raise FileNotFoundInStoreError("Asset is no longer available.") from exc

    def save_image(
        self,
        image_bytes: bytes,
        *,
        ext: str,
        mime_type: str,
        width: int,
        height: int,
        mode: str = "RGB",
        has_alpha: bool = False,
        parent_id: str | None = None,
        op: str | None = None,
        owner_session_id: str = "default",
        no_expire: bool = False,
        extra: dict[str, Any] | None = None,
    ) -> ImageRecord:
        """Persist validated image bytes under a UUID filename with unguessable token ID."""
        disk_uuid = str(uuid.uuid4())
        image_id = f"{disk_uuid}.{secrets.token_urlsafe(16)}"
        safe_ext = "".join(ch for ch in ext.lower() if ch.isalnum()) or "png"
        target_path = self.base_dir / f"{disk_uuid}.img.{safe_ext}"
        tmp_path = self.base_dir / f".{disk_uuid}.img.tmp"
        now = time.time()

        tmp_path.write_bytes(image_bytes)
        tmp_path.replace(target_path)

        record = ImageRecord(
            image_id=image_id,
            path=target_path,
            ext=safe_ext,
            mime_type=mime_type,
            width=width,
            height=height,
            size_bytes=len(image_bytes),
            mode=mode,
            has_alpha=has_alpha,
            created_at=now,
            last_accessed=now,
            parent_id=parent_id,
            op=op,
            owner_session_id=owner_session_id,
            no_expire=no_expire,
            extra=dict(extra) if extra else {},
        )
        with self._lock:
            self._images[image_id] = record
        return record

    def delete_image(self, image_id: str, *, session_id: str | None = None) -> bool:
        """Delete an image version from memory and disk while enforcing session ownership."""
        normalized_id = validate_uuid(image_id)
        with self._lock:
            rec = self._images.get(normalized_id)
            if rec is None:
                return False
            if session_id is not None and rec.owner_session_id != session_id:
                raise AccessDeniedError("Access denied: image belongs to another session.")
            return self._delete_image_unlocked(normalized_id)

    def get_image_record(self, image_id: str, *, session_id: str | None = None) -> ImageRecord:
        """Retrieve metadata for an active, unexpired image ID while enforcing session ownership."""
        normalized_id = validate_uuid(image_id)
        with self._lock:
            record = self._images.get(normalized_id)
            if record is None:
                raise FileNotFoundInStoreError("Session expired or image not found, please upload again.")
            if session_id is not None and record.owner_session_id != session_id:
                raise AccessDeniedError("Access denied: image belongs to another session.")
            now = time.time()
            if not record.no_expire and (now - record.last_accessed > self.ttl_seconds):
                self._delete_image_unlocked(normalized_id)
                raise FileNotFoundInStoreError("Image has expired.")
            if not record.path.exists():
                self._images.pop(normalized_id, None)
                raise FileNotFoundInStoreError("Image is no longer available.")
            record.last_accessed = now
            return record

    def read_image_bytes(self, image_id: str, *, session_id: str | None = None) -> bytes:
        """Read raw image bytes for an active image ID owned by `session_id`."""
        record = self.get_image_record(image_id, session_id=session_id)
        try:
            return record.path.read_bytes()
        except FileNotFoundError as exc:
            with self._lock:
                self._images.pop(record.image_id, None)
            raise FileNotFoundInStoreError("Image is no longer available.") from exc

    def clear_all(self) -> None:
        """Remove all tracked and untracked files in base_dir."""
        with self._lock:
            for fid in list(self._records.keys()):
                self._delete_unlocked(fid)
            for aid in list(self._assets.keys()):
                rec = self._assets.pop(aid, None)
                if rec and rec.path.exists():
                    try:
                        rec.path.unlink()
                    except OSError:
                        pass
            for iid in list(self._images.keys()):
                self._delete_image_unlocked(iid)
            if self.base_dir.exists():
                for entry in self.base_dir.iterdir():
                    try:
                        if entry.is_file():
                            entry.unlink()
                    except OSError:
                        pass
