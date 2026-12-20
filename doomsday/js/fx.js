/* fx.js — particles, hit sparks, damage numbers, after-images, and the look of every projectile, area, strike and beam. */
'use strict';

class FXSys {
  constructor() { this.p = []; }
  add(o) { if (this.p.length < 700) this.p.push(Object.assign({ vx: 0, vy: 0, g: 0, life: 0.5, size: 1, k: 'px' }, o, { max: o.life || 0.5 })); }
  dust(x, y, n = 3) { for (let i = 0; i < n; i++) this.add({ x: x + U.rnd(-5, 5), y: y - 1, vx: U.rnd(-50, 50), vy: U.rnd(-40, -5), life: U.rnd(0.25, 0.5), color: U.pick(['#d9d2c0', '#a89f8a', '#efe8d8']), size: U.pick([1, 2]) }); }
  puff(x, y, color) { this.add({ x, y, vx: U.rnd(-15, 15), vy: U.rnd(-30, -5), life: U.rnd(0.2, 0.45), color, size: U.pick([1, 2]) }); }
  spark(x, y, color, n = 4) { for (let i = 0; i < n; i++) { const a = U.rnd(0, Math.PI * 2), s = U.rnd(60, 160); this.add({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: U.rnd(0.12, 0.3), color, size: 1 }); } }
  hit(x, y, color, n = 6) {
    this.add({ k: 'star', x, y, life: 0.12, color, size: n > 8 ? 9 : 6 });
    for (let i = 0; i < n; i++) { const a = U.rnd(0, Math.PI * 2), s = U.rnd(80, 220); this.add({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: U.rnd(0.1, 0.25), color: i % 3 ? color : '#ffd23a', size: U.pick([1, 2]) }); }
  }
  burst(x, y, color, n = 12) { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, s = U.rnd(60, 140); this.add({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: U.rnd(0.25, 0.5), color, size: 2 }); } this.ring(x, y, 14, color); }
  ring(x, y, r, color) { this.add({ k: 'ring', x, y, r, life: 0.3, color }); }
  num(x, y, v, color) { this.add({ k: 'num', x: x + U.rnd(-4, 4), y, vy: -40, life: 0.7, color, txt: String(v) }); }
  text(x, y, txt, color) { this.add({ k: 'text', x, y, vy: -18, life: 1.3, color, txt }); }
  ghost(f, color) { const [pose, fr] = f.pose(); this.add({ k: 'ghost', x: f.x, y: f.y, life: 0.22, color, img: SPR.get(f.def, pose, fr, f.bareT > 0), face: f.face, scale: f.scale, def: f.def }); }
  converge(x, y, color) { const a = U.rnd(0, Math.PI * 2), d = U.rnd(18, 30); this.add({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: -Math.cos(a) * d * 4, vy: -Math.sin(a) * d * 4, life: 0.22, color, size: 1 }); }
  line(x0, y0, x1, y1, color, frames = 8) { this.add({ k: 'line', x: x0, y: y0, x1, y1, life: frames / 60, color }); }
  portal(x, y, color) { this.add({ k: 'portal', x, y, life: 0.45, color }); for (let i = 0; i < 10; i++) this.spark(x, y, color, 1); }
  quake(S) { for (let i = 0; i < 26; i++) this.add({ x: U.rnd(S.left, S.right), y: S.floor - 1, vx: U.rnd(-20, 20), vy: U.rnd(-160, -60), g: 500, life: U.rnd(0.4, 0.8), color: U.pick(['#8a7a62', '#b8a888', '#5e5242']), size: U.pick([1, 2, 3]) }); }
  dustOff(e) { for (let i = 0; i < 24; i++) this.add({ x: e.x + U.rnd(-6, 6), y: e.y - U.rnd(0, e.h), vx: U.rnd(20, 70), vy: U.rnd(-40, 0), life: U.rnd(0.6, 1.4), color: U.pick(['#8a6f58', '#5e4a3c', '#b3967a']), size: 1 }); }
  trail(p) {
    const c = TRAIL[p.pk]; if (!c || Math.random() > 0.7) return;
    this.add({ x: p.x - U.sign(p.vx) * 3 + U.rnd(-1, 1), y: p.y + U.rnd(-1, 1), vx: -p.vx * 0.05, vy: U.rnd(-10, 10), life: U.rnd(0.1, 0.25), color: U.pick(c), size: U.pick([1, 2]) });
  }
  update() {
    for (const q of this.p) { q.life -= DT; q.x += q.vx * DT; q.y += q.vy * DT; q.vy += q.g * DT; if (q.k === 'px') { q.vx *= 0.96; } }
    this.p = this.p.filter(q => q.life > 0);
  }
  draw(ctx) {
    for (const q of this.p) {
      const t = q.life / q.max;
      if (q.k === 'px') { ctx.fillStyle = q.color; const s = q.size; ctx.fillRect(Math.round(q.x - s / 2), Math.round(q.y - s / 2), s, s); }
      else if (q.k === 'ring') { ctx.strokeStyle = q.color; ctx.globalAlpha = t; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (1.4 - t * 0.9), 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1; }
      else if (q.k === 'star') { const s = q.size * (0.5 + t); ctx.fillStyle = q.color; ctx.fillRect(Math.round(q.x - s), Math.round(q.y), Math.round(s * 2), 1); ctx.fillRect(Math.round(q.x), Math.round(q.y - s), 1, Math.round(s * 2)); ctx.fillRect(Math.round(q.x - s / 2), Math.round(q.y - s / 2), Math.round(s), Math.round(s)); }
      else if (q.k === 'num') FONT.draw(ctx, q.txt, q.x, q.y, { c: q.color, a: 'center', small: true, ol: '#120c1c' });
      else if (q.k === 'text') { if (t > 0.15 || Math.floor(q.life * 20) % 2) FONT.draw(ctx, q.txt, q.x, q.y, { c: q.color, a: 'center', ol: '#120c1c' }); }
      else if (q.k === 'ghost') {
        ctx.save(); ctx.globalAlpha = t * 0.5; ctx.translate(Math.round(q.x), Math.round(q.y)); if (q.face < 0) ctx.scale(-1, 1);
        const a = SPR.anchor(q.def), s = q.scale; ctx.drawImage(SPR.white(q.img, q.color), -Math.round(a.ox * s), -Math.round(a.oy * s), Math.round(q.img.width * s), Math.round(q.img.height * s)); ctx.restore();
      }
      else if (q.k === 'line') { ctx.strokeStyle = q.color; ctx.globalAlpha = t; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x1, q.y1); ctx.stroke(); ctx.globalAlpha = 1; }
      else if (q.k === 'portal') {
        ctx.save(); ctx.translate(q.x, q.y); ctx.strokeStyle = q.color; ctx.globalAlpha = Math.min(1, t * 2);
        for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.ellipse(0, 0, 7 + i * 4, 13 + i * 5, 0, q.life * 10 + i, q.life * 10 + i + Math.PI * 1.6); ctx.stroke(); }
        ctx.restore();
      }
    }
  }
}

const TRAIL = {
  repulsor: ['#9ff7ff', '#ffffff'], missile: ['#ffb03a', '#ff6a1f', '#bbbbbb'], fire: ['#ffb03a', '#ff6a1f', '#ffe066'], photon: ['#ffd76a', '#fff3b0'],
  mystic: ['#ff9b2f', '#ffd27a'], hex: ['#ff4a6a', '#c8102e'], doombolt: ['#3aff7a', '#a0ffc0'], power: ['#b48aff', '#ff7ad9'], cosmic: ['#ffe27a', '#9ff7ff', '#ffffff'],
  chrono: ['#7aa0ff', '#c07bff'], bite: ['#7fd8ff'], ring: ['#ffd23a'], necro: ['#5be38a'], force: ['#bff6ff'], chaos: ['#ff4a6a', '#ff9bb0'],
};

/* how each attack entity looks */
const FXDRAW = {
  proj(ctx, p) {
    const x = Math.round(p.x), y = Math.round(p.y), d = U.sign(p.vx) || 1;
    const R = (cx, cy, r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); };
    const px = (dx, dy, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x + dx, y + dy, w, h); };
    switch (p.pk) {
      case 'shield': { const s = Math.abs(Math.cos(p.spin)) * 0.6 + 0.4; ctx.save(); ctx.translate(x, y); ctx.scale(s, 1); R(0, 0, 5, '#c8202a'); R(0, 0, 3.8, '#f2f2f2'); R(0, 0, 2.6, '#c8202a'); R(0, 0, 1.6, '#2a49b8'); ctx.fillStyle = '#fff'; ctx.fillRect(-0.5, -0.5, 1, 1); ctx.restore(); break; }
      case 'hammer': { ctx.save(); ctx.translate(x, y); ctx.rotate(p.spin); ctx.fillStyle = '#6b4a2b'; ctx.fillRect(-1, 0, 2, 6); ctx.fillStyle = '#8d949e'; ctx.fillRect(-4, -4, 8, 5); ctx.fillStyle = '#c9ced6'; ctx.fillRect(-4, -4, 8, 1); ctx.restore(); break; }
      case 'repulsor': R(x, y, 4, 'rgba(159,247,255,0.45)'); R(x, y, 2.5, '#e9fdff'); break;
      case 'photon': R(x, y, 5, 'rgba(255,215,106,0.45)'); R(x, y, 3, '#fff3b0'); break;
      case 'missile': { const a = Math.atan2(p.vy, p.vx); ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = '#c9ced6'; ctx.fillRect(-3, -1, 6, 2); ctx.fillStyle = '#c8202a'; ctx.fillRect(2, -1, 2, 2); ctx.fillStyle = '#ffb03a'; ctx.fillRect(-5, -1, 2, 2); ctx.restore(); break; }
      case 'bite': px(-3, -1, 6, 2, '#7fd8ff'); px(d > 0 ? 2 : -3, -2, 2, 4, '#e9fdff'); break;
      case 'web': px(-2, -2, 5, 5, '#f4f4f4'); px(-1, -3, 3, 7, '#f4f4f4'); px(-3, -1, 7, 3, '#f4f4f4'); px(0, 0, 1, 1, '#c8c8c8'); break;
      case 'webline': case 'fist': {
        const o = p.owner, h = o ? o.hand() : { x, y };
        ctx.strokeStyle = p.pk === 'fist' ? '#2a5bd7' : '#f4f4f4'; ctx.lineWidth = p.pk === 'fist' ? 3 : 1; ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(x, y); ctx.stroke(); ctx.lineWidth = 1;
        if (p.pk === 'fist') { px(-3, -3, 6, 6, '#1b1d24'); px(-2, -2, 4, 1, '#3a3d48'); } else px(-2, -2, 4, 4, '#f4f4f4');
        break;
      }
      case 'mystic': case 'chrono': case 'ring': {
        const c = p.pk === 'mystic' ? '#ff9b2f' : p.pk === 'chrono' ? '#7aa0ff' : '#ffd23a';
        ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.stroke(); ctx.lineWidth = 1;
        if (p.pk === 'mystic') { ctx.save(); ctx.translate(x, y); ctx.rotate(p.spin); ctx.fillStyle = '#ffe0a0'; ctx.fillRect(-1, -5, 2, 10); ctx.fillRect(-5, -1, 10, 2); ctx.restore(); }
        else R(x, y, 1.5, p.pk === 'ring' ? '#6fd3ff' : '#c07bff');
        break;
      }
      case 'hex': { const r = 4 + Math.sin(p.t * 20); R(x, y, r + 1, 'rgba(255,60,90,0.4)'); R(x, y, r - 1, '#ff4a6a'); R(x, y, 1.5, '#ffd0da'); break; }
      case 'doombolt': R(x, y, 5, 'rgba(58,255,122,0.35)'); R(x, y, 3, '#3aff7a'); R(x, y, 1.5, '#eaffef'); break;
      case 'power': R(x, y, 6, 'rgba(180,138,255,0.4)'); R(x, y, 4, '#b48aff'); R(x, y, 2, '#ffd0f4'); break;
      case 'cosmic': R(x, y, 6, 'rgba(255,226,122,0.4)'); R(x, y, 3.5, '#ffe27a'); R(x, y, 2, '#ffffff'); break;
      case 'fire': R(x, y, 5, 'rgba(255,106,31,0.5)'); R(x, y, 3.5, '#ffb03a'); R(x, y, 2, '#fff2a8'); break;
      case 'force': { ctx.fillStyle = 'rgba(191,246,255,0.35)'; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#e8fdff'; ctx.stroke(); break; }
      case 'disc': { ctx.save(); ctx.translate(x, y); ctx.scale(Math.abs(Math.cos(p.spin)) * 0.7 + 0.3, 1); R(0, 0, 3, '#e0303a'); R(0, 0, 1.3, '#ffd0d0'); ctx.restore(); break; }
      case 'rock': R(x, y, 5, '#8a6a4a'); px(-3, -3, 3, 2, '#a88a6a'); px(1, 1, 2, 2, '#5e4630'); break;
      case 'dagger': { const a = Math.atan2(p.vy, p.vx); ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = '#dfe4ec'; ctx.fillRect(-2, -0.5, 7, 1); ctx.fillStyle = '#d8b23a'; ctx.fillRect(-4, -1.5, 2, 3); ctx.restore(); break; }
      case 'shard': { const a = Math.atan2(p.vy, p.vx); ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = '#c9ced6'; ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(-4, -2); ctx.lineTo(-4, 2); ctx.fill(); ctx.restore(); break; }
      case 'necro': { const a = Math.atan2(p.vy, p.vx); ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = '#1a2a1e'; ctx.fillRect(-5, -1, 10, 3); ctx.fillStyle = '#5be38a'; ctx.fillRect(-5, -1, 10, 1); ctx.fillStyle = '#3d3d3d'; ctx.fillRect(-7, -2, 2, 5); ctx.restore(); break; }
      case 'laser': px(-4, 0, 8, 1, '#ff5a5a'); px(-2, -1, 4, 3, 'rgba(255,90,90,0.5)'); break;
      case 'debris': { ctx.save(); ctx.translate(x, y); ctx.rotate(p.spin * 0.3); ctx.fillStyle = '#6b7480'; ctx.fillRect(-6, -2, 12, 4); ctx.fillStyle = '#9aa3b0'; ctx.fillRect(-6, -2, 12, 1); ctx.fillStyle = '#3d434c'; ctx.fillRect(-4, 0, 2, 1); ctx.fillRect(2, 0, 2, 1); ctx.restore(); break; }
      case 'chaos': {
        ctx.save(); ctx.globalAlpha = 0.75;
        for (let i = 0; i < p.h; i += 2) { const off = Math.sin(p.t * 25 + i * 0.4) * 3; ctx.fillStyle = i % 4 ? '#ff4a6a' : '#ff9bb0'; ctx.fillRect(x - p.w / 2 + off, y - p.h / 2 + i, p.w * 0.7, 2); }
        ctx.restore(); break;
      }
      case 'wave': px(-6, 0, 12, 6, 'rgba(255,255,255,0.5)'); px(-4, -4, 8, 4, 'rgba(217,210,192,0.7)'); px(-2, -7, 4, 3, 'rgba(255,255,255,0.6)'); break;
      default: R(x, y, 3, '#ffffff');
    }
  },
  area(ctx, a) {
    const t = a.t / (a.dur + 14);
    if (a.r) {
      const c = a.color || '#ffffff';
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.fillStyle = U.rgba(c, 0.25); ctx.beginPath(); ctx.arc(a.cx, a.cy, a.r * Math.min(1, t * 3), 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(a.cx, a.cy, a.r * Math.min(1.1, t * 3.3), 0, Math.PI * 2); ctx.stroke(); ctx.lineWidth = 1;
      ctx.restore();
    } else if (a.style === 'clap') {
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - t); ctx.strokeStyle = '#ffffff';
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(a.x + a.w / 2 - a.dir * a.w / 2, a.y + a.h / 2, 6 + i * 8 + t * 30, 10 + i * 6, 0, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
    } else if (a.style === 'hex') {
      ctx.save(); ctx.globalAlpha = Math.max(0, 0.8 - t); ctx.fillStyle = '#ff4a6a'; ctx.fillRect(a.x, a.y, a.w, a.h); ctx.globalAlpha = Math.max(0, 1 - t); ctx.strokeStyle = '#ffd0da'; ctx.strokeRect(a.x + 0.5, a.y + 0.5, a.w - 1, a.h - 1); ctx.restore();
    } else { ctx.save(); ctx.globalAlpha = Math.max(0, 0.5 - t); ctx.fillStyle = '#ffffff'; ctx.fillRect(a.x, a.y, a.w, a.h); ctx.restore(); }
  },
  strike(ctx, s, bt) {
    const fl = bt.stage.floor, warn = s.t < s.hitAt;
    const col = { lightning: '#bff6ff', doom: '#3aff7a', pillar: '#ffe27a', spikes: '#5be38a', fist: '#2a5bd7' }[s.style] || '#ffffff';
    if (warn) {
      if (s.style === 'fist') {
        const k = s.t / s.hitAt, y = -40 + k * (fl - 30);
        ctx.fillStyle = '#1b1d24'; ctx.fillRect(s.x - s.w / 2, y, s.w, 24); ctx.fillStyle = '#3a3d48'; ctx.fillRect(s.x - s.w / 2, y, s.w, 3);
        ctx.fillStyle = '#2a5bd7'; ctx.fillRect(s.x - 5, y - 40, 10, 40);
      }
      if (Math.floor(s.t / 3) % 2) { ctx.fillStyle = U.rgba(col, 0.35); ctx.fillRect(s.x - s.w / 2, fl - 3, s.w, 3); }
      return;
    }
    const k = (s.t - s.hitAt) / 16; ctx.save(); ctx.globalAlpha = Math.max(0, 1 - k);
    if (s.style === 'lightning' || s.style === 'doom') {
      ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.beginPath(); let x = s.x + U.rnd(-6, 6); ctx.moveTo(x, 0);
      for (let y = 0; y < fl; y += 18) { x = s.x + U.rnd(-7, 7); ctx.lineTo(x, y); } ctx.lineTo(s.x, fl); ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.stroke();
    } else if (s.style === 'pillar') {
      ctx.fillStyle = U.rgba(col, 0.5); ctx.fillRect(s.x - s.w / 2, 0, s.w, fl); ctx.fillStyle = '#ffffff'; ctx.fillRect(s.x - s.w / 6, 0, s.w / 3, fl);
    } else if (s.style === 'spikes') {
      ctx.fillStyle = '#1a2a1e';
      for (let i = 0; i < 5; i++) { const sx = s.x - s.w / 2 + i * s.w / 5, h = (i % 2 ? 26 : 38) * Math.min(1, (s.t - s.hitAt) / 4); ctx.beginPath(); ctx.moveTo(sx, fl); ctx.lineTo(sx + s.w / 10, fl - h); ctx.lineTo(sx + s.w / 5, fl); ctx.fill(); }
      ctx.fillStyle = '#5be38a'; ctx.fillRect(s.x - s.w / 2, fl - 2, s.w, 2);
    } else if (s.style === 'fist') { ctx.fillStyle = '#1b1d24'; ctx.fillRect(s.x - s.w / 2, fl - 24, s.w, 24); ctx.fillStyle = '#2a5bd7'; ctx.fillRect(s.x - 5, 0, 10, fl - 24); }
    ctx.restore();
  },
  beam(ctx, b) {
    if (b.x0 === undefined) return;
    const th = b.m.h * b.f.scale, fl = Math.sin(b.t * 0.9) * 1.5, x = Math.min(b.x0, b.x1), w = Math.abs(b.x1 - b.x0);
    ctx.fillStyle = U.rgba(b.m.color, 0.45); ctx.fillRect(x, Math.round(b.y - th / 2 - fl), w, Math.round(th + fl * 2));
    ctx.fillStyle = b.m.color; ctx.fillRect(x, Math.round(b.y - th / 3), w, Math.round(th * 2 / 3));
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x, Math.round(b.y - th / 6), w, Math.max(1, Math.round(th / 3)));
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(b.x0, b.y, th * 0.6 + fl, 0, Math.PI * 2); ctx.fill();
  },
};
