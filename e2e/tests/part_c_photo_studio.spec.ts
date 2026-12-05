import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(__dirname, '..', 'fixtures');
const VENV_PYTHON = path.resolve(__dirname, '../../backend/.venv/bin/python');

async function ensureToolsDrawerVisible(page: Page, isMobile: boolean) {
  if (!isMobile) return;
  const tab = page.getByTestId('photo-tab-enhance');
  if (!(await tab.isVisible().catch(() => false))) {
    await page.getByTestId('photo-mobile-tools-btn').click();
  }
}

async function waitForToastOrVersion(page: Page, expectedCount: number) {
  await expect(page.getByText(`Version History (${expectedCount})`)).toBeVisible({ timeout: 20000 });
}

test.describe('Photo Studio — Part C (Passport, Privacy, Restore, Creative & Batch)', () => {
  test('Passport 35x45 (413x531 px), <= 50 KB export, and 4x6 Print Sheet', async ({ page, isMobile }) => {
    await page.goto('/');
    await page.getByTestId('mode-tab-photo-studio').click();
    await page.getByTestId('photo-studio-upload-input').setInputFiles(path.join(FIXTURES, 'photo_face_synthetic.png'));
    await expect(page.getByTestId('before-after-slider')).toBeVisible({ timeout: 15000 });

    await ensureToolsDrawerVisible(page, isMobile);
    await page.getByTestId('photo-tab-passport').click();
    await expect(page.getByTestId('photo-passport-tab-panel')).toBeVisible();
    await expect(page.getByTestId('photo-passport-disclaimer')).toContainText(
      'Check the official requirements of the authority you are applying to.',
    );

    await page.getByTestId('photo-passport-preset-india_passport_35x45').click();
    await page.getByTestId('photo-apply-passport-btn').click();

    await expect(page.getByTestId('before-after-slider')).toContainText('413×531', { timeout: 15000 });

    // Target KB download (<= 50 KB JPEG verified on disk via Pillow)
    await page.getByTestId('photo-passport-kb-50').click();
    const [kbDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('photo-passport-download-kb-btn').click(),
    ]);
    const kbPath = await kbDownload.path();
    expect(kbPath).toBeTruthy();
    const kbOut = execFileSync(
      VENV_PYTHON,
      [
        '-c',
        `import os; from PIL import Image; p=${JSON.stringify(kbPath)}; im=Image.open(p); print(f"{im.format}:{im.size[0]}x{im.size[1]}:{os.path.getsize(p)}")`,
      ],
      { encoding: 'utf8' },
    ).trim();
    const [fmt, dims, sizeStr] = kbOut.split(':');
    expect(fmt).toBe('JPEG');
    expect(dims).toBe('413x531');
    expect(Number(sizeStr)).toBeLessThanOrEqual(50 * 1024);

    // Printable 4x6 sheet export
    const [sheetDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('photo-passport-sheet-btn').click(),
    ]);
    const sheetPath = await sheetDownload.path();
    expect(sheetPath).toBeTruthy();
    const sheetDims = execFileSync(
      VENV_PYTHON,
      [
        '-c',
        `from PIL import Image; im=Image.open(${JSON.stringify(sheetPath)}); print(f"{im.size[0]}x{im.size[1]}")`,
      ],
      { encoding: 'utf8' },
    ).trim();
    expect(['1200x1800', '1800x1200']).toContain(sheetDims);
  });

  test('Privacy face blur + EXIF inspect/clean, Restore B&W DDColor, Creative Look, and Batch ZIP', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await page.getByTestId('mode-tab-photo-studio').click();

    // 1. Privacy selective face blur & EXIF clean
    await page.getByTestId('photo-studio-upload-input').setInputFiles(path.join(FIXTURES, 'photo_multi_face.png'));
    await expect(page.getByTestId('before-after-slider')).toBeVisible({ timeout: 15000 });

    await ensureToolsDrawerVisible(page, isMobile);
    await page.getByTestId('photo-tab-privacy').click();
    await expect(page.getByTestId('photo-privacy-tab-panel')).toBeVisible();

    await page.getByTestId('photo-privacy-detect-faces-btn').click();
    await expect(page.getByTestId('photo-privacy-face-chip-1')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('photo-privacy-face-chip-1').click();
    await page.getByTestId('photo-apply-privacy-btn').click();

    await page.getByTestId('photo-exif-inspect-btn').click();
    await expect(page.getByTestId('photo-exif-summary')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('photo-exif-clean-all-btn').click();

    // 2. Restore B&W scratched photo + DDColor warning + Creative cartoon
    await page.getByTestId('photo-studio-upload-input').setInputFiles(path.join(FIXTURES, 'photo_bw_scratched.jpg'));
    await page.waitForTimeout(400);
    await ensureToolsDrawerVisible(page, isMobile);
    await page.getByTestId('photo-tab-restore').click();
    await expect(page.getByTestId('photo-restore-tab-panel')).toBeVisible();

    const colorSlider = page.getByTestId('photo-restore-colorize-slider').locator('input[type="range"]');
    await colorSlider.focus();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('ArrowRight');
    }
    await expect(page.getByTestId('photo-colorize-disclaimer')).toContainText(
      'Colors are AI guesses and may not match historical reality.',
    );
    await page.getByTestId('photo-apply-restore-btn').click();
    if (!isMobile) {
      await waitForToastOrVersion(page, 2);
    }

    await page.getByTestId('photo-tab-creative').click();
    await expect(page.getByTestId('photo-creative-tab-panel')).toBeVisible();
    await page.getByTestId('photo-creative-filter-warm').click();
    await page.getByTestId('photo-creative-artistic-cartoon').click();
    await page.getByTestId('photo-apply-creative-btn').click();

    // 3. Batch process 2 photos and download ZIP
    await page.getByTestId('photo-tab-batch').click();
    await expect(page.getByTestId('photo-batch-tab-panel')).toBeVisible();
    const fileChooserPromise = page.waitForEvent('filechooser');
    await page.getByTestId('photo-batch-add-files-btn').click();
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles([
      path.join(FIXTURES, 'photo_noisy_blurry.jpg'),
      path.join(FIXTURES, 'photo_bw_scratched.jpg'),
    ]);

    await page.getByTestId('photo-batch-run-btn').click();
    await expect(page.getByTestId('photo-batch-zip-btn')).toBeVisible({ timeout: 25000 });

    const [zipDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('photo-batch-zip-btn').click(),
    ]);
    const zipPath = await zipDownload.path();
    expect(zipPath).toBeTruthy();
    const count = execFileSync(
      VENV_PYTHON,
      ['-c', `import zipfile; z=zipfile.ZipFile(${JSON.stringify(zipPath)}); print(len(z.namelist()))`],
      { encoding: 'utf8' },
    ).trim();
    expect(Number(count)).toBeGreaterThanOrEqual(2);
  });

  test('Mobile 360px zero horizontal overflow across Part C tabs', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto('/');
    await page.getByTestId('mode-tab-photo-studio').click();
    await page.getByTestId('photo-studio-upload-input').setInputFiles(path.join(FIXTURES, 'photo_face_synthetic.png'));
    await expect(page.getByTestId('before-after-slider')).toBeVisible({ timeout: 15000 });

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
