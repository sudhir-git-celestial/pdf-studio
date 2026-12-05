"""Security headers, request size caps, session/CSRF enforcement, rate limiting, and JSON errors."""

from __future__ import annotations

import hmac
import threading
import time
from collections import defaultdict, deque
from typing import Callable

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from config import Settings
from services.security import (
    generate_csrf_token,
    new_session_id,
    sign_session_cookie,
    verify_session_cookie,
)

SESSION_COOKIE_NAME = "pdf_studio_session"
CSRF_COOKIE_NAME = "pdf_studio_csrf"

CSP_POLICY = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: blob:; "
    "font-src 'self' data:; "
    "connect-src 'self'; "
    "worker-src 'self' blob:; "
    "frame-ancestors 'none'; "
    "object-src 'none'; "
    "base-uri 'self'"
)


def error_response(
    status_code: int,
    code: str,
    message: str,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    """Build a consistent JSON error payload (never exposes stack traces or file contents)."""
    return JSONResponse(
        status_code=status_code,
        content={"error": {"code": code, "message": message}},
        headers=headers,
    )


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client:
        return request.client.host
    return "unknown"


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Attach hardened security response headers on every HTTP response."""

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        response = await call_next(request)
        response.headers.setdefault("Content-Security-Policy", CSP_POLICY)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault(
            "Permissions-Policy",
            "camera=(), microphone=(), geolocation=()",
        )
        proto = request.headers.get("x-forwarded-proto", request.url.scheme)
        if proto == "https":
            response.headers.setdefault(
                "Strict-Transport-Security",
                "max-age=31536000; includeSubDomains",
            )
        return response


class RequestSizeLimitMiddleware(BaseHTTPMiddleware):
    """Reject oversized requests before FastAPI parses multipart/JSON payloads."""

    def __init__(
        self,
        app,
        max_request_bytes: int,
        image_tools_max_request_bytes: int | None = None,
    ) -> None:
        super().__init__(app)
        self.max_request_bytes = max_request_bytes
        self.image_tools_max_request_bytes = image_tools_max_request_bytes or max_request_bytes

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        raw_len = request.headers.get("content-length")
        if raw_len:
            try:
                cap = (
                    self.image_tools_max_request_bytes
                    if request.url.path.startswith(("/api/image-tools", "/api/photo-studio"))
                    else self.max_request_bytes
                )
                if int(raw_len) > cap:
                    return error_response(
                        status_code=413,
                        code="FILE_TOO_LARGE",
                        message="Request payload exceeds server size limit.",
                    )
            except ValueError:
                return error_response(
                    status_code=400,
                    code="INVALID_REQUEST",
                    message="Malformed Content-Length header.",
                )
        return await call_next(request)


class SessionAndCsrfMiddleware(BaseHTTPMiddleware):
    """Issue signed HttpOnly anonymous session cookies and validate double-submit CSRF tokens."""

    def __init__(self, app, settings: Settings) -> None:
        super().__init__(app)
        self.settings = settings

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        if request.method == "OPTIONS":
            return await call_next(request)

        raw_sess = request.cookies.get(SESSION_COOKIE_NAME)
        verified_sid = verify_session_cookie(raw_sess, self.settings.session_secret)
        has_cookie_session = verified_sid is not None
        csrf_cookie = request.cookies.get(CSRF_COOKIE_NAME)

        # Enforce CSRF on state-changing requests whenever client already carries a session cookie
        if request.method in ("POST", "PUT", "PATCH", "DELETE") and has_cookie_session:
            header_token = request.headers.get("x-csrf-token")
            if (
                not csrf_cookie
                or not header_token
                or not hmac.compare_digest(header_token, csrf_cookie)
            ):
                return error_response(
                    status_code=403,
                    code="CSRF_ERROR",
                    message="Missing or invalid CSRF token.",
                )

        # Mint fresh anonymous session ID when no valid cookie was supplied (unless invalid forged cookie on sensitive mutation)
        if not verified_sid and raw_sess and request.method in ("POST", "PUT", "PATCH", "DELETE"):
            # Client sent tampered session cookie on state-changing call
            return error_response(
                status_code=403,
                code="INVALID_SESSION",
                message="Invalid session cookie.",
            )

        sid = verified_sid or new_session_id()
        csrf_val = csrf_cookie or generate_csrf_token()
        request.state.session_id = sid
        request.state.csrf_token = csrf_val

        response = await call_next(request)

        proto = request.headers.get("x-forwarded-proto", request.url.scheme)
        use_secure = self.settings.cookie_secure or proto == "https"

        if not has_cookie_session or not csrf_cookie:
            response.set_cookie(
                key=SESSION_COOKIE_NAME,
                value=sign_session_cookie(sid, self.settings.session_secret),
                httponly=True,
                secure=use_secure,
                samesite="lax",
                path="/",
                max_age=self.settings.file_ttl_seconds * 4,
            )
            response.set_cookie(
                key=CSRF_COOKIE_NAME,
                value=csrf_val,
                httponly=False,
                secure=use_secure,
                samesite="lax",
                path="/",
                max_age=self.settings.file_ttl_seconds * 4,
            )
        response.headers.setdefault("X-CSRF-Token", csrf_val)
        return response


class RateLimiter:
    """In-memory sliding-window rate limiter keyed by IP or session."""

    def __init__(self, max_requests: int, window_seconds: int) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def is_allowed(self, key: str, now: float | None = None) -> tuple[bool, int]:
        """Return (allowed, retry_after_seconds)."""
        if self.max_requests <= 0:
            return True, 0
        current = time.monotonic() if now is None else now
        cutoff = current - self.window_seconds
        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_requests:
                retry_after = max(1, int(self.window_seconds - (current - bucket[0])) + 1)
                return False, retry_after
            bucket.append(current)
            return True, 0

    def reset(self) -> None:
        """Clear all tracked rate-limit buckets."""
        with self._lock:
            self._hits.clear()


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Apply per-IP and per-session rate limiting globally, plus stricter AI & OCR quotas."""

    def __init__(
        self,
        app,
        limiter: RateLimiter,
        ai_limiter: RateLimiter | None = None,
        session_limiter: RateLimiter | None = None,
        ocr_limiter: RateLimiter | None = None,
    ) -> None:
        super().__init__(app)
        self.limiter = limiter
        self.ai_limiter = ai_limiter
        self.session_limiter = session_limiter
        self.ocr_limiter = ocr_limiter

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        path = request.url.path
        if (
            request.method == "OPTIONS"
            or not path.startswith("/api")
            or path in ("/api/health", "/api/session")
        ):
            return await call_next(request)

        client_ip = get_client_ip(request)
        session_id = getattr(request.state, "session_id", None) or "anon"

        allowed, retry_after = self.limiter.is_allowed(f"ip:{client_ip}")
        if not allowed:
            return error_response(
                status_code=429,
                code="RATE_LIMITED",
                message="Too many requests. Please wait before trying again.",
                headers={"Retry-After": str(retry_after)},
            )

        if self.session_limiter is not None:
            s_ok, s_retry = self.session_limiter.is_allowed(f"sess:{session_id}")
            if not s_ok:
                return error_response(
                    status_code=429,
                    code="RATE_LIMITED",
                    message="Session rate limit reached. Please slow down.",
                    headers={"Retry-After": str(s_retry)},
                )

        if (
            self.ocr_limiter is not None
            and request.method == "POST"
            and (
                path == "/api/ocr/start"
                or (path.startswith("/api/image/") and path.endswith("/ocr"))
            )
        ):
            ocr_ok, ocr_retry = self.ocr_limiter.is_allowed(f"ocr:{client_ip}:{session_id}")
            if not ocr_ok:
                return error_response(
                    status_code=429,
                    code="OCR_RATE_LIMITED",
                    message="Too many OCR requests. Please wait before retrying.",
                    headers={"Retry-After": str(ocr_retry)},
                )

        if (
            self.ai_limiter is not None
            and request.method == "POST"
            and (
                (path.startswith("/api/ai/translate/") and not path.endswith("/cancel"))
                or path == "/api/ai/chat"
                or (
                    path.startswith("/api/image/")
                    and ("/translate/preview" in path or "/translate/apply" in path)
                )
            )
        ):
            ai_ok, ai_retry = self.ai_limiter.is_allowed(f"ai:{client_ip}:{session_id}")
            if not ai_ok:
                return error_response(
                    status_code=429,
                    code="AI_RATE_LIMITED",
                    message="Too many AI requests. Please wait before retrying.",
                    headers={"Retry-After": str(ai_retry)},
                )
        return await call_next(request)
