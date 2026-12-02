// Editor für Notizbücher und Whiteboards.
import { $, $$, uid, esc, ic, toast, modal, confirmBox, promptBox, popover, closePopover, menu, pickFile, clamp, isNative, r1, plural } from './util.js';
import { lib, saveLibrary, touchDoc, getPage, putPage, newPage, deletePage, duplicatePage, flushAll, importImage, listElements, saveElement, deleteElement, PAGE_SIZES } from './store.js';
import { Engine } from './engine.js';
import { makeTools, tint, isLightColor, recToItem, arrowheadTarget } from './tools.js';
import { recognizeStrokes, lineToText, linesToText, findAppendTarget, appendText, isWritingInk, inkErrorText, hasNativeInk, inkModelStatus, downloadInkModel } from './recognize.js';
import { SIZES, cloneItems, contentBounds, pageIndex, frame, textLayout, stickyLayout, labelLayout, fontStr, transformItem, T, bbox, drawItem, inkPath, lineGeom, recognize } from './items.js';
import { TEMPLATES, PAPER_COLORS, PAPER_NAMES, BOARD_BG, BOARD_TEMPLATES, BUILTIN_ELEMENTS, STICKY_COLORS, SIZE_NAMES } from './templates.js';
import { exportDocPDF, exportPagePNG, exportItemsPNG, boardThumb, drawItemsThumb, drawPageThumb } from './export.js';
import { pdfToPages } from './pdfimport.js';
import { settingsModal } from './settings.js';

const INK = ['#1d1d1f', '#2f5bea', '#e0462f', '#1f8a5b', '#7a4fd6', '#f08c00'];
const HL = ['#ffe14d', '#7cf29a', '#7fd3ff', '#ff9ad5', '#ffb86b'];
const TAPE = ['#f5b8c9', '#b8d8f5', '#c5ecc0', '#ffe08a', '#d0c3f5', '#bdbdbd'];
const LASER = ['#ff3b30', '#34c759', '#2f5bea'];
const PALETTE = { pen: INK, pencil: INK, hl: HL, shape: INK, conn: INK, text: INK, sticky: STICKY_COLORS, tape: TAPE, laser: LASER };
const COLOR_KEY = { sticky: 'bg' };
const TOOLBAR = [
  ['lasso', 'Lasso', 'V'], ['pen', 'Stift', 'P'], ['pencil', 'Bleistift', 'B'], ['hl', 'Textmarker', 'H'], ['eraser', 'Radierer', 'E'],
  ['shape', 'Formen', 'S'], ['conn', 'Verbinder', 'C'], ['text', 'Text', 'T'], ['sticky', 'Haftnotiz', 'N'], ['tape', 'Tape', 'K'], ['laser', 'Laserpointer', 'L'],
];
const KEYMAP = Object.fromEntries(TOOLBAR.map(([t, , k]) => [k.toLowerCase(), t]));
const SHAPES = [
  ['free', 'Freihand – wird begradigt', 'M3.5 16.5c2-8 4.5-10 6.5-4s3.5 6 5.5 0 3-7 5-4.5'],
  ['rect', 'Rechteck', 'M4 6h16v12H4z'], ['rrect', 'Abgerundet', 'M8 6h8a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-4a4 4 0 0 1 4-4z'],
  ['ellipse', 'Ellipse', 'M12 6c4.4 0 8 2.7 8 6s-3.6 6-8 6-8-2.7-8-6 3.6-6 8-6z'], ['triangle', 'Dreieck', 'M12 5l8.5 14h-17z'],
  ['diamond', 'Raute', 'M12 3.5l8.5 8.5-8.5 8.5L3.5 12z'], ['hexagon', 'Sechseck', 'M8 4.5h8l4 7.5-4 7.5H8l-4-7.5z'],
  ['para', 'Parallelogramm', 'M7.5 6H21l-4.5 12H3z'], ['star', 'Stern', 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z'],
  ['line', 'Linie', 'M4 19L20 5'], ['arrow', 'Pfeil', 'M4 19L19 5M11 5h8v8'],
];
const ROUTES = [['straight', 'Gerade'], ['curved', 'Gebogen'], ['elbow', 'Winkel']];
const HEADS = [['end', 'Pfeil'], ['both', 'Beidseitig'], ['none', 'Ohne']];

let E = null, doc = null, tools = null, tool = 'pen', prevTool = 'pen', editing = null, clipboard = null;
let onClosed = null, selBusy = false, mmDirty = true, mmLast = 0;
const ts = () => lib.settings.tools;
window.__jnotes = { get E() { return E; }, get doc() { return doc; }, get tool() { return tool; } };

// ---------- Öffnen / Schließen ----------
export function initEditor(cb) {
  onClosed = cb;
  tools = makeTools(api);
  $('#ed').addEventListener('click', onEdClick);
  $('#e-tools').addEventListener('click', onToolsClick);
  $('#e-opts').addEventListener('click', onOptsClick);
  $('#e-opts').addEventListener('input', onOptsInput);
  $('#e-opts').addEventListener('change', onOptsChange);
  $('#e-selmenu').addEventListener('click', onSelMenuClick);
  const ta = $('#e-txed');
  ta.addEventListener('input', placeEditor);
  ta.addEventListener('blur', () => setTimeout(() => { if (editing && document.activeElement !== ta) finishEdit(); }, 0));
  ta.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); finishEdit(); } });
  bindMinimap();
  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', e => { if (e.code === 'Space' && E) { E.spaceDown = false; $('#e-stage').classList.remove('panning'); } });
  document.addEventListener('paste', onPaste);
}
export const editorOpen = () => !!doc;
export const currentDoc = () => doc;

export async function openEditor(d, { page = null } = {}) {
  doc = d;
  const pages = [];
  for (const pid of d.pages) {
    let p = await getPage(pid);
    if (!p) { p = newPage({ board: d.type === 'board', tpl: d.paper ? d.paper.tpl : 'lined' }); p.id = pid; putPage(p); }
    pages.push(p);
  }
  if (page !== null) d.lastPage = page;
  $('#lib').hidden = true;
  const ed = $('#ed');
  ed.hidden = false;
  ed.classList.toggle('is-board', d.type === 'board');
  $('#e-title').textContent = d.name;
  $('#e-sub').textContent = d.type === 'board' ? 'Whiteboard' : '';
  if (!E) {
    E = new Engine($('#e-canvas'), {
      tool: () => tools[tool],
      onChange,
      onCamera: () => { refreshHud(); positionSelMenu(); if (editing) placeEditor(); },
      onSelection: renderSelMenu,
      onPenDetected: () => {
        if (!lib.settings.penOnly) { lib.settings.penOnly = true; saveLibrary(); toast('Stift erkannt – Finger verschieben und zoomen jetzt nur noch. Änderbar in den Einstellungen.', 4500); }
      },
      onUndoGesture: k => { if (k === 'undo' ? undo() : redo()) toast(k === 'undo' ? 'Rückgängig' : 'Wiederholt', 900); },
      onTapNav: fingerTap,
      beforeDown: () => { if (editing) { finishEdit(); return true; } return false; },
      onFrame: () => { if (mmDirty && doc && doc.type === 'board') drawMinimap(); },
    });
  }
  setTool(['lasso', 'pen', 'pencil', 'hl', 'eraser', 'shape', 'conn', 'text', 'sticky', 'tape', 'laser'].includes(lib.settings.lastTool) ? lib.settings.lastTool : 'pen', true);
  E.setDoc(d, pages);
  d.opened = Date.now();
  saveLibrary();
  updUndo();
  refreshHud();
  renderSelMenu();
  $('#e-mm').hidden = !lib.settings.minimap;
  if (!isNative) try { history.pushState({ jnotes: 'ed' }, ''); } catch (_) { /* ok */ }
}

export async function closeEditor({ fromHistory = false } = {}) {
  if (!doc) return;
  finishEdit();
  closePopover();
  if (pend) { try { await flushPending(); } catch (_) { /* ok */ } }
  E.clearSelection();
  const d = doc;
  if (d.type === 'board') {
    d.view = { ...E.cam };
    try { d.thumb = await boardThumb(E.L[0].page.items, d.bg); } catch (_) { /* ok */ }
  } else d.lastPage = E.currentPage();
  saveLibrary();
  await flushAll();
  doc = null;
  $('#ed').hidden = true;
  $('#lib').hidden = false;
  if (!fromHistory && !isNative) try { if (history.state && history.state.jnotes === 'ed') history.back(); } catch (_) { /* ok */ }
  onClosed && onClosed();
}
export function editorBack() {
  if (editing) { finishEdit(); return true; }
  if (E && E.sel) { E.clearSelection(); return true; }
  if (doc) { closeEditor(); return true; }
  return false;
}

function onChange() {
  touchDoc(doc);
  updUndo();
  mmDirty = true;
  refreshHud();
  if (E.sel) { renderSelMenu(); }
}
function updUndo() {
  $('#ed [data-a=undo]').disabled = !E.undoStack.length;
  $('#ed [data-a=redo]').disabled = !E.redoStack.length;
}
const undo = () => { finishEdit(); return E.undo(); };
const redo = () => { finishEdit(); return E.redo(); };
const curL = () => E.L[E.currentPage()];

// ---------- Werkzeuge ----------
function setTool(t, silent = false) {
  if (editing) finishEdit();
  if (pend && t !== 'pen' && t !== 'pencil') flushPending();
  if (t !== 'lasso' && E) E.clearSelection();
  if (t === 'eyedrop') prevTool = tool;
  if (tools[tool] && tools[tool].cancel && E && !silent) tools[tool].cancel(E);
  tool = t;
  if (t !== 'eyedrop') { lib.settings.lastTool = t; saveLibrary(); }
  $('#e-stage').dataset.tool = t;
  renderTools();
  renderOpts();
  if (E) E.invalidateLive();
}
function renderTools() {
  $('#e-tools').innerHTML = TOOLBAR.map(([t, l, k]) => `<button class="ib tb" data-t="${t}" aria-pressed="${tool === t}" aria-label="${l}" title="${l} (${k})">${ic(t)}</button>`).join('') +
    '<span class="sep"></span>' +
    `<button class="ib tb" data-act="image" aria-label="Bild einfügen" title="Bild einfügen">${ic('image')}</button>` +
    `<button class="ib tb" data-act="element" aria-label="Elemente" title="Elemente">${ic('element')}</button>`;
}
function onToolsClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.t) setTool(b.dataset.t);
  else if (b.dataset.act === 'image') insertImage(false);
  else if (b.dataset.act === 'element') elementsModal();
}

const swatch = (c, on, attr = 'data-o="color"') => `<button class="sw" ${attr} data-v="${c}" aria-pressed="${on}" aria-label="Farbe ${c}"><i style="--c:${c}"></i></button>`;
function colorRow(t) {
  const pal = PALETTE[t], key = COLOR_KEY[t] || 'c', cur = ts()[t][key];
  const custom = !pal.includes(cur);
  return pal.map(c => swatch(c, c === cur)).join('') +
    `<label class="sw cp${custom ? ' on' : ''}" title="Eigene Farbe"><i style="--c:${custom ? cur : 'conic-gradient(#e0462f,#f2b705,#1f8a5b,#14a3b8,#2f5bea,#7a4fd6,#e0462f)'}"></i><input type="color" data-o="custom" value="${custom ? cur : '#888888'}" aria-label="Eigene Farbe"></label>` +
    (t !== 'laser' ? `<button class="ib sm" data-o="pipette" title="Farbe aufnehmen" aria-label="Pipette">${ic('pipette')}</button>` : '');
}
const sizeRow = t => SIZES[t].map((_, i) => `<button class="sw sz" data-o="size" data-v="${i}" aria-pressed="${ts()[t].w === i}" aria-label="Größe ${i + 1}"><i style="--d:${[5, 9, 14, 19][i]}px"></i></button>`).join('');
const seg = (o, list, cur) => `<div class="seg">${list.map(([v, l]) => `<button data-o="${o}" data-v="${v}" aria-pressed="${cur === v}">${esc(l)}</button>`).join('')}</div>`;
const sep = '<span class="sep"></span>';

function renderOpts() {
  const t = tool, s = ts()[t];
  let h = '';
  switch (t) {
    case 'pen': h = seg('style', [['fountain', 'Füller'], ['ball', 'Kugelschreiber'], ['brush', 'Pinsel']], s.style) + sep + colorRow(t) + sep + sizeRow(t) + sep + inkChips(); break;
    case 'pencil': h = colorRow(t) + sep + sizeRow(t) + sep + inkChips(); break;
    case 'hl': h = colorRow(t) + sep + sizeRow(t) + sep + `<button class="chip" data-o="straight" aria-pressed="${!!s.straight}">Gerade Linie</button>`; break;
    case 'eraser': h = seg('mode', [['stroke', 'Ganzer Strich'], ['partial', 'Teilweise'], ['hl', 'Nur Textmarker']], s.mode) + sep + sizeRow(t); break;
    case 'lasso':
      h = `<span class="hint">Umkreisen zum Auswählen · Antippen wählt ein Objekt</span>${sep}<button class="chip" data-o="selall">${ic('selall')}Alles auswählen</button>` +
        (clipboard ? `<button class="chip" data-o="paste">${ic('paste')}Einfügen</button>` : '');
      break;
    case 'shape':
      h = `<div class="seg icons">${SHAPES.map(([k, l, d]) => `<button data-o="kind" data-v="${k}" aria-pressed="${s.kind === k}" title="${l}" aria-label="${l}"><svg class="i" viewBox="0 0 24 24"><path d="${d}"/></svg></button>`).join('')}</div>` +
        sep + seg('fill', [['none', 'Ohne Füllung'], ['light', 'Hell'], ['solid', 'Voll']], s.fill) + sep + colorRow(t) + sep + sizeRow(t);
      break;
    case 'conn': h = seg('route', ROUTES, s.route) + sep + seg('head', HEADS, s.head) + sep + colorRow(t) + sep + sizeRow(t); break;
    case 'text':
      h = `<div class="seg">${[['sans', 'Sans'], ['serif', 'Serif'], ['mono', 'Mono'], ['hand', 'Hand']].map(([v, l]) => `<button data-o="font" data-v="${v}" aria-pressed="${s.f === v}" class="f-${v}">${l}</button>`).join('')}</div>` +
        sep + seg('tsize', [[0, 'S'], [1, 'M'], [2, 'L'], [3, 'XL']].map(([v, l]) => [String(v), l]), String(s.s)) +
        `<button class="chip bold" data-o="bold" aria-pressed="${!!s.b}" aria-label="Fett">B</button>` + sep + colorRow(t);
      break;
    case 'sticky': h = `<span class="hint">Tippen, um eine Haftnotiz zu setzen</span>${sep}` + colorRow(t); break;
    case 'tape': h = colorRow(t) + sep + `<button class="chip" data-o="tapes" data-v="1">${ic('eye')}Alle aufdecken</button><button class="chip" data-o="tapes" data-v="0">${ic('eyeoff')}Alle verdecken</button>`; break;
    case 'laser': h = seg('lmode', [['trail', 'Spur'], ['dot', 'Punkt']], s.mode) + sep + colorRow(t); break;
    case 'eyedrop': h = '<span class="hint">Tippe auf eine Stelle, um ihre Farbe zu übernehmen</span>' + sep + '<button class="chip" data-o="cancelpick">Abbrechen</button>'; break;
  }
  $('#e-opts').innerHTML = h;
}
const inkChips = () => `<button class="chip" data-o="autotext" aria-pressed="${!!lib.settings.autoText}" title="Nach einer kurzen Schreibpause wird Handschrift zu Text">${ic('text')}Schrift → Text</button>` +
  `<button class="chip" data-o="shapehold" aria-pressed="${!!lib.settings.shapeHold}" title="Form zeichnen und am Ende kurz halten">${ic('shape')}Formen erkennen</button>`;
function setToolColor(c) {
  const t = tool === 'eyedrop' ? prevTool : tool;
  if (!PALETTE[t]) return;
  ts()[t][COLOR_KEY[t] || 'c'] = c;
  saveLibrary();
}
function onOptsClick(e) {
  const b = e.target.closest('[data-o]');
  if (!b || b.tagName === 'INPUT') return;
  const o = b.dataset.o, v = b.dataset.v, s = ts()[tool];
  switch (o) {
    case 'color': setToolColor(v); break;
    case 'size': s.w = +v; break;
    case 'style': s.style = v; break;
    case 'mode': s.mode = v; break;
    case 'straight': s.straight = !s.straight; break;
    case 'kind': s.kind = v; break;
    case 'fill': s.fill = v; break;
    case 'route': s.route = v; break;
    case 'head': s.head = v; break;
    case 'font': s.f = v; break;
    case 'tsize': s.s = +v; break;
    case 'bold': s.b = !s.b; break;
    case 'lmode': s.mode = v; break;
    case 'pipette': setTool('eyedrop'); return;
    case 'cancelpick': setTool(prevTool); return;
    case 'selall': selectAll(); return;
    case 'paste': paste(); return;
    case 'tapes': setAllTapes(v === '1'); return;
    case 'custom': return;
    case 'autotext': toggleAutoText(); return;
    case 'shapehold':
      lib.settings.shapeHold = !lib.settings.shapeHold; saveLibrary(); renderOpts();
      toast(lib.settings.shapeHold ? 'Form zeichnen und am Ende kurz halten – sie wird begradigt' : 'Formerkennung beim Halten aus', 2200);
      return;
  }
  saveLibrary();
  renderOpts();
}
function onOptsInput(e) { if (e.target.dataset.o === 'custom') setToolColor(e.target.value); }
function onOptsChange(e) { if (e.target.dataset.o === 'custom') { setToolColor(e.target.value); renderOpts(); } }

// ---------- API für Werkzeuge ----------
const api = {
  settings: () => lib.settings,
  toast,
  inkAdded: (L, it) => inkAdded(L, it),
  editText: (L, it, isNew) => editText(L, it, isNew),
  toggleTape(L, t) { E.commit(L, L.page.items.map(x => (x === t ? { ...t, open: !t.open } : x))); },
  emptyTap() { },
  selectionTap(items) {
    if (items.length === 1 && ['text', 'sticky', 'shape'].includes(items[0].t)) editText(E.sel.L, items[0], false);
  },
  selectionBusy(b) { selBusy = b; $('#e-selmenu').hidden = b || !E.sel; if (!b) renderSelMenu(); },
  pickedColor(hex) { setToolColor(hex); setTool(prevTool); toast('Farbe übernommen'); },
};
function fingerTap(P) {
  if (!P.L) return;
  const items = P.L.page.items;
  const t = items.slice().reverse().find(it => it.t === 'tape' && bboxHit(it, P));
  if (t) { api.toggleTape(P.L, t); return; }
  if (tool === 'lasso' || E.sel) {
    const hit = items.slice().reverse().find(it => bboxHit(it, P));
    if (hit) E.select(P.L, [hit.id]); else E.clearSelection();
  }
}
function bboxHit(it, P) { const b = bbox(it, pageIndex(P.L.page.items)); return P.x >= b[0] && P.x <= b[2] && P.y >= b[1] && P.y <= b[3]; }
function setAllTapes(open) {
  let n = 0;
  for (const L of E.L) {
    if (!L.page.items.some(it => it.t === 'tape' && !!it.open !== open)) continue;
    E.commit(L, L.page.items.map(it => (it.t === 'tape' ? { ...it, open } : it)));
    n++;
  }
  toast(n ? (open ? 'Alle Tapes aufgedeckt' : 'Alle Tapes verdeckt') : 'Keine Tapes vorhanden');
}

// ---------- Text bearbeiten ----------
function editText(L, it, isNew) {
  finishEdit();
  E.clearSelection();
  editing = { L, it, isNew };
  if (!isNew) E.hidden.add(it.id);
  E.ghost = it.t === 'sticky' || it.t === 'shape' ? { L, items: [{ ...it, v: '' }] } : null;
  E.invalidate();
  E.invalidateLive();
  const ta = $('#e-txed');
  ta.value = it.v || '';
  ta.className = 'txed t-' + it.t;
  ta.hidden = false;
  placeEditor();
  ta.focus({ preventScroll: true });
  const n = ta.value.length;
  try { ta.setSelectionRange(n, n); } catch (_) { /* ok */ }
}
function placeEditor() {
  if (!editing) return;
  const ta = $('#e-txed');
  const { L } = editing;
  const it = { ...editing.it, v: ta.value };
  const z = E.cam.z;
  let w, h, fs, font, align = 'left', color = it.c || '#1d1d1f', cx, cy;
  const f = frame(it);
  if (it.t === 'text') {
    const lay = textLayout(it);
    w = it.w; h = Math.max(lay.h, it.s * 1.3); fs = it.s; font = fontStr(it.s, it.f, it.b); align = it.al || 'left';
    cx = f.cx; cy = it.y + h / 2;
  } else if (it.t === 'sticky') {
    const lay = stickyLayout(it);
    w = it.w - lay.pad * 2; h = it.h - lay.pad * 2; fs = lay.fit.s; font = fontStr(fs, it.f || 'sans', it.b); color = '#1d1d1f';
    cx = f.cx; cy = f.cy;
  } else {
    const round = ['ellipse', 'diamond', 'star', 'triangle'].includes(it.k);
    const lab = labelLayout(it);
    w = it.w * (round ? 0.62 : 0.84); fs = lab ? lab.s : Math.min(it.s || 22, 40); font = fontStr(fs, it.f || 'sans', it.b);
    const lines = lab ? lab.lines.length : 1;
    h = Math.min(it.h * 0.9, Math.max(fs * 1.25, lines * fs * 1.25));
    align = 'center'; color = it.lc || '#1d1d1f';
    cx = f.cx; cy = f.cy;
  }
  const [sx, sy] = E.toScreen(cx + L.ox, cy + L.oy);
  Object.assign(ta.style, {
    left: sx + 'px', top: sy + 'px', width: w + 'px', height: h + 'px', font, fontSize: fs + 'px', lineHeight: it.t === 'text' ? '1.3' : '1.25',
    color, textAlign: align, transform: `scale(${z}) rotate(${f.rot || 0}rad) translate(-50%, -50%)`,
  });
  if (it.t === 'sticky' || it.t === 'shape') E.ghost = { L, items: [{ ...editing.it, v: '' }] };
  // sichtbar halten (z. B. wenn die Tastatur aufgeht)
  const vh = E.vh, vw = E.vw;
  if (sy < 0 || sy > vh - 24 || sx < 0 || sx > vw) {
    if (!editing.recentered) { editing.recentered = true; E.centerOn(cx + L.ox, cy + L.oy); }
  }
}
function finishEdit() {
  if (!editing) return;
  const { L, it, isNew } = editing;
  editing = null;
  const ta = $('#e-txed');
  const v = ta.value.replace(/\s+$/, '');
  ta.hidden = true;
  ta.blur();
  E.hidden.delete(it.id);
  E.ghost = null;
  const items = L.page.items;
  if (isNew) {
    if (v || it.t !== 'text') E.commit(L, [...items, { ...it, v }]);
    else { E.invalidate(); E.invalidateLive(); }
    return;
  }
  if (v === (it.v || '')) { E.invalidate(); E.invalidateLive(); return; }
  if (it.t === 'text' && !v) E.commit(L, items.filter(x => x.id !== it.id));
  else E.commit(L, items.map(x => (x.id === it.id ? { ...x, v } : x)));
}

// ---------- Auswahl ----------
function selectAll() {
  const L = curL();
  if (!L || !L.page.items.length) { toast('Nichts zum Auswählen'); return; }
  if (tool !== 'lasso') setTool('lasso');
  E.select(L, L.page.items.map(i => i.id));
}
function renderSelMenu() {
  const m = $('#e-selmenu');
  const items = E ? E.selItems() : [];
  if (!items.length || selBusy) { m.hidden = true; return; }
  const one = items.length === 1 ? items[0] : null;
  const b = [
    one && ['text', 'sticky', 'shape'].includes(one.t) && ['edit', 'Text', 'edit'],
    ['color', 'Farbe', 'palette'],
    items.some(i => i.t === 'shape') && ['fill', 'Füllung', 'fill'],
    items.some(i => i.t === 'line') && ['line', 'Linie', 'conn'],
    items.some(isWritingInk) && ['totext', 'In Text', 'text'],
    items.some(isWritingInk) && ['straight', 'Begradigen', 'shape'],
    ['cut', 'Ausschneiden', 'cut'], ['copy', 'Kopieren', 'copy'], ['dup', 'Duplizieren', 'dup'],
    ['front', 'Nach vorn', 'front'], ['back', 'Nach hinten', 'backward'],
    ['elem', 'Als Element', 'element'], ['share', 'Als Bild', 'share'], ['del', 'Löschen', 'trash'],
  ].filter(Boolean);
  m.innerHTML = b.map(([a, l, i]) => `<button data-s="${a}" title="${l}" aria-label="${l}"${a === 'del' ? ' class="danger"' : ''}>${ic(i)}<span>${l}</span></button>`).join('');
  m.hidden = false;
  positionSelMenu();
}
function positionSelMenu() {
  const m = $('#e-selmenu');
  if (m.hidden || !E || !E.sel) return;
  const r = E.selScreenRect();
  if (!r) { m.hidden = true; return; }
  const mw = m.offsetWidth, mh = m.offsetHeight, vw = E.vw, vh = E.vh;
  let x = (r[0] + r[2]) / 2 - mw / 2;
  x = clamp(x, 8, Math.max(8, vw - mw - 8));
  let y = r[1] - mh - 50;
  if (y < 8) y = r[3] + 18;
  if (y + mh > vh - 8) y = clamp(r[1] + 8, 8, vh - mh - 8);
  m.style.left = x + 'px';
  m.style.top = y + 'px';
}
function replaceSel(fn) {
  const L = E.sel.L, ids = E.sel.ids;
  E.commit(L, L.page.items.map(it => (ids.has(it.id) ? fn(it) : it)));
}
function onSelMenuClick(e) {
  const b = e.target.closest('[data-s]');
  if (!b || !E.sel) return;
  const L = E.sel.L, items = E.selItems(), ids = E.sel.ids;
  switch (b.dataset.s) {
    case 'edit': editText(L, items[0], false); break;
    case 'del': E.commit(L, L.page.items.filter(it => !ids.has(it.id))); break;
    case 'cut': copySel(); E.commit(L, L.page.items.filter(it => !ids.has(it.id))); toast('Ausgeschnitten'); break;
    case 'copy': copySel(); toast('Kopiert'); break;
    case 'dup': {
      const c = cloneItems(items, 30, 30, pageIndex(L.page.items));
      E.commit(L, [...L.page.items, ...c]);
      E.select(L, c.map(i => i.id));
      break;
    }
    case 'front': E.commit(L, [...L.page.items.filter(it => !ids.has(it.id)), ...items]); break;
    case 'back': E.commit(L, [...items, ...L.page.items.filter(it => !ids.has(it.id))]); break;
    case 'color': colorPop(b, items); break;
    case 'fill': fillPop(b); break;
    case 'line': linePop(b); break;
    case 'elem': saveAsElement(items); break;
    case 'share': exportItemsPNG(items, doc.name + ' – Auswahl').catch(() => toast('Export fehlgeschlagen')); break;
    case 'totext': convertSelToText(); break;
    case 'straight': straightenSel(); break;
  }
}
function copySel() {
  const L = E.sel.L;
  clipboard = cloneItems(E.selItems(), 0, 0, pageIndex(L.page.items));
  if (tool === 'lasso') renderOpts();
}
function colorPop(anchor, items) {
  const hasSticky = items.some(i => i.t === 'sticky'), hasOther = items.some(i => i.t !== 'sticky');
  popover(anchor, `<div class="popcol">
    ${hasOther ? `<p class="lab">Farbe</p><div class="sws">${INK.concat(['#ffffff', '#8e8e93']).map(c => swatch(c, false, 'data-c="ink"')).join('')}
      <label class="sw cp"><i style="--c:conic-gradient(#e0462f,#f2b705,#1f8a5b,#14a3b8,#2f5bea,#7a4fd6,#e0462f)"></i><input type="color" data-c="custom" aria-label="Eigene Farbe"></label></div>` : ''}
    ${items.some(i => i.t === 'ink' && i.k === 'hl') ? `<p class="lab">Textmarker</p><div class="sws">${HL.map(c => swatch(c, false, 'data-c="hl"')).join('')}</div>` : ''}
    ${hasSticky ? `<p class="lab">Haftnotiz</p><div class="sws">${STICKY_COLORS.map(c => swatch(c, false, 'data-c="sticky"')).join('')}</div>` : ''}
  </div>`, (el, close) => {
    const apply = (kind, c) => {
      replaceSel(it => {
        if (kind === 'sticky') return it.t === 'sticky' ? { ...it, bg: c } : it;
        if (kind === 'hl') return it.t === 'ink' && it.k === 'hl' ? { ...it, c } : it;
        switch (it.t) {
          case 'ink': return it.k === 'hl' ? it : { ...it, c };
          case 'shape': return { ...it, sc: c, fc: it.fc === 'none' ? 'none' : isLightColor(it.fc) ? tint(c) : c, lc: it.fc !== 'none' && !isLightColor(it.fc) && !isLightColor(c) ? '#ffffff' : undefined };
          case 'text': case 'line': case 'tape': return { ...it, c };
          default: return it;
        }
      });
    };
    el.addEventListener('click', e => { const s = e.target.closest('[data-c]'); if (s && s.tagName === 'BUTTON') { apply(s.dataset.c, s.dataset.v); close(); } });
    const cp = el.querySelector('input[type=color]');
    if (cp) cp.addEventListener('change', () => { apply('ink', cp.value); close(); });
  }, { align: 'center' });
}
function fillPop(anchor) {
  menu(anchor, [{ label: 'Ohne Füllung', act: 'none' }, { label: 'Hell', act: 'light' }, { label: 'Voll', act: 'solid' }], v => {
    replaceSel(it => it.t !== 'shape' ? it : { ...it, fc: v === 'none' ? 'none' : v === 'light' ? tint(it.sc === 'none' ? '#1d1d1f' : it.sc) : it.sc, lc: v === 'solid' && !isLightColor(it.sc) ? '#ffffff' : undefined });
  }, { align: 'center' });
}
function linePop(anchor) {
  const one = E.selItems().find(i => i.t === 'line');
  menu(anchor, [
    ...ROUTES.map(([v, l]) => ({ label: l, act: 'r:' + v, on: one.route === v })), { sep: true },
    { label: 'Pfeil am Ende', act: 'h:bh', on: !!one.bh }, { label: 'Pfeil am Anfang', act: 'h:ah', on: !!one.ah }, { label: 'Gestrichelt', act: 'd', on: !!one.dash },
  ], v => {
    replaceSel(it => {
      if (it.t !== 'line') return it;
      if (v.startsWith('r:')) return { ...it, route: v.slice(2) };
      if (v === 'h:bh') return { ...it, bh: one.bh ? 0 : 1 };
      if (v === 'h:ah') return { ...it, ah: one.ah ? 0 : 1 };
      if (v === 'd') return { ...it, dash: !one.dash };
      return it;
    });
  }, { align: 'center' });
}

// ---------- Einfügen ----------
function viewCenterLocal() { const L = curL(); return { L, c: E.viewCenter(L) }; }
function insertItems(items, { select = true, keepPos = false } = {}) {
  if (!items.length) return;
  const { L, c } = viewCenterLocal();
  const b = contentBounds(items);
  let dx = 0, dy = 0;
  if (!keepPos && b) { dx = c[0] - (b[0] + b[2]) / 2; dy = c[1] - (b[1] + b[3]) / 2; }
  const n = cloneItems(items, dx, dy, pageIndex(items));
  E.commit(L, [...L.page.items, ...n]);
  if (select) { setTool('lasso'); E.select(L, n.map(i => i.id)); }
  return n;
}
function paste() {
  if (!clipboard) { toast('Zwischenablage ist leer'); return; }
  insertItems(clipboard);
}
async function insertImage(capture) {
  const f = await pickFile('image/*', { capture });
  if (f) await addImageFile(f);
}
async function addImageFile(f) {
  try {
    toast('Bild wird eingefügt …', 1500);
    const { id, w, h } = await importImage(f);
    const L = curL();
    const maxW = (E.board ? E.vw / E.cam.z : L.page.w) * 0.6;
    const s = Math.min(1, maxW / w, (E.vh / E.cam.z * 0.6) / h);
    insertItems([{ id: uid(), t: 'img', x: 0, y: 0, w: r1(w * s), h: r1(h * s), rot: 0, asset: id }]);
  } catch (e) { toast('Bild konnte nicht geladen werden'); }
}
function onPaste(e) {
  if (!doc || editing || (e.target && e.target.matches && e.target.matches('input,textarea'))) return;
  const f = [...(e.clipboardData ? e.clipboardData.files : [])].find(x => x.type.startsWith('image/'));
  if (f) { e.preventDefault(); addImageFile(f); return; }
  if (clipboard) { e.preventDefault(); paste(); }
}

// ---------- Elemente ----------
async function saveAsElement(items) {
  promptBox('Als Element speichern', 'Name', 'Mein Element', async name => {
    const b = contentBounds(items);
    const c = cloneItems(items, -b[0], -b[1], pageIndex(E.sel ? E.sel.L.page.items : items));
    await saveElement({ id: uid(), name, items: c, created: Date.now() });
    toast('Element gespeichert – du findest es unter Elemente');
  });
}
async function elementsModal() {
  const mine = await listElements();
  const all = [...mine.map(e => ({ ...e, mine: true })), ...BUILTIN_ELEMENTS.map(e => ({ id: e.id, name: e.name, items: e.items() }))];
  modal(`<h2>Elemente</h2><p class="muted small">Tippen fügt das Element in der Mitte ein. Eigene Elemente legst du über das Lasso an: Auswahl → „Als Element“.</p>
    <div class="elgrid">${all.map((e, i) => `<div class="el"><button class="elb" data-i="${i}"><canvas width="220" height="160"></canvas><span>${esc(e.name)}</span></button>${e.mine ? `<button class="ib sm eldel" data-del="${esc(e.id)}" aria-label="Löschen">${ic('trash')}</button>` : ''}</div>`).join('')}</div>
    <div class="row"><button class="pri" data-close>Schließen</button></div>`, (sh, close) => {
    sh.querySelectorAll('canvas').forEach((cv, i) => drawItemsThumb(cv, all[i].items, 16));
    sh.addEventListener('click', async e => {
      const d = e.target.closest('[data-del]');
      if (d) { await deleteElement(d.dataset.del); d.parentElement.remove(); toast('Element gelöscht'); return; }
      const b = e.target.closest('[data-i]');
      if (b) { close(); insertItems(all[+b.dataset.i].items); }
    });
  }, { wide: true });
}

// ---------- Kopfzeile, Menüs ----------
function onEdClick(e) {
  const b = e.target.closest('[data-a]');
  if (!b || !$('#ed').contains(b) || b.closest('.modal,.pop')) return;
  switch (b.dataset.a) {
    case 'back': closeEditor(); break;
    case 'undo': undo(); break;
    case 'redo': redo(); break;
    case 'add': addMenu(b); break;
    case 'more': moreMenu(b); break;
    case 'title': renameDoc(); break;
    case 'zoom': zoomMenu(b); break;
    case 'pprev': E.scrollToPage(Math.max(0, E.currentPage() - 1)); break;
    case 'pnext': E.scrollToPage(Math.min(E.L.length - 1, E.currentPage() + 1)); break;
    case 'pover': overview(); break;
    case 'padd': addPage(E.currentPage() + 1); break;
  }
}
function renameDoc() {
  promptBox('Umbenennen', 'Name', doc.name, v => { doc.name = v; $('#e-title').textContent = v; touchDoc(doc); });
}
function addMenu(anchor) {
  const nb = doc.type !== 'board';
  menu(anchor, [
    { icon: 'image', label: 'Bild aus Dateien', act: 'img' }, { icon: 'camera', label: 'Foto aufnehmen', act: 'cam' },
    { icon: 'sticky', label: 'Haftnotiz', act: 'sticky' }, { icon: 'text', label: 'Textfeld', act: 'text' }, { icon: 'element', label: 'Element …', act: 'elem' },
    !nb && { icon: 'board', label: 'Vorlage einfügen …', act: 'tpl' },
    nb && { sep: true }, nb && { icon: 'page', label: 'Seite danach einfügen', act: 'page' }, nb && { icon: 'pdf', label: 'PDF-Seiten anhängen …', act: 'pdf' },
  ], act => {
    const { L, c } = viewCenterLocal();
    switch (act) {
      case 'img': insertImage(false); break;
      case 'cam': insertImage(true); break;
      case 'sticky': editText(L, { id: uid(), t: 'sticky', x: r1(c[0] - 110), y: r1(c[1] - 110), w: 220, h: 220, rot: 0, bg: ts().sticky.bg, v: '', s: 30 }, true); break;
      case 'text': { const s = SIZES.text[ts().text.s] || 24; editText(L, { id: uid(), t: 'text', x: r1(c[0] - 200), y: r1(c[1] - s), w: 400, s, c: ts().text.c, v: '', f: ts().text.f, b: ts().text.b }, true); break; }
      case 'elem': elementsModal(); break;
      case 'tpl': boardTemplateModal(); break;
      case 'page': addPage(E.currentPage() + 1); break;
      case 'pdf': appendPdf(); break;
    }
  });
}
function moreMenu(anchor) {
  const nb = doc.type !== 'board';
  const L = curL();
  const bm = nb && doc.bookmarks && doc.bookmarks[L.page.id];
  menu(anchor, [
    { icon: 'edit', label: 'Umbenennen', act: 'rename' },
    nb && { icon: 'page', label: 'Papier & Vorlage …', act: 'paper' },
    nb && { icon: 'bookmark', label: bm ? 'Lesezeichen entfernen' : 'Lesezeichen setzen', act: 'bm' },
    nb && { icon: 'pages', label: 'Seitenübersicht', act: 'over' },
    nb && { icon: 'move', label: doc.scroll === 'h' ? 'Vertikal blättern' : 'Horizontal blättern', act: 'scroll' },
    !nb && { icon: 'board', label: 'Hintergrund …', act: 'bg' },
    !nb && { icon: 'map', label: lib.settings.minimap ? 'Minikarte ausblenden' : 'Minikarte einblenden', act: 'mm' },
    !nb && { icon: 'fit', label: 'Alles anzeigen', act: 'fit' },
    { icon: 'eye', label: 'Alle Tapes aufdecken', act: 'tapes1' }, { icon: 'eyeoff', label: 'Alle Tapes verdecken', act: 'tapes0' },
    { sep: true },
    { icon: 'pdf', label: 'Als PDF exportieren', act: 'pdf' }, { icon: 'image', label: nb ? 'Seite als Bild exportieren' : 'Als Bild exportieren', act: 'png' },
    nb && { icon: 'board', label: 'In Whiteboard umwandeln', act: 'convert' },
    { sep: true }, { icon: 'settings', label: 'Einstellungen', act: 'settings' },
  ], async act => {
    try {
      switch (act) {
        case 'rename': renameDoc(); break;
        case 'paper': paperModal(); break;
        case 'bm': toggleBookmark(); break;
        case 'over': overview(); break;
        case 'scroll': { const i = E.currentPage(); doc.scroll = doc.scroll === 'h' ? 'v' : 'h'; touchDoc(doc); E.layout(); E.cam.z = E.fitZ(); E.scrollToPage(i); break; }
        case 'bg': bgMenu(anchor); break;
        case 'mm': lib.settings.minimap = !lib.settings.minimap; saveLibrary(); $('#e-mm').hidden = !lib.settings.minimap; mmDirty = true; E.invalidate(); break;
        case 'fit': E.fitContent(); break;
        case 'tapes1': setAllTapes(true); break;
        case 'tapes0': setAllTapes(false); break;
        case 'pdf': await exportDocPDF(doc); break;
        case 'png': await exportPagePNG(doc, L.page, L.i + 1); break;
        case 'convert': convertToBoard(); break;
        case 'settings': settingsModal({ withBackup: false }); break;
      }
    } catch (e) { toast('Das hat nicht geklappt: ' + (e && e.message ? e.message : 'Fehler')); }
  });
}
function bgMenu(anchor) {
  menu(anchor, Object.entries(BOARD_BG).map(([k, l]) => ({ label: l, act: k, on: (doc.bg || 'dots') === k })), k => { doc.bg = k; touchDoc(doc); E.invalidate(); });
}
function zoomMenu(anchor) {
  menu(anchor, [
    { icon: 'zin', label: 'Vergrößern', act: 'in' }, { icon: 'zout', label: 'Verkleinern', act: 'out' },
    { icon: 'fit', label: 'Alles anzeigen', act: 'fit' }, { label: '100 %', act: '100' },
    { sep: true }, { icon: 'map', label: lib.settings.minimap ? 'Minikarte ausblenden' : 'Minikarte einblenden', act: 'mm' },
  ], a => {
    if (a === 'in') E.setZoom(E.cam.z * 1.5);
    else if (a === 'out') E.setZoom(E.cam.z / 1.5);
    else if (a === 'fit') E.fitContent();
    else if (a === '100') E.setZoom(1);
    else if (a === 'mm') { lib.settings.minimap = !lib.settings.minimap; saveLibrary(); $('#e-mm').hidden = !lib.settings.minimap; mmDirty = true; E.invalidate(); }
  }, { align: 'end' });
}

// ---------- HUD: Seitenanzeige, Zoom, Minikarte ----------
function refreshHud() {
  if (!doc) return;
  if (doc.type === 'board') {
    $('#e-zoom').textContent = Math.round(E.cam.z * 100) + ' %';
    mmDirty = true;
  } else {
    const i = E.currentPage(), n = E.L.length;
    const bm = doc.bookmarks && doc.bookmarks[E.L[i].page.id];
    $('#e-pgnum').textContent = `${i + 1} / ${n}`;
    $('#e-pgnum').classList.toggle('bm', !!bm);
    $('#ed [data-a=pprev]').disabled = i === 0;
    $('#ed [data-a=pnext]').disabled = i >= n - 1;
  }
}
function mmGeom() {
  const cv = $('#e-mm canvas'), W = cv.clientWidth, H = cv.clientHeight;
  const items = E.L[0].page.items;
  const vr = [E.cam.x, E.cam.y, E.cam.x + E.vw / E.cam.z, E.cam.y + E.vh / E.cam.z];
  let b = contentBounds(items);
  b = b ? [Math.min(b[0], vr[0]), Math.min(b[1], vr[1]), Math.max(b[2], vr[2]), Math.max(b[3], vr[3])] : vr;
  const pad = (b[2] - b[0]) * 0.06;
  b = [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad];
  const s = Math.min(W / (b[2] - b[0]), H / (b[3] - b[1]));
  const ox = (W - (b[2] - b[0]) * s) / 2 - b[0] * s, oy = (H - (b[3] - b[1]) * s) / 2 - b[1] * s;
  return { cv, W, H, s, ox, oy, vr, items };
}
function drawMinimap() {
  if (!lib.settings.minimap || $('#e-mm').hidden) return;
  const now = performance.now();
  if (now - mmLast < 60) { setTimeout(() => E && E.schedule(), 70); return; }
  mmLast = now;
  mmDirty = false;
  const { cv, W, H, s, ox, oy, vr, items } = mmGeom();
  const d = Math.min(window.devicePixelRatio || 1, 2);
  if (cv.width !== Math.round(W * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
  const x = cv.getContext('2d');
  x.setTransform(d, 0, 0, d, 0, 0);
  x.clearRect(0, 0, W, H);
  x.setTransform(d * s, 0, 0, d * s, ox * d, oy * d);
  const idx = pageIndex(items);
  for (const it of items) {
    if (it.t === 'ink') { if (it.k === 'hl') continue; x.fillStyle = it.c; x.fill(inkPath(it)); continue; }
    if (it.t === 'line') { x.strokeStyle = it.c; x.lineWidth = Math.max(it.w, 1.2 / s); x.stroke(lineGeom(it, idx).path); continue; }
    if (it.t === 'shape' && it.fc === 'none') { x.save(); const f = frame(it); x.translate(f.cx, f.cy); x.rotate(f.rot); x.strokeStyle = it.sc; x.lineWidth = Math.max(it.sw, 1.2 / s); x.strokeRect(-f.w / 2, -f.h / 2, f.w, f.h); x.restore(); continue; }
    const b = bbox(it, idx);
    if (it.t === 'text') { const f = frame(it); x.fillStyle = 'rgba(29,29,31,.45)'; x.fillRect(it.x, it.y + f.h * 0.2, Math.min(it.w, f.w), Math.max(f.h * 0.6, 2 / s)); continue; }
    x.fillStyle = it.t === 'sticky' ? it.bg : it.t === 'shape' ? it.fc : it.t === 'img' ? '#b9c0cc' : it.t === 'tape' ? it.c : 'rgba(0,0,0,.35)';
    x.fillRect(b[0], b[1], Math.max(b[2] - b[0], 2 / s), Math.max(b[3] - b[1], 2 / s));
  }
  x.setTransform(d, 0, 0, d, 0, 0);
  const rx = vr[0] * s + ox, ry = vr[1] * s + oy, rw = (vr[2] - vr[0]) * s, rh = (vr[3] - vr[1]) * s;
  x.fillStyle = 'rgba(47,91,234,.1)';
  x.fillRect(rx, ry, rw, rh);
  x.strokeStyle = '#2f5bea';
  x.lineWidth = 1.5;
  x.strokeRect(rx + 0.75, ry + 0.75, rw - 1.5, rh - 1.5);
}
function bindMinimap() {
  const cv = $('#e-mm canvas');
  let drag = false;
  const go = e => {
    const r = cv.getBoundingClientRect();
    const { s, ox, oy } = mmGeom();
    E.centerOn((e.clientX - r.left - ox) / s, (e.clientY - r.top - oy) / s);
  };
  cv.addEventListener('pointerdown', e => { drag = true; cv.setPointerCapture(e.pointerId); go(e); });
  cv.addEventListener('pointermove', e => { if (drag) go(e); });
  cv.addEventListener('pointerup', () => { drag = false; });
  cv.addEventListener('pointercancel', () => { drag = false; });
}

// ---------- Seiten (Notizbuch) ----------
function pageDefaults() {
  const cur = curL() ? curL().page : null;
  const pp = doc.paper || { tpl: 'lined', color: 'white', size: 'a4p' };
  return { tpl: cur && !cur.bg ? cur.tpl : pp.tpl, color: cur && !cur.bg ? cur.color : pp.color, size: pp.size || 'a4p', w: cur && !cur.bg ? cur.w : undefined, h: cur && !cur.bg ? cur.h : undefined };
}
function relayout(keepIndex) {
  E.setPages(E.L.map(e => e.page));
  doc.pages = E.pages.map(p => p.id);
  touchDoc(doc);
  if (keepIndex !== undefined) E.scrollToPage(clamp(keepIndex, 0, E.L.length - 1));
  refreshHud();
}
function pagesArr() { return E.L.map(e => e.page); }
function addPage(at) {
  const p = newPage(pageDefaults());
  putPage(p);
  const arr = pagesArr();
  arr.splice(at, 0, p);
  E.setPages(arr);
  relayout(at);
  toast(`Seite ${at + 1} eingefügt`, 1500);
}
async function dupPage(i) {
  const c = await duplicatePage(E.L[i].page);
  const arr = pagesArr();
  arr.splice(i + 1, 0, c);
  E.setPages(arr);
  relayout(i + 1);
}
function movePage(i, d) {
  const arr = pagesArr(), j = i + d;
  if (j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
  E.setPages(arr);
  relayout(j);
}
function delPage(i, after) {
  if (E.L.length <= 1) { toast('Ein Notizbuch braucht mindestens eine Seite'); return; }
  confirmBox(`Seite ${i + 1} löschen?`, 'Das lässt sich nicht rückgängig machen.', 'Löschen', async () => {
    const p = E.L[i].page;
    const arr = pagesArr().filter(x => x !== p);
    if (doc.bookmarks) delete doc.bookmarks[p.id];
    E.clearSelection();
    E.setPages(arr);
    relayout(Math.min(i, arr.length - 1));
    await deletePage(p.id);
    if (after) after();
  });
}
function toggleBookmark(i = E.currentPage(), after) {
  const p = E.L[i].page;
  doc.bookmarks = doc.bookmarks || {};
  if (doc.bookmarks[p.id]) { delete doc.bookmarks[p.id]; touchDoc(doc); refreshHud(); toast('Lesezeichen entfernt'); if (after) after(); return; }
  promptBox('Lesezeichen', 'Titel', `Seite ${i + 1}`, v => { doc.bookmarks[p.id] = v; touchDoc(doc); refreshHud(); toast('Lesezeichen gesetzt'); if (after) after(); }, 'Setzen');
}
async function appendPdf() {
  const f = await pickFile('application/pdf,.pdf');
  if (!f) return;
  try {
    const pages = await pdfToPages(f, (i, n) => toast(`PDF wird importiert: Seite ${i} von ${n}`, 4000));
    const arr = pagesArr();
    const at = E.currentPage() + 1;
    arr.splice(at, 0, ...pages);
    E.setPages(arr);
    relayout(at);
    toast(`${plural(pages.length, 'Seite', 'Seiten')} angehängt`);
  } catch (e) { toast('PDF konnte nicht gelesen werden'); }
}
function overview() {
  let tab = 'all';
  modal(`<div class="ovhead"><h2>${esc(doc.name)}</h2>${seg('tab', [['all', 'Alle Seiten'], ['bm', 'Lesezeichen']], 'all')}</div>
    <div class="thumbs" data-grid></div>
    <div class="row"><button class="ghost" data-x="add">${ic('plus')}Seite am Ende</button><button class="pri" data-close>Fertig</button></div>`, (sh, close) => {
    const grid = sh.querySelector('[data-grid]');
    const render = () => {
      const cur = E.currentPage();
      const list = E.L.map((e, i) => ({ e, i })).filter(({ e }) => tab === 'all' || (doc.bookmarks && doc.bookmarks[e.page.id]));
      if (!list.length) { grid.innerHTML = '<p class="muted">Noch keine Lesezeichen. Setze eines über ⋯ → „Lesezeichen setzen“.</p>'; return; }
      grid.innerHTML = list.map(({ e, i }) => {
        const bm = doc.bookmarks && doc.bookmarks[e.page.id];
        return `<div class="th${i === cur ? ' on' : ''}"><button class="thb" data-go="${i}" aria-label="Seite ${i + 1}"><canvas width="160" height="${Math.round(160 * e.page.h / e.page.w)}"></canvas></button>
        <div class="thr"><span>${bm ? esc(bm) : 'Seite ' + (i + 1)}</span><button class="ib sm${bm ? ' bmon' : ''}" data-bm="${i}" aria-label="Lesezeichen">${ic('bookmark')}</button><button class="ib sm" data-pm="${i}" aria-label="Seitenmenü">${ic('more')}</button></div></div>`;
      }).join('');
      grid.querySelectorAll('canvas').forEach((cv, k) => drawPageThumb(cv, list[k].e.page));
    };
    render();
    sh.addEventListener('click', e => {
      const t = e.target.closest('[data-o=tab]');
      if (t) { tab = t.dataset.v; sh.querySelectorAll('[data-o=tab]').forEach(x => x.setAttribute('aria-pressed', x === t)); render(); return; }
      const g = e.target.closest('[data-go]');
      if (g) { close(); E.scrollToPage(+g.dataset.go); return; }
      const b = e.target.closest('[data-bm]');
      if (b) { toggleBookmark(+b.dataset.bm, render); return; }
      const m = e.target.closest('[data-pm]');
      if (m) {
        const i = +m.dataset.pm;
        menu(m, [{ icon: 'dup', label: 'Duplizieren', act: 'dup' }, { icon: 'up', label: 'Nach vorn', act: 'up' }, { icon: 'down', label: 'Nach hinten', act: 'down' },
          { icon: 'page', label: 'Papier ändern …', act: 'paper' }, { icon: 'image', label: 'Als Bild exportieren', act: 'png' }, { sep: true }, { icon: 'trash', label: 'Löschen', act: 'del', danger: true }], async a => {
          if (a === 'dup') { await dupPage(i); render(); }
          if (a === 'up') { movePage(i, -1); render(); }
          if (a === 'down') { movePage(i, 1); render(); }
          if (a === 'paper') { close(); E.scrollToPage(i); paperModal(); }
          if (a === 'png') exportPagePNG(doc, E.L[i].page, i + 1);
          if (a === 'del') delPage(i, render);
        });
        return;
      }
      if (e.target.closest('[data-x=add]')) { addPage(E.L.length); render(); }
    });
  }, { wide: true });
}
function paperModal() {
  const L = curL(), p = L.page;
  let tpl = p.tpl, color = p.color;
  modal(`<h2>Papier</h2>
    <p class="lab">Vorlage</p><div class="tpgrid">${Object.entries(TEMPLATES).map(([k, l]) => `<button class="tpb" data-t="${k}" aria-pressed="${k === tpl}"><canvas width="120" height="170"></canvas><span>${l}</span></button>`).join('')}</div>
    <p class="lab">Farbe</p><div class="sws">${Object.entries(PAPER_COLORS).map(([k, c]) => `<button class="sw paper" data-pc="${k}" aria-pressed="${k === color}" title="${PAPER_NAMES[k]}" aria-label="${PAPER_NAMES[k]}"><i style="--c:${c}"></i></button>`).join('')}</div>
    ${p.bg ? '<p class="muted small">Diese Seite hat einen PDF-Hintergrund. Die Vorlage liegt darunter.</p>' : ''}
    <div class="row"><button class="ghost" data-close>Abbrechen</button><button class="ghost" data-x="all">Für alle Seiten</button><button class="pri" data-x="one">Für diese Seite</button></div>`, (sh, close) => {
    const draw = () => sh.querySelectorAll('.tpb canvas').forEach(cv => { const k = cv.parentElement.dataset.t; drawPageThumb(cv, { w: 1000, h: 1414, tpl: k, color, items: [] }); });
    draw();
    sh.addEventListener('click', e => {
      const t = e.target.closest('[data-t]');
      if (t) { tpl = t.dataset.t; sh.querySelectorAll('[data-t]').forEach(x => x.setAttribute('aria-pressed', x === t)); return; }
      const c = e.target.closest('[data-pc]');
      if (c) { color = c.dataset.pc; sh.querySelectorAll('[data-pc]').forEach(x => x.setAttribute('aria-pressed', x === c)); draw(); return; }
      const x = e.target.closest('[data-x]');
      if (!x) return;
      const targets = x.dataset.x === 'all' ? E.L.map(e => e.page) : [p];
      for (const pg of targets) { pg.tpl = tpl; pg.color = color; putPage(pg); }
      doc.paper = { ...(doc.paper || {}), tpl, color };
      touchDoc(doc);
      E.invalidate();
      close();
    });
  }, { wide: true });
}
async function convertToBoard() {
  const { createDocFromBoardItems } = await import('./library.js');
  const items = [];
  let y = 0;
  for (const e of E.L) {
    const p = e.page, x = -p.w / 2;
    items.push({ id: uid(), t: 'shape', k: 'rect', x, y, w: p.w, h: p.h, rot: 0, sc: '#d4d4cf', fc: '#ffffff', sw: 2, v: '', s: 22 });
    if (p.bg) items.push({ id: uid(), t: 'img', x, y, w: p.w, h: p.h, rot: 0, asset: p.bg });
    items.push(...cloneItems(p.items, x, y, pageIndex(p.items)));
    y += p.h + 120;
  }
  const nd = createDocFromBoardItems(doc.name + ' (Whiteboard)', items);
  await closeEditor();
  toast('Als Whiteboard angelegt');
  const { openDoc } = await import('./library.js');
  openDoc(nd.id);
}
function boardTemplateModal() {
  const list = Object.entries(BOARD_TEMPLATES).filter(([k]) => k !== 'blank');
  modal(`<h2>Vorlage einfügen</h2><div class="elgrid">${list.map(([k, t]) => `<div class="el"><button class="elb" data-k="${k}"><canvas width="240" height="160"></canvas><span>${t.name}</span></button></div>`).join('')}</div>
    <div class="row"><button class="ghost" data-close>Abbrechen</button></div>`, (sh, close) => {
    const made = list.map(([, t]) => t.make());
    sh.querySelectorAll('canvas').forEach((cv, i) => drawItemsThumb(cv, made[i], 10));
    sh.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b) return; close(); insertItems(made[list.findIndex(([k]) => k === b.dataset.k)]); });
  }, { wide: true });
}

// ---------- Handschrift -> Text, Formen begradigen ----------
let pend = null, lastErr = 0;
function inkError(e) {
  if (Date.now() - lastErr < 8000) return;
  lastErr = Date.now();
  toast(inkErrorText(e), 4000);
}
async function toggleAutoText() {
  lib.settings.autoText = !lib.settings.autoText;
  saveLibrary();
  renderOpts();
  if (!lib.settings.autoText) { toast('Schrift → Text aus', 1500); return; }
  toast('Schreib einfach – nach einer kurzen Pause wird Text daraus. Rückgängig holt die Handschrift zurück.', 4200);
  if (hasNativeInk()) {
    const st = await inkModelStatus();
    if (st.native && !st.downloaded && !st.error) downloadInkModel().catch(inkError);
  }
}
function inkAdded(L, it) {
  if (!lib.settings.autoText || it.k === 'hl') return;
  if (pend && pend.pid !== L.page.id) flushPending();
  if (!pend) pend = { pid: L.page.id, ids: new Set(), timer: 0 };
  pend.ids.add(it.id);
  clearTimeout(pend.timer);
  pend.timer = setTimeout(() => flushPending(), 1100);
}
async function flushPending() {
  const p = pend;
  pend = null;
  if (!p) return;
  clearTimeout(p.timer);
  let L = E.entryOf(p.pid);
  if (!L) return;
  const strokes = L.page.items.filter(it => p.ids.has(it.id));
  if (!strokes.length) return;
  let lines;
  try { lines = await recognizeStrokes(strokes); } catch (e) { inkError(e); return; }
  L = E.entryOf(p.pid);
  if (!L || !doc) return;
  const alive = new Set(L.page.items.filter(it => p.ids.has(it.id)).map(it => it.id));
  if (!alive.size) return;
  const f = ts().text.f || 'sans';
  let next = L.page.items;
  let n = 0;
  for (const line of lines) {
    if (!line.text || !line.strokes.every(sk => alive.has(sk.id))) continue;
    const ids = new Set(line.strokes.map(sk => sk.id));
    const t = lineToText(line, { c: line.strokes[0].c, f });
    next = next.filter(it => !ids.has(it.id));
    const tgt = findAppendTarget(next, t);
    next = tgt ? next.map(x => (x === tgt ? appendText(tgt, t) : x)) : [...next, t];
    n++;
  }
  if (n) E.commit(L, next);
}
async function convertSelToText() {
  const L = E.sel.L;
  const strokes = E.selItems().filter(isWritingInk);
  if (!strokes.length) return;
  toast('Handschrift wird erkannt …', 6000);
  let lines;
  try { lines = await recognizeStrokes(strokes); } catch (e) { toast(inkErrorText(e), 4000); return; }
  const text = lines.map(l => l.text).filter(Boolean).join('\n');
  toast(text ? 'Erkannt' : 'Nichts erkannt', 1000);
  const single = lines.length === 1 && lines[0].candidates.length > 1;
  modal(`<h2>Erkannter Text</h2>
    <textarea class="recta" rows="${Math.min(8, Math.max(2, lines.length + 1))}" aria-label="Erkannter Text">${esc(text)}</textarea>
    ${single ? `<p class="lab">Alternativen</p><div class="chips">${lines[0].candidates.slice(0, 6).map((c, i) => `<button class="chip" data-alt="${i}">${esc(c)}</button>`).join('')}</div>` : ''}
    <div class="row"><button class="ghost" data-close>Abbrechen</button><button class="ghost" data-copy>${ic('copy')}Kopieren</button><button class="pri" data-ok>Als Text einsetzen</button></div>`, (sh, close) => {
    const ta = sh.querySelector('textarea');
    sh.addEventListener('click', async e => {
      const alt = e.target.closest('[data-alt]');
      if (alt) { ta.value = lines[0].candidates[+alt.dataset.alt]; return; }
      if (e.target.closest('[data-copy]')) {
        try { await navigator.clipboard.writeText(ta.value); toast('Kopiert', 1200); } catch (_) { ta.select(); toast('Text markiert – jetzt kopieren', 1800); }
        return;
      }
      if (e.target.closest('[data-ok]')) {
        const v = ta.value.trim();
        if (!v) { close(); return; }
        const ids = new Set(strokes.map(sk => sk.id));
        const item = linesToText(lines.filter(l => l.text).length ? lines.filter(l => l.text) : lines, v, { c: strokes[0].c, f: ts().text.f || 'sans' });
        const cur = E.entryOf(L.page.id) || L;
        E.commit(cur, [...cur.page.items.filter(it => !ids.has(it.id)), item]);
        E.select(cur, [item.id]);
        close();
      }
    });
    setTimeout(() => ta.focus(), 60);
  });
}
function straightenSel() {
  const L = E.sel.L, sel = E.selItems();
  let items = L.page.items, n = 0;
  const keep = [];
  for (const it of sel) {
    if (!isWritingInk(it)) { keep.push(it.id); continue; }
    const r = recognize(it.p);
    if (!r) { keep.push(it.id); continue; }
    const others = items.filter(x => x.id !== it.id);
    const head = arrowheadTarget(others, r, pageIndex(others));
    if (head) { items = others.map(x => (x.id === head.it.id ? { ...x, [head.key]: 1 } : x)); n++; continue; }
    const ni = recToItem(r, { c: it.c, w: it.w });
    ni.id = it.id;
    items = items.map(x => (x.id === it.id ? ni : x));
    keep.push(ni.id);
    n++;
  }
  if (!n) { toast('Keine Formen erkannt'); return; }
  E.commit(L, items);
  E.select(L, keep.filter(id => items.some(x => x.id === id)));
  toast(`${plural(n, 'Form', 'Formen')} begradigt`, 1500);
}

// ---------- Tastatur ----------
function onKey(e) {
  if (!doc || e.target.matches('input,textarea,select') || document.querySelector('.modal')) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (e.code === 'Space' && !mod) { E.spaceDown = true; $('#e-stage').classList.add('panning'); e.preventDefault(); return; }
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (mod && k === 'a') { e.preventDefault(); selectAll(); return; }
  if (mod && k === 'c' && E.sel) { e.preventDefault(); copySel(); toast('Kopiert', 900); return; }
  if (mod && k === 'x' && E.sel) { e.preventDefault(); copySel(); const L = E.sel.L, ids = E.sel.ids; E.commit(L, L.page.items.filter(it => !ids.has(it.id))); return; }
  if (mod && k === 'd' && E.sel) { e.preventDefault(); $('#e-selmenu [data-s=dup]').click(); return; }
  if ((k === 'delete' || k === 'backspace') && E.sel) { e.preventDefault(); const L = E.sel.L, ids = E.sel.ids; E.commit(L, L.page.items.filter(it => !ids.has(it.id))); return; }
  if (k === 'escape') { if (E.sel) E.clearSelection(); else if (tool === 'eyedrop') setTool(prevTool); return; }
  if (mod && (k === '=' || k === '+')) { e.preventDefault(); E.setZoom(E.cam.z * 1.25); return; }
  if (mod && k === '-') { e.preventDefault(); E.setZoom(E.cam.z / 1.25); return; }
  if (mod && k === '0') { e.preventDefault(); if (E.board) E.fitContent(); else { E.cam.z = E.fitZ(); E.scrollToPage(E.currentPage()); } return; }
  if (E.sel && k.startsWith('arrow')) {
    e.preventDefault();
    const st = e.shiftKey ? 10 : 1;
    const d = { arrowleft: [-st, 0], arrowright: [st, 0], arrowup: [0, -st], arrowdown: [0, st] }[k];
    const tr = T.move(d[0], d[1]);
    replaceSel(it => transformItem(it, tr));
    return;
  }
  if (!E.board && (k === 'pagedown' || k === 'arrowright')) { E.scrollToPage(Math.min(E.L.length - 1, E.currentPage() + 1)); return; }
  if (!E.board && (k === 'pageup' || k === 'arrowleft')) { E.scrollToPage(Math.max(0, E.currentPage() - 1)); return; }
  if (!mod && !e.altKey && KEYMAP[k]) setTool(KEYMAP[k]);
}
