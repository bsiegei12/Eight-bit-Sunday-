/* fx.js — particles and the look of every projectile, area, strike and beam. Everything draws in two passes:
   draw() puts solid things on the screen, glow() adds light to the bloom layer (gfx.js), and over() writes damage
   numbers and call-outs on top. */
'use strict';

const TAU = Math.PI * 2;
const FX_DENSITY = { high: 1, medium: 0.6, low: 0.3 }, FX_THIN = new Set(['spark', 'ember', 'smoke', 'dust', 'debris']);
class FXSys {
  constructor() { this.p = []; this.floor = 236; }
  add(o) {
    /* the EFFECTS setting thins out the purely decorative particles */
    const dens = typeof Game !== 'undefined' && Game.settings ? FX_DENSITY[Game.settings.fx] ?? 1 : 1;
    if (dens < 1 && FX_THIN.has(o.k) && Math.random() > dens) return null;
    if (o.k === 'num' && typeof Game !== 'undefined' && Game.settings && Game.settings.nums === false) return null;
    if (this.p.length < 900) this.p.push(Object.assign({ vx: 0, vy: 0, g: 0, life: 0.5, size: 1, k: 'ember', rot: 0, vr: 0, drag: 0.96 }, o, { max: o.life || 0.5 })); return this.p[this.p.length - 1]; }
  /* ---------- emitters ---------- */
  dust(x, y, n = 3) { for (let i = 0; i < n; i++) this.add({ k: 'dust', x: x + U.rnd(-5, 5), y: y - 1, vx: U.rnd(-45, 45), vy: U.rnd(-30, -6), life: U.rnd(0.35, 0.7), color: U.pick(['#d9d2c0', '#a89f8a', '#c9bfa8']), size: U.rnd(1.5, 3) }); }
  smoke(x, y, n = 4, color = '#3a3440') { for (let i = 0; i < n; i++) this.add({ k: 'smoke', x: x + U.rnd(-6, 6), y: y + U.rnd(-6, 6), vx: U.rnd(-25, 25), vy: U.rnd(-40, -10), life: U.rnd(0.6, 1.2), color, size: U.rnd(3, 6), drag: 0.94 }); }
  puff(x, y, color) { this.add({ k: 'ember', x, y, vx: U.rnd(-15, 15), vy: U.rnd(-35, -8), life: U.rnd(0.25, 0.5), color, size: U.rnd(1.2, 2.4) }); }
  embers(x, y, n, color, sp = 60) { for (let i = 0; i < n; i++) { const a = U.rnd(0, TAU), s = U.rnd(sp * 0.3, sp); this.add({ k: 'ember', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 20, life: U.rnd(0.3, 0.7), color, size: U.rnd(1, 2.2) }); } }
  spark(x, y, color, n = 4) { for (let i = 0; i < n; i++) { const a = U.rnd(0, TAU), s = U.rnd(70, 190); this.add({ k: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: U.rnd(0.12, 0.3), color, size: 1, drag: 0.9 }); } }
  hit(x, y, color, n = 6) {
    const big = n > 8;
    this.add({ k: 'star', x, y, life: big ? 0.16 : 0.11, color, size: big ? 13 : 8, rot: U.rnd(0, TAU) });
    this.add({ k: 'flare', x, y, life: 0.2, color, size: big ? 22 : 13 });
    for (let i = 0; i < n; i++) { const a = U.rnd(0, TAU), s = U.rnd(110, 280); this.add({ k: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: U.rnd(0.1, 0.24), color: i % 3 ? color : '#ffd23a', size: big ? 1.4 : 1, drag: 0.86 }); }
    if (big) this.add({ k: 'ring', x, y, r: 16, life: 0.22, color, w: 2 });
  }
  burst(x, y, color, n = 12) {
    for (let i = 0; i < n; i++) { const a = i / n * TAU, s = U.rnd(70, 160); this.add({ k: 'ember', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: U.rnd(0.3, 0.55), color, size: 2, drag: 0.92 }); }
    this.ring(x, y, 16, color); this.add({ k: 'flare', x, y, life: 0.3, color, size: 26 });
  }
  explosion(x, y, r, color = '#ffb03a') {
    this.add({ k: 'flare', x, y, life: 0.35, color: '#fff3c0', size: r * 1.6 });
    this.add({ k: 'flare', x, y, life: 0.5, color, size: r * 2.6 });
    this.add({ k: 'ring', x, y, r: r * 1.2, life: 0.35, color, w: 3 });
    this.add({ k: 'ring', x, y, r: r * 0.7, life: 0.25, color: '#ffffff', w: 2 });
    for (let i = 0; i < 14; i++) { const a = U.rnd(0, TAU), s = U.rnd(80, 260); this.add({ k: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: U.rnd(0.2, 0.45), color: i % 2 ? color : '#ffe9a0', size: 1.5, drag: 0.9 }); }
    for (let i = 0; i < 6; i++) { const q = i / 6 * TAU + 0.4; this.smoke(x + Math.cos(q) * r * 0.7, y + Math.sin(q) * r * 0.5, 1, '#2c2630'); }
  }
  ring(x, y, r, color, life = 0.32, w = 1.6) { this.add({ k: 'ring', x, y, r, life, color, w }); }
  shock(x, y, r, color = '#ffffff') { this.add({ k: 'shock', x, y, r, life: 0.4, color }); }
  flare(x, y, size, color, life = 0.3) { this.add({ k: 'flare', x, y, size, color, life }); }
  num(x, y, v, color, big) { this.add({ k: 'num', x: x + U.rnd(-5, 5), y, vy: -46, life: 0.8, color, txt: String(v), size: big ? 1.4 : 1, drag: 0.92 }); }
  text(x, y, txt, color) { this.add({ k: 'text', x, y, vy: -18, life: 1.3, color, txt, drag: 0.97 }); }
  /* a melee swing: a crescent that sweeps from a0 to a1 (radians, facing right) around a point that rides with the fighter */
  slash(f, ox, oy, r, a0, a1, color, o = {}) { this.add({ k: 'slash', f, ox, oy, r, a0, a1, color, face: f.face, life: o.life || 0.17, w: o.w || r * 0.34, claws: o.claws || 0, x: f.x, y: f.y }); }
  ghost(f, color) { if (!f.rig) return; this.add({ k: 'ghost', x: f.x, y: f.y, life: 0.24, color, rig: Object.assign({}, f.rig), def: f.drawDef ? f.drawDef() : f.def, face: f.face, scale: f.scale, bare: f.bareT > 0, t: f.t }); }
  converge(x, y, color) { const a = U.rnd(0, TAU), d = U.rnd(18, 34); this.add({ k: 'spark', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: -Math.cos(a) * d * 4.2, vy: -Math.sin(a) * d * 4.2, life: 0.22, color, size: 1, drag: 1 }); }
  line(x0, y0, x1, y1, color, frames = 8) { this.add({ k: 'line', x: x0, y: y0, x1, y1, life: frames / 60, color }); }
  bolt(x0, y0, x1, y1, color, life = 0.25, w = 1) { this.add({ k: 'bolt', x: x0, y: y0, x1, y1, life, color, w, seed: U.rint(1, 9999) }); }
  rune(x, y, r, color, life = 0.8, flat = true) { return this.add({ k: 'rune', x, y, r, life, color, flat, rot: U.rnd(0, TAU) }); }
  portal(x, y, color) { this.add({ k: 'portal', x, y, life: 0.6, color, r: 15 }); this.embers(x, y, 10, color, 70); }
  quake(S) {
    for (let i = 0; i < 30; i++) this.add({ k: 'debris', x: U.rnd(S.left, S.right), y: S.floor - 1, vx: U.rnd(-30, 30), vy: U.rnd(-200, -70), g: 600, life: U.rnd(0.5, 0.9), color: U.pick(['#7a6a52', '#a8987a', '#5e5242']), size: U.rnd(1, 2.6), vr: U.rnd(-10, 10), drag: 0.99 });
    for (let i = 0; i < 4; i++) this.crack(U.rnd(S.left + 30, S.right - 30), S.floor, U.rnd(30, 60));
    for (let i = 0; i < 8; i++) this.dust(U.rnd(S.left, S.right), S.floor, 2);
  }
  crack(x, y, w, color = '#ffb03a') { this.add({ k: 'crack', x, y, w, life: 1.6, color, seed: U.rint(1, 9999) }); }
  debris(x, y, n, colors = ['#7a6a52', '#a8987a', '#5e5242']) { for (let i = 0; i < n; i++) this.add({ k: 'debris', x, y, vx: U.rnd(-120, 120), vy: U.rnd(-260, -80), g: 700, life: U.rnd(0.5, 1), color: U.pick(colors), size: U.rnd(1, 2.4), vr: U.rnd(-12, 12), drag: 0.99 }); }
  dustOff(e) { for (let i = 0; i < 46; i++) this.add({ k: 'dust', x: e.x + U.rnd(-6, 6), y: e.y - U.rnd(0, e.h), vx: U.rnd(20, 80), vy: U.rnd(-50, 5), life: U.rnd(0.8, 1.8), color: U.pick(['#8a6f58', '#5e4a3c', '#b3967a', '#6a5444']), size: U.rnd(0.8, 1.8), drag: 0.985 }); }
  trail(p) {
    const c = TRAIL[p.pk]; if (!c) return;
    if (p.pk === 'missile') { const an = Math.atan2(p.vy, p.vx); if (Math.random() < 0.7) this.add({ k: 'smoke', x: p.x - Math.cos(an) * 4, y: p.y - Math.sin(an) * 4, vx: U.rnd(-8, 8), vy: U.rnd(-12, 2), life: U.rnd(0.4, 0.7), color: '#8a8690', size: U.rnd(1.5, 2.5), drag: 0.92 }); return; }
    if (Math.random() > 0.75) return;
    const d = U.sign(p.vx) || 1;
    this.add({ k: 'ember', x: p.x - d * 3 + U.rnd(-1.5, 1.5), y: p.y + U.rnd(-1.5, 1.5), vx: -p.vx * 0.06, vy: U.rnd(-12, 12), life: U.rnd(0.15, 0.32), color: U.pick(c), size: U.rnd(1, 2) });
  }
  update() {
    for (const q of this.p) {
      q.life -= DT; q.x += q.vx * DT; q.y += q.vy * DT; q.vy += q.g * DT; q.vx *= q.drag; if (q.k !== 'debris') q.vy *= q.drag; q.rot += q.vr * DT;
      if (q.k === 'slash' && q.f) { q.x = q.f.x; q.y = q.f.y; }
      if (q.k === 'debris' && q.y > this.floor) { q.y = this.floor; q.vy *= -0.3; q.vx *= 0.6; }
      if (q.k === 'portal' && Math.random() < 0.6) { const a = U.rnd(0, TAU); this.add({ k: 'ember', x: q.x + Math.cos(a) * q.r * 0.7, y: q.y + Math.sin(a) * q.r, vx: Math.cos(a + 1.6) * 40, vy: Math.sin(a + 1.6) * 40, life: 0.3, color: q.color, size: 1.2 }); }
    }
    this.p = this.p.filter(q => q.life > 0);
  }
  /* solid pass */
  draw(c) {
    for (const q of this.p) {
      const t = q.life / q.max;
      switch (q.k) {
        case 'dust': case 'smoke': {
          const r = q.size * (1.6 - t * 0.7);
          c.globalAlpha = (q.k === 'smoke' ? 0.5 : 0.45) * Math.min(1, t * 1.6); c.fillStyle = q.color;
          c.beginPath(); c.arc(q.x, q.y, r, 0, TAU); c.fill(); c.globalAlpha = 1; break;
        }
        case 'debris': {
          c.save(); c.translate(q.x, q.y); c.rotate(q.rot); c.globalAlpha = Math.min(1, t * 3);
          c.fillStyle = q.color; c.beginPath(); c.moveTo(-q.size, -q.size * 0.6); c.lineTo(q.size * 0.9, -q.size * 0.8); c.lineTo(q.size * 0.6, q.size * 0.8); c.lineTo(-q.size * 0.8, q.size * 0.5); c.closePath(); c.fill();
          c.lineWidth = 0.25; c.strokeStyle = '#140e14'; c.stroke(); c.restore(); break;
        }
        case 'star': { const s = q.size * (0.6 + t * 0.6); GFX.starburst(c, q.x, q.y, s * 0.28, s, 8, q.rot, '#ffffff', Math.min(1, t * 2)); break; }
        case 'spark': {
          c.globalAlpha = Math.min(1, t * 2); c.strokeStyle = '#fffbea'; c.lineWidth = 0.5 * q.size; c.lineCap = 'round';
          c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x - q.vx * 0.022, q.y - q.vy * 0.022); c.stroke(); c.globalAlpha = 1; break;
        }
        case 'ring': { c.globalAlpha = t * 0.9; c.strokeStyle = '#ffffff'; c.lineWidth = q.w * 0.35 * t; c.beginPath(); c.arc(q.x, q.y, q.r * (1.5 - t), 0, TAU); c.stroke(); c.globalAlpha = 1; break; }
        case 'shock': { c.globalAlpha = t * 0.8; c.strokeStyle = '#ffffff'; c.lineWidth = 1.2 * t; c.beginPath(); c.ellipse(q.x, q.y, q.r * (1.6 - t), q.r * (1.6 - t) * 0.22, 0, 0, TAU); c.stroke(); c.globalAlpha = 1; break; }
        case 'crack': {
          const rnd = U.seeded(q.seed); c.globalAlpha = Math.min(1, t * 2.5); c.strokeStyle = '#120c10'; c.lineWidth = 0.9; c.beginPath();
          for (let i = 0; i < 3; i++) { let x = q.x, y = q.y; const d = i === 0 ? -1 : 1, len = q.w * (0.5 + rnd() * 0.5); c.moveTo(x, y); for (let s = 0; s < 5; s++) { x += d * len / 5; y = q.y + (rnd() - 0.5) * 2.2; c.lineTo(x, y); } }
          c.stroke(); c.globalAlpha = 1; break;
        }
        case 'slash': FXDRAW.slash(c, q, t, false); break;
        case 'line': { c.globalAlpha = t; c.strokeStyle = '#ffffff'; c.lineWidth = 0.4; c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x1, q.y1); c.stroke(); c.globalAlpha = 1; break; }
        case 'bolt': { const pts = GFX.boltPts(q.x, q.y, q.x1, q.y1, 0.2, U.seeded(q.seed + Math.floor(q.life * 30)), 5); GFX.strokePts(c, pts, 0.55 * q.w, '#ffffff', Math.min(1, t * 2)); break; }
        default: break;
      }
    }
  }
  /* light pass (additive) */
  glow(g) {
    for (const q of this.p) {
      const t = q.life / q.max;
      switch (q.k) {
        case 'ember': GFX.dot(g, q.x, q.y, q.size * 2.4 * (0.4 + t * 0.6), q.color, t); break;
        case 'spark': {
          g.globalAlpha = t; g.strokeStyle = q.color; g.lineWidth = 1.8 * q.size; g.lineCap = 'round';
          g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(q.x - q.vx * 0.03, q.y - q.vy * 0.03); g.stroke(); g.globalAlpha = 1; break;
        }
        case 'flare': GFX.dot(g, q.x, q.y, q.size * (1.2 - t * 0.4), q.color, t * t * (q.size > 28 ? 0.46 : 0.62)); break;
        case 'star': GFX.hot(g, q.x, q.y, q.size * 0.95, q.color, t * 0.85); break;
        case 'ring': GFX.ring(g, q.x, q.y, q.r * (1.5 - t), q.w * 1.6 * t + 0.5, q.color, t); break;
        case 'shock': { g.globalAlpha = t; g.strokeStyle = q.color; g.lineWidth = 3 * t + 0.5; g.beginPath(); g.ellipse(q.x, q.y, q.r * (1.6 - t), q.r * (1.6 - t) * 0.22, 0, 0, TAU); g.stroke(); g.globalAlpha = 1; break; }
        case 'line': GFX.strokePts(g, [[q.x, q.y], [q.x1, q.y1]], 2, q.color, t); break;
        case 'slash': FXDRAW.slash(g, q, t, true); break;
        case 'bolt': GFX.bolt(g, null, q.x, q.y, q.x1, q.y1, q.color, { seed: q.seed + Math.floor(q.life * 30), w: q.w, a: Math.min(1, t * 2), branches: 2 }); break;
        case 'crack': if (t > 0.6) { const rnd = U.seeded(q.seed); g.globalAlpha = (t - 0.6) * 2.5; g.strokeStyle = q.color; g.lineWidth = 1.6; g.beginPath(); for (let i = 0; i < 3; i++) { let x = q.x, y = q.y; const d = i === 0 ? -1 : 1, len = q.w * (0.5 + rnd() * 0.5); g.moveTo(x, y); for (let s = 0; s < 5; s++) { x += d * len / 5; y = q.y + (rnd() - 0.5) * 2.2; g.lineTo(x, y); } } g.stroke(); g.globalAlpha = 1; } break;
        case 'rune': FXDRAW.rune(g, q.x, q.y, q.r * Math.min(1, (1 - t) * 6 + 0.3), q.color, Math.min(1, t * 3), q.rot + (1 - t) * 3, q.flat); break;
        case 'portal': {
          const k = Math.min(1, (1 - t) * 5), a = Math.min(1, t * 3);
          g.save(); g.translate(q.x, q.y); g.scale(0.62, 1);
          for (let i = 0; i < 3; i++) { g.globalAlpha = a * (0.9 - i * 0.25); g.strokeStyle = i ? q.color : '#ffffff'; g.lineWidth = 2.4 - i * 0.6; g.beginPath(); g.arc(0, 0, q.r * k * (1 + i * 0.16), q.life * (8 + i * 3), q.life * (8 + i * 3) + 5); g.stroke(); }
          g.restore(); g.globalAlpha = 1; GFX.dot(g, q.x, q.y, q.r * 1.6 * k, q.color, a * 0.5); break;
        }
        case 'ghost': {
          g.save(); g.globalAlpha = t * 0.3; g.translate(q.x, q.y); g.scale(q.face * q.scale, q.scale);
          SPR.draw(g, q.def, q.rig, { tint: q.color, t: q.t, bare: q.bare }); g.restore(); g.globalAlpha = 1; break;
        }
        default: break;
      }
    }
  }
  /* numbers and call-outs on top of everything */
  over(c) {
    for (const q of this.p) {
      const t = q.life / q.max;
      if (q.k === 'num') {
        const pop = t > 0.85 ? 1 + (t - 0.85) * 4 : 1;
        c.globalAlpha = Math.min(1, t * 3);
        FONT.draw(c, q.txt, q.x, q.y, { c: q.color, a: 'center', s: q.size * pop * 1.15, ol: '#120c1c', disp: true });
        c.globalAlpha = 1;
      } else if (q.k === 'text') { if (t > 0.15 || Math.floor(q.life * 20) % 2) FONT.draw(c, q.txt, q.x, q.y, { c: q.color, a: 'center', s: 1.6, ol: '#120c1c', disp: true }); }
    }
  }
}

const TRAIL = {
  repulsor: ['#9ff7ff', '#ffffff'], missile: ['#ffb03a'], fire: ['#ffb03a', '#ff6a1f', '#ffe066'], photon: ['#ffd76a', '#fff3b0'], solar: ['#ffd76a', '#fff3b0', '#ff9b2f'],
  mystic: ['#ff9b2f', '#ffd27a'], hex: ['#ff2a4a', '#ff6a8a'], doombolt: ['#3aff7a', '#a0ffc0'], witchfire: ['#3aff7a', '#b8ff5a'], power: ['#b48aff', '#ff7ad9'], cosmic: ['#ffe27a', '#9ff7ff', '#ffffff'],
  chrono: ['#7aa0ff', '#c07bff'], bite: ['#7fd8ff'], ring: ['#4ab8ff', '#ffd23a'], necro: ['#5be38a'], force: ['#bff6ff'], chaos: ['#ff4a6a', '#ff9bb0'], bands: ['#ff3a3a', '#ff9b2f'],
  laser: ['#ff5a5a'], shard: ['#c07bff'],
};

/* how each attack entity looks */
const FXDRAW = {
  /* projectiles and strikes drawn by other files (cast.js) */
  PK: {}, ST: {},
  /* a magic circle; flat ones lie on the ground */
  /* the crescent of a melee swing: a tapered band that sweeps in, then thins away */
  slash(c, q, t, glow) {
    const p = 1 - t, head = Math.min(1, p * 3.2), tail = Math.max(0, p * 2.2 - 0.5);
    if (head - tail < 0.02) return;
    const cx = q.x + q.ox * q.face, cy = q.y + q.oy, d = q.a1 - q.a0, N = 14;
    const lanes = q.claws ? [0, 1, 2] : [0];
    c.save(); c.translate(cx, cy); c.scale(q.face, 1);
    for (const ln of lanes) {
      const r = q.r - ln * (q.claws ? q.r * 0.16 : 0), w = q.claws ? q.w * 0.32 : q.w;
      const outer = [], inner = [];
      for (let i = 0; i <= N; i++) {
        const u = i / N, a = q.a0 + d * (tail + (head - tail) * u), th = w * Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.85 + 0.08)), 0.8) * (0.35 + 0.65 * u) * (0.4 + 0.6 * t);
        outer.push([Math.cos(a) * r, Math.sin(a) * r]); inner.push([Math.cos(a) * (r - th), Math.sin(a) * (r - th)]);
      }
      c.beginPath(); c.moveTo(outer[0][0], outer[0][1]);
      for (const pt of outer) c.lineTo(pt[0], pt[1]);
      for (let i = inner.length - 1; i >= 0; i--) c.lineTo(inner[i][0], inner[i][1]);
      c.closePath();
      if (glow) { c.globalAlpha = Math.min(1, t * 1.6) * 0.85; c.fillStyle = q.color; c.fill(); c.lineWidth = 1.6; c.strokeStyle = q.color; c.globalAlpha *= 0.5; c.stroke(); }
      else { c.globalAlpha = Math.min(1, t * 2) * 0.9; c.fillStyle = '#ffffff'; c.fill(); }
    }
    c.restore(); c.globalAlpha = 1;
  },
  rune(g, x, y, r, col, a, rot, flat) {
    if (r <= 0.5 || a <= 0) return;
    g.save(); g.globalAlpha = a; g.translate(x, y); if (flat) g.scale(1, 0.3); g.rotate(rot);
    g.strokeStyle = col; g.lineWidth = 1.4;
    g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke();
    g.lineWidth = 0.8; g.beginPath(); g.arc(0, 0, r * 0.78, 0, TAU); g.stroke();
    g.beginPath(); for (let i = 0; i < 4; i++) { const a0 = i * Math.PI / 2; g.moveTo(Math.cos(a0) * r * 0.78, Math.sin(a0) * r * 0.78); g.lineTo(Math.cos(a0 + Math.PI / 2) * r * 0.78, Math.sin(a0 + Math.PI / 2) * r * 0.78); }
    for (let i = 0; i < 4; i++) { const a0 = i * Math.PI / 2 + Math.PI / 4; g.moveTo(Math.cos(a0) * r * 0.78, Math.sin(a0) * r * 0.78); g.lineTo(Math.cos(a0 + Math.PI / 2) * r * 0.78, Math.sin(a0 + Math.PI / 2) * r * 0.78); }
    g.stroke();
    for (let i = 0; i < 16; i++) { const a0 = i / 16 * TAU; g.beginPath(); g.moveTo(Math.cos(a0) * r * 0.82, Math.sin(a0) * r * 0.82); g.lineTo(Math.cos(a0) * r * (i % 2 ? 0.95 : 0.9), Math.sin(a0) * r * (i % 2 ? 0.95 : 0.9)); g.stroke(); }
    g.beginPath(); g.arc(0, 0, r * 0.3, 0, TAU); g.stroke();
    g.restore(); g.globalAlpha = 1;
  },
  shieldDisc(c, x, y, r, sx) {
    c.save(); c.translate(x, y); c.scale(sx, 1);
    const disc = (rr, col) => { c.beginPath(); c.arc(0, 0, rr, 0, TAU); c.fillStyle = col; c.fill(); };
    c.beginPath(); c.arc(0, 0, r + 0.5, 0, TAU); c.fillStyle = '#0a0710'; c.fill();
    disc(r, '#c8202a'); disc(r * 0.75, '#eef0f4'); disc(r * 0.52, '#c8202a'); disc(r * 0.32, '#2a49b8');
    c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.13 : r * 0.3; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.closePath(); c.fillStyle = '#fff'; c.fill();
    c.globalAlpha = 0.35; c.beginPath(); c.ellipse(r * 0.3, -r * 0.4, r * 0.35, r * 0.14, -0.6, 0, TAU); c.fillStyle = '#fff'; c.fill();
    c.restore();
  },
  proj(c, p) {
    const x = p.x, y = p.y, d = U.sign(p.vx) || p.dir || 1, ang = Math.atan2(p.vy, p.vx);
    const ink = (w = 0.5) => { c.lineWidth = w; c.strokeStyle = '#0a0710'; c.stroke(); };
    const core = (r, col = '#ffffff') => { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = col; c.fill(); };
    if (FXDRAW.PK[p.pk]) { FXDRAW.PK[p.pk].draw(c, p, x, y, ang, ink, core); return; }
    switch (p.pk) {
      case 'shield': {
        for (let i = 3; i >= 1; i--) { c.globalAlpha = 0.12 * (4 - i); FXDRAW.shieldDisc(c, x - p.vx * 0.012 * i, y - p.vy * 0.012 * i, 5.2, Math.abs(Math.cos(p.spin)) * 0.55 + 0.45); }
        c.globalAlpha = 1; FXDRAW.shieldDisc(c, x, y, 5.2, Math.abs(Math.cos(p.spin)) * 0.55 + 0.45); break;
      }
      case 'hammer': {
        c.save(); c.translate(x, y); c.rotate(p.spin);
        c.beginPath(); c.rect(-0.8, 0, 1.6, 6.5); c.fillStyle = '#5a3a22'; c.fill(); ink(0.4);
        c.beginPath(); c.rect(-4.2, -4.4, 8.4, 5); c.fillStyle = '#9aa3b0'; c.fill(); ink(0.55);
        c.fillStyle = '#d4d9e0'; c.fillRect(-4, -4.2, 8, 1.2); c.fillStyle = '#6b7480'; c.fillRect(-4, -0.6, 8, 1);
        c.restore(); break;
      }
      case 'missile': {
        c.save(); c.translate(x, y); c.rotate(ang);
        c.beginPath(); c.moveTo(4.2, 0); c.lineTo(2.2, -1.1); c.lineTo(-3.5, -1.1); c.lineTo(-3.5, 1.1); c.lineTo(2.2, 1.1); c.closePath(); c.fillStyle = '#d4d9e0'; c.fill(); ink(0.35);
        c.fillStyle = '#c8202a'; c.fillRect(1.4, -1.1, 1.2, 2.2); c.restore(); break;
      }
      case 'web': {
        c.save(); c.translate(x, y); c.rotate(p.spin * 0.3); c.strokeStyle = '#f4f4f4'; c.lineWidth = 0.55;
        c.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; c.moveTo(0, 0); c.lineTo(Math.cos(a) * 4.5, Math.sin(a) * 4.5); } c.stroke();
        c.lineWidth = 0.35; c.beginPath(); for (const r of [1.8, 3.4]) { for (let i = 0; i <= 6; i++) { const a = i / 6 * TAU; if (i) c.lineTo(Math.cos(a) * r, Math.sin(a) * r); else c.moveTo(Math.cos(a) * r, Math.sin(a) * r); } } c.stroke();
        c.restore(); core(1.1, '#ffffff'); break;
      }
      case 'webline': case 'fist': {
        const o = p.owner, h = o ? o.hand() : { x, y };
        if (p.pk === 'fist') {
          c.lineCap = 'round'; c.beginPath(); c.moveTo(h.x, h.y); c.lineTo(x, y); c.lineWidth = 3; c.strokeStyle = '#0a0710'; c.stroke(); c.lineWidth = 2; c.strokeStyle = '#2a5bd7'; c.stroke();
          c.lineWidth = 0.5; c.strokeStyle = '#6a92ff'; c.stroke();
          c.beginPath(); c.arc(x, y, 3, 0, TAU); c.fillStyle = '#1b1d24'; c.fill(); ink(0.6);
        } else { c.beginPath(); c.moveTo(h.x, h.y); c.lineTo(x, y); c.lineWidth = 0.6; c.strokeStyle = '#f4f4f4'; c.stroke(); core(1.6, '#f4f4f4'); }
        break;
      }
      case 'rock': {
        c.save(); c.translate(x, y); c.rotate(p.spin * 0.25);
        c.beginPath(); c.moveTo(-5, -1); c.lineTo(-2.5, -4.8); c.lineTo(2.8, -4.4); c.lineTo(5.2, -0.6); c.lineTo(3.4, 4.2); c.lineTo(-2.8, 4.6); c.closePath();
        const gr = c.createLinearGradient(3, -4, -3, 4); gr.addColorStop(0, '#b8946a'); gr.addColorStop(0.5, '#8a6a4a'); gr.addColorStop(1, '#5e4630'); c.fillStyle = gr; c.fill(); ink(0.6);
        c.strokeStyle = '#4a3624'; c.lineWidth = 0.3; c.beginPath(); c.moveTo(-1, -3); c.lineTo(0.5, 0); c.lineTo(-1.5, 2.5); c.stroke(); c.restore(); break;
      }
      case 'dagger': case 'shard': case 'necro': {
        c.save(); c.translate(x, y); c.rotate(ang);
        if (p.pk === 'dagger') { c.beginPath(); c.moveTo(6, 0); c.lineTo(-1, -0.9); c.lineTo(-1, 0.9); c.closePath(); c.fillStyle = '#e4e8f0'; c.fill(); ink(0.3); c.fillStyle = '#d8b23a'; c.fillRect(-2.2, -1.6, 1.2, 3.2); c.fillStyle = '#1f4a2a'; c.fillRect(-4.4, -0.55, 2.2, 1.1); }
        else if (p.pk === 'shard') { c.beginPath(); c.moveTo(5.5, 0); c.lineTo(-3.5, -2); c.lineTo(-2.5, 0); c.lineTo(-3.5, 2); c.closePath(); c.fillStyle = '#c9ced6'; c.fill(); ink(0.35); }
        else { c.beginPath(); c.moveTo(7, 0); c.lineTo(-4, -1.3); c.lineTo(-4, 1.3); c.closePath(); c.fillStyle = '#141a16'; c.fill(); ink(0.35); c.strokeStyle = '#5be38a'; c.lineWidth = 0.3; c.beginPath(); c.moveTo(6, 0); c.lineTo(-3.5, -0.9); c.stroke(); c.fillStyle = '#3d3d3d'; c.fillRect(-6, -1.8, 1.8, 3.6); }
        c.restore(); break;
      }
      case 'disc': { c.save(); c.translate(x, y); c.scale(Math.abs(Math.cos(p.spin)) * 0.7 + 0.3, 1); c.beginPath(); c.arc(0, 0, 3, 0, TAU); c.fillStyle = '#e0303a'; c.fill(); ink(0.4); c.beginPath(); c.arc(0, 0, 1.3, 0, TAU); c.fillStyle = '#ffd0d0'; c.fill(); c.restore(); break; }
      case 'debris': {
        c.save(); c.translate(x, y); c.rotate(p.spin * 0.3);
        if (p.variant % 2) { c.beginPath(); c.rect(-8, -1.6, 16, 3.2); c.fillStyle = '#b84a2a'; c.fill(); ink(0.5); c.fillStyle = '#8a3620'; for (let i = -6; i < 8; i += 4) c.fillRect(i, -1.2, 1.2, 2.4); }
        else { GFX.rr(c, -7, -2.6, 14, 4.6, 1.4); c.fillStyle = '#3a6ab8'; c.fill(); ink(0.5); c.fillStyle = '#9fd0ff'; c.fillRect(-3.5, -2.2, 6, 1.6); c.fillStyle = '#1a1a1e'; c.beginPath(); c.arc(-4.4, 2.2, 1.5, 0, TAU); c.arc(4.4, 2.2, 1.5, 0, TAU); c.fill(); }
        c.restore(); break;
      }
      case 'force': { c.globalAlpha = 0.35; c.beginPath(); c.arc(x, y, 6, 0, TAU); c.fillStyle = '#bff6ff'; c.fill(); c.globalAlpha = 0.9; c.lineWidth = 0.5; c.strokeStyle = '#e8fdff'; c.stroke(); c.globalAlpha = 1; break; }
      case 'bands': {
        c.save(); c.translate(x, y);
        for (let i = 0; i < 3; i++) { c.beginPath(); c.ellipse(0, (i - 1) * 2.4, 5.5, 1.6, Math.sin(p.t * 12 + i) * 0.3, 0, TAU); c.lineWidth = 0.9; c.strokeStyle = '#ff5a3a'; c.stroke(); }
        c.restore(); break;
      }
      case 'wave': { c.globalAlpha = 0.6; c.fillStyle = '#d9d2c0'; c.beginPath(); c.ellipse(x, y + 2, 7, 4, 0, Math.PI, TAU); c.fill(); c.globalAlpha = 1; break; }
      case 'repulsor': case 'photon': case 'laser': case 'bite': case 'solar': case 'cosmic': case 'power': core(p.pk === 'solar' || p.pk === 'power' ? 2.4 : 1.5); break;
      default: break;
    }
  },
  projGlow(g, p) {
    const x = p.x, y = p.y, ang = Math.atan2(p.vy, p.vx), sx = Math.cos(ang), sy = Math.sin(ang), fl = 0.85 + Math.sin(p.t * 40) * 0.15;
    const streak = (len, w, col, a = 1) => GFX.strokePts(g, [[x - sx * len, y - sy * len], [x, y]], w, col, a);
    if (FXDRAW.PK[p.pk]) { FXDRAW.PK[p.pk].glow(g, p, x, y, sx, sy, fl, streak); return; }
    switch (p.pk) {
      case 'shield': GFX.dot(g, x, y, 9, '#a8c0ff', 0.35); break;
      case 'hammer': { GFX.dot(g, x, y, 9, '#7fd0ff', 0.45); if (Math.floor(p.t * 30) % 3 === 0) GFX.bolt(g, null, x, y, x + U.rnd(-9, 9), y + U.rnd(-9, 9), '#9fdcff', { seed: U.rint(1, 999), w: 0.5, branches: 0, depth: 3 }); break; }
      case 'repulsor': streak(14, 3, '#9ff7ff', 0.6); GFX.hot(g, x, y, 8 * fl, '#9ff7ff'); break;
      case 'photon': streak(16, 4, '#ffd76a', 0.6); GFX.hot(g, x, y, 10 * fl, '#ffd76a'); break;
      case 'solar': streak(20, 6, '#ffb03a', 0.55); GFX.hot(g, x, y, 15 * fl, '#ffd76a'); GFX.dot(g, x, y, 24, '#ff9b2f', 0.35); break;
      case 'laser': streak(18, 3.2, '#ff3030', 0.75); streak(10, 1.2, '#ffd0d0', 0.9); GFX.hot(g, x, y, 6 * fl, '#ff4040', 0.95); GFX.dot(g, x, y, 12, '#ff2020', 0.3); break;
      case 'missile': GFX.hot(g, x - sx * 4.5, y - sy * 4.5, 4.5 * fl, '#ffb03a'); break;
      case 'bite': { GFX.dot(g, x, y, 7, '#5fc8ff', 0.8); GFX.bolt(g, null, x - sx * 6, y - sy * 6, x + sx * 3, y + sy * 3, '#7fd8ff', { seed: Math.floor(p.t * 40), w: 0.5, branches: 1, depth: 3 }); break; }
      case 'web': GFX.dot(g, x, y, 6, '#ffffff', 0.25); break;
      case 'webline': break;
      case 'mystic': { GFX.hot(g, x, y, 7 * fl, '#ff9b2f'); FXDRAW.rune(g, x, y, 5, '#ffb04a', 0.9, p.spin, false); break; }
      case 'chrono': { GFX.hot(g, x, y, 7 * fl, '#7aa0ff'); GFX.ring(g, x, y, 4.5, 1, '#c0d0ff', 0.9); GFX.strokePts(g, [[x, y], [x + Math.cos(p.spin) * 3.5, y + Math.sin(p.spin) * 3.5]], 0.8, '#ffffff'); break; }
      case 'ring': { g.save(); g.translate(x, y); g.rotate(p.spin * 0.5); g.scale(1, 0.45); g.strokeStyle = '#4ab8ff'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 5, 0, TAU); g.stroke(); g.restore(); GFX.dot(g, x, y, 9, '#4ab8ff', 0.5); break; }
      case 'hex': { for (let i = 0; i < 4; i++) { const a = p.t * 9 + i * 1.57; GFX.dot(g, x + Math.cos(a) * 3, y + Math.sin(a) * 3, 4.5, '#ff2a4a', 0.7); } GFX.hot(g, x, y, 6 * fl, '#ff4a6a'); break; }
      case 'doombolt': { GFX.hot(g, x, y, 9 * fl, '#3aff7a'); streak(12, 3, '#3aff7a', 0.5); if (Math.floor(p.t * 30) % 2) GFX.bolt(g, null, x, y, x + U.rnd(-8, 8), y + U.rnd(-8, 8), '#8affb0', { seed: U.rint(1, 999), w: 0.45, branches: 0, depth: 3 }); break; }
      case 'witchfire': { for (let i = 0; i < 5; i++) GFX.dot(g, x - sx * i * 3 + Math.sin(p.t * 20 + i) * 1.4, y - sy * i * 3 - i * 1.1, 8 - i * 1.4, i % 2 ? '#b8ff5a' : '#3aff7a', 0.85 - i * 0.1); GFX.hot(g, x, y, 6 * fl, '#d8ffd0', 0.95); GFX.dot(g, x, y, 16, '#3aff7a', 0.3); break; }
      case 'power': { GFX.hot(g, x, y, 12 * fl, '#b48aff'); GFX.dot(g, x, y, 20, '#ff7ad9', 0.3); for (let i = 0; i < 3; i++) { const a = p.t * 12 + i * 2.1; GFX.dot(g, x + Math.cos(a) * 6, y + Math.sin(a) * 6, 3, '#e0c0ff', 0.8); } break; }
      case 'cosmic': { GFX.hot(g, x, y, 11 * fl, '#ffe27a'); GFX.starburst(g, x, y, 1.5, 9, 4, p.t * 4, '#fff3c0', 0.8); GFX.dot(g, x, y, 16, '#9ff7ff', 0.3); break; }
      case 'fire': { GFX.hot(g, x, y, 9 * fl, '#ffb03a'); GFX.dot(g, x - sx * 5, y - sy * 5, 7, '#ff6a1f', 0.6); GFX.dot(g, x - sx * 10, y - sy * 10 - 2, 5, '#ff3a1a', 0.4); break; }
      case 'force': GFX.dot(g, x, y, 10, '#bff6ff', 0.4); break;
      case 'disc': GFX.dot(g, x, y, 6, '#ff3a3a', 0.4); break;
      case 'dagger': GFX.dot(g, x, y, 5, '#5be38a', 0.35); break;
      case 'shard': GFX.dot(g, x, y, 5, '#c07bff', 0.35); break;
      case 'necro': { streak(10, 2.5, '#5be38a', 0.6); GFX.dot(g, x, y, 6, '#5be38a', 0.5); break; }
      case 'debris': GFX.dot(g, x, y, 12, '#c07bff', 0.25); break;
      case 'bands': { GFX.dot(g, x, y, 10, '#ff3a3a', 0.6); FXDRAW.rune(g, x, y, 6, '#ff6a3a', 0.8, p.spin, false); break; }
      case 'chaos': { for (let i = 0; i < 6; i++) GFX.dot(g, x + Math.sin(p.t * 20 + i) * 4, y - p.h / 2 + i * p.h / 5, 9, '#ff2a4a', 0.6); break; }
      case 'wave': GFX.dot(g, x, y, 9, '#ffffff', 0.25); break;
      case 'fist': break;
      default: GFX.hot(g, x, y, 6, '#ffffff');
    }
  },
  area(c, a) {
    const t = a.t / (a.dur + 14);
    if (a.r) {
      if (a.t <= 3) GFX.starburst(c, a.cx, a.cy, a.r * 0.1, a.r * 0.85, 12, a.t, '#ffffff', 0.6);
      c.globalAlpha = Math.max(0, 0.9 - t * 1.2); c.strokeStyle = '#ffffff'; c.lineWidth = 1.2 * (1 - t);
      c.beginPath(); c.arc(a.cx, a.cy, a.r * Math.min(1.12, 0.35 + t * 2.4), 0, TAU); c.stroke(); c.globalAlpha = 1;
    } else if (a.style === 'clap') {
      const ox = a.x + a.w / 2 - a.dir * a.w / 2, oy = a.y + a.h / 2;
      c.globalAlpha = Math.max(0, 1 - t); c.strokeStyle = '#ffffff'; c.lineWidth = 1.1 * (1 - t);
      for (let i = 0; i < 4; i++) { c.beginPath(); c.ellipse(ox + a.dir * (6 + i * 9 + t * 30), oy, 3 + i * 1.5 + t * 6, 9 + i * 6 + t * 10, 0, 0, TAU); c.stroke(); }
      c.globalAlpha = 1;
    } else if (a.style === 'hex') {
      /* the light pass draws the red field; here, nothing solid */
    } else { c.globalAlpha = Math.max(0, 0.45 - t); c.fillStyle = '#ffffff'; c.fillRect(a.x, a.y, a.w, a.h); c.globalAlpha = 1; }
  },
  areaGlow(g, a) {
    const t = a.t / (a.dur + 14), col = a.color || '#ffffff';
    if (a.r) {
      const k = Math.min(1, 0.35 + t * 2.4), fade = Math.max(0, 1 - t);
      GFX.dot(g, a.cx, a.cy, a.r * 1.5 * k, col, fade * 0.42);
      GFX.hot(g, a.cx, a.cy, a.r * 0.42 * (1 - t), col, fade * 0.8);
      GFX.ring(g, a.cx, a.cy, a.r * Math.min(1.12, k), 4 * fade + 0.5, col, fade);
      GFX.ring(g, a.cx, a.cy, a.r * Math.min(1.12, k) * 0.7, 2 * fade, '#ffffff', fade * 0.7);
    } else if (a.style === 'clap') {
      const ox = a.x + a.w / 2 - a.dir * a.w / 2, oy = a.y + a.h / 2;
      GFX.dot(g, ox + a.dir * a.w * 0.4, oy, a.w * 0.8, '#dff4ff', Math.max(0, 0.7 - t));
    } else if (a.style === 'hex') {
      const fade = Math.max(0, 1 - t);
      for (let i = 0; i < 9; i++) {
        const u = (i / 9 + t * 1.5) % 1, px = a.x + a.w * (0.15 + ((i * 37) % 70) / 100), py = a.y + a.h * (1 - u);
        GFX.dot(g, px + Math.sin(a.t * 0.3 + i) * 4, py, 9, i % 2 ? '#ff2a4a' : '#ff6a8a', fade * 0.7);
      }
      GFX.dot(g, a.x + a.w / 2, a.y + a.h * 0.6, a.w * 0.9, '#c8102e', fade * 0.5);
    } else GFX.dot(g, a.x + a.w / 2, a.y + a.h / 2, Math.max(a.w, a.h) * 0.7, col, Math.max(0, 0.6 - t));
  },
  STRIKE_COL: { lightning: '#9fdcff', odin: '#ffd76a', doom: '#3aff7a', pillar: '#ffe27a', spikes: '#5be38a', fist: '#6a92ff', curse: '#3aff7a' },
  /* the tongues of a witchfire eruption, as one path (solid and light passes share it) */
  flames(c, s, fl, sc, rise, fade) {
    const rnd = U.seeded(s.seed), n = 7;
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1) - 0.5, bx = s.x + u * s.w * 1.1, h = (34 + rnd() * 56) * (1 - Math.abs(u) * 0.9) * rise * (0.5 + fade * 0.5) * sc, bw = (4.5 + rnd() * 3) * sc;
      const sway = Math.sin(s.t * 0.45 + i * 1.7) * 5 * sc;
      c.moveTo(bx - bw, fl); c.quadraticCurveTo(bx - bw * 1.1, fl - h * 0.55, bx + sway, fl - h); c.quadraticCurveTo(bx + bw * 1.1, fl - h * 0.55, bx + bw, fl); c.closePath();
    }
  },
  strike(c, s, bt) {
    const fl = bt.stage.floor, warn = s.t < s.hitAt, k = (s.t - s.hitAt) / (s.dur || 16);
    if (FXDRAW.ST[s.style]) { FXDRAW.ST[s.style].draw(c, s, fl, warn, k); return; }
    if (s.style === 'fist') {
      const y = warn ? -40 + (s.t / s.hitAt) * (fl - 30) : fl - 24;
      if (!warn && k > 1) return;
      c.globalAlpha = warn ? 1 : Math.max(0, 1 - k);
      c.beginPath(); c.rect(s.x - 5, y - 60, 10, 60); c.fillStyle = '#2a5bd7'; c.fill(); c.lineWidth = 0.8; c.strokeStyle = '#0a0710'; c.stroke();
      GFX.rr(c, s.x - s.w / 2, y, s.w, 24, 6); c.fillStyle = '#1b1d24'; c.fill(); c.stroke();
      c.fillStyle = '#3a3d48'; for (let i = 0; i < 4; i++) GFX.rr(c, s.x - s.w / 2 + 2 + i * (s.w - 4) / 4, y + 2, (s.w - 4) / 4 - 1.5, 7, 2), c.fill();
      c.globalAlpha = 1; return;
    }
    if (warn) return;
    if (s.style === 'spikes') {
      c.globalAlpha = Math.max(0, 1 - Math.max(0, k - 0.4) * 1.6);
      for (let i = 0; i < 7; i++) {
        const sx = s.x - s.w / 2 + i * s.w / 7, h = (i % 2 ? 26 : 40) * Math.min(1, (s.t - s.hitAt) / 3);
        c.beginPath(); c.moveTo(sx, fl); c.lineTo(sx + s.w / 14 + (i - 3) * 0.6, fl - h); c.lineTo(sx + s.w / 7, fl); c.closePath();
        c.fillStyle = '#141a16'; c.fill(); c.lineWidth = 0.5; c.strokeStyle = '#0a0710'; c.stroke();
        c.strokeStyle = '#5be38a'; c.lineWidth = 0.3; c.beginPath(); c.moveTo(sx + 1, fl); c.lineTo(sx + s.w / 14 + (i - 3) * 0.6, fl - h + 1); c.stroke();
      }
      c.globalAlpha = 1;
    } else if (s.style === 'lightning' || s.style === 'doom' || s.style === 'odin') {
      if (k < 0.6) { const pts = GFX.boltPts(s.x, -30, s.x, fl, 0.12, U.seeded(s.seed + Math.floor(s.t / 2)), 6); GFX.strokePts(c, pts, 1.1, '#ffffff', 1 - k); }
    } else if (s.style === 'curse') {
      const rise = Math.min(1, (s.t - s.hitAt) / 5), fade = Math.max(0, 1 - k);
      c.globalAlpha = fade * 0.95; FXDRAW.flames(c, s, fl, 0.55, rise, fade); c.fillStyle = '#f2ffe8'; c.fill(); c.globalAlpha = 1;
    } else if (s.style === 'pillar') {
      c.globalAlpha = Math.max(0, 0.9 - k); c.fillStyle = '#ffffff'; c.fillRect(s.x - s.w * 0.12, -30, s.w * 0.24, fl + 30); c.globalAlpha = 1;
    }
  },
  strikeGlow(g, s, bt) {
    const fl = bt.stage.floor, warn = s.t < s.hitAt, col = FXDRAW.STRIKE_COL[s.style] || '#ffffff', k = (s.t - s.hitAt) / (s.dur || 16);
    if (FXDRAW.ST[s.style]) { FXDRAW.ST[s.style].glow(g, s, fl, warn, k); return; }
    if (warn) {
      const u = s.t / s.hitAt;
      if (s.style === 'lightning' || s.style === 'doom' || s.style === 'odin') { GFX.dot(g, s.x, fl, s.w * (0.8 + u), col, 0.25 + u * 0.4); GFX.dot(g, s.x, -6, 40, col, 0.25 * u + (Math.random() < 0.15 ? 0.3 : 0)); }
      else if (s.style === 'curse') { FXDRAW.rune(g, s.x, fl - 1, s.w * (0.7 + u * 0.7), col, 0.5 + u * 0.5, s.t * 0.08, true); FXDRAW.rune(g, s.x, fl - 1, s.w * (0.45 + u * 0.3), '#b8ff5a', u, -s.t * 0.12, true); GFX.dot(g, s.x, fl - 10, s.w * (0.6 + u), col, u * 0.35); }
      else if (s.style === 'pillar') FXDRAW.rune(g, s.x, fl - 1, s.w * (0.6 + u * 0.6), col, 0.4 + u * 0.6, s.t * 0.06, true);
      else if (s.style === 'spikes') GFX.dot(g, s.x, fl, s.w, col, 0.3 + u * 0.4);
      else if (s.style === 'fist') GFX.dot(g, s.x, fl, s.w, '#6a92ff', u * 0.35);
      return;
    }
    const fade = Math.max(0, 1 - k);
    if (s.style === 'lightning' || s.style === 'doom' || s.style === 'odin') {
      const odin = s.style === 'odin';
      if (k < 0.6) GFX.bolt(g, null, s.x, -30, s.x, fl, col, { seed: s.seed + Math.floor(s.t / 2), w: odin ? 2.2 : 1.6, a: 1 - k, branches: odin ? 5 : 3, rough: 0.12, depth: 6 });
      if (odin && k < 0.4) GFX.bolt(g, null, s.x + 6, -30, s.x - 4, fl, '#bff6ff', { seed: s.seed * 3 + Math.floor(s.t / 2), w: 1, a: (1 - k) * 0.7, branches: 2, rough: 0.16, depth: 5 });
      GFX.hot(g, s.x, fl - 4, (odin ? 34 : 26) * fade, col, fade); GFX.dot(g, s.x, fl, odin ? 56 : 40, col, fade * 0.5);
      if (odin) GFX.ring(g, s.x, fl - 2, 10 + (1 - fade) * 40, 1.4, '#fff3b0', fade * 0.8);
    } else if (s.style === 'curse') {
      const rise = Math.min(1, (s.t - s.hitAt) / 5);
      g.save(); g.globalAlpha = fade; FXDRAW.flames(g, s, fl, 1, rise, fade); g.fillStyle = col; g.fill(); g.globalAlpha = fade * 0.7; FXDRAW.flames(g, s, fl, 0.7, rise, fade); g.fillStyle = '#b8ff5a'; g.fill(); g.restore();
      GFX.hot(g, s.x, fl - 6, s.w * 1.5 * fade, col, fade); FXDRAW.rune(g, s.x, fl - 1, s.w * 1.4, col, fade, s.t * 0.08, true);
    } else if (s.style === 'pillar') {
      const top = -30;
      const gr = g.createLinearGradient(s.x - s.w, 0, s.x + s.w, 0);
      gr.addColorStop(0, U.rgba(col, 0)); gr.addColorStop(0.35, U.rgba(col, 0.55 * fade)); gr.addColorStop(0.5, U.rgba('#ffffff', 0.9 * fade)); gr.addColorStop(0.65, U.rgba(col, 0.55 * fade)); gr.addColorStop(1, U.rgba(col, 0));
      g.fillStyle = gr; g.fillRect(s.x - s.w, top, s.w * 2, fl - top);
      GFX.hot(g, s.x, fl - 4, s.w * 1.4 * fade, col, fade);
    } else if (s.style === 'spikes') GFX.dot(g, s.x, fl - 6, s.w * 1.2, col, fade * 0.6);
    else if (s.style === 'fist') GFX.dot(g, s.x, fl - 6, s.w * 1.4, '#ffffff', fade * 0.4);
  },
  /* how pale a colour is, 0 to 1: pale beams need a deeper sheath and less glow or they wash out on bright stages */
  pale(col) { const [r, g, b] = U.rgb(col); return U.clamp((Math.min(r, g, b) / 255 - 0.2) * 1.5 + (g > 200 ? 0.35 : 0), 0, 1); },
  /* a beam has a dark coloured sheath, ribbons of energy running down it and a thin white core, so it keeps its
     colour and shape however close the camera is */
  beam(c, b) {
    if (b.x0 === undefined) return;
    const th = b.m.h * b.f.scale, col = b.m.color, dir = b.x1 >= b.x0 ? 1 : -1, w = Math.abs(b.x1 - b.x0), t = b.t, pl = FXDRAW.pale(col), n = Math.max(6, Math.ceil(w / 14));
    const band = (h, amp, k, sp, fill, a) => {
      c.globalAlpha = a; c.fillStyle = fill; c.beginPath();
      const at = (i, s) => { const u = i / n, px = b.x0 + dir * w * u, open = Math.min(1, 0.35 + u * 9); return [px, b.y + s * h * open + Math.sin(u * w * k - t * sp + s) * amp * open]; };
      for (let i = 0; i <= n; i++) c.lineTo(...at(i, -1)); for (let i = n; i >= 0; i--) c.lineTo(...at(i, 1));
      c.closePath(); c.fill();
    };
    band(th * 0.6, th * 0.06, 0.07, 0.5, U.shade(col, -0.55 - pl * 0.15), 0.85);
    band(th * 0.44, th * 0.07, 0.1, 0.8, U.shade(col, -0.18 - pl * 0.3), 0.95);
    c.lineCap = 'round';
    for (let r = 0; r < 3; r++) {
      c.globalAlpha = 0.85; c.strokeStyle = r === 1 ? '#ffffff' : U.shade(col, 0.55); c.lineWidth = th * (r === 1 ? 0.05 : 0.08); c.beginPath();
      for (let i = 0; i <= n * 2; i++) { const u = i / (n * 2), a = u * w * 0.075 - t * 0.75 + r * TAU / 3; c.lineTo(b.x0 + dir * w * u, b.y + Math.sin(a) * th * 0.36 * Math.min(1, u * 7)); }
      c.stroke();
    }
    band(th * 0.13, th * 0.03, 0.2, 1.4, '#ffffff', 1);
    c.globalAlpha = 1;
  },
  beamGlow(g, b) {
    if (b.x0 === undefined) return;
    const th = b.m.h * b.f.scale, col = b.m.color, wob = 1 + Math.sin(b.t * 0.9) * 0.12, x = Math.min(b.x0, b.x1), w = Math.abs(b.x1 - b.x0);
    const k = 1 - FXDRAW.pale(col) * 0.5, gr = g.createLinearGradient(0, b.y - th * 1.5, 0, b.y + th * 1.5);
    for (const [o, a] of [[0, 0], [0.26, 0.16], [0.4, 0.4], [0.5, 0.5], [0.6, 0.4], [0.74, 0.16], [1, 0]]) gr.addColorStop(o, U.rgba(col, a * k));
    g.save(); g.translate(0, b.y); g.scale(1, wob); g.translate(0, -b.y); g.fillStyle = gr; g.fillRect(x, b.y - th * 1.5, w, th * 3); g.restore();
    for (let i = 0; i < 5; i++) { const px = b.x0 + (b.x1 - b.x0) * ((b.t * 0.045 + i / 5) % 1); GFX.dot(g, px, b.y, th * 0.7, U.shade(col, 0.5), 0.3); }
    GFX.hot(g, b.x0, b.y, th * 0.95 * wob, col, 0.85); GFX.dot(g, b.x0, b.y, th * 2.6, col, 0.32);
    GFX.hot(g, b.x1, b.y, th * 0.75, col, 0.7);
  },
};
