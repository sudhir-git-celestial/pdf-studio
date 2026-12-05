# PDF Studio — Architecture

> **Status:** Initial architecture & skeleton only. No application code has been written yet.

PDF Studio is a general-purpose, browser-based PDF editor designed for everyday documents such as resumes, forms, invoices, and notes.

---

## 1. Tech Stack & Licensing

| Layer | Technology |
| --- | --- |
| **Backend** | FastAPI, PyMuPDF (`fitz`), Tesseract OCR |
| **Frontend** | React, Vite, TypeScript, Material UI (MUI), Zustand, TanStack Query, PDF.js |
| **Web Capabilities** | Progressive Web App (PWA) |
| **Deployment** | Docker configured for Hugging Face Spaces on port `7860` |
| **License** | AGPL-3.0 |

---

## 2. Repository Structure

```text
pdf-editor/
├── ARCHITECTURE.md
├── Dockerfile              # Multi-stage build exposing port 7860 for Hugging Face Spaces
├── README.md               # Project documentation, setup, and usage
├── LICENSE                 # AGPL-3.0 license text
├── backend/
│   ├── main.py             # FastAPI application entrypoint, middleware, lifecycle cleanup
│   ├── routers/            # FastAPI route handlers (upload, edit operations, download, health)
│   ├── services/
│   │   ├── pdf_ops.py      # Core PyMuPDF (fitz) PDF manipulation & versioning helpers
│   │   └── ocr.py          # Tesseract OCR integration
│   ├── fonts/              # Bundled fonts (Noto Sans, Noto Sans Devanagari)
│   └── tests/              # Automated backend tests (pytest for pdf_ops & services)
├── e2e/
│   ├── make_fixtures.py    # Script to generate synthetic test PDFs via PyMuPDF / reportlab
│   ├── fixtures/           # Generated test PDFs (small, large, scanned, form, hindi, table, fake)
│   └── ...                 # Playwright E2E test suite (Python or TypeScript)
└── frontend/               # React + Vite + TypeScript + MUI + PWA client application
```

---

## 3. API Conventions

All endpoints return structured JSON responses (except binary file downloads) and identify stored PDF revisions by UUID.

### Core Endpoints
- `POST /upload` — Validates and ingests a PDF file, stores it under a generated UUID, and returns its initial `file_id` (and document metadata such as page count).
- `POST /edit/{op}` — Applies a named PDF operation `{op}` to a referenced file UUID, writes the resulting PDF as a **new version** with a new UUID, and returns the new `file_id` and updated metadata.
- `GET /download/{id}` — Streams the PDF associated with UUID `id` as a downloadable file (`application/pdf`).

### Identifiers & Errors
- **UUID per file:** Every uploaded file and every edited output receives a unique UUID v4 identifier.
- **JSON errors:** All `4xx`/`5xx` errors return consistent JSON payloads (e.g., `{"error": {"code": "...", "message": "..."}}`), never raw stack traces or file contents.

---

## 4. File Handling, Security & Privacy

- **Temporary Storage:** Files are written only to an isolated temporary directory on disk using UUID filenames (original client filenames are never used as storage paths).
- **Auto-Deletion:** A background cleanup mechanism automatically deletes stored files and associated version artifacts **30 minutes** after creation/last access.
- **Size Limit:** Maximum upload size is **15 MB** (enforced before full processing).
- **Real PDF Validation:** Every uploaded file must pass both:
  1. **Magic bytes check** (`%PDF-` header), and
  2. **Structural parse** via `fitz.open(...)` to confirm it is a valid, readable PDF.
- **CORS:** Explicitly configured CORS policy restricting allowed origins/methods/headers as appropriate for the deployment environment.
- **Rate Limiting:** Request rate limiting applied to upload, edit, OCR, and download endpoints to prevent abuse and resource exhaustion.
- **Zero Content Logging:** Never log PDF contents, extracted text, form field values, or raw uploaded bytes. Logs may contain only non-sensitive operational metadata (e.g., status codes, operation names, latencies, anonymized UUIDs).

---

## 5. Versioning & Undo/Redo Model

- **Immutable Revisions:** Edits never overwrite an existing file version in place. Every `POST /edit/{op}` call produces a **new version** backed by its own UUID.
- **Undo / Redo Stack:** The frontend maintains a version history stack of file UUIDs (via Zustand), allowing instant **Undo** and **Redo** navigation across prior versions without recomputing previous edits, while TanStack Query caches fetched pages/metadata per UUID.

---

## 6. Fonts & Multilingual Support

- **Bundled Fonts (`backend/fonts/`):**
  - `Noto Sans` (default Latin/general fallback)
  - `Noto Sans Devanagari` (bundled fallback for Hindi / Devanagari script)
- **Fallback Behavior:** When rendering or inserting text containing Hindi/Devanagari characters, `pdf_ops.py` automatically falls back to `Noto Sans Devanagari` so characters embed and render cleanly without missing-glyph boxes.

---

## 7. UI Layout & Interaction Design

### Initial & Workspace Views
1. **Landing Upload Screen:** Shown exclusively on initial load until a PDF is opened (drag-and-drop / file picker). No cluttered workspace chrome is shown before a document is loaded.
2. **Editor Workspace (after PDF load):**
   - **Top Bar:** `Upload new`, `Undo` / `Redo`, `Download`, `Theme` (light/dark toggle), and `Help`.
   - **Left Sidebar:** Page thumbnails for quick navigation and page-level actions.
   - **Center Area:** Interactive PDF canvas powered by PDF.js.
   - **Right Panel:** Contextual tool options panel on desktop; converts to a **bottom sheet on mobile** viewports.

### Tool Tabs
The editor organizes tools under the following tabs:
- `View`
- `Text`
- `Images`
- `Pages`
- `Annotate`
- `Forms`
- `Links`
- `Security`
- `Optimize`
- `OCR`
- `More`

> **Incremental Rollout:** Any tab or feature not yet implemented in a given phase must display a clear `"coming soon"` state rather than broken or stubbed controls.

### Discovery & Shortcuts
- **Command Palette (`Ctrl+K`):** Quick-action palette for searching and triggering tools, navigation, and workspace commands.
- **Contextual Suggestions:** Lightweight, non-intrusive hints/actions tailored to the active document or selection (e.g., suggesting OCR when a scanned page with no text layer is detected).

---

## 8. Smoothness, Performance & Accessibility Rules

- **Lazy / Virtualized Rendering:** Only render visible pages (plus a small buffer) in the canvas and thumbnail rail.
- **Progressive Sharpness:** Render a fast low-resolution placeholder first, then swap in the sharp high-DPI PDF.js canvas render.
- **Optimistic UI:** Reflect immediate visual state changes in the client while backend operations complete, rolling back cleanly with feedback on error.
- **Debounced Calls:** Debounce rapid slider, zoom, text, or property inputs before dispatching backend edit requests or re-renders.
- **Skeleton Loaders:** Show skeleton placeholders while thumbnails, panels, or pages are loading.
- **Motion:** Keep UI transitions crisp at **150–200 ms**.
- **Navigation & Gestures:** Support pinch-to-zoom on touch/trackpad devices and comprehensive keyboard shortcuts.
- **Feedback:** Use non-blocking **toasts** for status/errors and **progress bars** for uploads, OCR, and multi-step operations.
- **Responsive & Themeable:** **Mobile-first** layout with **dark/light** theme support.
- **Accessibility:** Semantic landmarks, ARIA labels, full keyboard navigability, visible focus states, and sufficient color contrast.

---

## 9. Product Rules & Unsupported Scope

### Intended Use & Ethical Guardrails
- **General-purpose tool only:** Designed for resumes, forms, invoices, study/meeting notes, and similar everyday PDFs.
- **No forgery-oriented tooling:** No feature shall be designed or added to alter government, academic, or institutional documents.
- **Mandatory Footer:** The application UI must persistently display the notice:
  > *"Do not use this tool to alter official documents such as marksheets, IDs, or tickets. Forgery is illegal."*

### Explicitly Not Supported
- **Word-style reflow:** Arbitrary paragraph reflow across pages like a word processor is not supported.
- **Certificate digital signatures:** Cryptographic PKI / X.509 certificate signing is not supported.
- **Direct text editing in scanned PDFs without OCR:** Scanned/rasterized PDFs cannot have underlying text edited directly unless OCR is run first.

---

## 10. Testing

### Backend Unit & Service Tests
- **Framework:** `pytest` in `backend/tests/`
- **Scope:** Unit and integration tests for `services/pdf_ops.py` (and supporting services such as validation, versioning, font fallback, and cleanup).

### End-to-End (E2E) Tests
- **Framework:** Playwright (Python or TypeScript) in `/e2e`
- **Target:** Executed against the **real running application** (both FastAPI backend and Vite/built frontend), not mocked APIs.
- **Browser & Viewports:** Runs **headless in Chromium** across two required viewports:
  - **Mobile:** `390x844`
  - **Desktop:** `1280x800`

### Synthetic Test Fixtures (`/e2e/fixtures`)
All fixtures are generated programmatically by `/e2e/make_fixtures.py` using PyMuPDF (`fitz`) and/or `reportlab` so no external or copyrighted files are required:
- `small.pdf` — 3-page standard PDF
- `large.pdf` — >15 MB PDF (for testing upload size limit rejection)
- `scanned.pdf` — Image-only PDF with no text layer (for testing OCR & scanned-PDF handling)
- `form.pdf` — Fillable AcroForm PDF
- `hindi.pdf` — PDF containing Devanagari (Hindi) text
- `table.pdf` — PDF containing structured tabular content
- `fake.pdf` — Plain `.txt` file renamed to `.pdf` (for testing magic-bytes + `fitz.open` validation rejection)

### Testing Rules per Phase
- Every implementation phase **must** add Playwright E2E tests covering its new/updated features (alongside `pytest` tests for `pdf_ops`).
- Run the **full suite** (`pytest` + Playwright across both `390x844` and `1280x800`).
- Configure Playwright to **save screenshots of any failures**.
- All failures must be investigated and **fixed before stopping**.

---

## 11. Development Phase Rules

Every implementation phase **must** follow this sequence:
1. **Plan first** — Write and align on the phase plan before modifying code.
2. **Write tests for `pdf_ops` & E2E** — Add/update `pytest` tests in `backend/tests/` for `services/pdf_ops.py` and Playwright E2E tests in `/e2e` for the phase's features.
3. **Update `README.md`** — Keep setup, features, endpoints, and usage instructions in sync with implemented functionality.
4. **Run app & full test suite to verify** — Start the real app (backend + frontend), run the full `pytest` + Playwright suite (headless Chromium at `390x844` and `1280x800`), capture failure screenshots if any occur, and fix all failures before continuing.
5. **Stop and wait for approval** — Present verification results and wait for explicit user approval before advancing to the next phase.
