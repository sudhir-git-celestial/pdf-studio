"""Session signing, CSRF verification, signed download URLs, quotas, concurrency caps, and Turnstile."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import threading
import time
import uuid
from collections import defaultdict
from datetime import datetime, timezone

import httpx


class SecurityError(Exception):
    """Base security enforcement exception mapped to clean JSON error responses."""

    def __init__(self, message: str, code: str = "FORBIDDEN", status_code: int = 403) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code


class AccessDeniedError(SecurityError):
    """Raised when a session attempts to access another session's file/asset/job or fails CSRF/signature."""

    def __init__(self, message: str = "Access denied.", code: str = "FORBIDDEN") -> None:
        super().__init__(message, code=code, status_code=403)


class QuotaExceededError(SecurityError):
    """Raised when per-session daily AI quota or concurrent job limit is reached."""

    def __init__(self, message: str, code: str = "QUOTA_EXCEEDED", status_code: int = 429) -> None:
        super().__init__(message, code=code, status_code=status_code)


def new_session_id() -> str:
    """Create a cryptographically random anonymous session identifier."""
    return str(uuid.uuid4())


def generate_csrf_token() -> str:
    """Create a high-entropy CSRF token for double-submit cookie verification."""
    return secrets.token_urlsafe(24)


def _hmac_hex(secret: str, payload: str) -> str:
    return hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()


def sign_session_cookie(session_id: str, secret: str) -> str:
    """Return `session_id.signature` signed with HMAC-SHA256."""
    sig = _hmac_hex(secret, f"sess:{session_id}")
    return f"{session_id}.{sig}"


def verify_session_cookie(raw_cookie: str | None, secret: str) -> str | None:
    """Verify signed session cookie and return session_id if authentic."""
    if not raw_cookie or "." not in raw_cookie:
        return None
    parts = raw_cookie.split(".", 1)
    if len(parts) != 2:
        return None
    sid, sig = parts
    try:
        sid_norm = str(uuid.UUID(sid))
    except (ValueError, TypeError):
        return None
    expected = _hmac_hex(secret, f"sess:{sid_norm}")
    if not hmac.compare_digest(sig, expected):
        return None
    return sid_norm


def sign_download_params(file_id: str, expires_at: int, secret: str) -> str:
    """Compute short-lived HMAC-SHA256 signature for `GET /download/{file_id}`."""
    return _hmac_hex(secret, f"dl:{file_id}:{expires_at}")


def verify_download_params(
    file_id: str,
    exp_raw: str | None,
    sig_raw: str | None,
    secret: str,
    *,
    now: float | None = None,
) -> None:
    """Validate expiration and HMAC signature on signed download URLs."""
    if not exp_raw or not sig_raw:
        raise AccessDeniedError("Missing download signature.", code="INVALID_SIGNATURE")
    try:
        exp = int(exp_raw)
    except ValueError as exc:
        raise AccessDeniedError("Invalid download expiration timestamp.", code="INVALID_SIGNATURE") from exc

    expected = sign_download_params(file_id, exp, secret)
    if not hmac.compare_digest(sig_raw, expected):
        raise AccessDeniedError("Invalid download signature.", code="INVALID_SIGNATURE")

    current = time.time() if now is None else now
    if current > exp:
        raise AccessDeniedError("Download link has expired.", code="DOWNLOAD_URL_EXPIRED")


class DailyQuotaTracker:
    """Thread-safe per-session UTC daily counter for AI operations."""

    def __init__(self, daily_limit: int) -> None:
        self.daily_limit = daily_limit
        self._counts: dict[tuple[str, str], int] = defaultdict(int)
        self._lock = threading.Lock()

    def check_and_increment(self, session_id: str) -> int:
        if self.daily_limit <= 0:
            return 0
        day_key = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        key = (session_id, day_key)
        with self._lock:
            current = self._counts[key]
            if current >= self.daily_limit:
                raise QuotaExceededError(
                    f"Daily AI quota reached ({self.daily_limit} requests/day per session).",
                    code="AI_DAILY_QUOTA_EXCEEDED",
                )
            self._counts[key] = current + 1
            return self._counts[key]


class ConcurrencyTracker:
    """Track per-session and global concurrent heavy jobs (OCR / Translate / rembg) with brief queue."""

    def __init__(self, max_per_session: int = 2, max_global: int = 2) -> None:
        self.max_per_session = max(1, max_per_session)
        self.max_global = max(1, max_global)
        self._by_session: dict[str, int] = defaultdict(int)
        self._total = 0
        self._lock = threading.Lock()
        self._cond = threading.Condition(self._lock)

    def acquire(self, session_id: str, wait_seconds: float = 0.75) -> None:
        deadline = time.monotonic() + max(0.0, wait_seconds)
        with self._cond:
            while True:
                if self._by_session[session_id] >= self.max_per_session:
                    raise QuotaExceededError(
                        f"Maximum {self.max_per_session} concurrent heavy jobs allowed per session. Please try again shortly.",
                        code="SESSION_CONCURRENCY_LIMIT",
                        status_code=429,
                    )
                if self._total < self.max_global:
                    self._by_session[session_id] += 1
                    self._total += 1
                    return
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise QuotaExceededError(
                        "Server is busy processing other heavy jobs. Please try again in a few seconds.",
                        code="GLOBAL_QUEUE_FULL",
                        status_code=503,
                    )
                self._cond.wait(timeout=remaining)

    def release(self, session_id: str) -> None:
        with self._cond:
            if self._by_session.get(session_id, 0) > 0:
                self._by_session[session_id] -= 1
                if self._by_session[session_id] == 0:
                    self._by_session.pop(session_id, None)
            if self._total > 0:
                self._total -= 1
            self._cond.notify_all()


def verify_turnstile_token(
    *,
    enabled: bool,
    secret_key: str | None,
    token: str | None,
    client_ip: str,
) -> None:
    """Optionally verify Cloudflare Turnstile challenge response when enabled via env."""
    if not enabled:
        return
    if not secret_key:
        raise AccessDeniedError("Turnstile verification is misconfigured.", code="CAPTCHA_FAILED")
    if not token or not token.strip():
        raise AccessDeniedError("Verification challenge token is required.", code="CAPTCHA_REQUIRED")
    try:
        res = httpx.post(
            "https://challenges.cloudflare.com/turnstile/v0/siteverify",
            data={
                "secret": secret_key,
                "response": token.strip(),
                "remoteip": client_ip,
            },
            timeout=5.0,
        )
        body = res.json()
        if not body.get("success"):
            raise AccessDeniedError("Verification challenge failed.", code="CAPTCHA_FAILED")
    except AccessDeniedError:
        raise
    except Exception as exc:
        raise AccessDeniedError("Could not verify Turnstile token.", code="CAPTCHA_FAILED") from exc
