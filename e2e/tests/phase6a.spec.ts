import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(__dirname, '../fixtures');
const VENV_PYTHON = path.resolve(__dirname, '../../backend/.venv/bin/python');

async function uploadFromLanding(page: Page, fixtureName: string) {
  await page.getByTestId('landing-file-input').setInputFiles(path.join(FIXTURES, fixtureName));
}

async function openToolsIfMobile(page: Page, isMobile: boolean) {
  if (isMobile) {
    const panel = page.getByTestId('right-options-panel');
    if (!(await panel.isVisible())) {
      await page.getByTestId('mobile-tools-btn').click();
    }
    await expect(panel).toBeVisible();
  }
}

async function closeToolsIfMobile(page: Page, isMobile: boolean) {
  if (isMobile) {
    const closeBtn = page.getByTestId('close-mobile-sheet-btn');
    if (await closeBtn.isVisible()) {
      await closeBtn.click();
    }
  }
}

function inspectDownloadedPdfWithPyMuPdf(pdfPath: string): { text: string; fonts: string[] } {
  const script = `
import json, sys, pymupdf as fitz
doc = fitz.open(sys.argv[1])
text = "\\n".join(p.get_text("text") for p in doc)
fonts = sorted({f[3] for i in range(doc.page_count) for f in doc.get_page_fonts(i)})
print(json.dumps({"text": text, "fonts": fonts}, ensure_ascii=False))
`;
  const raw = execFileSync(VENV_PYTHON, ['-c', script, pdfPath], { encoding: 'utf-8' });
  return JSON.parse(raw) as { text: string; fonts: string[] };
}

test.describe('PDF Studio Phase 6A E2E (Noto Fonts & AI Translate)', () => {
  test('Text tab font selector with live preview edits block cleanly', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await uploadFromLanding(page, 'small.pdf');
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();

    await openToolsIfMobile(page, isMobile);
    await page.getByTestId('tab-text').click();
    await expect(page.getByTestId('toggle-click-to-edit-btn')).toBeVisible();
    await page.getByTestId('toggle-click-to-edit-btn').click();

    const firstBlock = page.getByTestId('text-blocks-list').locator('div[role="button"]').first();
    await expect(firstBlock).toBeVisible();
    await firstBlock.click();

    await expect(page.getByTestId('block-editor-form')).toBeVisible();
    await expect(page.getByTestId('block-font-live-preview')).toBeVisible();

    await page.getByTestId('block-font-select').click();
    await page.getByRole('option', { name: /Noto Serif/i }).click();
    await expect(page.getByTestId('block-font-live-preview')).toHaveCSS(
      'font-family',
      /PdfNotoSerif/i,
    );

    await page.getByTestId('block-edit-textarea').fill('Serif Preview Block');
    await page.getByTestId('save-text-block-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/updated text block/i);
  });

  test('Translate small.pdf -> Hindi, download, and verify embedded Devanagari font + text replacement via PyMuPDF', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await uploadFromLanding(page, 'small.pdf');
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();

    await openToolsIfMobile(page, isMobile);
    await page.getByTestId('tab-translate').click();
    await expect(page.getByTestId('translate-tab-content')).toBeVisible();
    await expect(page.getByTestId('ai-consent-notice')).toContainText(
      'Text from your PDF is sent to Google Gemini.',
    );

    // Preview translation before applying
    await page.getByTestId('translate-preview-btn').click();
    await expect(page.getByTestId('translate-preview-list')).toBeVisible();
    await expect(page.getByTestId('translate-preview-list')).toContainText('अनुवादित');

    // Apply Replace in place
    await page.getByTestId('start-translate-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/translated to hindi/i);

    // Close mobile tools sheet before interacting with top bar Undo/Download buttons
    await closeToolsIfMobile(page, isMobile);

    // Undo button should be enabled because apply creates an undo version
    await expect(page.getByTestId('undo-btn')).toBeEnabled();

    // Download translated PDF and verify via PyMuPDF
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('download-btn').click();
    const download = await downloadPromise;
    const tmpPath = await download.path();
    expect(tmpPath).toBeTruthy();

    const inspected = inspectDownloadedPdfWithPyMuPdf(tmpPath!);
    expect(inspected.text).toContain('अनुवादित');
    expect(inspected.text.toLowerCase()).not.toContain('alpha');
    expect(inspected.text).not.toContain('\ufffd');
    expect(inspected.fonts.some((f) => f.includes('Devanagari'))).toBe(true);
    expect(fs.existsSync(tmpPath!)).toBe(true);
  });

  test('Translate hindi.pdf -> English, download, and verify embedded Noto Sans + old Hindi replaced via PyMuPDF', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await uploadFromLanding(page, 'hindi.pdf');
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();

    await openToolsIfMobile(page, isMobile);
    await page.getByTestId('tab-translate').click();

    await page.getByTestId('translate-lang-select').click();
    await page.getByTestId('translate-lang-en').click();

    await page.getByTestId('start-translate-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/translated to english/i);

    await closeToolsIfMobile(page, isMobile);

    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('download-btn').click();
    const download = await downloadPromise;
    const tmpPath = await download.path();
    expect(tmpPath).toBeTruthy();

    const inspected = inspectDownloadedPdfWithPyMuPdf(tmpPath!);
    expect(inspected.text).toContain('Translated EN');
    expect(inspected.text).not.toContain('नमस्ते');
    expect(inspected.text).not.toContain('\ufffd');
    expect(inspected.fonts.some((f) => f.includes('Noto Sans') || f.includes('NotoSans'))).toBe(true);
  });

  test('Scanned PDF suggests OCR first inside Translate tab', async ({ page, isMobile }) => {
    await page.goto('/');
    await uploadFromLanding(page, 'scanned.pdf');
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();

    await openToolsIfMobile(page, isMobile);
    await page.getByTestId('tab-translate').click();
    await expect(page.getByTestId('translate-scanned-warning')).toBeVisible();
    await page.getByTestId('translate-goto-ocr-btn').click();
    await expect(page.getByTestId('ocr-tab-content')).toBeVisible();
  });
});
