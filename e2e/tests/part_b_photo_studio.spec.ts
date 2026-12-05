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
  const tab = page.getByTestId('photo-tab-face');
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

function inspectImageViaPillow(filePath: string): { width: number; height: number; format: string } {
  const raw = execFileSync(
    VENV_PYTHON,
    [
      '-c',
      [
        'import json, sys',
        'from PIL import Image',
        'with Image.open(sys.argv[1]) as im:',
        '    print(json.dumps({"width": im.width, "height": im.height, "format": im.format}))',
      ].join('\n'),
      filePath,
    ],
    { encoding: 'utf8' },
  );
  return JSON.parse(raw.trim());
}

test.describe('Part B Photo Studio E2E (Face, Retouch & Auto Enhance)', () => {
  test('Face tab: Detect face #1, Stronger warning, CodeFormer restore + per-face compare, and 4:5 headshot crop', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.getByTestId('mode-tab-photo-studio').click();
    await page.getByTestId('photo-studio-upload-input').setInputFiles(path.join(FIXTURES, 'photo_face_synthetic.png'));
    await expect(page.getByTestId('before-after-slider')).toBeVisible({ timeout: 15000 });

    // Switch to Face tab via Quick Chip
    await page.getByTestId('chip-face-hd').click();
    await ensureToolsDrawerVisible(page, isMobile);

    // Detect Face #1
    await page.getByTestId('face-detect-btn').click();
    await expect(page.getByTestId('face-select-chip-1')).toBeVisible({ timeout: 10000 });

    // Stronger Mode warning visible
    await page.getByTestId('face-stronger-mode-switch').click();
    await expect(page.getByTestId('face-stronger-warning')).toContainText('AI may add details that were not in the original photo');

    // Apply CodeFormer restore -> per-face before/after compare rendered
    await page.getByTestId('photo-apply-btn').click();
    await expect(page.getByTestId('per-face-compare-card')).toBeVisible({ timeout: 15000 });

    // Switch to Headshot Crop (4:5) & Apply -> verify downloaded crop ratio via Pillow
    await page.getByTestId('face-action-crop').click();
    await page.getByTestId('headshot-preset-select').click();
    await page.getByRole('option', { name: /4:5/i }).click();
    await page.getByTestId('photo-apply-btn').click();

    await closeMobileDrawerIfOpen(page, isMobile);
    if (isMobile) {
      await page.getByTestId('photo-mobile-export-btn').click();
    } else {
      await page.getByTestId('photo-export-btn').click();
    }
    const dlProm = page.waitForEvent('download', { timeout: 20000 });
    await page.getByTestId('photo-export-download-btn').click();
    const dl = await dlProm;
    const dlPath = path.join(os.tmpdir(), `ps-headshot-${Date.now()}.png`);
    await dl.saveAs(dlPath);
    try {
      const info = inspectImageViaPillow(dlPath);
      const ratio = info.width / Math.max(1, info.height);
      expect(ratio).toBeGreaterThan(0.7);
      expect(ratio).toBeLessThan(0.9);
    } finally {
      fs.rmSync(dlPath, { force: true });
    }
  });

  test('Retouch tab presets & Auto Enhance one-click chain', async ({ page, isMobile }) => {
    await page.goto('/');
    await page.getByTestId('mode-tab-photo-studio').click();
    await page.getByTestId('photo-studio-upload-input').setInputFiles(path.join(FIXTURES, 'photo_face_synthetic.png'));
    await expect(page.getByTestId('before-after-slider')).toBeVisible({ timeout: 15000 });

    // 1. Retouch tab: Clean preset -> Apply -> version v1
    await page.getByTestId('chip-clean-skin').click();
    await ensureToolsDrawerVisible(page, isMobile);
    await page.getByTestId('retouch-preset-clean').click();
    await page.getByTestId('photo-apply-btn').click();
    await closeMobileDrawerIfOpen(page, isMobile);
    await expect(page.getByTestId('before-after-slider')).toContainText('Applied (320×360)', { timeout: 15000 });

    // 2. Auto Enhance chip -> enable Upscale 2x step -> Apply -> 640x720 output
    await page.getByTestId('chip-auto-enhance').click();
    await ensureToolsDrawerVisible(page, isMobile);
    await page.getByTestId('ae-step-upscale').click();
    await page.getByTestId('photo-apply-btn').click();
    await closeMobileDrawerIfOpen(page, isMobile);
    await expect(page.getByTestId('before-after-slider')).toContainText('640×720', { timeout: 25000 });

    // 3. Delete Now
    await page.getByTestId('delete-now-btn').click();
    await expect(page.getByTestId('photo-studio-choose-btn')).toBeVisible({ timeout: 10000 });
  });
});
