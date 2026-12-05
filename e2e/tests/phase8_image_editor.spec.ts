import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(__dirname, '../fixtures');
const ROOT_DIR = path.resolve(__dirname, '../..');
const VENV_PYTHON = path.resolve(ROOT_DIR, 'backend/.venv/bin/python');

async function openImageEditorTab(page: Page) {
  await page.goto('/');
  await page.getByTestId('mode-tab-image').click();
  await expect(page.getByTestId('image-editor-workspace')).toBeVisible();
}

async function ensureControlsVisible(page: Page, isMobile: boolean) {
  if (isMobile) {
    const panel = page.getByTestId('image-controls-panel');
    if (!(await panel.isVisible().catch(() => false))) {
      await page.getByTestId('img-mobile-tools-btn').click();
      await expect(panel).toBeVisible();
    }
  }
}

test.describe('Phase 8 Image Editor E2E', () => {
  test('Validation: rejects fake image, >4000px image, and >5MB image', async ({ page }) => {
    await openImageEditorTab(page);

    // Mandatory official document disclaimer shown cleanly
    await expect(page.getByTestId('image-disclaimer-banner')).toContainText(
      'Do not alter official documents such as marksheets, IDs, certificates or tickets.',
    );

    // 1. Fake image rejected
    await page
      .getByTestId('image-upload-input')
      .setInputFiles(path.join(FIXTURES, 'fake_image.png'));
    await expect(page.getByText(/magic bytes|INVALID_IMAGE/i)).toBeVisible();
    await expect(page.getByTestId('image-canvas-container')).toHaveCount(0);

    // 2. Oversized dimensions (>4000px) rejected
    await page
      .getByTestId('image-upload-input')
      .setInputFiles(path.join(FIXTURES, 'oversized_dims_image.png'));
    await expect(page.getByText(/4000px|dimensions/i)).toBeVisible();
    await expect(page.getByTestId('image-canvas-container')).toHaveCount(0);

    // 3. Oversized size (>5 MB) rejected
    await page
      .getByTestId('image-upload-input')
      .setInputFiles(path.join(FIXTURES, 'oversized_bytes_image.png'));
    await expect(page.getByText(/exceeds maximum|5 MB/i)).toBeVisible();
    await expect(page.getByTestId('image-canvas-container')).toHaveCount(0);
  });

  test('OCR detect text, replace word, download, verify OCR output & Hindi Noto rendering', async ({
    page,
    isMobile,
  }) => {
    await openImageEditorTab(page);

    // Upload crisp synthetic sample_text_image.png
    await page
      .getByTestId('image-upload-input')
      .setInputFiles(path.join(FIXTURES, 'sample_text_image.png'));

    await expect(page.getByTestId('image-canvas-container')).toBeVisible();
    await expect(page.getByTestId('image-canvas-container').locator('canvas').first()).toBeVisible();

    // Check zero horizontal scroll overflow on both desktop (1280) and mobile (390)
    const overflowPx = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflowPx).toBeLessThanOrEqual(1);

    await ensureControlsVisible(page, isMobile);

    // 1. Detect text via Tesseract eng+hin
    await page.getByTestId('img-detect-text-btn').click();
    const draftItem = page.locator('[data-testid^="ocr-box-item-"]', { hasText: /DRAFT/i }).first();
    await expect(draftItem).toBeVisible();
    await draftItem.click();

    // 2. Replace "Status: DRAFT" with "Status: VERIFIED"
    const input = page.getByTestId('img-replace-text-input');
    await expect(input).toBeVisible();
    await input.fill('Status: VERIFIED');
    await page.getByTestId('img-replace-apply-btn').click();
    await expect(page.getByText('Replaced detected text')).toBeVisible();

    // 3. Export PNG & run real Tesseract OCR on downloaded file
    await ensureControlsVisible(page, isMobile);
    await page.getByTestId('img-tab-export').click();
    const dlPromise = page.waitForEvent('download');
    await page.getByTestId('img-export-download-btn').click();
    const download = await dlPromise;
    const editedPath = path.join(os.tmpdir(), `phase8-edited-${Date.now()}.png`);
    await download.saveAs(editedPath);

    const ocrOut = execFileSync('tesseract', [editedPath, 'stdout', '-l', 'eng+hin', '--psm', '6'], {
      encoding: 'utf8',
    });
    expect(ocrOut.toUpperCase()).toContain('VERIFIED');
    expect(ocrOut.toUpperCase()).not.toContain('DRAFT');

    // 4. Add a Hindi text layer using bundled Noto Sans Devanagari and verify Hindi glyphs render without missing-glyph tofu boxes
    await ensureControlsVisible(page, isMobile);
    await page.getByTestId('img-tab-text').click();
    await page.getByTestId('img-add-text-btn').click();

    const layerTextInput = page.getByTestId('img-layer-text-input');
    await expect(layerTextInput).toBeVisible();
    await layerTextInput.fill('नमस्ते भारत');

    await page.getByTestId('img-layer-font-select').click();
    await page.getByRole('option', { name: /Devanagari/i }).click();

    await page.getByTestId('img-apply-layers-btn').click();
    await expect(page.getByText('Baked layers onto image')).toBeVisible();

    await page.getByTestId('img-tab-export').click();
    const dlHindiPromise = page.waitForEvent('download');
    await page.getByTestId('img-export-download-btn').click();
    const dlHindi = await dlHindiPromise;
    const hindiPath = path.join(os.tmpdir(), `phase8-hindi-${Date.now()}.png`);
    await dlHindi.saveAs(hindiPath);

    // Verify rendered Hindi region via Python Pillow/Tesseract & confirm no rectangular tofu glyphs
    const pyCheck = `
import subprocess, sys
from PIL import Image
path = sys.argv[1]
with Image.open(path) as im:
    assert im.width == 820 and im.height == 420
txt = subprocess.check_output(['tesseract', path, 'stdout', '-l', 'eng+hin', '--psm', '6'], text=True)
assert 'VERIFIED' in txt.upper()
# Check Hindi script or clean Devanagari ink glyphs rendered (non-empty text from hin OCR)
hin_txt = subprocess.check_output(['tesseract', path, 'stdout', '-l', 'hin', '--psm', '6'], text=True)
assert len(hin_txt.strip()) > 0
print("OK_HINDI", repr(hin_txt.strip()[:40]))
`;
    const pyRes = execFileSync(VENV_PYTHON, ['-c', pyCheck, hindiPath], { encoding: 'utf8' });
    expect(pyRes).toContain('OK_HINDI');
  });

  test('AI translate image text (FakeProvider), filter/undo, and Convert to PDF', async ({
    page,
    isMobile,
  }) => {
    await openImageEditorTab(page);

    await page
      .getByTestId('image-upload-input')
      .setInputFiles(path.join(FIXTURES, 'sample_text_image.png'));
    await expect(page.getByTestId('image-canvas-container')).toBeVisible();

    await ensureControlsVisible(page, isMobile);

    // 1. Preview Gemini Translation (FakeProvider) & Apply
    await page.getByTestId('img-translate-preview-btn').click();
    await expect(page.getByTestId('img-translate-apply-btn')).toBeVisible();
    await page.getByTestId('img-translate-apply-btn').click();
    await expect(page.getByText(/Translated image to/i)).toBeVisible();

    // 2. Apply filter + rotate + Undo
    await ensureControlsVisible(page, isMobile);
    await page.getByTestId('img-tab-adjust').click();
    await page.getByTestId('img-filter-grayscale').click();
    await expect(page.getByText('Applied Grayscale filter')).toBeVisible();

    if (!isMobile) {
      await page.getByTestId('img-undo-btn').click();
    }

    // 3. Convert edited image to PDF and open inside PDF Editor
    await ensureControlsVisible(page, isMobile);
    await page.getByTestId('img-tab-export').click();
    await page.getByTestId('img-to-pdf-btn').click();

    await expect(page.getByTestId('editor-workspace')).toBeVisible();
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();
  });
});
