/* hud.js — health and power bars, player panels, ally strips and boss bars, drawn on the game canvas. */
'use strict';

const HUD = (() => {
  const ghost = new WeakMap();
  const OL = '#120c1c';
  function bar(ctx, x, y, w, h, frac, col, back = '#2a1a2e', right = false, gfrac = null) {
    ctx.fillStyle = OL; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = back; ctx.fillRect(x, y, w, h);
    frac = U.clamp(frac, 0, 1);
    if (gfrac !== null && gfrac > frac) { ctx.fillStyle = '#ffffff'; const gw = Math.round(w * U.clamp(gfrac, 0, 1)); ctx.fillRect(right ? x + w - gw : x, y, gw, h); }
    const fw = Math.round(w * frac);
    ctx.fillStyle = col; ctx.fillRect(right ? x + w - fw : x, y, fw, h);
    ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillRect(right ? x + w - fw : x, y, fw, 1);
  }
  const hpCol = fr => (fr > 0.5 ? '#5be38a' : fr > 0.25 ? '#ffd23a' : '#ff4a5a');
  function ghostOf(f) { let g = ghost.get(f); if (g === undefined) g = f.hp; g = g > f.hp ? Math.max(f.hp, g - f.maxHp * 0.006) : f.hp; ghost.set(f, g); return g; }
  function portrait(ctx, f, x, y, s = 1) {
    const p = SPR.portrait(f.def), sz = Math.round(16 * s);
    ctx.fillStyle = OL; ctx.fillRect(x - 1, y - 1, sz + 2, sz + 2);
    ctx.fillStyle = f.team === 1 ? '#1a2a5a' : '#4a0e1e'; ctx.fillRect(x, y, sz, sz);
    ctx.drawImage(p, 0, 0, p.width, p.height, x, y, sz, sz);
  }
  /* the key that fires attack 0, special 1, power 2 or ultimate 3 for this player */
  function keyOf(f, i) {
    if (INP.touchMode && f.human === 0) return ['A', 'S', 'P', 'ULT'][i];
    if (INP.twoP) return f.human === 1 ? ['J', 'K', 'L', 'I'][i] : ['F', 'G', 'H', 'R'][i];
    return ['J', 'K', 'L', 'I'][i];
  }
  /* the big panel for a human player: portrait, name, health, power, lives */
  function panel(ctx, f, x, y, o = {}) {
    const right = !!o.right, w = o.w || 110;
    const px = right ? x - 18 : x;
    portrait(ctx, f, px, y, 1.125);
    const bx = right ? x - 22 - w : x + 22;
    const fr = f.hp / f.maxHp;
    FONT.draw(ctx, (o.label ? o.label + ' ' : '') + f.def.name, right ? bx + w : bx, y, { c: '#ffffff', small: true, a: right ? 'right' : 'left', ol: OL });
    bar(ctx, bx, y + 7, w, 6, fr, hpCol(fr), '#2a1a2e', right, ghostOf(f) / f.maxHp);
    const full = f.power >= 100, pw = w - 30;
    bar(ctx, right ? bx + w - pw : bx, y + 16, pw, 3, f.power / 100, full ? (Math.floor(performance.now() / 120) % 2 ? '#ffd23a' : '#fff3b0') : '#4ab8ff', '#1a1a3a', right);
    if (full && f.def.ult) FONT.draw(ctx, (f.human < 0 ? '' : keyOf(f, 3) + ': ') + 'ULTIMATE READY!', right ? bx + w : bx, y + 22, { c: '#ffd23a', small: true, a: right ? 'right' : 'left', ol: OL });
    if (o.lives !== undefined) { let s = ''; for (let i = 0; i < o.lives; i++) s += '♥'; FONT.draw(ctx, s, right ? x - 20 : x, y + 21, { c: '#ff4a6a', small: true, a: right ? 'right' : 'left', ol: OL }); }
    const cds = [[keyOf(f, 1), f.cd.spc, f.def.spc], [keyOf(f, 2), f.cd.pow, f.def.pow]];
    let k = 0;
    for (const [lbl, cd, m] of cds) {
      if (!m) continue;
      const ready = cd <= 0, xx = right ? bx + k * 14 : bx + w - 24 + k * 14;
      if (o.cds === false) break;
      ctx.fillStyle = OL; ctx.fillRect(xx - 1, y + 15, 12, 8); ctx.fillStyle = ready ? '#2a6a3a' : '#3a2a3a'; ctx.fillRect(xx, y + 16, 10, 6);
      if (!ready) { ctx.fillStyle = '#6a4a6a'; ctx.fillRect(xx, y + 16, Math.round(10 * (1 - cd / (m.cd || 1))), 6); }
      if (f.human >= 0) FONT.draw(ctx, lbl, xx + 3, y + 17, { c: ready ? '#ffffff' : '#9a8a9a', small: true });
      k++;
    }
  }
  function mini(ctx, f, x, y) {
    const fr = f.alive ? f.hp / f.maxHp : 0;
    FONT.draw(ctx, f.def.short, x, y, { c: f.alive ? '#cfe8ff' : '#6a6a7a', small: true, ol: OL });
    bar(ctx, x, y + 7, 44, 2, fr, hpCol(fr));
  }
  function boss(ctx, f, label) {
    const w = 300, x = (W - w) / 2, y = H - 14;
    FONT.draw(ctx, label || f.def.name, x, y - 9, { c: '#ffb0b0', small: true, ol: OL });
    const fr = f.hp / f.maxHp;
    bar(ctx, x, y, w, 6, fr, '#ff3a4a', '#2a1a2e', false, ghostOf(f) / f.maxHp);
  }
  function center(ctx, text, y, col = '#ffffff', s = 1) { FONT.draw(ctx, text, W / 2, y, { c: col, a: 'center', s, ol: OL }); }
  function hint(ctx, text, y = H - 9) { FONT.draw(ctx, text, W / 2, y, { c: '#d8d0e8', a: 'center', small: true, ol: OL }); }
  return { bar, panel, mini, boss, center, hint, portrait, hpCol, keyOf };
})();
