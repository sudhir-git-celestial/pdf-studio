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

async function uploadFromLanding(page: Page, filePath: string) {
  await page.getByTestId('landing-file-input').setInputFiles(filePath);
}

function makeTempPdf(kind: 'js' | 'corrupt' | 'many_pages'): string {
  const outPath = path.join(os.tmpdir(), `sec-${kind}-${Date.now()}.pdf`);
  if (kind === 'corrupt') {
    fs.writeFileSync(outPath, '%PDF-1.7\n%%CORRUPT_BODY_DATA');
    return outPath;
  }
  if (kind === 'js') {
    const script = `
import sys, pymupdf as fitz
doc = fitz.open()
p = doc.new_page()
p.insert_text((72, 100), "Document with neutralized JS.", fontsize=14)
js_xref = doc.get_new_xref()
doc.update_object(js_xref, "<< /S /JavaScript /JS (app.alert('xss')) >>")
doc.xref_set_key(doc.pdf_catalog(), "OpenAction", f"{js_xref} 0 R")
doc.save(sys.argv[1])
`;
    execFileSync(VENV_PYTHON, ['-c', script, outPath]);
    return outPath;
  }
  // many_pages (301 pages)
  const script = `
import sys, pymupdf as fitz
doc = fitz.open()
for _ in range(301):
    doc.new_page(width=200, height=200)
doc.save(sys.argv[1], deflate=True)
`;
  execFileSync(VENV_PYTHON, ['-c', script, outPath]);
  return outPath;
}

test.describe('PDF Studio Phase 7 Security E2E', () => {
  test('Upload hardening: rejects corrupt & 301-page PDFs, strips JS safely', async ({ page }) => {
    const corruptPath = makeTempPdf('corrupt');
    const manyPath = makeTempPdf('many_pages');
    const jsPath = makeTempPdf('js');
    try {
      await page.goto('/');

      await uploadFromLanding(page, corruptPath);
      await expect(page.getByTestId('toast-alert')).toContainText(/valid pdf/i);

      await uploadFromLanding(page, manyPath);
      await expect(page.getByTestId('toast-alert')).toContainText(/300 pages/i);

      await uploadFromLanding(page, jsPath);
      await expect(page.getByTestId('pdf-page-1')).toBeVisible();
    } finally {
      for (const p of [corruptPath, manyPath, jsPath]) {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      }
    }
  });

  test('Delete-now wipes session files, cross-session IDOR returns 403, and expired download URL fails', async ({
    browser,
    isMobile,
  }) => {
    test.skip(isMobile, 'Cross-context security & header verification runs once');

    const ctxA = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pageA = await ctxA.newPage();
    await pageA.goto('/');

    // Verify security headers & CORS rejection directly on /api/health
    const healthRes = await pageA.request.get('/api/health');
    const headers = healthRes.headers();
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");

    const badCors = await pageA.request.get('/api/health', {
      headers: { Origin: 'https://unknown-attacker.example.com' },
    });
    expect(badCors.headers()['access-control-allow-origin']).toBeUndefined();

    // Session A uploads small.pdf and grabs file_id
    const uploadRespPromise = pageA.waitForResponse(
      (res) => res.url().includes('/api/upload') && res.request().method() === 'POST',
    );
    await uploadFromLanding(pageA, path.join(FIXTURES, 'small.pdf'));
    const uploadRes = await uploadRespPromise;
    const uploadedMeta = (await uploadRes.json()) as { file_id: string };
    await expect(pageA.getByTestId('pdf-page-1')).toBeVisible();

    // Session B (separate fresh context) cannot access Session A's file ID (IDOR -> 403)
    const ctxB = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pageB = await ctxB.newPage();
    await pageB.goto('/');
    const idorRes = await pageB.request.get(
      `/api/download/${encodeURIComponent(uploadedMeta.file_id)}`,
    );
    expect(idorRes.status()).toBe(403);
    await ctxB.close();

    // Expired signed URL fails cleanly (403)
    const expiredRes = await pageA.request.get(
      `/api/download/${encodeURIComponent(uploadedMeta.file_id)}?exp=1&sig=deadbeef`,
    );
    expect(expiredRes.status()).toBe(403);

    // Click "Delete Now" -> deletes file and returns cleanly to Landing
    await pageA.getByTestId('delete-now-btn').click();
    await expect(pageA.getByTestId('landing-upload')).toBeVisible();
    await expect(pageA.getByTestId('toast-alert')).toContainText(/permanently deleted/i);

    // Deleted file is no longer downloadable (404)
    const afterDeleteRes = await pageA.request.get(
      `/api/download/${encodeURIComponent(uploadedMeta.file_id)}`,
    );
    expect(afterDeleteRes.status()).toBe(404);
    await ctxA.close();
  });

  test('Privacy, Terms & Abuse Report dialog accessible from footer', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('footer-privacy-link')).toBeVisible();
    await page.getByTestId('footer-privacy-link').click();

    await expect(page.getByTestId('help-dialog')).toBeVisible();
    await expect(page.getByTestId('privacy-panel')).toBeVisible();
    await expect(page.getByTestId('privacy-panel')).toContainText('30 minutes');
    await expect(page.getByTestId('abuse-contact-link')).toHaveAttribute(
      'href',
      /mailto:/,
    );
  });
});
