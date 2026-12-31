// kits.js - paints each player's texture sheet: shirt pattern, crest, number, name, shorts, socks, skin, face, hair.
import * as THREE from '../../vendor/three.module.min.js';
import { ATLAS } from './rig.js';
import { SKIN } from '../data/teams.js';
import { hashString } from '../core/math.js';

export const FONT = '"Barlow Condensed", "Arial Narrow", "Roboto Condensed", Impact, sans-serif';

export function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** Fill a rectangle with a club pattern. `body` = torso (front and back halves), otherwise a sleeve. */
export function paintPattern(g, kit, x, y, w, h, body = true) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = kit.a; g.fillRect(x, y, w, h); g.fillStyle = kit.b;
  const p = kit.pattern;
  if (p === 'stripes') { const n = body ? 5 : 3, s = w / (n * 2); for (let i = 0; i < n; i++) g.fillRect(x + s * (i * 2 + 0.5), y, s, h); }
  else if (p === 'hoops') { const n = body ? 4 : 2, s = h / (n * 2); for (let i = 0; i < n; i++) g.fillRect(x, y + s * (i * 2 + 0.9), w, s); }
  else if (p === 'halves') { if (body) g.fillRect(x + w / 2, y, w / 2, h); }
  else if (p === 'quarters') { if (body) { g.fillRect(x + w / 2, y, w / 2, h / 2); g.fillRect(x, y + h / 2, w / 2, h / 2); } }
  else if (p === 'sash') { if (body) { g.beginPath(); g.moveTo(x + w * 0.02, y + h * 0.08); g.lineTo(x + w * 0.27, y); g.lineTo(x + w * 0.98, y + h * 0.86); g.lineTo(x + w * 0.74, y + h); g.closePath(); g.fill(); } }
  else if (p === 'sleeves') { if (!body) g.fillRect(x, y, w, h); }
  g.restore();
}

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

const label = (g, txt, x, y, px, col, max, edge) => {
  g.font = `800 ${px}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (edge) { g.lineWidth = px * 0.09; g.lineJoin = 'round'; g.strokeStyle = edge; g.strokeText(txt, x, y, max); }
  g.fillStyle = col; g.fillText(txt, x, y, max);
};

const lum = h => { const n = parseInt(h.slice(1), 16); return ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11; };

export function paintPlayer(canvas, { team, kit, data, gk = false, ref = false }) {
  canvas.width = canvas.height = 512;
  const g = canvas.getContext('2d'), look = data.look, skin = SKIN[look.skin];
  const rect = (r, c) => { g.fillStyle = c; g.fillRect(r[0], r[1], r[2] - r[0], r[3] - r[1]); };
  g.fillStyle = skin; g.fillRect(0, 0, 512, 512);
  // ---- shirt
  const [tx, ty, tx1, ty1] = ATLAS.torso, half = (tx1 - tx) / 2, th = ty1 - ty;
  paintPattern(g, kit, tx, ty, half, th); paintPattern(g, kit, tx + half, ty, half, th);
  for (const r of [ATLAS.sleeveR, ATLAS.sleeveL]) { paintPattern(g, kit, r[0], r[1], r[2] - r[0], r[3] - r[1], false); g.fillStyle = kit.pattern === 'plain' || kit.pattern === 'sash' ? kit.b : kit.num; g.fillRect(r[0], r[3] - 7, r[2] - r[0], 7); }
  g.fillStyle = kit.pattern === 'plain' ? kit.b : kit.num; g.fillRect(tx, ty, tx1 - tx, 9);                    // collar
  // cloth shading: soft folds, darker under the arms
  g.globalCompositeOperation = 'multiply';
  for (const x of [0, 256, 512]) { const s = g.createLinearGradient(x - 40, 0, x + 40, 0); s.addColorStop(0, 'rgba(120,120,130,0)'); s.addColorStop(0.5, 'rgba(120,120,130,.45)'); s.addColorStop(1, 'rgba(120,120,130,0)'); g.fillStyle = s; g.fillRect(x - 40, 0, 80, th); }
  let seed = hashString(data.id || 'x'); const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 26; i++) { const x = rnd() * 512, y = 40 + rnd() * 150, l = 24 + rnd() * 46; g.strokeStyle = `rgba(90,90,110,${0.05 + rnd() * 0.08})`; g.lineWidth = 3 + rnd() * 6; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (rnd() - 0.5) * 24, y + l / 2, x + (rnd() - 0.5) * 30, y + l); g.stroke(); }
  g.globalCompositeOperation = 'source-over';
  if (!ref) {
    const busy = ['stripes', 'hoops', 'halves', 'quarters'].includes(kit.pattern), edge = busy ? (lum(kit.num) > 128 ? '#15171c' : '#f6f4ee') : null;
    label(g, String(data.number), tx + half * 1.5, ty + 104, 104, kit.num, 150, edge);
    label(g, data.last.toUpperCase(), tx + half * 1.5, ty + 42, 25, kit.num, 170, edge);
    label(g, String(data.number), tx + half * 0.5, ty + 122, 34, kit.num, 60, edge);
    paintCrest(g, team, tx + half * 0.68, ty + 64, 12);
  } else { g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(tx + half * 0.68 - 10, 58, 20, 3); }
  // ---- shorts
  for (const r of [ATLAS.pelvis, ATLAS.shortR, ATLAS.shortL]) rect(r, kit.shorts);
  const trim = kit.shorts === kit.a ? kit.b : kit.a;
  g.fillStyle = trim; for (const r of [ATLAS.shortR, ATLAS.shortL]) g.fillRect(r[0], r[3] - 5, r[2] - r[0], 5);
  if (!ref) label(g, String(data.number), ATLAS.shortR[0] + 40, ATLAS.shortR[1] + 34, 22, lum(kit.shorts) > 128 ? '#15171c' : '#f6f4ee', 30);
  g.globalCompositeOperation = 'multiply'; g.fillStyle = 'rgba(110,110,130,.25)'; g.fillRect(256, 200, 256, 14); for (const x of [256, 320, 384, 448]) g.fillRect(x, 240, 10, 60); g.globalCompositeOperation = 'source-over';
  // ---- arms, hands
  const long = look.sleeves === 'long' || gk;
  for (const r of [ATLAS.armR, ATLAS.armL]) { rect(r, long ? (kit.pattern === 'sleeves' ? kit.b : kit.a) : skin); if (long) { g.fillStyle = kit.b; g.fillRect(r[0], r[3] - 8, r[2] - r[0], 8); } }
  rect([382, 380, 512, 512], gk ? '#f2f3ee' : skin);
  if (gk) { g.fillStyle = kit.b; g.fillRect(388, 384, 120, 26); g.fillStyle = kit.a; for (let i = 0; i < 5; i++) g.fillRect(392 + i * 24, 430, 12, 70); }
  // ---- socks and boots
  rect(ATLAS.sock, kit.socks); g.fillStyle = kit.socks === kit.a ? kit.b : kit.a; g.fillRect(ATLAS.sock[0], ATLAS.sock[1], 128, 6); g.fillRect(ATLAS.sock[0], ATLAS.sock[1] + 11, 128, 4);
  rect(ATLAS.boot, look.boots); g.fillStyle = shade(look.boots, lum(look.boots) > 128 ? -0.35 : 0.35); g.fillRect(384, 326, 128, 6); g.fillRect(384, 342, 128, 3); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(384, 300, 128, 6);
  // ---- hair
  rect([256, 380, 382, 512], look.hairColor); for (let i = 0; i < 120; i++) { g.strokeStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},.08)`; g.lineWidth = 1.5; const x = 256 + rnd() * 126; g.beginPath(); g.moveTo(x, 380); g.lineTo(x + (rnd() - 0.5) * 12, 512); g.stroke(); }
  if (look.hair === 7) { g.strokeStyle = skin; g.lineWidth = 2.5; for (let i = 0; i < 10; i++) { g.beginPath(); g.moveTo(262 + i * 12.5, 392); g.lineTo(262 + i * 12.5, 512); g.stroke(); } }
  face(g, look, skin, rnd);
}

function face(g, look, skin, rnd) {
  const [x0, y0, x1, y1] = ATLAS.head, W = x1 - x0, H = y1 - y0, cx = x0 + W / 2;
  const px = az => cx + az / (Math.PI * 2) * W, py = el => y0 + (0.5 - el / Math.PI) * H;
  g.fillStyle = skin; g.fillRect(x0, y0, W, H);
  // warm and cool areas so the head is not one flat colour
  const blob = (az, el, r, c) => { const s = g.createRadialGradient(px(az), py(el), 0, px(az), py(el), r); s.addColorStop(0, c); s.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = s; g.fillRect(px(az) - r, py(el) - r, r * 2, r * 2); };
  const dark = shade(skin, -0.45).replace('rgb', 'rgba').replace(')', ',');
  blob(-0.42, 0.02, 11, dark + '.55)'); blob(0.42, 0.02, 11, dark + '.55)');                    // eye sockets
  blob(-0.5, -0.32, 13, 'rgba(200,70,50,.16)'); blob(0.5, -0.32, 13, 'rgba(200,70,50,.16)');
  blob(0, -0.38, 7, dark + '.5)');                                                              // under the nose
  g.fillStyle = dark + '.25)'; g.fillRect(x0, py(-0.98), W, H);                                   // under the jaw
  // scalp shadow where hair starts
  if (look.hair > 0 || true) { g.fillStyle = look.hairColor; g.globalAlpha = look.hair === 0 ? 0.12 : 0.85; g.beginPath(); g.rect(x0, y0, W, py(0.72) - y0); g.rect(x0, y0, px(-1.2) - x0, py(-0.2) - y0); g.rect(px(1.2), y0, x1 - px(1.2), py(-0.2) - y0); g.fill(); g.globalAlpha = 1; }
  if (look.beard) {
    g.fillStyle = look.hairColor; g.globalAlpha = [0, 0.28, 0.55, 0.85][look.beard];
    g.beginPath(); g.moveTo(px(-1.25), py(0)); g.quadraticCurveTo(px(-1.05), py(-0.5), px(-0.5), py(-0.42)); g.lineTo(px(-0.22), py(-0.34)); g.lineTo(px(0.22), py(-0.34)); g.lineTo(px(0.5), py(-0.42)); g.quadraticCurveTo(px(1.05), py(-0.5), px(1.25), py(0)); g.lineTo(px(1.25), py(-1.1)); g.lineTo(px(-1.25), py(-1.1)); g.closePath(); g.fill(); g.globalAlpha = 1;
  }
  for (const s of [-1, 1]) {
    const ex = px(s * 0.4), ey = py(0.03);
    g.fillStyle = '#f3efe9'; g.beginPath(); g.ellipse(ex, ey, 5.2, 2.7, 0, 0, 7); g.fill();
    g.fillStyle = '#2a1a12'; g.beginPath(); g.arc(ex - s * 0.3, ey, 2.4, 0, 7); g.fill();
    g.strokeStyle = 'rgba(20,10,5,.8)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(ex - 5.5, ey - 1.6); g.quadraticCurveTo(ex, ey - 4.2, ex + 5.5, ey - 1.6); g.stroke();
    g.strokeStyle = look.hairColor; g.lineWidth = 3; g.beginPath(); g.moveTo(ex - s * 6.5, ey - 6); g.quadraticCurveTo(ex, ey - 9.5, ex + s * 7, ey - 6.5); g.stroke();
  }
  const mx = px(0), my = py(-0.56);
  g.strokeStyle = shade(skin, -0.55); g.lineWidth = 1.8; g.beginPath(); g.moveTo(mx - 9, my); g.quadraticCurveTo(mx, my + 1.6, mx + 9, my); g.stroke();
  g.fillStyle = 'rgba(150,50,45,.28)'; g.beginPath(); g.ellipse(mx, my + 1.5, 8, 3.2, 0, 0, 7); g.fill();
}

export function playerMaterial(info, renderer) {
  const c = document.createElement('canvas'); paintPlayer(c, info);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.82, metalness: 0 });
}
