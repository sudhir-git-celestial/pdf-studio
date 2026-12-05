"""Font registry, language/script mapping, and Noto font helpers for PDF Studio."""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

FONTS_DIR = Path(__file__).resolve().parents[1] / "fonts"


@dataclass(frozen=True)
class FontSpec:
    font_id: str
    label: str
    family_name: str
    css_family: str
    filename: str
    category: str
    scripts: tuple[str, ...]
    rtl: bool = False
    sample_text: str = "Sample Text 123"


@dataclass(frozen=True)
class LanguageSpec:
    code: str
    name: str
    native_name: str
    font_id: str
    rtl: bool = False


FONT_REGISTRY: tuple[FontSpec, ...] = (
    FontSpec(
        font_id="noto-sans",
        label="Noto Sans (Latin / Cyrillic / Greek)",
        family_name="Noto Sans",
        css_family="PdfNotoSans",
        filename="NotoSans-Regular.ttf",
        category="sans",
        scripts=("Latin", "Cyrillic", "Greek"),
        sample_text="The quick brown fox jumps — Привет — Γεια",
    ),
    FontSpec(
        font_id="noto-sans-bold",
        label="Noto Sans Bold",
        family_name="Noto Sans Bold",
        css_family="PdfNotoSansBold",
        filename="NotoSans-Bold.ttf",
        category="sans",
        scripts=("Latin", "Cyrillic", "Greek"),
        sample_text="Bold Heading Text 2026",
    ),
    FontSpec(
        font_id="noto-serif",
        label="Noto Serif (Latin Serif)",
        family_name="Noto Serif",
        css_family="PdfNotoSerif",
        filename="NotoSerif-Regular.ttf",
        category="serif",
        scripts=("Latin", "Cyrillic", "Greek"),
        sample_text="Editorial & Formal Serif Typography",
    ),
    FontSpec(
        font_id="noto-sans-mono",
        label="Noto Sans Mono (Monospace)",
        family_name="Noto Sans Mono",
        css_family="PdfNotoSansMono",
        filename="NotoSansMono-Regular.ttf",
        category="mono",
        scripts=("Latin",),
        sample_text="INV-2026-0042  $1,250.00",
    ),
    FontSpec(
        font_id="noto-sans-devanagari",
        label="Noto Sans Devanagari (Hindi / Marathi)",
        family_name="Noto Sans Devanagari",
        css_family="PdfNotoDevanagari",
        filename="NotoSansDevanagari-Regular.ttf",
        category="indic",
        scripts=("Devanagari",),
        sample_text="नमस्ते दुनिया — सरल हिंदी पाठ",
    ),
    FontSpec(
        font_id="noto-sans-bengali",
        label="Noto Sans Bengali (বাংলা)",
        family_name="Noto Sans Bengali",
        css_family="PdfNotoBengali",
        filename="NotoSansBengali-Regular.ttf",
        category="indic",
        scripts=("Bengali",),
        sample_text="নমস্কার বিশ্ব — বাংলা পাঠ্য",
    ),
    FontSpec(
        font_id="noto-sans-gujarati",
        label="Noto Sans Gujarati (ગુજરાતી)",
        family_name="Noto Sans Gujarati",
        css_family="PdfNotoGujarati",
        filename="NotoSansGujarati-Regular.ttf",
        category="indic",
        scripts=("Gujarati",),
        sample_text="નમસ્તે દુનિયા — ગુજરાતી લખાણ",
    ),
    FontSpec(
        font_id="noto-sans-gurmukhi",
        label="Noto Sans Gurmukhi (ਪੰਜਾਬੀ)",
        family_name="Noto Sans Gurmukhi",
        css_family="PdfNotoGurmukhi",
        filename="NotoSansGurmukhi-Regular.ttf",
        category="indic",
        scripts=("Gurmukhi",),
        sample_text="ਸਤ ਸ੍ਰੀ ਅਕਾਲ — ਪੰਜਾਬੀ ਲਿਖਤ",
    ),
    FontSpec(
        font_id="noto-sans-tamil",
        label="Noto Sans Tamil (தமிழ்)",
        family_name="Noto Sans Tamil",
        css_family="PdfNotoTamil",
        filename="NotoSansTamil-Regular.ttf",
        category="indic",
        scripts=("Tamil",),
        sample_text="வணக்கம் உலகம் — தமிழ் உரை",
    ),
    FontSpec(
        font_id="noto-sans-telugu",
        label="Noto Sans Telugu (తెలుగు)",
        family_name="Noto Sans Telugu",
        css_family="PdfNotoTelugu",
        filename="NotoSansTelugu-Regular.ttf",
        category="indic",
        scripts=("Telugu",),
        sample_text="నమస్కారం ప్రపంచం — తెలుగు పాఠ్యం",
    ),
    FontSpec(
        font_id="noto-sans-kannada",
        label="Noto Sans Kannada (ಕನ್ನಡ)",
        family_name="Noto Sans Kannada",
        css_family="PdfNotoKannada",
        filename="NotoSansKannada-Regular.ttf",
        category="indic",
        scripts=("Kannada",),
        sample_text="ನಮಸ್ಕಾರ ಜಗತ್ತು — ಕನ್ನಡ ಪಠ್ಯ",
    ),
    FontSpec(
        font_id="noto-sans-malayalam",
        label="Noto Sans Malayalam (മലയാളം)",
        family_name="Noto Sans Malayalam",
        css_family="PdfNotoMalayalam",
        filename="NotoSansMalayalam-Regular.ttf",
        category="indic",
        scripts=("Malayalam",),
        sample_text="നമസ്കാരം ലോകം — മലയാളം പാഠം",
    ),
    FontSpec(
        font_id="noto-sans-arabic",
        label="Noto Sans Arabic (العربية / اردو)",
        family_name="Noto Sans Arabic",
        css_family="PdfNotoArabic",
        filename="NotoSansArabic-Regular.ttf",
        category="rtl",
        scripts=("Arabic", "Urdu"),
        rtl=True,
        sample_text="مرحبا بالعالم — نص عربي",
    ),
    FontSpec(
        font_id="noto-sans-hebrew",
        label="Noto Sans Hebrew (עברית)",
        family_name="Noto Sans Hebrew",
        css_family="PdfNotoHebrew",
        filename="NotoSansHebrew-Regular.ttf",
        category="rtl",
        scripts=("Hebrew",),
        rtl=True,
        sample_text="שלום עולם — טקסט בעברית",
    ),
    FontSpec(
        font_id="noto-sans-thai",
        label="Noto Sans Thai (ไทย)",
        family_name="Noto Sans Thai",
        css_family="PdfNotoThai",
        filename="NotoSansThai-Regular.ttf",
        category="southeast_asian",
        scripts=("Thai",),
        sample_text="สวัสดีชาวโลก — ข้อความภาษาไทย",
    ),
    FontSpec(
        font_id="noto-sans-sc",
        label="Noto Sans SC (简体中文)",
        family_name="Noto Sans SC",
        css_family="PdfNotoSC",
        filename="NotoSansSC-Regular.ttf",
        category="cjk",
        scripts=("CJK Unified (SC)",),
        sample_text="你好世界 — 中文示例",
    ),
    FontSpec(
        font_id="noto-sans-jp",
        label="Noto Sans JP (日本語)",
        family_name="Noto Sans JP",
        css_family="PdfNotoJP",
        filename="NotoSansJP-Regular.ttf",
        category="cjk",
        scripts=("Japanese",),
        sample_text="こんにちは世界 — 日本語",
    ),
    FontSpec(
        font_id="noto-sans-kr",
        label="Noto Sans KR (한국어)",
        family_name="Noto Sans KR",
        css_family="PdfNotoKR",
        filename="NotoSansKR-Regular.ttf",
        category="cjk",
        scripts=("Hangul",),
        sample_text="안녕하세요 세계 — 한국어",
    ),
)

FONTS_BY_ID: dict[str, FontSpec] = {spec.font_id: spec for spec in FONT_REGISTRY}

LANGUAGE_CATALOG: tuple[LanguageSpec, ...] = (
    LanguageSpec(code="hi", name="Hindi", native_name="हिन्दी", font_id="noto-sans-devanagari"),
    LanguageSpec(code="en", name="English", native_name="English", font_id="noto-sans"),
    LanguageSpec(code="bn", name="Bengali", native_name="বাংলা", font_id="noto-sans-bengali"),
    LanguageSpec(code="ta", name="Tamil", native_name="தமிழ்", font_id="noto-sans-tamil"),
    LanguageSpec(code="te", name="Telugu", native_name="తెలుగు", font_id="noto-sans-telugu"),
    LanguageSpec(code="mr", name="Marathi", native_name="मराठी", font_id="noto-sans-devanagari"),
    LanguageSpec(code="gu", name="Gujarati", native_name="ગુજરાતી", font_id="noto-sans-gujarati"),
    LanguageSpec(code="pa", name="Punjabi", native_name="ਪੰਜਾਬੀ", font_id="noto-sans-gurmukhi"),
    LanguageSpec(code="kn", name="Kannada", native_name="ಕನ್ನಡ", font_id="noto-sans-kannada"),
    LanguageSpec(code="ml", name="Malayalam", native_name="മലയാളം", font_id="noto-sans-malayalam"),
    LanguageSpec(code="ur", name="Urdu", native_name="اردو", font_id="noto-sans-arabic", rtl=True),
    LanguageSpec(code="ar", name="Arabic", native_name="العربية", font_id="noto-sans-arabic", rtl=True),
    LanguageSpec(code="he", name="Hebrew", native_name="עברית", font_id="noto-sans-hebrew", rtl=True),
    LanguageSpec(code="th", name="Thai", native_name="ไทย", font_id="noto-sans-thai"),
    LanguageSpec(code="fr", name="French", native_name="Français", font_id="noto-sans"),
    LanguageSpec(code="es", name="Spanish", native_name="Español", font_id="noto-sans"),
    LanguageSpec(code="de", name="German", native_name="Deutsch", font_id="noto-sans"),
    LanguageSpec(code="ru", name="Russian", native_name="Русский", font_id="noto-sans"),
    LanguageSpec(code="el", name="Greek", native_name="Ελληνικά", font_id="noto-sans"),
    LanguageSpec(code="zh", name="Chinese (Simplified)", native_name="简体中文", font_id="noto-sans-sc"),
    LanguageSpec(code="ja", name="Japanese", native_name="日本語", font_id="noto-sans-jp"),
    LanguageSpec(code="ko", name="Korean", native_name="한국어", font_id="noto-sans-kr"),
)

_LANG_LOOKUP: dict[str, LanguageSpec] = {}
for _lang in LANGUAGE_CATALOG:
    _LANG_LOOKUP[_lang.code.lower()] = _lang
    _LANG_LOOKUP[_lang.name.lower()] = _lang
_LANG_LOOKUP["chinese"] = _LANG_LOOKUP["zh"]
_LANG_LOOKUP["chinese (simplified)"] = _LANG_LOOKUP["zh"]
_LANG_LOOKUP["chinese simplified"] = _LANG_LOOKUP["zh"]

_SCRIPT_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"[\u0900-\u097F]"), "noto-sans-devanagari"),
    (re.compile(r"[\u0980-\u09FF]"), "noto-sans-bengali"),
    (re.compile(r"[\u0A00-\u0A7F]"), "noto-sans-gurmukhi"),
    (re.compile(r"[\u0A80-\u0AFF]"), "noto-sans-gujarati"),
    (re.compile(r"[\u0B80-\u0BFF]"), "noto-sans-tamil"),
    (re.compile(r"[\u0C00-\u0C7F]"), "noto-sans-telugu"),
    (re.compile(r"[\u0C80-\u0CFF]"), "noto-sans-kannada"),
    (re.compile(r"[\u0D00-\u0D7F]"), "noto-sans-malayalam"),
    (re.compile(r"[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]"), "noto-sans-arabic"),
    (re.compile(r"[\u0590-\u05FF]"), "noto-sans-hebrew"),
    (re.compile(r"[\u0E00-\u0E7F]"), "noto-sans-thai"),
    (re.compile(r"[\u3040-\u30FF]"), "noto-sans-jp"),
    (re.compile(r"[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]"), "noto-sans-kr"),
    (re.compile(r"[\u4E00-\u9FFF]"), "noto-sans-sc"),
)

_RTL_REGEX = re.compile(r"[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]")


def normalize_font_id(font_name: str | None) -> str:
    """Resolve user-supplied font names or embedded PDF font names to a registry key or builtin."""
    if not font_name:
        return "noto-sans"
    low = font_name.strip().lower()
    if low in FONTS_BY_ID:
        return low
    if "noto" not in low:
        if ("helv" in low or "arial" in low or "calibri" in low or "liberation" in low) and "bold" in low:
            return "hebo"
        alias_map = {
            "helv": "helv",
            "helvetica": "helv",
            "arial": "helv",
            "calibri": "helv",
            "hebo": "hebo",
            "times": "times",
            "tiro": "times",
            "cour": "cour",
            "courier": "cour",
        }
        for key, target in alias_map.items():
            if key == low or key in low:
                return target

    keyword_checks = (
        ("devanagari", "noto-sans-devanagari"),
        ("kohinoor", "noto-sans-devanagari"),
        ("bengali", "noto-sans-bengali"),
        ("gujarati", "noto-sans-gujarati"),
        ("gurmukhi", "noto-sans-gurmukhi"),
        ("tamil", "noto-sans-tamil"),
        ("telugu", "noto-sans-telugu"),
        ("kannada", "noto-sans-kannada"),
        ("malayalam", "noto-sans-malayalam"),
        ("arabic", "noto-sans-arabic"),
        ("urdu", "noto-sans-arabic"),
        ("hebrew", "noto-sans-hebrew"),
        ("thai", "noto-sans-thai"),
        ("notosanssc", "noto-sans-sc"),
        ("noto sans sc", "noto-sans-sc"),
        ("notosansjp", "noto-sans-jp"),
        ("noto sans jp", "noto-sans-jp"),
        ("notosanskr", "noto-sans-kr"),
        ("noto sans kr", "noto-sans-kr"),
        ("serif", "noto-serif"),
        ("mono", "noto-sans-mono"),
        ("noto-sans-bold", "noto-sans-bold"),
    )
    for kw, target in keyword_checks:
        if kw in low:
            return target
    if "bold" in low and "noto" in low:
        return "noto-sans-bold"
    return "noto-sans"


def get_font_file_path(font_id: str) -> Path | None:
    """Return the path to a bundled font file if registered and present on disk."""
    spec = FONTS_BY_ID.get(font_id)
    if not spec:
        return None
    path = FONTS_DIR / spec.filename
    return path if path.exists() else None


def normalize_language(target_language: str) -> LanguageSpec:
    """Resolve language code or name (e.g., 'hi' or 'Hindi') to its LanguageSpec."""
    key = (target_language or "").strip().lower()
    if key in _LANG_LOOKUP:
        return _LANG_LOOKUP[key]
    for spec in LANGUAGE_CATALOG:
        if key in spec.name.lower():
            return spec
    return _LANG_LOOKUP["en"]


def pick_font_for_language(target_language: str) -> str:
    """Return the bundled Noto font_id best suited for the target language."""
    return normalize_language(target_language).font_id


def is_rtl_language(target_language: str) -> bool:
    """Return True if the target language uses right-to-left script (Arabic/Urdu/Hebrew)."""
    return normalize_language(target_language).rtl


def contains_rtl_script(text: str) -> bool:
    """Detect Arabic or Hebrew characters in text."""
    return bool(_RTL_REGEX.search(text or ""))


def detect_script_font_for_text(text: str, preferred_font: str = "noto-sans") -> str:
    """Auto-pick an appropriate bundled script font if text uses non-Latin characters."""
    if not text:
        return preferred_font
    for pattern, font_id in _SCRIPT_PATTERNS:
        if pattern.search(text):
            return font_id
    return preferred_font


def list_available_fonts() -> list[dict[str, Any]]:
    """List bundled Noto fonts with availability status for `/fonts` API and frontend selector."""
    items: list[dict[str, Any]] = []
    for spec in FONT_REGISTRY:
        path = FONTS_DIR / spec.filename
        items.append(
            {
                "id": spec.font_id,
                "label": spec.label,
                "family": spec.family_name,
                "css_family": spec.css_family,
                "category": spec.category,
                "scripts": list(spec.scripts),
                "rtl": spec.rtl,
                "sample_text": spec.sample_text,
                "available": path.exists(),
                "file_url": f"/api/fonts/{spec.font_id}/file",
            }
        )
    return items


def list_supported_languages() -> list[dict[str, Any]]:
    """Return supported translation languages mapped to target Noto fonts and directionality."""
    return [
        {
            "code": lang.code,
            "name": lang.name,
            "native_name": lang.native_name,
            "font_id": lang.font_id,
            "rtl": lang.rtl,
        }
        for lang in LANGUAGE_CATALOG
    ]


def build_htmlbox_font_css() -> str:
    """Build @font-face rules for PyMuPDF `insert_htmlbox(..., archive=Archive(FONTS_DIR))`."""
    rules: list[str] = []
    for spec in FONT_REGISTRY:
        if (FONTS_DIR / spec.filename).exists():
            rules.append(
                f"@font-face {{ font-family: '{spec.css_family}'; src: url('{spec.filename}'); }}"
            )
    return "\n".join(rules)
