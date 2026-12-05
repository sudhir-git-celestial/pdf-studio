import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(__dirname, '../fixtures');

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
    await expect(page.getByTestId('right-options-panel')).toBeHidden();
  }
}

test.describe('PDF Studio Phase 2 E2E (Text & Images)', () => {
  test('text search & replace, click-to-edit block, add Hindi textbox, and extract text', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await uploadFromLanding(page, 'small.pdf');
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();

    await openToolsIfMobile(page, isMobile);
    await page.getByTestId('tab-text').click();
    await expect(page.getByTestId('text-tab-content')).toBeVisible();

    // 1. Search & Replace
    await page.getByTestId('replace-search-input').fill('alpha');
    await page.getByTestId('replace-with-input').fill('sigma');
    await page.getByTestId('replace-submit-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/replaced/i);

    // 2. Click-to-edit text block
    await page.getByTestId('toggle-click-to-edit-btn').click();
    await closeToolsIfMobile(page, isMobile);
    const firstBlock = page.locator('[data-testid^="canvas-text-block-"]').first();
    await expect(firstBlock).toBeVisible();
    await firstBlock.click();
    await openToolsIfMobile(page, isMobile);
    await expect(page.getByTestId('block-editor-form')).toBeVisible();
    await page.getByTestId('block-edit-textarea').fill('Edited Header Block');
    await page.getByTestId('save-text-block-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/updated text block/i);

    // 3. Add Hindi Textbox with real-time canvas drag positioning
    await page.getByText('Add Textbox (English / Hindi)').click();
    await page.getByTestId('add-textbox-input').fill('नमस्ते भारत');
    if (!isMobile) {
      const overlay = page.getByTestId('textbox-preview-overlay');
      await expect(overlay).toBeVisible();
      await expect(overlay).toContainText('नमस्ते भारत');
      const beforeBox = await overlay.boundingBox();
      expect(beforeBox).not.toBeNull();
      if (beforeBox) {
        await page.mouse.move(beforeBox.x + beforeBox.width / 2, beforeBox.y + beforeBox.height / 2);
        await page.mouse.down();
        await page.mouse.move(beforeBox.x + beforeBox.width / 2 + 40, beforeBox.y + beforeBox.height / 2 + 50, { steps: 5 });
        await page.mouse.up();
        const afterBox = await overlay.boundingBox();
        expect(afterBox).not.toBeNull();
        if (afterBox) {
          expect(afterBox.x).toBeGreaterThan(beforeBox.x + 20);
          expect(afterBox.y).toBeGreaterThan(beforeBox.y + 30);
        }
      }
    }
    await page.getByTestId('add-textbox-submit-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/added textbox/i);

    // 4. Extract Text (plain)
    await page.getByText('Extract Text').click();
    await page.getByTestId('extract-text-btn').click();
    await expect(page.getByTestId('extracted-text-output')).toBeVisible();
    const extracted = await page.getByTestId('extracted-text-output').inputValue();
    expect(extracted).toContain('sigma');
    expect(extracted).toContain('नमस्ते भारत');
  });

  test('detect tables and export CSV and Excel (.xlsx)', async ({ page, isMobile }) => {
    await page.goto('/');
    await uploadFromLanding(page, 'table.pdf');
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();

    await openToolsIfMobile(page, isMobile);
    await page.getByTestId('tab-text').click();
    await page.getByText('Tables & Export').click();
    await page.getByTestId('detect-tables-btn').click();
    await expect(page.getByTestId('tables-found-summary')).toContainText(/found 1 table/i);

    const csvDownloadPromise = page.waitForEvent('download');
    await page.getByTestId('export-tables-csv-btn').click();
    const csvDownload = await csvDownloadPromise;
    expect(csvDownload.suggestedFilename()).toMatch(/\.csv$/i);
    const csvPath = await csvDownload.path();
    expect(fs.readFileSync(csvPath!, 'utf-8')).toContain('Notebook');

    const xlsxDownloadPromise = page.waitForEvent('download');
    await page.getByTestId('export-tables-xlsx-btn').click();
    const xlsxDownload = await xlsxDownloadPromise;
    expect(xlsxDownload.suggestedFilename()).toMatch(/\.xlsx$/i);
    const xlsxPath = await xlsxDownload.path();
    expect(fs.readFileSync(xlsxPath!).subarray(0, 2).toString('utf-8')).toBe('PK');
  });

  test('images insert (drag & resize), replace, delete, extract all, and export pages PNG/JPG', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await uploadFromLanding(page, 'small.pdf');
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();

    await openToolsIfMobile(page, isMobile);
    await page.getByTestId('tab-images').click();
    await expect(page.getByTestId('images-tab-content')).toBeVisible();

    // 1. Insert Image with canvas drag & resize
    await page
      .getByTestId('insert-image-file-input')
      .setInputFiles(path.join(FIXTURES, 'sample.png'));
    await expect(page.getByTestId('image-draft-controls')).toBeVisible();

    await closeToolsIfMobile(page, isMobile);
    const draftOverlay = page.getByTestId('image-draft-overlay');
    await expect(draftOverlay).toBeVisible();
    const box = await draftOverlay.boundingBox();
    expect(box).toBeTruthy();

    // Drag overlay slightly
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.mouse.move(box!.x + box!.width / 2 + 20, box!.y + box!.height / 2 + 20);
    await page.mouse.up();

    // Resize via corner handle
    const handle = page.getByTestId('image-resize-handle');
    const hbox = await handle.boundingBox();
    expect(hbox).toBeTruthy();
    await page.mouse.move(hbox!.x + hbox!.width / 2, hbox!.y + hbox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(hbox!.x + 25, hbox!.y + 25);
    await page.mouse.up();

    await openToolsIfMobile(page, isMobile);
    await page.getByTestId('apply-insert-image-btn').click();
    await expect(page.getByTestId('embedded-images-list')).toBeVisible();

    // 2. Extract all images ZIP
    const zipPromise = page.waitForEvent('download');
    await page.getByTestId('extract-all-images-btn').click();
    const zipDownload = await zipPromise;
    expect(zipDownload.suggestedFilename()).toMatch(/\.zip$/i);
    const zipPath = await zipDownload.path();
    expect(fs.readFileSync(zipPath!).subarray(0, 2).toString('utf-8')).toBe('PK');

    // 3. Replace image via file chooser
    const chooserPromise = page.waitForEvent('filechooser');
    await page.locator('[data-testid^="replace-image-btn-"]').first().click();
    const chooser = await chooserPromise;
    await chooser.setFiles(path.join(FIXTURES, 'sample.png'));
    await expect(page.getByTestId('toast-alert')).toContainText(/replaced image/i);

    // 4. Delete image
    await page.locator('[data-testid^="delete-image-btn-"]').first().click();
    await expect(page.getByTestId('no-embedded-images')).toBeVisible();

    // 5. Export pages to PNG with Grayscale toggle
    await page.getByTestId('export-img-pages-input').fill('1');
    await page.getByTestId('export-img-grayscale-switch').click();
    const pngPromise = page.waitForEvent('download');
    await page.getByTestId('export-pages-img-btn').click();
    const pngDownload = await pngPromise;
    expect(pngDownload.suggestedFilename()).toMatch(/\.png$/i);
  });
});
