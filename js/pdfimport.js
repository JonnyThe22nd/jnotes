// PDF importieren: jede PDF-Seite wird zu einer Notizbuchseite mit dem PDF als Hintergrund.
import { putAsset, newPage, putPage } from './store.js';

export async function pdfToPages(file, onProgress) {
  const pdfjs = await import('../vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const pdf = await task.promise;
  const out = [];
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      if (onProgress) onProgress(i, pdf.numPages);
      const page = await pdf.getPage(i);
      const vp1 = page.getViewport({ scale: 1 });
      const scale = Math.min(2000 / vp1.width, Math.sqrt(6e6 / (vp1.width * vp1.height)));
      const vp = page.getViewport({ scale });
      const c = document.createElement('canvas');
      c.width = Math.ceil(vp.width);
      c.height = Math.ceil(vp.height);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: ctx, canvas: c, viewport: vp }).promise;
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
      const id = await putAsset(blob);
      const pg = newPage({ tpl: 'blank', color: 'white', w: 1000, h: Math.round((1000 * vp1.height) / vp1.width), bg: id });
      putPage(pg);
      out.push(pg);
      page.cleanup();
    }
  } finally {
    try { await (task.destroy ? task.destroy() : pdf.cleanup && pdf.cleanup()); } catch (_) { /* ok */ }
  }
  return out;
}
