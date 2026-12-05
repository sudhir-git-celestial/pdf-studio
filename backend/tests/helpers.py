"""Shared CSRF-aware TestClient helper for authenticated browser-session API tests."""

from __future__ import annotations

from fastapi.testclient import TestClient


class CsrfTestClient(TestClient):
    """Automatically attaches `X-CSRF-Token` from `pdf_studio_csrf` cookie like the React frontend."""

    def request(self, method: str, url: str, **kwargs):  # type: ignore[override]
        headers = dict(kwargs.pop("headers", None) or {})
        csrf = self.cookies.get("pdf_studio_csrf")
        if csrf and "x-csrf-token" not in {k.lower() for k in headers}:
            headers["X-CSRF-Token"] = csrf
        return super().request(method, url, headers=headers, **kwargs)
