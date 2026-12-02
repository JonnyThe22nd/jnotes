// Objekte auf Seiten und Whiteboards: Geometrie, Zeichnen, Treffer, Transformationen, Formerkennung.
import { getStroke } from '../vendor/perfect-freehand.js';
import { imageNow } from './store.js';
import { uid } from './util.js';

const C = new WeakMap();
let fontEpoch = 0;
// Nach dem Nachladen von Schriften Textumbrüche neu berechnen
export const bumpFonts = () => { fontEpoch++; };
const cache = it => {
  let c = C.get(it);
  if (!c) { c = { fe: fontEpoch }; C.set(it, c); }
  else if (c.fe !== fontEpoch) { c.fe = fontEpoch; c.lines = c.fit = c.label = null; c.bb = null; }
  return c;
};

export const FONTS = {
  sans: 'Figtree, system-ui, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, Menlo, Consolas, monospace',
  hand: 'Caveat, "Segoe Print", "Comic Sans MS", cursive',
};
export const SIZES = {
  pen: [1.6, 2.6, 4, 6.5], pencil: [1.8, 3, 5.5], hl: [12, 20, 32], eraser: [8, 18, 40],
  shape: [2, 3.5, 6], conn: [2, 3.5, 6], text: [18, 24, 32, 44],
};
const LH = 1.3;
const CONNECTABLE = new Set(['shape', 'sticky', 'text', 'img']);
export const isConnectable = it => CONNECTABLE.has(it.t);
export const isFrame = it => it.t === 'shape' || it.t === 'sticky' || it.t === 'text' || it.t === 'img';

// ---------- Mathe ----------
export const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
function nearestOnSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0;
  t = Math.max(0, Math.min(1, t));
  return [ax + t * dx, ay + t * dy];
}
export const rotPt = (x, y, cx, cy, a) => {
  if (!a) return [x, y];
  const c = Math.cos(a), s = Math.sin(a), dx = x - cx, dy = y - cy;
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
};
export const bbUnion = (a, b) => (!a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
export const bbHit = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
export function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) inside = !inside;
  }
  return inside;
}

// ---------- Seitenindex (id -> Objekt) ----------
const IDX = new WeakMap();
export function pageIndex(items) {
  let m = IDX.get(items);
  if (!m) { m = new Map(items.map(it => [it.id, it])); IDX.set(items, m); }
  return m;
}

// ---------- Text ----------
const mctx = document.createElement('canvas').getContext('2d');
export const measureText = (text, font) => { mctx.font = font; return mctx.measureText(text).width; };
export const fontStr = (s, f = 'sans', b = false) => `${b ? 700 : 500} ${s}px ${FONTS[f] || FONTS.sans}`;
export function wrapLines(text, font, maxW) {
  mctx.font = font;
  const W = t => mctx.measureText(t).width;
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const cand = line ? line + ' ' + word : word;
      if (W(cand) <= maxW) { line = cand; continue; }
      if (line) out.push(line);
      if (W(word) > maxW) {
        let chunk = '';
        for (const ch of word) { if (chunk && W(chunk + ch) > maxW) { out.push(chunk); chunk = ch; } else chunk += ch; }
        line = chunk;
      } else line = word;
    }
    out.push(line);
  }
  return out;
}
export function textLayout(it) {
  const c = cache(it);
  if (!c.lines) {
    c.lines = wrapLines(it.v || '', fontStr(it.s, it.f, it.b), Math.max(10, it.w));
    c.h = Math.max(1, c.lines.length) * it.s * LH;
  }
  return c;
}
function fitText(text, w, h, max, f = 'sans', b = false) {
  let s = max;
  let lines = [];
  for (; s >= 8; s -= s > 24 ? 2 : 1) {
    lines = wrapLines(text, fontStr(s, f, b), w);
    const widest = Math.max(0, ...lines.map(l => { mctx.font = fontStr(s, f, b); return mctx.measureText(l).width; }));
    if (lines.length * s * 1.25 <= h && widest <= w + 0.5) break;
  }
  return { s: Math.max(8, s), lines };
}
export function stickyLayout(it) {
  const c = cache(it);
  if (!c.fit) {
    const pad = Math.max(8, Math.min(it.w, it.h) * 0.08);
    c.pad = pad;
    c.fit = fitText(it.v || '', it.w - pad * 2, it.h - pad * 2, it.s || 30, it.f || 'sans', it.b);
  }
  return c;
}
export function labelLayout(it) {
  const c = cache(it);
  if (!c.label && it.v) {
    const round = it.k === 'ellipse' || it.k === 'diamond' || it.k === 'star' || it.k === 'triangle';
    const iw = it.w * (round ? 0.62 : 0.84), ih = it.h * (round ? 0.58 : 0.8);
    c.label = { ...fitText(it.v, iw, ih, it.s || 22, it.f || 'sans', it.b), iw, ih };
  }
  return c.label;
}
export const itemText = it => (it.t === 'text' || it.t === 'sticky' || it.t === 'shape' ? it.v || '' : '');

// ---------- Rahmen (für Text, Haftnotiz, Form, Bild) ----------
export function frame(it) {
  const h = it.t === 'text' ? textLayout(it).h : it.h;
  return { cx: it.x + it.w / 2, cy: it.y + h / 2, w: it.w, h, rot: it.rot || 0 };
}
function outline(it, f) {
  const w = f.w, h = f.h, hw = w / 2, hh = h / 2;
  if (it.t === 'shape') {
    switch (it.k) {
      case 'ellipse': return Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * Math.PI * 2; return [Math.cos(a) * hw, Math.sin(a) * hh]; });
      case 'diamond': return [[0, -hh], [hw, 0], [0, hh], [-hw, 0]];
      case 'triangle': return [[0, -hh], [hw, hh], [-hw, hh]];
      case 'hexagon': return [[-hw * 0.5, -hh], [hw * 0.5, -hh], [hw, 0], [hw * 0.5, hh], [-hw * 0.5, hh], [-hw, 0]];
      case 'para': return [[-hw + w * 0.18, -hh], [hw, -hh], [hw - w * 0.18, hh], [-hw, hh]];
      case 'star': return Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i / 10) * Math.PI * 2, r = i % 2 ? 0.45 : 1; return [Math.cos(a) * hw * r, Math.sin(a) * hh * r]; });
      case 'poly': { const p = it.pts || []; const o = []; for (let i = 0; i < p.length; i += 2) o.push([(p[i] - 0.5) * w, (p[i + 1] - 0.5) * h]); return o; }
    }
  }
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
}
function shapeLocalPath(it) {
  const c = cache(it);
  if (c.spath) return c.spath;
  const f = frame(it), p = new Path2D();
  if (it.k === 'ellipse') p.ellipse(0, 0, f.w / 2, f.h / 2, 0, 0, Math.PI * 2);
  else if (it.k === 'rrect') p.roundRect(-f.w / 2, -f.h / 2, f.w, f.h, Math.min(f.w, f.h) * 0.18);
  else { const o = outline(it, f); p.moveTo(o[0][0], o[0][1]); for (let i = 1; i < o.length; i++) p.lineTo(o[i][0], o[i][1]); p.closePath(); }
  c.spath = p;
  return p;
}
function nearestOnPoly(poly, x, y) {
  let best = poly[0], bd = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const q = nearestOnSeg(x, y, a[0], a[1], b[0], b[1]);
    const d = dist(q[0], q[1], x, y);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}
// Nächster Andockpunkt am Rand (u,v relativ zum Rahmen), Seitenmitten rasten ein
export function nearestAnchor(it, x, y, snap) {
  const f = frame(it);
  const [rx, ry] = rotPt(x, y, f.cx, f.cy, -f.rot);
  const lx = rx - f.cx, ly = ry - f.cy;
  const poly = outline(it, f);
  let best = nearestOnPoly(poly, lx, ly);
  let bd = Infinity;
  for (const [mu, mv] of [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]) {
    const m = nearestOnPoly(poly, (mu - 0.5) * f.w, (mv - 0.5) * f.h);
    const d = dist(m[0], m[1], lx, ly);
    if (d < snap && d < bd) { bd = d; best = m; }
  }
  return { u: best[0] / f.w + 0.5, v: best[1] / f.h + 0.5 };
}
export function anchorWorld(it, u, v) {
  const f = frame(it);
  const lx = (u - 0.5) * f.w, ly = (v - 0.5) * f.h;
  const [x, y] = rotPt(f.cx + lx, f.cy + ly, f.cx, f.cy, f.rot);
  let nx = u - 0.5, ny = v - 0.5;
  if (Math.abs(nx) * f.w >= Math.abs(ny) * f.h) { nx = Math.sign(nx) || 1; ny = 0; } else { ny = Math.sign(ny) || 1; nx = 0; }
  const [ex, ey] = rotPt(nx, ny, 0, 0, f.rot);
  return { x, y, nx: ex, ny: ey };
}
export function resolveEnd(e, idx) {
  const t = e.id && idx ? idx.get(e.id) : null;
  if (t && isConnectable(t)) return anchorWorld(t, e.u, e.v);
  return { x: e.x, y: e.y, nx: 0, ny: 0, free: true };
}

// ---------- Linien / Verbinder ----------
export function lineGeom(it, idx) {
  const A = resolveEnd(it.a, idx), B = resolveEnd(it.b, idx);
  const path = new Path2D();
  let pts, endFrom, startFrom;
  const route = it.route || 'straight';
  if (route === 'curved') {
    const d = dist(A.x, A.y, B.x, B.y), k = Math.max(24, d * 0.4);
    const ux = (B.x - A.x) / (d || 1), uy = (B.y - A.y) / (d || 1);
    const c1 = A.free ? [A.x + ux * k * 0.5, A.y + uy * k * 0.5] : [A.x + A.nx * k, A.y + A.ny * k];
    const c2 = B.free ? [B.x - ux * k * 0.5, B.y - uy * k * 0.5] : [B.x + B.nx * k, B.y + B.ny * k];
    path.moveTo(A.x, A.y);
    path.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], B.x, B.y);
    pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, m = 1 - t;
      pts.push([m * m * m * A.x + 3 * m * m * t * c1[0] + 3 * m * t * t * c2[0] + t * t * t * B.x, m * m * m * A.y + 3 * m * m * t * c1[1] + 3 * m * t * t * c2[1] + t * t * t * B.y]);
    }
    startFrom = pts[1]; endFrom = pts[pts.length - 2];
  } else if (route === 'elbow') {
    const horiz = !A.free ? Math.abs(A.nx) > Math.abs(A.ny) : Math.abs(B.x - A.x) >= Math.abs(B.y - A.y);
    if (horiz) { const mx = (A.x + B.x) / 2; pts = [[A.x, A.y], [mx, A.y], [mx, B.y], [B.x, B.y]]; }
    else { const my = (A.y + B.y) / 2; pts = [[A.x, A.y], [A.x, my], [B.x, my], [B.x, B.y]]; }
    path.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) path.lineTo(pts[i][0], pts[i][1]);
    startFrom = pts[1]; endFrom = pts[2];
    if (dist(...endFrom, B.x, B.y) < 0.5) endFrom = pts[1];
    if (dist(...startFrom, A.x, A.y) < 0.5) startFrom = pts[2];
  } else {
    pts = [[A.x, A.y], [B.x, B.y]];
    path.moveTo(A.x, A.y); path.lineTo(B.x, B.y);
    startFrom = pts[1]; endFrom = pts[0];
  }
  return { A, B, path, pts, startFrom, endFrom };
}
function arrowHead(ctx, tip, from, size) {
  const a = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
  ctx.beginPath();
  ctx.moveTo(tip[0], tip[1]);
  ctx.lineTo(tip[0] - size * Math.cos(a - 0.45), tip[1] - size * Math.sin(a - 0.45));
  ctx.lineTo(tip[0] - size * Math.cos(a + 0.45), tip[1] - size * Math.sin(a + 0.45));
  ctx.closePath();
  ctx.fill();
}

// ---------- Tinte ----------
const STYLES = {
  fountain: { thinning: 0.62, smoothing: 0.55, streamline: 0.42, start: { taper: 0, cap: true }, end: { taper: 0, cap: true } },
  ball: { thinning: 0.06, smoothing: 0.5, streamline: 0.4 },
  brush: { thinning: 0.85, smoothing: 0.62, streamline: 0.48, start: { taper: 18, cap: true }, end: { taper: 24, cap: true } },
  pencil: { thinning: 0.28, smoothing: 0.5, streamline: 0.4 },
};
function svgPath(pts) {
  if (!pts.length) return '';
  const d = pts.reduce((acc, [x0, y0], i, arr) => {
    const [x1, y1] = arr[(i + 1) % arr.length];
    acc.push(x0.toFixed(2), y0.toFixed(2), ((x0 + x1) / 2).toFixed(2), ((y0 + y1) / 2).toFixed(2));
    return acc;
  }, ['M', ...pts[0].map(v => v.toFixed(2)), 'Q']);
  d.push('Z');
  return d.join(' ');
}
export function inkPath(it, final = true) {
  const c = cache(it);
  if (c.path && final) return c.path;
  const p = it.p, pts = [];
  for (let i = 0; i < p.length; i += 3) pts.push([p[i], p[i + 1], p[i + 2]]);
  const st = STYLES[it.k === 'pencil' ? 'pencil' : it.style || 'fountain'] || STYLES.fountain;
  const outlinePts = getStroke(pts, { ...st, size: it.w * 2, simulatePressure: !!it.sp, last: final });
  const path = new Path2D(svgPath(outlinePts));
  if (final) c.path = path;
  return path;
}
function hlPath(it) {
  const c = cache(it);
  if (c.hl) return c.hl;
  const p = it.p, n = p.length / 3, path = new Path2D();
  path.moveTo(p[0], p[1]);
  if (n === 1) path.lineTo(p[0] + 0.1, p[1]);
  for (let i = 1; i < n - 1; i++) path.quadraticCurveTo(p[i * 3], p[i * 3 + 1], (p[i * 3] + p[i * 3 + 3]) / 2, (p[i * 3 + 1] + p[i * 3 + 4]) / 2);
  if (n > 1) path.lineTo(p[n * 3 - 3], p[n * 3 - 2]);
  c.hl = path;
  return path;
}
const grains = new Map();
function grain(ctx, color) {
  let g = grains.get(color);
  if (g) return g;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const x = cv.getContext('2d');
  x.fillStyle = color;
  x.fillRect(0, 0, 64, 64);
  const d = x.getImageData(0, 0, 64, 64);
  for (let i = 3; i < d.data.length; i += 4) d.data[i] = 255 * (Math.random() < 0.18 ? 0.25 + Math.random() * 0.4 : 0.8 + Math.random() * 0.2);
  x.putImageData(d, 0, 0);
  g = ctx.createPattern(cv, 'repeat');
  grains.set(color, g);
  return g;
}

// ---------- Begrenzungsrahmen ----------
export function bbox(it, idx) {
  if (it.t === 'line') {
    const g = lineGeom(it, idx);
    let b = null;
    for (const [x, y] of g.pts) b = bbUnion(b, [x, y, x, y]);
    const m = it.w * 4 + 4;
    return [b[0] - m, b[1] - m, b[2] + m, b[3] + m];
  }
  const c = cache(it);
  if (c.bb) return c.bb;
  let b;
  if (it.t === 'ink') {
    const p = it.p, m = it.w + 1;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 3) { if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i]; if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1]; }
    b = [x0 - m, y0 - m, x1 + m, y1 + m];
  } else if (it.t === 'tape') {
    const m = it.w / 2 + 2;
    b = [Math.min(it.a[0], it.b[0]) - m, Math.min(it.a[1], it.b[1]) - m, Math.max(it.a[0], it.b[0]) + m, Math.max(it.a[1], it.b[1]) + m];
  } else {
    const f = frame(it);
    const m = (it.t === 'shape' ? (it.sw || 0) : 0) + (it.t === 'sticky' ? 6 : 1);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const [x, y] = rotPt(f.cx + (sx * f.w) / 2, f.cy + (sy * f.h) / 2, f.cx, f.cy, f.rot);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    b = [x0 - m, y0 - m, x1 + m, y1 + m];
  }
  c.bb = b;
  return b;
}
const CB = new WeakMap();
export function contentBounds(items) {
  if (CB.has(items)) return CB.get(items);
  const idx = pageIndex(items);
  let b = null;
  for (const it of items) b = bbUnion(b, bbox(it, idx));
  CB.set(items, b);
  return b;
}

// ---------- Treffer ----------
export function hitTest(it, x, y, tol, idx) {
  const b = bbox(it, idx);
  if (x < b[0] - tol || x > b[2] + tol || y < b[1] - tol || y > b[3] + tol) return false;
  if (it.t === 'ink') {
    const p = it.p, r = it.w + tol;
    if (p.length === 3) return dist(p[0], p[1], x, y) < r;
    for (let i = 3; i < p.length; i += 3) if (segDist(x, y, p[i - 3], p[i - 2], p[i], p[i + 1]) < r) return true;
    return false;
  }
  if (it.t === 'line') {
    const g = lineGeom(it, idx), r = it.w / 2 + tol + 2;
    for (let i = 1; i < g.pts.length; i++) if (segDist(x, y, ...g.pts[i - 1], ...g.pts[i]) < r) return true;
    return false;
  }
  if (it.t === 'tape') return segDist(x, y, it.a[0], it.a[1], it.b[0], it.b[1]) < it.w / 2 + tol;
  const f = frame(it);
  const [lx, ly] = rotPt(x, y, f.cx, f.cy, -f.rot);
  return Math.abs(lx - f.cx) <= f.w / 2 + tol && Math.abs(ly - f.cy) <= f.h / 2 + tol;
}
export function topItemAt(items, x, y, tol, filter) {
  const idx = pageIndex(items);
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (filter && !filter(it)) continue;
    if (hitTest(it, x, y, tol, idx)) return it;
  }
  return null;
}
export function itemsInPolygon(items, poly) {
  const idx = pageIndex(items);
  let pb = null;
  for (const [x, y] of poly) pb = bbUnion(pb, [x, y, x, y]);
  const out = [];
  for (const it of items) {
    const b = bbox(it, idx);
    if (!bbHit(b, pb)) continue;
    if (it.t === 'ink') {
      const p = it.p, n = p.length / 3, step = Math.max(1, Math.floor(n / 24));
      let tot = 0, ins = 0;
      for (let i = 0; i < n; i += step) { tot++; if (pointInPoly(p[i * 3], p[i * 3 + 1], poly)) ins++; }
      if (ins / tot >= 0.5) out.push(it.id);
    } else if (it.t === 'line') {
      const g = lineGeom(it, idx), m = g.pts[Math.floor(g.pts.length / 2)];
      if (pointInPoly(m[0], m[1], poly)) out.push(it.id);
    } else if (it.t === 'tape') {
      if (pointInPoly((it.a[0] + it.b[0]) / 2, (it.a[1] + it.b[1]) / 2, poly)) out.push(it.id);
    } else {
      const f = frame(it);
      if (pointInPoly(f.cx, f.cy, poly)) out.push(it.id);
    }
  }
  return out;
}

// ---------- Zeichnen ----------
// env: { idx, dark, px (Gerätepixel je Welteinheit), onLoad, hidden:Set }
export function drawItem(ctx, it, env) {
  switch (it.t) {
    case 'ink': return drawInk(ctx, it, env, true);
    case 'text': return drawText(ctx, it);
    case 'sticky': return drawSticky(ctx, it, env);
    case 'shape': return drawShape(ctx, it);
    case 'line': return drawLine(ctx, it, env);
    case 'img': return drawImg(ctx, it, env);
    case 'tape': return drawTape(ctx, it, env);
  }
}
export function drawInk(ctx, it, env, final = true) {
  if (it.k === 'hl') {
    ctx.save();
    ctx.globalCompositeOperation = env.dark ? 'screen' : 'multiply';
    ctx.globalAlpha = env.dark ? 0.55 : 0.8;
    ctx.strokeStyle = it.c;
    ctx.lineWidth = it.w;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke(final ? hlPath(it) : hlPathLive(it));
    ctx.restore();
    return;
  }
  const path = inkPath(it, final);
  if (it.k === 'pencil') {
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = grain(ctx, it.c);
    ctx.fill(path);
    ctx.restore();
  } else {
    ctx.fillStyle = it.c;
    ctx.fill(path);
  }
}
function hlPathLive(it) { const c = C.get(it); if (c) c.hl = null; return hlPath(it); }

function drawText(ctx, it) {
  const L = textLayout(it), f = frame(it);
  ctx.save();
  ctx.translate(f.cx, f.cy);
  if (f.rot) ctx.rotate(f.rot);
  ctx.font = fontStr(it.s, it.f, it.b);
  ctx.fillStyle = it.c;
  ctx.textBaseline = 'top';
  ctx.textAlign = it.al || 'left';
  const x0 = it.al === 'center' ? 0 : it.al === 'right' ? f.w / 2 : -f.w / 2;
  L.lines.forEach((l, i) => ctx.fillText(l, x0, -f.h / 2 + i * it.s * LH + it.s * (LH - 1) / 2));
  ctx.restore();
}
function drawSticky(ctx, it, env) {
  const f = frame(it), L = stickyLayout(it);
  ctx.save();
  ctx.translate(f.cx, f.cy);
  if (f.rot) ctx.rotate(f.rot);
  ctx.shadowColor = 'rgba(0,0,0,.18)';
  ctx.shadowBlur = 10 * (env.px || 1);
  ctx.shadowOffsetY = 3 * (env.px || 1);
  ctx.fillStyle = it.bg;
  ctx.beginPath();
  ctx.roundRect(-f.w / 2, -f.h / 2, f.w, f.h, 4);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.font = fontStr(L.fit.s, it.f || 'sans', it.b);
  ctx.fillStyle = '#1d1d1f';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  L.fit.lines.forEach((l, i) => ctx.fillText(l, -f.w / 2 + L.pad, -f.h / 2 + L.pad + i * L.fit.s * 1.25));
  ctx.restore();
}
function drawShape(ctx, it) {
  const f = frame(it);
  ctx.save();
  ctx.translate(f.cx, f.cy);
  if (f.rot) ctx.rotate(f.rot);
  const path = shapeLocalPath(it);
  if (it.fc && it.fc !== 'none') { ctx.fillStyle = it.fc; ctx.fill(path); }
  if (it.sw > 0) {
    ctx.strokeStyle = it.sc;
    ctx.lineWidth = it.sw;
    ctx.lineJoin = 'round';
    if (it.dash) ctx.setLineDash([it.sw * 3, it.sw * 2]);
    ctx.stroke(path);
  }
  const L = labelLayout(it);
  if (L) {
    ctx.setLineDash([]);
    ctx.font = fontStr(L.s, it.f || 'sans', it.b);
    ctx.fillStyle = it.lc || '#1d1d1f';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lh = L.s * 1.25, top = -(L.lines.length * lh) / 2 + lh / 2;
    L.lines.forEach((l, i) => ctx.fillText(l, 0, top + i * lh));
  }
  ctx.restore();
}
function drawLine(ctx, it, env) {
  const g = lineGeom(it, env.idx);
  ctx.save();
  ctx.strokeStyle = it.c;
  ctx.fillStyle = it.c;
  ctx.lineWidth = it.w;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (it.dash) ctx.setLineDash([it.w * 3, it.w * 2.2]);
  ctx.stroke(g.path);
  ctx.setLineDash([]);
  const size = 8 + it.w * 3;
  if (it.bh) arrowHead(ctx, [g.B.x, g.B.y], g.endFrom, size);
  if (it.ah) arrowHead(ctx, [g.A.x, g.A.y], g.startFrom, size);
  ctx.restore();
}
function drawImg(ctx, it, env) {
  const f = frame(it);
  const img = imageNow(it.asset, env.onLoad);
  ctx.save();
  ctx.translate(f.cx, f.cy);
  if (f.rot) ctx.rotate(f.rot);
  if (img) ctx.drawImage(img, -f.w / 2, -f.h / 2, f.w, f.h);
  else { ctx.fillStyle = 'rgba(128,128,128,.15)'; ctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h); }
  ctx.restore();
}
function drawTape(ctx, it, env) {
  const len = dist(it.a[0], it.a[1], it.b[0], it.b[1]);
  const a = Math.atan2(it.b[1] - it.a[1], it.b[0] - it.a[0]);
  ctx.save();
  ctx.translate(it.a[0], it.a[1]);
  ctx.rotate(a);
  const h = it.w;
  const path = new Path2D();
  // gezackte Enden wie abgerissenes Klebeband
  const z = Math.min(5, h / 6), steps = Math.max(3, Math.round(h / 8));
  path.moveTo(0, -h / 2);
  path.lineTo(len, -h / 2);
  for (let i = 1; i <= steps; i++) path.lineTo(len + (i % 2 ? z : 0), -h / 2 + (h * i) / steps);
  path.lineTo(0, h / 2);
  for (let i = steps - 1; i >= 0; i--) path.lineTo(i % 2 ? -z : 0, -h / 2 + (h * i) / steps);
  path.closePath();
  if (it.open) {
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = it.c;
    ctx.fill(path);
    ctx.globalAlpha = 0.9;
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = it.c;
    ctx.lineWidth = 1.5;
    ctx.stroke(path);
  } else {
    ctx.fillStyle = it.c;
    ctx.fill(path);
    ctx.clip(path);
    ctx.strokeStyle = 'rgba(255,255,255,.28)';
    ctx.lineWidth = 3;
    for (let x = -h; x < len + h; x += 12) { ctx.beginPath(); ctx.moveTo(x, h / 2); ctx.lineTo(x + h, -h / 2); ctx.stroke(); }
  }
  ctx.restore();
}

// ---------- Transformationen ----------
export const T = {
  move: (dx, dy) => ({ m: [1, 0, 0, 1, dx, dy], s: 1, rot: 0 }),
  scale: (px, py, s) => ({ m: [s, 0, 0, s, px - s * px, py - s * py], s, rot: 0 }),
  rotate: (px, py, a) => { const c = Math.cos(a), s = Math.sin(a); return { m: [c, s, -s, c, px - c * px + s * py, py - s * px - c * py], s: 1, rot: a }; },
};
const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const rr = v => Math.round(v * 10) / 10;
export function transformItem(it, tr) {
  const m = tr.m;
  switch (it.t) {
    case 'ink': {
      const p = it.p.slice();
      for (let i = 0; i < p.length; i += 3) { const q = ap(m, p[i], p[i + 1]); p[i] = rr(q[0]); p[i + 1] = rr(q[1]); }
      return { ...it, p, w: it.w * tr.s };
    }
    case 'line': {
      const e = end => (end.id ? { ...end } : (() => { const q = ap(m, end.x, end.y); return { x: rr(q[0]), y: rr(q[1]) }; })());
      return { ...it, a: e(it.a), b: e(it.b) };
    }
    case 'tape': return { ...it, a: ap(m, ...it.a).map(rr), b: ap(m, ...it.b).map(rr), w: it.w * tr.s };
    default: {
      const f = frame(it);
      const [cx, cy] = ap(m, f.cx, f.cy);
      const w = f.w * tr.s, h = f.h * tr.s;
      const n = { ...it, x: rr(cx - w / 2), y: rr(cy - h / 2), w: rr(w), rot: (it.rot || 0) + tr.rot };
      if (it.t !== 'text') n.h = rr(h);
      if (it.t === 'text') n.s = Math.max(4, it.s * tr.s);
      if (it.t === 'sticky' || it.t === 'shape') { n.s = (it.s || (it.t === 'sticky' ? 30 : 22)) * tr.s; }
      if (Math.abs(n.rot) < 1e-6) n.rot = 0;
      return n;
    }
  }
}
export function resizeFrame(it, x, y, w, h) {
  const n = { ...it, x: rr(x), y: rr(y), w: rr(Math.max(16, w)) };
  if (it.t !== 'text') n.h = rr(Math.max(16, h));
  return n;
}
// Kopien mit neuen IDs; Verbinder bleiben an mitkopierten Objekten hängen
export function cloneItems(items, dx = 0, dy = 0, idx = null) {
  const map = new Map(items.map(it => [it.id, uid()]));
  return items.map(it => {
    let n = JSON.parse(JSON.stringify(it));
    n.id = map.get(it.id);
    if (n.t === 'line') {
      for (const k of ['a', 'b']) {
        const e = n[k];
        if (e.id && map.has(e.id)) e.id = map.get(e.id);
        else if (e.id) { const r = resolveEnd(it[k], idx); n[k] = { x: r.x, y: r.y }; }
      }
    }
    if (dx || dy) n = transformItem(n, T.move(dx, dy));
    return n;
  });
}

// ---------- Radieren ----------
export function resample(p, step) {
  const out = [p[0], p[1], p[2]];
  for (let i = 3; i < p.length; i += 3) {
    const x0 = p[i - 3], y0 = p[i - 2], x1 = p[i], y1 = p[i + 1], d = dist(x0, y0, x1, y1);
    const n = Math.max(1, Math.ceil(d / step));
    for (let k = 1; k <= n; k++) { const t = k / n; out.push(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, p[i - 1] + (p[i + 2] - p[i - 1]) * t); }
  }
  return out;
}
export function splitInk(it, x, y, r) {
  const p = resample(it.p, Math.max(0.8, r / 4));
  const rr2 = r + it.w * 0.4;
  const parts = [];
  let cur = [];
  for (let i = 0; i < p.length; i += 3) {
    if (dist(p[i], p[i + 1], x, y) <= rr2) { if (cur.length >= 6) parts.push(cur); cur = []; }
    else cur.push(Math.round(p[i] * 10) / 10, Math.round(p[i + 1] * 10) / 10, Math.round(p[i + 2] * 100) / 100);
  }
  if (cur.length >= 6) parts.push(cur);
  return parts.map(pp => ({ ...it, id: uid(), p: pp }));
}

// ---------- Formerkennung ----------
function rdpIdx(pts, eps, lo = 0, hi = pts.length - 1, out = null) {
  if (!out) out = [lo];
  let md = 0, mi = -1;
  const a = pts[lo], b = pts[hi];
  for (let i = lo + 1; i < hi; i++) { const d = segDist(pts[i][0], pts[i][1], a[0], a[1], b[0], b[1]); if (d > md) { md = d; mi = i; } }
  if (md > eps && mi > 0) { rdpIdx(pts, eps, lo, mi, out); rdpIdx(pts, eps, mi, hi, out); }
  else out.push(hi);
  return out;
}
const rdp = (pts, eps) => [...new Set(rdpIdx(pts, eps))].map(i => pts[i]);
const angleAt = (p, q, r) => {
  const a1 = Math.atan2(q[1] - p[1], q[0] - p[0]), a2 = Math.atan2(r[1] - q[1], r[0] - q[0]);
  let d = Math.abs(a2 - a1);
  if (d > Math.PI) d = 2 * Math.PI - d;
  return d; // Abknickwinkel (0 = gerade weiter)
};
function maxDev(pts, a, b) { let m = 0; for (const q of pts) m = Math.max(m, segDist(q[0], q[1], a[0], a[1], b[0], b[1])); return m; }
// Linien rasten bei 0°, 45°, 90° … ein
function snapAngle(a, b) {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), st = Math.PI / 4, sn = Math.round(ang / st) * st;
  if (Math.abs(ang - sn) > 0.1) return [a, b];
  const d = dist(a[0], a[1], b[0], b[1]);
  return [a, [a[0] + Math.cos(sn) * d, a[1] + Math.sin(sn) * d]];
}
function recognizeOpen(pts, diag) {
  const first = pts[0], last = pts[pts.length - 1];
  if (maxDev(pts, first, last) < Math.max(diag * 0.075, 3)) { const [a, b] = snapAngle(first, last); return { k: 'line', a, b }; }
  // Pfeil in einem Zug: gerader Schaft bis zur Spitze, danach kurze Haken
  let iT = 0, dT = 0;
  pts.forEach((q, i) => { const d = dist(q[0], q[1], first[0], first[1]); if (d > dT) { dT = d; iT = i; } });
  const tip = pts[iT], main = pts.slice(0, iT + 1), rest = pts.slice(iT);
  if (main.length >= 3 && rest.length >= 3 && maxDev(main, first, tip) < Math.max(dT * 0.08, 4)) {
    let ext = 0;
    for (const q of rest) ext = Math.max(ext, dist(q[0], q[1], tip[0], tip[1]));
    if (ext > dT * 0.07 && ext < dT * 0.5) { const [a, b] = snapAngle(first, tip); return { k: 'line', a, b, bh: 1 }; }
  }
  // Linienzug aus wenigen geraden Stücken (Winkel, Zickzack, Haken)
  const idx = [...new Set(rdpIdx(pts, diag * 0.06))];
  let V = idx.map(i => ({ i, p: pts[i] }));
  for (let k = 1; k < V.length - 1;) { if (angleAt(V[k - 1].p, V[k].p, V[k + 1].p) < 0.3) V.splice(k, 1); else k++; }
  if (V.length < 3 || V.length > 6) return null;
  for (let k = 1; k < V.length; k++) {
    const a = V[k - 1], b = V[k], L = dist(a.p[0], a.p[1], b.p[0], b.p[1]);
    if (maxDev(pts.slice(a.i, b.i + 1), a.p, b.p) > L * 0.07 + 2.5) return null; // gebogen, nicht eckig
  }
  return { k: 'polyline', pts: V.map(v => v.p) };
}
export function recognize(p) {
  const pts = [];
  for (let i = 0; i < p.length; i += 3) pts.push([p[i], p[i + 1]]);
  if (pts.length < 4) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const w = x1 - x0, h = y1 - y0, diag = Math.hypot(w, h);
  if (diag < 14) return null;
  const first = pts[0], last = pts[pts.length - 1];
  const closed = dist(first[0], first[1], last[0], last[1]) < Math.max(diag * 0.25, 12);
  if (!closed) return recognizeOpen(pts, diag);
  // Ecken finden
  let V = rdp(pts, diag * 0.07);
  if (V.length > 1 && dist(...V[0], ...V[V.length - 1]) < diag * 0.25) V.pop();
  let changed = true;
  while (changed && V.length > 3) {
    changed = false;
    for (let i = 0; i < V.length; i++) {
      const pr = V[(i - 1 + V.length) % V.length], nx = V[(i + 1) % V.length];
      if (angleAt(pr, V[i], nx) < 0.5) { V.splice(i, 1); changed = true; break; }
    }
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = w / 2 || 1, ry = h / 2 || 1;
  let err = 0;
  for (const [x, y] of pts) err += Math.abs(Math.sqrt(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2) - 1);
  err /= pts.length;
  const poly = () => ({ k: 'poly', x: x0, y: y0, w, h, pts: V.flatMap(([x, y]) => [(x - x0) / (w || 1), (y - y0) / (h || 1)]) });
  const near = (a, b) => Math.abs(a - b) / Math.max(a, b) < 0.1;
  if (V.length === 3 && err > 0.08) {
    // gleichschenkliges Dreieck mit waagerechter Grundseite -> sauberes Dreieck
    const ys = V.map(v => v[1]).sort((a, b) => a - b);
    const apex = V.find(v => v[1] === ys[0]);
    if (Math.abs(ys[1] - ys[2]) < h * 0.12 && Math.abs(apex[0] - cx) < w * 0.12) return { k: 'triangle', x: x0, y: y0, w, h, rot: 0 };
    return poly();
  }
  if (V.length === 4 && err > 0.08) {
    const right = V.every((q, i) => Math.abs(angleAt(V[(i + 3) % 4], q, V[(i + 1) % 4]) - Math.PI / 2) < 0.4);
    if (right) {
      const e1 = Math.atan2(V[1][1] - V[0][1], V[1][0] - V[0][0]);
      let rot = ((e1 % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
      if (rot > Math.PI / 4) rot -= Math.PI / 2;
      if (Math.abs(rot) < 0.2) {
        if (near(w, h)) { const s = (w + h) / 2; return { k: 'rect', x: cx - s / 2, y: cy - s / 2, w: s, h: s, rot: 0 }; }
        return { k: 'rect', x: x0, y: y0, w, h, rot: 0 };
      }
      const mx = V.reduce((s2, q) => s2 + q[0], 0) / 4, my = V.reduce((s2, q) => s2 + q[1], 0) / 4;
      const loc = V.map(q => rotPt(q[0], q[1], mx, my, -rot));
      const lw = Math.max(...loc.map(q => q[0])) - Math.min(...loc.map(q => q[0]));
      const lh = Math.max(...loc.map(q => q[1])) - Math.min(...loc.map(q => q[1]));
      return { k: 'rect', x: mx - lw / 2, y: my - lh / 2, w: lw, h: lh, rot };
    }
    // Raute: Ecken liegen an den Seitenmitten des Rahmens
    const mids = [[cx, y0], [x1, cy], [cx, y1], [x0, cy]];
    if (mids.every(m => V.some(v => dist(v[0], v[1], m[0], m[1]) < diag * 0.14))) return { k: 'diamond', x: x0, y: y0, w, h, rot: 0 };
    return poly();
  }
  if (err < 0.22) {
    if (near(w, h)) { const s = (w + h) / 2; return { k: 'ellipse', x: cx - s / 2, y: cy - s / 2, w: s, h: s, rot: 0 }; }
    return { k: 'ellipse', x: x0, y: y0, w, h, rot: 0 };
  }
  return null;
}

// Wegkritzeln: kräftiges Hin-und-Her in x-Richtung
export function isScribble(p) {
  const n = p.length / 3;
  if (n < 12) return false;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, len = 0;
  for (let i = 0; i < n; i++) {
    const x = p[i * 3], y = p[i * 3 + 1];
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    if (i) len += dist(x, y, p[i * 3 - 3], p[i * 3 - 2]);
  }
  const w = x1 - x0, h = y1 - y0;
  if (w < 24) return false;
  const th = w * 0.35;
  let dir = 0, ext = p[0], rev = 0;
  for (let i = 1; i < n; i++) {
    const x = p[i * 3];
    if (dir === 0) { if (Math.abs(x - ext) > th) { dir = Math.sign(x - ext); ext = x; } continue; }
    if ((x - ext) * dir > 0) ext = x;
    else if (Math.abs(x - ext) > th) { rev++; dir = -dir; ext = x; }
  }
  return rev >= 4 && len > w * 3 && h < w * 1.6;
}
