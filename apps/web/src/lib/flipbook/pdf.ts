'use client';

import { FLIPBOOK_RULES } from '@digimart/shared';

/**
 * Renders the pages of a PDF to JPEG files in the browser (pdf.js, loaded only when the
 * exporter imports a PDF), so nothing has to be converted on a server.
 */
export async function pdfToImages(
  file: File,
  onProgress: (done: number, total: number) => void,
): Promise<File[]> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString();
  const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
  const doc = await task.promise;
  const total = Math.min(doc.numPages, FLIPBOOK_RULES.MAX_PDF_PAGES);
  const base =
    file.name
      .replace(/\.pdf$/i, '')
      .replace(/[^a-z0-9]+/gi, '-')
      .slice(0, 40) || 'page';
  const out: File[] = [];
  for (let n = 1; n <= total; n += 1) {
    const page = await doc.getPage(n);
    const natural = page.getViewport({ scale: 1 });
    // About 1100 px wide keeps pages sharp on a full-screen spread and under the 5 MB limit.
    const viewport = page.getViewport({ scale: Math.min(2, 1100 / natural.width) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Your browser cannot render PDF pages.');
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.82),
    );
    if (!blob) throw new Error('A page could not be converted.');
    out.push(new File([blob], `${base}-${String(n).padStart(2, '0')}.jpg`, { type: 'image/jpeg' }));
    onProgress(n, total);
  }
  await task.destroy();
  return out;
}
