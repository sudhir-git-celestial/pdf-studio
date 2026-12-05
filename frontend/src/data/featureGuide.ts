export interface FeatureGuideEntry {
  id: string;
  tool: string;
  tab: string;
  whatItDoes: string;
  example: string;
}

export const FEATURE_GUIDE_ENTRIES: FeatureGuideEntry[] = [
  // Workspace & Navigation
  {
    id: 'upload',
    tool: 'Upload & Format Conversion',
    tab: 'Workspace',
    whatItDoes: 'Validates PDFs (magic bytes + structure, max 15 MB) and converts XPS, EPUB, CBZ, or images to PDF.',
    example: 'Drop a resume.png or book.epub onto the landing screen to open it as an editable PDF.',
  },
  {
    id: 'undo-redo',
    tool: 'Undo / Redo & Versioning',
    tab: 'Workspace',
    whatItDoes: 'Every edit creates a new immutable UUID revision so you can step backward or forward instantly.',
    example: 'Press Ctrl+Z after deleting a page to restore it immediately, or Ctrl+Y to reapply.',
  },
  {
    id: 'command-palette',
    tool: 'Command Palette (Ctrl+K)',
    tab: 'Workspace',
    whatItDoes: 'Quickly search and trigger any tab, view mode, or document action from the keyboard.',
    example: 'Press Ctrl+K, type "Open OCR", and press Enter to jump straight to OCR.',
  },
  // View
  {
    id: 'zoom-fit',
    tool: 'Zoom, Fit Width/Page & Pinch Zoom',
    tab: 'View',
    whatItDoes: 'Adjusts zoom level, fits pages to container width or height, and supports two-finger pinch zoom.',
    example: 'Click Fit Page on a wide chart or press + / - to zoom in and out smoothly.',
  },
  {
    id: 'rotate-view',
    tool: 'Rotate View',
    tab: 'View',
    whatItDoes: 'Temporarily rotates the viewer display 90° clockwise or counterclockwise without altering the file.',
    example: 'Click View Right to read a sideways scanned receipt without modifying the PDF.',
  },
  {
    id: 'text-search',
    tool: 'Text Search & Highlights',
    tab: 'View',
    whatItDoes: 'Searches across all pages, highlights every match on canvas, and lists matches page by page.',
    example: 'Press Ctrl+F and type "Total" to jump between invoice totals on pages 1 and 3.',
  },
  // Text
  {
    id: 'search-replace',
    tool: 'Search & Replace',
    tab: 'Text',
    whatItDoes: 'Redacts matched text and inserts replacement text matching the original font, size, and color.',
    example: 'Replace "2025" with "2026" across an entire invoice template in one click.',
  },
  {
    id: 'click-to-edit',
    tool: 'Click-to-Edit Text Block',
    tab: 'Text',
    whatItDoes: 'Highlights existing text blocks on the page so you can click one and edit its wording, size, or color.',
    example: 'Enable Click-to-Edit, click your phone number on a resume, and update it inline.',
  },
  {
    id: 'add-textbox',
    tool: 'Add Textbox (English / Hindi)',
    tab: 'Text',
    whatItDoes: 'Places a new styled textbox with font, size, color, alignment, and automatic Noto Sans Devanagari fallback.',
    example: 'Add "नमस्ते भारत" centered in blue 16pt at the top of a certificate or flyer.',
  },
  {
    id: 'extract-text',
    tool: 'Extract Text',
    tab: 'Text',
    whatItDoes: 'Extracts document text as Plain Text, Blocks, Words, HTML, or structured JSON.',
    example: 'Choose "JSON" and click Extract to copy exact word coordinates or export a .txt file.',
  },
  {
    id: 'find-tables',
    tool: 'Detect Tables & CSV/Excel Export',
    tab: 'Text',
    whatItDoes: 'Detects tabular data using PyMuPDF find_tables() and exports clean CSV or Excel (.xlsx) spreadsheets.',
    example: 'Open an itemized invoice, click Detect Tables, and download tables.xlsx.',
  },
  // Images
  {
    id: 'insert-image',
    tool: 'Insert Image (Drag & Resize)',
    tab: 'Images',
    whatItDoes: 'Uploads PNG/JPG/WEBP images and lets you drag and resize them directly on the PDF canvas.',
    example: 'Upload a logo PNG, drag the corner handle to fit the header, and click Apply Insert.',
  },
  {
    id: 'replace-delete-image',
    tool: 'Replace / Delete Embedded Image',
    tab: 'Images',
    whatItDoes: 'Lists embedded images with previews so you can swap or remove an image cleanly.',
    example: 'Click Swap on an outdated headshot in your resume PDF and upload the new photo.',
  },
  {
    id: 'extract-all-images',
    tool: 'Extract All Images',
    tab: 'Images',
    whatItDoes: 'Packages every embedded image in the PDF into a single downloadable ZIP archive.',
    example: 'Click Extract All to download all embedded figures from a report as a ZIP.',
  },
  {
    id: 'export-pages-images',
    tool: 'Export Pages to PNG / JPG',
    tab: 'Images',
    whatItDoes: 'Renders selected or all pages to PNG or JPG at 72–300 DPI with an optional grayscale filter.',
    example: 'Choose PNG, 300 DPI, and Grayscale to export crisp printable page images.',
  },
  // Pages
  {
    id: 'page-basics',
    tool: 'Add Blank, Duplicate & Delete Pages',
    tab: 'Pages',
    whatItDoes: 'Inserts blank pages, duplicates existing pages, or deletes unwanted pages.',
    example: 'Select page 2 and click Duplicate to create an extra copy of a worksheet.',
  },
  {
    id: 'reorder-rotate-crop',
    tool: 'Reorder, Rotate & Crop Pages',
    tab: 'Pages',
    whatItDoes: 'Reorders pages via thumbnail drag-and-drop, rotates by 90°/180°, and crops page margins.',
    example: 'Drag Page 3 above Page 1 in the left thumbnail rail, or crop 10% margins.',
  },
  {
    id: 'merge-split-insert',
    tool: 'Merge, Split by Range & Insert PDF',
    tab: 'Pages',
    whatItDoes: 'Appends another PDF, extracts a page range (e.g. 1-3, 5), or inserts pages at a chosen position.',
    example: 'Enter "1-2" and click Split to keep only the first two pages of a packet.',
  },
  {
    id: 'page-numbers-hf-bates',
    tool: 'Page Numbers, Headers/Footers & Bates Stamp',
    tab: 'Pages',
    whatItDoes: 'Stamps formatted page numbers, custom headers/footers, or sequential Bates numbers across pages.',
    example: 'Apply Bates prefix "INV-" with 4 digits to stamp INV-0001, INV-0002, etc.',
  },
  {
    id: 'page-labels-nup',
    tool: 'Page Labels & N-up Layout',
    tab: 'Pages',
    whatItDoes: 'Sets Roman/Arabic/Alpha page labels or combines multiple pages per sheet (2-up, 4-up, 6-up).',
    example: 'Apply 2-up Landscape to print two slide pages side-by-side per sheet.',
  },
  // Annotate
  {
    id: 'markups-notes',
    tool: 'Text Markups, Notes, Stamps & FreeText',
    tab: 'Annotate',
    whatItDoes: 'Adds highlight, underline, squiggly, strikeout, sticky notes, FreeText, carets, and stamps with color & opacity.',
    example: 'Choose Highlight, enter "Summary", and add a semi-transparent yellow note.',
  },
  {
    id: 'shapes-ink-attach',
    tool: 'Shapes, Freehand Ink & File Attachment',
    tab: 'Annotate',
    whatItDoes: 'Draws lines, arrows, rectangles, circles, polygons, polylines, freehand ink strokes, or attaches files.',
    example: 'Select Freehand Ink, toggle Draw on Canvas, sketch a quick diagram, and save.',
  },
  {
    id: 'watermarks',
    tool: 'Text & Image Watermarks',
    tab: 'Annotate',
    whatItDoes: 'Stamps rotated semi-transparent text or centered logo image watermarks across document pages.',
    example: 'Apply a 45° "DRAFT" watermark at 25% opacity before sharing notes.',
  },
  // Forms
  {
    id: 'forms-fill-create-flatten',
    tool: 'Detect, Fill, Create & Flatten AcroForms',
    tab: 'Forms',
    whatItDoes: 'Auto-detects text, checkbox, radio, dropdown, and listbox fields, lets you fill/create them, or flatten permanently.',
    example: 'Open an application form, fill your name and role, then click Flatten to lock values.',
  },
  // Links
  {
    id: 'links-toc',
    tool: 'Hyperlinks & Bookmarks / TOC Editor',
    tab: 'Links',
    whatItDoes: 'Adds/edits/deletes clickable URL or page-jump links and edits the PDF Table of Contents outline.',
    example: 'Add a "Go to Page 3" link on Page 1 and save Chapter bookmarks.',
  },
  // Security
  {
    id: 'encrypt-decrypt',
    tool: 'AES-256 Password & Permissions',
    tab: 'Security',
    whatItDoes: 'Protects PDFs with AES-256 open/owner passwords and print/copy/modify/annotate permissions, or unlocks them.',
    example: 'Set a user password and disable printing before emailing a private invoice.',
  },
  {
    id: 'redact-scrub-meta',
    tool: 'Permanent Redaction, Scrub & Metadata/XMP',
    tab: 'Security',
    whatItDoes: 'Permanently erases sensitive text, scrubs hidden metadata/XMP/thumbnails, or edits PDF metadata & XMP.',
    example: 'Redact an email address permanently and click Scrub to remove author metadata.',
  },
  // Optimize
  {
    id: 'compress-optimize',
    tool: 'Compress & Optimize PDF',
    tab: 'Optimize',
    whatItDoes: 'Shrinks file size via garbage=4, deflate, ez_save, font subsetting, and content stream cleaning with size stats.',
    example: 'Click Compress PDF on a large scanned PDF to inspect Before/After savings.',
  },
  // OCR
  {
    id: 'ocr-tesseract',
    tool: 'Tesseract OCR (English & Hindi)',
    tab: 'OCR',
    whatItDoes: 'Runs background OCR (200–300 DPI, max 30 pages) to turn scanned PDFs into searchable PDFs or plain text.',
    example: 'Select English + Hindi at 250 DPI on a scanned receipt to make its text searchable.',
  },
  // More
  {
    id: 'embedded-ocg',
    tool: 'Embedded Files & OCG Layers',
    tab: 'More',
    whatItDoes: 'Attaches/extracts embedded document files and toggles Optional Content Group (OCG) layer visibility.',
    example: 'Attach a supporting CSV inside an invoice PDF or toggle a watermark layer off.',
  },
  {
    id: 'markup-compare',
    tool: 'HTML/Markdown to PDF & Compare Two PDFs',
    tab: 'More',
    whatItDoes: 'Converts HTML or Markdown into a multi-page PDF, or compares two PDFs with a page-by-page text diff.',
    example: 'Paste Markdown meeting notes to generate a PDF, or compare v1 vs v2 invoices.',
  },
];
