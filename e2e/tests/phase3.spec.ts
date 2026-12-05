import { expect, test, type Page } from '@playwright/test';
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

test.describe('PDF Studio Phase 3 E2E (Annotate, Pages Extras, Forms, Links)', () => {
  test('annotate: highlight, stamp, freehand ink draw, edit/delete, and text watermark', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await uploadFromLanding(page, 'small.pdf');
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();

    await openToolsIfMobile(page, isMobile);
    await page.getByTestId('tab-annotate').click();
    await expect(page.getByTestId('annotate-tab-content')).toBeVisible();

    // 1. Highlight matching text
    await page.getByTestId('annot-search-text-input').fill('alpha');
    await page.getByTestId('annot-content-input').fill('Key term');
    await page.getByTestId('add-annot-submit-btn').click();
    await expect(page.getByTestId('annotations-list')).toBeVisible();

    // 2. Stamp annotation
    await page.getByTestId('annot-type-select').click();
    await page.getByRole('option', { name: 'Stamp' }).click();
    await page.getByTestId('add-annot-submit-btn').click();

    // 3. Freehand Ink annotation on canvas
    await page.getByTestId('annot-type-select').click();
    await page.getByRole('option', { name: 'Freehand Ink' }).click();
    await page.getByTestId('toggle-ink-draw-btn').click();
    await closeToolsIfMobile(page, isMobile);

    const inkOverlay = page.getByTestId('ink-draw-overlay');
    await expect(inkOverlay).toBeVisible();
    const box = await inkOverlay.boundingBox();
    expect(box).toBeTruthy();
    await page.mouse.move(box!.x + box!.width * 0.2, box!.y + box!.height * 0.4);
    await page.mouse.down();
    await page.mouse.move(box!.x + box!.width * 0.4, box!.y + box!.height * 0.5);
    await page.mouse.up();

    await openToolsIfMobile(page, isMobile);
    await page.getByTestId('add-annot-submit-btn').click();
    await expect(page.locator('[data-testid^="annotation-item-"]')).toHaveCount(3);

    // 4. Edit & Delete annotation
    await page.locator('[data-testid^="edit-annot-btn-"]').first().click();
    await page.getByTestId('edit-annot-content-input').fill('Updated highlight note');
    await page.getByTestId('save-edit-annot-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/updated annotation/i);

    await page.locator('[data-testid^="delete-annot-btn-"]').first().click();
    await expect(page.locator('[data-testid^="annotation-item-"]')).toHaveCount(2);

    // 5. Text Watermark
    await page.getByText('Watermarks (Text & Image)').click();
    await page.getByTestId('watermark-text-input').fill('SAMPLE DRAFT');
    await page.getByTestId('apply-text-watermark-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/applied text watermark/i);
  });

  test('pages extras: page numbers, headers/footers, Bates stamp, page labels, and N-up layout', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await uploadFromLanding(page, 'small.pdf');
    await expect(page.getByTestId('pdf-page-3')).toBeAttached();

    await openToolsIfMobile(page, isMobile);
    await page.getByTestId('tab-pages').click();

    await page.getByText('Page Numbers', { exact: true }).click();
    await page.getByTestId('apply-page-numbers-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/added page numbers/i);

    await page.getByText('Headers & Footers', { exact: true }).click();
    await page.getByTestId('header-center-input').fill('Project Summary');
    await page.getByTestId('apply-header-footer-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/added headers\/footers/i);

    await page.getByText('Bates Stamp', { exact: true }).click();
    await page.getByTestId('apply-bates-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/bates/i);

    await page.getByText(/^Page Labels/).click();
    await page.getByTestId('apply-page-labels-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/page labels/i);

    // 2-up layout reduces 3 pages -> 2 sheets
    await page.getByText('N-up Layout', { exact: true }).click();
    await page.getByTestId('apply-nup-btn').click();
    await expect(page.getByTestId('pdf-page-3')).toHaveCount(0);
    await expect(page.getByTestId('pdf-page-2')).toBeAttached();
  });

  test('forms: badge on detected fields, fill controls, create field, and flatten', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await uploadFromLanding(page, 'form.pdf');
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();

    await openToolsIfMobile(page, isMobile);
    await expect(page.getByTestId('forms-tab-badge')).toContainText('6');
    await page.getByTestId('tab-forms').click();
    await expect(page.getByTestId('form-fields-list')).toBeVisible();

    // Fill text, checkbox, and dropdown
    await page.getByTestId('form-field-full_name').fill('Priya Sharma');
    await page.getByTestId('form-field-agree_terms').click();
    await page.getByTestId('form-field-role').click();
    await page.getByRole('option', { name: 'Reviewer' }).click();

    await page.getByTestId('save-form-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/saved form/i);

    // Create a new text form field
    await page.getByText('Create Form Field').click();
    await page.getByTestId('new-form-name-input').fill('notes_box');
    await page.getByTestId('add-form-field-btn').click();
    await expect(page.getByTestId('forms-tab-badge')).toContainText('7');

    // Flatten removes interactive fields
    await page.getByTestId('flatten-form-btn').click();
    await expect(page.getByTestId('no-form-fields-alert')).toBeVisible();
    await expect(page.getByTestId('forms-tab-badge')).toHaveCount(0);
  });

  test('links & bookmarks/TOC: add, edit, delete links and save bookmarks', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await uploadFromLanding(page, 'small.pdf');
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();

    await openToolsIfMobile(page, isMobile);
    await page.getByTestId('tab-links').click();
    await expect(page.getByTestId('links-tab-content')).toBeVisible();

    // Add URL link
    await page.getByTestId('link-uri-input').fill('https://pdfstudio.dev');
    await page.getByTestId('add-link-btn').click();
    await expect(page.getByTestId('links-list')).toContainText('https://pdfstudio.dev');

    // Add Page Jump link
    await page.getByTestId('link-kind-select').click();
    await page.getByRole('option', { name: 'Jump to Page' }).click();
    await page.getByTestId('link-target-page-input').fill('2');
    await page.getByTestId('add-link-btn').click();
    await expect(page.getByTestId('links-list')).toContainText('Go to Page 2');

    // Delete first link
    await page.getByTestId('delete-link-btn-1-0').click();
    await expect(page.getByTestId('links-list')).not.toContainText('https://pdfstudio.dev');

    // Add & save TOC bookmarks
    await page.getByTestId('toc-title-input').fill('Chapter 1');
    await page.getByTestId('toc-page-input').fill('1');
    await page.getByTestId('add-toc-entry-btn').click();
    await page.getByTestId('save-toc-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/saved bookmarks/i);
  });
});
