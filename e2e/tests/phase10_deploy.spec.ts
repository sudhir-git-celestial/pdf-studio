import { expect, test } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(__dirname, '../fixtures');

test.describe('Phase 10 Deployment, SPA & Ephemeral Recovery E2E', () => {
  test('/api/health, API 404 JSON, deep route navigation, AGPL footer, and session-expired recovery', async ({
    page,
    isMobile,
  }) => {
    // 1. /api/health & security headers
    const health = await page.request.get('/api/health');
    expect(health.status()).toBe(200);
    expect(await health.json()).toEqual({ status: 'ok' });
    expect(health.headers()['x-content-type-options']).toBe('nosniff');
    expect(health.headers()['x-frame-options']).toBe('DENY');

    // 2. Deep route works on load/refresh (non-404) & footer shows AGPL source link
    await page.goto('/workspace/deep/route/check');
    await expect(page.getByTestId('landing-upload')).toBeVisible();
    await expect(page.getByTestId('footer-agpl-note')).toContainText('AGPL-3.0');
    await expect(page.getByTestId('footer-agpl-note').locator('a')).toBeVisible();

    // 3. Unknown /api path returns JSON 404 rather than HTML
    const api404 = await page.request.get('/api/nonexistent-endpoint-check');
    expect(api404.status()).toBe(404);
    const body404 = await api404.json();
    expect(body404.error?.code).toBe('NOT_FOUND');

    // 4. Ephemeral container restart recovery: upload PDF, purge server store out-of-band, trigger edit -> clean reset
    await page.getByTestId('landing-file-input').setInputFiles(path.join(FIXTURES, 'small.pdf'));
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();

    // Wipe files server-side using active session cookie via evaluate(fetch) so browser mimics container restart wipe
    await page.evaluate(async () => {
      const m = document.cookie.match(/(?:^|;\s*)pdf_studio_csrf=([^;]+)/);
      const csrf = m ? decodeURIComponent(m[1]) : '';
      await fetch('/api/files/delete_all', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-CSRF-Token': csrf },
      });
    });

    if (isMobile) {
      await page.getByTestId('mobile-tools-btn').click();
    }
    await page.getByTestId('tab-pages').click();
    await page.getByTestId('add-blank-page-btn').click();

    await expect(page.getByTestId('toast-alert')).toContainText(/session expired|upload again/i);
    await expect(page.getByTestId('landing-upload')).toBeVisible();

    // 5. Immediate Delete Now click right after uploading works cleanly on both desktop and mobile
    await page.getByTestId('landing-file-input').setInputFiles(path.join(FIXTURES, 'small.pdf'));
    await expect(page.getByTestId('pdf-page-1')).toBeVisible();
    await page.getByTestId('delete-now-btn').click();
    await expect(page.getByTestId('landing-upload')).toBeVisible();
    await expect(page.getByTestId('toast-alert')).toContainText(/permanently deleted/i);
  });
});
