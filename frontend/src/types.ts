export interface PageMeta {
  page_number: number;
  width: number;
  height: number;
  rotation: number;
}

export interface OptimizeStats {
  size_before: number;
  size_after: number;
  saved_bytes: number;
  saved_percent: number;
}

export interface FileVersion {
  file_id: string;
  page_count: number;
  pages: PageMeta[];
  size_bytes: number;
  is_scanned_hint: boolean;
  forms_count?: number;
  is_encrypted?: boolean;
  optimize_stats?: OptimizeStats;
  redactions_count?: number;
  parent_id?: string | null;
  op?: string | null;
  converted_from?: string | null;
}

export type ToolTabId =
  | 'view'
  | 'text'
  | 'images'
  | 'pages'
  | 'annotate'
  | 'forms'
  | 'links'
  | 'security'
  | 'optimize'
  | 'ocr'
  | 'more';

export interface ToolTabDef {
  id: ToolTabId;
  label: string;
  active: boolean;
  description: string;
}

export const TOOL_TABS: ToolTabDef[] = [
  { id: 'view', label: 'View', active: true, description: 'Zoom, fit modes, rotation, and text search' },
  { id: 'text', label: 'Text', active: true, description: 'Search & replace, click-to-edit, textboxes, extraction, and tables' },
  { id: 'images', label: 'Images', active: true, description: 'Insert, replace, delete, extract images, and export pages' },
  { id: 'pages', label: 'Pages', active: true, description: 'Add, delete, reorder, rotate, crop, merge, split, insert, numbering, N-up' },
  { id: 'annotate', label: 'Annotate', active: true, description: 'Highlights, shapes, notes, stamps, ink, attachments, and watermarks' },
  { id: 'forms', label: 'Forms', active: true, description: 'Detect, fill, create, and flatten AcroForm fields' },
  { id: 'links', label: 'Links', active: true, description: 'Manage hyperlinks and bookmarks/TOC' },
  { id: 'security', label: 'Security', active: true, description: 'AES-256 passwords, permissions, redaction, scrub, and metadata/XMP' },
  { id: 'optimize', label: 'Optimize', active: true, description: 'Compress, subset fonts, clean contents, and remove embedded files' },
  { id: 'ocr', label: 'OCR', active: true, description: 'Tesseract OCR (English/Hindi) to searchable PDF or text' },
  { id: 'more', label: 'More', active: true, description: 'Embedded files, OCG layers, HTML/Markdown to PDF, and PDF diff' },
];

export type ZoomMode = 'custom' | 'fit-width' | 'fit-page';

export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageSearchResult {
  pageNumber: number;
  matches: NormalizedRect[];
}

export interface CropBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ToastState {
  id: number;
  message: string;
  severity: 'success' | 'info' | 'warning' | 'error';
}

export interface TextBlockItem {
  block_id: string;
  page: number;
  bbox: NormalizedRect;
  text: string;
  font: string;
  size: number;
  color: string;
}

export interface PdfTableItem {
  page: number;
  table_index: number;
  rows: string[][];
}

export interface PdfImageItem {
  page: number;
  index: number;
  xref: number;
  width: number;
  height: number;
  bbox: NormalizedRect;
}

export type TextExtractFormat = 'plain' | 'blocks' | 'words' | 'html' | 'json';

export interface ImagePlacementDraft {
  assetId: string;
  previewUrl: string;
  page: number;
  box: NormalizedRect;
}

export interface AnnotationItem {
  xref: number;
  page: number;
  type: string;
  raw_type: string;
  content: string;
  rect: NormalizedRect;
  color: string;
  opacity: number;
}

export interface PageLabelItem {
  start_page: number;
  style: string;
  prefix: string;
  first_num: number;
}

export interface FormFieldItem {
  page: number;
  xref: number;
  field_name: string;
  field_type: 'text' | 'checkbox' | 'radio' | 'combobox' | 'listbox' | 'button' | 'unknown';
  value: string | boolean;
  options: string[];
  rect: NormalizedRect;
  read_only: boolean;
  on_state?: string | null;
}

export interface PdfLinkItem {
  page: number;
  index: number;
  kind: 'uri' | 'goto' | 'other';
  uri: string;
  target_page: number | null;
  rect: NormalizedRect;
}

export interface TocEntryItem {
  level: number;
  title: string;
  page: number;
}

export interface PdfMetadataResponse {
  metadata: {
    title: string;
    author: string;
    subject: string;
    keywords: string;
    creator: string;
    producer: string;
  };
  xmp: string;
}

export interface EmbeddedFileItem {
  name: string;
  filename: string;
  size: number;
  desc: string;
}

export interface OcgLayerItem {
  number: number;
  text: string;
  on: boolean;
  locked: boolean;
}

export interface OcrJobStatus {
  job_id: string;
  file_id: string;
  language: string;
  output_mode: string;
  dpi: number;
  status: 'running' | 'completed' | 'failed';
  processed_pages: number;
  total_pages: number;
  progress_percent: number;
  result_file_id?: string | null;
  result_metadata?: FileVersion | null;
  extracted_text?: string | null;
  error?: string | null;
  warning: string;
}

export interface CompareDiffPage {
  page: number;
  has_changes: boolean;
  diff_lines: string[];
}

export interface CompareResult {
  pages_a: number;
  pages_b: number;
  changed_pages: number;
  diffs: CompareDiffPage[];
}



