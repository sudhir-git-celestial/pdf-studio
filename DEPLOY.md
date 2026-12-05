# Deploying PDF Studio to Hugging Face Spaces (Docker SDK)

This guide covers deploying **PDF Studio** as a single **Hugging Face Space** running FastAPI (port `7860`), serving both the `/api/*` backend and the compiled React PWA frontend from `frontend/dist`.

---

## 1. Prerequisites
- A Hugging Face account with a **Write** access token (`huggingface.co/settings/tokens`).
- Optional: A **Google Gemini API key** (if omitted, AI tabs cleanly show `"AI not configured"` while all PDF & Image tools still work).
- A cryptographically strong random **`SESSION_SECRET`** (at least 32+ random bytes, e.g. generated with `openssl rand -hex 32`).

---

## 2. Create the Hugging Face Space
1. Go to `https://huggingface.co/new-space`.
2. Enter **Space name** (e.g. `pdf-studio`).
3. Choose **License**: `agpl-3.0`.
4. Select **Space SDK**: **Docker** → **Blank**.
5. Set visibility to **Public** (note: under **AGPL-3.0**, source code must remain accessible to users interacting over the network).
6. Choose CPU hardware (works on **CPU basic - 2 vCPU / 16 GB RAM free tier**; heavy concurrency is capped globally at `2` jobs to protect RAM).

---

## 3. Configure Space Secrets & Variables
Open your Space → **Settings** → **Variables and secrets**:

### Secrets (Encrypted, Never Logged or Exposed)
| Name | Value | Required |
| --- | --- | --- |
| `SESSION_SECRET` | Random 64-hex secret from `openssl rand -hex 32` | **Yes** (app fails fast at startup if missing in production) |
| `GEMINI_API_KEY` | Your Google AI Studio Gemini API key | Optional |
| `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile secret key (if CAPTCHA enabled) | Optional |

### Variables (Non-Secret Configuration)
| Name | Recommended Value | Notes |
| --- | --- | --- |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Configurable Gemini model |
| `MAX_UPLOAD_MB` | `15` | Max PDF upload size in MB (Image Editor capped at 5 MB / 4000 px) |
| `ALLOWED_ORIGIN` | `https://<user>-pdf-studio.hf.space` | Comma-separated exact origins (never `*`) |

> **Direct URL vs. Iframe Cookies Notice:**  
> Session and CSRF cookies use `HttpOnly`, `SameSite=Lax`, and `Secure` (enabled automatically behind HF's `X-Forwarded-Proto: https` reverse proxy). Opening your Space directly at **`https://<user>-pdf-studio.hf.space`** works reliably in all browsers. Note that third-party cookie restrictions in strict browsers can block `Set-Cookie` inside an embedded Hugging Face `huggingface.co/spaces/...` **iframe**; advise users to click **"Open direct Space URL"** if iframe cookies are blocked.

---

## 4. Push the Repository (Manual Git or Automated GitHub Action)

### Option A: Manual Push with Hugging Face Token
```bash
# Never embed tokens inside tracked git config; supply once on push
git remote add hf https://huggingface.co/spaces/<HF_USERNAME>/<HF_SPACE>
git -c credential.helper='!f() { printf "username=hf\npassword=%s\n" "$HF_TOKEN"; }; f' \
  push --force hf main
```

### Option B: Automatic Sync via GitHub Actions (`.github/workflows/sync-to-hf.yml`)
1. In your GitHub repository → **Settings → Secrets and variables → Actions**:
   - Add **Secret**: `HF_TOKEN` (HF write token).
   - Add **Variables**: `HF_USERNAME` and `HF_SPACE` (e.g. `pdf-studio`).
2. Every push to `main` first runs **`.github/workflows/ci.yml`** (`gitleaks`, `pip-audit`, `pytest`, `npm audit`, `npm run build`, `docker build` + Tesseract `eng`/`hin` check).
3. Once `CI` succeeds on `main`, **`.github/workflows/sync-to-hf.yml`** pushes cleanly to Hugging Face without printing tokens.

---

## 5. Monitor Build Logs & Post-Deploy Checklist

Open the **Logs** tab on your Hugging Face Space (**Build** and **Container** logs) and confirm:
1. Build detected real `tessdata` path and verified `eng` and `hin`.
2. Container startup log shows (with zero secrets):
   - `tesseract=True langs=['eng', 'hin', ...]`
   - `fonts=19/19`
   - `ai_configured=True|False`
   - `tmp_writable=True`
   - `spa=True`
3. Run your post-deploy verification checklist:
   - `GET https://<user>-pdf-studio.hf.space/api/health` returns `200 {"status": "ok"}`.
   - Security response headers present (`CSP`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`).
   - Upload a PDF & refresh browser on a deep route (e.g. `/workspace/test`) → returns SPA HTML cleanly (not 404), while unknown `/api/unknown` returns JSON 404.
   - Run PDF OCR (`eng+hin`) & Image Editor Hindi text rendering.
   - Test Chat streaming (SSE) if `GEMINI_API_KEY` is configured (or confirm `"AI not configured"` UI when absent).
   - Verify **Delete Now** wipes files immediately.

---

## 6. Updating & Key-Leak Incident Response

### Routine Update Flow
Push commits to `main` → CI passes → `sync-to-hf.yml` triggers rebuild on HF Spaces (or push manually to `hf main`).

### If a Key (`GEMINI_API_KEY`, `SESSION_SECRET`, or `HF_TOKEN`) Leaks
1. **Revoke/Regenerate immediately** in Google AI Studio / Hugging Face Tokens / generate a new `SESSION_SECRET`.
2. **Update the HF Space Secret** (Space restarts immediately; changing `SESSION_SECRET` invalidates all prior session cookies & signed URLs).
3. If pushed to git history, scrub history with `git filter-repo` and verify `.github/workflows/ci.yml` Gitleaks scan passes cleanly.

---

## 7. Troubleshooting

| Symptom | Cause & Fix |
| --- | --- |
| **Build fails during Docker build** | Check Space **Build** logs: verify `Dockerfile` apt packages (`tesseract-ocr`, `tesseract-ocr-eng`, `tesseract-ocr-hin`, `libgl1`, `libglib2.0-0`) and pinned dependencies in `backend/requirements.txt`. |
| **Container crashes / Startup fails on `SESSION_SECRET`** | Production guard requires `SESSION_SECRET` to be set as a non-placeholder HF Space Secret (`>= 32` chars). |
| **502 / App Unreachable on HF** | Ensure `README.md` YAML header sets `app_port: 7860`, `Dockerfile` exposes `7860`, and `uvicorn` binds `--host 0.0.0.0 --port 7860`. |
| **Tesseract `eng` or `hin` missing** | Ensure `TESSDATA_PREFIX=/usr/share/tessdata` matches the detected `tessdata` path built cleanly in `Dockerfile`. |
| **Upload succeeds then returns `403 CSRF_ERROR` / cookies ignored** | Browser may be blocking third-party cookies inside the HF Space iframe. Open the direct Space URL `https://<user>-pdf-studio.hf.space` and confirm `ALLOWED_ORIGIN` matches the exact HTTPS origin. |
| **503 `GLOBAL_QUEUE_FULL` or High RAM / OOM** | Heavy concurrent jobs (OCR, `rembg`, Translate) are bounded via `PDF_STUDIO_MAX_HEAVY_JOBS=2`. Avoid raising beyond `2` on free tier (16 GB RAM), keep OCR <= 30 pages / <= 300 DPI, and `rembg` <= 2048 px. |
| **App shows `"Session expired, please upload again."` after Space wakes from sleep** | HF Spaces ephemeral disk wipes temporary files on sleep/restart. Simply re-upload the document; the UI recovers automatically. |
