import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(__dirname, '../fixtures');
const DIST_DIR = path.resolve(__dirname, '../../frontend/dist');

async function uploadFromLanding(page: Page, fixtureName: string) {
  await page.getByTestId('landing-file-input').setInputFiles(path.join(FIXTURES, fixtureName));
}

test.describe('PDF Studio Final Phase E2E (Feature Guide, PWA, Ctrl+K, Polish)', () => {
  test('Feature Guide from Landing Help, Ctrl+K Palette, and Workspace Help', async ({
    page,
    isMobile,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');

    // 1. Open Feature Guide from Landing page Help button
    await expect(page.getByTestId('landing-help-btn')).toBeVisible();
    await page.getByTestId('landing-help-btn').click();
    await expect(page.getByTestId('help-dialog')).toBeVisible();
    await expect(page.getByTestId('feature-guide-panel')).toBeVisible();

    // Check example & one-line summary rendering
    const ocrEntry = page.getByTestId('guide-item-ocr-tesseract');
    await expect(ocrEntry).toBeVisible();
    await expect(ocrEntry).toContainText('Example:');

    // Search filters entries dynamically
    await page.getByTestId('feature-guide-search').fill('Tesseract');
    await expect(page.getByTestId('guide-item-ocr-tesseract')).toBeVisible();
    await expect(page.getByTestId('guide-item-search-replace')).toHaveCount(0);

    // Clear search and test Shortcuts tab
    await page.getByTestId('feature-guide-search').fill('');
    await expect(page.getByTestId('guide-item-search-replace')).toBeVisible();
    await page.getByTestId('help-tab-shortcuts').click();
    await expect(page.getByTestId('help-dialog')).toContainText('Ctrl+K / Cmd+K');
    await page.getByTestId('help-tab-guide').click();
    await expect(page.getByTestId('feature-guide-panel')).toBeVisible();

    // Close Help dialog
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByTestId('help-dialog')).toBeHidden();

    // 2. Upload PDF and open Feature Guide via Ctrl+K palette
    await uploadFromLanding(page, 'small.pdf');
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();

    if (isMobile) {
      await page.keyboard.press('Control+k');
    } else {
      await page.getByTestId('command-palette-btn').click();
    }
    await expect(page.getByTestId('command-palette-dialog')).toBeVisible();
    await page.getByTestId('command-palette-input').fill('Feature Guide');
    await page.getByTestId('palette-action-feature-guide').click();

    await expect(page.getByTestId('help-dialog')).toBeVisible();
    await expect(page.getByTestId('feature-guide-panel')).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();

    // 3. Re-open from Workspace Help button
    await page.getByTestId('help-btn').click();
    await expect(page.getByTestId('help-dialog')).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();

    expect(pageErrors).toEqual([]);
  });

  test('PWA icons served and production build contains manifest and service worker', async ({
    page,
  }) => {
    await page.goto('/');

    // Check PWA PNG & SVG assets over HTTP
    for (const asset of ['/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/icon.svg']) {
      const res = await page.request.get(asset);
      expect(res.status(), `asset ${asset} status`).toBe(200);
    }

    // Verify production dist PWA artifacts created by Vite build
    const manifestPath = path.join(DIST_DIR, 'manifest.webmanifest');
    const swPath = path.join(DIST_DIR, 'sw.js');
    expect(fs.existsSync(manifestPath)).toBe(true);
    expect(fs.existsSync(swPath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
    expect(manifest.name).toBe('PDF Studio');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(Array.isArray(manifest.icons)).toBe(true);
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
  });
});
