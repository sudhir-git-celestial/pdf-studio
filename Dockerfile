# Multi-stage Dockerfile for Hugging Face Spaces (port 7860)
FROM node:20-slim AS frontend-build
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ARG VITE_API_URL=""
ENV VITE_API_URL=${VITE_API_URL}
RUN npm run build

FROM python:3.12-slim
WORKDIR /app/backend

RUN apt-get update && apt-get install -y --no-install-recommends \
    tesseract-ocr \
    tesseract-ocr-eng \
    tesseract-ocr-hin \
    fonts-noto-core \
    fonts-noto-extra \
    && rm -rf /var/lib/apt/lists/*

ENV TESSDATA_PREFIX=/usr/share/tesseract-ocr/5/tessdata

COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ ./
COPY --from=frontend-build /app/frontend/dist ./static

RUN mkdir -p /tmp/pdf_studio_store \
    && chmod -R a+rX /app \
    && chmod -R a+rwx /tmp/pdf_studio_store

EXPOSE 7860
ENV PDF_STUDIO_TMP_DIR=/tmp/pdf_studio_store
ENV PDF_STUDIO_CORS_ORIGINS="http://localhost:7860,http://127.0.0.1:7860"
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "7860"]
