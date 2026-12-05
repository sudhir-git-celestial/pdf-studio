import type {
  AnnotationItem,
  CompareResult,
  EmbeddedFileItem,
  FileVersion,
  FormFieldItem,
  OcgLayerItem,
  OcrJobStatus,
  PageLabelItem,
  PdfImageItem,
  PdfLinkItem,
  PdfMetadataResponse,
  PdfTableItem,
  TextBlockItem,
  TextExtractFormat,
  TocEntryItem,
} from '../types';

const rawApiBase =
  (import.meta.env.VITE_API_URL as string | undefined) ||
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
  '';
const API_BASE = rawApiBase.replace(/\/+$/, '');

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = 'API_ERROR', status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function parseJsonError(rawText: string, status: number): ApiError {
  try {
    const parsed = JSON.parse(rawText) as { error?: { code?: string; message?: string } };
    if (parsed?.error?.message) {
      return new ApiError(parsed.error.message, parsed.error.code || 'API_ERROR', status);
    }
  } catch {
    // Fallback below
  }
  return new ApiError(`Request failed (${status})`, 'HTTP_ERROR', status);
}

export function uploadFile(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<FileVersion> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/upload`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as FileVersion);
        } catch {
          reject(new ApiError('Invalid server response.', 'INVALID_RESPONSE', xhr.status));
        }
      } else {
        reject(parseJsonError(xhr.responseText, xhr.status));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError('Network error while uploading file.', 'NETWORK_ERROR', 0));
    };

    const formData = new FormData();
    formData.append('file', file);
    xhr.send(formData);
  });
}

export async function editPdf(
  op: string,
  payload: Record<string, unknown>,
): Promise<FileVersion> {
  const response = await fetch(`${API_BASE}/edit/${encodeURIComponent(op)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const text = await response.text();
    throw parseJsonError(text, response.status);
  }
  return (await response.json()) as FileVersion;
}

export function getDownloadUrl(fileId: string, inline = false): string {
  const suffix = inline ? '?inline=true' : '';
  return `${API_BASE}/download/${encodeURIComponent(fileId)}${suffix}`;
}

export async function fetchPdfBytes(fileId: string): Promise<Uint8Array> {
  const response = await fetch(getDownloadUrl(fileId, true));
  if (!response.ok) {
    const text = await response.text();
    throw parseJsonError(text, response.status);
  }
  const buf = await response.arrayBuffer();
  return new Uint8Array(buf);
}

export async function uploadAsset(
  file: File,
): Promise<{ asset_id: string; ext: string; size_bytes: number }> {
  const formData = new FormData();
  formData.append('file', file);
  const response = await fetch(`${API_BASE}/upload_asset`, {
    method: 'POST',
    body: formData,
  });
  if (!response.ok) {
    const text = await response.text();
    throw parseJsonError(text, response.status);
  }
  return (await response.json()) as { asset_id: string; ext: string; size_bytes: number };
}

export async function fetchTextBlocks(
  fileId: string,
  page?: number,
): Promise<TextBlockItem[]> {
  const qs = page ? `?page=${page}` : '';
  const response = await fetch(`${API_BASE}/files/${encodeURIComponent(fileId)}/text_blocks${qs}`);
  if (!response.ok) {
    throw parseJsonError(await response.text(), response.status);
  }
  const body = (await response.json()) as { blocks: TextBlockItem[] };
  return body.blocks;
}

export async function extractText(
  fileId: string,
  format: TextExtractFormat,
  page?: number,
): Promise<unknown> {
  const params = new URLSearchParams({ format });
  if (page) params.set('page', String(page));
  const response = await fetch(
    `${API_BASE}/files/${encodeURIComponent(fileId)}/extract_text?${params.toString()}`,
  );
  if (!response.ok) {
    throw parseJsonError(await response.text(), response.status);
  }
  const body = (await response.json()) as { format: string; data: unknown };
  return body.data;
}

export async function fetchTables(fileId: string, page?: number): Promise<PdfTableItem[]> {
  const qs = page ? `?page=${page}` : '';
  const response = await fetch(`${API_BASE}/files/${encodeURIComponent(fileId)}/tables${qs}`);
  if (!response.ok) {
    throw parseJsonError(await response.text(), response.status);
  }
  const body = (await response.json()) as { tables: PdfTableItem[] };
  return body.tables;
}

export function getTablesExportUrl(
  fileId: string,
  format: 'csv' | 'xlsx',
  page?: number,
): string {
  const params = new URLSearchParams({ format });
  if (page) params.set('page', String(page));
  return `${API_BASE}/files/${encodeURIComponent(fileId)}/tables/export?${params.toString()}`;
}

export async function fetchImages(fileId: string, page?: number): Promise<PdfImageItem[]> {
  const qs = page ? `?page=${page}` : '';
  const response = await fetch(`${API_BASE}/files/${encodeURIComponent(fileId)}/images${qs}`);
  if (!response.ok) {
    throw parseJsonError(await response.text(), response.status);
  }
  const body = (await response.json()) as { images: PdfImageItem[] };
  return body.images;
}

export function getImagePreviewUrl(fileId: string, xref: number): string {
  return `${API_BASE}/files/${encodeURIComponent(fileId)}/images/${xref}/preview`;
}

export function getExtractAllImagesUrl(fileId: string): string {
  return `${API_BASE}/files/${encodeURIComponent(fileId)}/images/extract`;
}

export function getExportPagesImagesUrl(
  fileId: string,
  opts: { format: 'png' | 'jpg'; dpi: number; grayscale: boolean; pages?: string },
): string {
  const params = new URLSearchParams({
    format: opts.format,
    dpi: String(opts.dpi),
    grayscale: String(opts.grayscale),
  });
  if (opts.pages && opts.pages.trim()) {
    params.set('pages', opts.pages.trim());
  }
  return `${API_BASE}/files/${encodeURIComponent(fileId)}/export_images?${params.toString()}`;
}

export async function uploadRawAsset(
  file: File,
): Promise<{ asset_id: string; ext: string; size_bytes: number; original_name: string }> {
  const formData = new FormData();
  formData.append('file', file);
  const response = await fetch(`${API_BASE}/upload_raw_asset`, {
    method: 'POST',
    body: formData,
  });
  if (!response.ok) {
    throw parseJsonError(await response.text(), response.status);
  }
  return (await response.json()) as {
    asset_id: string;
    ext: string;
    size_bytes: number;
    original_name: string;
  };
}

export async function fetchAnnotations(
  fileId: string,
  page?: number,
): Promise<AnnotationItem[]> {
  const qs = page ? `?page=${page}` : '';
  const response = await fetch(`${API_BASE}/files/${encodeURIComponent(fileId)}/annotations${qs}`);
  if (!response.ok) throw parseJsonError(await response.text(), response.status);
  return ((await response.json()) as { annotations: AnnotationItem[] }).annotations;
}

export async function fetchPageLabels(fileId: string): Promise<PageLabelItem[]> {
  const response = await fetch(`${API_BASE}/files/${encodeURIComponent(fileId)}/page_labels`);
  if (!response.ok) throw parseJsonError(await response.text(), response.status);
  return ((await response.json()) as { labels: PageLabelItem[] }).labels;
}

export async function fetchFormFields(fileId: string): Promise<FormFieldItem[]> {
  const response = await fetch(`${API_BASE}/files/${encodeURIComponent(fileId)}/forms`);
  if (!response.ok) throw parseJsonError(await response.text(), response.status);
  return ((await response.json()) as { fields: FormFieldItem[] }).fields;
}

export async function fetchLinks(fileId: string, page?: number): Promise<PdfLinkItem[]> {
  const qs = page ? `?page=${page}` : '';
  const response = await fetch(`${API_BASE}/files/${encodeURIComponent(fileId)}/links${qs}`);
  if (!response.ok) throw parseJsonError(await response.text(), response.status);
  return ((await response.json()) as { links: PdfLinkItem[] }).links;
}

export async function fetchToc(fileId: string): Promise<TocEntryItem[]> {
  const response = await fetch(`${API_BASE}/files/${encodeURIComponent(fileId)}/toc`);
  if (!response.ok) throw parseJsonError(await response.text(), response.status);
  return ((await response.json()) as { entries: TocEntryItem[] }).entries;
}

export async function fetchPdfMetadata(fileId: string): Promise<PdfMetadataResponse> {
  const response = await fetch(`${API_BASE}/files/${encodeURIComponent(fileId)}/metadata`);
  if (!response.ok) throw parseJsonError(await response.text(), response.status);
  return (await response.json()) as PdfMetadataResponse;
}

export async function fetchEmbeddedFiles(fileId: string): Promise<EmbeddedFileItem[]> {
  const response = await fetch(`${API_BASE}/files/${encodeURIComponent(fileId)}/embedded`);
  if (!response.ok) throw parseJsonError(await response.text(), response.status);
  return ((await response.json()) as { files: EmbeddedFileItem[] }).files;
}

export function getEmbeddedFileDownloadUrl(fileId: string, name: string): string {
  return `${API_BASE}/files/${encodeURIComponent(fileId)}/embedded/${encodeURIComponent(name)}`;
}

export async function fetchOcgLayers(fileId: string): Promise<OcgLayerItem[]> {
  const response = await fetch(`${API_BASE}/files/${encodeURIComponent(fileId)}/layers`);
  if (!response.ok) throw parseJsonError(await response.text(), response.status);
  return ((await response.json()) as { layers: OcgLayerItem[] }).layers;
}

export async function convertMarkupToPdf(
  content: string,
  mode: 'markdown' | 'html',
): Promise<FileVersion> {
  const response = await fetch(`${API_BASE}/convert/markup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content, mode }),
  });
  if (!response.ok) throw parseJsonError(await response.text(), response.status);
  return (await response.json()) as FileVersion;
}

export async function compareTwoPdfs(
  fileIdA: string,
  fileIdB: string,
): Promise<CompareResult> {
  const response = await fetch(`${API_BASE}/compare`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file_id_a: fileIdA, file_id_b: fileIdB }),
  });
  if (!response.ok) throw parseJsonError(await response.text(), response.status);
  return (await response.json()) as CompareResult;
}

export async function startOcrJob(payload: {
  file_id: string;
  language: string;
  output_mode: string;
  dpi: number;
  page_range?: string;
}): Promise<OcrJobStatus> {
  const response = await fetch(`${API_BASE}/ocr/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw parseJsonError(await response.text(), response.status);
  return (await response.json()) as OcrJobStatus;
}

export async function fetchOcrJob(jobId: string): Promise<OcrJobStatus> {
  const response = await fetch(`${API_BASE}/ocr/jobs/${encodeURIComponent(jobId)}`);
  if (!response.ok) throw parseJsonError(await response.text(), response.status);
  return (await response.json()) as OcrJobStatus;
}
