// Papiervorlagen, Whiteboard-Hintergründe, Whiteboard-Vorlagen und mitgelieferte Elemente.
import { uid } from './util.js';
import { imageNow } from './store.js';

export const PAPER_COLORS = { white: '#ffffff', cream: '#fbf5e6', yellow: '#fff6c9', gray: '#efefed', blue: '#edf3fb', dark: '#232427' };
export const PAPER_NAMES = { white: 'Weiß', cream: 'Creme', yellow: 'Gelb', gray: 'Grau', blue: 'Blau', dark: 'Dunkel' };
export const TEMPLATES = {
  blank: 'Blanko', lined: 'Liniert', narrow: 'Eng liniert', grid: 'Kariert', smallgrid: 'Fein kariert', dots: 'Punktiert',
  cornell: 'Cornell', todo: 'To-do', week: 'Wochenplan', music: 'Notenlinien',
};
export const SIZE_NAMES = { a4p: 'A4 hoch', a4l: 'A4 quer', sq: 'Quadrat' };
export const isDarkPaper = page => page.color === 'dark';

export function drawPaper(ctx, page, z = 1) {
  const { w, h } = page;
  const dark = isDarkPaper(page);
  ctx.fillStyle = PAPER_COLORS[page.color] || '#fff';
  ctx.fillRect(0, 0, w, h);
  if (page.bg) {
    const img = imageNow(page.bg, drawPaper.onLoad);
    if (img) ctx.drawImage(img, 0, 0, w, h);
  }
  const line = dark ? 'rgba(255,255,255,.17)' : '#c7d4e8';
  const grid = dark ? 'rgba(255,255,255,.12)' : '#dbe1ea';
  const dot = dark ? 'rgba(255,255,255,.3)' : '#a6b0be';
  const margin = dark ? 'rgba(255,140,130,.45)' : '#efa79e';
  const lw = Math.max(1, 1.2 / z) ;
  ctx.lineWidth = Math.min(2, lw);
  const hl = (y, x0 = 0, x1 = w) => { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); };
  const vl = (x, y0 = 0, y1 = h) => { ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke(); };
  switch (page.tpl) {
    case 'lined': ctx.strokeStyle = line; for (let y = 140; y < h - 40; y += 50) hl(y); ctx.strokeStyle = margin; vl(w * 0.1); break;
    case 'narrow': ctx.strokeStyle = line; for (let y = 110; y < h - 30; y += 36) hl(y); ctx.strokeStyle = margin; vl(w * 0.09); break;
    case 'grid': ctx.strokeStyle = grid; for (let x = 40; x < w; x += 40) vl(x); for (let y = 40; y < h; y += 40) hl(y); break;
    case 'smallgrid':
      for (let x = 25, i = 1; x < w; x += 25, i++) { ctx.strokeStyle = i % 4 ? grid : line; vl(x); }
      for (let y = 25, i = 1; y < h; y += 25, i++) { ctx.strokeStyle = i % 4 ? grid : line; hl(y); }
      break;
    case 'dots': ctx.fillStyle = dot; for (let x = 40; x < w; x += 40) for (let y = 40; y < h; y += 40) { ctx.beginPath(); ctx.arc(x, y, 2.4, 0, 7); ctx.fill(); } break;
    case 'cornell': {
      const top = h * 0.12, bot = h * 0.8, cue = w * 0.3;
      ctx.strokeStyle = line;
      for (let y = top + 45; y < bot - 10; y += 45) hl(y, cue, w);
      ctx.strokeStyle = dark ? 'rgba(255,255,255,.35)' : '#8fa6c8';
      ctx.lineWidth = 2.5; hl(top); hl(bot); vl(cue, top, bot);
      labels(ctx, dark, [['Stichworte', 20, top + 30], ['Notizen', cue + 20, top + 30], ['Zusammenfassung', 20, bot + 30]]);
      break;
    }
    case 'todo': {
      ctx.strokeStyle = line;
      for (let y = 160; y < h - 50; y += 60) { hl(y, 70, w - 50); ctx.strokeRect(70, y - 38, 28, 28); }
      labels(ctx, dark, [['To-do', 70, 80]], 34);
      break;
    }
    case 'week': {
      const days = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag', 'Notizen'];
      const top = 130, cw = (w - 120) / 2, ch = (h - top - 60) / 4;
      ctx.strokeStyle = grid; ctx.lineWidth = 2;
      days.forEach((d, i) => { const x = 50 + (i % 2) * (cw + 20), y = top + Math.floor(i / 2) * ch; ctx.strokeRect(x, y, cw, ch - 16); });
      labels(ctx, dark, [['Woche', 50, 80]].concat(days.map((d, i) => [d, 66 + (i % 2) * (cw + 20), top + Math.floor(i / 2) * ch + 34])), 0);
      break;
    }
    case 'music': {
      ctx.strokeStyle = dark ? 'rgba(255,255,255,.35)' : '#9aa3b0';
      for (let y = 120; y + 56 < h - 40; y += 120) for (let k = 0; k < 5; k++) hl(y + k * 14, 60, w - 60);
      break;
    }
  }
}
function labels(ctx, dark, list, big = 0) {
  ctx.fillStyle = dark ? 'rgba(255,255,255,.5)' : '#7d8899';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  list.forEach(([t, x, y], i) => { ctx.font = `600 ${i === 0 && big ? big : 22}px Figtree, system-ui, sans-serif`; ctx.fillText(t, x, y); });
}

// ---------- Whiteboard-Hintergrund (bildschirmfest, passt sich dem Zoom an) ----------
export const BOARD_BG = { dots: 'Punkte', grid: 'Raster', lines: 'Linien', blank: 'Leer' };
export function drawBoardBg(ctx, cam, vw, vh, kind, dark) {
  ctx.fillStyle = dark ? '#1c1d20' : '#fbfbf9';
  ctx.fillRect(0, 0, vw, vh);
  if (kind === 'blank') return;
  const z = cam.z;
  let s = 24;
  while (s * z < 14) s *= 4;
  while (s * z > 56) s /= 4;
  const t = Math.min(1, Math.max(0, (s * z - 14) / 30));
  const base = dark ? '255,255,255' : '40,50,70';
  const layer = (step, alpha) => {
    if (alpha <= 0.02) return;
    const x0 = Math.floor(cam.x / step) * step, y0 = Math.floor(cam.y / step) * step;
    const x1 = cam.x + vw / z, y1 = cam.y + vh / z;
    if (kind === 'dots') {
      ctx.fillStyle = `rgba(${base},${0.28 * alpha})`;
      const r = 1.4;
      for (let x = x0; x <= x1; x += step) {
        const sx = (x - cam.x) * z;
        for (let y = y0; y <= y1; y += step) ctx.fillRect(sx - r, (y - cam.y) * z - r, r * 2, r * 2);
      }
    } else {
      ctx.strokeStyle = `rgba(${base},${0.1 * alpha})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (kind === 'grid') for (let x = x0; x <= x1; x += step) { const sx = Math.round((x - cam.x) * z) + 0.5; ctx.moveTo(sx, 0); ctx.lineTo(sx, vh); }
      for (let y = y0; y <= y1; y += step) { const sy = Math.round((y - cam.y) * z) + 0.5; ctx.moveTo(0, sy); ctx.lineTo(vw, sy); }
      ctx.stroke();
    }
  };
  layer(s * 4, 1);
  layer(s, t);
}

// ---------- Bausteine für Vorlagen ----------
const shape = (k, x, y, w, h, o = {}) => ({ id: uid(), t: 'shape', k, x, y, w, h, rot: 0, sc: o.sc ?? '#1d1d1f', fc: o.fc ?? 'none', sw: o.sw ?? 3, v: o.v || '', s: o.s || 26, lc: o.lc, b: o.b, dash: o.dash });
const sticky = (x, y, v, bg = '#fff3a6', w = 200, h = 200) => ({ id: uid(), t: 'sticky', x, y, w, h, rot: 0, bg, v, s: 30 });
const text = (x, y, v, s = 32, o = {}) => ({ id: uid(), t: 'text', x, y, w: o.w || 600, s, c: o.c || '#1d1d1f', v, f: o.f || 'sans', b: o.b ?? true, al: o.al });
const conn = (a, b, o = {}) => ({ id: uid(), t: 'line', a: { id: a.id, u: o.au ?? 0.5, v: o.av ?? 0.5, x: 0, y: 0 }, b: { id: b.id, u: o.bu ?? 0.5, v: o.bv ?? 0.5, x: 0, y: 0 }, route: o.route || 'curved', c: o.c || '#1d1d1f', w: 3, ah: 0, bh: o.head ?? 1 });
const ink = (pts, c, w = 4, style = 'ball') => ({ id: uid(), t: 'ink', k: 'pen', style, c, w, sp: false, p: pts.flatMap(([x, y]) => [x, y, 0.55]) });

export const STICKY_COLORS = ['#fff3a6', '#ffd1dc', '#c8f0d0', '#cfe6ff', '#ffdcb5', '#e2d6ff'];

export const BOARD_TEMPLATES = {
  blank: { name: 'Leer', make: () => [] },
  mindmap: {
    name: 'Mindmap',
    make: () => {
      const c = shape('ellipse', -170, -90, 340, 180, { fc: '#dce5ff', sc: '#2f5bea', v: 'Zentrales Thema', s: 34, b: true });
      const items = [c];
      const ideas = [['Idee 1', -620, -330], ['Idee 2', 300, -330], ['Idee 3', 380, -60], ['Idee 4', 300, 220], ['Idee 5', -620, 220], ['Idee 6', -700, -60]];
      const cols = ['#fff3a6', '#c8f0d0', '#cfe6ff', '#ffd1dc', '#ffdcb5', '#e2d6ff'];
      ideas.forEach(([v, x, y], i) => {
        const n = shape('rrect', x, y, 260, 110, { fc: cols[i], sc: '#1d1d1f', sw: 2.5, v, s: 28 });
        items.push(n, conn(c, n, { au: x < 0 ? 0 : 1, av: 0.5, bu: x < 0 ? 1 : 0, bv: 0.5, head: 0 }));
      });
      return items;
    },
  },
  kanban: {
    name: 'Kanban',
    make: () => {
      const cols = [['Offen', '#fff3a6'], ['In Arbeit', '#cfe6ff'], ['Erledigt', '#c8f0d0']];
      const items = [text(-620, -460, 'Projektboard', 52)];
      cols.forEach(([n, col], i) => {
        const x = -620 + i * 430;
        items.push(shape('rrect', x, -360, 400, 820, { fc: '#f1f1ee', sc: '#d6d6d2', sw: 2 }));
        items.push(text(x + 24, -340, n, 32, { w: 350 }));
        for (let k = 0; k < (i === 0 ? 3 : i === 1 ? 2 : 1); k++) items.push(sticky(x + 100, -270 + k * 230, ['Aufgabe beschreiben', 'Nächster Schritt', 'Ideen sammeln'][k], col));
      });
      return items;
    },
  },
  swot: {
    name: 'SWOT',
    make: () => {
      const q = [['Stärken', '#c8f0d0', -520, -440], ['Schwächen', '#ffd1dc', 20, -440], ['Chancen', '#cfe6ff', -520, 40], ['Risiken', '#ffdcb5', 20, 40]];
      const items = [text(-520, -560, 'SWOT-Analyse', 52)];
      q.forEach(([n, col, x, y]) => {
        items.push(shape('rect', x, y, 500, 440, { fc: col, sc: 'none', sw: 0 }));
        items.push(text(x + 28, y + 24, n, 36, { w: 440 }));
      });
      return items;
    },
  },
  meeting: {
    name: 'Meeting-Notizen',
    make: () => {
      const items = [text(-560, -520, 'Meeting-Notizen', 52), text(-560, -450, new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), 26, { b: false, c: '#6b6b70' })];
      [['Agenda', -560], ['Notizen', -160], ['Aufgaben', 240]].forEach(([n, x]) => {
        items.push(shape('rrect', x, -380, 380, 760, { fc: 'none', sc: '#c9c9c4', sw: 2 }));
        items.push(text(x + 24, -360, n, 32, { w: 330 }));
      });
      items.push(sticky(-520, -290, 'Punkt 1', '#fff3a6', 300, 150), sticky(-520, -120, 'Punkt 2', '#fff3a6', 300, 150), sticky(280, -290, 'Wer macht was bis wann?', '#ffd1dc', 300, 150));
      return items;
    },
  },
  retro: {
    name: 'Retrospektive',
    make: () => {
      const items = [text(-620, -460, 'Retrospektive', 52)];
      [['Lief gut', '#c8f0d0'], ['Verbessern', '#ffd1dc'], ['Maßnahmen', '#cfe6ff']].forEach(([n, col], i) => {
        const x = -620 + i * 430;
        items.push(shape('rrect', x, -370, 400, 760, { fc: 'none', sc: col, sw: 6 }));
        items.push(text(x + 24, -350, n, 34, { w: 350 }));
        items.push(sticky(x + 100, -270, '', col), sticky(x + 100, -40, '', col));
      });
      return items;
    },
  },
  flow: {
    name: 'Flussdiagramm',
    make: () => {
      const s = shape('ellipse', -130, -520, 260, 110, { fc: '#c8f0d0', sc: '#1f8a5b', v: 'Start', s: 30, b: true });
      const a = shape('rect', -150, -330, 300, 130, { fc: '#ffffff', v: 'Schritt', s: 30 });
      const d = shape('diamond', -170, -130, 340, 220, { fc: '#fff3a6', v: 'Entscheidung?', s: 28 });
      const y = shape('rect', -560, 200, 300, 130, { fc: '#ffffff', v: 'Ja: Aktion', s: 28 });
      const n = shape('rect', 260, 200, 300, 130, { fc: '#ffffff', v: 'Nein: Alternative', s: 28 });
      const e = shape('ellipse', -130, 440, 260, 110, { fc: '#ffd1dc', sc: '#e0462f', v: 'Ende', s: 30, b: true });
      return [s, a, d, y, n, e,
        conn(s, a, { au: 0.5, av: 1, bu: 0.5, bv: 0, route: 'straight' }), conn(a, d, { au: 0.5, av: 1, bu: 0.5, bv: 0, route: 'straight' }),
        conn(d, y, { au: 0, av: 0.5, bu: 0.5, bv: 0, route: 'elbow' }), conn(d, n, { au: 1, av: 0.5, bu: 0.5, bv: 0, route: 'elbow' }),
        conn(y, e, { au: 0.5, av: 1, bu: 0, bv: 0.5, route: 'elbow' }), conn(n, e, { au: 0.5, av: 1, bu: 1, bv: 0.5, route: 'elbow' })];
    },
  },
};

// Mitgelieferte Elemente (Sticker aus Vektorobjekten)
export const BUILTIN_ELEMENTS = [
  { id: 'b-check', name: 'Häkchen', items: () => [ink([[0, 40], [10, 52], [22, 66], [36, 48], [56, 22], [78, 0]], '#1f8a5b', 6)] },
  { id: 'b-cross', name: 'Kreuz', items: () => [ink([[0, 0], [30, 30], [60, 60]], '#e0462f', 6), ink([[60, 0], [30, 30], [0, 60]], '#e0462f', 6)] },
  { id: 'b-star', name: 'Stern', items: () => [shape('star', 0, 0, 110, 105, { fc: '#ffd43b', sc: '#e8a400', sw: 3 })] },
  { id: 'b-heart', name: 'Herz', items: () => [ink(Array.from({ length: 49 }, (_, i) => { const t = (i / 48) * Math.PI * 2; return [50 + 16 * Math.sin(t) ** 3 * 3, 46 - (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * 3]; }), '#e0462f', 5)] },
  { id: 'b-arrow', name: 'Pfeil', items: () => [{ id: uid(), t: 'line', a: { x: 0, y: 30 }, b: { x: 160, y: 30 }, route: 'straight', c: '#1d1d1f', w: 5, ah: 0, bh: 1 }] },
  { id: 'b-important', name: 'Wichtig', items: () => [shape('rrect', 0, 0, 220, 80, { fc: '#e0462f', sc: 'none', sw: 0, v: 'Wichtig!', lc: '#ffffff', s: 34, b: true })] },
  { id: 'b-idea', name: 'Idee', items: () => [shape('ellipse', 0, 0, 200, 120, { fc: '#fff3a6', sc: '#e8a400', v: 'Idee', s: 34, b: true })] },
  { id: 'b-todo', name: 'Checkliste', items: () => [0, 1, 2].flatMap(i => [shape('rrect', 0, i * 60, 36, 36, { sw: 3 }), text(56, i * 60 - 2, ['Erste Aufgabe', 'Zweite Aufgabe', 'Dritte Aufgabe'][i], 28, { b: false, w: 320 })]) },
  { id: 'b-bubble', name: 'Sprechblase', items: () => [shape('rrect', 0, 0, 260, 130, { fc: '#ffffff', v: 'Notiz', s: 30 }), ink([[60, 128], [40, 175], [110, 129]], '#1d1d1f', 3)] },
  { id: 'b-tag', name: 'Frage', items: () => [shape('ellipse', 0, 0, 90, 90, { fc: '#cfe6ff', sc: '#2f5bea', v: '?', s: 48, b: true })] },
];
