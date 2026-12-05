import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(__dirname, '../fixtures');
const MANDATORY_FOOTER =
  'Do not use this tool to alter official documents such as marksheets, IDs, or tickets. Forgery is illegal.';

async function uploadFromLanding(page: Page, fixtureName: string) {
  const input = page.getByTestId('landing-file-input');
  await input.setInputFiles(path.join(FIXTURES, fixtureName));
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
    await expect(page.getByTestId('right-options-panel')).toBeHidden();
  }
}

test.describe('PDF Studio Phase 1 E2E', () => {
  test('landing screen enforces footer, rejects fake/oversized files, and converts PNG', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('landing-upload')).toBeVisible();
    await expect(page.getByTestId('mandatory-footer')).toContainText(MANDATORY_FOOTER);

    // Reject fake.pdf (.txt renamed to .pdf)
    await uploadFromLanding(page, 'fake.pdf');
    await expect(page.getByTestId('toast-alert')).toContainText(/invalid pdf|magic/i);
    await expect(page.getByTestId('landing-upload')).toBeVisible();

    // Reject large.pdf (>15 MB)
    await uploadFromLanding(page, 'large.pdf');
    await expect(page.getByTestId('toast-alert')).toContainText(/15 mb|exceeds/i);
    await expect(page.getByTestId('landing-upload')).toBeVisible();

    // Convert PNG image to PDF
    await uploadFromLanding(page, 'sample.png');
    await expect(page.getByTestId('editor-workspace')).toBeVisible();
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();
  });

  test('shell layout, coming soon tabs, dark mode, Ctrl+K palette, and scanned suggestion', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await uploadFromLanding(page, 'scanned.pdf');
    await expect(page.getByTestId('editor-workspace')).toBeVisible();
    await expect(page.getByTestId('mandatory-footer')).toContainText(MANDATORY_FOOTER);

    // Theme toggle
    const initialBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await page.getByTestId('theme-toggle-btn').click();
    const toggledBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(toggledBg).not.toBe(initialBg);

    await openToolsIfMobile(page, isMobile);

    // Contextual suggestion for scanned PDF
    await expect(page.getByTestId('contextual-suggestion')).toBeVisible();

    // Active Phase 4 tabs open cleanly instead of showing coming soon
    await page.getByTestId('tab-ocr').click();
    await expect(page.getByTestId('ocr-tab-content')).toBeVisible();

    await page.getByTestId('tab-security').click();
    await expect(page.getByTestId('security-tab-content')).toBeVisible();

    await closeToolsIfMobile(page, isMobile);

    // Ctrl+K command palette switches to Pages tab
    await page.keyboard.press('ControlOrMeta+k');
    await expect(page.getByTestId('command-palette-dialog')).toBeVisible();
    await page.getByTestId('command-palette-input').fill('Open Pages');
    await page.getByTestId('palette-action-tab-pages').click();

    await openToolsIfMobile(page, isMobile);
    await expect(page.getByTestId('pages-tab-content')).toBeVisible();
  });

  test('viewer zoom, fit modes, rotate view, and multi-page text search highlights', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await uploadFromLanding(page, 'small.pdf');
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();

    // Zoom in & Fit page
    const beforeZoom = await page.getByTestId('zoom-percent-label').innerText();
    await page.getByTestId('zoom-in-btn').click();
    const afterZoom = await page.getByTestId('zoom-percent-label').innerText();
    expect(afterZoom).not.toBe(beforeZoom);

    await page.getByTestId('fit-page-btn').click();
    await page.getByTestId('rotate-view-btn').click();

    // Search text across pages
    await openToolsIfMobile(page, isMobile);
    await page.getByTestId('tab-view').click();
    await page.getByTestId('search-input').fill('alpha');

    await expect(page.getByTestId('search-results-list')).toBeVisible();
    await expect(page.getByTestId('search-result-page-1')).toContainText('2 matches');
    await expect(page.getByTestId('search-result-page-3')).toContainText('1 match');

    await closeToolsIfMobile(page, isMobile);
    await expect(page.getByTestId('active-search-highlight')).toBeVisible();
  });

  test('pages operations (add, duplicate, delete, rotate, crop, split, merge, insert), undo/redo, and download', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await uploadFromLanding(page, 'small.pdf');
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();
    await expect(page.getByTestId('pdf-page-3')).toBeAttached();

    await openToolsIfMobile(page, isMobile);
    await page.getByTestId('tab-pages').click();

    // Add blank page (3 -> 4)
    await page.getByTestId('add-blank-page-btn').click();
    await expect(page.getByTestId('pdf-page-4')).toBeAttached();

    // Undo (4 -> 3) & Redo (3 -> 4)
    await closeToolsIfMobile(page, isMobile);
    await page.getByTestId('undo-btn').click();
    await expect(page.getByTestId('pdf-page-4')).toHaveCount(0);
    await page.getByTestId('redo-btn').click();
    await expect(page.getByTestId('pdf-page-4')).toBeAttached();

    // Duplicate & Delete
    await openToolsIfMobile(page, isMobile);
    await page.getByTestId('duplicate-page-btn').click();
    await expect(page.getByTestId('pdf-page-5')).toBeAttached();

    await page.getByTestId('delete-page-btn').click();
    await expect(page.getByTestId('pdf-page-5')).toHaveCount(0);

    // Reorder page 1 down
    await page.getByTestId('panel-move-down-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/moved page 1/i);

    // Rotate & Crop
    await page.getByTestId('rotate-page-cw-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/rotated \+90/i);

    await page.getByTestId('toggle-crop-btn').click();
    await page.getByTestId('apply-crop-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/cropped/i);

    // Split by range (4 -> 2 pages)
    await page.getByTestId('split-range-input').fill('1-2');
    await page.getByTestId('split-btn').click();
    await expect(page.getByTestId('pdf-page-3')).toHaveCount(0);
    await expect(page.getByTestId('pdf-page-2')).toBeAttached();

    // Merge another PDF (table.pdf -> 3 pages)
    await page.getByTestId('merge-file-input').setInputFiles(path.join(FIXTURES, 'table.pdf'));
    await expect(page.getByTestId('pdf-page-3')).toBeAttached();

    // Insert pages from another PDF (hindi.pdf -> 4 pages)
    await page.getByTestId('insert-at-input').fill('1');
    await page.getByTestId('insert-file-input').setInputFiles(path.join(FIXTURES, 'hindi.pdf'));
    await expect(page.getByTestId('pdf-page-4')).toBeAttached();

    await closeToolsIfMobile(page, isMobile);

    // Download resulting PDF and verify magic bytes
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('download-btn').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
    const savedPath = await download.path();
    expect(savedPath).toBeTruthy();
    const header = fs.readFileSync(savedPath!).subarray(0, 5).toString('utf-8');
    expect(header).toBe('%PDF-');
  });
});
