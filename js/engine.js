// Zeichenfläche: Kamera (Zoom/Pan), Gesten, Rendering, Auswahl, Rückgängig.
// Notizbücher = Seiten untereinander (oder nebeneinander), Whiteboard = eine unendliche Seite.
import { drawItem, bbox, bbHit, bbUnion, pageIndex, contentBounds, lineGeom, dist, frame } from './items.js';
import { drawPaper, drawBoardBg, isDarkPaper } from './templates.js';
import { putPage, lib } from './store.js';
import { clamp } from './util.js';

const GAP = 40;
export const HANDLE = 11;

export class Engine {
  constructor(host, hooks) {
    this.host = host;
    this.hooks = hooks;
    host.innerHTML = '<canvas class="cv-main"></canvas><canvas class="cv-live"></canvas>';
    [this.cMain, this.cLive] = host.querySelectorAll('canvas');
    this.ctx = this.cMain.getContext('2d');
    this.lctx = this.cLive.getContext('2d');
    this.cam = { x: 0, y: 0, z: 1 };
    this.doc = null;
    this.L = [];
    this.board = false;
    this.undoStack = [];
    this.redoStack = [];
    this.sel = null;
    this.preview = null;
    this.hidden = new Set();
    this.ghost = null;
    this.pointers = new Map();
    this.gesture = null;
    this.action = null;
    this.spaceDown = false;
    this.vw = this.vh = 0;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.needMain = this.needLive = false;
    this.raf = 0;
    this.ready = false;
    this.desk = '#e4e2dd';
    drawPaper.onLoad = () => this.invalidate();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    const cv = this.cLive;
    this._h = {
      down: e => this.onDown(e), move: e => this.onMove(e), up: e => this.onUp(e, false), cancel: e => this.onUp(e, true),
      wheel: e => this.onWheel(e), ctx: e => e.preventDefault(),
      leave: () => { const t = this.hooks.tool(); if (t && t.leave) { t.leave(this); this.invalidateLive(); } },
    };
    this.cLive.addEventListener('pointerleave', this._h.leave);
    cv.addEventListener('pointerdown', this._h.down);
    cv.addEventListener('pointermove', this._h.move);
    cv.addEventListener('pointerup', this._h.up);
    cv.addEventListener('pointercancel', this._h.cancel);
    cv.addEventListener('wheel', this._h.wheel, { passive: false });
    cv.addEventListener('contextmenu', this._h.ctx);
  }
  destroy() { this.ro.disconnect(); cancelAnimationFrame(this.raf); this.host.innerHTML = ''; }

  // ---------- Dokument & Layout ----------
  setDoc(doc, pages) {
    this.doc = doc;
    this.board = doc.type === 'board';
    this.setPages(pages);
    this.undoStack = [];
    this.redoStack = [];
    this.sel = null;
    this.ready = false;
    this.resize();
  }
  setPages(pages) {
    this.pages = pages;
    this.layout();
    this.invalidate();
  }
  layout() {
    let off = 0;
    this.L = this.pages.map((p, i) => {
      let e;
      if (this.board) e = { page: p, ox: 0, oy: 0, i };
      else if (this.doc.scroll === 'h') { e = { page: p, ox: off, oy: -p.h / 2, i }; off += p.w + GAP; }
      else { e = { page: p, ox: -p.w / 2, oy: off, i }; off += p.h + GAP; }
      return e;
    });
    if (!this.board) {
      let b = null;
      for (const e of this.L) b = bbUnion(b, [e.ox, e.oy, e.ox + e.page.w, e.oy + e.page.h]);
      this.ext = b || [0, 0, 1, 1];
    }
  }
  entryOf(pid) { return this.L.find(e => e.page.id === pid); }
  pageAt(wx, wy) {
    if (this.board) return this.L[0];
    for (const e of this.L) if (wx >= e.ox && wx <= e.ox + e.page.w && wy >= e.oy && wy <= e.oy + e.page.h) return e;
    return null;
  }

  // ---------- Kamera ----------
  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    const cx = this.cam.x + this.vw / 2 / this.cam.z, cy = this.cam.y + this.vh / 2 / this.cam.z;
    const had = this.vw > 0 && this.ready;
    this.vw = w; this.vh = h;
    for (const c of [this.cMain, this.cLive]) { c.width = Math.round(w * this.dpr); c.height = Math.round(h * this.dpr); }
    this.desk = getComputedStyle(this.host).getPropertyValue('--desk').trim() || '#e4e2dd';
    if (!this.doc) return;
    if (!had) { this.fitInitial(); this.ready = true; }
    else { this.cam.x = cx - w / 2 / this.cam.z; this.cam.y = cy - h / 2 / this.cam.z; this.clampCam(); }
    this.invalidate(); this.invalidateLive();
    this.hooks.onCamera && this.hooks.onCamera();
  }
  zRange() { return this.board ? [0.05, 4] : [0.12, 6]; }
  fitZ() {
    const pw = Math.max(...this.pages.map(p => p.w));
    if (this.doc.scroll === 'h') {
      const ph = Math.max(...this.pages.map(p => p.h));
      return Math.min((this.vw - 32) / pw, (this.vh - 32) / ph, 1.2);
    }
    return Math.min((this.vw - (this.vw < 600 ? 20 : 48)) / pw, 1.15);
  }
  fitInitial(pageIndex = this.doc.lastPage || 0) {
    if (this.board) {
      const v = this.doc.view;
      if (v && isFinite(v.x)) { this.cam = { x: v.x, y: v.y, z: v.z }; return; }
      this.fitContent(false);
      return;
    }
    this.cam.z = this.fitZ();
    this.scrollToPage(Math.min(pageIndex, this.L.length - 1), false);
  }
  fitContent(notify = true) {
    const p = this.L[0].page;
    const b = contentBounds(p.items);
    if (!b) { this.cam = { x: -this.vw / 2, y: -this.vh / 2, z: 1 }; }
    else {
      const bw = b[2] - b[0], bh = b[3] - b[1];
      const z = clamp(Math.min((this.vw - 80) / bw, (this.vh - 80) / bh), 0.05, 1.5);
      this.cam = { z, x: (b[0] + b[2]) / 2 - this.vw / 2 / z, y: (b[1] + b[3]) / 2 - this.vh / 2 / z };
    }
    if (notify) this.camChanged();
  }
  scrollToPage(i, notify = true) {
    const e = this.L[i];
    if (!e) return;
    const z = this.cam.z;
    if (this.doc.scroll === 'h') { this.cam.x = e.ox + e.page.w / 2 - this.vw / 2 / z; this.cam.y = -this.vh / 2 / z; }
    else { this.cam.x = -this.vw / 2 / z; this.cam.y = e.oy - (this.vw < 600 ? 10 : 24) / z; }
    this.clampCam();
    if (notify) this.camChanged();
  }
  currentPage() {
    if (this.board) return 0;
    const z = this.cam.z, h = this.doc.scroll === 'h';
    if (this.ext && (h ? this.cam.x + this.vw / z >= this.ext[2] - 1 : this.cam.y + this.vh / z >= this.ext[3] - 1) && (h ? this.cam.x > this.ext[0] : this.cam.y > this.ext[1])) return this.L.length - 1;
    const cx = this.cam.x + this.vw / (h ? 3 : 2) / z, cy = this.cam.y + this.vh / (h ? 2 : 3) / z;
    let best = 0, bd = Infinity;
    this.L.forEach((e, i) => {
      const dx = Math.max(e.ox - cx, 0, cx - e.ox - e.page.w), dy = Math.max(e.oy - cy, 0, cy - e.oy - e.page.h);
      const d = dx + dy;
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }
  clampCam() {
    const [z0, z1] = this.zRange();
    this.cam.z = clamp(this.cam.z, z0, z1);
    if (this.board) return;
    const z = this.cam.z, vw = this.vw / z, vh = this.vh / z, m = 30 / z;
    const [x0, y0, x1, y1] = this.ext;
    if (x1 - x0 + 2 * m <= vw) this.cam.x = (x0 + x1) / 2 - vw / 2;
    else this.cam.x = clamp(this.cam.x, x0 - m, x1 + m - vw);
    if (y1 - y0 + 2 * m <= vh) this.cam.y = (y0 + y1) / 2 - vh / 2;
    else this.cam.y = clamp(this.cam.y, y0 - m, y1 + m - vh);
  }
  camChanged() {
    this.clampCam();
    // Bei aufwendigen Seiten während der Geste nur einen Schnappschuss verschieben, danach scharf neu zeichnen
    if (this.lastRenderMs > 14 && this.renderedCam) {
      if (!this.snap) {
        const c = this.snap = this.snap || document.createElement('canvas');
        c.width = this.cMain.width; c.height = this.cMain.height;
        c.getContext('2d').drawImage(this.cMain, 0, 0);
        this.snapCam = { ...this.renderedCam };
      }
      clearTimeout(this.settleT);
      this.settleT = setTimeout(() => { this.snap = null; this.invalidate(); }, 150);
    }
    this.invalidate(); this.invalidateLive();
    this.hooks.onCamera && this.hooks.onCamera();
  }
  drawSnap() {
    const c = this.ctx, d = this.dpr, s = this.snapCam, { x, y, z } = this.cam;
    c.setTransform(d, 0, 0, d, 0, 0);
    if (this.board) drawBoardBg(c, this.cam, this.vw, this.vh, this.doc.bg || 'dots', false);
    else { c.fillStyle = this.desk; c.fillRect(0, 0, this.vw, this.vh); }
    const k = z / s.z;
    c.imageSmoothingEnabled = true;
    c.drawImage(this.snap, (s.x - x) * z, (s.y - y) * z, (this.snap.width / d) * k, (this.snap.height / d) * k);
  }
  panBy(dx, dy) { this.cam.x -= dx / this.cam.z; this.cam.y -= dy / this.cam.z; this.camChanged(); }
  zoomAt(sx, sy, f) {
    const [z0, z1] = this.zRange();
    const z = clamp(this.cam.z * f, z0, z1);
    const wx = this.cam.x + sx / this.cam.z, wy = this.cam.y + sy / this.cam.z;
    this.cam = { z, x: wx - sx / z, y: wy - sy / z };
    this.camChanged();
  }
  setZoom(z) { this.zoomAt(this.vw / 2, this.vh / 2, z / this.cam.z); }
  centerOn(wx, wy) { this.cam.x = wx - this.vw / 2 / this.cam.z; this.cam.y = wy - this.vh / 2 / this.cam.z; this.camChanged(); }
  toScreen(wx, wy) { return [(wx - this.cam.x) * this.cam.z, (wy - this.cam.y) * this.cam.z]; }
  viewCenter(e = this.L[this.currentPage()]) {
    const wx = this.cam.x + this.vw / 2 / this.cam.z, wy = this.cam.y + this.vh / 2 / this.cam.z;
    return [wx - e.ox, wy - e.oy];
  }

  // ---------- Rendering ----------
  invalidate() { this.needMain = true; this.schedule(); }
  invalidateLive() { this.needLive = true; this.schedule(); }
  schedule() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      if (this.needMain) { this.needMain = false; this.renderMain(); }
      if (this.needLive) { this.needLive = false; this.renderLive(); }
      this.hooks.onFrame && this.hooks.onFrame();
    });
  }
  env(page, px, idx) {
    return { idx: idx || pageIndex(page.items), dark: !this.board && isDarkPaper(page), px, onLoad: () => this.invalidate() };
  }
  setPageTransform(c, e) {
    const d = this.dpr, { x, y, z } = this.cam;
    c.setTransform(d * z, 0, 0, d * z, (e.ox - x) * z * d, (e.oy - y) * z * d);
  }
  renderMain() {
    const c = this.ctx, d = this.dpr, { x, y, z } = this.cam, vw = this.vw, vh = this.vh;
    if (!this.doc || !vw) return;
    if (this.snap) { this.drawSnap(); return; }
    const t0 = performance.now();
    c.setTransform(d, 0, 0, d, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    if (this.board) drawBoardBg(c, this.cam, vw, vh, this.doc.bg || 'dots', false);
    else { c.fillStyle = this.desk; c.fillRect(0, 0, vw, vh); }
    const vr = [x, y, x + vw / z, y + vh / z];
    for (const e of this.L) {
      const p = e.page;
      if (!this.board) {
        if (!bbHit([e.ox, e.oy, e.ox + p.w, e.oy + p.h], vr)) continue;
        c.setTransform(d, 0, 0, d, 0, 0);
        c.save();
        c.shadowColor = 'rgba(0,0,0,.22)';
        c.shadowBlur = 18 * d;
        c.shadowOffsetY = 4 * d;
        c.fillStyle = '#fff';
        c.fillRect((e.ox - x) * z, (e.oy - y) * z, p.w * z, p.h * z);
        c.restore();
      }
      this.setPageTransform(c, e);
      if (!this.board) { c.save(); c.beginPath(); c.rect(0, 0, p.w, p.h); c.clip(); drawPaper(c, p, z); }
      const lv = [vr[0] - e.ox, vr[1] - e.oy, vr[2] - e.ox, vr[3] - e.oy];
      const env = this.env(p, z * d);
      for (const it of p.items) {
        if (this.hidden.has(it.id)) continue;
        if (!bbHit(bbox(it, env.idx), lv)) continue;
        drawItem(c, it, env);
      }
      if (!this.board) c.restore();
    }
    this.lastRenderMs = performance.now() - t0;
    this.renderedCam = { ...this.cam };
  }
  // Neues Objekt oben drauf zeichnen, ohne alles neu zu rendern
  drawOnTop(e, it) {
    if (this.needMain || this.snap) return;
    const c = this.ctx;
    this.setPageTransform(c, e);
    c.save();
    if (!this.board) { c.beginPath(); c.rect(0, 0, e.page.w, e.page.h); c.clip(); }
    drawItem(c, it, this.env(e.page, this.cam.z * this.dpr));
    c.restore();
  }
  renderLive() {
    const c = this.lctx, d = this.dpr;
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, this.vw, this.vh);
    if (!this.doc) return;
    if (this.sel && this.preview) {
      const e = this.sel.L;
      const idx = new Map(pageIndex(e.page.items));
      for (const it of this.preview) idx.set(it.id, it);
      const env = this.env(e.page, this.cam.z * d, idx);
      c.save();
      this.setPageTransform(c, e);
      if (!this.board) { c.beginPath(); c.rect(0, 0, e.page.w, e.page.h); c.clip(); }
      for (const it of this.previewExtra || []) drawItem(c, it, env);
      for (const it of this.preview) drawItem(c, it, env);
      c.restore();
    }
    if (this.ghost) {
      const e = this.ghost.L;
      c.save();
      this.setPageTransform(c, e);
      const env = this.env(e.page, this.cam.z * d);
      for (const it of this.ghost.items) drawItem(c, it, env);
      c.restore();
    }
    const tool = this.hooks.tool();
    if (tool && tool.drawLive) { c.save(); tool.drawLive(c, this); c.restore(); }
    if (this.sel) this.drawSelection(c);
  }

  // ---------- Auswahl ----------
  select(e, ids) {
    this.sel = e && ids.length ? { L: e, ids: new Set(ids) } : null;
    this.preview = null;
    this.invalidateLive();
    this.hooks.onSelection && this.hooks.onSelection();
  }
  clearSelection() { if (this.sel) this.select(null, []); }
  selItems() { return this.sel ? this.sel.L.page.items.filter(it => this.sel.ids.has(it.id)) : []; }
  selBounds() {
    if (!this.sel) return null;
    const items = this.preview || this.selItems();
    const idx = new Map(pageIndex(this.sel.L.page.items));
    for (const it of items) idx.set(it.id, it);
    let b = null;
    for (const it of items) b = bbUnion(b, bbox(it, idx));
    return b;
  }
  selScreenRect() {
    const b = this.selBounds();
    if (!b) return null;
    const e = this.sel.L;
    const [x0, y0] = this.toScreen(b[0] + e.ox, b[1] + e.oy), [x1, y1] = this.toScreen(b[2] + e.ox, b[3] + e.oy);
    return [x0, y0, x1, y1];
  }
  singleLine() {
    if (!this.sel || this.sel.ids.size !== 1) return null;
    const it = (this.preview || this.selItems())[0];
    return it && it.t === 'line' ? it : null;
  }
  lineEndsScreen(it) {
    const e = this.sel.L;
    const idx = new Map(pageIndex(e.page.items));
    if (this.preview) for (const p of this.preview) idx.set(p.id, p);
    const g = lineGeom(it, idx);
    return [this.toScreen(g.A.x + e.ox, g.A.y + e.oy), this.toScreen(g.B.x + e.ox, g.B.y + e.oy)];
  }
  drawSelection(c) {
    const r = this.selScreenRect();
    if (!r) return;
    const acc = '#2f5bea';
    const line = this.singleLine();
    c.save();
    if (line) {
      for (const [x, y] of this.lineEndsScreen(line)) { c.beginPath(); c.arc(x, y, 8, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 2.5; c.strokeStyle = acc; c.stroke(); }
      c.restore();
      return;
    }
    const [x0, y0, x1, y1] = r;
    c.strokeStyle = acc;
    c.lineWidth = 1.5;
    c.setLineDash([6, 4]);
    c.strokeRect(x0 - 4, y0 - 4, x1 - x0 + 8, y1 - y0 + 8);
    c.setLineDash([]);
    const mx = (x0 + x1) / 2;
    c.beginPath(); c.moveTo(mx, y0 - 4); c.lineTo(mx, y0 - 30); c.stroke();
    const dots = [[x0 - 4, y0 - 4], [x1 + 4, y0 - 4], [x1 + 4, y1 + 4], [x0 - 4, y1 + 4]];
    c.fillStyle = '#fff';
    c.lineWidth = 2;
    for (const [x, y] of dots) { c.beginPath(); c.rect(x - 6, y - 6, 12, 12); c.fill(); c.stroke(); }
    c.beginPath(); c.arc(mx, y0 - 34, 8, 0, 7); c.fill(); c.stroke();
    c.beginPath(); c.arc(mx, y0 - 34, 3.2, 0.6, 5.6); c.lineWidth = 1.6; c.stroke();
    c.restore();
  }
  handleAt(sx, sy) {
    if (!this.sel) return null;
    const line = this.singleLine();
    if (line) {
      const [a, b] = this.lineEndsScreen(line);
      if (dist(sx, sy, ...a) < 22) return 'la';
      if (dist(sx, sy, ...b) < 22) return 'lb';
      return null;
    }
    const r = this.selScreenRect();
    if (!r) return null;
    const [x0, y0, x1, y1] = r, mx = (x0 + x1) / 2, R = 20;
    if (dist(sx, sy, mx, y0 - 34) < R) return 'rot';
    const hs = { nw: [x0 - 4, y0 - 4], ne: [x1 + 4, y0 - 4], se: [x1 + 4, y1 + 4], sw: [x0 - 4, y1 + 4] };
    for (const k in hs) if (dist(sx, sy, ...hs[k]) < R) return k;
    if (sx >= x0 - 8 && sx <= x1 + 8 && sy >= y0 - 8 && sy <= y1 + 8) return 'move';
    return null;
  }

  // ---------- Änderungen & Rückgängig ----------
  commit(e, after, { onTop = null } = {}) {
    const p = e.page, before = p.items;
    if (before === after) return;
    p.items = after;
    this.undoStack.push([{ pid: p.id, before, after }]);
    if (this.undoStack.length > 300) this.undoStack.shift();
    this.redoStack = [];
    putPage(p);
    if (onTop && !this.hidden.size) { this.drawOnTop(e, onTop); this.afterChange(false); }
    else this.afterChange(true);
  }
  afterChange(full = true) {
    if (this.snap) { this.snap = null; clearTimeout(this.settleT); full = true; }
    if (this.sel) {
      const idx = pageIndex(this.sel.L.page.items);
      for (const id of [...this.sel.ids]) if (!idx.has(id)) this.sel.ids.delete(id);
      if (!this.sel.ids.size) { this.sel = null; this.hooks.onSelection && this.hooks.onSelection(); }
    }
    if (full) this.invalidate();
    this.invalidateLive();
    this.hooks.onChange && this.hooks.onChange();
  }
  undo() { return this.step(this.undoStack, this.redoStack, 'before'); }
  redo() { return this.step(this.redoStack, this.undoStack, 'after'); }
  step(from, to, key) {
    const u = from.pop();
    if (!u) return false;
    for (const ch of u) {
      const e = this.entryOf(ch.pid);
      if (!e) continue;
      e.page.items = ch[key];
      putPage(e.page);
    }
    to.push(u);
    this.afterChange(true);
    return true;
  }

  // ---------- Eingabe ----------
  P(e, lock) {
    const r = this.cLive.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const wx = this.cam.x + sx / this.cam.z, wy = this.cam.y + sy / this.cam.z;
    const L = lock !== undefined ? lock : this.pageAt(wx, wy);
    const pen = e.pointerType === 'pen';
    return { sx, sy, wx, wy, L, x: L ? wx - L.ox : wx, y: L ? wy - L.oy : wy, pr: pen ? (e.pressure > 0 ? e.pressure : 0.5) : 0.5, pen, type: e.pointerType, e, z: this.cam.z };
  }
  touches() { return [...this.pointers.values()].filter(q => q.type === 'touch'); }
  onDown(e) {
    if (e.pointerType === 'pen' && !this.penSeen) { this.penSeen = true; this.hooks.onPenDetected && this.hooks.onPenDetected(); }
    try { this.cLive.setPointerCapture(e.pointerId); } catch (_) { /* ok */ }
    this.pointers.set(e.pointerId, { id: e.pointerId, type: e.pointerType, x: e.clientX, y: e.clientY });
    if (this.hooks.beforeDown && this.hooks.beforeDown(e)) { e.preventDefault(); this.pointers.delete(e.pointerId); return; }
    const tools = this.hooks.tool();
    if (e.pointerType === 'touch') {
      const t = this.touches();
      if (t.length >= 2) {
        if (this.action && this.action.type === 'touch') { tools && tools.cancel && tools.cancel(this); this.action = null; this.invalidateLive(); }
        if (!this.multiTap || this.gesture?.type !== 'pinch') this.multiTap = { t: e.timeStamp, n: t.length, moved: false };
        else this.multiTap.n = Math.max(this.multiTap.n, t.length);
        this.startPinch(t);
        return;
      }
      if (lib.settings.penOnly) { this.startPan(e, true); return; }
    }
    if (e.pointerType === 'mouse' && (e.button === 1 || this.spaceDown)) { this.startPan(e, false); return; }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this.gesture || this.action) return;
    e.preventDefault();
    const P = this.P(e);
    this.action = { id: e.pointerId, type: e.pointerType, L: P.L };
    const ok = tools && tools.down ? tools.down(P, this) : false;
    if (ok === false) { this.action = null; if (e.pointerType === 'touch') this.startPan(e, true); }
    else this.action.L = ok && ok.L !== undefined ? ok.L : this.action.L;
  }
  startPan(e, tap) { this.gesture = { type: 'pan', id: e.pointerId, lx: e.clientX, ly: e.clientY, x0: e.clientX, y0: e.clientY, t0: e.timeStamp, moved: false, tap }; }
  startPinch(t) {
    const r = this.cLive.getBoundingClientRect();
    const [a, b] = t;
    this.gesture = { type: 'pinch', ids: [a.id, b.id], d0: Math.max(10, dist(a.x, a.y, b.x, b.y)), c0: [(a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top], cam0: { ...this.cam }, r };
  }
  onMove(e) {
    const q = this.pointers.get(e.pointerId);
    if (!q) { const t = this.hooks.tool(); if (t && t.hover && e.pointerType !== 'touch') t.hover(this.P(e), this); return; }
    q.x = e.clientX; q.y = e.clientY;
    const g = this.gesture;
    if (g && g.type === 'pinch') {
      const a = this.pointers.get(g.ids[0]), b = this.pointers.get(g.ids[1]);
      if (!a || !b) return;
      const s = dist(a.x, a.y, b.x, b.y) / g.d0;
      const cx = (a.x + b.x) / 2 - g.r.left, cy = (a.y + b.y) / 2 - g.r.top;
      const [z0, z1] = this.zRange();
      const z = clamp(g.cam0.z * s, z0, z1);
      const wx = g.cam0.x + g.c0[0] / g.cam0.z, wy = g.cam0.y + g.c0[1] / g.cam0.z;
      this.cam = { z, x: wx - cx / z, y: wy - cy / z };
      if (this.multiTap && (Math.abs(s - 1) > 0.06 || dist(cx, cy, ...g.c0) > 12)) this.multiTap.moved = true;
      this.camChanged();
      return;
    }
    if (g && g.type === 'pan' && g.id === e.pointerId) {
      if (!g.moved && dist(e.clientX, e.clientY, g.x0, g.y0) < 6) return;
      g.moved = true;
      this.panBy(e.clientX - g.lx, e.clientY - g.ly);
      g.lx = e.clientX; g.ly = e.clientY;
      return;
    }
    if (this.action && this.action.id === e.pointerId) {
      const t = this.hooks.tool();
      if (!t || !t.move) return;
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const ev of evs.length ? evs : [e]) t.move(this.P(ev, this.action.L), this);
    }
  }
  onUp(e, cancelled) {
    const had = this.pointers.has(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (!had) return;
    const g = this.gesture;
    if (g && g.type === 'pinch') {
      if (g.ids.includes(e.pointerId)) {
        const rest = this.touches();
        if (rest.length >= 2) { this.startPinch(rest); return; }
        if (rest.length === 1) this.gesture = { type: 'pan', id: rest[0].id, lx: rest[0].x, ly: rest[0].y, x0: rest[0].x, y0: rest[0].y, moved: false, tap: false, after: true };
        else this.gesture = null;
        if (!rest.length) this.endMultiTap(e);
      }
      return;
    }
    if (g && g.type === 'pan' && g.id === e.pointerId) {
      this.gesture = null;
      if (g.after) { if (g.moved && this.multiTap) this.multiTap.moved = true; this.endMultiTap(e); return; }
      if (g.tap && !g.moved && e.timeStamp - g.t0 < 350) { const t = this.hooks.tool(); if (t && t.tap) t.tap(this.P(e), this); else this.hooks.onTapNav && this.hooks.onTapNav(this.P(e)); }
      return;
    }
    if (this.action && this.action.id === e.pointerId) {
      const t = this.hooks.tool();
      const P = this.P(e, this.action.L);
      this.action = null;
      if (!t) return;
      if (cancelled && t.cancel) t.cancel(this);
      else if (t.up) t.up(P, this);
    }
  }
  endMultiTap(e) {
    const m = this.multiTap;
    this.multiTap = null;
    if (!m || m.moved || this.touches().length || e.timeStamp - m.t > 400) return;
    if (this.hooks.onUndoGesture) this.hooks.onUndoGesture(m.n >= 3 ? 'redo' : 'undo');
  }
  onWheel(e) {
    e.preventDefault();
    const r = this.cLive.getBoundingClientRect();
    let dx = e.deltaX, dy = e.deltaY;
    if (e.deltaMode === 1) { dx *= 18; dy *= 18; }
    if (e.ctrlKey || e.metaKey) this.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-dy * 0.0028));
    else { if (e.shiftKey && !dx) { dx = dy; dy = 0; } this.panBy(-dx, -dy); }
  }
}

export { frame };
