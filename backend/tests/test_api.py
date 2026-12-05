"""API integration tests for upload, validation, versioning, download, cleanup, CORS, and rate limit."""

from __future__ import annotations

import time
from pathlib import Path

from fastapi.testclient import TestClient

from config import Settings
from main import create_app
from tests.helpers import CsrfTestClient

FIXTURES_DIR = Path(__file__).resolve().parents[2] / "e2e" / "fixtures"


def _make_client(tmp_path: Path, **overrides) -> TestClient:
    kwargs = {
        "temp_dir": tmp_path,
        "rate_limit_requests": 200,
        "rate_limit_window_seconds": 60,
        "file_ttl_seconds": 1800,
        "cleanup_interval_seconds": 60,
    }
    kwargs.update(overrides)
    app = create_app(Settings(**kwargs))
    return CsrfTestClient(app)


def test_health_and_cors(tmp_path: Path) -> None:
    with _make_client(tmp_path) as client:
        res = client.get("/api/health", headers={"Origin": "http://localhost:5173"})
        assert res.status_code == 200
        assert res.json() == {"status": "ok"}
        assert res.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_upload_validation_and_conversions(tmp_path: Path) -> None:
    with _make_client(tmp_path) as client:
        # Real PDF
        small_bytes = (FIXTURES_DIR / "small.pdf").read_bytes()
        up = client.post("/api/upload", files={"file": ("small.pdf", small_bytes, "application/pdf")})
        assert up.status_code == 200
        body = up.json()
        assert body["page_count"] == 3
        assert body["is_scanned_hint"] is False
        uuid_part, token_part = body["file_id"].split(".", 1)
        assert len(uuid_part) == 36 and len(token_part) >= 16

        # Fake PDF (.txt renamed to .pdf)
        fake_bytes = (FIXTURES_DIR / "fake.pdf").read_bytes()
        bad = client.post("/api/upload", files={"file": ("fake.pdf", fake_bytes, "application/pdf")})
        assert bad.status_code == 400
        assert bad.json()["error"]["code"] == "INVALID_MAGIC_BYTES"

        # Oversized PDF (>15 MB)
        large_bytes = (FIXTURES_DIR / "large.pdf").read_bytes()
        too_big = client.post("/api/upload", files={"file": ("large.pdf", large_bytes, "application/pdf")})
        assert too_big.status_code == 413
        assert too_big.json()["error"]["code"] == "FILE_TOO_LARGE"

        # PNG -> PDF conversion
        png_bytes = (FIXTURES_DIR / "sample.png").read_bytes()
        up_png = client.post("/api/upload", files={"file": ("sample.png", png_bytes, "image/png")})
        assert up_png.status_code == 200
        assert up_png.json()["converted_from"] == "png"
        assert up_png.json()["page_count"] == 1


def test_edit_versioning_and_download(tmp_path: Path) -> None:
    with _make_client(tmp_path) as client:
        small_bytes = (FIXTURES_DIR / "small.pdf").read_bytes()
        v1 = client.post("/api/upload", files={"file": ("small.pdf", small_bytes, "application/pdf")}).json()

        v2_res = client.post("/api/edit/add_blank", json={"file_id": v1["file_id"], "index": 3})
        assert v2_res.status_code == 200
        v2 = v2_res.json()
        assert v2["file_id"] != v1["file_id"]
        assert v2["parent_id"] == v1["file_id"]
        assert v2["page_count"] == 4

        # Both versions remain downloadable for undo/redo
        dl1 = client.get(f"/api/download/{v1['file_id']}")
        dl2 = client.get(f"/api/download/{v2['file_id']}")
        assert dl1.status_code == 200 and dl1.content.startswith(b"%PDF-")
        assert dl2.status_code == 200 and dl2.content.startswith(b"%PDF-")

        # Unknown op returns JSON error
        unknown = client.post("/api/edit/nonexistent", json={"file_id": v2["file_id"]})
        assert unknown.status_code == 404
        assert unknown.json()["error"]["code"] == "UNKNOWN_OPERATION"


def test_ttl_cleanup_removes_expired_files(tmp_path: Path) -> None:
    with _make_client(tmp_path, file_ttl_seconds=1) as client:
        small_bytes = (FIXTURES_DIR / "small.pdf").read_bytes()
        v1 = client.post("/api/upload", files={"file": ("small.pdf", small_bytes, "application/pdf")}).json()
        file_id = v1["file_id"]
        disk_uuid = file_id.split(".", 1)[0]
        stored_path = tmp_path / f"{disk_uuid}.pdf"
        assert stored_path.exists()

        time.sleep(1.2)
        removed = client.app.state.store.cleanup_expired()
        assert removed >= 1
        assert not stored_path.exists()

        missing = client.get(f"/api/download/{file_id}")
        assert missing.status_code == 404
        assert missing.json()["error"]["code"] == "FILE_NOT_FOUND"


def test_rate_limiting(tmp_path: Path) -> None:
    with _make_client(tmp_path, rate_limit_requests=3, rate_limit_window_seconds=60) as client:
        small_bytes = (FIXTURES_DIR / "small.pdf").read_bytes()
        for _ in range(3):
            ok = client.post("/api/upload", files={"file": ("small.pdf", small_bytes, "application/pdf")})
            assert ok.status_code == 200

        blocked = client.post("/api/upload", files={"file": ("small.pdf", small_bytes, "application/pdf")})
        assert blocked.status_code == 429
        assert blocked.json()["error"]["code"] == "RATE_LIMITED"
        assert "retry-after" in {k.lower() for k in blocked.headers.keys()}


def test_phase2_text_and_table_endpoints(tmp_path: Path) -> None:
    with _make_client(tmp_path) as client:
        small_bytes = (FIXTURES_DIR / "small.pdf").read_bytes()
        v1 = client.post("/api/upload", files={"file": ("small.pdf", small_bytes, "application/pdf")}).json()
        fid = v1["file_id"]

        # Text blocks & click-to-edit
        blocks = client.get(f"/api/files/{fid}/text_blocks?page=1").json()["blocks"]
        assert len(blocks) >= 1
        v2 = client.post(
            "/api/edit/edit_text_block",
            json={
                "file_id": fid,
                "page": 1,
                "box": blocks[0]["bbox"],
                "new_text": "Updated Title",
            },
        ).json()
        assert v2["file_id"] != fid

        # Search & replace + add textbox (Hindi)
        v3 = client.post(
            "/api/edit/search_replace",
            json={"file_id": v2["file_id"], "search_text": "alpha", "replace_text": "delta"},
        ).json()
        assert v3["replacements_count"] >= 1

        v4 = client.post(
            "/api/edit/add_textbox",
            json={
                "file_id": v3["file_id"],
                "page": 1,
                "box": {"x": 0.1, "y": 0.6, "width": 0.6, "height": 0.12},
                "text": "नमस्ते परीक्षण",
                "font": "noto-sans",
                "size": 14,
                "color": "#1d4ed8",
                "align": "center",
            },
        ).json()
        extracted = client.get(f"/api/files/{v4['file_id']}/extract_text?format=plain&page=1").json()
        assert "नमस्ते परीक्षण" in extracted["data"]

        # Tables detection + CSV/XLSX export
        table_bytes = (FIXTURES_DIR / "table.pdf").read_bytes()
        tf = client.post("/api/upload", files={"file": ("table.pdf", table_bytes, "application/pdf")}).json()
        tables = client.get(f"/api/files/{tf['file_id']}/tables").json()["tables"]
        assert len(tables) >= 1
        csv_res = client.get(f"/api/files/{tf['file_id']}/tables/export?format=csv")
        assert csv_res.status_code == 200 and b"Notebook" in csv_res.content
        xlsx_res = client.get(f"/api/files/{tf['file_id']}/tables/export?format=xlsx")
        assert xlsx_res.status_code == 200 and xlsx_res.content.startswith(b"PK")


def test_phase2_image_endpoints(tmp_path: Path) -> None:
    with _make_client(tmp_path) as client:
        small_bytes = (FIXTURES_DIR / "small.pdf").read_bytes()
        png_bytes = (FIXTURES_DIR / "sample.png").read_bytes()
        v1 = client.post("/api/upload", files={"file": ("small.pdf", small_bytes, "application/pdf")}).json()
        asset = client.post("/api/upload_asset", files={"file": ("sample.png", png_bytes, "image/png")}).json()

        v2 = client.post(
            "/api/edit/insert_image",
            json={
                "file_id": v1["file_id"],
                "page": 1,
                "asset_id": asset["asset_id"],
                "box": {"x": 0.2, "y": 0.2, "width": 0.3, "height": 0.2},
            },
        ).json()
        imgs = client.get(f"/api/files/{v2['file_id']}/images").json()["images"]
        assert len(imgs) == 1
        xref = imgs[0]["xref"]

        prev = client.get(f"/api/files/{v2['file_id']}/images/{xref}/preview")
        assert prev.status_code == 200

        zip_res = client.get(f"/api/files/{v2['file_id']}/images/extract")
        assert zip_res.status_code == 200 and zip_res.content.startswith(b"PK")

        v3 = client.post(
            "/api/edit/delete_image",
            json={"file_id": v2["file_id"], "page": 1, "xref": xref},
        ).json()
        assert client.get(f"/api/files/{v3['file_id']}/images").json()["images"] == []

        exp_png = client.get(f"/api/files/{v3['file_id']}/export_images?format=png&dpi=72&grayscale=true&pages=1")
        assert exp_png.status_code == 200 and exp_png.headers["content-type"] == "image/png"


def test_phase3_annotate_pages_extras_forms_links(tmp_path: Path) -> None:
    with _make_client(tmp_path) as client:
        # 1. Annotations + file attachment + watermark
        small_bytes = (FIXTURES_DIR / "small.pdf").read_bytes()
        v1 = client.post("/api/upload", files={"file": ("small.pdf", small_bytes, "application/pdf")}).json()
        fid = v1["file_id"]

        raw_att = client.post(
            "/api/upload_raw_asset",
            files={"file": ("memo.txt", b"attachment body", "text/plain")},
        ).json()
        v2 = client.post(
            "/api/edit/add_annotation",
            json={
                "file_id": fid,
                "page": 1,
                "annot_type": "file_attachment",
                "asset_id": raw_att["asset_id"],
                "content": "Memo",
            },
        ).json()
        annots = client.get(f"/api/files/{v2['file_id']}/annotations?page=1").json()["annotations"]
        assert len(annots) == 1
        v3 = client.post(
            "/api/edit/watermark_text",
            json={"file_id": v2["file_id"], "text": "DRAFT", "opacity": 0.25},
        ).json()

        # 2. Pages extras: page numbers, Bates, page labels, N-up
        v4 = client.post(
            "/api/edit/page_numbers",
            json={"file_id": v3["file_id"], "position": "bottom-center", "format": "{n}/{total}"},
        ).json()
        v5 = client.post(
            "/api/edit/bates_stamp",
            json={"file_id": v4["file_id"], "prefix": "B-", "start_number": 10, "digits": 4},
        ).json()
        v6 = client.post(
            "/api/edit/page_labels",
            json={
                "file_id": v5["file_id"],
                "labels": [{"start_page": 1, "style": "r", "prefix": "", "first_num": 1}],
            },
        ).json()
        assert client.get(f"/api/files/{v6['file_id']}/page_labels").json()["labels"][0]["style"] == "r"
        v7 = client.post("/api/edit/nup", json={"file_id": v6["file_id"], "cols": 2, "rows": 1}).json()
        assert v7["page_count"] == 2

        # 3. Links & TOC
        v8 = client.post(
            "/api/edit/add_link",
            json={
                "file_id": v7["file_id"],
                "page": 1,
                "box": {"x": 0.1, "y": 0.1, "width": 0.25, "height": 0.05},
                "kind": "uri",
                "uri": "https://example.org",
            },
        ).json()
        assert len(client.get(f"/api/files/{v8['file_id']}/links").json()["links"]) == 1
        v9 = client.post(
            "/api/edit/set_toc",
            json={"file_id": v8["file_id"], "entries": [{"level": 1, "title": "Sheet 1", "page": 1}]},
        ).json()
        assert client.get(f"/api/files/{v9['file_id']}/toc").json()["entries"][0]["title"] == "Sheet 1"

        # 4. Forms detection badge count, fill, add field, flatten
        form_bytes = (FIXTURES_DIR / "form.pdf").read_bytes()
        f1 = client.post("/api/upload", files={"file": ("form.pdf", form_bytes, "application/pdf")}).json()
        assert f1["forms_count"] == 6
        f2 = client.post(
            "/api/edit/fill_form",
            json={"file_id": f1["file_id"], "values": {"full_name": "Kiran", "agree_terms": True}},
        ).json()
        f3 = client.post("/api/edit/flatten_forms", json={"file_id": f2["file_id"]}).json()
        assert f3["forms_count"] == 0


def test_phase4_security_optimize_ocr_and_more_endpoints(tmp_path: Path) -> None:
    with _make_client(tmp_path) as client:
        # 1. Security: encrypt, decrypt, redact, metadata, scrub
        small_bytes = (FIXTURES_DIR / "small.pdf").read_bytes()
        v1 = client.post("/api/upload", files={"file": ("small.pdf", small_bytes, "application/pdf")}).json()
        fid = v1["file_id"]

        enc = client.post(
            "/api/edit/encrypt",
            json={"file_id": fid, "user_pw": "pass1", "allow_print": False},
        ).json()
        assert enc["is_encrypted"] is True

        bad_dec = client.post("/api/edit/decrypt", json={"file_id": enc["file_id"], "password": "nope"})
        assert bad_dec.status_code == 400 and bad_dec.json()["error"]["code"] == "WRONG_PASSWORD"

        dec = client.post("/api/edit/decrypt", json={"file_id": enc["file_id"], "password": "pass1"}).json()
        assert dec["is_encrypted"] is False

        red = client.post("/api/edit/redact", json={"file_id": dec["file_id"], "search_text": "alpha"}).json()
        assert red["redactions_count"] >= 3

        meta_up = client.post(
            "/api/edit/set_metadata",
            json={"file_id": red["file_id"], "metadata": {"title": "Secured Doc"}},
        ).json()
        assert client.get(f"/api/files/{meta_up['file_id']}/metadata").json()["metadata"]["title"] == "Secured Doc"

        scrubbed = client.post("/api/edit/scrub", json={"file_id": meta_up["file_id"]}).json()
        assert client.get(f"/api/files/{scrubbed['file_id']}/metadata").json()["metadata"]["title"] == ""

        # 2. Optimize
        comp = client.post("/api/edit/compress", json={"file_id": scrubbed["file_id"]}).json()
        assert "optimize_stats" in comp and comp["optimize_stats"]["size_after"] > 0

        # 3. More: embedded file, markdown->pdf, compare
        raw_att = client.post("/api/upload_raw_asset", files={"file": ("a.txt", b"abc", "text/plain")}).json()
        with_emb = client.post(
            "/api/edit/add_embedded_file",
            json={"file_id": comp["file_id"], "asset_id": raw_att["asset_id"]},
        ).json()
        assert len(client.get(f"/api/files/{with_emb['file_id']}/embedded").json()["files"]) == 1
        assert client.get(f"/api/files/{with_emb['file_id']}/embedded/a.txt").content == b"abc"

        md = client.post("/api/convert/markup", json={"content": "# Hi", "mode": "markdown"}).json()
        assert md["page_count"] == 1
        cmp = client.post("/api/compare", json={"file_id_a": fid, "file_id_b": md["file_id"]}).json()
        assert cmp["changed_pages"] >= 1

        # 4. OCR status & background job
        status = client.get("/api/ocr/status").json()
        assert status["available"] is True and status["has_eng"] is True

        scanned_bytes = (FIXTURES_DIR / "scanned.pdf").read_bytes()
        sc = client.post("/api/upload", files={"file": ("scanned.pdf", scanned_bytes, "application/pdf")}).json()
        job = client.post(
            "/api/ocr/start",
            json={"file_id": sc["file_id"], "language": "eng", "output_mode": "searchable_pdf", "dpi": 200},
        ).json()
        for _ in range(100):
            polled = client.get(f"/api/ocr/jobs/{job['job_id']}").json()
            if polled["status"] == "completed":
                break
            time.sleep(0.1)
        assert polled["status"] == "completed" and polled["result_file_id"] is not None


def test_static_frontend_and_vercel_cors(tmp_path: Path) -> None:
    static_dir = tmp_path / "static_site"
    static_dir.mkdir()
    (static_dir / "index.html").write_text("<!doctype html><html><body>PDF Studio</body></html>", encoding="utf-8")
    (static_dir / "manifest.webmanifest").write_text('{"name":"PDF Studio"}', encoding="utf-8")

    settings = Settings(
        temp_dir=tmp_path / "store",
        cors_origins=["https://pdf-studio.vercel.app"],
        rate_limit_requests=200,
    )
    app = create_app(settings, static_dir=static_dir)
    with CsrfTestClient(app) as client:
        index_res = client.get("/")
        assert index_res.status_code == 200
        assert "PDF Studio" in index_res.text

        manifest_res = client.get("/manifest.webmanifest")
        assert manifest_res.status_code == 200
        assert "PDF Studio" in manifest_res.text

        cors_res = client.get("/api/health", headers={"Origin": "https://pdf-studio.vercel.app"})
        assert cors_res.status_code == 200
        assert cors_res.headers.get("access-control-allow-origin") == "https://pdf-studio.vercel.app"

