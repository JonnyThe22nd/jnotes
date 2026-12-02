// Handschrift -> Text.
// In der Android-App erkennt ML Kit direkt auf dem Gerät (Modell einmalig ca. 20 MB).
// Im Browser gibt es diese Erkennung nicht; dort wird – nur nach Zustimmung – Googles Handschrift-Dienst genutzt.
import { lib, saveLibrary } from './store.js';
import { modal, toast, uid } from './util.js';
import { fontStr, measureText } from './items.js';

export const INK_LANGS = {
  'de-DE': 'Deutsch', 'en-US': 'Englisch (USA)', 'en-GB': 'Englisch (UK)', 'fr-FR': 'Französisch', 'es-ES': 'Spanisch',
  'it-IT': 'Italienisch', 'nl-NL': 'Niederländisch', 'pl-PL': 'Polnisch', 'pt-PT': 'Portugiesisch', 'tr-TR': 'Türkisch',
};
const lang = () => lib.settings.inkLang || 'de-DE';

function nativeInk() {
  const C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return null;
  return (C.Plugins && C.Plugins.Ink) || (C.registerPlugin ? C.registerPlugin('Ink') : null);
}
export const hasNativeInk = () => !!nativeInk();

// ---------- Modell (nur Android) ----------
const ready = {};
export async function inkModelStatus() {
  const P = nativeInk();
  if (!P) return { native: false };
  try { const s = await P.status({ lang: lang() }); return { native: true, downloaded: !!s.downloaded }; }
  catch (e) { return { native: true, error: String(e && e.message || e) }; }
}
export async function downloadInkModel() {
  const P = nativeInk();
  if (!P) return false;
  toast('Schrifterkennung wird geladen (einmalig ca. 20 MB) …', 15000);
  await P.download({ lang: lang() });
  ready[lang()] = true;
  toast('Schrifterkennung ist bereit', 1800);
  return true;
}
async function ensureModel(P) {
  const l = lang();
  if (ready[l]) return;
  const s = await P.status({ lang: l });
  if (!s.downloaded) await downloadInkModel();
  ready[l] = true;
}

// ---------- Browser: nur mit Zustimmung ----------
let asking = null;
function askWeb() {
  if (lib.settings.webInk === true) return Promise.resolve(true);
  if (lib.settings.webInk === false) return Promise.resolve(false);
  if (asking) return asking;
  asking = new Promise(res => {
    let answered = false;
    const done = v => { if (answered) return; answered = true; asking = null; res(v); };
    modal(`<h2>Online-Schrifterkennung?</h2>
      <p class="muted">Im Browser gibt es keine Schrifterkennung auf dem Gerät. jnotes kann die Striche dafür an Googles Handschrift-Dienst senden. In der Android-App passiert die Erkennung dagegen offline auf dem Handy.</p>
      <div class="row"><button class="ghost" data-no>Nicht erlauben</button><button class="pri" data-yes>Erlauben</button></div>`, (sh, cl) => {
      sh.querySelector('[data-no]').onclick = () => { lib.settings.webInk = false; saveLibrary(); cl(); done(false); };
      sh.querySelector('[data-yes]').onclick = () => { lib.settings.webInk = true; saveLibrary(); cl(); done(true); };
    }, { onClose: () => done(false) });
  });
  return asking;
}
async function webRecognize(strokes, area, pre) {
  const ink = strokes.map(s => {
    const xs = [], ys = [], ts = [];
    for (let i = 0; i < s.length; i += 3) { xs.push(Math.round(s[i])); ys.push(Math.round(s[i + 1])); ts.push(s[i + 2]); }
    return [xs, ys, ts];
  });
  const body = {
    options: 'enable_pre_space',
    requests: [{ writing_guide: { writing_area_width: Math.round(area[0]), writing_area_height: Math.round(area[1]) }, pre_context: pre || '', max_num_results: 8, max_completions: 0, ink, language: lang().split('-')[0] }],
  };
  const r = await fetch('https://inputtools.google.com/request?ime=handwriting&app=jnotes&dbg=0&cs=1&oe=UTF-8', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const j = await r.json();
  if (j[0] !== 'SUCCESS') throw new Error('Dienst antwortet nicht');
  return (j[1] && j[1][0] && j[1][0][1]) || [];
}

// Eine Zeile erkennen -> Kandidaten (bester zuerst)
async function recognizeLine(strokes, area, pre) {
  if (window.__jnotesInkMock) return window.__jnotesInkMock(strokes, area, pre);
  const P = nativeInk();
  if (P) {
    await ensureModel(P);
    const r = await P.recognize({ lang: lang(), strokes, width: area[0], height: area[1], pre: pre || '' });
    return (r && r.candidates) || [];
  }
  if (!(await askWeb())) { const e = new Error('Online-Erkennung nicht erlaubt'); e.code = 'denied'; throw e; }
  return webRecognize(strokes, area, pre);
}

// ---------- Striche in Zeilen gruppieren ----------
function strokeBox(it) {
  const p = it.p;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  return { x0, y0, x1, y1, h: y1 - y0, w: x1 - x0, cy: (y0 + y1) / 2 };
}
export const isWritingInk = it => it.t === 'ink' && it.k !== 'hl';
export function groupLines(strokes) {
  const info = strokes.map((it, order) => ({ it, order, ...strokeBox(it) }));
  const hs = info.map(s => Math.max(s.h, s.w * 0.3)).sort((a, b) => a - b);
  const med = hs[Math.floor(hs.length / 2)] || 10;
  const big = info.filter(s => s.h >= med * 0.4 || s.w >= med * 1.2).sort((a, b) => a.cy - b.cy);
  const small = info.filter(s => !big.includes(s));
  const lines = [];
  const add = (L, s) => { L.items.push(s); L.x0 = Math.min(L.x0, s.x0); L.x1 = Math.max(L.x1, s.x1); L.y0 = Math.min(L.y0, s.y0); L.y1 = Math.max(L.y1, s.y1); L.cy = L.items.reduce((t, q) => t + q.cy, 0) / L.items.length; };
  for (const s of big) {
    let best = null, bo = 0;
    for (const L of lines) {
      const ov = Math.min(L.y1, s.y1) - Math.max(L.y0, s.y0);
      const score = ov / Math.max(1, Math.min(s.h, L.y1 - L.y0));
      if ((score > 0.35 || Math.abs(s.cy - L.cy) < med * 0.45) && score >= bo) { best = L; bo = score; }
    }
    if (best) add(best, s); else { const L = { items: [], x0: s.x0, x1: s.x1, y0: s.y0, y1: s.y1, cy: s.cy }; add(L, s); lines.push(L); }
  }
  // i-Punkte, Umlautpunkte, Kommas an die nächste Zeile hängen
  for (const s of small) {
    let best = null, bd = Infinity;
    for (const L of lines) {
      const dy = s.cy < L.y0 ? L.y0 - s.cy : s.cy > L.y1 ? s.cy - L.y1 : 0;
      const dx = s.x1 < L.x0 ? L.x0 - s.x1 : s.x0 > L.x1 ? s.x0 - L.x1 : 0;
      const d = dy + dx * 0.5;
      if (d < bd) { bd = d; best = L; }
    }
    if (best && bd < med * 2) add(best, s);
    else { const L = { items: [], x0: s.x0, x1: s.x1, y0: s.y0, y1: s.y1, cy: s.cy }; add(L, s); lines.push(L); }
  }
  lines.sort((a, b) => a.y0 - b.y0);
  for (const L of lines) L.items.sort((a, b) => a.order - b.order);
  return lines.map(L => ({ strokes: L.items.map(s => s.it), x0: L.x0, y0: L.y0, x1: L.x1, y1: L.y1 }));
}

// Schriftgröße aus der Zeilenhöhe schätzen (je nach Ober-/Unterlängen im erkannten Text)
function fontSizeFor(text, lh) {
  const up = /[A-ZÄÖÜbdfhklt0-9ß!?ÄÖÜ'"(){}[\]/\\|]/.test(text), down = /[gjpqyQ,;(){}[\]]/.test(text);
  const f = up && down ? 1.12 : up || down ? 0.74 : 0.52;
  return Math.max(10, Math.min(200, lh / f));
}
function baselineOf(text, y1, s) {
  return /[gjpqy,;]/.test(text) ? y1 - 0.24 * s : y1;
}

// Erkennt Striche -> [{ text, candidates, x0, y0, x1, y1, s, base, strokes }]
export async function recognizeStrokes(strokes) {
  const lines = groupLines(strokes);
  const out = [];
  let pre = '';
  for (const L of lines) {
    let t = 0;
    const arr = L.strokes.map(it => {
      const p = it.p, a = [];
      for (let i = 0; i < p.length; i += 3) { a.push(Math.round(p[i] * 10) / 10, Math.round(p[i + 1] * 10) / 10, t); t += 8; }
      t += 250;
      return a;
    });
    const lh = Math.max(4, L.y1 - L.y0);
    const cands = await recognizeLine(arr, [L.x1 - L.x0 + lh, lh * 1.4], pre);
    const text = (cands[0] || '').trim();
    const s = fontSizeFor(text, lh);
    out.push({ text, candidates: cands.slice(0, 6), ...L, s, base: baselineOf(text, L.y1, s) });
    if (text) pre = (pre + ' ' + text).slice(-20);
  }
  return out;
}

// Textobjekt für eine erkannte Zeile; Glyphen-Grundlinie liegt bei y + 1.08 * s
export function lineToText(line, { c = '#1d1d1f', f = 'sans', text = line.text } = {}) {
  const s = Math.round(line.s * 10) / 10;
  const w = Math.max(40, measureText(text, fontStr(s, f, false)) + s);
  return { id: uid(), t: 'text', x: Math.round(line.x0 * 10) / 10, y: Math.round((line.base - 1.08 * s) * 10) / 10, w, s, c, v: text, f, b: false, cv: 1 };
}
// Mehrere Zeilen als ein Textobjekt (Lasso-Umwandlung)
export function linesToText(lines, text, { c = '#1d1d1f', f = 'sans' } = {}) {
  const ss = lines.map(l => l.s).sort((a, b) => a - b);
  const s = Math.round((ss[Math.floor(ss.length / 2)] || 24) * 10) / 10;
  const font = fontStr(s, f, false);
  const widest = Math.max(...text.split('\n').map(t => measureText(t, font)));
  const x0 = Math.min(...lines.map(l => l.x0));
  return { id: uid(), t: 'text', x: Math.round(x0 * 10) / 10, y: Math.round((lines[0].base - 1.08 * s) * 10) / 10, w: Math.max(40, widest + s), s, c, v: text, f, b: false, cv: 1 };
}
// Neue Zeile an ein vorhandenes Textobjekt auf derselben Zeile anhängen?
export function findAppendTarget(items, t) {
  const base = t.y + 1.08 * t.s;
  let best = null;
  for (const it of items) {
    if (it.t !== 'text' || it.rot || it.v.includes('\n')) continue;
    const b2 = it.y + 1.08 * it.s;
    if (Math.abs(b2 - base) > Math.max(it.s, t.s) * 0.45 || Math.abs(it.s - t.s) > Math.max(it.s, t.s) * 0.45) continue;
    const end = it.x + measureText(it.v, fontStr(it.s, it.f, it.b));
    const gap = t.x - end;
    // rechts vom Anfang und nicht weiter als gut zwei Zeichenhöhen hinter dem Ende
    if (t.x > it.x + it.s * 0.5 && gap < Math.max(it.s, t.s) * 2.2) best = it;
  }
  return best;
}
export function appendText(target, t) {
  const v = target.v + ' ' + t.v;
  return { ...target, v, w: Math.max(target.w, measureText(v, fontStr(target.s, target.f, target.b)) + target.s) };
}

export function inkErrorText(e) {
  const m = String((e && e.message) || e || '');
  if (e && e.code === 'denied') return 'Schrifterkennung im Browser ist nicht erlaubt (Einstellungen)';
  if (/download|network|internet|connect/i.test(m)) return 'Schrifterkennung braucht einmalig Internet zum Laden des Sprachmodells';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Online-Schrifterkennung nicht erreichbar';
  return 'Schrifterkennung fehlgeschlagen: ' + m.slice(0, 80);
}
