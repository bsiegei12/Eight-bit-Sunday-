/* hud.js — health and power bars, player panels, ally strips and boss bars: glossy rounded bars with a damage
   trail, framed portraits, power meters that glow when the ultimate is ready. Drawn in screen units. */
'use strict';

const HUD = (() => {
  const ghost = new WeakMap();
  const OL = '#0b0714';
  /* a rounded bar: dark well, a white-then-red trail of recent damage, the gradient fill and a gloss line */
  function bar(ctx, x, y, w, h, frac, col, back = '#24182e', right = false, gfrac = null) {
    const r = Math.min(h / 2, 2.4);
    ctx.fillStyle = OL; GFX.rr(ctx, x - 0.9, y - 0.9, w + 1.8, h + 1.8, r + 0.9); ctx.fill();
    const bg = ctx.createLinearGradient(0, y, 0, y + h); bg.addColorStop(0, U.shade(back, -0.4)); bg.addColorStop(1, back);
    ctx.fillStyle = bg; GFX.rr(ctx, x, y, w, h, r); ctx.fill();
    frac = U.clamp(frac, 0, 1);
    ctx.save(); GFX.rr(ctx, x, y, w, h, r); ctx.clip();
    if (gfrac !== null && gfrac > frac) {
      const gw = w * U.clamp(gfrac, 0, 1), gx = right ? x + w - gw : x;
      const gg = ctx.createLinearGradient(0, y, 0, y + h); gg.addColorStop(0, '#ffffff'); gg.addColorStop(1, '#ff9aa8');
      ctx.fillStyle = gg; ctx.fillRect(gx, y, gw, h);
    }
    const fw = w * frac, fx = right ? x + w - fw : x;
    if (fw > 0) {
      const fg = ctx.createLinearGradient(0, y, 0, y + h); fg.addColorStop(0, U.shade(col, 0.45)); fg.addColorStop(0.45, col); fg.addColorStop(1, U.shade(col, -0.35));
      ctx.fillStyle = fg; ctx.fillRect(fx, y, fw, h);
      ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(fx, y + h * 0.14, fw, Math.max(0.4, h * 0.16));
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(right ? fx : fx + fw - 0.5, y, 0.5, h);
    }
    if (h >= 5) { ctx.fillStyle = 'rgba(0,0,0,0.28)'; for (let i = 1; i < 10; i++) ctx.fillRect(x + w * i / 10 - 0.2, y + h * 0.55, 0.4, h * 0.45); }
    ctx.restore();
  }
  const hpCol = fr => (fr > 0.5 ? '#4fe07f' : fr > 0.25 ? '#ffcc2a' : '#ff3e52');
  function ghostOf(f) { let g = ghost.get(f); if (g === undefined) g = f.hp; g = g > f.hp ? Math.max(f.hp, g - f.maxHp * 0.006) : f.hp; ghost.set(f, g); return g; }
  function tierPip(ctx, def, x, y, s = 1) {
    const T = TIERS[def.tier] || TIERS[1];
    ctx.fillStyle = OL; ctx.beginPath(); ctx.moveTo(x, y - 2.6 * s); ctx.lineTo(x + 2.6 * s, y); ctx.lineTo(x, y + 2.6 * s); ctx.lineTo(x - 2.6 * s, y); ctx.fill();
    ctx.fillStyle = T.col; ctx.beginPath(); ctx.moveTo(x, y - 1.8 * s); ctx.lineTo(x + 1.8 * s, y); ctx.lineTo(x, y + 1.8 * s); ctx.lineTo(x - 1.8 * s, y); ctx.fill();
  }
  function portrait(ctx, f, x, y, s = 1) {
    const def = f.def || f, p = SPR.portrait(def), sz = 18 * s, team = f.team === undefined ? (def.side === 'hero' ? 1 : 2) : f.team;
    const c0 = team === 1 ? '#2c4aa8' : '#8a1832', c1 = team === 1 ? '#0a1236' : '#2a0610', edge = team === 1 ? '#8fb4ff' : '#ff7a8a';
    ctx.save();
    ctx.fillStyle = OL; GFX.rr(ctx, x - 1, y - 1, sz + 2, sz + 2, 3.4); ctx.fill();
    const g = ctx.createLinearGradient(0, y, 0, y + sz); g.addColorStop(0, c0); g.addColorStop(1, c1);
    ctx.fillStyle = g; GFX.rr(ctx, x, y, sz, sz, 2.6); ctx.fill();
    GFX.rr(ctx, x, y, sz, sz, 2.6); ctx.clip();
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(p, 6, 4, 116, 116, x - sz * 0.04, y + sz * 0.02, sz * 1.08, sz * 1.08);
    if (f.alive === false) { ctx.fillStyle = 'rgba(10,6,16,0.6)'; ctx.fillRect(x, y, sz, sz); }
    ctx.restore();
    ctx.strokeStyle = edge; ctx.lineWidth = 0.6; GFX.rr(ctx, x + 0.3, y + 0.3, sz - 0.6, sz - 0.6, 2.4); ctx.stroke();
  }
  function heart(ctx, x, y, s, col) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.beginPath(); ctx.moveTo(0, 1.6); ctx.bezierCurveTo(-3.4, -0.8, -1.8, -3.6, 0, -1.6); ctx.bezierCurveTo(1.8, -3.6, 3.4, -0.8, 0, 1.6); ctx.closePath();
    ctx.lineWidth = 1; ctx.strokeStyle = OL; ctx.stroke(); ctx.fillStyle = col; ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.arc(-1.1, -1.5, 0.55, 0, TAU); ctx.fill();
    ctx.restore();
  }
  /* the key that fires attack 0, special 1, power 2 or ultimate 3 for this player */
  function keyOf(f, i) {
    if (INP.touchMode && f.human === 0) return ['A', 'S', 'P', 'ULT'][i];
    if (INP.twoP) return f.human === 1 ? ['J', 'K', 'L', 'I'][i] : ['F', 'G', 'H', 'R'][i];
    return ['J', 'K', 'L', 'I'][i];
  }
  /* the big panel for a human player: portrait, name, health, power, lives, cooldowns */
  function panel(ctx, f, x, y, o = {}) {
    const right = !!o.right, w = o.w || 110, now = performance.now() / 1000;
    const px = right ? x - 20 : x;
    portrait(ctx, f, px, y, 1.12);
    const bx = right ? x - 25 - w : x + 25, fr = f.hp / f.maxHp;
    const name = (o.label ? o.label + ' ' : '') + f.def.name, nx = right ? bx + w : bx;
    const nw = FONT.draw(ctx, name, right ? nx : nx + 6, y - 0.5, { c: '#ffffff', small: true, a: right ? 'right' : 'left', ol: OL });
    tierPip(ctx, f.def, right ? nx - nw - 4 : nx + 2, y + 2);
    bar(ctx, bx, y + 7, w, 6.4, fr, hpCol(fr), '#2a1a30', right, ghostOf(f) / f.maxHp);
    const full = f.power >= 100, pw = w - 30, pX = right ? bx + w - pw : bx;
    bar(ctx, pX, y + 16.4, pw, 3.4, f.power / 100, full ? (Math.floor(now * 8) % 2 ? '#ffd23a' : '#fff3b0') : '#3aa8ff', '#18183a', right);
    if (full && f.def.ult) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const sx = pX + ((now * 90) % (pw + 20)) - 10;
      GFX.dot(ctx, right ? pX + pw - (sx - pX) : sx, y + 18, 8, '#ffe9a0', 0.7); GFX.dot(ctx, pX + pw / 2, y + 18, pw * 0.6, '#ffb83a', 0.18 + Math.sin(now * 6) * 0.06);
      ctx.restore();
      FONT.draw(ctx, (f.human < 0 ? '' : keyOf(f, 3) + ': ') + 'ULTIMATE READY!', right ? bx + w : bx, y + 22.6, { c: '#ffd23a', small: true, a: right ? 'right' : 'left', ol: OL });
    }
    if (o.lives !== undefined) for (let i = 0; i < Math.min(o.lives, 6); i++) heart(ctx, right ? x - 3 - i * 6 : px + 3 + i * 6, y + 25, 1, '#ff4a6a');
    if (o.cds === false) return;
    const cds = [[keyOf(f, 1), f.cd.spc, f.def.spc], [keyOf(f, 2), f.cd.pow, f.def.pow]];
    let k = 0;
    for (const [lbl, cd, m] of cds) {
      if (!m) continue;
      const ready = cd <= 0, xx = right ? bx + k * 13 : bx + w - 24 + k * 13, yy = y + 15;
      ctx.fillStyle = OL; GFX.rr(ctx, xx - 0.8, yy - 0.8, 11.6, 9.6, 2.4); ctx.fill();
      const cg = ctx.createLinearGradient(0, yy, 0, yy + 8); cg.addColorStop(0, ready ? '#3ac86a' : '#4a3a52'); cg.addColorStop(1, ready ? '#14602e' : '#241a2a');
      ctx.fillStyle = cg; GFX.rr(ctx, xx, yy, 10, 8, 1.8); ctx.fill();
      if (!ready) {
        const k2 = 1 - cd / (m.cd || 1);
        ctx.save(); GFX.rr(ctx, xx, yy, 10, 8, 1.8); ctx.clip(); ctx.fillStyle = 'rgba(160,140,190,0.45)';
        ctx.beginPath(); ctx.moveTo(xx + 5, yy + 4); ctx.arc(xx + 5, yy + 4, 8, -Math.PI / 2, -Math.PI / 2 + TAU * k2); ctx.closePath(); ctx.fill(); ctx.restore();
      } else { ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(xx + 1, yy + 1, 8, 1); }
      if (f.human >= 0) FONT.draw(ctx, lbl, xx + 5, yy + 1.6, { c: ready ? '#ffffff' : '#a898b0', small: true, a: 'center' });
      k++;
    }
  }
  function mini(ctx, f, x, y) {
    const fr = f.alive ? f.hp / f.maxHp : 0;
    tierPip(ctx, f.def, x + 1.8, y + 2.2, 0.75);
    FONT.draw(ctx, f.def.short, x + 5, y, { c: f.alive ? '#dcecff' : '#6a6a7a', small: true, ol: OL });
    bar(ctx, x, y + 7, 44, 2.4, fr, hpCol(fr));
  }
  function boss(ctx, f, label) {
    const w = 300, x = (W - w) / 2, y = H - 13;
    const T = TIERS[f.def.tier] || TIERS[4];
    FONT.draw(ctx, label || f.def.name, x + 2, y - 11, { c: '#ffd0d0', s: 1.3, disp: true, ol: OL });
    FONT.draw(ctx, T.name, x + w - 2, y - 8, { c: T.col, small: true, a: 'right', ol: OL });
    const fr = f.hp / f.maxHp;
    bar(ctx, x, y, w, 6.4, fr, '#ff2e44', '#2a1420', false, ghostOf(f) / f.maxHp);
    ctx.fillStyle = '#ffd23a'; for (const ex of [x - 3, x + w + 3]) { ctx.beginPath(); ctx.moveTo(ex, y - 1); ctx.lineTo(ex + 2.4, y + 3.2); ctx.lineTo(ex, y + 7.4); ctx.lineTo(ex - 2.4, y + 3.2); ctx.fill(); }
  }
  function center(ctx, text, y, col = '#ffffff', s = 1) { FONT.draw(ctx, text, W / 2, y, { c: col, a: 'center', s, ol: OL }); }
  function hint(ctx, text, y = H - 9) {
    const w = FONT.width(text, 1, true) + 14;
    ctx.fillStyle = 'rgba(8,5,16,0.6)'; GFX.rr(ctx, W / 2 - w / 2, y - 3, w, 11, 5.5); ctx.fill();
    FONT.draw(ctx, text, W / 2, y, { c: '#e8e0f4', a: 'center', small: true, ol: OL });
  }
  return { bar, panel, mini, boss, center, hint, portrait, hpCol, keyOf, heart, tierPip };
})();
