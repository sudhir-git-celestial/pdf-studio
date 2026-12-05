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
  // Translate & Multi-Script Fonts
  {
    id: 'ai-translate',
    tool: 'AI Translate PDF (Replace / Copy / Bilingual)',
    tab: 'Translate',
    whatItDoes: 'Translates PDF text blocks via backend Google Gemini into Hindi, Bengali, Tamil, Arabic RTL, CJK, and more with auto-fitted Noto fonts.',
    example: 'Preview translating a resume to Hindi or Arabic RTL, then apply Replace in place or Side-by-side bilingual.',
  },
  {
    id: 'ai-chat-assistant',
    tool: 'AI Chat Assistant & Whitelisted Actions',
    tab: 'AI Chat',
    whatItDoes: 'Streams Q&A answers with clickable page citations in any language and proposes confirmation cards for whitelisted edits.',
    example: 'Open bottom-right Chat or press Ctrl+K, ask "Rotate page 2 by 90°", and click Apply on the confirmation card.',
  },
  {
    id: 'noto-fonts-selector',
    tool: 'Multi-Script Noto Font Selector',
    tab: 'Text',
    whatItDoes: 'Lets you pick bundled Noto Sans, Serif, Mono, Indic, Arabic/Hebrew RTL, Thai, or CJK fonts with a live browser typography preview.',
    example: 'Select a text block, switch to Noto Serif or Noto Sans Devanagari, preview live, and save.',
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
  // Image Editor
  {
    id: 'image-ocr-edit',
    tool: 'Image Text Detect & Replace (OCR + Inpaint)',
    tab: 'Image Editor',
    whatItDoes: 'Detects English/Hindi text boxes in JPG/PNG/WebP images, erases old words with OpenCV inpainting, and renders new Noto text matching the color and size.',
    example: 'Open Image Editor, click Detect Text on a poster PNG, click "DRAFT", change it to "FINAL", and export PNG.',
  },
  {
    id: 'image-layers-translate',
    tool: 'Image Canvas Layers, Filters, Blur & AI Translate',
    tab: 'Image Editor',
    whatItDoes: 'Konva canvas for dragging/rotating styled text layers, shapes, arrows, stickers, crop, blur/pixelate, filters, rembg, and Gemini image text translation.',
    example: 'Add a Devanagari Hindi text banner or translate a flyer to Hindi and click Convert to PDF.',
  },
  {
    id: 'image-tools-compress',
    tool: 'Image Tools: Target-Size Compressor',
    tab: 'Image Tools',
    whatItDoes: 'Hit any exact target file size (5 KB to 20 MB) or range (Min–Max KB) locally using quality binary search, dimension scaling, palette quantization, SSIM/PSNR quality metrics, and before/after comparison.',
    example: 'Upload a 3000×2000 JPEG photo, click the 20 KB chip (or enter 15–20 KB), inspect the Before/After slider, and download.',
  },
  {
    id: 'image-tools-resize-crop',
    tool: 'Image Tools: Resize, Crop & Exam Presets',
    tab: 'Image Tools',
    whatItDoes: 'Interactive crop box (Free, 1:1, 4:3, 3:2, 16:9, Passport 35×45mm), exact pixel inputs, arrow-key nudge, rotate/straighten/flip, contain/cover/stretch fit, custom presets, and combined dimension + target-KB export.',
    example: 'Select Passport 35×45 mm (413×531 px) preset, adjust crop, turn on "Also reach target size" at 50 KB, and download or send to PDF Editor.',
  },
  {
    id: 'image-tools-privacy',
    tool: 'Image Tools: Local Processing & Delete Now',
    tab: 'Image Tools',
    whatItDoes: 'Runs offline on the local FastAPI backend with magic-byte validation, EXIF/GPS stripping by default, session isolation, and one-click Delete Now.',
    example: 'Open via the top bar Image Tools button, Landing card, or Ctrl+K ("Image Tools"), and click Delete Now when done.',
  },
  {
    id: 'photo-studio-enhance',
    tool: 'Photo Studio: Enhance, Denoise & 2×/4× Upscale',
    tab: 'Photo Studio',
    whatItDoes: 'Runs 100% locally using OpenCV and optional pinned ONNX models (Real-ESRGAN 2×/4×) with tiled OOM-safe processing, NLMeans denoise, CLAHE tone, dehaze, film-grain match, and live before/after compare.',
    example: 'Upload a noisy or low-res photo, toggle Upscale 2× or Denoise + Auto Tone, compare before/after, and click Apply.',
  },
  {
    id: 'photo-studio-background',
    tool: 'Photo Studio: Background Replace, Bokeh & Magic Eraser',
    tab: 'Photo Studio',
    whatItDoes: 'Isolates subjects (ISNet / BiRefNet) with edge feather/hair/halo refine, Konva keep/erase brush strokes, backdrop replacements (Transparent, Solid, Gradient, Image, Portrait Bokeh Blur), and LaMa Magic Eraser.',
    example: 'Select Background -> Portrait Bokeh Blur or switch to Magic Eraser, paint over a distracting object, and click Apply.',
  },
  {
    id: 'photo-studio-hardware',
    tool: 'Photo Studio: Hardware, Model Downloads & Privacy',
    tab: 'Photo Studio',
    whatItDoes: 'Auto-detects CUDA / Apple MPS / CoreML / CPU, verifies SHA-256 checksums for optional /models downloads with license notices, manages idle memory (Free Memory), and preserves undo history.',
    example: 'Click Hardware & Models in Photo Studio to check active GPU/CPU device, download a model once for offline use, or free RAM.',
  },
  {
    id: 'photo-studio-face',
    tool: 'Photo Studio: Face Detection, Face HD & Headshot Crop',
    tab: 'Photo Studio',
    whatItDoes: 'Detects numbered faces & landmarks locally (no recognition or ID matching), restores selected faces with CodeFormer/GFPGAN + LAB color match, auto-crops level headshots (1:1, 4:5, Profile/LinkedIn), and polishes eyes/teeth strictly inside landmark masks.',
    example: 'Open Face -> click Detect Faces -> adjust CodeFormer Fidelity or switch to Headshot 4:5 with eye leveling and click Apply.',
  },
  {
    id: 'photo-studio-retouch',
    tool: 'Photo Studio: Natural Retouch & Auto Enhance Chain',
    tab: 'Photo Studio',
    whatItDoes: 'Applies Natural/Clean/Studio frequency-separation skin smoothing, shine reduction, and portrait light inside skin masks without any face reshaping, plus a toggleable Auto Enhance chain (Denoise -> Face Restore -> Upscale -> Tone -> Sharpen).',
    example: 'Click the Auto Enhance chip or open Retouch -> Clean preset -> inspect before/after and click Apply.',
  },
  {
    id: 'photo-studio-passport',
    tool: 'Photo Studio: Passport & ID Photo + Print Sheet',
    tab: 'Photo Studio',
    whatItDoes: 'Crops photos to exact India 35×45 mm (413×531 px), US/India 2×2 in, Schengen, Aadhaar/PAN, Exam Form, or custom mm/px dimensions at 300 DPI with plain backgrounds, 4×6/A4 cut-line print sheets, and portal target-KB compression.',
    example: 'Open Passport & Print -> select India 35×45 mm -> Export <= 50 KB JPEG or Download 8-copy 4×6 Print Sheet.',
  },
  {
    id: 'photo-studio-privacy',
    tool: 'Photo Studio: Privacy Redaction & EXIF Metadata Cleaner',
    tab: 'Photo Studio',
    whatItDoes: 'Blurs, pixelates, or covers selected/all faces, license plates, or painted regions locally, and inspects/strips GPS, camera, timestamp, or all EXIF metadata.',
    example: 'Open Privacy -> Blur selected faces or click Inspect -> Remove All EXIF to save a clean copy.',
  },
  {
    id: 'photo-studio-restore',
    tool: 'Photo Studio: Old Photo Restore, Scratches & Colorize',
    tab: 'Photo Studio',
    whatItDoes: 'Repairs auto-detected or brushed scratches/creases via LaMa, restores faded contrast, deskews/crops crooked scans, colorizes B&W photos with DDColor, and restores old portrait faces.',
    example: 'Open Restore -> turn on Auto-detect Scratches + Defade + Colorize Strength 0.8 and click Restore Old Photo.',
  },
  {
    id: 'photo-studio-creative',
    tool: 'Photo Studio: Creative Filters, LUTs, Artistic & Collage',
    tab: 'Photo Studio',
    whatItDoes: 'Applies film/tone presets, vignette, grain, split-tone, imported .cube 3D LUTs, Sketch/Pencil/Cartoon/Oil Paint styles, frames, watermarks, Image Studio text handoff, and JPG/PDF collages.',
    example: 'Open Creative -> pick Film look + Cartoon style or generate a multi-photo Contact PDF.',
  },
  {
    id: 'photo-studio-batch',
    tool: 'Photo Studio: Sequential Batch Processor (ZIP)',
    tab: 'Photo Studio',
    whatItDoes: 'Applies saved multi-step edit chains sequentially (1 photo at a time, up to 50 photos) with per-file fault isolation, cancel support, and ZIP download.',
    example: 'Open Batch -> add photos -> chain Auto Enhance + Resize + <=150 KB -> Run Batch -> Download ZIP.',
  },
];
