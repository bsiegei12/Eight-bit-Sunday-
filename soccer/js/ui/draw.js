// draw.js - 2D drawings for menus: kit previews, crests, the tactics board and small helpers.
import { paintPattern, paintCrest, FONT, shade } from '../render/kits.js';

export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

/** A flat drawing of a strip: shirt, shorts and socks. */
export function drawKit(canvas, team, kitIndex) {
  const W = 540, H = 620, g = canvas.getContext('2d'), k = team.kits[kitIndex]; canvas.width = W; canvas.height = H; g.lineJoin = 'round';
  const shirt = () => { g.beginPath(); g.moveTo(196, 44); g.quadraticCurveTo(270, 92, 344, 44); g.lineTo(402, 66); g.lineTo(508, 172); g.lineTo(438, 238); g.lineTo(396, 196); g.lineTo(398, 432); g.quadraticCurveTo(270, 452, 142, 432); g.lineTo(144, 196); g.lineTo(102, 238); g.lineTo(32, 172); g.lineTo(138, 66); g.closePath(); };
  const legs = () => { g.beginPath(); g.moveTo(158, 420); g.lineTo(382, 420); g.lineTo(404, 560); g.lineTo(288, 566); g.lineTo(270, 486); g.lineTo(252, 566); g.lineTo(136, 560); g.closePath(); };
  g.fillStyle = 'rgba(23,32,27,.16)'; g.beginPath(); g.ellipse(270, 588, 170, 14, 0, 0, 7); g.fill();
  legs(); g.fillStyle = k.shorts; g.fill(); g.strokeStyle = 'rgba(23,32,27,.55)'; g.lineWidth = 5; g.stroke();
  g.save(); shirt(); g.clip(); paintPattern(g, k, 142, 40, 256, 410, true);
  for (const s of [0, 1]) { g.save(); g.beginPath(); s ? (g.moveTo(396, 40), g.lineTo(520, 60), g.lineTo(520, 260), g.lineTo(396, 260)) : (g.moveTo(144, 40), g.lineTo(20, 60), g.lineTo(20, 260), g.lineTo(144, 260)); g.closePath(); g.clip(); paintPattern(g, k, s ? 396 : 20, 40, 124, 220, false); g.restore(); }
  const f = g.createLinearGradient(140, 0, 400, 0); f.addColorStop(0, 'rgba(0,0,0,.2)'); f.addColorStop(0.22, 'rgba(0,0,0,0)'); f.addColorStop(0.78, 'rgba(0,0,0,0)'); f.addColorStop(1, 'rgba(0,0,0,.2)'); g.fillStyle = f; g.fillRect(142, 40, 256, 420);
  g.restore();
  g.strokeStyle = k.pattern === 'plain' ? k.b : k.num; g.lineWidth = 16; g.beginPath(); g.moveTo(198, 50); g.quadraticCurveTo(270, 98, 342, 50); g.stroke();
  shirt(); g.strokeStyle = 'rgba(23,32,27,.7)'; g.lineWidth = 5; g.stroke();
  paintCrest(g, team, 326, 164, 27);
}
export function crestCanvas(team, size = 48) { const c = document.createElement('canvas'), d = 2; c.width = c.height = size * d; c.style.width = c.style.height = size + 'px'; paintCrest(c.getContext('2d'), team, size, size * 0.98, size * 0.7); return c; }

export const BOARD_SVG = `<svg viewBox="0 0 68 84" fill="none" stroke="rgba(239,230,210,.55)" stroke-width=".35" aria-hidden="true"><rect x="2" y="2" width="64" height="80"/><path d="M2 30h64"/><circle cx="34" cy="30" r="8"/><rect x="15" y="67" width="38" height="15"/><rect x="25" y="76.5" width="18" height="5.5"/><path d="M27 67a8 8 0 0 1 14 0"/></svg>`;
export const boardPos = s => ({ left: 50 + s.z * 41, top: s.pos === 'GK' ? 89 : 75 - s.x * 62 });
export { FONT, shade };
