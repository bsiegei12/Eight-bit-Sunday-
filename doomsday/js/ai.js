/* ai.js — the CPU. A brain reads the fight every few frames (its reaction time) and presses buttons on its fighter's
   pad: chase, combo, guard, dodge shots, pick the right special for the range, and fire the ultimate when it pays. */
'use strict';

const AI_LV = {
  easy: { react: 20, aggr: 0.45, block: 0.05, spc: 0.1, combo: 0.45, dodge: 0.05, ult: 0.15 },
  normal: { react: 11, aggr: 0.72, block: 0.16, spc: 0.2, combo: 0.75, dodge: 0.18, ult: 0.3 },
  hard: { react: 6, aggr: 0.86, block: 0.3, spc: 0.3, combo: 0.92, dodge: 0.34, ult: 0.5 },
  legend: { react: 3, aggr: 0.95, block: 0.42, spc: 0.38, combo: 1, dodge: 0.5, ult: 0.7 },
  minion: { react: 24, aggr: 0.5, block: 0.02, spc: 0.08, combo: 0.3, dodge: 0.03, ult: 0 },
};
const GLOBAL_ULTS = new Set(['storm', 'freeze', 'nova', 'snap', 'quake', 'summon', 'buff', 'strike', 'tram']);

class Brain {
  constructor(f, level) { this.f = f; this.level = level; this.L = AI_LV[level] || AI_LV.normal; this.wait = U.rint(0, 10); this.jh = 0; this.tg = null; this.goal = null; this.leader = null; }
  think(bt) {
    const f = this.f, p = f.pad;
    p.h.atk = p.h.spc = p.h.pow = p.h.ult = false;
    if (this.level === 'dummy' || !f.alive || bt.opts.freezeAI) { p.clear(); return; }
    if (this.jh > 0) { this.jh--; p.h.jump = true; } else p.h.jump = false;
    if (this.wait > 0) { this.wait--; return; }
    this.decide(bt);
  }
  target(bt) {
    const f = this.f; let best = null, bd = 1e9;
    for (const e of bt.fighters) {
      if (e.team === f.team || !e.alive) continue;
      const d = Math.abs(e.x - f.x) + Math.abs(e.cy - f.cy) * 1.4;
      if (e.st.invis > 0 && d > 50) continue;
      const w = d * (e.decoy ? 1.4 : 1) * (e.minion ? 1.35 : 1) * (e.human >= 0 ? (f.hero ? 0.5 : 0.85) : 1); // heroes in Doom Mode go for Doom himself
      if (w < bd) { bd = w; best = e; }
    }
    return best;
  }
  press(k) { this.f.pad.h[k] = true; }
  moveTo(x, tol = 6) { const p = this.f.pad, dx = x - this.f.x; p.h.left = dx < -tol; p.h.right = dx > tol; }
  decide(bt) {
    const f = this.f, p = f.pad, L = this.L;
    p.h.left = p.h.right = p.h.down = p.h.up = false;
    this.wait = L.react + U.rint(0, Math.ceil(L.react / 2));
    // incursion villains with a bomb job go for the bomb unless the hero is in the way
    if (this.goal && this.goal.armed) {
      const hero = this.target(bt);
      if (!hero || Math.abs(hero.x - f.x) > 70 || Math.random() < 0.3) {
        const gx = this.goal.x + (f.x < this.goal.x ? -10 : 10);
        // standing on a platform right above the goal: drop through it
        if (f.plat && f.onGround && this.goal.y > f.y + 20 && Math.abs(gx - f.x) < 40) { p.h.down = true; this.press('jump'); return; }
        if (Math.abs(gx - f.x) > 8) { this.moveTo(gx); if (this.goal.y < f.y - 30 && f.onGround) { this.jh = 10; } if (f.plat && this.goal.y > f.y + 20) { p.h.down = true; this.press('jump'); } return; }
        if (hero && Math.abs(hero.x - f.x) < 40) this.fight(bt, hero); else this.wait = 8;
        return;
      }
    }
    // healers mend whoever is hurt nearby before anything else
    const hm = f.def.pow;
    if (hm && hm.kind === 'heal' && f.cd.pow <= 0 && !f.act && this.wants(hm, 'pow', 0, 0, 0, bt) && Math.random() < 0.7) { this.press('pow'); this.wait = 8; return; }
    const tg = this.target(bt);
    // casters and healers stay near their leader instead of wandering off
    if (this.leader && this.leader.alive && f.def.caster && f.minion !== true && Math.abs(this.leader.x - f.x) > 110 && (!tg || Math.abs(tg.x - f.x) > 60)) { this.moveTo(this.leader.x, 40); return; }
    if (!tg) {
      if (this.leader && this.leader.alive && Math.abs(this.leader.x - f.x) > 50) this.moveTo(this.leader.x, 30);
      return;
    }
    this.fight(bt, tg);
  }
  fight(bt, tg) {
    const f = this.f, p = f.pad, L = this.L, d = f.def;
    const dx = tg.x - f.x, dy = tg.cy - f.cy, adx = Math.abs(dx), ady = Math.abs(dy);
    const reach = (d.melee === 'stretch' ? 42 : f.big ? 30 : 22) * f.scale + tg.w / 2;
    const face = dx > 0 ? 'right' : 'left';
    // guard against a close attacker
    if (tg.act && tg.act.kind !== 'counter' && adx < 46 && ady < 30 && f.onGround && !f.act && Math.random() < L.block) { p.h.down = true; this.wait = 14; return; }
    // dodge an incoming shot
    for (const e of bt.ents) {
      if (!(e instanceof Proj) || e.team === f.team) continue;
      const ex = f.x - e.x;
      if (Math.abs(ex) < 90 && Math.abs(e.y - f.cy) < 24 && U.sign(e.vx) === U.sign(ex) && Math.random() < L.dodge) {
        if (f.onGround && Math.random() < 0.6) { this.press('jump'); this.jh = 6; } else if (f.onGround) { p.h.down = true; this.wait = 10; }
        return;
      }
    }
    // ultimate
    if (d.ult && f.power >= 100 && !f.act && Math.random() < L.ult) {
      const k = d.ult.kind;
      const ok = GLOBAL_ULTS.has(k) || (k === 'beam' && ady < 14) || (k === 'rush' && ady < 16 && adx < (d.ult.range || 150)) || (k === 'burst' && adx < d.ult.r * 0.9 && ady < 40) || (k === 'shot' && ady < 30);
      if (ok) { p.h[face] = true; this.press('ult'); return; }
    }
    // specials
    if (!f.act && Math.random() < L.spc) {
      for (const slot of ['pow', 'spc']) {
        const m = d[slot]; if (!m || f.cd[slot] > 0) continue;
        if (this.wants(m, slot, adx, dy, ady, bt)) { if (m.kind !== 'counter') p.h[face] = true; this.press(slot); this.wait = 6; return; }
      }
    }
    // melee in range
    if (adx < reach && ady < 24 * f.scale) {
      if (!f.act) { p.h[face] = adx > 8; if (Math.random() < L.aggr) this.press('atk'); }
      else if (f.act.kind === 'melee' && Math.random() < L.combo) this.press('atk');
      this.wait = Math.max(2, Math.floor(L.react / 2));
      if (dy < -20 && f.onGround && Math.random() < 0.3) this.press('jump');
      return;
    }
    // casters keep their distance and fight from range
    if (d.caster && !f.boss && adx < 58 && ady < 30 && Math.random() < 0.45 && (f.cd.spc <= 0.4 || f.hp < f.maxHp * 0.5)) {
      p.h[dx > 0 ? 'left' : 'right'] = true;
      if (f.onGround && Math.random() < 0.3) { this.press('jump'); this.jh = d.fly ? 24 : 8; }
      return;
    }
    // low health: keep distance and poke
    if (f.hp < f.maxHp * 0.25 && !f.boss && !f.minion && Math.random() < 0.25 && adx < 100) { p.h[dx > 0 ? 'left' : 'right'] = true; return; }
    // close in
    p.h[face] = adx > reach * 0.6;
    if (dy < -34) {
      if (f.onGround) { this.press('jump'); this.jh = d.fly ? 40 : 12; }
      else if (f.vy > -60 && f.air > 0 && !d.fly) { this.jh = 0; p.h.jump = false; this.wait = 1; this.again = true; }
      else if (d.fly) this.jh = 20;
    } else if (dy > 30 && f.plat && f.onGround) { p.h.down = true; this.press('jump'); }
    if (this.again && !f.onGround && f.air > 0) { this.again = false; this.press('jump'); this.jh = 8; }
  }
  wants(m, slot, adx, dy, ady, bt) {
    const f = this.f;
    switch (m.kind) {
      case 'shot': return (ady < 20 || m.homing || m.both) && adx > 36 && adx < 280;
      case 'beam': return ady < 12 && adx < (m.len || 400);
      case 'dash': return ady < 16 && adx > 26 && adx < 150;
      case 'rise': return dy < -18 && adx < 34;
      case 'slam': return adx < 90 && ady < 40;
      case 'area': return adx < (m.x + m.w / 2) * f.scale && ady < m.h;
      case 'strike': return true;
      case 'teleport': return adx > 70;
      case 'summon': return bt.fighters.filter(e => e.owner === f && !e.gone && e.alive).length < 2;
      case 'buff': return !f.st[m.status] && adx < 140;
      case 'counter': return adx < 44 && ady < 24 && Math.random() < 0.5;
      case 'pullall': return adx < m.r * 0.9 && adx > 40;
      case 'burst': return adx < m.r * 0.8;
      case 'rush': return ady < 18 && adx > 14 && adx < (m.range || 120) * 0.8;
      case 'heal': return (m.ring && adx > 0 && adx < m.ring * 0.7 && ady < 40) || bt.fighters.some(e => e.team === f.team && e.alive && !e.gone && e.hp < e.maxHp * 0.65 && Math.hypot(e.x - f.x, e.cy - f.cy) < m.r * 0.9);
      case 'freeze': return true;
      default: return false;
    }
  }
}
