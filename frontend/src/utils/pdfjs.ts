import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { NormalizedRect } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export async function loadPdfDocument(data: Uint8Array): Promise<PDFDocumentProxy> {
  // Copy buffer because PDF.js may transfer/detach the underlying ArrayBuffer to the worker
  const copy = data.slice();
  const task = pdfjsLib.getDocument({ data: copy });
  return await task.promise;
}

export async function extractPageSearchMatches(
  page: PDFPageProxy,
  query: string,
  viewRotation: number,
): Promise<NormalizedRect[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const needle = trimmed.toLowerCase();
  const totalRotation = (page.rotate + viewRotation) % 360;
  const viewport = page.getViewport({ scale: 1, rotation: totalRotation });
  const textContent = await page.getTextContent();
  const matches: NormalizedRect[] = [];

  for (const rawItem of textContent.items) {
    if (!('str' in rawItem) || !rawItem.str) continue;
    const str = rawItem.str;
    const lower = str.toLowerCase();
    if (!lower.includes(needle)) continue;

    // Transform item matrix into viewport space
    const tx = pdfjsLib.Util.transform(viewport.transform, rawItem.transform);
    const dirLen = Math.hypot(tx[0], tx[1]) || 1;
    const ux = tx[0] / dirLen;
    const uy = tx[1] / dirLen;
    const upLen = Math.hypot(tx[2], tx[3]) || 1;
    const nx = tx[2] / upLen;
    const ny = tx[3] / upLen;
    const fontHeight = upLen || Math.abs(rawItem.height) || 12;
    const itemWidth = rawItem.width * viewport.scale || str.length * fontHeight * 0.5;

    let startIdx = 0;
    while (startIdx < lower.length) {
      const foundIdx = lower.indexOf(needle, startIdx);
      if (foundIdx === -1) break;

      const fracStart = foundIdx / Math.max(str.length, 1);
      const fracLen = needle.length / Math.max(str.length, 1);
      const offsetAlong = fracStart * itemWidth;
      const spanAlong = Math.max(fracLen * itemWidth, 8);

      // Compute 4 corners of the substring box in viewport coordinates
      const x0 = tx[4] + ux * offsetAlong;
      const y0 = tx[5] + uy * offsetAlong;
      const x1 = x0 + ux * spanAlong;
      const y1 = y0 + uy * spanAlong;
      const x2 = x0 + nx * fontHeight;
      const y2 = y0 + ny * fontHeight;
      const x3 = x1 + nx * fontHeight;
      const y3 = y1 + ny * fontHeight;

      const minX = Math.min(x0, x1, x2, x3);
      const maxX = Math.max(x0, x1, x2, x3);
      const minY = Math.min(y0, y1, y2, y3);
      const maxY = Math.max(y0, y1, y2, y3);

      matches.push({
        x: Math.max(0, Math.min(1, minX / viewport.width)),
        y: Math.max(0, Math.min(1, minY / viewport.height)),
        width: Math.max(0.01, Math.min(1, (maxX - minX) / viewport.width)),
        height: Math.max(0.012, Math.min(1, (maxY - minY) / viewport.height)),
      });

      startIdx = foundIdx + needle.length;
    }
  }

  return matches;
}
