/* moves.js — what every move kind does (melee chain, shots, dashes, beams, summons, storms, the Snap...) and the
   attack entities they create: projectiles, areas, strikes from the sky and beams. */
'use strict';

const D2R = Math.PI / 180;
function boxOf(f, hb) {
  const s = f.scale * (f.big && hb[2] < 20 ? 1.3 : 1), cx = f.x + f.face * hb[0] * s, cy = f.y + hb[1] * s;
  return { x: cx - hb[2] * s / 2, y: cy - hb[3] * s / 2, w: hb[2] * s, h: hb[3] * s };
}
function enemiesOf(bt, f) { return bt.fighters.filter(e => e.team !== f.team && e.alive); }
function nearestEnemy(bt, f, maxD = 9999) {
  let best = null, bd = maxD;
  for (const e of enemiesOf(bt, f)) { if (e.st.invis > 0 && Math.abs(e.x - f.x) > 40) continue; const d = Math.hypot(e.x - f.x, (e.cy - f.cy) * 1.5); if (d < bd) { bd = d; best = e; } }
  return best;
}
function strikeBox(bt, f, box, set, hit) {
  if (bt.opts.hitboxes) bt.dbg.push(box);
  let n = 0;
  for (const e of bt.fighters) {
    if (e.team === f.team || !e.alive || set.has(e)) continue;
    if (U.overlap(box, e.hurtbox())) { set.add(e); if (e.hurt(f, Object.assign({ dir: f.face }, hit), bt)) n++; }
  }
  return n;
}

const MOVES = {
  /* ---------- the basic attack chain ---------- */
  melee(f, hit, idx) { return { kind: 'melee', hit, idx, t: 0, anim: hit.a, frame: 0, set: new Set(), queued: false }; },
  roll(f) { f.cd.roll = 0.55; f.inv = 16; SND.sfx('whiff'); return { kind: 'roll', t: 0, anim: 'dash', frame: 0, keepVx: true }; },
  start(f, m, bt, ult = false) {
    if (!m || !MOVES[m.kind]) return null;
    const a = MOVES[m.kind].start ? MOVES[m.kind].start(f, m, bt) : {};
    return Object.assign({ kind: m.kind, m, t: 0, anim: m.anim || 'cast', frame: 0, set: new Set(), ult }, a);
  },
  pose: { update: (f, a) => { a.t++; f.vx *= 0.9; return a.t < a.dur; } },
};

/* the colour of a fighter's swing trail: their weapon or their power */
const SLASH_COL = { thor: '#9fe8ff', cap: '#cfe0ff', wolverine: '#eef6ff', panther: '#b78cff', hulk: '#a8ff7a', thing: '#ffb46a', shangchi: '#ffd25a', widow: '#8fd0ff', spidey: '#ff8a8a',
  hela: '#5dff9a', thanos: '#c99cff', sentry: '#ffe9a0', ged: '#ffe9a0', marvel: '#ffd76a', doom: '#5dff9a', doombot: '#9ff7ff', lwitch: '#5dff9a', ultron: '#ff6a6a', drone: '#ff6a6a', torch: '#ffb03a', kang: '#b8a0ff' };
function swingFx(f, h, bt) {
  const k = f.scale * (f.big ? 1.3 : 1), col = SLASH_COL[f.def.id] || f.def.look.handGlow || '#dfe9ff', claws = f.def.id === 'wolverine' && !f.bareT ? 1 : 0;
  const reach = h.reach ? h.reach * 0.6 : 0, heavy = h.heavy ? 1.2 : 1;
  const S = {
    jab: [4 + reach, -21, 13, -0.75, 0.55], cross: [4 + reach, -22, 15, -1.15, 0.75],
    kick: [2, -13, 16, 1.5, -0.95], slam: [6, -22, 21, -2.4, 0.95], airk: [0, -14, 15, -1.3, 1.35], upper: [4, -16, 17, 1.4, -1.6],
  }[h.a] || [4, -20, 14, -0.9, 0.7];
  bt.fx.slash(f, S[0] * k, S[1] * k, S[2] * k * heavy, S[3], S[4], col, { claws, life: h.heavy ? 0.2 : 0.15, w: S[2] * k * heavy * (h.heavy ? 0.4 : 0.3) });
}
MOVES.melee.update = (f, a, bt) => {
  const h = a.hit; a.t++;
  if (a.t === 1) { f.vx = f.face * (h.lunge || 0) + (f.onGround ? 0 : f.vx * 0.6); SND.sfx('whiff'); }
  if (a.t === h.s) swingFx(f, h, bt);
  a.frame = a.t > h.s ? 1 : 0;
  if (a.t > h.s && a.t <= h.s + h.act) {
    const n = strikeBox(bt, f, boxOf(f, h.hb), a.set, { dmg: h.dmg, kb: h.kb, st: h.st, heavy: h.heavy, shake: h.shake });
    if (n && h.shake) bt.shake(h.shake);
  }
  if (a.idx < 0 && f.onGround && a.t > 3) return false;
  const set = MELEE[f.def.melee] || MELEE.fist;
  if (a.idx >= 0 && a.queued && a.t >= h.s + h.act + 2 && a.idx < set.chain.length - 1) { f.act = MOVES.melee(f, set.chain[a.idx + 1], a.idx + 1); return; }
  if (a.t >= h.s + h.act + h.r) return false;
};
MOVES.roll.update = (f, a) => { a.t++; f.vx = f.face * 270 * (1 - a.t / 22); return a.t < 18; };

/* ---------- projectiles ---------- */
MOVES.shot = {
  start: (f, m) => ({ anim: m.anim || 'cast', wind: 8, rec: 14 }),
  update(f, a, bt) {
    const m = a.m; a.t++; a.frame = a.t >= a.wind ? 1 : 0;
    if (a.t === a.wind) {
      const n = m.n || 1, dirs = m.both ? [1, -1] : [f.face];
      for (const d of dirs) for (let i = 0; i < n; i++) {
        const ang = ((i - (n - 1) / 2) * (m.spread || 0) + (m.pk === 'missile' ? 20 : 0)) * D2R;
        const x = f.x + d * (f.big ? 14 : 10) * f.scale, y = f.y + (m.y ?? (f.big ? -26 : -20)) * f.scale;
        bt.ents.push(new Proj({ x, y, vx: Math.cos(ang) * m.spd * d, vy: -Math.sin(ang) * m.spd + (m.vy || 0), owner: f, team: f.team, dir: d,
          pk: m.pk, dmg: m.dmg, kb: m.kb, st: m.st, life: m.life || 1.2, w: (m.w || 8) * f.scale, h: (m.h || 8) * f.scale, ret: m.ret, pierce: m.pierce, homing: m.homing,
          grav: m.grav, status: m.status, boom: m.boom, bounce: m.bounce || 0, unblock: a.ult, heavy: a.ult || m.dmg >= 10 }));
      }
      if (m.bare) f.bareT = 5;
      const hc = TRAIL[m.pk]; if (hc) bt.fx.flare(f.x + f.face * (f.big ? 14 : 10) * f.scale, f.y + (m.y ?? (f.big ? -26 : -20)) * f.scale, 12, hc[0], 0.18);
      SND.sfx(m.sfx || 'shoot');
      if (!f.onGround) f.vy = Math.min(f.vy, 0);
    }
    if (a.t >= a.wind + a.rec) return false;
  },
};

/* ---------- dashes and uppercuts ---------- */
MOVES.dash = {
  start(f, m) { if (m.armor) f.armorT = m.time + 0.15; if (m.tiny) { f.st.tiny = m.time + 0.08; SND.sfx('teleport'); } return { anim: 'dash', wind: 4, dur: Math.round(m.time * 60), noGrav: true }; },
  update(f, a, bt) {
    const m = a.m; a.t++;
    if (a.t <= a.wind) { f.vx *= 0.5; f.vy = 0; a.anim = 'cast'; a.frame = 0; return; }
    a.anim = 'dash'; a.frame = 0;
    const k = a.t - a.wind;
    if (k === 1) SND.sfx('whiff');
    if (k <= a.dur) {
      f.vx = f.face * m.spd * f.spdMul(); f.vy = 0;
      if (k % 2 === 0) bt.fx.ghost(f, m.trail || '#ffffff');
      if (!m.tiny || k > a.dur * 0.6) strikeBox(bt, f, boxOf(f, [8, -14, 22, 26]), a.set, { dmg: m.dmg, kb: m.tiny ? m.kb : m.kb, st: m.st, heavy: true, status: m.status, unblock: a.ult });
    } else { a.noGrav = false; f.vx *= 0.85; if (k > a.dur + 10) return false; }
  },
};
MOVES.rise = {
  start: () => ({ anim: 'upper', wind: 4 }),
  update(f, a, bt) {
    const m = a.m; a.t++; a.frame = a.t >= a.wind ? 1 : 0;
    if (a.t === a.wind) { f.vy = m.vy; f.vx = f.face * m.vx; f.onGround = false; SND.sfx('whiff'); }
    if (a.t >= a.wind && a.t < a.wind + 18) {
      if (m.hits && (a.t - a.wind) % 6 === 5 && (a.hn = (a.hn || 0) + 1) < m.hits) a.set.clear();
      strikeBox(bt, f, boxOf(f, [5, -24, 22, 32]), a.set, { dmg: m.dmg, kb: m.kb, st: m.st, heavy: !m.hits });
      if (a.t % 3 === 0) bt.fx.ghost(f, '#ffffff');
    }
    if (a.t > a.wind + 6 && (f.onGround || a.t > a.wind + 40)) return false;
  },
};
MOVES.slam = {
  start: () => ({ anim: 'slam', ph: 0 }),
  update(f, a, bt) {
    const m = a.m; a.t++;
    if (a.ph === 0) {
      if (a.t === 1) { if (f.onGround) f.vy = m.vy; f.vx = f.face * m.vx; f.onGround = false; SND.sfx('jump'); }
      a.frame = 0;
      if (f.vy > 0 || a.t > 40) a.ph = 1;
    } else if (a.ph === 1) {
      a.frame = 1; f.vy = Math.max(f.vy, 520);
      if (f.onGround) {
        a.ph = 2; a.t2 = a.t; bt.shake(8); SND.sfx('boom'); bt.fx.dust(f.x, f.y, 16); bt.fx.shock(f.x, f.y, m.r, '#ffffff'); bt.fx.shock(f.x, f.y, m.r * 0.6, '#ffe9a0');
        bt.fx.crack(f.x, f.y, m.r * 1.2); bt.fx.debris(f.x, f.y - 2, 12); bt.fx.flare(f.x, f.y - 6, m.r, '#ffe9a0', 0.3);
        bt.ents.push(new Area({ cx: f.x, cy: f.y - 10, r: m.r * f.scale, owner: f, team: f.team, dmg: m.dmg, kb: m.kb, st: 24, heavy: true, unblock: a.ult }));
        if (m.wave) for (const d of [1, -1]) bt.ents.push(new Proj({ x: f.x + d * 10, y: f.y - 6, vx: d * m.wave.spd, vy: 0, owner: f, team: f.team, dir: d, pk: 'wave', dmg: m.wave.dmg, kb: [180, -200], st: 20, life: m.wave.life, w: 14, h: 12, pierce: true, ground: true }));
      }
      if (a.t > 120) return false;
    } else if (a.t - a.t2 > 14) return false;
  },
};

/* ---------- areas, bursts and strikes ---------- */
MOVES.area = {
  start: (f, m) => ({ anim: m.anim || 'cast', wind: 10 }),
  update(f, a, bt) {
    const m = a.m; a.t++; a.frame = a.t >= a.wind ? 1 : 0;
    if (a.t === a.wind) {
      const s = f.scale, bx = f.x + f.face * m.x * s;
      bt.ents.push(new Area({ x: bx - m.w * s / 2, y: f.y - m.h * s, w: m.w * s, h: m.h * s, owner: f, team: f.team, dmg: m.dmg, kb: m.kb, st: m.st, dir: f.face, style: m.style, heavy: true, unblock: a.ult }));
      SND.sfx(m.sfx || 'boom'); if (m.style === 'clap') bt.shake(4);
    }
    if (a.t >= a.wind + 16) return false;
  },
};
MOVES.burst = {
  start: () => ({ anim: 'power', wind: 12 }),
  update(f, a, bt) {
    const m = a.m; a.t++;
    if (a.t < a.wind && a.t % 2) bt.fx.converge(f.x, f.cy, m.color || '#ffffff');
    if (a.t === a.wind) {
      let dmg = m.dmg, r = m.r;
      if (m.kinetic && f.kin > 0) { dmg += f.kin; r += f.kin * 0.6; bt.fx.text(f.x, f.y - f.h - 10, 'KINETIC +' + Math.round(f.kin), m.color); f.kin = 0; }
      bt.ents.push(new Area({ cx: f.x, cy: f.cy, r: r * f.scale, owner: f, team: f.team, dmg, kb: m.kb, st: m.st, heavy: true, status: m.status, color: m.color, unblock: a.ult }));
      bt.fx.explosion(f.x, f.cy, r * 0.45, m.color || '#ffffff');
      bt.shake(7); SND.sfx('boom'); if (a.ult) bt.flash(m.color || '#ffffff', 0.25);
    }
    if (a.t >= a.wind + 16) return false;
  },
};
MOVES.strike = {
  start: (f, m) => ({ anim: m.anim || 'power', wind: 10 }),
  update(f, a, bt) {
    const m = a.m; a.t++; a.frame = a.t >= a.wind ? 1 : 0;
    if (a.t === a.wind) {
      let tg = m.target === 'all' ? enemiesOf(bt, f) : [nearestEnemy(bt, f)].filter(Boolean);
      const xs = tg.length ? tg.map(e => e.x) : [f.x + f.face * 80];
      for (const x of xs) bt.ents.push(new Strike({ x, w: m.w, delay: m.delay, style: m.style, owner: f, team: f.team, dmg: m.dmg, kb: m.kb, st: m.st, unblock: a.ult }));
      if (m.style === 'lightning' || m.style === 'doom') bt.fx.bolt(f.hand().x, f.hand().y, f.hand().x + U.rnd(-6, 6), -10, FXDRAW.STRIKE_COL[m.style], 0.2, 0.8);
      SND.sfx('charge');
    }
    if (a.t >= a.wind + 16) return false;
  },
};
MOVES.storm = {
  start: (f, m) => { if (m.buff) f.st[m.buff.status] = m.buff.time; return { anim: 'power', dur: Math.round(m.n * m.every * 60) + 24, k: 0, move: true }; },
  update(f, a, bt) {
    const m = a.m; a.t++;
    const every = Math.max(1, Math.round(m.every * 60));
    if (a.t % every === 0 && a.k < m.n) {
      a.k++;
      const es = enemiesOf(bt, f), S = bt.stage;
      const tx = es.length && Math.random() < 0.7 ? U.pick(es).x + U.rnd(-10, 10) : U.rnd(S.left + 20, S.right - 20);
      if (m.dark) bt.dark = Math.max(bt.dark || 0, 0.7);
      if (m.sky) {
        /* a rain of the character's own projectiles */
        const dr = U.rnd(-0.35, 0.35), sp = m.spd || 340;
        bt.ents.push(new Proj({ x: tx - dr * 120, y: -10, vx: Math.sin(dr) * sp, vy: Math.cos(dr) * sp, owner: f, team: f.team, pk: m.sky, dmg: m.dmg, kb: m.kb, st: 18, life: 2.2, w: 9, h: 9, homing: m.homing, status: m.status, unblock: true }));
        if (a.k % 3 === 1) SND.sfx('whiff');
      } else if (m.style === 'rings') {
        const ang = U.rnd(0, Math.PI * 2);
        bt.ents.push(new Proj({ x: f.x + Math.cos(ang) * 16, y: f.cy + Math.sin(ang) * 16, vx: Math.cos(ang) * 200, vy: Math.sin(ang) * 200, owner: f, team: f.team, pk: 'ring', dmg: m.dmg, kb: m.kb, st: 16, life: 1.8, homing: 6, unblock: true }));
        SND.sfx('magic');
      } else if (m.style === 'necro' || m.style === 'debris') {
        bt.ents.push(new Proj({ x: tx, y: -12, vx: U.rnd(-30, 30), vy: m.style === 'necro' ? 380 : 300, owner: f, team: f.team, pk: m.style, dmg: m.dmg, kb: m.kb, st: 18, life: 2, w: m.style === 'debris' ? 14 : 8, h: 12, grav: m.style === 'debris' ? 300 : 0, unblock: true, heavy: m.style === 'debris', variant: U.rint(0, 1) }));
        if (a.k % 3 === 1) SND.sfx('whiff');
      } else bt.ents.push(new Strike({ x: tx, w: m.style === 'quills' || m.style === 'roots' ? 22 : 16, delay: 0.25, style: m.style, owner: f, team: f.team, dmg: m.dmg, kb: m.kb, st: 22, unblock: true }));
    }
    if (a.t >= a.dur) return false;
  },
};
MOVES.quake = {
  start: (f, m) => ({ anim: 'slam', k: 0, ev: Math.round(m.every * 60) }),
  update(f, a, bt) {
    const m = a.m; a.t++;
    const ph = a.t % a.ev; a.frame = ph < a.ev * 0.6 ? 0 : 1;
    if (ph === Math.floor(a.ev * 0.6) && a.k < m.n) {
      a.k++; bt.shake(9); SND.sfx('boom'); bt.fx.quake(bt.stage);
      for (const e of enemiesOf(bt, f)) if (e.onGround || e.y >= bt.stage.floor - 2) e.hurt(f, { dmg: m.dmg, kb: m.kb, st: 26, unblock: true, heavy: true, dir: U.sign(e.x - f.x) }, bt);
    }
    if (a.k >= m.n && ph > a.ev * 0.6 + 12) return false;
  },
};
MOVES.nova = {
  start: () => ({ anim: 'power', wind: 34 }),
  update(f, a, bt) {
    const m = a.m; a.t++;
    if (a.t < a.wind) bt.fx.converge(f.x, f.cy, U.pick(['#ffe27a', '#ffffff', '#9ff7ff']));
    if (a.t === 1) bt.fx.rune(f.x, f.cy, 40, '#ffe27a', 1.2, false);
    if (a.t === a.wind) {
      bt.flash('#fff6d0', 0.7, 0.62); bt.shake(12); SND.sfx('boom'); SND.sfx('thunder'); bt.fx.explosion(f.x, f.cy, 60, '#ffe27a'); bt.fx.ring(f.x, f.cy, 120, '#9ff7ff', 0.6, 4);
      for (const e of enemiesOf(bt, f)) e.hurt(f, { dmg: m.dmg, kb: [320, -260], st: 30, unblock: true, heavy: true, dir: U.sign(e.x - f.x) }, bt);
    }
    if (a.t >= a.wind + 30) return false;
  },
};
MOVES.snap = {
  start: () => ({ anim: 'power', wind: 40 }),
  update(f, a, bt) {
    const m = a.m; a.t++;
    if (a.t < a.wind && a.t % 3 === 0) bt.fx.converge(f.hand().x, f.hand().y, U.pick(['#7a5cff', '#ff3a5a', '#3affb0', '#ffd23a', '#3aa0ff', '#ff8a1f']));
    if (a.t === a.wind) {
      SND.sfx('snap'); bt.flash('#ffffff', 0.6); bt.shake(6); bt.fx.flare(f.hand().x, f.hand().y, 50, '#ffe9a0', 0.5); bt.fx.ring(f.hand().x, f.hand().y, 60, '#ffd23a', 0.5, 3);
      for (const e of enemiesOf(bt, f)) { e.hurt(f, { dmg: e.hp * m.pct + m.dmg, raw: true, kb: [60, -120], st: 24, unblock: true, heavy: true, dir: U.sign(e.x - f.x) }, bt); bt.fx.dustOff(e); }
    }
    if (a.t >= a.wind + 30) return false;
  },
};
MOVES.freeze = {
  start: (f, m) => { if (m.style === 'void') f.voidT = 1.2; return { anim: 'power', wind: m.style === 'void' ? 20 : 12 }; },
  update(f, a, bt) {
    const m = a.m; a.t++;
    if (a.t === a.wind) {
      for (const e of enemiesOf(bt, f)) {
        if (m.style === 'web') { e.hurt(f, { dmg: m.dmg, kb: [0, 0], st: 10, unblock: true, status: { web: m.time } }, bt); bt.fx.line(f.hand().x, f.hand().y, e.x, e.cy, '#ffffff', 10); }
        else if (m.style === 'time') { e.st.time = m.time; e.pend = m.dmg; e.pendSrc = f; e.act = null; bt.fx.ring(e.x, e.cy, 16, '#3dff9a'); }
        else if (m.style === 'lift') { e.st.lift = m.time; e.pend = m.dmg; e.pendSrc = f; e.act = null; e.vx = 0; e.vy = 0; e.state = 'idle'; bt.fx.burst(e.x, e.cy, '#ff2a4a', 10); }
        else if (m.style === 'void') { e.st.void = m.time; e.pend = m.dmg; e.pendSrc = f; e.act = null; e.vx = 0; e.vy = 0; bt.fx.rune(e.x, e.y, 16, '#ff2050', m.time, true); }
        else { e.st.bubble = m.time; e.pend = m.dmg; e.pendSrc = f; e.act = null; e.vx = 0; e.vy = 0; bt.fx.ring(e.x, e.cy, 20, '#bff6ff'); }
      }
      SND.sfx(m.style === 'web' ? 'web' : m.style === 'time' ? 'magic' : m.style === 'lift' || m.style === 'void' ? 'dark' : 'charge');
      if (m.style === 'time') { bt.flash('#3dff9a', 0.25); bt.fx.rune(f.x, f.cy, 46, '#3dff9a', 1.4, false); }
      if (m.style === 'lift') { bt.flash('#ff2a4a', 0.2); bt.fx.rune(f.x, f.cy, 40, '#ff2a4a', 1.2, false); }
      if (m.style === 'void') { f.voidT = m.time + 0.6; bt.dark = Math.max(bt.dark || 0, m.time + 0.5); bt.shake(5); }
    }
    if (a.t >= a.wind + 14) return false;
  },
};
MOVES.pullall = {
  start: () => ({ anim: 'power', wind: 8 }),
  update(f, a, bt) {
    const m = a.m; a.t++;
    if (a.t === a.wind) {
      SND.sfx('dark');
      for (const e of enemiesOf(bt, f)) if (Math.abs(e.x - f.x) < m.r && Math.abs(e.cy - f.cy) < m.r * 0.7) {
        e.hurt(f, { dmg: m.dmg, kb: [0, -100], st: 24, unblock: true, status: { pull: 1 } }, bt); bt.fx.line(e.x, e.cy, f.x, f.cy, '#c07bff', 12);
      }
      bt.fx.ring(f.x, f.cy, m.r * 0.5, '#c07bff');
    }
    if (a.t >= a.wind + 18) return false;
  },
};

/* ---------- beams ---------- */
MOVES.beam = {
  start: (f, m) => ({ anim: 'beam', wind: 12, dur: Math.round(m.dur * 60), noGrav: !f.onGround }),
  update(f, a, bt) {
    const m = a.m; a.t++; a.frame = a.t >= a.wind ? 1 : 0; f.vx = 0; if (!f.onGround) f.vy = 0;
    if (a.t < a.wind && a.t % 2) bt.fx.converge(f.hand().x, f.hand().y, m.color);
    if (a.t === a.wind) { a.beam = new Beam(f, a, m); bt.ents.push(a.beam); SND.sfx('beam'); }
    if (a.t >= a.wind + a.dur && a.beam) a.beam.dead = true;
    if (a.t >= a.wind + a.dur + 10) return false;
  },
};

/* ---------- summons, teleports, buffs, counters, rushes ---------- */
MOVES.summon = {
  start: () => ({ anim: 'power', wind: 14 }),
  update(f, a, bt) {
    const m = a.m; a.t++;
    if (a.t === a.wind) {
      let ids;
      if (m.who === 'heroes') ids = U.shuffle(HEROES.filter(h => h !== f.id)).slice(0, m.n);
      else if (m.who === 'self') ids = new Array(m.n).fill(f.id);
      else ids = new Array(m.n).fill(m.who);
      const mine = bt.fighters.filter(e => e.owner === f && !e.gone);
      for (let i = 0; i < mine.length + ids.length - 6; i++) mine[i].vanish(bt);
      ids.forEach((id, i) => {
        const x = U.clamp(f.x + (i % 2 ? 1 : -1) * (22 + i * 12), bt.stage.left + 12, bt.stage.right - 12);
        const s = bt.spawn(id, { team: f.team, x, y: f.y - 2, face: f.face, minion: true, owner: f, life: m.life, hpMul: m.hpMul, atkMul: m.atkMul, decoy: m.decoy, level: f.human >= 0 ? 'hard' : f.level });
        s.inv = 30; s.vy = -150;
        if (m.who === 'heroes') bt.fx.portal(x, f.y - 16, '#ff9b2f');
        bt.fx.burst(x, f.y - 14, m.who === 'heroes' ? '#ffd23a' : m.decoy ? '#5be38a' : m.who === 'lwitch' ? '#3aff7a' : '#9ff7ff', 12);
      });
      if (m.who === 'heroes') bt.fx.text(f.x, f.y - 46, 'ASSEMBLE!', '#ffd23a');
      SND.sfx('summon');
    }
    if (a.t >= a.wind + 10) return false;
  },
};
MOVES.teleport = {
  start: () => ({ anim: 'cast', wind: 8 }),
  update(f, a, bt) {
    const m = a.m; a.t++; a.frame = a.t >= a.wind ? 1 : 0;
    if (a.t === a.wind) {
      const col = m.color || '#ff9b2f';
      bt.fx.portal(f.x, f.cy, col);
      const tg = nearestEnemy(bt, f);
      if (tg) { f.x = U.clamp(tg.x - (tg.face || 1) * 20, bt.stage.left + 8, bt.stage.right - 8); f.y = tg.y; f.face = U.sign(tg.x - f.x); }
      else f.x = U.clamp(f.x + f.face * 90, bt.stage.left + 8, bt.stage.right - 8);
      f.vx = 0; f.vy = 0; bt.fx.portal(f.x, f.cy, col); SND.sfx('teleport');
    }
    if (a.t > a.wind && a.t <= a.wind + 8) strikeBox(bt, f, boxOf(f, [10, -18, 22, 24]), a.set, { dmg: m.dmg, kb: m.kb, st: m.st, heavy: true });
    if (a.t >= a.wind + 18) return false;
  },
};
MOVES.buff = {
  start: () => ({ anim: 'power', wind: 10 }),
  update(f, a, bt) {
    const m = a.m; a.t++;
    if (a.t === a.wind) {
      f.st[m.status] = m.time;
      if (m.burst) bt.ents.push(new Area({ cx: f.x, cy: f.cy, r: m.burst.r, owner: f, team: f.team, dmg: m.burst.dmg, kb: [260, -180], st: 24, heavy: true, color: m.burst.color, unblock: true }));
      SND.sfx(m.status === 'giant' ? 'grow' : m.status === 'invis' ? 'teleport' : 'charge');
      bt.fx.burst(f.x, f.cy, m.status === 'giant' ? '#ff6a6a' : m.status === 'invis' ? '#bff6ff' : '#ffd76a', 14);
      if (m.status === 'giant') { bt.shake(6); f.y = Math.min(f.y, bt.stage.floor); }
    }
    if (a.t >= a.wind + 10) return false;
  },
};
MOVES.counter = {
  start: (f, m) => ({ anim: 'guard', live: true, dur: Math.round(m.time * 60) }),
  update(f, a, bt) {
    a.t++; if (a.t % 4 === 0 && a.live) bt.fx.spark(f.x + f.face * 6, f.cy, a.m.color, 1);
    if (a.t >= a.dur) a.live = false;
    if (a.t >= a.dur + 12) return false;
  },
};
MOVES.counterFire = (f, a, bt) => {
  const m = a.m; a.live = false;
  let dmg = m.dmg; if (f.kin > 0) { dmg += f.kin * 0.5; f.kin *= 0.5; }
  bt.ents.push(new Area({ cx: f.x, cy: f.cy, r: m.r, owner: f, team: f.team, dmg, kb: m.kb, st: 26, heavy: true, color: m.color, unblock: true }));
  bt.fx.explosion(f.x, f.cy, 18, m.color);
  bt.shake(6); SND.sfx('boom'); f.inv = 20; f.act = { kind: 'pose', anim: 'power', frame: 0, t: 0, dur: 18 };
  bt.fx.text(f.x, f.y - 40, 'COUNTER!', m.color);
};
MOVES.rush = {
  start: () => ({ anim: 'dash', ph: 0, dist: 0, k: 0, noGrav: true }),
  update(f, a, bt) {
    const m = a.m; a.t++;
    if (a.ph === 0) {
      const sp = m.toss ? 360 : 430;
      f.vx = f.face * sp; f.vy = m.toss && a.t < 8 ? -90 : 0; a.dist += sp * DT; if (a.t % 2) bt.fx.ghost(f, f.def.look.handGlow || '#ffffff');
      for (const e of enemiesOf(bt, f)) if (U.overlap(boxOf(f, [10, -16, 22, 30]), e.hurtbox())) { a.tg = e; a.ph = 1; a.t1 = a.t; f.vx = 0; break; }
      if (a.ph === 0 && (a.dist > m.range || a.t > 45)) { a.ph = 3; a.noGrav = false; }
    } else if (a.ph === 1) {
      const e = a.tg; f.vx = 0; f.vy = 0;
      if (!e.alive) { a.ph = 3; a.noGrav = false; return; }
      e.held = 12; e.x = U.clamp(f.x + f.face * (12 + e.w / 2) * f.scale, bt.stage.left + 6, bt.stage.right - 6); e.vx = 0; e.vy = 0;
      if ((a.t - a.t1) % (m.toss ? 9 : 5) === 0) {
        a.anim = m.toss ? 'kick' : a.k % 2 ? 'cross' : 'jab'; a.frame = 1; a.k++;
        e.hurt(f, { dmg: m.dmg, kb: [10, 0], st: 30, hs: 2, unblock: true, noFreeze: true, dir: f.face }, bt);
        if (a.k >= m.hits) {
          a.ph = 2; a.t2 = a.t; a.anim = m.toss ? 'slam' : 'upper'; e.held = 0;
          if (m.toss) { e.x = U.clamp(f.x - f.face * 12, bt.stage.left + 6, bt.stage.right - 6); e.hurt(f, { dmg: m.fin, kb: [240, -150], st: 32, unblock: true, heavy: true, shake: 6, dir: -f.face }, bt); bt.fx.shock(e.x, e.y, 14); }
          else e.hurt(f, { dmg: m.fin, kb: [300, -320], st: 34, unblock: true, heavy: true, shake: 8, dir: f.face }, bt);
          a.noGrav = false;
        }
      }
    } else if (a.ph === 2) { a.frame = 1; if (a.t - a.t2 > 22) return false; }
    else { f.vx *= 0.8; a.anim = 'idle'; if (a.t > 60) return false; }
  },
};
MOVES.heal = {
  start: () => ({ anim: 'power', wind: 16 }),
  update(f, a, bt) {
    const m = a.m; a.t++;
    if (a.t === 1) { bt.fx.rune(f.x, f.y, 26, '#3aff7a', 0.9, true); if (m.ring) f.armorT = 0.4; }
    if (a.t < a.wind && a.t % 2) bt.fx.converge(f.hand().x, f.hand().y, '#3aff7a');
    if (a.t === a.wind) {
      SND.sfx('heal');
      // a bell loud enough to shove back anyone standing too close
      if (m.ring) bt.ents.push(new Area({ cx: f.x, cy: f.cy, r: m.ring, owner: f, team: f.team, dmg: m.dmg, kb: [320, -180], st: 22, color: '#8fe8e0' }));
      for (const e of bt.fighters) if (e.team === f.team && e.alive && Math.hypot(e.x - f.x, e.cy - f.cy) < m.r) {
        const amt = Math.min(m.amt, e.maxHp - e.hp); if (amt <= 0 && e !== f) continue;
        e.hp += Math.max(0, amt); if (amt >= 1) bt.fx.num(e.x, e.y - e.h - 4, '+' + Math.round(Math.max(0, amt)), '#5dff9a');
        for (let i = 0; i < 8; i++) bt.fx.add({ k: 'ember', x: e.x + U.rnd(-7, 7), y: e.y - U.rnd(0, e.h), vy: U.rnd(-50, -20), life: U.rnd(0.4, 0.8), color: U.pick(['#3aff7a', '#b8ff5a']), size: U.rnd(1, 2) });
        if (e !== f) bt.fx.line(f.hand().x, f.hand().y, e.x, e.cy, '#3aff7a', 14);
      }
    }
    if (a.t >= a.wind + 14) return false;
  },
};
MOVES.decoyPop = (f, bt) => {
  bt.ents.push(new Area({ cx: f.x, cy: f.cy, r: 30, owner: f.owner || f, team: f.team, dmg: 8, kb: [200, -160], st: 20, heavy: true, color: '#5be38a' }));
  SND.sfx('magic');
};

/* =================== attack entities =================== */
class Proj {
  constructor(o) {
    Object.assign(this, { t: 0, w: 8, h: 8, life: 1.2, kb: [100, -60], st: 14, dmg: 5, spin: 0 }, o);
    this.set = new Set(); this.v0 = Math.hypot(this.vx, this.vy) || 200; this.out = this.life * 0.5; this.back = false;
  }
  update(bt) {
    this.t += DT;
    const o = this.owner;
    if (this.homing && !this.back) {
      const tg = nearestEnemy(bt, { team: this.team, x: this.x, cy: this.y }, 400);
      if (tg) {
        const want = Math.atan2(tg.cy - this.y, tg.x - this.x), cur = Math.atan2(this.vy, this.vx);
        let d = want - cur; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
        const na = cur + U.clamp(d, -this.homing * DT, this.homing * DT), sp = Math.min(this.v0 * 1.3, Math.hypot(this.vx, this.vy) + 120 * DT);
        this.vx = Math.cos(na) * sp; this.vy = Math.sin(na) * sp;
      }
    }
    if (this.ret) {
      if (!this.back && (this.t > this.out || this.x < bt.stage.left - 10 || this.x > bt.stage.right + 10)) { this.back = true; this.set.clear(); }
      if (this.back) {
        if (!o || o.gone) return false;
        const ty = o.cy - 4, d = Math.hypot(o.x - this.x, ty - this.y);
        const sp = this.v0 * 1.15;
        this.vx = (o.x - this.x) / d * sp; this.vy = (ty - this.y) / d * sp;
        if (d < 12 || this.t > this.life * 3) { o.bareT = 0; if (this.pk === 'shield') SND.sfx('shield'); return false; }
      }
    } else if (this.t > this.life) { if (this.boom) this.explode(bt); return false; }
    if (this.grav) this.vy += this.grav * DT;
    this.x += this.vx * DT; this.y += this.vy * DT;
    this.spin += DT * 18;
    bt.fx.trail(this);
    const box = { x: this.x - this.w / 2, y: this.y - this.h / 2, w: this.w, h: this.h };
    if (bt.opts.hitboxes) bt.dbg.push(box);
    for (const e of bt.fighters) {
      if (e.team === this.team || !e.alive || this.set.has(e)) continue;
      if (U.overlap(box, e.hurtbox())) {
        this.set.add(e);
        e.hurt(o, { dmg: this.dmg, kb: this.kb, st: this.st, status: this.status, heavy: this.heavy, unblock: this.unblock, dir: U.sign(this.vx) || this.dir || 1, fx: this.x - (U.sign(this.vx) || 1) * 4 }, bt);
        if (this.boom) { this.explode(bt); return false; }
        if (this.bounce > 0 && !this.back) {
          let nx = null, bd = 190;
          for (const e2 of bt.fighters) { if (e2.team === this.team || !e2.alive || this.set.has(e2)) continue; const d = Math.hypot(e2.x - this.x, e2.cy - this.y); if (d < bd) { bd = d; nx = e2; } }
          if (nx) { this.bounce--; const d = Math.hypot(nx.x - this.x, nx.cy - this.y) || 1; this.vx = (nx.x - this.x) / d * this.v0; this.vy = (nx.cy - this.y) / d * this.v0; this.t = 0; bt.fx.spark(this.x, this.y, '#ffffff', 5); SND.sfx('shield'); }
          else { this.back = true; }
          continue;
        }
        if (this.ret && !this.pierce) { this.back = true; continue; }
        if (!this.pierce) { bt.fx.spark(this.x, this.y, '#ffffff', 4); return false; }
      }
    }
    const fl = bt.stage.floor;
    if (this.ground) { this.y = fl - this.h / 2; if (Math.random() < 0.5) bt.fx.dust(this.x, fl, 1); }
    else if (this.y > fl) { if (this.boom) this.explode(bt); else if (!this.ret) { bt.fx.spark(this.x, fl - 2, '#ffffff', 3); return false; } }
    if (!this.ret && (this.x < -40 || this.x > W + 40 || this.y < -60)) return false;
    return true;
  }
  explode(bt) {
    bt.ents.push(new Area({ cx: this.x, cy: Math.min(this.y, bt.stage.floor - 6), r: this.boom, owner: this.owner, team: this.team, dmg: this.dmg * 0.6, kb: this.kb, st: this.st, heavy: true, color: '#c8a070' }));
    bt.fx.dust(this.x, bt.stage.floor, 6); bt.fx.explosion(this.x, Math.min(this.y, bt.stage.floor - 6), this.boom * 0.5, '#ffb03a'); bt.fx.debris(this.x, Math.min(this.y, bt.stage.floor - 4), 8); SND.sfx('boom'); bt.shake(4);
  }
  draw(ctx) { FXDRAW.proj(ctx, this); }
  drawGlow(g) { FXDRAW.projGlow(g, this); }
}

class Area {
  constructor(o) { Object.assign(this, { t: 0, dur: 8, kb: [200, -150], st: 20 }, o); this.set = new Set(); }
  update(bt) {
    this.t++;
    if (this.t <= this.dur) {
      const box = this.r ? { x: this.cx - this.r, y: this.cy - this.r, w: this.r * 2, h: this.r * 2 } : { x: this.x, y: this.y, w: this.w, h: this.h };
      if (bt.opts.hitboxes) bt.dbg.push(box);
      for (const e of bt.fighters) {
        if (e.team === this.team || !e.alive || this.set.has(e)) continue;
        if (this.r ? Math.hypot(e.x - this.cx, e.cy - this.cy) < this.r + e.w / 2 : U.overlap(box, e.hurtbox())) {
          this.set.add(e);
          const dir = this.r ? U.sign(e.x - this.cx) : this.dir || U.sign(e.x - this.owner.x);
          e.hurt(this.owner, { dmg: this.dmg, kb: this.kb, st: this.st, heavy: this.heavy, status: this.status, unblock: this.unblock, dir, fx: this.r ? this.cx : undefined }, bt);
        }
      }
    }
    return this.t < this.dur + 14;
  }
  draw(ctx) { FXDRAW.area(ctx, this); }
  drawGlow(g) { FXDRAW.areaGlow(g, this); }
}

class Strike {
  constructor(o) { Object.assign(this, { t: 0, w: 18, delay: 0.4, kb: [60, -220], st: 24 }, o); this.set = new Set(); this.hitAt = Math.round(this.delay * 60); this.seed = U.rint(1, 9999); this.dur = this.style === 'curse' ? 34 : 16; }
  update(bt) {
    this.t++;
    const fl0 = bt.stage.floor;
    if (this.style === 'curse') {
      if (this.t < this.hitAt && this.t % 2) bt.fx.converge(this.x + U.rnd(-6, 6), fl0 - U.rnd(6, 30), U.pick(['#3aff7a', '#b8ff5a']));
      else if (this.t >= this.hitAt && this.t < this.hitAt + this.dur - 8 && this.t % 2) bt.fx.embers(this.x + U.rnd(-this.w * 0.4, this.w * 0.4), fl0 - U.rnd(10, 70), 1, U.pick(['#3aff7a', '#b8ff5a', '#eaffd8']), 50);
    }
    if (this.t === this.hitAt) {
      SND.sfx(this.style === 'lightning' || this.style === 'odin' || this.style === 'doom' || this.style === 'pillar' ? 'thunder' : this.style === 'fist' ? 'boom' : 'dark');
      bt.shake(this.style === 'fist' ? 8 : 4);
      if (this.style !== 'spikes') bt.flash(this.style === 'doom' || this.style === 'curse' ? '#3aff7a' : this.style === 'odin' ? '#ffe9a0' : '#ffffff', 0.12, this.style === 'odin' || this.style === 'lightning' ? 0.2 : 0.28);
      const fl = bt.stage.floor;
      bt.fx.dust(this.x, fl, 5); bt.fx.shock(this.x, fl, this.w, FXDRAW.STRIKE_COL[this.style] || '#ffffff');
      if (this.style === 'fist') { bt.fx.debris(this.x, fl - 2, 10); bt.fx.crack(this.x, fl, this.w * 1.4); }
      else if (this.style !== 'spikes') bt.fx.embers(this.x, fl - 4, 8, FXDRAW.STRIKE_COL[this.style] || '#ffffff', 120);
    }
    if (this.t >= this.hitAt && this.t < this.hitAt + 6) {
      const fl = bt.stage.floor, top = this.style === 'spikes' ? fl - 40 : 0;
      const box = { x: this.x - this.w / 2, y: top, w: this.w, h: fl - top };
      if (bt.opts.hitboxes) bt.dbg.push(box);
      for (const e of bt.fighters) {
        if (e.team === this.team || !e.alive || this.set.has(e)) continue;
        if (U.overlap(box, e.hurtbox())) { this.set.add(e); e.hurt(this.owner, { dmg: this.dmg, kb: this.kb, st: this.st, heavy: true, unblock: this.unblock, dir: U.sign(e.x - this.x), fx: this.x }, bt); }
      }
    }
    return this.t < this.hitAt + this.dur;
  }
  draw(ctx, bt) { FXDRAW.strike(ctx, this, bt); }
  drawGlow(g, bt) { FXDRAW.strikeGlow(g, this, bt); }
}

class Beam {
  constructor(f, act, m) { this.f = f; this.act = act; this.m = m; this.t = 0; this.set = new Set(); this.dead = false; }
  update(bt) {
    const f = this.f; this.t++;
    if (this.dead || f.act !== this.act || !f.alive) return false;
    const h = this.m.src === 'chest' ? { x: f.x + f.face * 4 * f.scale, y: f.y - 19 * f.scale } : f.hand(), len = this.m.len || W, th = this.m.h * f.scale;
    this.x0 = h.x; this.y = h.y; this.x1 = f.face > 0 ? Math.min(W + 10, h.x + len) : Math.max(-10, h.x - len);
    if (this.t % (this.m.tick || 5) === 1) this.set.clear();
    const box = { x: Math.min(this.x0, this.x1), y: this.y - th / 2, w: Math.abs(this.x1 - this.x0), h: th };
    if (bt.opts.hitboxes) bt.dbg.push(box);
    for (const e of bt.fighters) {
      if (e.team === f.team || !e.alive || this.set.has(e)) continue;
      if (U.overlap(box, e.hurtbox())) { this.set.add(e); e.hurt(f, { dmg: this.m.dmg, kb: this.m.kb, st: 14, hs: 1, noFreeze: true, unblock: this.act.ult, dir: f.face }, bt); }
    }
    if (this.t % 3 === 0) bt.fx.spark(this.x1 + U.rnd(-4, 4), this.y + U.rnd(-th / 2, th / 2), this.m.color, 1);
    return true;
  }
  draw(ctx) { FXDRAW.beam(ctx, this); }
  drawGlow(g) { FXDRAW.beamGlow(g, this); }
}
