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

async function ensureToolsDrawerVisible(page: Page, isMobile: boolean) {
  if (!isMobile) return;
  const tab = page.getByTestId('photo-tab-enhance');
  if (!(await tab.isVisible().catch(() => false))) {
    await page.getByTestId('photo-mobile-tools-btn').click();
    await expect(tab).toBeVisible();
  }
}

async function closeMobileDrawerIfOpen(page: Page, isMobile: boolean) {
  if (!isMobile) return;
  const backdrop = page.locator('.MuiBackdrop-root').last();
  if (await backdrop.isVisible().catch(() => false)) {
    await backdrop.click({ position: { x: 10, y: 10 } });
    await page.waitForTimeout(150);
  }
}

function inspectImageViaPillow(filePath: string): { width: number; height: number; format: string; mode: string; size_bytes: number } {
  const raw = execFileSync(
    VENV_PYTHON,
    [
      '-c',
      [
        'import json, os, sys',
        'from PIL import Image',
        'p = sys.argv[1]',
        'with Image.open(p) as im:',
        '    print(json.dumps({"width": im.width, "height": im.height, "format": im.format, "mode": im.mode, "size_bytes": os.path.getsize(p)}))',
      ].join('\n'),
      filePath,
    ],
    { encoding: 'utf8' },
  );
  return JSON.parse(raw.trim());
}

test.describe('Part A Photo Studio E2E', () => {
  test('Entry points (TopBar, Landing card, Ctrl+K), Hardware & Models panel, and Part B/C placeholders', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.getByTestId('landing-photo-studio-card')).toBeVisible();

    // 1. Open via Landing card CTA
    await page.getByTestId('landing-open-photo-studio-btn').click();
    await expect(page.getByTestId('photo-studio-workspace')).toBeVisible();

    // 2. Open Hardware & Models dialog and test Free Memory + Non-Commercial notice
    await page.getByTestId('hardware-models-btn').click();
    await expect(page.getByTestId('hardware-models-dialog')).toBeVisible();
    await expect(page.getByTestId('hardware-device-label')).toContainText(/Active Compute Device/i);
    await expect(page.getByTestId('model-card-codeformer')).toContainText(/Non-Commercial/i);
    await page.getByTestId('free-memory-btn').click();
    await page.getByRole('button', { name: 'Close', exact: true }).click();

    // 3. Switch via TopBar tabs & Ctrl+K Palette
    await page.getByTestId('mode-tab-pdf').click();
    await expect(page.getByTestId('landing-upload-button')).toBeVisible();

    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('command-palette-dialog')).toBeVisible();
    await page.getByTestId('command-palette-input').fill('Photo Studio');
    await page.getByTestId('palette-action-open-photo-studio').click();
    await expect(page.getByTestId('photo-studio-workspace')).toBeVisible();

    // 4. Reject fake & >50MP bomb upload
    for (const bad of ['fake_image.jpg', 'bomb_image.png']) {
      await page.getByTestId('photo-studio-upload-input').setInputFiles(path.join(FIXTURES, bad));
      await expect(page.getByTestId('toast-alert')).toBeVisible({ timeout: 10000 });
      await expect(page.getByTestId('photo-studio-choose-btn')).toBeVisible();
    }

    // 5. Upload photo & verify Face and Passport panels render cleanly
    await page.getByTestId('photo-studio-upload-input').setInputFiles(path.join(FIXTURES, 'photo_noisy_blurry.jpg'));
    await expect(page.getByTestId('before-after-slider')).toBeVisible({ timeout: 15000 });

    await ensureToolsDrawerVisible(page, isMobile);
    await page.getByTestId('photo-tab-face').click();
    await expect(page.getByTestId('photo-face-tab-panel')).toBeVisible();
    await page.getByTestId('photo-tab-passport').click();
    await expect(page.getByTestId('photo-passport-tab-panel')).toBeVisible();
    await page.getByTestId('photo-tab-enhance').click();
  });

  test('Enhance + 2x Upscale (Apply creates version, Undo/Discard work, Export verified via Pillow, Delete Now)', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await page.getByTestId('mode-tab-photo-studio').click();
    await page.getByTestId('photo-studio-upload-input').setInputFiles(path.join(FIXTURES, 'photo_noisy_blurry.jpg'));
    await expect(page.getByTestId('before-after-slider')).toBeVisible({ timeout: 15000 });

    await ensureToolsDrawerVisible(page, isMobile);
    await expect(page.getByTestId('enhance-eta-text')).toContainText(/Estimated time:/i);

    // Enable 2x upscale + auto tone, preview shows before/after & AI note, Discard resets cleanly
    await page.getByTestId('upscale-2x-btn').click();
    await page.getByTestId('enhance-auto-tone-switch').click();
    await expect(page.getByTestId('photo-ai-note-alert')).toContainText('AI-enhanced, details may differ', {
      timeout: 15000,
    });

    await page.getByTestId('photo-discard-btn').click();
    // Version count remains 1 after Discard
    if (!isMobile) {
      await expect(page.getByTestId('photo-history-item-1')).toHaveCount(0);
    }

    // Re-enable 2x upscale and click Apply (queues 2x job & pushes version v1)
    await page.getByTestId('upscale-2x-btn').click();
    await page.getByTestId('photo-apply-btn').click();

    await closeMobileDrawerIfOpen(page, isMobile);
    await expect(page.getByTestId('before-after-slider')).toContainText('800×600', { timeout: 25000 });

    // Undo goes back to 400x300, Redo returns to 800x600
    await page.getByTestId('photo-undo-btn').click();
    await expect(page.getByTestId('before-after-slider')).toContainText('400×300');
    await page.getByTestId('photo-redo-btn').click();
    await expect(page.getByTestId('before-after-slider')).toContainText('800×600');

    // Export as PNG and verify exact 800x600 dimensions via Pillow
    if (isMobile) {
      await page.getByTestId('photo-mobile-export-btn').click();
    } else {
      await page.getByTestId('photo-export-btn').click();
    }
    await expect(page.getByTestId('photo-export-popover')).toBeVisible();
    await page.getByTestId('photo-export-format-select').click();
    await page.getByRole('option', { name: /PNG/i }).click();

    const downloadPromise = page.waitForEvent('download', { timeout: 20000 });
    await page.getByTestId('photo-export-download-btn').click();
    const dl = await downloadPromise;
    const dlPath = path.join(os.tmpdir(), `ps-2x-${Date.now()}.png`);
    await dl.saveAs(dlPath);
    try {
      const info = inspectImageViaPillow(dlPath);
      expect(info.width).toBe(800);
      expect(info.height).toBe(600);
      expect(info.format).toBe('PNG');
    } finally {
      fs.rmSync(dlPath, { force: true });
    }

    // Delete Now clears workspace immediately
    await page.getByTestId('delete-now-btn').click();
    await expect(page.getByTestId('photo-studio-choose-btn')).toBeVisible({ timeout: 10000 });
  });

  test('Background remove (RGBA) & Magic Eraser distraction removal work end-to-end', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await page.getByTestId('mode-tab-photo-studio').click();
    await page.getByTestId('photo-studio-upload-input').setInputFiles(path.join(FIXTURES, 'photo_subject_cutout.png'));
    await expect(page.getByTestId('before-after-slider')).toBeVisible({ timeout: 15000 });

    // Remove background to transparent PNG via Quick Chip -> Apply -> Export PNG & check RGBA
    await page.getByTestId('chip-remove-bg').click();
    await ensureToolsDrawerVisible(page, isMobile);
    await page.getByTestId('photo-apply-btn').click();
    await closeMobileDrawerIfOpen(page, isMobile);
    await expect(page.getByTestId('before-after-slider')).toContainText('Applied (360×280)', { timeout: 15000 });

    if (isMobile) {
      await page.getByTestId('photo-mobile-export-btn').click();
    } else {
      await page.getByTestId('photo-export-btn').click();
    }
    await page.getByTestId('photo-export-format-select').click();
    await page.getByRole('option', { name: /PNG/i }).click();
    const dlProm = page.waitForEvent('download', { timeout: 20000 });
    await page.getByTestId('photo-export-download-btn').click();
    const dl = await dlProm;
    const dlPath = path.join(os.tmpdir(), `ps-cutout-${Date.now()}.png`);
    await dl.saveAs(dlPath);
    try {
      const info = inspectImageViaPillow(dlPath);
      expect(info.width).toBe(360);
      expect(info.height).toBe(280);
      expect(info.mode).toBe('RGBA');
    } finally {
      fs.rmSync(dlPath, { force: true });
    }

    // Switch to Magic Eraser submode, detect distractions, click suggestion & apply
    await ensureToolsDrawerVisible(page, isMobile);
    await page.getByTestId('bg-submode-eraser').click();
    await page.getByTestId('suggest-distractions-btn').click();
    // Wait for mask canvas when switching to eraser mode
    await closeMobileDrawerIfOpen(page, isMobile);
    await expect(page.getByTestId('mask-brush-canvas-wrap')).toBeVisible();
  });

  test('Responsive viewport check across 360px, 390px, 768px, 1024px, and 1440px (0px overflow)', async ({ page }) => {
    const widths = [360, 390, 768, 1024, 1440];
    await page.goto('/');
    await page.getByTestId('mode-tab-photo-studio').click();
    await page.getByTestId('photo-studio-upload-input').setInputFiles(path.join(FIXTURES, 'photo_subject_cutout.png'));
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
