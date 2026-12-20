/* util.js — shared helpers: math, randomness, colours, storage and two bitmap fonts (5x7 and 3x5). */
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
  shade(c, k) {
    const [r, g, b] = U.rgb(c);
    return k < 0 ? U.toHex(r * (1 + k), g * (1 + k), b * (1 + k)) : U.toHex(r + (255 - r) * k, g + (255 - g) * k, b + (255 - b) * k);
  },
  mix(a, b, t) { const A = U.rgb(a), B = U.rgb(b); return U.toHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t); },
  rgba(c, a) { const [r, g, b] = U.rgb(c); return `rgba(${r},${g},${b},${a})`; },
  canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; },
};

const Store = {
  get(k, d = null) { try { const v = localStorage.getItem('avdd:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('avdd:' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
};

/* Bitmap fonts. Text is drawn once per (string, style) to a small canvas and cached, so it stays crisp on the low-res screen. */
const FONT = (() => {
  // 5x7: seven rows, bit 4 is the leftmost pixel
  const B = {
    A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [28, 18, 17, 17, 17, 18, 28],
    E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
    I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
    M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
    Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
    U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17],
    Y: [17, 17, 17, 10, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
    0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31], 3: [31, 2, 4, 2, 1, 17, 14],
    4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8],
    8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12],
    ' ': [0, 0, 0, 0, 0, 0, 0], '.': [0, 0, 0, 0, 0, 12, 12], ',': [0, 0, 0, 0, 12, 4, 8], '!': [4, 4, 4, 4, 4, 0, 4],
    '?': [14, 17, 1, 2, 4, 0, 4], ':': [0, 12, 12, 0, 12, 12, 0], ';': [0, 12, 12, 0, 12, 4, 8], "'": [4, 4, 8, 0, 0, 0, 0],
    '"': [10, 10, 0, 0, 0, 0, 0], '-': [0, 0, 0, 14, 0, 0, 0], '+': [0, 4, 4, 31, 4, 4, 0], '/': [1, 1, 2, 4, 8, 16, 16],
    '(': [2, 4, 8, 8, 8, 4, 2], ')': [8, 4, 2, 2, 2, 4, 8], '%': [24, 25, 2, 4, 8, 19, 3], '&': [12, 18, 20, 8, 21, 18, 13],
    '#': [10, 10, 31, 10, 31, 10, 10], '*': [0, 4, 21, 14, 21, 4, 0], '=': [0, 0, 31, 0, 31, 0, 0], '<': [2, 4, 8, 16, 8, 4, 2],
    '>': [8, 4, 2, 1, 2, 4, 8], '_': [0, 0, 0, 0, 0, 0, 31], '[': [14, 8, 8, 8, 8, 8, 14], ']': [14, 2, 2, 2, 2, 2, 14],
    '↑': [4, 14, 21, 4, 4, 4, 4], '↓': [4, 4, 4, 4, 21, 14, 4], '←': [0, 4, 8, 31, 8, 4, 0], '→': [0, 4, 2, 31, 2, 4, 0],
    '♥': [0, 10, 31, 31, 14, 4, 0], '★': [4, 4, 31, 14, 14, 27, 17], '·': [0, 0, 0, 4, 0, 0, 0], '…': [0, 0, 0, 0, 0, 0, 21],
    '|': [4, 4, 4, 4, 4, 4, 4], '█': [31, 31, 31, 31, 31, 31, 31], '▼': [0, 0, 31, 14, 4, 0, 0], '▲': [0, 0, 4, 14, 31, 0, 0],
  };
  // 3x5: fifteen bits, row by row
  const S = {
    0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001',
    5: '111100111001111', 6: '111100111101111', 7: '111001001001001', 8: '111101111101111', 9: '111101111001111',
    A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
    F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
    K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
    P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
    U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
    Z: '111001010100111', ' ': '000000000000000', '-': '000000111000000', '.': '000000000000010', '!': '010010010000010',
    "'": '010010000000000', ':': '000010000010000', '+': '000010111010000', '/': '001001010100100', '?': '111001011000010',
    '%': '101001010100101', 'x': '000101010101000', '♥': '000101111111010', ',': '000000000010100', '★': '010111010101000',
    '"': '101101000000000', '(': '010100100100010', ')': '010001001001010', '<': '001010100010001', '>': '100010001010100',
    '=': '000111000111000', ';': '000010000010100', '·': '000000010000000', '↑': '010111010010010', '↓': '010010010111010',
    '←': '001011111011001', '→': '100110111110100', '|': '010010010010010', '█': '111111111111111', '▼': '000111010000000', '#': '101111101111101', '&': '010101010101011', '[': '110100100100110', ']': '011001001001011',
  };
  const cache = new Map();
  function width(str, s = 1, small = false) {
    str = String(str); return str.length ? str.length * (small ? 4 : 6) * s - s : 0;
  }
  function glyphRows(ch, small) {
    if (small) { const g = S[ch] || S[ch.toUpperCase()] || S[' ']; return g; }
    return B[ch] || B[ch.toUpperCase()] || B['?'];
  }
  function render(str, color, s, small, shadow, outline) {
    const gw = small ? 3 : 5, gh = small ? 5 : 7, adv = small ? 4 : 6;
    const pad = outline ? s : 0, sh = shadow ? s : 0;
    const cw = Math.max(1, width(str, s, small) + pad * 2 + sh), chh = gh * s + pad * 2 + sh;
    const c = U.canvas(cw, chh), x = c.getContext('2d');
    const plot = (col, ox, oy) => {
      x.fillStyle = col;
      let cx = pad + ox;
      for (const ch of str) {
        const g = glyphRows(ch, small);
        for (let r = 0; r < gh; r++) for (let q = 0; q < gw; q++) {
          const on = small ? g[r * 3 + q] === '1' : (g[r] >> (4 - q)) & 1;
          if (on) x.fillRect(cx + q * s, pad + oy + r * s, s, s);
        }
        cx += adv * s;
      }
    };
    if (outline) for (const [ox, oy] of [[-s, 0], [s, 0], [0, -s], [0, s], [-s, -s], [s, s], [-s, s], [s, -s]]) plot(outline, ox, oy);
    if (shadow) plot(shadow, s, s);
    plot(color, 0, 0);
    return c;
  }
  /* opt: c colour, s scale, a align, sh shadow colour, ol outline colour, small 3x5 font. Returns the drawn width. */
  function draw(ctx, str, x, y, opt = {}) {
    str = String(str);
    if (!str.length) return 0;
    const s = opt.s || 1, small = !!opt.small, col = opt.c || '#fff', a = opt.a || 'left';
    const key = str + '|' + col + '|' + s + '|' + (small ? 1 : 0) + '|' + (opt.sh || '') + '|' + (opt.ol || '');
    let img = cache.get(key);
    if (!img) { if (cache.size > 900) cache.clear(); img = render(str, col, s, small, opt.sh, opt.ol); cache.set(key, img); }
    const w = width(str, s, small), pad = opt.ol ? s : 0;
    let dx = a === 'center' ? x - w / 2 : a === 'right' ? x - w : x;
    ctx.drawImage(img, Math.round(dx - pad), Math.round(y - pad));
    return w;
  }
  /* word-wrap to a pixel width */
  function wrap(str, maxW, s = 1, small = false) {
    const words = String(str).split(' '), lines = []; let cur = '';
    for (const wd of words) {
      const t = cur ? cur + ' ' + wd : wd;
      if (width(t, s, small) > maxW && cur) { lines.push(cur); cur = wd; } else cur = t;
    }
    if (cur) lines.push(cur);
    return lines;
  }
  return { draw, width, wrap };
})();
