/* util.js — shared helpers: math, randomness, colours, storage, and the text renderer (two web fonts drawn as vectors). */
'use strict';

const W = 480, H = 270, DT = 1 / 60;

const U = {
  clamp: (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp: (a, b, t) => a + (b - a) * t,
  rnd: (a, b) => a + Math.random() * (b - a),
  rint: (a, b) => Math.floor(a + Math.random() * (b - a + 1)),
  pick: a => a[Math.floor(Math.random() * a.length)],
  chance: p => Math.random() < p,
  sign: v => (v < 0 ? -1 : 1),
  approach: (v, t, d) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d)),
  shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; },
  overlap: (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y,
  fmtTime(sec) { sec = Math.max(0, Math.ceil(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); },
  _rgb: new Map(),
  rgb(c) {
    let v = U._rgb.get(c);
    if (!v) {
      const h = c.replace('#', ''), n = parseInt(h.length === 3 ? h.split('').map(x => x + x).join('') : h, 16);
      v = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; U._rgb.set(c, v);
    }
    return v;
  },
  toHex: (r, g, b) => '#' + [r, g, b].map(v => U.clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join(''),
  /* k < 0 darkens toward black, k > 0 lightens toward white */
  _sh: new Map(),
  shade(c, k) {
    const key = c + k; let v = U._sh.get(key);
    if (v) return v;
    const [r, g, b] = U.rgb(c);
    v = k < 0 ? U.toHex(r * (1 + k), g * (1 + k), b * (1 + k)) : U.toHex(r + (255 - r) * k, g + (255 - g) * k, b + (255 - b) * k);
    if (U._sh.size > 4000) U._sh.clear();
    U._sh.set(key, v); return v;
  },
  mix(a, b, t) { const A = U.rgb(a), B = U.rgb(b); return U.toHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t); },
  rgba(c, a) { const [r, g, b] = U.rgb(c); return `rgba(${r},${g},${b},${a})`; },
  canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; },
  /* a repeatable random sequence for things that must look the same every frame */
  seeded(s) { s = ((Math.floor(s) % 2147483646) + 2147483646) % 2147483646 + 1; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; },
  ease: t => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t)),
};

const Store = {
  get(k, d = null) { try { const v = localStorage.getItem('avdd:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('avdd:' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
};

/* Text, drawn as vectors in two web fonts (with system fallbacks). Sizes keep the old layout numbers: at scale s a
   normal line has capitals 7*s units tall, a small line 5*s. Lines of scale 2 and up use the display face. */
const FONT = (() => {
  const UI = '"Barlow Condensed", "Arial Narrow", "Roboto Condensed", "Helvetica Neue", Arial, sans-serif';
  const DISP = '"Bebas Neue", "Oswald", Impact, "Arial Narrow", sans-serif';
  const mc = document.createElement('canvas').getContext('2d');
  const caps = { ui: 0.7, disp: 0.7 };
  const widths = new Map();
  function measureCaps() {
    for (const [k, fam, w] of [['ui', UI, 700], ['disp', DISP, 400]]) {
      mc.font = w + ' 100px ' + fam;
      const m = mc.measureText('H');
      if (m && m.actualBoundingBoxAscent > 10) caps[k] = m.actualBoundingBoxAscent / 100;
    }
    widths.clear();
  }
  measureCaps();
  try {
    if (document.fonts) {
      Promise.all(['700 20px "Barlow Condensed"', '600 20px "Barlow Condensed"', '400 20px "Bebas Neue"'].map(f => document.fonts.load(f))).then(measureCaps, () => {});
      document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', measureCaps);
    }
  } catch (e) { /* fonts API missing: fallbacks are fine */ }

  function spec(s, small, disp, wt) {
    const cap = (small ? 5 : 7) * s, size = cap / (disp ? caps.disp : caps.ui);
    const weight = disp ? 400 : wt || (small ? 600 : 700);
    return { cap, size, font: weight + ' ' + size.toFixed(2) + 'px ' + (disp ? DISP : UI) };
  }
  const isDisp = (o, s, small) => (o.disp !== undefined ? !!o.disp : !small && s >= 2);
  function width(str, s = 1, small = false, disp) {
    str = String(str); if (!str.length) return 0;
    if (disp === undefined) disp = !small && s >= 2;
    const sp = spec(s, small, disp), key = sp.font + '|' + str;
    let w = widths.get(key);
    if (w === undefined) { mc.font = sp.font; w = mc.measureText(str).width; if (widths.size > 3000) widths.clear(); widths.set(key, w); }
    return w;
  }
  /* opt: c colour (or a CanvasGradient), s scale, a align, sh shadow colour, ol outline colour, small, disp (force the
     display face on or off), wt font weight. y is the top of the capitals. Returns the drawn width. */
  function draw(ctx, str, x, y, opt = {}) {
    str = String(str);
    if (!str.length) return 0;
    const s = opt.s || 1, small = !!opt.small, disp = isDisp(opt, s, small), sp = spec(s, small, disp, opt.wt);
    ctx.font = sp.font; ctx.textAlign = opt.a || 'left'; ctx.textBaseline = 'alphabetic';
    const by = y + sp.cap;
    if (opt.ol) { ctx.lineJoin = 'round'; ctx.miterLimit = 2; ctx.lineWidth = Math.max(0.5, sp.size * (disp ? 0.15 : 0.2)); ctx.strokeStyle = opt.ol; ctx.strokeText(str, x, by); }
    if (opt.sh) { ctx.fillStyle = opt.sh; ctx.fillText(str, x + sp.size * 0.05, by + sp.size * 0.07); }
    ctx.fillStyle = opt.c || '#fff'; ctx.fillText(str, x, by);
    return width(str, s, small, disp);
  }
  /* word-wrap to a width in screen units */
  function wrap(str, maxW, s = 1, small = false) {
    const words = String(str).split(' '), lines = []; let cur = '';
    for (const wd of words) {
      const t = cur ? cur + ' ' + wd : wd;
      if (width(t, s, small) > maxW && cur) { lines.push(cur); cur = wd; } else cur = t;
    }
    if (cur) lines.push(cur);
    return lines;
  }
  return { draw, width, wrap, spec, UI, DISP };
})();
