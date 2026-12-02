// Kleine Helfer: DOM, IDs, Icons, Dialoge, Toasts.

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const r1 = v => Math.round(v * 10) / 10;
export const r2 = v => Math.round(v * 100) / 100;
export const safeColor = (c, d = '#1d1d1f') => (/^#[0-9a-f]{6}$/i.test(c) ? c : d);
export const fmtDate = t => new Date(t || Date.now()).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
export const isNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
export function capPlugin(name) {
  const C = window.Capacitor;
  if (!isNative) return null;
  return (C.Plugins && C.Plugins[name]) || (C.registerPlugin ? C.registerPlugin(name) : null);
}
export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Icons: 24er Raster, Linien in currentColor
export const IC = {
  back: 'M15 5l-7 7 7 7', left: 'M15 6l-6 6 6 6', right: 'M9 6l6 6-6 6', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  more: 'M5 12h.01M12 12h.01M19 12h.01', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7',
  lasso: 'M12 4c5 0 8.5 2.2 8.5 5S17 14 12 14s-8.5-2.2-8.5-5S7 4 12 4zM6.5 12.6c-1 1.2-1.2 3 .3 4.2 1.3 1 3.4.6 3.4-1.1 0-1.4-2.2-1.6-2.9-.4M8.5 18.5l-1 2.5',
  pen: 'M4 20l1.2-4.8L16 4.4a2 2 0 0 1 2.8 0l.8.8a2 2 0 0 1 0 2.8L8.8 18.8zM14 6.5l3.5 3.5',
  pencil: 'M4 20l1.5-5L15.5 5l3.5 3.5-10 10zM13.5 7l3.5 3.5M5.5 15l3.5 3.5',
  hl: 'M3 21h7M6.5 17.5L4.5 21M7 16l10.5-11 3 3L10 18.5H7z',
  eraser: 'M9 20h11M4.7 14.7l9-9a2 2 0 0 1 2.8 0l2.8 2.8a2 2 0 0 1 0 2.8L12 18.6a4 4 0 0 1-5.6 0l-1.7-1.7a1.5 1.5 0 0 1 0-2.2zM9 10.5l5 5',
  shape: 'M4 13h7v7H4zM16.5 3.5a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM14 20l3.5-6 3.5 6z',
  conn: 'M3 5h6v5H3zM15 14h6v5h-6zM9 7.5h3a2 2 0 0 1 2 2v5.5a1.5 1.5 0 0 0 1 1.4M12.5 14.5L15 16.5l-2.5 2',
  text: 'M5 7V5h14v2M12 5v14M9 19h6', sticky: 'M5 4h14v10l-5 6H5zM14 20v-6h5',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01', camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  tape: 'M3 9l15-5 3 9-15 5zM7 8l3 9M11.5 6.5l3 9', laser: 'M12 12m-3 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4',
  element: 'M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.2l5.9-.9z', pipette: 'M14.5 4.5l5 5M12 7l5 5M16 4.5a2.1 2.1 0 0 1 3 3l-2 2-3-3zM13 8l-8.5 8.5L4 20l3.5-.5L16 11',
  pages: 'M4 4h6v7H4zM14 4h6v7h-6zM4 14h6v6H4zM14 14h6v6h-6z', search: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM20 20l-4-4',
  folder: 'M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z',
  star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5', copy: 'M8 8h11v12H8zM5 16V4h11', cut: 'M6 7a2.5 2.5 0 1 0 0-.1M6 17a2.5 2.5 0 1 0 0 .1M8.2 8.2L19 19M8.2 15.8L19 5',
  dup: 'M8 8h12v12H8zM4 16V4h12M14 11v6M11 14h6', front: 'M8 8h12v12H8zM4 4h10v3M4 4v10h3', backward: 'M4 4h12v12H4zM20 8v12H8v-3M20 8h-3',
  palette: 'M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2 0-1.4-1-1.6-1-2.8 0-1 .9-1.7 2-1.7h2.2A3.8 3.8 0 0 0 21 10.7C21 6.4 17 3 12 3zM7.5 11h.01M10 7h.01M15 7h.01',
  share: 'M12 15V3M7.5 7.5L12 3l4.5 4.5M5 13v7h14v-7', settings: 'M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3.6 14H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 9.7 3.6V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1.3z',
  board: 'M3 4h18v13H3zM12 17v3M8 21h8M7 9h.01M11 9h.01M15 9h.01M7 13h.01M11 13h.01M15 13h.01',
  notebook: 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6zM6 3v18M9.5 7h6M9.5 10.5h6',
  pdf: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h6M9 17h4', map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
  zin: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM20 20l-4-4M11 8v6M8 11h6', zout: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM20 20l-4-4M8 11h6',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', bookmark: 'M7 3h10v18l-5-4-5 4z', eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  eyeoff: 'M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4M6.6 6.6C3.7 8.5 2 12 2 12s3.6 7 10 7a9.8 9.8 0 0 0 4.4-1M9.9 9.9a3 3 0 0 0 4.2 4.2',
  move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3', edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  fill: 'M5 11l7-7 7 7-7 7zM19 15c0 1.5 1 2.5 1 3.5a1 1 0 0 1-2 0c0-1 1-2 1-3.5z', paste: 'M8 4h8v3H8zM6 5.5H4V21h16V5.5h-2M9 12h6M9 16h4',
  selall: 'M4 4h4M4 4v4M20 4h-4M20 4v4M4 20h4M4 20v-4M20 20h-4M20 20v-4M9 9h6v6H9z', download: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14',
  upload: 'M12 20V9M7.5 13.5L12 9l4.5 4.5M5 5h14', info: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 11v5M12 8h.01',
  doc: 'M6 3h9l4 4v14H6zM14 3v5h5', page: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h3',
};
export const ic = (n, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[n] || ''}"/></svg>`;

// ---------- Toast ----------
let toastT = null;
export function toast(msg, ms = 2800) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('on'), ms);
}

// ---------- Modal ----------
const modalStack = [];
export function modal(html, mount, { wide = false, cls = '', onClose = null } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal';
  wrap.innerHTML = `<div class="sheet${wide ? ' wide' : ''} ${cls}" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(wrap);
  const sheet = wrap.firstElementChild;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    const i = modalStack.indexOf(close);
    if (i >= 0) modalStack.splice(i, 1);
    wrap.remove();
    if (onClose) onClose();
  };
  modalStack.push(close);
  wrap.addEventListener('click', e => { if (e.target === wrap) close(); });
  sheet.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  if (mount) mount(sheet, close);
  return close;
}
export const closeTopModal = () => { const c = modalStack[modalStack.length - 1]; if (c) { c(); return true; } return false; };
export const modalOpen = () => modalStack.length > 0;

export function confirmBox(title, text, label, fn, danger = true) {
  modal(`<h2>${esc(title)}</h2>${text ? `<p class="muted">${esc(text)}</p>` : ''}
    <div class="row"><button class="ghost" data-close>Abbrechen</button><button class="pri${danger ? ' red' : ''}" data-ok>${esc(label)}</button></div>`,
  (sh, close) => { sh.querySelector('[data-ok]').onclick = () => { close(); fn(); }; });
}

export function promptBox(title, label, value, fn, okLabel = 'Speichern') {
  modal(`<h2>${esc(title)}</h2><label class="fld">${esc(label)}<input data-in maxlength="80" autocomplete="off" value="${esc(value)}"></label>
    <div class="row"><button class="ghost" data-close>Abbrechen</button><button class="pri" data-ok>${esc(okLabel)}</button></div>`,
  (sh, close) => {
    const inp = sh.querySelector('[data-in]');
    const ok = () => { const v = inp.value.trim(); if (!v) return; close(); fn(v); };
    sh.querySelector('[data-ok]').onclick = ok;
    inp.onkeydown = e => { if (e.key === 'Enter') ok(); };
    setTimeout(() => { inp.focus(); inp.select(); }, 60);
  });
}

// ---------- Popover (Menü an einem Knopf) ----------
let popClose = null;
export function popover(anchor, html, mount, { align = 'end' } = {}) {
  if (popClose) popClose();
  const el = document.createElement('div');
  el.className = 'pop';
  el.innerHTML = html;
  document.body.appendChild(el);
  const r = anchor.getBoundingClientRect();
  const pw = el.offsetWidth, ph = el.offsetHeight, vw = innerWidth, vh = innerHeight;
  let left = align === 'end' ? r.right - pw : align === 'center' ? r.left + r.width / 2 - pw / 2 : r.left;
  left = clamp(left, 8, vw - pw - 8);
  let top = r.bottom + 6;
  if (top + ph > vh - 8) top = Math.max(8, r.top - ph - 6);
  el.style.left = left + 'px';
  el.style.top = top + 'px';
  const close = () => { el.remove(); document.removeEventListener('pointerdown', outside, true); if (popClose === close) popClose = null; };
  const outside = e => { if (!el.contains(e.target) && !anchor.contains(e.target)) close(); };
  setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
  popClose = close;
  if (mount) mount(el, close);
  return close;
}
export const closePopover = () => { if (popClose) { popClose(); return true; } return false; };

// Menüliste für popover(): items = [{icon,label,act,danger,sep,on}]
export function menuHtml(items) {
  return `<div class="menu">${items.filter(Boolean).map(it => it.sep ? '<hr>' :
    `<button data-act="${esc(it.act)}"${it.danger ? ' class="danger"' : ''}>${it.icon ? ic(it.icon) : '<span class="i"></span>'}<span>${esc(it.label)}</span>${it.on !== undefined ? `<span class="tick">${it.on ? ic('check') : ''}</span>` : ''}</button>`).join('')}</div>`;
}
export function menu(anchor, items, onAct, opts) {
  return popover(anchor, menuHtml(items), (el, close) => {
    el.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b) return; close(); onAct(b.dataset.act); });
  }, opts);
}

// ---------- Dateien ----------
export function pickFile(accept, { capture = false, multiple = false } = {}) {
  return new Promise(res => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    if (capture) inp.capture = 'environment';
    if (multiple) inp.multiple = true;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.onchange = () => { res(multiple ? [...inp.files] : inp.files[0] || null); inp.remove(); };
    inp.click();
  });
}

export function blobToDataURL(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
}
export async function dataURLToBlob(u) { return (await fetch(u)).blob(); }

export function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = res;
    s.onerror = () => { s.remove(); rej(new Error('load ' + src)); };
    document.head.appendChild(s);
  });
}
