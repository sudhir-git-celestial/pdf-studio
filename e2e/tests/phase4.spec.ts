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

test.describe('PDF Studio Phase 4 E2E (Security, Optimize, OCR, More)', () => {
  test('security: AES-256 encrypt, unlock/decrypt, permanent redact, scrub, and metadata', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await uploadFromLanding(page, 'small.pdf');
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();

    await openToolsIfMobile(page, isMobile);
    await page.getByTestId('tab-security').click();
    await expect(page.getByTestId('security-tab-content')).toBeVisible();

    // 1. Encrypt AES-256
    await page.getByTestId('encrypt-user-pw-input').fill('testpass');
    await page.getByTestId('encrypt-pdf-btn').click();
    await expect(page.getByTestId('encrypted-pdf-notice')).toBeVisible();

    // 2. Unlock / Remove Password
    await openToolsIfMobile(page, isMobile);
    await page.getByTestId('unlock-password-input').fill('testpass');
    await page.getByTestId('remove-password-btn').click();
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();

    // 3. Permanent Redaction
    await openToolsIfMobile(page, isMobile);
    await page.getByText('Permanent Redaction').click();
    await page.getByTestId('redact-search-input').fill('alpha');
    await page.getByTestId('apply-redact-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/redacted/i);

    // 4. Metadata & Scrub
    await page.getByText('Metadata & XMP Editor').click();
    await page.getByTestId('meta-title-input').fill('Invoice 2026');
    await page.getByTestId('save-metadata-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/updated pdf metadata/i);

    await page.getByText('Scrub Hidden Data').click();
    await page.getByTestId('scrub-pdf-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/scrubbed/i);
  });

  test('optimize and OCR: scanned & compress suggestions, compress stats, and background OCR job', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await uploadFromLanding(page, 'scanned.pdf');
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();

    await openToolsIfMobile(page, isMobile);

    // Contextual suggestions for scanned.pdf (2.5 MB image-only)
    await expect(page.getByTestId('contextual-suggestion')).toBeVisible();
    await expect(page.getByTestId('compress-suggestion')).toBeVisible();

    // 1. Optimize via suggestion button
    await page.getByTestId('compress-suggestion-btn').click();
    await expect(page.getByTestId('optimize-tab-content')).toBeVisible();
    await page.getByTestId('compress-pdf-btn').click();
    await expect(page.getByTestId('optimize-stats-card')).toBeVisible();

    // 2. OCR tab: verify Hindi warning and run OCR background job
    await page.getByTestId('tab-ocr').click();
    await expect(page.getByTestId('ocr-warning-banner')).toContainText(
      'OCR 100% accurate nahi hota, output check kar lo',
    );
    await page.getByTestId('ocr-dpi-select').click();
    await page.getByRole('option', { name: '200 DPI' }).click();
    await page.getByTestId('run-ocr-btn').click();

    await expect(page.getByTestId('ocr-progress-bar')).toBeVisible();
    await expect(page.getByTestId('toast-alert')).toContainText(/ocr complete/i, {
      timeout: 25_000,
    });

    // Verify resulting PDF is now searchable in View tab
    await page.getByTestId('tab-view').click();
    await page.getByTestId('search-input').fill('Receipt');
    await expect(page.getByTestId('search-results-list')).toBeVisible();
  });

  test('more: embedded files, Markdown to PDF, and compare two PDFs', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/');
    await uploadFromLanding(page, 'small.pdf');
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();

    await openToolsIfMobile(page, isMobile);
    await page.getByTestId('tab-more').click();
    await expect(page.getByTestId('more-tab-content')).toBeVisible();

    // 1. Embedded file add + extract link
    await page
      .getByTestId('add-embedded-file-input')
      .setInputFiles(path.join(FIXTURES, 'fake.pdf'));
    await expect(page.getByTestId('embedded-files-list')).toContainText('fake.pdf');

    // 2. Compare two PDFs
    await page.getByText('Compare Two PDFs (Text Diff)').click();
    await page
      .getByTestId('compare-pdf-input')
      .setInputFiles(path.join(FIXTURES, 'table.pdf'));
    await expect(page.getByTestId('compare-diff-output')).toContainText(/changed pages/i);

    // 3. Markdown to PDF
    await page.getByText('HTML / Markdown to PDF').click();
    await page.getByTestId('markup-content-input').fill('# Phase 4 Notes\n\nConverted cleanly.');
    await page.getByTestId('convert-markup-btn').click();
    await expect(page.getByTestId('toast-alert')).toContainText(/converted markdown/i);
  });
});
