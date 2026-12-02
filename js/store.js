// Speicher: IndexedDB (Bibliothek, Seiten, Bilder, Elemente), Migration aus Version 1, Backup.
import { uid, blobToDataURL, dataURLToBlob } from './util.js';

const DB_NAME = 'jnotes';
let dbp = null;
let memory = null; // Fallback, falls IndexedDB fehlt (z. B. privater Modus)

function openDB() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    let r;
    try { r = indexedDB.open(DB_NAME, 1); } catch (e) { rej(e); return; }
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const s of ['kv', 'pages', 'assets', 'elements']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s);
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const viaMemory = () => { const r = fn(memory[store]); return r ? r.result : undefined; };
  if (memory) return viaMemory();
  let d;
  try { d = await openDB(); } catch (e) {
    memory = { kv: memMap(), pages: memMap(), assets: memMap(), elements: memMap() };
    return viaMemory();
  }
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    let out;
    if (req) req.onsuccess = () => { out = req.result; };
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
function memMap() {
  const m = new Map();
  const ok = v => ({ result: v, set onsuccess(f) { f(); } });
  return { get: k => ok(m.get(k)), put: (v, k) => ok(m.set(k, v)), delete: k => ok(m.delete(k)), getAllKeys: () => ok([...m.keys()]), getAll: () => ok([...m.values()]), clear: () => ok(m.clear()) };
}
export const idb = {
  get: (s, k) => tx(s, 'readonly', st => st.get(k)),
  put: (s, k, v) => tx(s, 'readwrite', st => st.put(v, k)),
  del: (s, k) => tx(s, 'readwrite', st => st.delete(k)),
  keys: s => tx(s, 'readonly', st => st.getAllKeys()),
  all: s => tx(s, 'readonly', st => st.getAll()),
  clear: s => tx(s, 'readwrite', st => st.clear()),
};
export const usingMemory = () => !!memory;

const noCache = (k, v) => (k.startsWith('_') ? undefined : v);

// ---------- Bibliothek ----------
export const DEFAULT_TOOLS = {
  pen: { c: '#1d1d1f', w: 1, style: 'fountain', custom: null },
  pencil: { c: '#3a3a3c', w: 1, custom: null },
  hl: { c: '#ffe14d', w: 1, straight: false, custom: null },
  eraser: { mode: 'stroke', w: 1 },
  shape: { kind: 'free', c: '#1d1d1f', fill: 'none', w: 1, custom: null },
  conn: { route: 'curved', head: 'end', c: '#1d1d1f', w: 1, custom: null },
  text: { c: '#1d1d1f', s: 1, f: 'sans', b: false, custom: null },
  sticky: { bg: '#fff3a6' },
  tape: { c: '#f5b8c9' },
  laser: { mode: 'trail', c: '#ff3b30' },
};
export const lib = {
  v: 2, folders: [], docs: [],
  settings: { penOnly: false, shapeHold: true, scribble: true, minimap: true, sort: 'updated', autoText: false, inkLang: 'de-DE', webInk: null, tools: structuredClone(DEFAULT_TOOLS) },
};

let libTimer = null;
export function saveLibrary(now = false) {
  clearTimeout(libTimer);
  const run = () => idb.put('kv', 'library', JSON.stringify(lib, noCache)).catch(() => {});
  if (now) return run();
  libTimer = setTimeout(run, 400);
}

export async function loadLibrary() {
  let raw = null;
  try { raw = await idb.get('kv', 'library'); } catch (e) { raw = null; }
  if (raw) {
    const L = JSON.parse(raw);
    Object.assign(lib, L);
    lib.settings = { ...structuredClone(lib.settings), ...L.settings };
    lib.settings.tools = { ...structuredClone(DEFAULT_TOOLS), ...(L.settings && L.settings.tools) };
    for (const k in DEFAULT_TOOLS) lib.settings.tools[k] = { ...DEFAULT_TOOLS[k], ...lib.settings.tools[k] };
    return false;
  }
  return true; // erster Start
}

export const docById = id => lib.docs.find(d => d.id === id);
export const folderById = id => lib.folders.find(f => f.id === id);
export function touchDoc(doc) { doc.updated = Date.now(); saveLibrary(); }

// ---------- Seiten ----------
export const PAGE_SIZES = { a4p: [1000, 1414], a4l: [1414, 1000], sq: [1000, 1000], letter: [1000, 1294] };
export function newPage({ w, h, size = 'a4p', tpl = 'lined', color = 'white', bg = null, board = false } = {}) {
  const [W, H] = PAGE_SIZES[size] || PAGE_SIZES.a4p;
  return { id: uid(), w: board ? Infinity : (w || W), h: board ? Infinity : (h || H), tpl, color, bg, items: [] };
}

const pageCache = new Map();
const dirtyPages = new Set();
let pageTimer = null;

export async function getPage(id) {
  if (pageCache.has(id)) return pageCache.get(id);
  let raw = null;
  try { raw = await idb.get('pages', id); } catch (e) { raw = null; }
  if (pageCache.has(id)) return pageCache.get(id);
  let p = raw ? JSON.parse(raw) : null;
  if (p) {
    if (p.w === null) p.w = Infinity;
    if (p.h === null) p.h = Infinity;
    if (!Array.isArray(p.items)) p.items = [];
    pageCache.set(id, p);
  }
  return p;
}
export function putPage(p) {
  pageCache.set(p.id, p);
  dirtyPages.add(p.id);
  clearTimeout(pageTimer);
  pageTimer = setTimeout(flushPages, 500);
}
export async function flushPages() {
  clearTimeout(pageTimer);
  const ids = [...dirtyPages];
  dirtyPages.clear();
  for (const id of ids) {
    const p = pageCache.get(id);
    if (!p) continue;
    try { await idb.put('pages', id, JSON.stringify(p, noCache)); } catch (e) { dirtyPages.add(id); }
  }
}
export async function flushAll() { await flushPages(); await saveLibrary(true); }
export async function deletePage(id) {
  const p = pageCache.get(id) || await getPage(id);
  pageCache.delete(id);
  dirtyPages.delete(id);
  try { await idb.del('pages', id); } catch (e) {}
  if (p) for (const a of pageAssets(p)) releaseAssetLater(a);
}
function pageAssets(p) {
  const out = [];
  if (p.bg) out.push(p.bg);
  for (const it of p.items) if (it.t === 'img' && it.asset) out.push(it.asset);
  return out;
}
// Bilder werden erst beim nächsten Start aufgeräumt (sicher für Rückgängig)
function releaseAssetLater() {}

export async function collectGarbage() {
  try {
    const used = new Set();
    const pids = new Set(lib.docs.flatMap(d => d.pages));
    for (const pid of await idb.keys('pages')) {
      if (!pids.has(pid)) { await idb.del('pages', pid); continue; }
      const p = await getPage(pid);
      if (p) pageAssets(p).forEach(a => used.add(a));
    }
    for (const el of await idb.all('elements')) {
      const e = typeof el === 'string' ? JSON.parse(el) : el;
      for (const it of e.items || []) if (it.t === 'img') used.add(it.asset);
    }
    for (const a of await idb.keys('assets')) if (!used.has(a)) await idb.del('assets', a);
  } catch (e) { /* nicht kritisch */ }
}

export async function duplicatePage(p) {
  const c = JSON.parse(JSON.stringify(p, noCache));
  c.id = uid();
  if (c.w === null) c.w = Infinity;
  if (c.h === null) c.h = Infinity;
  const map = new Map();
  c.items.forEach(it => { const n = uid(); map.set(it.id, n); it.id = n; });
  c.items.forEach(it => {
    if (it.t === 'line') for (const k of ['a', 'b']) if (it[k].id) it[k].id = map.get(it[k].id) || undefined;
  });
  putPage(c);
  return c;
}

// ---------- Bilder (Assets) ----------
const imgCache = new Map(); // id -> {img, promise}
export async function putAsset(blob) {
  const id = 'a' + uid();
  await idb.put('assets', id, blob);
  return id;
}
export async function getAssetBlob(id) { return idb.get('assets', id); }
export function imageNow(id, onLoad) {
  const c = imgCache.get(id);
  if (c && c.img) return c.img;
  if (!c) {
    const entry = { img: null };
    entry.promise = (async () => {
      const blob = await getAssetBlob(id);
      if (!blob) return null;
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.decoding = 'async';
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
      entry.img = img;
      return img;
    })().catch(() => null);
    imgCache.set(id, entry);
    if (onLoad) entry.promise.then(i => i && onLoad());
  } else if (onLoad) c.promise.then(i => i && onLoad());
  return null;
}
export const imageReady = id => { imageNow(id); return imgCache.get(id).promise; };

// Bild verkleinern (max. Kantenlänge) und als Asset speichern
export async function importImage(file, max = 2000) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
  let { naturalWidth: w, naturalHeight: h } = img;
  const s = Math.min(1, max / Math.max(w, h));
  const cw = Math.round(w * s), ch = Math.round(h * s);
  const c = document.createElement('canvas');
  c.width = cw; c.height = ch;
  c.getContext('2d').drawImage(img, 0, 0, cw, ch);
  URL.revokeObjectURL(url);
  const png = /png|gif|webp|svg/.test(file.type);
  const blob = await new Promise(r => c.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.88));
  const id = await putAsset(blob);
  return { id, w: cw, h: ch };
}

// ---------- Elemente (gespeicherte Ausschnitte) ----------
export async function listElements() {
  const all = await idb.all('elements').catch(() => []);
  return all.map(e => (typeof e === 'string' ? JSON.parse(e) : e)).sort((a, b) => b.created - a.created);
}
export async function saveElement(el) { await idb.put('elements', el.id, JSON.stringify(el, noCache)); }
export async function deleteElement(id) { await idb.del('elements', id); }

// ---------- Backup ----------
export async function exportBackup() {
  await flushAll();
  const pages = {};
  for (const d of lib.docs) for (const pid of d.pages) { const p = await getPage(pid); if (p) pages[pid] = JSON.parse(JSON.stringify(p, noCache)); }
  const assets = {};
  for (const k of await idb.keys('assets')) { const b = await idb.get('assets', k); if (b) assets[k] = await blobToDataURL(b); }
  const elements = await listElements();
  return JSON.stringify({ app: 'jnotes', v: 2, created: Date.now(), library: JSON.parse(JSON.stringify(lib, noCache)), pages, assets, elements });
}
export async function importBackup(text) {
  const B = JSON.parse(text);
  if (B.app !== 'jnotes' || !B.library) throw new Error('Keine jnotes-Sicherung');
  for (const [k, u] of Object.entries(B.assets || {})) await idb.put('assets', k, await dataURLToBlob(u));
  for (const [k, p] of Object.entries(B.pages || {})) {
    if (p.w === null) p.w = Infinity;
    if (p.h === null) p.h = Infinity;
    pageCache.set(k, p);
    await idb.put('pages', k, JSON.stringify(p));
  }
  for (const e of B.elements || []) await saveElement(e);
  let added = 0;
  for (const f of B.library.folders || []) if (!folderById(f.id)) lib.folders.push(f);
  for (const d of B.library.docs || []) {
    const i = lib.docs.findIndex(x => x.id === d.id);
    if (i >= 0) lib.docs[i] = d; else { lib.docs.push(d); added++; }
  }
  await saveLibrary(true);
  return { docs: (B.library.docs || []).length, added };
}

// ---------- Migration aus Version 1 (localStorage) ----------
export async function migrateV1() {
  let idx = null;
  try { idx = JSON.parse(localStorage.getItem('gn_index') || 'null'); } catch (e) { idx = null; }
  if (!idx || !Array.isArray(idx.books) || localStorage.getItem('gn_migrated')) return 0;
  let n = 0;
  for (const b of idx.books) {
    if (b.sample) continue;
    const pages = [];
    for (const pid of b.pages || []) {
      let old = null;
      try { old = JSON.parse(localStorage.getItem('gn_p_' + pid) || 'null'); } catch (e) { old = null; }
      const p = newPage({ tpl: (old && old.tpl) || b.tpl || 'lined' });
      p.id = pid;
      p.items = ((old && old.items) || []).map(convertV1Item).filter(Boolean);
      putPage(p);
      pages.push(pid);
    }
    if (!pages.length) continue;
    lib.docs.push({ id: b.id, type: 'notebook', name: b.name || 'Notizbuch', cover: b.cover || '#2f5bea', folder: null, fav: false, created: b.updated || Date.now(), updated: b.updated || Date.now(), pages, paper: { tpl: b.tpl || 'lined', color: 'white', size: 'a4p' }, scroll: 'v', bookmarks: {} });
    n++;
  }
  try { localStorage.setItem('gn_migrated', '1'); } catch (e) {}
  return n;
}
function convertV1Item(it) {
  if (it.t === 'pen') return { id: uid(), t: 'ink', k: 'pen', style: 'ball', c: it.c, w: it.w * 1.3, sp: false, p: it.p };
  if (it.t === 'hl') return { id: uid(), t: 'ink', k: 'hl', c: it.c, w: it.w, p: it.p };
  if (it.t === 'tx') return { id: uid(), t: 'text', x: it.x, y: it.y, w: it.mw || 600, s: it.s, c: it.c, v: it.v, f: 'sans', b: false };
  return null;
}
