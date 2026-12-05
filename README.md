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
- **Bundled Fonts (`backend/fonts/`):**
  - Bundles `Noto Sans` (`Regular`/`Bold`) and `Noto Sans Devanagari` (`Regular`/`Bold`) with automatic Hindi/Devanagari script fallback.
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
- **Download & Metadata (`GET /download/{id}`, `GET /files/{id}/info`, `GET /health`):**
  - Streams PDFs cleanly (`attachment` or `?inline=true`).
  - Structured JSON errors (`{"error": {"code", "message"}}`), CORS policy, IP sliding-window rate limiting, and zero file-content logging.

### Frontend (`React` + `Vite` + `TypeScript` + `MUI` + `PDF.js` + `PWA`)
- **Landing Upload Screen:** Shown exclusively until a document is loaded; drag-and-drop & file picker with upload progress bar.
- **Editor Workspace:**
  - Top bar: `Upload new`, `Undo`, `Redo`, `Search`, `Ctrl+K`, `Download`, `Theme` (light/dark), `Help`.
  - Left thumbnail rail (drawer on mobile) with lazy rendering and drag-and-drop / arrow page reordering.
  - Center PDF.js canvas with lazy/virtualized rendering, low-res placeholder to sharp high-DPI render, Zoom, Fit Width, Fit Page, Rotate View, pinch-to-zoom, clickable text-block overlays, draggable/resizable image placement, and freehand Ink drawing.
  - Multi-page **Text Search** highlighting all matches on canvas with a clickable page-wise match list.
  - Right options panel (bottom sheet on mobile `390x844`) with all 11 tabs active: `View`, `Text`, `Images`, `Pages`, `Annotate`, `Forms` (with field badge), `Links`, `Security`, `Optimize`, `OCR` (with accuracy warning banner), and `More`.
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
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
Open `http://127.0.0.1:5173`. Vite proxies API requests (`/upload`, `/edit`, `/download`, `/files`, `/health`) to `http://127.0.0.1:8000`.

### 3. Docker (Hugging Face Spaces, port `7860`)
The root `Dockerfile` builds the React/PWA frontend, bundles it into `backend/static`, installs `tesseract-ocr` (`eng` + `hin`) and Noto fonts, and serves both the API and built UI from FastAPI on port `7860`:
```bash
docker build -t pdf-studio .
docker run -p 7860:7860 pdf-studio
```
To deploy directly on **Hugging Face Spaces**:
1. Create a new **Docker** Space (Blank template).
2. Push this repository (`Dockerfile`, `backend/`, `frontend/`, `LICENSE`, `README.md`) to the Space repository.
3. Wait for the build to finish — HF Spaces routes traffic to exposed port `7860`, where FastAPI serves both the built PWA frontend and API routes.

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

## License

Licensed under **AGPL-3.0**. See [LICENSE](./LICENSE). Under the GNU Affero General Public License v3.0, anyone running a modified version over a network and allowing users to interact with it remotely must make the corresponding source code available under AGPL-3.0.
