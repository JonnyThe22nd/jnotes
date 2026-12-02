// Werkzeuge: Stift, Bleistift, Textmarker, Radierer, Lasso, Formen, Verbinder, Text, Haftnotiz, Tape, Laser, Pipette.
import {
  SIZES, drawItem, drawInk, recognize, isScribble, splitInk, hitTest, topItemAt, itemsInPolygon, pageIndex, bbox,
  transformItem, resizeFrame, T, isFrame, isConnectable, nearestAnchor, anchorWorld, lineGeom, frame, dist,
} from './items.js';
import { uid, r1, r2 } from './util.js';

export function tint(hex, amt = 0.78) {
  const n = parseInt(hex.slice(1), 16);
  const mix = v => Math.round(v + (255 - v) * amt);
  return '#' + [n >> 16 & 255, n >> 8 & 255, n & 255].map(mix).map(v => v.toString(16).padStart(2, '0')).join('');
}
export const isLightColor = hex => { const n = parseInt(hex.slice(1), 16); return ((n >> 16 & 255) * 299 + (n >> 8 & 255) * 587 + (n & 255) * 114) / 1000 > 150; };

export function makeShape(st, x, y, w, h) {
  const fill = st.fill === 'none' ? 'none' : st.fill === 'light' ? tint(st.c) : st.c;
  return {
    id: uid(), t: 'shape', k: st.kind, x: r1(x), y: r1(y), w: r1(Math.max(12, w)), h: r1(Math.max(12, h)), rot: 0,
    sc: st.c, fc: fill, sw: SIZES.shape[st.w], v: '', s: 26, lc: st.fill === 'solid' && !isLightColor(st.c) ? '#ffffff' : undefined,
  };
}

// Erkannte Form (aus items.recognize) in ein Objekt umwandeln
export function recToItem(r, { c, w, fc = 'none', sw, lc } = {}) {
  if (r.k === 'line') {
    return { id: uid(), t: 'line', a: { x: r1(r.a[0]), y: r1(r.a[1]) }, b: { x: r1(r.b[0]), y: r1(r.b[1]) }, route: 'straight', c, w: sw ?? Math.max(1.5, w * 1.6), ah: r.ah ? 1 : 0, bh: r.bh ? 1 : 0 };
  }
  if (r.k === 'polyline') {
    const p = [];
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, ay] = r.pts[i - 1], [bx, by] = r.pts[i], n = Math.max(2, Math.ceil(dist(ax, ay, bx, by) / 6));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) p.push(r1(ax + (bx - ax) * k / n), r1(ay + (by - ay) * k / n), 0.5);
    }
    return { id: uid(), t: 'ink', k: 'pen', style: 'ball', c, w: sw ? sw / 2 : w, sp: false, p };
  }
  return { id: uid(), t: 'shape', k: r.k, x: r1(r.x), y: r1(r.y), w: r1(Math.max(r.w, 12)), h: r1(Math.max(r.h, 12)), rot: r.rot || 0, pts: r.pts, sc: c, fc, sw: sw ?? Math.max(2, w * 1.3), v: '', s: 24, lc };
}
// Ein gezeichnetes „V“ an einem Linienende wird zur Pfeilspitze dieser Linie
export function arrowheadTarget(items, r, idx) {
  if (!r || r.k !== 'polyline' || r.pts.length !== 3) return null;
  const [a, m, b] = r.pts, leg = (dist(...a, ...m) + dist(...b, ...m)) / 2;
  let best = null, bd = Math.max(18, leg * 0.7);
  for (const it of items) {
    if (it.t !== 'line') continue;
    const g = lineGeom(it, idx);
    for (const [k, P] of [['bh', g.B], ['ah', g.A]]) {
      const d = dist(P.x, P.y, m[0], m[1]);
      if (d < bd) { bd = d; best = { it, key: k }; }
    }
  }
  return best;
}

function drawAnchors(c, it, z) {
  for (const [u, v] of [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]) {
    const a = anchorWorld(it, u, v);
    c.beginPath();
    c.arc(a.x, a.y, 5 / z, 0, 7);
    c.fillStyle = '#fff';
    c.fill();
    c.lineWidth = 2 / z;
    c.strokeStyle = '#2f5bea';
    c.stroke();
  }
}

export function makeTools(api) {
  const st = () => api.settings().tools;
  const tools = {};

  // ---------- Stifte ----------
  const ink = k => {
    let cur = null, L = null, holdT = null, holdAt = null, snapped = null;
    const tool = {
      name: k,
      delegate: null,
      down(P, E) {
        if (P.pen && (P.e.buttons & 32)) { this.delegate = tools.eraser; return this.delegate.down(P, E); }
        if (!P.L) return false;
        L = P.L;
        const s = st()[k];
        cur = { id: uid(), t: 'ink', k, c: s.c, w: SIZES[k][s.w] ?? SIZES[k][1], p: [r1(P.x), r1(P.y), r2(P.pr)] };
        if (k === 'pen') cur.style = s.style;
        if (k !== 'hl') cur.sp = !P.pen;
        snapped = null;
        holdAt = [P.sx, P.sy];
        this.arm(E);
        E.invalidateLive();
        return true;
      },
      arm(E) {
        clearTimeout(holdT);
        if (k !== 'hl' && !api.settings().shapeHold) return;
        holdT = setTimeout(() => this.hold(E), 550);
      },
      hold(E) {
        if (!cur || snapped || cur.p.length < 18) return;
        const n = cur.p.length;
        if (k === 'hl') {
          snapped = { line: true };
          cur.p = [cur.p[0], cur.p[1], 0.5, cur.p[n - 3], cur.p[n - 2], 0.5];
        } else {
          const r = recognize(cur.p);
          if (!r) return;
          if (r.k === 'line') { snapped = { line: true, r }; cur.p = [r.a[0], r.a[1], 0.5, r.b[0], r.b[1], 0.5]; }
          else snapped = { shape: recToItem(r, { c: cur.c, w: cur.w }) };
        }
        if (navigator.vibrate) try { navigator.vibrate(12); } catch (_) { /* ok */ }
        E.invalidateLive();
      },
      move(P, E) {
        if (this.delegate) return this.delegate.move(P, E);
        if (!cur) return;
        const p = cur.p, n = p.length;
        if (snapped) {
          if (snapped.line) { p[n - 3] = r1(P.x); p[n - 2] = r1(P.y); E.invalidateLive(); }
          return;
        }
        const dx = P.x - p[n - 3], dy = P.y - p[n - 2];
        if (dx * dx + dy * dy < (0.5 / P.z) ** 2) return;
        if (k === 'hl' && st().hl.straight) cur.p = [p[0], p[1], 0.5, r1(P.x), r1(P.y), 0.5];
        else p.push(r1(P.x), r1(P.y), r2(P.pr));
        if (Math.hypot(P.sx - holdAt[0], P.sy - holdAt[1]) > 5) { holdAt = [P.sx, P.sy]; this.arm(E); }
        E.invalidateLive();
      },
      up(P, E) {
        if (this.delegate) { const d = this.delegate; this.delegate = null; return d.up(P, E); }
        clearTimeout(holdT);
        if (!cur) return;
        const it = cur, items = L.page.items;
        cur = null;
        const sn = snapped;
        snapped = null;
        if (sn && sn.shape) { E.commit(L, [...items, sn.shape]); return; }
        if (sn && sn.line && k !== 'hl') {
          const n = it.p.length;
          const line = { id: uid(), t: 'line', a: { x: it.p[0], y: it.p[1] }, b: { x: it.p[n - 3], y: it.p[n - 2] }, route: 'straight', c: it.c, w: Math.max(1.5, it.w * 1.6), ah: 0, bh: sn.r && sn.r.bh ? 1 : 0 };
          E.commit(L, [...items, line]);
          return;
        }
        if (k === 'pen' && api.settings().scribble && isScribble(it.p)) {
          const victims = scribbleTargets(items, it);
          if (victims.size) { E.commit(L, items.filter(x => !victims.has(x.id))); api.toast('Weggekritzelt – Rückgängig holt es zurück'); return; }
        }
        E.commit(L, [...items, it], { onTop: it });
        if (api.inkAdded) api.inkAdded(L, it);
      },
      cancel(E) {
        clearTimeout(holdT);
        if (this.delegate) { this.delegate.cancel && this.delegate.cancel(E); this.delegate = null; }
        cur = null; snapped = null;
        E.invalidateLive();
      },
      drawLive(c, E) {
        if (this.delegate) return this.delegate.drawLive && this.delegate.drawLive(c, E);
        if (!cur) return;
        E.setPageTransform(c, L);
        if (!E.board) { c.beginPath(); c.rect(0, 0, L.page.w, L.page.h); c.clip(); }
        const env = E.env(L.page, E.cam.z * E.dpr);
        if (snapped && snapped.shape) drawItem(c, snapped.shape, env);
        else drawInk(c, cur, env, false);
      },
    };
    return tool;
  };
  tools.pen = ink('pen');
  tools.pencil = ink('pencil');
  tools.hl = ink('hl');

  function scribbleTargets(items, s) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < s.p.length; i += 3) { x0 = Math.min(x0, s.p[i]); x1 = Math.max(x1, s.p[i]); y0 = Math.min(y0, s.p[i + 1]); y1 = Math.max(y1, s.p[i + 1]); }
    const m = s.w * 2;
    x0 -= m; y0 -= m; x1 += m; y1 += m;
    const out = new Set();
    for (const it of items) {
      if (it.t !== 'ink') continue;
      let ins = 0, tot = 0;
      for (let i = 0; i < it.p.length; i += 3) { tot++; const x = it.p[i], y = it.p[i + 1]; if (x >= x0 && x <= x1 && y >= y0 && y <= y1) ins++; }
      if (tot && ins / tot >= 0.6) out.add(it.id);
    }
    return out;
  }

  // ---------- Radierer ----------
  tools.eraser = {
    name: 'eraser',
    L: null, before: null, work: null, last: null, cursor: null,
    radius(z) { return Math.max(SIZES.eraser[st().eraser.w] / 2, 7 / z); },
    down(P, E) {
      if (!P.L) return false;
      this.L = P.L;
      this.before = this.work = P.L.page.items;
      this.last = [P.x, P.y];
      this.at(P.x, P.y, P.z, E);
      this.cursor = [P.wx, P.wy];
      E.invalidateLive();
      return true;
    },
    at(x, y, z, E) {
      const r = this.radius(z), mode = st().eraser.mode;
      const idx = pageIndex(this.work);
      let changed = false;
      const out = [];
      for (const it of this.work) {
        const can = mode === 'hl' ? it.t === 'ink' && it.k === 'hl' : it.t === 'ink' || it.t === 'shape' || it.t === 'line';
        if (!can || !hitTest(it, x, y, r * 0.6, idx)) { out.push(it); continue; }
        changed = true;
        if (mode === 'partial' && it.t === 'ink') out.push(...splitInk(it, x, y, r));
      }
      if (changed) { this.work = out; this.L.page.items = out; E.invalidate(); }
    },
    move(P, E) {
      if (!this.L) return;
      const [lx, ly] = this.last, d = dist(lx, ly, P.x, P.y), r = this.radius(P.z);
      const n = Math.max(1, Math.ceil(d / (r * 0.5)));
      for (let i = 1; i <= n; i++) this.at(lx + (P.x - lx) * (i / n), ly + (P.y - ly) * (i / n), P.z, E);
      this.last = [P.x, P.y];
      this.cursor = [P.wx, P.wy];
      E.invalidateLive();
    },
    up(P, E) {
      if (!this.L) return;
      const L = this.L, work = this.work;
      L.page.items = this.before;
      this.L = null;
      this.cursor = null;
      if (work !== this.before) E.commit(L, work);
      else E.invalidateLive();
    },
    cancel(E) { if (this.L) { this.L.page.items = this.before; this.L = null; E.invalidate(); } this.cursor = null; E.invalidateLive(); },
    hover(P, E) { this.cursor = [P.wx, P.wy]; E.invalidateLive(); },
    leave() { if (!this.L) this.cursor = null; },
    drawLive(c, E) {
      if (!this.cursor) return;
      const [sx, sy] = E.toScreen(...this.cursor);
      c.beginPath();
      c.arc(sx, sy, this.radius(E.cam.z) * E.cam.z, 0, 7);
      c.fillStyle = 'rgba(120,120,120,.12)';
      c.fill();
      c.lineWidth = 1.5;
      c.strokeStyle = 'rgba(60,60,60,.55)';
      c.stroke();
    },
  };

  // ---------- Lasso / Auswahl ----------
  tools.lasso = {
    name: 'lasso',
    mode: null, path: null, L: null, orig: null,
    down(P, E) {
      if (E.sel) {
        const h = E.handleAt(P.sx, P.sy);
        if (h) { this.begin(h, P, E); return { L: E.sel.L }; }
      }
      if (!P.L) { E.clearSelection(); return false; }
      this.mode = 'lasso';
      this.L = P.L;
      this.path = [[P.x, P.y]];
      this.tap0 = [P.sx, P.sy];
      this.far = 0;
      return true;
    },
    begin(h, P, E) {
      this.mode = h;
      this.L = E.sel.L;
      this.orig = E.selItems();
      this.start = [P.wx - this.L.ox, P.wy - this.L.oy];
      const b = E.selBounds();
      this.b0 = b;
      this.center = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
      const ids = E.sel.ids;
      const extra = this.L.page.items.filter(it => it.t === 'line' && !ids.has(it.id) && ((it.a.id && ids.has(it.a.id)) || (it.b.id && ids.has(it.b.id))));
      E.hidden = new Set([...ids, ...extra.map(i => i.id)]);
      E.previewExtra = extra;
      E.preview = this.orig;
      const one = this.orig.length === 1 ? this.orig[0] : null;
      this.single = one && isFrame(one) && !one.rot && one.t !== 'img' ? one : null;
      this.moved = false;
      api.selectionBusy(true);
      E.invalidate();
      E.invalidateLive();
    },
    move(P, E) {
      if (this.mode === 'lasso') {
        this.far = Math.max(this.far, dist(P.sx, P.sy, ...this.tap0));
        const l = this.path[this.path.length - 1];
        if (dist(l[0], l[1], P.x, P.y) > 2 / P.z) { this.path.push([P.x, P.y]); E.invalidateLive(); }
        return;
      }
      if (!this.mode) return;
      const x = P.wx - this.L.ox, y = P.wy - this.L.oy;
      const [sx, sy] = this.start;
      if (!this.moved && Math.hypot((x - sx) * P.z, (y - sy) * P.z) < 3) return;
      this.moved = true;
      let items;
      const m = this.mode;
      if (m === 'move') {
        const tr = T.move(x - sx, y - sy);
        items = this.orig.map(it => transformItem(it, tr));
      } else if (m === 'rot') {
        const [cx, cy] = this.center;
        let a = Math.atan2(y - cy, x - cx) - Math.atan2(sy - cy, sx - cx);
        const step = Math.PI / 12, snap = Math.round(a / step) * step;
        if (Math.abs(a - snap) < 0.06) a = snap;
        const tr = T.rotate(cx, cy, a);
        items = this.orig.map(it => transformItem(it, tr));
      } else if (m === 'la' || m === 'lb') {
        const key = m === 'la' ? 'a' : 'b', line = this.orig[0];
        const tgt = topItemAt(this.L.page.items, x, y, 6 / P.z, it => isConnectable(it) && it.id !== line.id);
        let end;
        if (tgt) { const an = nearestAnchor(tgt, x, y, 26 / P.z); const w = anchorWorld(tgt, an.u, an.v); end = { id: tgt.id, u: an.u, v: an.v, x: w.x, y: w.y }; }
        else end = { x: r1(x), y: r1(y) };
        this.tgt = tgt;
        items = [{ ...line, [key]: end }];
      } else {
        const fr = this.single ? (() => { const f = frame(this.single); return [f.cx - f.w / 2, f.cy - f.h / 2, f.cx + f.w / 2, f.cy + f.h / 2]; })() : this.b0;
        const piv = { nw: [fr[2], fr[3]], ne: [fr[0], fr[3]], se: [fr[0], fr[1]], sw: [fr[2], fr[1]] }[m];
        const cor = { nw: [fr[0], fr[1]], ne: [fr[2], fr[1]], se: [fr[2], fr[3]], sw: [fr[0], fr[3]] }[m];
        if (this.single) {
          items = [resizeFrame(this.single, Math.min(piv[0], x), Math.min(piv[1], y), Math.abs(x - piv[0]), Math.abs(y - piv[1]))];
        } else {
          const vx = cor[0] - piv[0], vy = cor[1] - piv[1], d2 = vx * vx + vy * vy || 1;
          const s = Math.max(0.05, ((x - piv[0]) * vx + (y - piv[1]) * vy) / d2);
          items = this.orig.map(it => transformItem(it, T.scale(piv[0], piv[1], s)));
        }
      }
      E.preview = items;
      E.invalidateLive();
    },
    up(P, E) {
      if (this.mode === 'lasso') {
        const path = this.path, L = this.L;
        this.mode = null; this.path = null;
        const tap = Math.max(this.far, dist(P.sx, P.sy, ...this.tap0)) < 8;
        if (tap) {
          const it = topItemAt(L.page.items, P.x, P.y, 10 / P.z);
          if (it && it.t === 'tape') { api.toggleTape(L, it); E.clearSelection(); }
          else if (it) E.select(L, [it.id]);
          else { E.clearSelection(); api.emptyTap(P); }
        } else if (path.length > 2) E.select(L, itemsInPolygon(L.page.items, path));
        E.invalidateLive();
        return;
      }
      if (!this.mode) return;
      const mode = this.mode, items = E.preview;
      this.mode = null;
      E.hidden = new Set();
      E.preview = null;
      E.previewExtra = null;
      this.tgt = null;
      api.selectionBusy(false);
      if (this.moved && items) {
        const map = new Map(items.map(i => [i.id, i]));
        E.commit(this.L, this.L.page.items.map(it => map.get(it.id) || it));
      } else {
        E.invalidate();
        E.invalidateLive();
        if (mode === 'move') api.selectionTap(this.orig);
      }
    },
    cancel(E) {
      this.mode = null; this.path = null;
      E.hidden = new Set(); E.preview = null; E.previewExtra = null;
      api.selectionBusy(false);
      E.invalidate(); E.invalidateLive();
    },
    drawLive(c, E) {
      if (this.mode === 'lasso' && this.path && this.path.length > 1) {
        E.setPageTransform(c, this.L);
        const z = E.cam.z;
        c.beginPath();
        c.moveTo(...this.path[0]);
        for (const p of this.path) c.lineTo(p[0], p[1]);
        c.fillStyle = 'rgba(47,91,234,.07)';
        c.fill();
        c.setLineDash([6 / z, 5 / z]);
        c.lineWidth = 1.6 / z;
        c.strokeStyle = '#2f5bea';
        c.stroke();
      }
      if (this.tgt) { E.setPageTransform(c, this.L); drawAnchors(c, this.tgt, E.cam.z); }
    },
  };

  // ---------- Formen ----------
  tools.shape = {
    name: 'shape',
    down(P, E) {
      if (!P.L) return false;
      this.L = P.L; this.a = [P.x, P.y]; this.cur = null;
      const s = st().shape;
      this.free = s.kind === 'free' ? { id: uid(), t: 'ink', k: 'pen', style: 'ball', c: s.c, w: SIZES.shape[s.w] / 2, sp: false, p: [r1(P.x), r1(P.y), 0.5] } : null;
      return true;
    },
    build(x, y, shift) {
      const s = st().shape, [ax, ay] = this.a;
      if (s.kind === 'line' || s.kind === 'arrow') {
        if (shift) { const a = Math.round(Math.atan2(y - ay, x - ax) / (Math.PI / 4)) * (Math.PI / 4), d = dist(ax, ay, x, y); x = ax + Math.cos(a) * d; y = ay + Math.sin(a) * d; }
        return { id: this.cur ? this.cur.id : uid(), t: 'line', a: { x: r1(ax), y: r1(ay) }, b: { x: r1(x), y: r1(y) }, route: 'straight', c: s.c, w: SIZES.shape[s.w], ah: 0, bh: s.kind === 'arrow' ? 1 : 0 };
      }
      let w = Math.abs(x - ax), h = Math.abs(y - ay);
      if (shift) w = h = Math.max(w, h);
      const it = makeShape(s, x < ax ? ax - w : ax, y < ay ? ay - h : ay, w, h);
      if (this.cur) it.id = this.cur.id;
      return it;
    },
    move(P, E) {
      if (this.free) {
        const p = this.free.p, n = p.length;
        if (dist(p[n - 3], p[n - 2], P.x, P.y) * P.z > 1.5) { p.push(r1(P.x), r1(P.y), 0.5); E.invalidateLive(); }
        return;
      }
      this.cur = this.build(P.x, P.y, P.e.shiftKey); E.invalidateLive();
    },
    upFree(P, E) {
      const s = st().shape, ink = this.free, L = this.L, items = L.page.items;
      this.free = null;
      E.invalidateLive();
      if (ink.p.length < 9) return;
      const r = recognize(ink.p);
      const head = arrowheadTarget(items, r, pageIndex(items));
      if (head) { E.commit(L, items.map(x => (x === head.it ? { ...x, [head.key]: 1 } : x))); return; }
      if (!r) { E.commit(L, [...items, ink]); api.toast('Keine Form erkannt – als Strich behalten', 1600); return; }
      const sw = SIZES.shape[s.w];
      const fc = s.fill === 'none' ? 'none' : s.fill === 'light' ? tint(s.c) : s.c;
      const it = recToItem(r, { c: s.c, w: sw / 2, sw, fc, lc: s.fill === 'solid' && !isLightColor(s.c) ? '#ffffff' : undefined });
      E.commit(L, [...items, it]);
    },
    up(P, E) {
      if (this.free) return this.upFree(P, E);
      const s = st().shape, [ax, ay] = this.a;
      let it = this.cur;
      const small = !it || dist(ax, ay, P.x, P.y) * P.z < 12;
      if (small) {
        if (s.kind === 'line' || s.kind === 'arrow') { this.a = [ax - 80, ay]; it = this.build(ax + 80, ay, false); }
        else { const w = s.kind === 'star' || s.kind === 'ellipse' && false ? 150 : 180, h = s.kind === 'star' ? 145 : 130; it = makeShape(s, ax - w / 2, ay - h / 2, w, h); }
      }
      this.cur = null;
      E.commit(this.L, [...this.L.page.items, it]);
    },
    cancel(E) { this.cur = null; this.free = null; E.invalidateLive(); },
    drawLive(c, E) {
      const it = this.free || this.cur;
      if (!it) return;
      E.setPageTransform(c, this.L);
      const env = E.env(this.L.page, E.cam.z * E.dpr);
      if (this.free) drawInk(c, this.free, env, false); else drawItem(c, it, env);
    },
  };

  // ---------- Verbinder ----------
  tools.conn = {
    name: 'conn',
    down(P, E) {
      if (!P.L) return false;
      this.L = P.L;
      const src = topItemAt(P.L.page.items, P.x, P.y, 8 / P.z, isConnectable);
      if (src) { const an = nearestAnchor(src, P.x, P.y, 28 / P.z); const w = anchorWorld(src, an.u, an.v); this.a = { id: src.id, u: an.u, v: an.v, x: w.x, y: w.y }; }
      else this.a = { x: r1(P.x), y: r1(P.y) };
      this.src = src;
      this.cur = null;
      this.tgt = null;
      E.invalidateLive();
      return true;
    },
    move(P, E) {
      const s = st().conn, items = this.L.page.items;
      const tgt = topItemAt(items, P.x, P.y, 8 / P.z, it => isConnectable(it) && it !== this.src);
      let b;
      if (tgt) { const an = nearestAnchor(tgt, P.x, P.y, 30 / P.z); const w = anchorWorld(tgt, an.u, an.v); b = { id: tgt.id, u: an.u, v: an.v, x: w.x, y: w.y }; }
      else b = { x: r1(P.x), y: r1(P.y) };
      this.tgt = tgt;
      this.cur = { id: this.cur ? this.cur.id : uid(), t: 'line', a: this.a, b, route: s.route, c: s.c, w: SIZES.conn[s.w], ah: s.head === 'both' ? 1 : 0, bh: s.head === 'none' ? 0 : 1 };
      E.invalidateLive();
    },
    up(P, E) {
      const it = this.cur;
      this.cur = null; this.tgt = null; this.src = null;
      E.invalidateLive();
      if (!it) return;
      const g = lineGeom(it, pageIndex(this.L.page.items));
      if (dist(g.A.x, g.A.y, g.B.x, g.B.y) * P.z < 14) return;
      E.commit(this.L, [...this.L.page.items, it]);
    },
    cancel(E) { this.cur = null; this.tgt = null; E.invalidateLive(); },
    hover(P, E) {
      const L = P.L;
      const h = L ? topItemAt(L.page.items, P.x, P.y, 8 / P.z, isConnectable) : null;
      if (h !== this.hov) { this.hov = h; this.hovL = L; E.invalidateLive(); }
    },
    leave() { this.hov = null; },
    drawLive(c, E) {
      const z = E.cam.z;
      if (this.hov && !this.cur && this.hovL) { E.setPageTransform(c, this.hovL); drawAnchors(c, this.hov, z); }
      if (!this.L) return;
      E.setPageTransform(c, this.L);
      if (this.src && this.cur) drawAnchors(c, this.src, z);
      if (this.tgt) drawAnchors(c, this.tgt, z);
      if (this.cur) drawItem(c, this.cur, E.env(this.L.page, z * E.dpr));
    },
  };

  // ---------- Text & Haftnotiz ----------
  tools.text = {
    name: 'text',
    down(P, E) { if (!P.L) return false; this.L = P.L; return true; },
    move() {},
    up(P, E) {
      const items = this.L.page.items;
      const hit = topItemAt(items, P.x, P.y, 6 / P.z, it => it.t === 'text' || it.t === 'sticky' || it.t === 'shape');
      if (hit) { api.editText(this.L, hit, false); return; }
      const s = st().text, size = SIZES.text[s.s] ?? 24;
      const w = E.board ? 460 : Math.max(180, Math.min(this.L.page.w - P.x - 40, 680));
      api.editText(this.L, { id: uid(), t: 'text', x: r1(P.x), y: r1(P.y - size * 0.65), w, s: size, c: s.c, v: '', f: s.f, b: s.b }, true);
    },
  };
  tools.sticky = {
    name: 'sticky',
    down(P, E) { if (!P.L) return false; this.L = P.L; return true; },
    move() {},
    up(P, E) {
      const hit = topItemAt(this.L.page.items, P.x, P.y, 4 / P.z, it => it.t === 'sticky');
      if (hit) { api.editText(this.L, hit, false); return; }
      api.editText(this.L, { id: uid(), t: 'sticky', x: r1(P.x - 110), y: r1(P.y - 110), w: 220, h: 220, rot: 0, bg: st().sticky.bg, v: '', s: 30 }, true);
    },
  };

  // ---------- Tape ----------
  tools.tape = {
    name: 'tape',
    down(P, E) { if (!P.L) return false; this.L = P.L; this.a = [r1(P.x), r1(P.y)]; this.b = null; return true; },
    move(P, E) { this.b = [r1(P.x), r1(P.y)]; E.invalidateLive(); },
    width(z) { return Math.max(36, 18 / z); },
    up(P, E) {
      const L = this.L, b = this.b;
      this.b = null;
      E.invalidateLive();
      if (!b || dist(...this.a, ...b) * P.z < 12) {
        const t = topItemAt(L.page.items, P.x, P.y, 6 / P.z, it => it.t === 'tape');
        if (t) api.toggleTape(L, t);
        return;
      }
      E.commit(L, [...L.page.items, { id: uid(), t: 'tape', a: this.a, b, w: this.width(P.z), c: st().tape.c, open: false }]);
    },
    tap(P, E) { if (!P.L) return; const t = topItemAt(P.L.page.items, P.x, P.y, 8 / P.z, it => it.t === 'tape'); if (t) api.toggleTape(P.L, t); },
    cancel(E) { this.b = null; E.invalidateLive(); },
    drawLive(c, E) {
      if (!this.b) return;
      E.setPageTransform(c, this.L);
      drawItem(c, { t: 'tape', a: this.a, b: this.b, w: this.width(E.cam.z), c: st().tape.c, open: false }, E.env(this.L.page, E.cam.z * E.dpr));
    },
  };

  // ---------- Laserpointer ----------
  tools.laser = {
    name: 'laser',
    pts: [], active: false, raf: 0, hoverPt: null,
    down(P, E) { this.active = true; this.add(P); this.loop(E); return { L: null }; },
    move(P, E) { this.add(P); },
    up(P, E) { this.active = false; this.loop(E); },
    cancel(E) { this.active = false; this.pts = []; E.invalidateLive(); },
    hover(P, E) { this.hoverPt = [P.wx, P.wy]; E.invalidateLive(); },
    leave() { this.hoverPt = null; },
    add(P) { this.pts.push([P.wx, P.wy, performance.now()]); },
    loop(E) {
      if (this.raf) return;
      const tick = () => {
        this.raf = 0;
        const now = performance.now(), keep = st().laser.mode === 'trail' ? 650 : 60;
        this.pts = this.pts.filter((p, i, a) => now - p[2] < keep || (this.active && i === a.length - 1));
        E.invalidateLive();
        if (this.active || this.pts.length) this.raf = requestAnimationFrame(tick);
      };
      this.raf = requestAnimationFrame(tick);
    },
    drawLive(c, E) {
      const col = st().laser.c, now = performance.now();
      const pts = this.pts.map(p => [...E.toScreen(p[0], p[1]), p[2]]);
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.shadowColor = col;
      c.shadowBlur = 12;
      for (let i = 1; i < pts.length; i++) {
        const age = (now - pts[i][2]) / 650;
        c.globalAlpha = Math.max(0, 1 - age);
        c.strokeStyle = col;
        c.lineWidth = 5;
        c.beginPath(); c.moveTo(pts[i - 1][0], pts[i - 1][1]); c.lineTo(pts[i][0], pts[i][1]); c.stroke();
      }
      c.globalAlpha = 1;
      const last = this.active && pts.length ? pts[pts.length - 1] : this.hoverPt ? [...E.toScreen(...this.hoverPt)] : null;
      if (last) {
        c.fillStyle = col;
        c.beginPath(); c.arc(last[0], last[1], 7, 0, 7); c.fill();
        c.shadowBlur = 0;
        c.fillStyle = '#fff';
        c.beginPath(); c.arc(last[0], last[1], 2.5, 0, 7); c.fill();
      }
    },
  };

  // ---------- Pipette (einmalig) ----------
  tools.eyedrop = {
    name: 'eyedrop',
    down(P, E) {
      const d = E.dpr;
      E.renderMain();
      const px = E.ctx.getImageData(Math.round(P.sx * d), Math.round(P.sy * d), 1, 1).data;
      const hex = '#' + [px[0], px[1], px[2]].map(v => v.toString(16).padStart(2, '0')).join('');
      api.pickedColor(hex);
      return true;
    },
    move() {}, up() {},
  };

  return tools;
}
