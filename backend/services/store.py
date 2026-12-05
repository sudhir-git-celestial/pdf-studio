"""UUID-keyed temporary file and version store with automatic TTL expiration."""

from __future__ import annotations

import os
import threading
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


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


def validate_uuid(file_id: str) -> str:
    """Validate and normalize a UUID string to prevent path traversal."""
    try:
        parsed = uuid.UUID(file_id)
    except (ValueError, AttributeError, TypeError) as exc:
        raise InvalidFileIdError("Invalid file identifier.") from exc
    return str(parsed)


class TempFileStore:
    """Thread-safe temporary PDF store with UUID filenames and TTL cleanup."""

    def __init__(self, base_dir: Path, ttl_seconds: int = 1800) -> None:
        self.base_dir = Path(base_dir).resolve()
        self.ttl_seconds = ttl_seconds
        self._records: dict[str, FileRecord] = {}
        self._assets: dict[str, AssetRecord] = {}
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
    ) -> FileRecord:
        """Persist validated PDF bytes under a new UUID filename."""
        file_id = str(uuid.uuid4())
        target_path = self.base_dir / f"{file_id}.pdf"
        tmp_path = self.base_dir / f".{file_id}.tmp"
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
        )
        with self._lock:
            self._records[file_id] = record
        return record

    def get_record(self, file_id: str) -> FileRecord:
        """Retrieve metadata for an active, unexpired file UUID."""
        normalized_id = validate_uuid(file_id)
        with self._lock:
            record = self._records.get(normalized_id)
            if record is None:
                raise FileNotFoundInStoreError("File not found or expired.")
            now = time.time()
            if now - record.last_accessed > self.ttl_seconds:
                self._delete_unlocked(normalized_id)
                raise FileNotFoundInStoreError("File has expired.")
            if not record.path.exists():
                self._records.pop(normalized_id, None)
                raise FileNotFoundInStoreError("File is no longer available.")
            record.last_accessed = now
            return record

    def read_bytes(self, file_id: str) -> bytes:
        """Read raw PDF bytes for an active file UUID."""
        record = self.get_record(file_id)
        try:
            return record.path.read_bytes()
        except FileNotFoundError as exc:
            with self._lock:
                self._records.pop(record.file_id, None)
            raise FileNotFoundInStoreError("File is no longer available.") from exc

    def delete(self, file_id: str) -> bool:
        """Delete a file UUID from memory and disk."""
        normalized_id = validate_uuid(file_id)
        with self._lock:
            return self._delete_unlocked(normalized_id)

    def _delete_unlocked(self, file_id: str) -> bool:
        record = self._records.pop(file_id, None)
        removed = record is not None
        target = record.path if record else (self.base_dir / f"{file_id}.pdf")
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

            # Also clean any orphaned files left in base_dir past TTL
            known_paths = {rec.path for rec in self._records.values()} | {
                rec.path for rec in self._assets.values()
            }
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
    ) -> AssetRecord:
        """Persist a validated auxiliary asset (e.g. image/attachment) under a UUID filename."""
        asset_id = str(uuid.uuid4())
        safe_ext = "".join(ch for ch in ext.lower() if ch.isalnum()) or "bin"
        target_path = self.base_dir / f"{asset_id}.{safe_ext}"
        tmp_path = self.base_dir / f".{asset_id}.tmp"
        now = time.time()

        tmp_path.write_bytes(data)
        tmp_path.replace(target_path)

        safe_name = Path(original_name or f"attachment.{safe_ext}").name or f"attachment.{safe_ext}"
        record = AssetRecord(
            asset_id=asset_id,
            path=target_path,
            ext=safe_ext,
            size_bytes=len(data),
            created_at=now,
            last_accessed=now,
            original_name=safe_name,
        )
        with self._lock:
            self._assets[asset_id] = record
        return record

    def get_asset_record(self, asset_id: str) -> AssetRecord:
        """Retrieve metadata for an active, unexpired asset UUID."""
        normalized_id = validate_uuid(asset_id)
        with self._lock:
            rec = self._assets.get(normalized_id)
            if rec is None:
                raise FileNotFoundInStoreError("Asset not found or expired.")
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

    def read_asset(self, asset_id: str) -> bytes:
        """Read raw bytes for an active, unexpired asset UUID."""
        rec = self.get_asset_record(asset_id)
        try:
            return rec.path.read_bytes()
        except FileNotFoundError as exc:
            raise FileNotFoundInStoreError("Asset is no longer available.") from exc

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
            if self.base_dir.exists():
                for entry in self.base_dir.iterdir():
                    try:
                        if entry.is_file():
                            entry.unlink()
                    except OSError:
                        pass
