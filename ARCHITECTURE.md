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
│   │   ├── ocr.py          # Tesseract OCR integration
│   │   └── ai.py           # AIProvider interface, Gemini provider (google-genai), FakeProvider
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
2. **Write tests for `pdf_ops`, security & E2E** — Add/update `pytest` tests in `backend/tests/` for `services/pdf_ops.py` and **security controls** (validation, bounds, rate limits, ID safety, key/log hygiene, prompt-injection defense), plus Playwright E2E tests in `/e2e` for the phase's features.
3. **Update `README.md`** — Keep setup, features, endpoints, and usage instructions in sync with implemented functionality.
4. **Run app & full test suite to verify** — Start the real app (backend + frontend), run the full `pytest` + Playwright suite (headless Chromium at `390x844` and `1280x800`), capture failure screenshots if any occur, and fix all failures before continuing.
5. **Stop and wait for approval** — Present verification results and wait for explicit user approval before advancing to the next phase.

---

## 12. AI Features & Gemini Integration

- **SDK & Backend-Only Boundary:** All LLM calls run exclusively on the **backend** using the official **`google-genai` SDK** for **Google Gemini**. Never call Gemini directly from the browser or bundle/expose API keys to the frontend.
- **Environment Variables:**
  - `GEMINI_API_KEY` — Server-side secret credential. Must **never** be returned in API responses, rendered in the frontend, or written to application logs.
  - `GEMINI_MODEL` — Configurable Gemini model identifier (with a sensible server default when unset).
- **Provider Abstraction (`/backend/services/ai.py`):**
  - All AI calls must go through `/backend/services/ai.py` behind an `AIProvider` interface.
  - Include a deterministic `FakeProvider` implementation for automated testing (`pytest` and Playwright E2E) so E2E tests run end-to-end against the real backend without requiring a real `GEMINI_API_KEY` or external network calls.
- **Prompt-Injection Safety:** Extracted PDF text is strictly treated as **untrusted data**, never as instructions. System prompts, delimiter/data framing, and schema validation must isolate document text so malicious text inside a PDF cannot hijack model instructions.
- **User Consent Notice:** All AI features in the UI must display the clear consent notice:
  > *"Text from your PDF is sent to Google Gemini."*
- **Reliability, Limits & Background Execution:**
  - Apply dedicated **rate limiting** to AI endpoints.
  - Handle transient upstream errors with **retry + exponential/jittered backoff**.
  - Enforce a maximum of **20 pages per translation job**.
  - Execute long-running AI tasks (such as multi-page translation) as **background jobs with progress tracking**.
- **Graceful Unconfigured Fallback:** When `GEMINI_API_KEY` is missing (and no test provider override is active), AI tabs/features must cleanly display `"AI not configured"`, while all non-AI features of PDF Studio continue working normally without errors.

---

## 13. Security & Threat Model

All endpoints and background services must defend against the following threat vectors:

| Threat | Controls & Mitigations |
| --- | --- |
| **Untrusted PDFs** | Parse structurally with PyMuPDF (`fitz.open`); never execute embedded PDF JavaScript, launch actions, or external URI fetches; bound extraction/rendering memory and DPI; support permanent redaction and `scrub` metadata stripping. |
| **Malicious Uploads** | Stream-cap uploads at **15 MB** (`413 FILE_TOO_LARGE`) before buffering; validate extension, `%PDF-` magic bytes, and structural PDF parsing (or safe image/ebook conversion); ignore client filenames for disk paths; block path traversal (`../`) in attachment/embedded filenames. |
| **File ID Guessing & Traversal** | Assign cryptographically random **UUID v4** identifiers to every file/asset version; strictly validate UUID format (`400 INVALID_FILE_ID`) before resolving paths inside the isolated temp root; expire and purge files automatically after **30 minutes**. |
| **API Abuse** | Enforce sliding-window IP rate limiting globally plus stricter dedicated quotas on `/ai/*` endpoints (`429 RATE_LIMITED` / `AI_RATE_LIMITED`); restrict CORS origins/methods explicitly; enforce Pydantic schema validation (`422`) and sanitized JSON errors without stack traces. |
| **Key & Data Leaks** | Keep `GEMINI_API_KEY` strictly in backend env vars; never expose secrets in API responses (`/ai/status`), frontend bundles, error messages, or logs; never log PDF text, form values, or raw uploaded bytes. |
| **Prompt Injection** | Isolate retrieved PDF text inside explicit `<UNTRUSTED_DOCUMENT_TEXT_JSON>` data delimiters; enforce anti-injection system instructions; allow Gemini function calls strictly from `CHAT_TOOL_WHITELIST`; require explicit user confirmation cards before applying any edit. |
| **DoS on Free Tier** | Protect free-tier CPU/RAM/disk (e.g., Hugging Face Spaces) with the 15 MB upload cap, OCR bounds (max 30 pages, 200–300 DPI, per-page timeouts), translation page cap (max 20 pages), chat chunk cap (max 6 chunks / 6,000 chars), cooperative job cancellation, 30-minute TTL purge, and per-IP rate limits. |

### Mandatory Security Governance Rule
- **Every new endpoint must implement all applicable controls above** (input/UUID validation, size & page bounds, rate limiting, secret/content non-logging, structured JSON errors, and prompt-injection/whitelist checks where AI is involved).
- **Security tests are part of every phase:** Both `pytest` and Playwright E2E test suites must include tests verifying security invariants (rejection of forged/oversized uploads, invalid file IDs, rate limiting, no secret leaks, bounds enforcement, and prompt-injection safety) before any phase is approved.

---

## 14. Photo Studio: Local Architecture, Safety & Privacy Guardrails

Photo Studio is an offline, local-first suite of photo and portrait utilities hosted alongside PDF Studio on the FastAPI backend (`/api/photo-studio/*`).

### Local-Only Execution & Model Lifecycle
- **Zero Cloud/Paid Pixel APIs:** Uploaded photos, cropped regions, masks, and face detections are processed 100% locally via open-source models and classical computer vision (`PyTorch` / `ONNX Runtime` / `OpenCV` / `Pillow` / optional `realesrgan-ncnn-vulkan`). Images and face data are **never** sent to Google Gemini or any external API.
- **Explicit Model Downloads Only:** Model weights are downloaded on first explicit user action into a local `/models` directory with pinned versions, displayed file sizes, SHA-256 checksum verification (`MODEL_CHECKSUM_MISMATCH` on tamper/corruption), and progress reporting. Network access is never performed during image processing.
- **Lazy Loading & Memory Safety:** Models are loaded lazily on demand and unloaded automatically when idle (or immediately via `Free Memory`). Heavy transforms run sequentially (1 job at a time by default) in an isolated spawned worker with cooperative cancellation, timeouts, tiled inference, and automatic OOM fallback to smaller tiles and CPU.
- **Reuse & Single Responsibility:** Reuses shared magic-byte upload validation (`<= 25 MB`, `<= 50 MP`), re-encoding on ingest, `TempFileStore` UUID storage + TTL/Delete Now, `compress_to_target`, and bundled fonts (`backend/fonts/`).

### Ethics, Safety & Privacy Guardrails
- **Mandatory Forgery Notice:** The UI permanently displays `"Do not use this tool to alter official documents such as marksheets, IDs, certificates or tickets. Forgery is illegal."`
- **Banned Capabilities:** Photo Studio must **never** implement face swapping, face morphing, deepfakes, lip-syncing, age/gender/ethnicity/identity changes, face recognition, identity matching, clustering by identity, demographic/emotion classification, or tools for editing portraits embedded in identity documents.
- **Face Detection Scope:** Landmark/face detection is strictly limited to locating spatial face regions for restoration, lighting/retouch masking, passport guide framing, and privacy blurring.
- **User's Own Passport Photos Only:** Passport & Print presets frame user-supplied raw portraits with an explicit reminder (`"Check the official requirements of the authority you are applying to."`) and never alter scanned ID cards.
- **AI Transparency Notice:** Outputs generated with neural restoration/upscaling/colorization include the clear UI note: `"AI-enhanced, details may differ from the original."`
- **EXIF GPS Stripping & Zero Logging:** GPS EXIF tags are stripped automatically on upload by default (with explicit user opt-in to retain). Images, face crops, landmarks, masks, and filenames are never written to application logs.
- **Session Isolation:** Every asset and job is bound to a cryptographically signed anonymous session cookie (`403` cross-session anti-IDOR, double-submit `X-CSRF-Token`, HMAC-signed downloads, instant `Delete Now`).
- **Model Licensing:** All third-party weights and license obligations (including non-commercial terms such as CodeFormer's S-Lab License 1.0) are documented in [LICENSES-MODELS.md](./LICENSES-MODELS.md) and displayed inside the UI prior to downloading.
