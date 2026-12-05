"""Generate synthetic, copyright-free test fixtures in /e2e/fixtures."""

from __future__ import annotations

import io
import zipfile
from pathlib import Path

import fitz
from PIL import Image, ImageDraw
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle

FIXTURES_DIR = Path(__file__).resolve().parent / "fixtures"


def make_small_pdf(path: Path) -> None:
    """Create a 3-page PDF with distinct searchable text on each page."""
    doc = fitz.open()
    pages_text = [
        "PDF Studio Sample Document\nPage 1: Introduction\nSearch term alpha beta alpha.",
        "PDF Studio Sample Document\nPage 2: Invoice Summary\nSearch term beta gamma delta.",
        "PDF Studio Sample Document\nPage 3: Project Notes\nSearch term alpha omega final.",
    ]
    for idx, text in enumerate(pages_text, start=1):
        page = doc.new_page(width=595, height=842)
        page.insert_text((72, 90), text, fontsize=14, fontname="helv")
        page.insert_text((72, 780), f"Footer - Page {idx} of 3", fontsize=10, fontname="helv")
    doc.save(path)
    doc.close()


def make_large_pdf(path: Path, min_bytes: int = 16 * 1024 * 1024) -> None:
    """Create a valid PDF strictly larger than 15 MB using uncompressed pixel streams."""
    doc = fitz.open()
    # Embed high-entropy random-like RGB image without deflate compression inside PDF pages
    # Using deterministic pseudo-random bytes so compression cannot shrink it below 16 MB
    width, height = 2400, 2400
    pixel_count = width * height * 3  # ~17.28 MB raw RGB
    # Deterministic LCG noise pattern that resists zlib compression
    raw = bytearray(pixel_count)
    val = 0x12345678
    for i in range(0, pixel_count, 4):
        val = (val * 1664525 + 1013904223) & 0xFFFFFFFF
        raw[i] = val & 0xFF
        if i + 1 < pixel_count:
            raw[i + 1] = (val >> 8) & 0xFF
        if i + 2 < pixel_count:
            raw[i + 2] = (val >> 16) & 0xFF
        if i + 3 < pixel_count:
            raw[i + 3] = (val >> 24) & 0xFF

    img = Image.frombytes("RGB", (width, height), bytes(raw))
    buf = io.BytesIO()
    img.save(buf, format="PNG", compress_level=0)
    png_bytes = buf.getvalue()

    page = doc.new_page(width=595, height=842)
    page.insert_image(fitz.Rect(20, 20, 575, 822), stream=png_bytes)
    doc.save(path, deflate=False)
    doc.close()

    # Guarantee >15 MB
    if path.stat().st_size <= min_bytes:
        extra = min_bytes - path.stat().st_size + 1024
        with path.open("ab") as fh:
            fh.write(b"\n% " + (b"0" * extra))


def make_scanned_pdf(path: Path) -> None:
    """Create an image-only PDF (no selectable text layer)."""
    img = Image.new("RGB", (800, 1100), "white")
    draw = ImageDraw.Draw(img)
    draw.rectangle([60, 60, 740, 180], outline="black", width=3)
    draw.text((90, 100), "SCANNED DOCUMENT SAMPLE (NO TEXT LAYER)", fill="black")
    draw.line([60, 220, 740, 220], fill="gray", width=2)
    draw.text((90, 260), "Receipt #1042 - General Purpose Test Fixture", fill="black")

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)
    page.insert_image(fitz.Rect(0, 0, 595, 842), stream=buf.getvalue())
    doc.save(path)
    doc.close()


def make_form_pdf(path: Path) -> None:
    """Create a PDF with fillable AcroForm widgets."""
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)
    page.insert_text((72, 80), "Application Form Fixture", fontsize=16, fontname="helv")

    page.insert_text((72, 130), "Full Name:", fontsize=12, fontname="helv")
    w_name = fitz.Widget()
    w_name.field_name = "full_name"
    w_name.field_type = fitz.PDF_WIDGET_TYPE_TEXT
    w_name.rect = fitz.Rect(160, 114, 420, 138)
    w_name.field_value = ""
    page.add_widget(w_name)

    page.insert_text((72, 175), "Email:", fontsize=12, fontname="helv")
    w_email = fitz.Widget()
    w_email.field_name = "email"
    w_email.field_type = fitz.PDF_WIDGET_TYPE_TEXT
    w_email.rect = fitz.Rect(160, 159, 420, 183)
    w_email.field_value = ""
    page.add_widget(w_email)

    page.insert_text((72, 220), "Agree:", fontsize=12, fontname="helv")
    w_check = fitz.Widget()
    w_check.field_name = "agree_terms"
    w_check.field_type = fitz.PDF_WIDGET_TYPE_CHECKBOX
    w_check.rect = fitz.Rect(160, 206, 178, 224)
    page.add_widget(w_check)

    page.insert_text((72, 265), "Subscribe:", fontsize=12, fontname="helv")
    w_radio = fitz.Widget()
    w_radio.field_name = "subscribe_option"
    w_radio.field_type = fitz.PDF_WIDGET_TYPE_RADIOBUTTON
    w_radio.rect = fitz.Rect(160, 250, 178, 268)
    w_radio.field_value = "Off"
    page.add_widget(w_radio)

    page.insert_text((72, 310), "Role:", fontsize=12, fontname="helv")
    w_combo = fitz.Widget()
    w_combo.field_name = "role"
    w_combo.field_type = fitz.PDF_WIDGET_TYPE_COMBOBOX
    w_combo.choice_values = ["Applicant", "Reviewer", "Coordinator"]
    w_combo.field_value = "Applicant"
    w_combo.rect = fitz.Rect(160, 294, 340, 318)
    page.add_widget(w_combo)

    page.insert_text((72, 360), "Topics:", fontsize=12, fontname="helv")
    w_list = fitz.Widget()
    w_list.field_name = "topics"
    w_list.field_type = fitz.PDF_WIDGET_TYPE_LISTBOX
    w_list.choice_values = ["Design", "Engineering", "Research"]
    w_list.field_value = "Design"
    w_list.rect = fitz.Rect(160, 344, 340, 404)
    page.add_widget(w_list)

    doc.save(path)
    doc.close()


def make_hindi_pdf(path: Path) -> None:
    """Create a PDF containing Devanagari (Hindi) Unicode text."""
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)
    # Use system Devanagari-capable font if present, else PyMuPDF built-in/fallback
    hindi_lines = [
        "पीडीएफ स्टूडियो — परीक्षण दस्तावेज़",
        "यह एक सामान्य प्रयोजन पीडीएफ परीक्षण फ़ाइल है।",
        "English + हिन्दी मिश्रित पाठ (Mixed Text)",
    ]
    font_candidates = [
        "/System/Library/Fonts/Supplemental/Devanagari Sangam MN.ttc",
        "/System/Library/Fonts/Kohinoor.ttc",
        "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf",
    ]
    fontfile = next((f for f in font_candidates if Path(f).exists()), None)
    y = 100
    for line in hindi_lines:
        if fontfile:
            page.insert_text((72, y), line, fontsize=15, fontfile=fontfile, fontname="devfont")
        else:
            page.insert_text((72, y), line, fontsize=15)
        y += 34
    doc.save(path)
    doc.close()


def make_table_pdf(path: Path) -> None:
    """Create a PDF containing a structured data table using reportlab."""
    doc = SimpleDocTemplate(str(path), pagesize=A4)
    data = [
        ["Item", "Qty", "Unit Price", "Total"],
        ["Notebook", "2", "$5.00", "$10.00"],
        ["Gel Pen Pack", "1", "$4.50", "$4.50"],
        ["Desk Calendar", "1", "$12.00", "$12.00"],
        ["Grand Total", "", "", "$26.50"],
    ]
    table = Table(data, colWidths=[180, 60, 100, 100])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.75, colors.grey),
                ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                ("FONTSIZE", (0, 0), (-1, -1), 11),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    doc.build([table])


def make_fake_pdf(path: Path) -> None:
    """Create a plain .txt file renamed to .pdf for validation testing."""
    path.write_text(
        "This is plain text, NOT a real PDF file.\nIt has no %PDF- magic header.\n",
        encoding="utf-8",
    )


def make_sample_image_and_cbz(fixtures_dir: Path) -> None:
    """Create extra synthetic PNG and CBZ files for upload conversion tests."""
    img = Image.new("RGB", (400, 300), "#336699")
    draw = ImageDraw.Draw(img)
    draw.rectangle([20, 20, 380, 280], outline="white", width=4)
    draw.text((40, 130), "Sample PNG Image", fill="white")
    png_path = fixtures_dir / "sample.png"
    img.save(png_path, format="PNG")

    cbz_path = fixtures_dir / "sample.cbz"
    with zipfile.ZipFile(cbz_path, "w") as zf:
        zf.write(png_path, arcname="001.png")


def main() -> None:
    FIXTURES_DIR.mkdir(parents=True, exist_ok=True)
    make_small_pdf(FIXTURES_DIR / "small.pdf")
    make_large_pdf(FIXTURES_DIR / "large.pdf")
    make_scanned_pdf(FIXTURES_DIR / "scanned.pdf")
    make_form_pdf(FIXTURES_DIR / "form.pdf")
    make_hindi_pdf(FIXTURES_DIR / "hindi.pdf")
    make_table_pdf(FIXTURES_DIR / "table.pdf")
    make_fake_pdf(FIXTURES_DIR / "fake.pdf")
    make_sample_image_and_cbz(FIXTURES_DIR)
    print(f"Generated fixtures in {FIXTURES_DIR}")


if __name__ == "__main__":
    main()
