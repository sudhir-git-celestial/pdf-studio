---
title: PDF Studio
emoji: 📄
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 7860
pinned: false
license: agpl-3.0
---

# PDF Studio

A general-purpose, browser-based PDF editor built for everyday documents such as resumes, forms, invoices, and notes.

> *"Do not use this tool to alter official documents such as marksheets, IDs, or tickets. Forgery is illegal."*

---

## Implemented Features (All Phases Complete)

### Backend (`FastAPI` + `PyMuPDF` + `Tesseract`)
- **Upload & Validation (`POST /upload`, `POST /upload_asset`, `POST /upload_raw_asset`):**
  - Accepts `.pdf`, `.xps`, `.epub`, `.cbz`, and raster images (`.png`, `.jpg`, `.jpeg`, `.webp`, `.bmp`, `.tif`, `.tiff`, `.gif`), converting non-PDF formats into PDF.
  - Enforces a **15 MB** maximum upload size (`413 FILE_TOO_LARGE`).
  - Validates real PDFs via `%PDF-` magic bytes and `fitz.open` structural parsing.
- **Immutable Version Store & Auto-Cleanup:**
  - Stores every uploaded file, image/file asset, and edited output under a unique **UUID v4** filename in an isolated temporary directory.
  - Background task deletes files **30 minutes** after last access.
- **Bundled Fonts (`backend/fonts/` & `services/fonts.py`):**
  - Bundles Noto Sans (Latin/Cyrillic/Greek), Noto Serif, Noto Sans Mono, Noto Sans Devanagari, Bengali, Gujarati, Gurmukhi, Tamil, Telugu, Kannada, Malayalam, Arabic (Urdu/Arabic RTL), Hebrew (RTL), Thai, and compact CJK subsets (SC/JP/KR).
  - `GET /fonts` lists all available fonts/languages and `GET /fonts/{font_id}/file` serves font files for live Text tab previews.
- **AI Translate & Chat Assistant (`services/ai.py`, `services/translate.py`, `services/chat.py`):**
  - Backend-only Google Gemini (`google-genai` SDK) via `AIProvider` interface + `FakeProvider` for offline automated testing.
  - `GET /ai/status`, `POST /ai/translate/preview`, `POST /ai/translate/start` (background job, max 20 pages, retry with backoff, dedicated rate limit), `GET /ai/translate/jobs/{job_id}`, `POST /ai/translate/jobs/{job_id}/cancel`.
  - `POST /ai/chat` (SSE streaming chat with long-PDF retrieval, page reference links, multilingual answers, prompt-injection isolation, and confirmation-gated whitelisted tool calling).
  - Translate modes: `replace`, `copy`, and `bilingual` (original + translation below) rendered via PyMuPDF `insert_htmlbox` / `insert_textbox` with target-script Noto fonts, auto-fit scaling, and RTL support.
- **Page Operations (`POST /edit/{op}`):**
  - `add_blank`, `delete`, `duplicate`, `reorder`, `rotate`, `crop`, `merge`, `split`, `insert`
  - **Pages Extras:** `page_numbers`, `header_footer`, `bates_stamp`, `page_labels` (`GET /files/{id}/page_labels`), and `nup` (2-up/4-up/6-up).
- **Text Operations:**
  - `POST /edit/search_replace` — redacts matches and re-inserts replacement text matching original font, size, and color.
  - `GET /files/{id}/text_blocks` & `POST /edit/edit_text_block` — click-to-edit existing text blocks.
  - `POST /edit/add_textbox` — add styled textboxes (font, size, color, alignment, Hindi/Devanagari fallback).
  - `GET /files/{id}/extract_text?format=plain|blocks|words|html|json` — text extraction.
  - `GET /files/{id}/tables` & `GET /files/{id}/tables/export?format=csv|xlsx` — table detection via `find_tables()` with CSV and Excel `.xlsx` export.
- **Image Operations:**
  - `POST /edit/insert_image`, `POST /edit/replace_image`, `POST /edit/delete_image`
  - `GET /files/{id}/images`, `GET /files/{id}/images/{xref}/preview`, `GET /files/{id}/images/extract` (ZIP of all embedded images)
  - `GET /files/{id}/export_images?format=png|jpg&dpi=150&grayscale=false&pages=...` — render pages to PNG/JPG with DPI & grayscale options.
- **Image Editor Tab (`/image/*` + React Konva Canvas):**
  - `POST /image/upload` — validates JPG, PNG, and WebP images (magic bytes + Pillow decode, max **5 MB**, max **4000 px**), strips EXIF payloads, stores under UUID with session ownership & 30-min auto-delete.
  - `POST /image/{id}/ocr` & `GET /image/{id}/extract_text` — worker-isolated Tesseract (`eng+hin`) text box detection with color & script estimation.
  - `POST /image/edit/replace_text` — OpenCV `INPAINT_TELEA` text removal + Pillow rendering using bundled Noto fonts with auto-fit size, sampled color, alignment, and RTL support.
  - `POST /image/edit/layers` — composites draggable/resizable/rotatable text layers (bold, italic, outline, shadow, RTL), shapes, arrows, and stickers.
  - `POST /image/edit/{crop|rotate|flip|resize|adjust|filter|region_effect|remove_bg}` — crop, rotate/flip, resize, brightness/contrast/saturation, filters, blur/pixelate region, and optional lazy-loaded `rembg` background removal (`<= 2048px`).
  - `POST /image/{id}/translate/preview` & `/apply` — prompt-injection-safe Gemini image text translation with preview.
  - `GET /image/{id}/download_url` & `/image/download/{id}` — signed PNG/JPG/WebP export; `POST /image/{id}/to_pdf` converts directly to an editable PDF in the PDF Editor.
- **Image Tools Workspace (`/api/image-tools/*`, Part A — Offline & AI-Free):**
  - `POST /api/image-tools/upload` — multi-file ingestion with magic-byte verification (`JPG/JPEG, PNG, WebP, BMP, TIFF, GIF, HEIC/HEIF via pillow-heif, AVIF, ICO`), decompression-bomb protection (`PDF_STUDIO_MAX_IMAGE_TOOLS_PIXELS=50000000`, `PDF_STUDIO_MAX_IMAGE_TOOLS_BYTES=26214400`), automatic EXIF orientation + GPS stripping, CMYK/16-bit/palette/alpha handling, and animated GIF/WebP frame-0 extraction (or keep-animation).
  - **Compress / Size Reducer (`compress_to_target`):** hit any target `under X` or `between MIN and MAX` (`5 KB`–`20 MB`) via quality binary search, dimension scaling (Lanczos down to 32 px hard floor), PNG palette quantization / `pyoxipng` lossless optimization, opt-in COM/metadata padding (`pad_to_min`), SSIM/PSNR quality metrics, blur warning (`<30%` scale or `SSIM < 0.85`), and Before/After comparison slider.
  - **Resize / Crop:** interactive `react-image-crop` box (free, `1:1`, `4:3`, `3:2`, `16:9`, `3:4`, `9:16`, Passport `35×45 mm`), exact `(x, y, w, h)` pixel inputs, arrow-key nudge, rotate (`90°`/straighten), flip, exact/percent/longest/shortest resize with `contain`/`cover`/`stretch`, social/exam presets + custom JSON presets, resampling selector + upscale warning, DPI setting, and combined resize + target-KB export.
  - `POST /api/image-tools/preview`, `POST /api/image-tools/process`, `GET /api/image-tools/download/{id}`, `DELETE /api/image-tools/file/{id}`, `POST /api/image-tools/to_pdf`, and `POST /api/image-tools/to_image_studio` (`Part B` Convert/Batch endpoints currently return `501 COMING_SOON`).
- **Photo Studio Workspace (`/api/photo-studio/*`, Complete Parts A, B & C — 100% Local Offline Photo & AI Models):**
  - **Model Registry & Hardware Panel (`GET /api/photo-studio/info`, `POST /models/{id}/download`, `POST /hardware/free-memory`):** auto-detects CUDA / Apple MPS / CoreML / CPU (`onnxruntime` + optional PyTorch / `realesrgan-ncnn-vulkan`), downloads pinned models into `/models/` with SHA-256 verification and explicit license disclosure ([LICENSES-MODELS.md](./LICENSES-MODELS.md)), lazy-loads sessions, and auto-unloads when idle.
  - **Queued Worker & Safe Tiling:** executes heavy ops sequentially 1-at-a-time with progress/cancel (`POST /jobs/apply`, `GET /job/{id}`, `POST /job/{id}/cancel`), overlapping tile processing, and automatic OOM fallback to smaller tiles and CPU.
  - **Enhance Tab:** Real-ESRGAN 2×/4× upscaling (max `8000 px` configurable, film-grain match), NLMeans denoise, deblur/sharpen, low-light recovery, dehaze, CLAHE auto tone, white balance, exposure, shadows/highlights, vibrance, and upfront time estimates.
  - **Background & Magic Eraser Tab:** ISNet / BiRefNet background removal with feather/edge-shift/hair/halo cleanup, Konva add/remove brush mask strokes, Transparent / Solid / Gradient / Custom Image / Portrait Bokeh replacements, LaMa Magic Eraser object removal + `"Suggest small distractions"`, background-only enhance, undoable version history, and PNG/JPG/WebP/PDF/Studio/Image Tools handoffs.
  - **Face & Retouch Tabs + Auto Enhance:**
    - `POST /api/photo-studio/face/detect` — spatial-only face & eye/mouth/chin landmark detection (OpenCV cascades + MediaPipe, zero recognition/ID matching).
    - **Face HD & Polish (`mode="face"`):** CodeFormer (fidelity slider `0–1` with Non-Commercial license warning) or GFPGAN v1.4 restore with LAB color/lighting match, feathered elliptical paste-back preserving outside pixels, Natural vs Stronger mode (`"AI may add details that were not in the original photo"`), optional background 2× upscale, per-face before/after compare, headshot auto-crop (`square`, `4:5`, `profile`/`linkedin` with eye-leveling), and red-eye / eye brighten / teeth whiten / under-eye softening inside landmark masks only.
    - **Natural Retouch (`mode="retouch"`):** `Natural` / `Clean` / `Studio` frequency-separation skin smoothing, tone even-out, shine reduction, soft portrait light, and shadow fill strictly inside skin masks with zero geometric face reshaping.
    - **One-Click Auto Enhance (`mode="auto_enhance"`):** individually toggleable `denoise -> face restore -> upscale -> tone -> sharpen` pipeline.
  - **Passport & Print (`mode="passport"`, `POST /passport/crop`, `POST /passport/sheet`, `POST /passport/download-target`):** India `35×45 mm` (`413×531 px`), India/US `2×2 in` (`600×600`), Schengen, Aadhaar/PAN, Exam Form (`200×230 px`), custom mm/px at configurable DPI, white/light-blue studio backdrops, compliance guide warnings, `4×6` / `A4` N-copy cut-line print sheets (JPG/PNG/PDF), and portal target-KB export (`compress_to_target`).
  - **Privacy & EXIF (`mode="privacy"`, `POST /privacy/exif/inspect`, `POST /privacy/exif/clean`):** auto blur/pixelate/cover all or selected faces, brush region redaction + license plate detection, and EXIF inspection + remove-all or selective (`strip_gps`, `strip_device`, `strip_time`, `strip_other`) cleaning.
  - **Restore (`mode="restore"`, `POST /restore/scratches/detect`):** automatic & manual brush scratch/crease repair via LaMa, fade/contrast defade, crooked scan deskew & border crop, DDColor B&W colorization (`"Colors are AI guesses and may not match historical reality."`), and CodeFormer old-portrait face restore.
  - **Creative (`mode="creative"`, `POST /creative/collage`):** film/tone presets (`Natural`, `Warm`, `Cool`, `B&W`, `Film`, `Vivid`), vignette, grain, split-tone, `.cube` 3D LUT import, classical OpenCV artistic styles (`Sketch`, `Pencil`, `Cartoon`, `Oil Paint`), frames/watermarks, Image Studio handoff for text/stickers, and multi-photo JPG/PDF collage contact sheets.
  - **Batch (`POST /batch`, `GET /batch/{id}`, `POST /batch/{id}/cancel`, `GET /batch/{id}/download-zip`):** apply ordered processing chains sequentially (1 photo at a time, up to 50 photos) with per-file fault isolation, progress/cancel, local chain presets, and ZIP export.
- **Annotations & Watermarks:**
  - `GET /files/{id}/annotations`, `POST /edit/add_annotation`, `POST /edit/update_annotation`, `POST /edit/delete_annotation`: highlight, underline, squiggly, strikeout, sticky note, FreeText, stamp, caret, line, arrow, rectangle, circle, polygon, polyline, freehand ink, and file attachment with color & opacity.
  - `POST /edit/watermark_text` and `POST /edit/watermark_image`.
- **Forms (`AcroForm`):**
  - `GET /files/{id}/forms` — detect text, checkbox, radio, combobox (dropdown), and listbox fields (with live badge count in UI).
  - `POST /edit/fill_form`, `POST /edit/add_form_field`, `POST /edit/flatten_forms`.
- **Links & Bookmarks/TOC:**
  - `GET /files/{id}/links`, `POST /edit/add_link`, `POST /edit/update_link`, `POST /edit/delete_link` (external URL or internal page jump).
  - `GET /files/{id}/toc` & `POST /edit/set_toc` — bookmarks / Table of Contents editor.
- **Security:**
  - `POST /edit/encrypt` (AES-256 + print/copy/modify/annotate permissions), `POST /edit/decrypt` (remove password).
  - `POST /edit/redact` (permanent text/region redaction), `POST /edit/scrub` (strip hidden data/metadata/XMP/thumbnails).
  - `GET /files/{id}/metadata` & `POST /edit/set_metadata` (standard metadata + XMP XML editor).
- **Optimize:**
  - `POST /edit/compress` (`garbage=4`, deflate, `ez_save`, font subsetting, content cleaning, optional embedded file removal) returning before/after size statistics.
- **OCR (`Tesseract`):**
  - `GET /ocr/status`, `POST /ocr/start`, `GET /ocr/jobs/{job_id}` — background OCR job with progress bar, English/Hindi/English+Hindi (`eng`, `hin`, `eng+hin`), Searchable PDF (`pdfocr_tobytes`) or Text Only, page range (max 30 pages), 200–300 DPI, timeout handling, and startup Tesseract check log.
- **More:**
  - `GET /files/{id}/embedded`, `POST /edit/add_embedded_file`, `GET /files/{id}/embedded/{name}`
  - `GET /files/{id}/layers` & `POST /edit/toggle_layer` (OCG layers)
  - `POST /convert/markup` (HTML / Markdown to PDF)
  - `POST /compare` (page-wise text diff between two PDFs)
- **Security Hardening (Phase 7):**
  - Upload limits (`15 MB`, max `300` pages, max `14,400 pt` page dimensions, decompression-bomb render pixel guard, automatic stripping of PDF JavaScript / `/OpenAction` / `/AA` / `/Launch` active content, path-traversal filename sanitization).
  - Isolated spawned worker process (`ProcessPoolExecutor`) with timeout for heavy OCR rendering.
  - Unguessable `{uuid4}.{token}` IDs bound to signed anonymous `HttpOnly`, `SameSite=Lax` session cookies + double-submit `X-CSRF-Token` validation, short-lived HMAC-signed download URLs (`GET /files/{id}/download_url`), and instant **"Delete Now"** (`POST /files/delete_all`).
  - Security headers (`CSP`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, conditional `HSTS`), non-wildcard CORS, per-IP/per-session rate limits & daily AI quota, concurrency caps, optional Cloudflare Turnstile (`PDF_STUDIO_TURNSTILE_ENABLED`), Privacy & Terms dialog, non-root `Dockerfile` (`USER 1000`), `.env.example`, Dependabot, and CI secret scanning (`gitleaks`) + `pip-audit`/`npm audit`.
- **Download & Metadata (`GET /download/{id}`, `GET /files/{id}/info`, `GET /health`):**
  - Streams PDFs cleanly (`attachment` or `?inline=true`).
  - Structured JSON errors (`{"error": {"code", "message"}}`), CORS policy, IP sliding-window rate limiting, and zero file-content logging.

### Frontend (`React` + `Vite` + `TypeScript` + `MUI` + `PDF.js` + `PWA`)
- **Landing Upload Screen:** Shown exclusively until a document is loaded; drag-and-drop & file picker with upload progress bar.
- **Editor Workspace:**
  - Top bar: unified responsive switcher (`PDF Editor`, `Image Studio`, `Image Tools`), `Upload new`, `Undo`, `Redo`, `Search`, `Ctrl+K`, `Delete Now`, `Download`, `Theme` (light/dark), `Help`.
  - **Image Tools Workspace:** Separate top-level utility accessible from the Top Bar icon, Landing screen card, or `Ctrl+K` (`Compress` & `Resize / Crop` active in Part A; `Convert` & `Batch` marked Coming Soon for Part B) with Before/After slider, mobile bottom bar, `Open in Image Studio`, `Send to PDF Editor`, and `Delete Now`.
  - **Photo Studio Workspace:** Separate top-level utility (`Ctrl+K`, Top Bar tab, Landing card) with all 9 active tabs (`Enhance`, `Background`, `Face`, `Retouch`, `Passport & Print`, `Privacy`, `Restore`, `Creative`, `Batch`), Hardware & Models panel, Version History, Before/After slider, Konva mask brush canvas, EXIF cleaner, DDColor B&W colorize, `.cube` LUTs, printable passport sheets, and sequential batch ZIP export.
  - Left thumbnail rail (drawer on mobile) with lazy rendering and drag-and-drop / arrow page reordering.
  - Center PDF.js canvas with lazy/virtualized rendering, low-res placeholder to sharp high-DPI render, Zoom, Fit Width, Fit Page, Rotate View, pinch-to-zoom, clickable text-block overlays, draggable/resizable image placement, and freehand Ink drawing.
  - Multi-page **Text Search** highlighting all matches on canvas with a clickable page-wise match list.
  - Right options panel (bottom sheet on mobile `390x844`) with all 12 tabs active (`View`, `Text`, `Images`, `Pages`, `Annotate`, `Forms`, `Links`, `Security`, `Optimize`, `OCR`, `Translate`, `More`) plus a mobile bottom navigation bar (`Pages`, `Tools`, `Search`, `Chat`).
  - Floating **AI Chat Assistant** button (bottom-right) opening a side panel on desktop or full bottom sheet on mobile with SSE streaming, clickable `[Page N]` links, quick-action chips, confirmation cards before edits, and `Ctrl+K` integration.
  - `Ctrl+K` command palette & contextual `"Run OCR?"` (scanned PDFs) and `"Compress?"` (large PDFs) suggestions.
  - **Feature Guide (`Help` button or `Ctrl+K` → "Open Feature Guide"):** Searchable catalog covering every tool with a one-line explanation and concrete example.
  - **Installable PWA:** Web App Manifest (`manifest.webmanifest`), app icons (`192x192`, `512x512`, `apple-touch-icon`), and Workbox service worker caching the app shell while keeping API calls network-only.
  - **Performance & Reliability:** Lazy-loaded tab panels (`React.lazy` + `Suspense`), memoized PDF page/thumbnail items, code-split vendor chunks (`react`, `mui`, `pdfjs`), and React `ErrorBoundary` fallback.

---

## Local Development

### 0. Install Tesseract OCR (Required for OCR Tab)
- **macOS (Homebrew):**
  ```bash
  brew install tesseract
  # Optional Hindi traineddata if not using tesseract-lang:
  curl -fL "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/hin.traineddata" -o /opt/homebrew/share/tessdata/hin.traineddata
  export TESSDATA_PREFIX=/opt/homebrew/share/tessdata
  ```
- **Ubuntu / Debian:**
  ```bash
  sudo apt-get update && sudo apt-get install -y tesseract-ocr tesseract-ocr-eng tesseract-ocr-hin
  export TESSDATA_PREFIX=/usr/share/tesseract-ocr/5/tessdata
  ```

### 1. Backend
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
export GEMINI_API_KEY="your-google-gemini-api-key"   # Optional: required only for AI Translate tab
export GEMINI_MODEL="gemini-2.5-flash"             # Optional: defaults to gemini-2.5-flash
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```
If `GEMINI_API_KEY` is omitted, the Translate tab cleanly shows `"AI not configured"` while every other PDF Studio feature continues working normally.

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
Open `http://127.0.0.1:5173`. Vite proxies all `/api/*` requests cleanly to `http://127.0.0.1:8000`.

### 3. Docker & Hugging Face Spaces (Single Container on Port `7860`)
The root `Dockerfile` builds `frontend/dist` (`VITE_API_URL=""`), installs `tesseract-ocr` (`eng` + `hin`), `libgl1`, `libglib2.0-0`, Noto fonts, runs `uvicorn backend.main:app --host 0.0.0.0 --port 7860` as non-root UID `1000`, serves `/api/*` + `/assets/*` + SPA fallback, and enforces `SESSION_SECRET` at startup:
```bash
docker build -t pdf-studio .
docker run -p 7860:7860 \
  -e SESSION_SECRET="replace-with-a-64-char-random-hex-secret" \
  pdf-studio
```
See the full step-by-step Hugging Face Spaces guide in [**DEPLOY.md**](./DEPLOY.md) (covering Space creation, Secrets/Variables, GitHub Action sync, HTTPS cookies vs iframe embedding, and troubleshooting).

### 4. Separate Frontend on Vercel (`VITE_API_URL` + CORS)
If you host the backend separately (e.g., Docker on HF Spaces / Render / Fly.io) and deploy `frontend/` on **Vercel**:
1. In Vercel Project Settings:
   - **Root Directory:** `frontend`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **Environment Variable:** `VITE_API_URL=https://your-backend-host.example.com` (no trailing slash)
2. On the backend server, include your Vercel origin in `PDF_STUDIO_CORS_ORIGINS`:
   ```bash
   export PDF_STUDIO_CORS_ORIGINS="https://your-app.vercel.app,http://localhost:5173"
   ```

---

## Testing

### Backend (`pytest`)
```bash
cd backend
.venv/bin/pytest -v
```

### Generate Synthetic E2E Fixtures
```bash
backend/.venv/bin/python e2e/make_fixtures.py
```

### End-to-End (`Playwright`, Headless Chromium at `1280x800` & `390x844`)
```bash
cd e2e
npm install
npx playwright install chromium
npx playwright test
```

---

## License & Source Code

Licensed under **AGPL-3.0**. See [LICENSE](./LICENSE). Under the GNU Affero General Public License v3.0, anyone running a modified version over a network and allowing users to interact with it remotely must make the corresponding source code available under AGPL-3.0 (also linked directly in the application footer).
