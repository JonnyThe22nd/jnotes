// Export: PDF, PNG, Auswahl als Bild; Speichern/Teilen (Browser-Download oder Android-Teilen).
import { getPage, imageReady } from './store.js';
import { drawPaper, drawBoardBg, isDarkPaper } from './templates.js';
import { drawItem, pageIndex, contentBounds } from './items.js';
import { isNative, loadScript, toast, blobToDataURL } from './util.js';

export const safeName = n => (String(n).replace(/[\\/:*?"<>|]/g, '').trim() || 'jnotes').slice(0, 80);

export async function saveBlob(filename, blob) {
  if (isNative) {
    const P = window.Capacitor.Plugins;
    const data = (await blobToDataURL(blob)).split(',')[1];
    const w = await P.Filesystem.writeFile({ path: filename, data, directory: 'CACHE' });
    try { await P.Share.share({ title: filename, dialogTitle: 'Speichern oder teilen', files: [w.uri] }); }
    catch (e) { if (!/cancel/i.test(String(e && e.message))) throw e; }
    return;
  }
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = u;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 5000);
}

async function ensureImages(items, bg) {
  const ids = items.filter(it => it.t === 'img').map(it => it.asset);
  if (bg) ids.push(bg);
  await Promise.all(ids.map(imageReady));
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
}

export async function renderPageCanvas(page, scale = 2) {
  await ensureImages(page.items, page.bg);
  const c = document.createElement('canvas');
  c.width = Math.round(page.w * scale);
  c.height = Math.round(page.h * scale);
  const x = c.getContext('2d');
  x.setTransform(scale, 0, 0, scale, 0, 0);
  drawPaper(x, page, scale);
  const env = { idx: pageIndex(page.items), dark: isDarkPaper(page), px: scale };
  for (const it of page.items) drawItem(x, it, env);
  return c;
}

export async function renderBoardCanvas(items, { maxSide = 4096, bg = 'dots', pad = 60, bounds = null, transparent = false } = {}) {
  await ensureImages(items);
  const b = bounds || contentBounds(items) || [-400, -300, 400, 300];
  const bw = b[2] - b[0] + pad * 2, bh = b[3] - b[1] + pad * 2;
  const s = Math.min(2, maxSide / Math.max(bw, bh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bw * s));
  c.height = Math.max(1, Math.round(bh * s));
  const x = c.getContext('2d');
  const cam = { x: b[0] - pad, y: b[1] - pad, z: s };
  if (!transparent) drawBoardBg(x, cam, c.width, c.height, bg, false);
  x.setTransform(s, 0, 0, s, -cam.x * s, -cam.y * s);
  const env = { idx: pageIndex(items), dark: false, px: s };
  for (const it of items) drawItem(x, it, env);
  return c;
}

const toBlob = (c, type = 'image/png', q) => new Promise(r => c.toBlob(r, type, q));

async function jsPDF() {
  if (!window.jspdf) await loadScript('vendor/jspdf.umd.min.js');
  return window.jspdf.jsPDF;
}

export async function exportDocPDF(doc) {
  toast('PDF wird erstellt …', 6000);
  const J = await jsPDF();
  let pdf = null;
  if (doc.type === 'board') {
    const p = await getPage(doc.pages[0]);
    const c = await renderBoardCanvas(p.items, { bg: doc.bg || 'dots', maxSide: 3600 });
    const mmW = 297, mmH = (mmW * c.height) / c.width;
    pdf = new J({ unit: 'mm', format: [mmW, mmH], orientation: mmW > mmH ? 'l' : 'p' });
    pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, mmW, mmH);
  } else {
    for (let i = 0; i < doc.pages.length; i++) {
      const p = await getPage(doc.pages[i]);
      if (!p) continue;
      const c = await renderPageCanvas(p, 1.6);
      const mmW = p.w > p.h ? 297 : 210, mmH = (mmW * p.h) / p.w;
      const fmt = [mmW, mmH], o = mmW > mmH ? 'l' : 'p';
      if (!pdf) pdf = new J({ unit: 'mm', format: fmt, orientation: o });
      else pdf.addPage(fmt, o);
      pdf.addImage(c.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, mmW, mmH);
    }
  }
  await saveBlob(safeName(doc.name) + '.pdf', pdf.output('blob'));
  toast('PDF fertig');
}

export async function exportPagePNG(doc, page, n) {
  const c = doc.type === 'board' ? await renderBoardCanvas(page.items, { bg: doc.bg || 'dots' }) : await renderPageCanvas(page, 2);
  await saveBlob(`${safeName(doc.name)}${doc.type === 'board' ? '' : ' – Seite ' + n}.png`, await toBlob(c));
}

export async function exportItemsPNG(items, name = 'Auswahl') {
  const c = await renderBoardCanvas(items, { transparent: false, bg: 'blank', pad: 24, maxSide: 3000 });
  await saveBlob(safeName(name) + '.png', await toBlob(c));
}

// Kleine Vorschau (für Whiteboard-Kacheln in der Bibliothek)
export async function boardThumb(items, bg) {
  if (!items.length) return null;
  const c = await renderBoardCanvas(items, { maxSide: 720, bg: 'blank', pad: 40, transparent: true });
  const t = document.createElement('canvas');
  const W = 360, H = 480;
  t.width = W; t.height = H;
  const x = t.getContext('2d');
  drawBoardBg(x, { x: 0, y: 0, z: 0.6 }, W, H, bg || 'dots', false);
  const s = Math.min(W / c.width, H / c.height);
  x.drawImage(c, (W - c.width * s) / 2, (H - c.height * s) / 2, c.width * s, c.height * s);
  return t.toDataURL('image/jpeg', 0.75);
}

// Miniatur eines Objekt-Sets in ein vorhandenes Canvas zeichnen
export function drawItemsThumb(canvas, items, pad = 10) {
  const x = canvas.getContext('2d');
  x.clearRect(0, 0, canvas.width, canvas.height);
  const b = contentBounds(items);
  if (!b) return;
  const bw = b[2] - b[0], bh = b[3] - b[1];
  const s = Math.min((canvas.width - pad * 2) / bw, (canvas.height - pad * 2) / bh, 2);
  x.setTransform(s, 0, 0, s, (canvas.width - bw * s) / 2 - b[0] * s, (canvas.height - bh * s) / 2 - b[1] * s);
  const env = { idx: pageIndex(items), dark: false, px: s, onLoad: () => drawItemsThumb(canvas, items, pad) };
  for (const it of items) drawItem(x, it, env);
  x.setTransform(1, 0, 0, 1, 0, 0);
}
export function drawPageThumb(canvas, page) {
  const x = canvas.getContext('2d');
  const s = canvas.width / page.w;
  x.setTransform(s, 0, 0, s, 0, 0);
  drawPaper(x, page, s);
  const env = { idx: pageIndex(page.items), dark: isDarkPaper(page), px: s, onLoad: () => drawPageThumb(canvas, page) };
  for (const it of page.items) drawItem(x, it, env);
  x.setTransform(1, 0, 0, 1, 0, 0);
}
