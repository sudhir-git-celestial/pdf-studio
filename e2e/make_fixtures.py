"""Generate synthetic, copyright-free test fixtures in /e2e/fixtures."""

from __future__ import annotations

import io
import zipfile
from pathlib import Path

import fitz
import numpy as np
from PIL import Image, ImageDraw, ImageFont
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


def make_phase8_image_fixtures(fixtures_dir: Path) -> None:
    """Create Phase 8 Image Editor fixtures (OCR sample, fake PNG, >4000px, >5MB)."""
    root_dir = fixtures_dir.parent.parent
    noto_path = root_dir / "backend" / "fonts" / "NotoSans-Bold.ttf"
    if not noto_path.exists():
        noto_path = root_dir / "backend" / "fonts" / "NotoSans-Regular.ttf"

    font_lg = ImageFont.truetype(str(noto_path), 44) if noto_path.exists() else ImageFont.load_default()
    font_md = ImageFont.truetype(str(noto_path), 34) if noto_path.exists() else ImageFont.load_default()

    # 1. Clean high-contrast OCR sample image
    ocr_img = Image.new("RGB", (820, 420), "#ffffff")
    draw = ImageDraw.Draw(ocr_img)
    draw.rectangle([16, 16, 804, 404], outline="#cbd5e1", width=3)
    draw.text((48, 56), "PROJECT REPORT BANNER", fill="#0f172a", font=font_lg)
    draw.text((48, 155), "Status: DRAFT", fill="#1d4ed8", font=font_md)
    draw.text((48, 245), "Budget: 2500 USD", fill="#0f172a", font=font_md)
    ocr_img.save(fixtures_dir / "sample_text_image.png", format="PNG")

    # 2. Fake image (.txt renamed to .png)
    (fixtures_dir / "fake_image.png").write_text(
        "This is plain text disguised as a PNG image.\n",
        encoding="utf-8",
    )

    # 3. Oversized dimensions (>4000px) while keeping file size tiny
    wide_img = Image.new("RGB", (4120, 80), "#e2e8f0")
    wide_img.save(fixtures_dir / "oversized_dims_image.png", format="PNG")

    # 4. Oversized bytes (>5 MB) within <=4000px dimensions
    w, h = 1600, 1400
    pixel_count = w * h * 3
    raw = bytearray(pixel_count)
    val = 0x98765432
    for i in range(0, pixel_count, 4):
        val = (val * 1664525 + 1013904223) & 0xFFFFFFFF
        raw[i] = val & 0xFF
        if i + 1 < pixel_count:
            raw[i + 1] = (val >> 8) & 0xFF
        if i + 2 < pixel_count:
            raw[i + 2] = (val >> 16) & 0xFF
        if i + 3 < pixel_count:
            raw[i + 3] = (val >> 24) & 0xFF
    noisy = Image.frombytes("RGB", (w, h), bytes(raw))
    noisy.save(fixtures_dir / "oversized_bytes_image.png", format="PNG", compress_level=0)


def make_image_tools_part_a_fixtures(fixtures_dir: Path) -> None:
    """Create Part A Image Tools fixtures (multi-format, large >10MB, tiny, bomb >50MP, corrupt/fake)."""
    rng = np.random.default_rng(42)

    # 1. 3000x2000 realistic synthetic photo (~600KB-1.2MB JPEG)
    y_grad = np.linspace(40, 220, 2000, dtype=np.uint8)[:, None]
    x_grad = np.linspace(30, 210, 3000, dtype=np.uint8)[None, :]
    noise = rng.integers(0, 18, size=(2000, 3000, 3), dtype=np.uint8)
    photo_arr = np.empty((2000, 3000, 3), dtype=np.uint8)
    photo_arr[..., 0] = np.clip(x_grad + noise[..., 0], 0, 255)
    photo_arr[..., 1] = np.clip(y_grad + noise[..., 1], 0, 255)
    photo_arr[..., 2] = np.clip(((x_grad.astype(np.uint16) + y_grad.astype(np.uint16)) // 2) + noise[..., 2], 0, 255)
    photo = Image.fromarray(photo_arr, mode="RGB")
    d = ImageDraw.Draw(photo)
    d.rectangle([250, 250, 1300, 1150], fill=(37, 99, 235), outline=(255, 255, 255), width=8)
    d.ellipse([1600, 400, 2650, 1450], fill=(234, 88, 12), outline=(248, 250, 252), width=10)
    photo.save(fixtures_dir / "photo_3000x2000.jpg", format="JPEG", quality=90)

    # 2. RGBA alpha PNG
    alpha_img = Image.new("RGBA", (640, 480), (0, 0, 0, 0))
    ad = ImageDraw.Draw(alpha_img)
    ad.rounded_rectangle([40, 40, 600, 440], radius=48, fill=(14, 165, 233, 210), outline=(15, 23, 42, 255), width=6)
    ad.ellipse([200, 120, 440, 360], fill=(244, 63, 94, 180))
    alpha_img.save(fixtures_dir / "alpha_sample.png", format="PNG")

    # 3. WebP sample
    webp_img = photo.resize((800, 600), Image.Resampling.LANCZOS)
    webp_img.save(fixtures_dir / "sample.webp", format="WEBP", quality=88)

    # 4. HEIC sample (via pillow-heif)
    try:
        import pillow_heif

        pillow_heif.register_heif_opener()
        webp_img.save(fixtures_dir / "sample.heic", format="HEIF", quality=85)
    except Exception:
        pass

    # 5. Animated GIF (3 frames)
    gif_frames = []
    for i, color in enumerate(((37, 99, 235), (16, 185, 129), (245, 158, 11))):
        fr = Image.new("RGB", (240, 180), (248, 250, 252))
        gd = ImageDraw.Draw(fr)
        gd.rectangle([20 + i * 35, 40, 110 + i * 35, 140], fill=color)
        gif_frames.append(fr)
    gif_frames[0].save(
        fixtures_dir / "animated.gif",
        format="GIF",
        save_all=True,
        append_images=gif_frames[1:],
        duration=120,
        loop=0,
    )

    # 6. TIFF sample
    tiff_img = photo.resize((600, 400), Image.Resampling.LANCZOS)
    tiff_img.save(fixtures_dir / "sample.tiff", format="TIFF")

    # 7. Large JPEG (>10 MB, <=25 MB)
    large_arr = rng.integers(0, 256, size=(2400, 3000, 3), dtype=np.uint8)
    large_img = Image.fromarray(large_arr, mode="RGB")
    large_path = fixtures_dir / "large_photo.jpg"
    large_img.save(large_path, format="JPEG", quality=95, subsampling=0)
    if large_path.stat().st_size <= 10 * 1024 * 1024:
        large_img.save(large_path, format="JPEG", quality=98, subsampling=0)

    # 8. Tiny PNG (<2 KB)
    tiny_img = Image.new("RGB", (64, 64), (37, 99, 235))
    tiny_img.save(fixtures_dir / "tiny.png", format="PNG", optimize=True)

    # 9. Fake & corrupt JPEG files
    (fixtures_dir / "fake_image.jpg").write_text("Not really a JPEG file.\n", encoding="utf-8")
    (fixtures_dir / "corrupt_image.jpg").write_bytes(b"\xff\xd8\xff\xe0\x00\x10JFIF\x00CORRUPTED_BYTES_ONLY")

    # 10. Decompression bomb PNG (>50 MP: 10000x6000 = 60 MP, small file size)
    bomb_img = Image.new("1", (10000, 6000), 1)
    bomb_img.save(fixtures_dir / "bomb_image.png", format="PNG", optimize=True)


def make_photo_studio_fixtures(fixtures_dir: Path) -> None:
    """Generate synthetic noisy/blurry, cutout subject, and geometric face-like fixtures cleanly."""
    rng = np.random.default_rng(77)

    # 1. Noisy + soft-blurry landscape with two bright small distraction spots
    base = np.zeros((300, 400, 3), dtype=np.uint8)
    for y in range(300):
        base[y, :, 0] = int(70 + (y / 300) * 80)
        base[y, :, 1] = int(90 + (y / 300) * 60)
        base[y, :, 2] = int(120 + (y / 300) * 40)
    noise = rng.integers(-22, 23, size=(300, 400, 3), dtype=np.int16)
    noisy = np.clip(base.astype(np.int16) + noise, 0, 255).astype(np.uint8)
    noisy_img = Image.fromarray(noisy, mode="RGB")
    d = ImageDraw.Draw(noisy_img)
    d.rectangle([50, 90, 210, 230], fill=(37, 99, 235))
    # Two small bright distraction spots for Magic Eraser & Suggest Distractions
    d.ellipse([290, 50, 304, 64], fill=(255, 255, 255))
    d.ellipse([330, 190, 342, 202], fill=(250, 204, 21))
    noisy_img.save(fixtures_dir / "photo_noisy_blurry.jpg", format="JPEG", quality=88)

    # 2. High-contrast center subject on solid dark backdrop (for background remove/replace tests)
    cutout_src = Image.new("RGB", (360, 280), (24, 32, 48))
    cd = ImageDraw.Draw(cutout_src)
    cd.ellipse([105, 45, 255, 225], fill=(244, 114, 182), outline=(255, 255, 255), width=4)
    cd.rectangle([140, 185, 220, 255], fill=(59, 130, 246))
    cutout_src.save(fixtures_dir / "photo_subject_cutout.png", format="PNG")

    # 3. Simple synthetic face-like illustration (non-real-person geometric fixture)
    face_img = Image.new("RGB", (320, 360), (235, 240, 248))
    fd = ImageDraw.Draw(face_img)
    fd.ellipse([85, 65, 235, 245], fill=(242, 205, 175), outline=(90, 70, 60), width=3)
    fd.ellipse([115, 125, 145, 145], fill=(30, 41, 59))
    fd.ellipse([175, 125, 205, 145], fill=(30, 41, 59))
    fd.line([(160, 145), (160, 185)], fill=(140, 100, 80), width=3)
    fd.arc([130, 195, 190, 220], start=10, end=170, fill=(160, 65, 65), width=4)
    fd.rectangle([105, 250, 215, 345], fill=(30, 64, 175))
    face_img.save(fixtures_dir / "photo_face_synthetic.png", format="PNG")

    # 4. Two side-by-side synthetic faces for selective Privacy blur tests
    multi_face = Image.new("RGB", (480, 320), (235, 240, 248))
    mfd = ImageDraw.Draw(multi_face)
    for cx in (130, 350):
        mfd.ellipse([cx - 65, 60, cx + 65, 215], fill=(240, 200, 170), outline=(85, 65, 55), width=3)
        mfd.ellipse([cx - 38, 112, cx - 12, 130], fill=(28, 36, 52))
        mfd.ellipse([cx + 12, 112, cx + 38, 130], fill=(28, 36, 52))
        mfd.line([(cx, 130), (cx, 165)], fill=(130, 95, 75), width=3)
        mfd.arc([cx - 25, 172, cx + 25, 194], start=10, end=170, fill=(150, 60, 60), width=4)
        mfd.rectangle([cx - 50, 220, cx + 50, 310], fill=(51, 65, 85))
    multi_face.save(fixtures_dir / "photo_multi_face.png", format="PNG")

    # 5. Faded B&W old scan with dark scanner border & simulated white scratch lines
    scan_arr = np.full((320, 400, 3), 12, dtype=np.uint8)
    inner = np.full((280, 360), 132, dtype=np.uint8)
    for y in range(280):
        inner[y, :] = int(112 + (y / 280.0) * 44)
    scan_inner = np.stack([inner, inner, inner], axis=-1)
    scan_arr[20:300, 20:380] = scan_inner
    scan_img = Image.fromarray(scan_arr, mode="RGB")
    sd = ImageDraw.Draw(scan_img)
    sd.ellipse([135, 75, 265, 215], fill=(168, 168, 168), outline=(120, 120, 120), width=3)
    sd.line([(70, 90), (290, 240)], fill=(252, 252, 252), width=3)
    sd.line([(250, 60), (95, 235)], fill=(250, 250, 250), width=2)
    scan_img.save(fixtures_dir / "photo_bw_scratched.jpg", format="JPEG", quality=90)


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
    make_phase8_image_fixtures(FIXTURES_DIR)
    make_image_tools_part_a_fixtures(FIXTURES_DIR)
    make_photo_studio_fixtures(FIXTURES_DIR)
    print(f"Generated fixtures in {FIXTURES_DIR}")


if __name__ == "__main__":
    main()
