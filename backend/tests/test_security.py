"""Comprehensive Phase 7 security test suite covering upload hardening, IDOR, CSRF, headers, CORS, signed URLs, quotas, and log hygiene."""

from __future__ import annotations

import logging
import time
from pathlib import Path

import pymupdf as fitz
from fastapi.testclient import TestClient

from config import Settings, _parse_origins
from main import create_app
from services.ai import FakeProvider
from services.pdf_ops import (
    MAX_PAGE_DIMENSION_PT,
    MAX_UPLOAD_PAGES,
    PdfOperationError,
    add_embedded_file,
    export_pages_as_images,
)
from tests.helpers import CsrfTestClient

FIXTURES_DIR = Path(__file__).resolve().parents[2] / "e2e" / "fixtures"


def _make_pdf_with_javascript() -> bytes:
    """Create a real PDF containing a document-level /OpenAction JavaScript payload."""
    with fitz.open() as doc:
        p = doc.new_page()
        p.insert_text((72, 100), "Safe visible body text.", fontsize=14, fontname="helv")
        js_xref = doc.get_new_xref()
        doc.update_object(js_xref, "<< /S /JavaScript /JS (app.alert('XSS')) >>")
        doc.xref_set_key(doc.pdf_catalog(), "OpenAction", f"{js_xref} 0 R")
        return doc.tobytes()


def test_upload_hardening_fake_corrupt_pages_dimensions_and_javascript(tmp_path: Path) -> None:
    app = create_app(Settings(temp_dir=tmp_path, rate_limit_requests=500, session_rate_limit_requests=500))
    with CsrfTestClient(app) as client:
        # 1. Path traversal filename stored safely as UUID only (no traversal on disk)
        small_bytes = (FIXTURES_DIR / "small.pdf").read_bytes()
        r_trav = client.post(
            "/api/upload",
            files={"file": ("../../etc/passwd.pdf", small_bytes, "application/pdf")},
        )
        assert r_trav.status_code == 200
        fid = r_trav.json()["file_id"]
        assert "." in fid and "/" not in fid and "\\" not in fid
        # Disk files live strictly inside tmp_path with UUID names
        disk_files = list(tmp_path.iterdir())
        assert len(disk_files) >= 1 and all(p.parent == tmp_path.resolve() for p in disk_files)

        # 2. Fake PDF (.txt renamed to .pdf) rejected
        fake_bytes = (FIXTURES_DIR / "fake.pdf").read_bytes()
        r_fake = client.post("/api/upload", files={"file": ("fake.pdf", fake_bytes, "application/pdf")})
        assert r_fake.status_code == 400 and r_fake.json()["error"]["code"] == "INVALID_MAGIC_BYTES"

        # 3. Corrupt PDF (%PDF- header with invalid garbage body) rejected
        r_corrupt = client.post(
            "/api/upload",
            files={"file": ("corrupt.pdf", b"%PDF-1.7\n%%CORRUPT_GARBAGE_BYTES", "application/pdf")},
        )
        assert r_corrupt.status_code == 400 and r_corrupt.json()["error"]["code"] == "CORRUPT_PDF"

        # 4. 301+ page PDF rejected
        with fitz.open() as big_doc:
            for _ in range(MAX_UPLOAD_PAGES + 1):
                big_doc.new_page(width=200, height=200)
            many_bytes = big_doc.tobytes(deflate=True)
        r_pages = client.post("/api/upload", files={"file": ("many.pdf", many_bytes, "application/pdf")})
        assert r_pages.status_code == 400 and r_pages.json()["error"]["code"] == "TOO_MANY_PAGES"

        # 5. Huge page dimension (> 14,400 pt) rejected
        with fitz.open() as huge_doc:
            huge_doc.new_page(width=MAX_PAGE_DIMENSION_PT + 500, height=MAX_PAGE_DIMENSION_PT + 500)
            huge_bytes = huge_doc.tobytes()
        r_huge = client.post("/api/upload", files={"file": ("huge.pdf", huge_bytes, "application/pdf")})
        assert r_huge.status_code == 400 and r_huge.json()["error"]["code"] == "PAGE_TOO_LARGE"

        # 6. PDF with /JavaScript & /OpenAction is stripped cleanly on upload while keeping body intact
        js_pdf = _make_pdf_with_javascript()
        r_js = client.post("/api/upload", files={"file": ("js.pdf", js_pdf, "application/pdf")})
        assert r_js.status_code == 200
        cleaned_bytes = client.get(f"/api/download/{r_js.json()['file_id']}").content
        with fitz.open(stream=cleaned_bytes, filetype="pdf") as cleaned_doc:
            assert "Safe visible body text." in cleaned_doc[0].get_text("text")
            cat_oa = cleaned_doc.xref_get_key(cleaned_doc.pdf_catalog(), "OpenAction")
            assert not cat_oa or cat_oa[0] == "null"
            for xref in range(1, cleaned_doc.xref_length()):
                if not cleaned_doc.xref_is_stream(xref):
                    assert "/JavaScript" not in cleaned_doc.xref_object(xref, compressed=False)

    # 7. Render decompression-bomb DPI * dimension pixel cap triggers safely
    with fitz.open() as wide_doc:
        wide_doc.new_page(width=2000, height=2000)
        wide_bytes = wide_doc.tobytes()
    try:
        export_pages_as_images(wide_bytes, fmt="png", dpi=400)
        raise AssertionError("Expected RENDER_BOMB_BLOCKED")
    except PdfOperationError as exc:
        assert exc.code == "RENDER_BOMB_BLOCKED"

    # 8. Embedded attachment path traversal name sanitized to plain basename
    with_att = add_embedded_file(small_bytes, "../../../evil/secret.txt", b"hello")
    with fitz.open(stream=with_att, filetype="pdf") as att_doc:
        assert att_doc.embfile_names() == ["secret.txt"]


def test_idor_session_isolation_csrf_and_delete_now(tmp_path: Path) -> None:
    app = create_app(
        Settings(
            temp_dir=tmp_path,
            session_secret="test-secret-key",
            rate_limit_requests=500,
            session_rate_limit_requests=500,
        ),
        ai_provider=FakeProvider(),
    )
    small_bytes = (FIXTURES_DIR / "small.pdf").read_bytes()

    # Session A uploads and edits a file
    with CsrfTestClient(app) as client_a:
        res_a = client_a.post("/api/upload", files={"file": ("small.pdf", small_bytes, "application/pdf")})
        assert res_a.status_code == 200
        fid_a = res_a.json()["file_id"]
        assert "pdf_studio_session" in client_a.cookies
        assert "pdf_studio_csrf" in client_a.cookies

        # Edit produces v2 owned by Session A
        v2_a = client_a.post("/api/edit/rotate", json={"file_id": fid_a, "pages": [1], "angle": 90})
        assert v2_a.status_code == 200
        fid_a2 = v2_a.json()["file_id"]

        # Raw cookie-bearing POST WITHOUT X-CSRF-Token is blocked with 403 CSRF_ERROR
        raw_client = TestClient(app, cookies=dict(client_a.cookies))
        csrf_fail = raw_client.post("/api/edit/rotate", json={"file_id": fid_a, "pages": [1], "angle": 90})
        assert csrf_fail.status_code == 403 and csrf_fail.json()["error"]["code"] == "CSRF_ERROR"

        # Session B (different anonymous session) CANNOT access Session A's file ID (403 IDOR)
        with CsrfTestClient(app) as client_b:
            client_b.get("/api/session")
            b_dl = client_b.get(f"/api/download/{fid_a}")
            assert b_dl.status_code == 403

            b_edit = client_b.post("/api/edit/rotate", json={"file_id": fid_a, "pages": [1], "angle": 90})
            assert b_edit.status_code == 403

            b_meta = client_b.get(f"/api/files/{fid_a}/metadata")
            assert b_meta.status_code == 403

            b_chat = client_b.post("/api/ai/chat", json={"file_id": fid_a, "message": "Summarize"})
            assert b_chat.status_code == 403

            # Bare UUID guess without secret token fails cleanly (404 / 403)
            bare_uuid = fid_a.split(".", 1)[0]
            b_guess = client_b.get(f"/api/download/{bare_uuid}")
            assert b_guess.status_code in (400, 403, 404)

        # Session A clicks "Delete my file now" -> wipes all versions from disk immediately!
        assert len(list(tmp_path.glob("*.pdf"))) == 2
        del_res = client_a.post("/api/files/delete_all")
        assert del_res.status_code == 200 and del_res.json()["deleted_count"] == 2
        assert list(tmp_path.glob("*.pdf")) == []
        assert client_a.get(f"/api/download/{fid_a}").status_code == 404
        assert client_a.get(f"/api/download/{fid_a2}").status_code == 404


def test_signed_download_urls_security_headers_cors_rate_limits_and_quotas(tmp_path: Path) -> None:
    app = create_app(
        Settings(
            temp_dir=tmp_path,
            session_secret="signing-secret",
            download_url_ttl_seconds=60,
            cors_origins=["https://pdf-studio.vercel.app"],
            rate_limit_requests=8,
            session_rate_limit_requests=8,
            ai_daily_quota=2,
            ai_rate_limit_requests=50,
        ),
        ai_provider=FakeProvider(),
    )
    assert _parse_origins("*,https://example.com") == ["https://example.com"]

    with CsrfTestClient(app) as client:
        small_bytes = (FIXTURES_DIR / "small.pdf").read_bytes()

        # 1. Security headers + CORS unknown origin blocked
        h_res = client.get(
            "/api/health",
            headers={
                "Origin": "https://evil.example.com",
                "X-Forwarded-Proto": "https",
            },
        )
        assert h_res.status_code == 200
        assert h_res.headers.get("access-control-allow-origin") is None
        assert h_res.headers.get("x-content-type-options") == "nosniff"
        assert h_res.headers.get("x-frame-options") == "DENY"
        assert h_res.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
        assert "frame-ancestors 'none'" in h_res.headers.get("content-security-policy", "")
        assert "max-age=31536000" in h_res.headers.get("strict-transport-security", "")

        # Allowed origin succeeds
        ok_cors = client.get("/api/health", headers={"Origin": "https://pdf-studio.vercel.app"})
        assert ok_cors.headers.get("access-control-allow-origin") == "https://pdf-studio.vercel.app"

        # 2. Signed download URL works within TTL and rejects expired/tampered links
        up = client.post("/api/upload", files={"file": ("small.pdf", small_bytes, "application/pdf")})
        fid = up.json()["file_id"]
        dl_url_res = client.get(f"/api/files/{fid}/download_url")
        assert dl_url_res.status_code == 200
        signed_url = dl_url_res.json()["url"]
        assert client.get(signed_url).status_code == 200

        # Tampered signature fails 403
        tampered = signed_url[:-4] + "0000"
        assert client.get(tampered).status_code == 403

        # Expired URL fails 403 DOWNLOAD_URL_EXPIRED
        from services.security import sign_download_params

        past_exp = int(time.time()) - 10
        past_sig = sign_download_params(fid, past_exp, "signing-secret")
        exp_res = client.get(f"/api/download/{fid}?exp={past_exp}&sig={past_sig}")
        assert exp_res.status_code == 403 and exp_res.json()["error"]["code"] == "DOWNLOAD_URL_EXPIRED"

        # 3. Per-session daily AI quota triggers cleanly after 2 AI requests
        assert client.post("/api/ai/translate/preview", json={"file_id": fid, "target_language": "hi"}).status_code == 200
        assert client.post("/api/ai/chat", json={"file_id": fid, "message": "Summarize"}).status_code == 200
        quota_hit = client.post("/api/ai/chat", json={"file_id": fid, "message": "Again"})
        assert quota_hit.status_code == 429 and quota_hit.json()["error"]["code"] == "AI_DAILY_QUOTA_EXCEEDED"

        # 4. Rapid calls trigger global/session 429 rate limit
        statuses = [client.get(f"/api/files/{fid}/metadata").status_code for _ in range(12)]
        assert 429 in statuses


def test_logs_contain_no_pdf_text_prompts_passwords_or_secrets(tmp_path: Path, caplog) -> None:
    secret_sentinel_key = "AIza-TOPSECRET-GEMINI-KEY-777"
    pdf_sentinel_text = "CONFIDENTIAL_SALARY_998877_UNIQUE"
    password_sentinel = "UltraSecretPDFPass!99"
    prompt_sentinel = "USER_PRIVATE_CHAT_QUESTION_XYZ"

    with fitz.open() as doc:
        p = doc.new_page()
        p.insert_text((72, 100), pdf_sentinel_text, fontsize=12)
        secret_pdf = doc.tobytes()

    app = create_app(
        Settings(
            temp_dir=tmp_path,
            gemini_api_key=secret_sentinel_key,
            ai_provider="fake",
            rate_limit_requests=500,
            session_rate_limit_requests=500,
            ai_rate_limit_requests=500,
        ),
        ai_provider=FakeProvider(),
    )
    with caplog.at_level(logging.DEBUG):
        with CsrfTestClient(app) as client:
            fid = client.post("/api/upload", files={"file": ("sec.pdf", secret_pdf, "application/pdf")}).json()["file_id"]
            enc = client.post(
                "/api/edit/encrypt",
                json={"file_id": fid, "user_pw": password_sentinel, "owner_pw": password_sentinel},
            ).json()
            client.post("/api/edit/decrypt", json={"file_id": enc["file_id"], "password": password_sentinel})
            client.post("/api/ai/translate/preview", json={"file_id": fid, "target_language": "hi"})
            client.post("/api/ai/chat", json={"file_id": fid, "message": prompt_sentinel})
            client.get("/api/ai/status")

    combined_logs = caplog.text
    assert pdf_sentinel_text not in combined_logs
    assert password_sentinel not in combined_logs
    assert prompt_sentinel not in combined_logs
    assert secret_sentinel_key not in combined_logs
