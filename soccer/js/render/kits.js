// kits.js - paints the clothes: one texture sheet per kit (shirt, shorts, socks, gloves) shared by the whole team, and a
// small name-and-number sheet per player. Patterns are plain geometry in club colours; crests are original marks.
import * as THREE from '../../vendor/three.module.min.js';
import { hashString } from '../core/math.js';

export const FONT = 'Archivo, "Arial Narrow", "Roboto Condensed", Arial, sans-serif';

export function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** Fill a rectangle with a club pattern. `body` = torso (front or back), otherwise a sleeve. kit.c is an optional third colour. */
export function paintPattern(g, kit, x, y, w, h, body = true) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = kit.a; g.fillRect(x, y, w, h); g.fillStyle = kit.b;
  const p = kit.pattern, c = kit.c || kit.b;
  if (p === 'stripes') { const n = body ? 5 : 3, s = w / (n * 2); for (let i = 0; i < n; i++) g.fillRect(x + s * (i * 2 + 0.5), y, s, h); }
  else if (p === 'thin') { const n = body ? 9 : 5, s = w / n; for (let i = 0; i < n; i++) g.fillRect(x + s * (i + 0.36), y, s * 0.28, h); }
  else if (p === 'pin') { const n = body ? 13 : 7, s = w / n; for (let i = 0; i < n; i++) g.fillRect(x + s * (i + 0.45), y, Math.max(1, s * 0.09), h); }
  else if (p === 'hoops') { const n = body ? 4 : 2, s = h / (n * 2); for (let i = 0; i < n; i++) g.fillRect(x, y + s * (i * 2 + 0.9), w, s); }
  else if (p === 'halves') { if (body) g.fillRect(x + w / 2, y, w / 2, h); else if (kit.side) g.fillRect(x, y, w, h); }
  else if (p === 'quarters') { if (body) { g.fillRect(x + w / 2, y, w / 2, h / 2); g.fillRect(x, y + h / 2, w / 2, h / 2); } }
  else if (p === 'sash') { if (body) { g.beginPath(); g.moveTo(x + w * 0.02, y + h * 0.08); g.lineTo(x + w * 0.27, y); g.lineTo(x + w * 0.98, y + h * 0.86); g.lineTo(x + w * 0.74, y + h); g.closePath(); g.fill(); } }
  else if (p === 'sleeves') { if (!body) g.fillRect(x, y, w, h); }
  else if (p === 'band') { if (body) { g.fillStyle = c; g.fillRect(x, y + h * 0.29, w, h * 0.25); g.fillStyle = kit.b; g.fillRect(x, y + h * 0.31, w, h * 0.21); } }
  else if (p === 'centre') { if (body) { g.fillStyle = c; g.fillRect(x + w * 0.35, y, w * 0.3, h); g.fillStyle = kit.b; g.fillRect(x + w * 0.38, y, w * 0.24, h); } }
  else if (p === 'check') { const n = body ? 6 : 4, s = w / n; for (let i = 0; i < n; i++) for (let j = 0; j * s < h; j++) if ((i + j) & 1) g.fillRect(x + i * s, y + j * s, s + 0.5, s + 0.5); }
  else if (p === 'cross') { if (body) { g.fillRect(x + w * 0.44, y, w * 0.12, h); g.fillRect(x, y + h * 0.3, w, h * 0.12); } }
  else if (p === 'diagonal') { if (body) { g.beginPath(); g.moveTo(x + w, y); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath(); g.fill(); } }
  else if (p === 'yoke') { if (body) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(x + w, y + h * 0.17); g.lineTo(x + w / 2, y + h * 0.27); g.lineTo(x, y + h * 0.17); g.closePath(); g.fill(); } else g.fillRect(x, y, w, h); }
  else if (p === 'fade') { const q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0.25, kit.a); q.addColorStop(1, kit.b); if (body) { g.fillStyle = q; g.fillRect(x, y, w, h); } }
  g.restore();
}
export const PATTERNS = ['plain', 'stripes', 'thin', 'pin', 'hoops', 'halves', 'quarters', 'sash', 'sleeves', 'band', 'centre', 'check', 'cross', 'diagonal', 'yoke', 'fade'];
/** Patterns where numbers need an outline to be read. */
const BUSY = new Set(['stripes', 'thin', 'hoops', 'halves', 'quarters', 'check', 'cross', 'diagonal', 'centre', 'band', 'sash', 'fade']);

/** A simple original crest: shield in club colours with a letter mark. */
export function paintCrest(g, team, cx, cy, s) {
  const k = team.kits[0], v = hashString(team.id) % 3;
  g.save(); g.translate(cx, cy); g.scale(s, s);
  const path = () => {
    g.beginPath();
    if (v === 0) { g.moveTo(-1, -1); g.lineTo(1, -1); g.lineTo(1, 0.25); g.quadraticCurveTo(0.9, 0.95, 0, 1.3); g.quadraticCurveTo(-0.9, 0.95, -1, 0.25); }
    else if (v === 1) g.arc(0, 0.08, 1.08, 0, 7);
    else { g.moveTo(0, -1.2); g.lineTo(1.02, -0.6); g.lineTo(1.02, 0.65); g.lineTo(0, 1.28); g.lineTo(-1.02, 0.65); g.lineTo(-1.02, -0.6); }
    g.closePath();
  };
  path(); g.fillStyle = k.a; g.fill();
  g.save(); path(); g.clip(); g.fillStyle = k.b === k.a ? k.num : k.b; g.fillRect(-1.3, 0.35, 2.6, 0.32); g.restore();
  path(); g.lineWidth = 0.17; g.strokeStyle = k.b === k.a ? k.num : k.b; g.stroke();
  g.fillStyle = k.b === k.a ? k.num : k.b; g.font = `800 1.25px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(team.name[0], 0, -0.22);
  g.restore();
}

const lum = h => { const n = parseInt(h.slice(1), 16); return ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11; };

/** Rectangles on the sheet as fractions: x0, y0, x1, y1. The same numbers are in tools/build_body.py. */
export const SHEET = { torso: [0, 0, 1, .47], sleeveR: [0, .47, .25, .64], sleeveL: [.25, .47, .5, .64], shortR: [.5, .47, .75, .72], shortL: [.75, .47, 1, .72], foreR: [0, .64, .25, .80], foreL: [.25, .64, .5, .80], sock: [.5, .72, .75, .92], boot: [.75, .72, 1, .92], glove: [0, .80, .25, 1], collar: [.25, .80, .5, .86] };
const mix = (a, b, k) => { const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), x = p(a), y = p(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join(''); };

/** Paint a whole kit. o: { team (for the crest), gk, ref, size } */
export function paintKit(kit, { team = null, gk = false, ref = false, size = 1024 } = {}) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), S = size, R = n => { const [x0, y0, x1, y1] = SHEET[n]; return [x0 * S, y0 * S, (x1 - x0) * S, (y1 - y0) * S]; }, fill = (n, col) => { g.fillStyle = col; g.fillRect(...R(n)); }, band = (n, v0, v1, col) => { const [x, y, w, h] = R(n); g.fillStyle = col; g.fillRect(x, y + v0 * h, w, (v1 - v0) * h); }, post = (n, u0, u1, col, v0 = 0, v1 = 1) => { const [x, y, w, h] = R(n); g.fillStyle = col; g.fillRect(x + u0 * w, y + v0 * h, (u1 - u0) * w, (v1 - v0) * h); };
  g.fillStyle = kit.a; g.fillRect(0, 0, S, S);
  const trim = kit.trim || (kit.pattern === 'plain' || kit.pattern === 'sash' || kit.pattern === 'fade' ? kit.b : kit.num), [tx, ty, tw, th] = R('torso');
  paintPattern(g, kit, tx, ty, tw / 2, th); paintPattern(g, kit, tx + tw / 2, ty, tw / 2, th);
  // darker side panels and a hem stitch keep plain shirts from looking like paint
  const dark = h => shade(h, -0.13); if (kit.pattern === 'plain' || kit.pattern === 'sleeves' || kit.pattern === 'sash') { g.globalAlpha = 0.55; for (const u of [0, 0.5, 1]) { g.fillStyle = dark(kit.a); g.fillRect(tx + tw * u - S * 0.017, ty + th * 0.28, S * 0.034, th * 0.72); } g.globalAlpha = 1; }
  g.fillStyle = 'rgba(0,0,0,.10)'; g.fillRect(tx, ty + th * 0.945, tw, S * 0.0016); g.fillStyle = trim; g.globalAlpha = 0.9; for (const u of [0.25, 0.75]) g.fillRect(tx + tw * u - 0, ty, 0, 0); g.globalAlpha = 1;
  for (const [n, sd] of [['sleeveR', 0], ['sleeveL', 1]]) { paintPattern(g, { ...kit, side: sd }, ...R(n), false); band(n, 0.90, 1, trim); g.fillStyle = 'rgba(0,0,0,.12)'; const [x, y, w, h] = R(n); g.fillRect(x, y + h * 0.895, w, S * 0.0014); }
  for (const [n, sd] of [['foreR', 0], ['foreL', 1]]) { paintPattern(g, { ...kit, side: sd, pattern: kit.pattern === 'sleeves' || kit.pattern === 'yoke' || kit.pattern === 'halves' ? kit.pattern : 'plain' }, ...R(n), false); band(n, 0.93, 1, trim); }
  fill('collar', kit.collar || trim);
  // shorts: a side stripe on the outer seams (u = 0 on the right leg, u = .5 on the left) and a hem line
  const st = kit.shorts === kit.a ? trim === kit.shorts ? kit.num : trim : kit.a; for (const n of ['shortR', 'shortL']) { fill(n, kit.shorts); band(n, 0.955, 1, mix(kit.shorts, st, 0.85)); } post('shortR', 0, 0.035, st, 0.18); post('shortR', 0.965, 1, st, 0.18); post('shortL', 0.465, 0.535, st, 0.18);
  const sk = kit.sockTrim || (kit.socks === kit.a ? (kit.b === kit.a ? kit.num : kit.b) : kit.a); fill('sock', kit.socks); band('sock', 0.03, 0.075, sk); band('sock', 0.10, 0.125, sk);
  fill('boot', '#808080'); fill('glove', gk ? '#f4f5f0' : kit.a);
  if (gk) { band('glove', 0, 0.22, kit.b); band('glove', 0.22, 0.27, kit.a); g.globalAlpha = 0.5; band('glove', 0.42, 0.7, kit.a); g.globalAlpha = 1; }
  if (team && !ref) paintCrest(g, team, tx + tw * 0.332, ty + th * 0.30, S * 0.0165); else if (ref) { g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = S * 0.0015; for (const u of [0.17, 0.33]) g.strokeRect(tx + tw * u - S * 0.024, ty + th * 0.27, S * 0.048, S * 0.055); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** The name and number of one player: red = figures, green = their outline. people.js draws it on the back, chest and shorts. */
export function paintMarks(name, number, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), k = size / 256; g.fillStyle = '#000'; g.fillRect(0, 0, size, size); g.scale(k, k); g.globalCompositeOperation = 'lighter';
  const n = String(number ?? ''), nm = String(name || '').toUpperCase(), put = (style, w) => { if (w) { g.strokeStyle = style; g.lineWidth = w; g.lineJoin = 'round'; } else g.fillStyle = style; };
  const write = (t, y, px, max, w, col) => { g.font = `800 ${px}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; put(col, w); w ? g.strokeText(t, 128, y, max) : g.fillText(t, 128, y, max); };
  const long = Math.min(36, 460 / Math.max(6, nm.length)); write(nm, 42, long, 236, 5, '#00ff00'); write(nm, 42, long, 236, 0, '#ff0000'); write(n, 236, 226, 236, 14, '#00ff00'); write(n, 236, 226, 236, 0, '#ff0000');
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}
/** Colours for name and number on this kit. edge is null when none is needed. */
export function markColors(kit) { const busy = BUSY.has(kit.pattern) || kit.outline; return { num: kit.num, edge: busy ? (kit.outline || (lum(kit.num) > 128 ? '#14161b' : '#f6f4ee')) : null, shorts: lum(kit.shorts) > 128 ? (lum(kit.a) < 110 ? kit.a : '#15171c') : '#f6f4ee' }; }
