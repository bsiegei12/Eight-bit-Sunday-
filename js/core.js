/* core.js — small shared helpers: math, randomness, a 3x5 pixel font, chiptune sound. */
'use strict';

const U = {
  clamp: (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp: (a, b, t) => a + (b - a) * t,
  dist: (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by),
  rnd: (a, b) => a + Math.random() * (b - a),
  rint: (a, b) => Math.floor(a + Math.random() * (b - a + 1)),
  chance: p => Math.random() < p,
  gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); },
  pick: arr => arr[Math.floor(Math.random() * arr.length)],
  wpick(items, wfn) {
    let tot = 0; for (const it of items) tot += Math.max(0, wfn(it));
    let r = Math.random() * tot;
    for (const it of items) { r -= Math.max(0, wfn(it)); if (r <= 0) return it; }
    return items[items.length - 1];
  },
  esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  fmtClock(sec) { sec = Math.max(0, Math.ceil(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); },
  ht: inches => inches ? Math.floor(inches / 12) + "'" + (inches % 12) + '"' : '—',
  initial: p => (p.fn ? p.fn[0] + '. ' : '') + p.ln,
  hexA(hex, a) {
    const h = (hex || '#888888').replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  },
  lum(hex) {
    const h = (hex || '#888888').replace('#', ''); const n = parseInt(h, 16);
    const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  },
  store: {
    get(k) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* storage unavailable */ } },
  },
};

/* 3x5 bitmap font, drawn with fillRect so it stays crisp on the low-res canvas. */
const PIX = (() => {
  const G = {
    0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001',
    5: '111100111001111', 6: '111100111101111', 7: '111001001001001', 8: '111101111101111', 9: '111101111001111',
    A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
    F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
    K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
    P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
    U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
    Z: '111001010100111', ' ': '000000000000000', '-': '000000111000000', '.': '000000000000010', '!': '010010010000010',
    "'": '010010000000000', ':': '000010000010000', '+': '000010111010000', '<': '001010100010001', '>': '100010001010100',
    '/': '001001010100100', '?': '111001011000010', '&': '010101010101011',
  };
  function width(str, s = 1) { return str.length * 4 * s - s; }
  function draw(ctx, str, x, y, s = 1, color = '#fff', align = 'left', shadow = null) {
    str = String(str).toUpperCase();
    let cx = align === 'center' ? x - width(str, s) / 2 : align === 'right' ? x - width(str, s) : x;
    cx = Math.round(cx); y = Math.round(y);
    for (const ch of str) {
      const g = G[ch] || G[' '];
      for (let i = 0; i < 15; i++) {
        if (g[i] === '1') {
          const px = cx + (i % 3) * s, py = y + Math.floor(i / 3) * s;
          if (shadow) { ctx.fillStyle = shadow; ctx.fillRect(px + s, py + s, s, s); }
          ctx.fillStyle = color; ctx.fillRect(px, py, s, s);
        }
      }
      cx += 4 * s;
    }
  }
  return { draw, width };
})();

/* Tiny WebAudio synth. Starts only after a user gesture; silent if audio is refused. */
const SFX = (() => {
  let ctx = null, on = true;
  function ac() {
    if (!on) return null;
    try { if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); } catch (e) { ctx = null; }
    return ctx;
  }
  function tone(f, d, type = 'square', vol = 0.05, delay = 0, slide = 0) {
    const a = ac(); if (!a) return;
    const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + d + 0.02);
  }
  function noise(d, vol = 0.08, delay = 0, hp = 600) {
    const a = ac(); if (!a) return;
    const n = Math.floor(a.sampleRate * d), b = a.createBuffer(1, n, a.sampleRate), dd = b.getChannelData(0);
    for (let i = 0; i < n; i++) dd[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = a.createBufferSource(), g = a.createGain(), f = a.createBiquadFilter();
    f.type = 'highpass'; f.frequency.value = hp; s.buffer = b; g.gain.value = vol;
    s.connect(f).connect(g).connect(a.destination); s.start(a.currentTime + delay);
  }
  return {
    set enabled(v) { on = v; }, get enabled() { return on; },
    unlock: () => ac(),
    hike() { tone(180, 0.07, 'square', 0.05); noise(0.05, 0.05, 0, 1500); },
    throw() { tone(300, 0.25, 'triangle', 0.05, 0, 500); },
    catch() { tone(660, 0.07, 'square', 0.05); tone(990, 0.09, 'square', 0.05, 0.07); },
    hit() { noise(0.18, 0.14, 0, 200); tone(90, 0.12, 'sine', 0.12); },
    juke() { tone(500, 0.08, 'square', 0.04, 0, 300); },
    whistle() { tone(2400, 0.28, 'square', 0.025); tone(2600, 0.18, 'square', 0.02, 0.05); },
    incomplete() { tone(300, 0.18, 'square', 0.04, 0, -150); },
    td() { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, 0.14, 'square', 0.05, i * 0.11)); noise(0.9, 0.05, 0.1, 800); },
    bad() { [392, 330, 262].forEach((f, i) => tone(f, 0.16, 'square', 0.045, i * 0.13)); },
    kick() { noise(0.08, 0.12, 0, 300); tone(140, 0.1, 'sine', 0.1); },
    good() { [784, 988, 1175].forEach((f, i) => tone(f, 0.12, 'square', 0.05, i * 0.1)); },
    click() { tone(880, 0.03, 'square', 0.025); },
  };
})();
