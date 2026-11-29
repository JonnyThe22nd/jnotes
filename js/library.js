// Bibliothek: Ordner, Notizbücher, Whiteboards, Suche, Neu-Dialoge.
import { $, uid, esc, ic, toast, modal, confirmBox, promptBox, menu, pickFile, fmtDate, plural, debounce } from './util.js';
import { lib, saveLibrary, docById, folderById, getPage, putPage, newPage, deletePage, duplicatePage, flushAll } from './store.js';
import { openEditor } from './editor.js';
import { TEMPLATES, PAPER_COLORS, PAPER_NAMES, SIZE_NAMES, BOARD_TEMPLATES, STICKY_COLORS } from './templates.js';
import { drawItemsThumb, drawPageThumb, exportDocPDF } from './export.js';
import { itemText, SIZES } from './items.js';
import { pdfToPages } from './pdfimport.js';
import { settingsModal } from './settings.js';

const COVERS = ['#2f5bea', '#e0462f', '#1f8a5b', '#f2b705', '#7a4fd6', '#2b2b2e', '#e86aa6', '#14a3b8', '#8a5a3c', '#5f6b7a'];
const FOLDER_COLORS = ['#7aa2ff', '#ff8a7a', '#6fd19a', '#ffd166', '#b69cff', '#9aa3ae'];
const safeC = (c, d = '#2f5bea') => (/^#[0-9a-f]{6}$/i.test(c) ? c : d);
let folder = null, filter = 'all', query = '';

export function initLibrary() {
  $('#lib').addEventListener('click', onClick);
  $('#l-q').addEventListener('input', debounce(e => { query = e.target.value.trim(); renderLibrary(); }, 150));
}
export function openDoc(id, opts) { const d = docById(id); if (d) openEditor(d, opts); }

// ---------- Darstellung ----------
export function renderLibrary() {
  const crumbs = [];
  for (let f = folder ? folderById(folder) : null; f; f = f.parent ? folderById(f.parent) : null) crumbs.unshift(f);
  if (folder && !crumbs.length) folder = null;
  $('#l-crumbs').innerHTML = crumbs.length ? `<button data-l="crumb" data-v="">Dokumente</button>` + crumbs.slice(0, -1).map(f => `<span>›</span><button data-l="crumb" data-v="${esc(f.id)}">${esc(f.name)}</button>`).join('') + '<span>›</span>' : '';
  $('#l-h1').textContent = query ? 'Suche' : crumbs.length ? crumbs[crumbs.length - 1].name : 'Dokumente';
  $('#l-chips').innerHTML = [['all', 'Alle'], ['fav', 'Favoriten'], ['notebook', 'Notizbücher'], ['board', 'Whiteboards']]
    .map(([v, l]) => `<button class="chip" data-l="filter" data-v="${v}" aria-pressed="${filter === v}">${l}</button>`).join('') +
    `<button class="chip" data-l="sort">${ic('down')}${{ updated: 'Zuletzt bearbeitet', name: 'Name', created: 'Erstellt' }[lib.settings.sort || 'updated']}</button>`;

  const q = query.toLowerCase();
  const global = !!q || filter !== 'all';
  let docs = lib.docs.filter(d => (global ? true : (d.folder || null) === folder));
  if (filter === 'fav') docs = docs.filter(d => d.fav);
  if (filter === 'notebook' || filter === 'board') docs = docs.filter(d => d.type === filter);
  if (q) docs = docs.filter(d => d.name.toLowerCase().includes(q));
  const sort = lib.settings.sort || 'updated';
  docs.sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name, 'de') : (b[sort] || 0) - (a[sort] || 0)));
  const folders = global ? [] : lib.folders.filter(f => (f.parent || null) === folder).sort((a, b) => a.name.localeCompare(b.name, 'de'));

  const tiles = [];
  if (!global) tiles.push(`<div class="tile new"><button class="cover newc" data-l="new" aria-label="Neu">${ic('plus')}</button><div class="meta"><div><b>Neu</b><span>Notizbuch, Whiteboard, Ordner</span></div></div></div>`);
  for (const f of folders) {
    const n = lib.docs.filter(d => d.folder === f.id).length + lib.folders.filter(x => x.parent === f.id).length;
    tiles.push(`<div class="tile"><button class="cover folder" style="--c:${safeC(f.color, '#7aa2ff')}" data-l="folder" data-v="${esc(f.id)}" aria-label="Ordner ${esc(f.name)} öffnen"><svg viewBox="0 0 120 92" aria-hidden="true"><path d="M6 14a8 8 0 0 1 8-8h30l9 10h53a8 8 0 0 1 8 8v54a8 8 0 0 1-8 8H14a8 8 0 0 1-8-8z" fill="var(--c)"/><path d="M6 30h108v48a8 8 0 0 1-8 8H14a8 8 0 0 1-8-8z" fill="var(--c)" opacity=".75"/></svg></button>
      <div class="meta"><div><b>${esc(f.name)}</b><span>${plural(n, 'Element', 'Elemente')}</span></div><button class="ib sm" data-l="fmenu" data-v="${esc(f.id)}" aria-label="Ordneroptionen">${ic('more')}</button></div></div>`);
  }
  for (const d of docs) tiles.push(docTile(d));
  const grid = $('#l-grid');
  if (!tiles.length) grid.innerHTML = `<p class="empty">${q ? 'Kein Dokument mit diesem Namen.' : filter === 'fav' ? 'Noch keine Favoriten. Markiere Dokumente über ⋯ → „Zu Favoriten“.' : 'Hier ist noch nichts.'}</p>`;
  else grid.innerHTML = tiles.join('');
  searchContent(q);
}
function docTile(d) {
  const n = d.pages.length;
  const sub = `${d.sample ? 'Beispiel · ' : ''}${d.type === 'board' ? 'Whiteboard' : plural(n, 'Seite', 'Seiten')} · ${fmtDate(d.updated)}`;
  const star = d.fav ? `<span class="fav" title="Favorit">${ic('star')}</span>` : '';
  const thumb = d.thumb && /^data:image\//.test(d.thumb) ? `<img alt="" src="${esc(d.thumb)}">` : '<span class="dotbg"></span>';
  const cover = d.type === 'board'
    ? `<button class="cover boardc" data-l="open" data-v="${esc(d.id)}" aria-label="${esc(d.name)} öffnen">${thumb}<span class="badge">${ic('board')}Whiteboard</span></button>`
    : `<button class="cover nb" style="--c:${safeC(d.cover)}" data-l="open" data-v="${esc(d.id)}" aria-label="${esc(d.name)} öffnen"><span class="plate">${esc(d.name)}</span></button>`;
  return `<div class="tile">${cover}<div class="meta"><div><b>${star}${esc(d.name)}</b><span>${sub}</span></div><button class="ib sm" data-l="dmenu" data-v="${esc(d.id)}" aria-label="Optionen für ${esc(d.name)}">${ic('more')}</button></div></div>`;
}

// Inhaltssuche (Text, Haftnotizen, Formbeschriftungen)
let searchRun = 0;
async function searchContent(q) {
  const box = $('#l-hits');
  const run = ++searchRun;
  if (!q || q.length < 2) { box.hidden = true; box.innerHTML = ''; return; }
  const hits = [];
  for (const d of lib.docs) {
    for (let i = 0; i < d.pages.length && hits.length < 40; i++) {
      const p = await getPage(d.pages[i]);
      if (run !== searchRun) return;
      if (!p) continue;
      for (const it of p.items) {
        const t = itemText(it);
        const k = t.toLowerCase().indexOf(q);
        if (k < 0) continue;
        const s = Math.max(0, k - 30);
        hits.push({ d, i, pre: (s ? '…' : '') + t.slice(s, k), m: t.slice(k, k + q.length), post: t.slice(k + q.length, k + q.length + 50) });
        break;
      }
    }
  }
  if (run !== searchRun) return;
  box.hidden = !hits.length;
  box.innerHTML = hits.length ? `<h2>Im Inhalt gefunden</h2><div class="hits">${hits.map(h => `<button class="hit" data-l="hit" data-v="${esc(h.d.id)}" data-p="${h.i}">${ic(h.d.type === 'board' ? 'board' : 'notebook')}<span><b>${esc(h.d.name)}${h.d.type === 'board' ? '' : ' · Seite ' + (h.i + 1)}</b><small>${esc(h.pre)}<mark>${esc(h.m)}</mark>${esc(h.post)}</small></span></button>`).join('')}</div>` : '';
}

// ---------- Klicks ----------
async function onClick(e) {
  const b = e.target.closest('[data-l]');
  if (!b) return;
  const v = b.dataset.v;
  switch (b.dataset.l) {
    case 'new': newMenu(b); break;
    case 'settings': settingsModal({ onRestore: renderLibrary }); break;
    case 'open': openDoc(v); break;
    case 'folder': folder = v; renderLibrary(); break;
    case 'crumb': folder = v || null; renderLibrary(); break;
    case 'filter': filter = v; renderLibrary(); break;
    case 'sort': menu(b, [['updated', 'Zuletzt bearbeitet'], ['name', 'Name'], ['created', 'Erstellt']].map(([k, l]) => ({ label: l, act: k, on: (lib.settings.sort || 'updated') === k })), k => { lib.settings.sort = k; saveLibrary(); renderLibrary(); }, { align: 'start' }); break;
    case 'dmenu': docMenu(b, docById(v)); break;
    case 'fmenu': folderMenu(b, folderById(v)); break;
    case 'hit': openDoc(v, { page: +b.dataset.p }); break;
  }
}
function newMenu(anchor) {
  menu(anchor, [
    { icon: 'notebook', label: 'Notizbuch', act: 'nb' }, { icon: 'board', label: 'Whiteboard', act: 'board' },
    { icon: 'folder', label: 'Ordner', act: 'folder' }, { icon: 'pdf', label: 'PDF importieren', act: 'pdf' },
  ], a => { if (a === 'nb') notebookModal(); if (a === 'board') boardModal(); if (a === 'folder') folderModal(); if (a === 'pdf') importPdf(); });
}

// ---------- Neu ----------
function notebookModal() {
  let cover = COVERS[lib.docs.length % COVERS.length], tpl = 'lined', color = 'white', size = 'a4p';
  const n = lib.docs.filter(d => d.type === 'notebook').length + 1;
  modal(`<h2>Neues Notizbuch</h2>
    <label class="fld">Name<input data-in maxlength="80" autocomplete="off" value="Notizbuch ${n}"></label>
    <p class="lab">Umschlag</p><div class="covers">${COVERS.map(c => `<button class="cv" data-c="${c}" style="--c:${c}" aria-pressed="${c === cover}" aria-label="Umschlag ${c}"></button>`).join('')}</div>
    <p class="lab">Papier</p><div class="tpgrid">${Object.entries(TEMPLATES).map(([k, l]) => `<button class="tpb" data-t="${k}" aria-pressed="${k === tpl}"><canvas width="120" height="170"></canvas><span>${l}</span></button>`).join('')}</div>
    <p class="lab">Papierfarbe</p><div class="sws">${Object.entries(PAPER_COLORS).map(([k, c]) => `<button class="sw paper" data-pc="${k}" aria-pressed="${k === color}" title="${PAPER_NAMES[k]}" aria-label="${PAPER_NAMES[k]}"><i style="--c:${c}"></i></button>`).join('')}</div>
    <p class="lab">Format</p><div class="seg">${Object.entries(SIZE_NAMES).map(([k, l]) => `<button data-sz="${k}" aria-pressed="${k === size}">${l}</button>`).join('')}</div>
    <div class="row"><button class="ghost" data-close>Abbrechen</button><button class="pri" data-ok>Erstellen</button></div>`, (sh, close) => {
    const draw = () => sh.querySelectorAll('.tpb canvas').forEach(cv => drawPageThumb(cv, { w: 1000, h: 1414, tpl: cv.parentElement.dataset.t, color, items: [] }));
    draw();
    const press = (sel, el) => sh.querySelectorAll(sel).forEach(x => x.setAttribute('aria-pressed', x === el));
    sh.addEventListener('click', e => {
      const c = e.target.closest('[data-c]'); if (c) { cover = c.dataset.c; press('[data-c]', c); return; }
      const t = e.target.closest('[data-t]'); if (t) { tpl = t.dataset.t; press('[data-t]', t); return; }
      const p = e.target.closest('[data-pc]'); if (p) { color = p.dataset.pc; press('[data-pc]', p); draw(); return; }
      const z = e.target.closest('[data-sz]'); if (z) { size = z.dataset.sz; press('[data-sz]', z); return; }
      if (e.target.closest('[data-ok]')) {
        const name = sh.querySelector('[data-in]').value.trim() || 'Notizbuch';
        const pg = newPage({ tpl, color, size });
        putPage(pg);
        const d = addDoc({ type: 'notebook', name, cover, pages: [pg.id], paper: { tpl, color, size }, scroll: 'v', bookmarks: {} });
        close();
        openDoc(d.id);
      }
    });
  }, { wide: true });
}
function boardModal() {
  let tpl = 'blank';
  const n = lib.docs.filter(d => d.type === 'board').length + 1;
  const list = Object.entries(BOARD_TEMPLATES);
  const made = list.map(([, t]) => t.make());
  modal(`<h2>Neues Whiteboard</h2>
    <label class="fld">Name<input data-in maxlength="80" autocomplete="off" value="Whiteboard ${n}"></label>
    <p class="lab">Vorlage</p><div class="elgrid">${list.map(([k, t]) => `<div class="el"><button class="elb" data-t="${k}" aria-pressed="${k === tpl}"><canvas width="240" height="160"></canvas><span>${t.name}</span></button></div>`).join('')}</div>
    <div class="row"><button class="ghost" data-close>Abbrechen</button><button class="pri" data-ok>Erstellen</button></div>`, (sh, close) => {
    sh.querySelectorAll('.elb canvas').forEach((cv, i) => { if (made[i].length) drawItemsThumb(cv, made[i], 12); else { const x = cv.getContext('2d'); x.fillStyle = '#9aa3ae'; for (let a = 20; a < 240; a += 20) for (let b = 20; b < 160; b += 20) x.fillRect(a, b, 2, 2); } });
    sh.addEventListener('click', e => {
      const t = e.target.closest('[data-t]');
      if (t) { tpl = t.dataset.t; sh.querySelectorAll('[data-t]').forEach(x => x.setAttribute('aria-pressed', x === t)); return; }
      if (e.target.closest('[data-ok]')) {
        const name = sh.querySelector('[data-in]').value.trim() || 'Whiteboard';
        const d = createDocFromBoardItems(name, made[list.findIndex(([k]) => k === tpl)]);
        close();
        openDoc(d.id);
      }
    });
  }, { wide: true });
}
function folderModal(f = null) {
  let color = f ? f.color : FOLDER_COLORS[0];
  modal(`<h2>${f ? 'Ordner bearbeiten' : 'Neuer Ordner'}</h2>
    <label class="fld">Name<input data-in maxlength="60" autocomplete="off" value="${esc(f ? f.name : 'Neuer Ordner')}"></label>
    <p class="lab">Farbe</p><div class="sws">${FOLDER_COLORS.map(c => `<button class="sw" data-c="${c}" aria-pressed="${c === color}" aria-label="Farbe ${c}"><i style="--c:${c}"></i></button>`).join('')}</div>
    <div class="row"><button class="ghost" data-close>Abbrechen</button><button class="pri" data-ok>${f ? 'Speichern' : 'Anlegen'}</button></div>`, (sh, close) => {
    sh.addEventListener('click', e => {
      const c = e.target.closest('[data-c]');
      if (c) { color = c.dataset.c; sh.querySelectorAll('[data-c]').forEach(x => x.setAttribute('aria-pressed', x === c)); return; }
      if (e.target.closest('[data-ok]')) {
        const name = sh.querySelector('[data-in]').value.trim() || 'Ordner';
        if (f) { f.name = name; f.color = color; } else lib.folders.push({ id: uid(), name, color, parent: folder });
        saveLibrary();
        close();
        renderLibrary();
      }
    });
    setTimeout(() => sh.querySelector('[data-in]').select(), 60);
  });
}
function addDoc(fields) {
  const now = Date.now();
  const d = { id: uid(), folder, fav: false, created: now, updated: now, cover: '#2f5bea', ...fields };
  lib.docs.push(d);
  saveLibrary();
  return d;
}
export function createDocFromBoardItems(name, items, extra = {}) {
  const p = newPage({ board: true, tpl: 'dots' });
  p.items = items;
  putPage(p);
  return addDoc({ type: 'board', name, pages: [p.id], bg: 'dots', ...extra });
}
async function importPdf() {
  const f = await pickFile('application/pdf,.pdf');
  if (!f) return;
  try {
    const pages = await pdfToPages(f, (i, n) => toast(`PDF wird importiert: Seite ${i} von ${n}`, 5000));
    const d = addDoc({ type: 'notebook', name: f.name.replace(/\.pdf$/i, '') || 'PDF', cover: '#5f6b7a', pages: pages.map(p => p.id), paper: { tpl: 'blank', color: 'white', size: 'a4p' }, scroll: 'v', bookmarks: {} });
    toast(`${plural(pages.length, 'Seite', 'Seiten')} importiert`);
    openDoc(d.id);
  } catch (e) { toast('PDF konnte nicht gelesen werden'); }
}

// ---------- Dokument- und Ordnermenüs ----------
function docMenu(anchor, d) {
  if (!d) return;
  menu(anchor, [
    { icon: 'edit', label: 'Umbenennen', act: 'rename' },
    d.type === 'notebook' && { icon: 'palette', label: 'Umschlag ändern', act: 'cover' },
    { icon: 'star', label: d.fav ? 'Aus Favoriten entfernen' : 'Zu Favoriten', act: 'fav' },
    { icon: 'folder', label: 'Verschieben …', act: 'move' }, { icon: 'dup', label: 'Duplizieren', act: 'dup' },
    { icon: 'pdf', label: 'Als PDF exportieren', act: 'pdf' },
    { sep: true }, { icon: 'trash', label: 'Löschen', act: 'del', danger: true },
  ], async a => {
    if (a === 'rename') promptBox('Umbenennen', 'Name', d.name, v => { d.name = v; d.updated = Date.now(); saveLibrary(); renderLibrary(); });
    if (a === 'cover') coverModal(d);
    if (a === 'fav') { d.fav = !d.fav; saveLibrary(); renderLibrary(); }
    if (a === 'move') moveModal(d);
    if (a === 'dup') {
      const pages = [];
      for (const pid of d.pages) { const p = await getPage(pid); if (p) pages.push((await duplicatePage(p)).id); }
      const c = JSON.parse(JSON.stringify(d));
      Object.assign(c, { id: uid(), name: d.name + ' (Kopie)', pages, created: Date.now(), updated: Date.now(), sample: false, bookmarks: {} });
      lib.docs.push(c);
      saveLibrary();
      renderLibrary();
      toast('Dupliziert');
    }
    if (a === 'pdf') exportDocPDF(d).catch(() => toast('Export fehlgeschlagen'));
    if (a === 'del') confirmBox(`„${d.name}“ löschen?`, `${d.type === 'board' ? 'Das Whiteboard' : 'Alle ' + plural(d.pages.length, 'Seite', 'Seiten')} wird endgültig gelöscht.`, 'Löschen', async () => {
      lib.docs = lib.docs.filter(x => x !== d);
      saveLibrary();
      renderLibrary();
      for (const pid of d.pages) await deletePage(pid);
      toast('Gelöscht');
    });
  });
}
function coverModal(d) {
  modal(`<h2>Umschlag</h2><div class="covers">${COVERS.map(c => `<button class="cv" data-c="${c}" style="--c:${c}" aria-pressed="${c === d.cover}" aria-label="Umschlag ${c}"></button>`).join('')}</div>
    <div class="row"><button class="pri" data-close>Fertig</button></div>`, sh => {
    sh.addEventListener('click', e => { const c = e.target.closest('[data-c]'); if (!c) return; d.cover = c.dataset.c; saveLibrary(); renderLibrary(); sh.querySelectorAll('[data-c]').forEach(x => x.setAttribute('aria-pressed', x === c)); });
  });
}
function moveModal(d) {
  const path = f => { const n = []; for (let x = f; x; x = x.parent ? folderById(x.parent) : null) n.unshift(x.name); return n.join(' › '); };
  const opts = [{ id: '', name: 'Dokumente (oberste Ebene)' }, ...lib.folders.map(f => ({ id: f.id, name: path(f) })).sort((a, b) => a.name.localeCompare(b.name, 'de'))];
  modal(`<h2>Verschieben</h2><div class="list">${opts.map(o => `<button data-f="${esc(o.id)}"${(d.folder || '') === o.id ? ' aria-current="true"' : ''}>${ic('folder')}<span>${esc(o.name)}</span></button>`).join('')}</div>
    <div class="row"><button class="ghost" data-close>Abbrechen</button><button class="ghost" data-nf>${ic('plus')}Neuer Ordner</button></div>`, (sh, close) => {
    sh.addEventListener('click', e => {
      const b = e.target.closest('[data-f]');
      if (b) { d.folder = b.dataset.f || null; saveLibrary(); close(); renderLibrary(); toast('Verschoben'); return; }
      if (e.target.closest('[data-nf]')) {
        promptBox('Neuer Ordner', 'Name', 'Neuer Ordner', v => { const f = { id: uid(), name: v, color: FOLDER_COLORS[lib.folders.length % FOLDER_COLORS.length], parent: null }; lib.folders.push(f); d.folder = f.id; saveLibrary(); close(); renderLibrary(); }, 'Anlegen');
      }
    });
  });
}
function folderMenu(anchor, f) {
  if (!f) return;
  menu(anchor, [{ icon: 'edit', label: 'Bearbeiten', act: 'edit' }, { sep: true }, { icon: 'trash', label: 'Ordner auflösen', act: 'del', danger: true }], a => {
    if (a === 'edit') folderModal(f);
    if (a === 'del') confirmBox(`Ordner „${f.name}“ auflösen?`, 'Der Inhalt wandert eine Ebene nach oben. Es wird nichts gelöscht.', 'Auflösen', () => {
      for (const d of lib.docs) if (d.folder === f.id) d.folder = f.parent || null;
      for (const x of lib.folders) if (x.parent === f.id) x.parent = f.parent || null;
      lib.folders = lib.folders.filter(x => x !== f);
      saveLibrary();
      renderLibrary();
    }, false);
  });
}

// ---------- Beispielinhalte beim ersten Start ----------
export function createSamples() {
  const pen = (pts, c = '#2f5bea', w = 2.6) => ({ id: uid(), t: 'ink', k: 'pen', style: 'fountain', c, w, sp: true, p: pts.flatMap(([x, y]) => [x, y, 0.5]) });
  const text = (x, y, v, s = 26, o = {}) => ({ id: uid(), t: 'text', x, y, w: o.w || 820, s, c: o.c || '#1d1d1f', v, f: o.f || 'sans', b: !!o.b });
  const wave = Array.from({ length: 50 }, (_, i) => [90 + i * 8, 172 + Math.sin(i / 3) * 5]);
  const p1 = newPage({ tpl: 'lined' });
  p1.items = [
    { id: uid(), t: 'ink', k: 'hl', c: '#ffe14d', w: 26, p: [96, 122, 0.5, 470, 122, 0.5] },
    text(100, 70, 'Willkommen bei jnotes', 46, { b: true }),
    pen(wave),
    text(100, 225, 'Oben wählst du das Werkzeug: Lasso, Stift, Bleistift, Textmarker, Radierer, Formen, Verbinder, Text, Haftnotiz, Tape und Laserpointer. Darunter stellst du Farbe und Stärke ein.', 28),
    text(100, 420, 'Form zeichnen und am Ende kurz halten: Aus Kreis, Rechteck, Dreieck oder Linie wird eine saubere Form. Hin und her kritzeln löscht.', 28, { c: '#e0462f' }),
    text(100, 600, 'Zwei Finger verschieben und zoomen. Zwei-Finger-Tipp macht rückgängig.', 28),
    text(100, 750, 'Tipp', 40, { b: true, f: 'hand', c: '#1f8a5b', w: 200 }),
    text(110, 838, 'Hier steht die Lösung zum Abfragen.', 26, { w: 640 }),
    { id: uid(), t: 'tape', a: [100, 856], b: [600, 856], w: 46, c: '#f5b8c9', open: false },
    text(100, 900, 'Das Tape oben verdeckt eine Zeile. Antippen deckt sie auf.', 24, { c: '#6b6b70', w: 760 }),
  ];
  putPage(p1);
  const p2 = newPage({ tpl: 'grid' });
  const a = { id: uid(), t: 'shape', k: 'rrect', x: 120, y: 200, w: 260, h: 120, rot: 0, sc: '#2f5bea', fc: '#dce5ff', sw: 3, v: 'Idee', s: 30 };
  const b = { id: uid(), t: 'shape', k: 'ellipse', x: 600, y: 420, w: 260, h: 140, rot: 0, sc: '#1f8a5b', fc: '#d6f3e1', sw: 3, v: 'Umsetzung', s: 28 };
  p2.items = [text(120, 90, 'Formen und Verbinder', 40, { b: true }), a, b,
    { id: uid(), t: 'line', a: { id: a.id, u: 1, v: 0.5, x: 0, y: 0 }, b: { id: b.id, u: 0.5, v: 0, x: 0, y: 0 }, route: 'curved', c: '#1d1d1f', w: 3, ah: 0, bh: 1 },
    { id: uid(), t: 'sticky', x: 140, y: 620, w: 240, h: 220, rot: -0.05, bg: '#fff3a6', v: 'Verbinder bleiben an Formen hängen, wenn du sie mit dem Lasso verschiebst.', s: 30 }];
  putPage(p2);
  const nb = addDoc({ type: 'notebook', name: 'Erste Schritte', cover: '#2f5bea', pages: [p1.id, p2.id], paper: { tpl: 'lined', color: 'white', size: 'a4p' }, scroll: 'v', bookmarks: {}, sample: true });
  const items = BOARD_TEMPLATES.mindmap.make();
  items.push(
    text(-700, -560, 'Ideen-Board', 56, { b: true, w: 700 }),
    { id: uid(), t: 'sticky', x: 520, y: -620, w: 260, h: 220, rot: 0.04, bg: '#ffd1dc', v: 'Unendliche Fläche: mit zwei Fingern in jede Richtung schieben.', s: 30 },
    { id: uid(), t: 'sticky', x: 560, y: 420, w: 260, h: 220, rot: -0.03, bg: '#cfe6ff', v: 'Unten rechts: Minikarte und Zoom. Antippen zum Springen.', s: 30 },
  );
  const bd = createDocFromBoardItems('Ideen-Board', items, { sample: true });
  nb.updated = Date.now() - 1000;
  bd.updated = Date.now();
}
