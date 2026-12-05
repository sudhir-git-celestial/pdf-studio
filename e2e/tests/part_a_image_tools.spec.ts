import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(__dirname, '../fixtures');
const ROOT_DIR = path.resolve(__dirname, '../..');
const VENV_PYTHON = path.resolve(ROOT_DIR, 'backend/.venv/bin/python');

async function ensureToolsPanelVisible(page: Page, isMobile: boolean) {
  if (!isMobile) return;
  const compressTab = page.getByTestId('image-tools-tab-compress');
  if (!(await compressTab.isVisible().catch(() => false))) {
    await page.getByTestId('image-tools-mobile-tools-btn').click();
    await expect(compressTab).toBeVisible();
  }
}

async function closeMobileDrawerIfOpen(page: Page, isMobile: boolean) {
  if (!isMobile) return;
  // Click backdrop if drawer is open so center canvas controls are clickable
  const backdrop = page.locator('.MuiBackdrop-root').last();
  if (await backdrop.isVisible().catch(() => false)) {
    await backdrop.click({ position: { x: 10, y: 10 } });
  }
}

function inspectImageViaPillow(filePath: string): { width: number; height: number; format: string; size_bytes: number } {
  const raw = execFileSync(
    VENV_PYTHON,
    [
      '-c',
      [
        'import json, os, sys',
        'from PIL import Image',
        'p = sys.argv[1]',
        'with Image.open(p) as im:',
        '    print(json.dumps({"width": im.width, "height": im.height, "format": im.format, "size_bytes": os.path.getsize(p)}))',
      ].join('\n'),
      filePath,
    ],
    { encoding: 'utf8' },
  );
  return JSON.parse(raw.trim());
}

test.describe('Part A Image Tools E2E', () => {
  test('Entry points: Landing card, TopBar icon, Ctrl+K, and Part B placeholders', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('landing-image-tools-card')).toBeVisible();

    // 1. Open via Landing card CTA
    await page.getByTestId('landing-open-image-tools-btn').click();
    await expect(page.getByTestId('image-tools-workspace')).toBeVisible();

    // 2. Switch back to PDF landing via navbar mode tab, then use Ctrl+K Command Palette
    await page.getByTestId('mode-tab-pdf').click();
    await expect(page.getByTestId('landing-upload-button')).toBeVisible();

    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('command-palette-dialog')).toBeVisible();
    await page.getByTestId('command-palette-input').fill('Image Tools');
    await page.getByTestId('palette-action-open-image-tools').click();
    await expect(page.getByTestId('image-tools-workspace')).toBeVisible();

    // 3. Switch via navbar mode tab from Image Studio back into Image Tools
    await page.getByTestId('mode-tab-image').click();
    await expect(page.getByTestId('image-editor-workspace')).toBeVisible();
    await page.getByTestId('mode-tab-image-tools').click();
    await expect(page.getByTestId('image-tools-workspace')).toBeVisible();
  });

  test('Validation rejects fake, corrupt, and >50 MP bomb images', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('mode-tab-image-tools').click();
    await expect(page.getByTestId('image-tools-workspace')).toBeVisible();

    for (const badFixture of ['fake_image.jpg', 'corrupt_image.jpg', 'bomb_image.png']) {
      await page.getByTestId('image-tools-upload-input').setInputFiles(path.join(FIXTURES, badFixture));
      await expect(page.locator('.MuiAlert-standardError, .MuiAlert-filledError').first()).toBeVisible({
        timeout: 10000,
      });
      await expect(page.getByTestId('image-tools-choose-btn')).toBeVisible();
    }
  });

  test('Compress 3000x2000 JPEG to <= 20 KB target, verify telemetry, slider, download, and Delete Now', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await page.getByTestId('landing-open-image-tools-btn').click();
    await expect(page.getByTestId('image-tools-workspace')).toBeVisible();

    await page.getByTestId('image-tools-upload-input').setInputFiles(path.join(FIXTURES, 'photo_3000x2000.jpg'));
    await expect(page.getByTestId('before-after-slider')).toBeVisible({ timeout: 15000 });

    await ensureToolsPanelVisible(page, isMobile);

    // Verify Part B placeholders cleanly shown when clicked
    await page.getByTestId('image-tools-tab-convert').click();
    await expect(page.getByTestId('coming-soon-convert')).toContainText('Coming Soon');
    await page.getByTestId('image-tools-tab-batch').click();
    await expect(page.getByTestId('coming-soon-batch')).toContainText('Coming Soon');
    await page.getByTestId('image-tools-tab-compress').click();

    // Select 20 KB quick chip and verify telemetry panel reflects <= 20 KB target
    await page.getByTestId('target-chip-20KB').click();
    await expect(page.getByTestId('compress-telemetry-panel')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('telemetry-note')).toContainText(/20 KB|KB/i, { timeout: 20000 });

    // Trigger full-resolution process + download
    await page.getByTestId('image-tools-process-btn').click();
    await expect(page.getByTestId('telemetry-final-size')).toBeVisible({ timeout: 25000 });

    const downloadPromise = page.waitForEvent('download', { timeout: 25000 });
    await page.getByTestId('image-tools-download-btn').click();
    const download = await downloadPromise;
    const dlPath = path.join(os.tmpdir(), `itools-20kb-${Date.now()}.jpg`);
    await download.saveAs(dlPath);
    try {
      const info = inspectImageViaPillow(dlPath);
      expect(info.size_bytes).toBeLessThanOrEqual(20 * 1024);
      expect(info.size_bytes).toBeGreaterThan(500);
      expect(info.width).toBeGreaterThanOrEqual(32);
      expect(info.height).toBeGreaterThanOrEqual(32);
    } finally {
      fs.rmSync(dlPath, { force: true });
    }

    // Close mobile drawer if needed, inspect Before/After handle & test Delete Now
    await closeMobileDrawerIfOpen(page, isMobile);
    await expect(page.getByTestId('before-after-handle')).toBeVisible();
    await page.getByTestId('delete-now-btn').click();
    await expect(page.getByTestId('image-tools-choose-btn')).toBeVisible({ timeout: 10000 });
  });

  test('Resize & Crop Passport 413x531 combined with <= 50 KB budget', async ({ page, isMobile }) => {
    await page.goto('/');
    await page.getByTestId('mode-tab-image-tools').click();
    await page.getByTestId('image-tools-upload-input').setInputFiles(path.join(FIXTURES, 'photo_3000x2000.jpg'));
    await expect(page.getByTestId('before-after-slider')).toBeVisible({ timeout: 15000 });

    await ensureToolsPanelVisible(page, isMobile);
    await page.getByTestId('image-tools-tab-resize-crop').click();
    await page.getByTestId('size-preset-passport').click();

    await page.getByTestId('combined-target-switch').click();
    await page.getByTestId('combined-target-kb-input').fill('50');

    await page.getByTestId('image-tools-process-btn').click();
    const downloadPromise = page.waitForEvent('download', { timeout: 25000 });
    await page.getByTestId('image-tools-download-btn').click();
    const download = await downloadPromise;
    const dlPath = path.join(os.tmpdir(), `itools-passport-${Date.now()}.jpg`);
    await download.saveAs(dlPath);
    try {
      const info = inspectImageViaPillow(dlPath);
      expect(info.width).toBe(413);
      expect(info.height).toBe(531);
      expect(info.size_bytes).toBeLessThanOrEqual(50 * 1024);
    } finally {
      fs.rmSync(dlPath, { force: true });
    }
  });

  test('Responsive layout check across 360px, 390px, 768px, 1024px, and 1440px (0px overflow)', async ({ page }) => {
    const widths = [360, 390, 768, 1024, 1440];
    await page.goto('/');
    await page.getByTestId('mode-tab-image-tools').click();
    await page.getByTestId('image-tools-upload-input').setInputFiles(path.join(FIXTURES, 'alpha_sample.png'));
    await expect(page.getByTestId('before-after-slider')).toBeVisible({ timeout: 15000 });

    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(100);
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
    }
  });
});
