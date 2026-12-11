/* league.js — real roster data, depth charts, team strength, simulated games, season + playoffs. */
'use strict';

const L = {
  meta: null, teams: [], T: {}, P: {}, schedule: [],
  POS: ['QB', 'RB', 'WR', 'TE', 'OL', 'EDGE', 'DT', 'LB', 'CB', 'S', 'K', 'P'],
  POS_NAME: { QB: 'Quarterbacks', RB: 'Running backs', WR: 'Wide receivers', TE: 'Tight ends', OL: 'Offensive line', EDGE: 'Edge rushers', DT: 'Defensive tackles', LB: 'Linebackers', CB: 'Cornerbacks', S: 'Safeties', K: 'Kicker', P: 'Punter' },
  STARTERS: { QB: 1, RB: 1, WR: 3, TE: 1, OL: 5, EDGE: 2, DT: 2, LB: 2, CB: 3, S: 2, K: 1, P: 1 },
  ATTR: {
    QB: ['ACC', 'ARM', 'VIS', 'MOB'], RB: ['SPD', 'BTK', 'AGI', 'HND'], WR: ['SPD', 'HND', 'RTE', 'AGI'], TE: ['HND', 'RTE', 'BLK', 'SPD'],
    OL: ['BLK', 'STR', 'AGI', 'SPD'], EDGE: ['PRS', 'TKL', 'SPD', 'STR'], DT: ['PRS', 'TKL', 'STR', 'SPD'], LB: ['TKL', 'COV', 'SPD', 'PRS'],
    CB: ['COV', 'SPD', 'TKL', 'AGI'], S: ['COV', 'TKL', 'SPD', 'AGI'], K: ['KAC', 'KPW'], P: ['KPW', 'KAC'],
  },
  ATTR_NAME: { SPD: 'Speed', STR: 'Strength', AGI: 'Agility', ACC: 'Accuracy', ARM: 'Arm strength', VIS: 'Decisions', MOB: 'Mobility', BTK: 'Break tackle', HND: 'Hands', RTE: 'Route running', PRD: 'Production', BLK: 'Blocking', TKL: 'Tackling', PRS: 'Pass rush', COV: 'Coverage', KAC: 'Kick accuracy', KPW: 'Kick power' },
};

async function loadLeague(onProgress) {
  const res = await fetch('data/league.json');
  if (!res.ok) throw new Error('HTTP ' + res.status);
  let text;
  if (res.body && res.body.getReader) {
    const reader = res.body.getReader(), chunks = []; let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onProgress && onProgress(got); }
    const all = new Uint8Array(got); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
    text = new TextDecoder().decode(all);
  } else text = await res.text();
  const d = JSON.parse(text);
  L.meta = d.meta; L.schedule = d.schedule;
  L.teams = d.teams.map(t => ({ ...t, roster: [] }));
  for (const t of L.teams) L.T[t.ab] = t;
  for (const p of d.players) {
    p.a = p.a || {};
    L.P[p.id] = p;
    if (L.T[p.t]) L.T[p.t].roster.push(p);
  }
  R.build(d.players);
  L.ATTR = R.KEY; Object.assign(L.ATTR_NAME, R.NAME);
  for (const t of L.teams) t.depth = defaultDepth(t);
  snapshotLeague();
  return d;
}

/* ---------- trades and upgrades change players; keep the original league so a new season can start clean ---------- */
function snapshotLeague() {
  for (const p of Object.values(L.P)) { p.t0 = p.t; p.base = { a: { ...p.a }, ovr: p.ovr, perks: [...(p.perks || [])], power: p.power, style: p.style }; }
}
function restoreLeague() {
  R.reset();
  for (const p of Object.values(L.P)) { // created (career) players leave the league; a career save adds its player back
    if (!p.created) continue;
    const t = L.T[p.t]; if (t) t.roster = t.roster.filter(x => x !== p);
    delete L.P[p.id];
  }
  for (const p of Object.values(L.P)) {
    if (p.t !== p.t0) { const cur = L.T[p.t]; if (cur) cur.roster = cur.roster.filter(x => x !== p); p.t = p.t0; if (L.T[p.t]) L.T[p.t].roster.push(p); }
    if (p.base) { p.a = { ...p.base.a }; p.ovr = p.base.ovr; p.perks = [...p.base.perks]; p.power = p.base.power; p.style = p.base.style; delete p.lockPk; delete p.lockXf; }
  }
  for (const t of L.teams) t.depth = defaultDepth(t);
}
/* move one player to another team; he joins the new depth chart by overall */
function movePlayer(p, toAb) {
  const from = L.T[p.t], to = L.T[toAb];
  if (!to || from === to) return;
  if (from) {
    from.roster = from.roster.filter(x => x !== p);
    if (from.depth) for (const pos of Object.keys(from.depth)) from.depth[pos] = from.depth[pos].filter(id => id !== p.id);
  }
  p.t = toAb; to.roster.push(p);
  if (to.depth) {
    const l = to.depth[p.pos] = (to.depth[p.pos] || []).filter(id => id !== p.id);
    let i = l.findIndex(id => L.P[id] && L.P[id].ovr < p.ovr); if (i < 0) i = l.length;
    l.splice(i, 0, p.id);
  }
}
/* would this trade leave either team without enough healthy bodies to field its starters at some position? */
function tradeHole(aAb, bAb, aGive, bGive) {
  for (const [ab, out, inn] of [[aAb, aGive, bGive], [bAb, bGive, aGive]]) {
    const t = L.T[ab];
    for (const pos of L.POS) {
      const now = t.roster.filter(p => p.pos === pos).length;
      const after = now - out.filter(p => p.pos === pos).length + inn.filter(p => p.pos === pos).length;
      if (after < now && after < L.STARTERS[pos]) return { team: t, pos };
    }
  }
  return null;
}

function defaultDepth(t) {
  const dep = {};
  for (const pos of L.POS) {
    dep[pos] = t.roster.filter(p => p.pos === pos)
      .sort((a, b) => (b.ovr + 12 * (b.snp || 0)) - (a.ovr + 12 * (a.snp || 0)))
      .map(p => p.id);
  }
  return dep;
}

/* Injured players (season state) are skipped. Falls back to any healthy body. */
function starters(t, inj = {}) {
  const S = {};
  const used = new Set();
  for (const pos of L.POS) {
    const n = L.STARTERS[pos];
    let ids = (t.depth[pos] || []).filter(id => !inj[id]);
    S[pos] = ids.slice(0, n).map(id => L.P[id]);
    ids.slice(0, n).forEach(id => used.add(id));
  }
  // Thin position? borrow the next best healthy player from a related group.
  const borrow = { CB: ['S'], S: ['CB', 'LB'], LB: ['S', 'EDGE'], EDGE: ['DT', 'LB'], DT: ['EDGE'], WR: ['TE', 'RB'], TE: ['WR', 'OL'], RB: ['WR'], OL: ['TE', 'DT'], QB: ['WR'], K: ['P'], P: ['K'] };
  for (const pos of L.POS) {
    for (const alt of borrow[pos]) {
      if (S[pos].length >= L.STARTERS[pos]) break;
      for (const id of (t.depth[alt] || [])) {
        if (S[pos].length >= L.STARTERS[pos]) break;
        if (!inj[id] && !used.has(id)) { S[pos].push(L.P[id]); used.add(id); }
      }
    }
  }
  return S;
}

const avgOvr = arr => arr.length ? arr.reduce((s, p) => s + p.ovr, 0) / arr.length : 50;
const avgAttr = (arr, k) => arr.length ? arr.reduce((s, p) => s + (p.a[k] ?? p.ovr), 0) / arr.length : 50;

function teamRatings(t, inj = {}) {
  const S = starters(t, inj);
  const wr = S.WR.map(p => p.ovr);
  const wrv = (wr[0] || 50) * 0.45 + (wr[1] || 50) * 0.35 + (wr[2] || 50) * 0.2;
  const off = 0.34 * avgOvr(S.QB) + 0.10 * avgOvr(S.RB) + 0.20 * wrv + 0.10 * avgOvr(S.TE) + 0.26 * avgOvr(S.OL);
  const def = 0.32 * avgOvr([...S.EDGE, ...S.DT]) + 0.18 * avgOvr(S.LB) + 0.30 * avgOvr(S.CB) + 0.20 * avgOvr(S.S);
  const st = (avgOvr(S.K) + avgOvr(S.P)) / 2;
  return {
    S, off: Math.round(off), def: Math.round(def), st: Math.round(st), ovr: Math.round(0.47 * off + 0.43 * def + 0.1 * st),
    pass: 0.5 * avgAttr(S.QB, 'ACC') + 0.3 * avgAttr(S.QB, 'VIS') + 0.2 * wrv,
    run: 0.55 * avgOvr(S.RB) + 0.45 * avgAttr(S.OL, 'BLK'),
    block: avgAttr(S.OL, 'BLK'), rush: avgAttr([...S.EDGE, ...S.DT], 'PRS'),
    cover: 0.65 * avgAttr(S.CB, 'COV') + 0.35 * avgAttr(S.S, 'COV'),
    tackle: avgAttr([...S.LB, ...S.S, ...S.DT], 'TKL'),
  };
}

/* ---------- quick sim for games the player is not playing ---------- */
function simScore(home, away, injH = {}, injA = {}, tilt = null) {
  // tilt (Adaptive): {side: 'h' or 'a', the user's team, k: 0-1}. Each drive slides k of the way toward Impossible's
  // sim, where the user scores on about 1 drive in 12 and the CPU on about 4 in 5.
  const rh = teamRatings(home, injH), ra = teamRatings(away, injA);
  const drives = 10 + U.rint(0, 2);
  const one = (o, d, homeAdv, side) => {
    const e = (o.off - d.def) / 10 + homeAdv + 0.06 * (R.stars(o.S, 'O') - R.stars(d.S, 'D'));
    const k = tilt ? tilt.k : 0, user = tilt && tilt.side === side;
    let pts = 0;
    for (let i = 0; i < drives; i++) {
      const r = Math.random();
      let pTD = U.clamp(0.21 + 0.055 * e, 0.07, 0.42), pFG = U.clamp(0.15 + 0.015 * e, 0.08, 0.22);
      if (k) { pTD += ((user ? 0.03 : 0.66) - pTD) * k; pFG += ((user ? 0.05 : 0.16) - pFG) * k; }
      if (r < pTD) pts += U.chance(0.95) ? 7 : 6; else if (r < pTD + pFG) pts += 3;
    }
    return pts;
  };
  let h = one(rh, ra, 0.15, 'h'), a = one(ra, rh, 0, 'a');
  if (h === a && !U.chance(0.03)) { if (U.chance(0.5 + (rh.ovr - ra.ovr) / 60)) h += 3; else a += 3; }
  return [h, a];
}

/* ---------- opponent possession, one simulated play at a time ---------- */
const DEF_CALLS = {
  balanced: { label: 'Balanced', sack: 1, int: 1, comp: 0, big: 1, run: 0, note: 'Even mix of zone and man.' },
  blitz: { label: 'Blitz', sack: 1.8, int: 1.25, comp: -0.04, big: 1.7, run: -0.4, note: 'More sacks and picks, more big plays allowed.' },
  runstop: { label: 'Stack the box', sack: 0.9, int: 0.9, comp: 0.05, big: 1.2, run: -1.4, note: 'Stuffs the run, softer against the pass.' },
  prevent: { label: 'Prevent', sack: 0.5, int: 1.1, comp: 0.08, big: 0.35, run: 0.9, note: 'Nothing deep; gives up short gains.' },
};

function oppPlay(st, off, def, call, injO, injD, diff, mods) {
  // st: {yl (opp's own yard line 1-99), down, togo}; returns outcome description + yards etc.
  // mods (Adaptive only, from Coach.oppMods): its rating edge and share of Impossible, and the user's habits it copies.
  const O = starters(off, injO), D = starters(def, injD), c = DEF_CALLS[call] || DEF_CALLS.balanced;
  const ro = teamRatings(off, injO), rd = teamRatings(def, injD);
  const qb = O.QB[0], rb = O.RB[0];
  const dk = mods ? mods.dk : { easy: -4, normal: 0, hard: 4, impossible: 45, impossible_max: 70 }[diff] || 0; // positive = opponent better
  const imp = mods ? mods.imp : String(diff).startsWith('impossible') ? 1 : 0; // Impossible: more big plays, almost no fumbles
  let passProb = st.togo >= 8 ? 0.72 : st.togo <= 2 ? 0.35 : 0.56;
  if (mods) passProb = U.clamp(passProb + (mods.pass - passProb) * mods.passW + mods.prep, 0.15, 0.9);
  // perks are always on; X-Factors only while the player is on fire (R.fx returns their strength, 0 when off)
  const has = (p, id) => R.has(p, id), fx = (p, k) => R.fx(p, k);
  const cnt = (list, f) => list.filter(Boolean).filter(f).length;
  const anyFx = (list, k) => list.filter(Boolean).reduce((m, p) => Math.max(m, fx(p, k)), 0);
  const OL = [...O.OL, ...O.TE], RUSH = [...D.EDGE, ...D.DT], COVR = [...D.CB, ...D.S, ...D.LB], ALL_D = [...RUSH, ...D.LB, ...D.CB, ...D.S];
  const tackler = (pool) => U.wpick(pool.filter(Boolean), p => (p.a.TKL || 60) ** 2 * (has(p, 'wrap') ? 1.3 : 1) * (R.isOn(p) ? 2 : 1));
  const defPool = [...D.LB, ...D.LB, ...D.S, ...D.CB, ...D.DT, ...D.EDGE];
  const stripMult = p => (has(p, 'punch') ? 1.6 : 1) * (1 + 3 * fx(p, 'hit') + 6 * fx(p, 'strip'));
  const speedBig = p => (1 + (Math.max(1, fx(p, 'speed')) - 1) * 8) * (has(p, 'track') ? 1.15 : 1) * (fx(p, 'chase') ? 1.3 : 1);
  const pressBy = () => U.wpick([...D.EDGE, ...D.DT, ...D.LB].filter(Boolean), p => (p.a.PRS || 50) ** 2.5 * (R.isOn(p) ? 3 : 1));
  if (Math.random() < passProb) {
    const tgts = [...O.WR, ...O.TE, ...O.RB].filter(Boolean);
    const tgt = U.wpick(tgts, p => (p.s26?.tgt || p.s25?.tgt || 4) + 6 + (R.isOn(p) ? 8 : 0));
    let sackP = 0.065 * Math.pow((rd.rush + 1) / (ro.block + dk + 1), 2.2) * c.sack;
    sackP *= (has(qb, 'poise') ? 0.8 : 1) * (fx(qb, 'escape') ? 0.3 : 1) * Math.pow(0.93, cnt(OL, p => has(p, 'anchor'))) * (1 - 0.4 * Math.min(1, anyFx(OL, 'wall')));
    sackP *= Math.pow(1.07, cnt([...RUSH, ...D.LB], p => has(p, 'swim') || has(p, 'bull'))) * (1 + 0.8 * anyFx([...RUSH, ...D.LB], 'wreck'));
    sackP *= (1 + ((qb.a.TUP || 80) - 80) * -0.006) * (mods ? mods.sackMul : 1);
    if (Math.random() < sackP) {
      const s = pressBy();
      const y = -U.rint(4, 10);
      if (Math.random() < 0.015 * stripMult(s) * (has(qb, 'secure') ? 0.35 : 1)) return { kind: 'fumble', yards: y, text: `${U.initial(qb)} strip-sacked by ${U.initial(s)}! Ball recovered by the defense`, carrier: qb, qb, def: s, sack: true };
      return { kind: 'sack', yards: y, run: true, text: `${U.initial(qb)} sacked by ${U.initial(s)} for ${y}`, qb, def: s };
    }
    let intP = 0.024 * Math.pow(rd.cover / ((qb.a.VIS || 60) + dk + 1), 2) * c.int;
    intP *= (has(qb, 'quick') ? 0.85 : 1) * (fx(qb, 'acc') ? 0.5 : 1) * Math.pow(1.07, cnt(COVR, p => has(p, 'magnet'))) * (1 + 0.5 * anyFx(COVR, 'lock')) * (1 + 0.4 * anyFx(COVR, 'zone'));
    if (Math.random() < intP) {
      const s = U.wpick([...D.CB, ...D.S, ...D.LB], p => (p.a.COV || 50) ** 2.5 * (R.isOn(p) ? 3 : 1));
      return { kind: 'int', yards: 0, text: `${U.initial(qb)} intercepted by ${U.initial(s)}!`, qb, tgt, def: s, ret: U.rint(0, 25) };
    }
    const deep = Math.random() < 0.25;
    const qacc = deep ? (qb.a.DAC || qb.a.ACC || 65) : (qb.a.SAC || qb.a.ACC || 65) * 0.5 + (qb.a.MAC || qb.a.ACC || 65) * 0.5;
    let comp = 0.64 + (qacc - 75) * 0.004 + ((tgt.a.HND || 65) - 70) * 0.002 - (rd.cover - 70) * 0.004 + c.comp + dk * 0.004;
    comp += (fx(qb, 'acc') ? 0.08 : 0) + (has(tgt, 'glue') ? 0.03 : 0) + (has(tgt, 'highpt') ? 0.03 : 0) + 0.1 * Math.min(1, fx(tgt, 'hands')) + 0.08 * fx(tgt, 'sep');
    comp -= 0.1 * anyFx(COVR, 'lock') + 0.05 * anyFx(COVR, 'zone') + 0.015 * cnt(COVR, p => has(p, 'blanket')) + 0.01 * cnt(COVR, p => has(p, 'film'));
    comp = U.clamp(comp, 0.3, 0.92);
    if (Math.random() > comp) {
      const s = U.wpick([...D.CB, ...D.S, ...D.LB], p => (p.a.COV || 50) ** 2 * (R.isOn(p) ? 3 : 1));
      const pd = U.chance(0.45);
      const pres = !pd && U.chance(0.4) ? [pressBy()] : [];
      return { kind: 'inc', yards: 0, stop: true, text: pd ? `${U.initial(qb)} pass to ${U.initial(tgt)} broken up by ${U.initial(s)}` : pres.length ? `${U.initial(qb)} hurried by ${U.initial(pres[0])}, incomplete` : `${U.initial(qb)} incomplete to ${U.initial(tgt)}`, qb, tgt, def: pd ? s : null, pd, pres };
    }
    let y = Math.round(3 + Math.abs(U.gauss()) * 6 + ((tgt.a.RTE || tgt.a.MRR || 65) - 65) * 0.06 + ((tgt.a.SPD || 70) - 75) * 0.04);
    y += (has(tgt, 'sharp') ? 1 : 0) + (has(tgt, 'yac') ? 1.5 : 0);
    let bigP = 0.062 * c.big * (1 + ((tgt.a.SPD || 70) - 75) / 40) * (deep ? 1.6 : 0.8);
    bigP *= (has(qb, 'dime') ? 1.25 : 1) * (fx(qb, 'deep') ? 1.7 : 1) * speedBig(tgt) * (has(tgt, 'second') ? 1.25 : 1) * (1 - 0.6 * Math.min(1, anyFx(COVR, 'zone'))) * (1 + 1.2 * imp) * (mods ? mods.big : 1);
    if (Math.random() < bigP) y += U.rint(15, 45) + (has(tgt, 'breakaway') ? 5 : 0);
    if (c.big < 0.5) y = Math.min(y, U.rint(6, 14));
    y = Math.max(-2, Math.round(y));
    const t = tackler(defPool);
    return { kind: 'pass', yards: y, run: true, text: `${U.initial(qb)} to ${U.initial(tgt)} for ${y}`, qb, tgt, def: t, oob: U.chance(0.18) };
  }
  const carrier = (qb.a.MOB || 60) > 82 && U.chance(0.22) ? qb : rb;
  const ca = carrier.a;
  const power = ((ca.BTK || ca.MOB || 65) * 0.4 + (ca.TRK || ca.BTK || 65) * 0.3 + (ca.BCV || ca.MOB || 65) * 0.3);
  let y = 3.6 + U.gauss() * 3.2 + (power - 70) * 0.05 + (ro.block - rd.rush) * 0.04 + (ro.run - rd.tackle) * 0.03 + c.run + dk * 0.06;
  y += (has(carrier, 'stiff') ? 0.6 : 0) + 3 * fx(carrier, 'ram') + Math.min(1.2, 0.3 * cnt(OL, p => has(p, 'grader'))) + Math.min(2.5, OL.reduce((s, p) => s + fx(p, 'drive') + fx(p, 'convoy'), 0));
  y -= Math.min(1.2, 0.3 * cnt(ALL_D, p => has(p, 'shed'))) + 1.5 * anyFx(ALL_D, 'hit') + 1.5 * anyFx(ALL_D, 'shed') + Math.min(0.8, 0.2 * cnt(ALL_D, p => has(p, 'wrap')));
  y = Math.round(y);
  let bigP = 0.04 * (1 + ((carrier.a.SPD || 70) - 75) / 30) * (1 + ((ca.ELU || 70) - 70) / 80);
  bigP *= (has(carrier, 'ankle') ? 1.2 : 1) * (fx(carrier, 'juke') ? 1.8 : 1) * speedBig(carrier) * (has(carrier, 'second') ? 1.25 : 1) * (1 + 1.2 * imp);
  if (Math.random() < bigP) y += U.rint(12, 50) + (has(carrier, 'breakaway') ? 5 : 0);
  y = Math.max(-4, y);
  const t = tackler(defPool);
  const fumP = 0.008 * (1.6 - (ca.CAR || 80) / 100) / 0.8 * (has(carrier, 'secure') ? 0.35 : 1) * stripMult(t) * (1 - 0.75 * imp);
  const fumble = U.chance(fumP);
  return { kind: fumble ? 'fumble' : 'run', yards: y, run: true, text: fumble ? `${U.initial(carrier)} fumbles! Recovered by ${U.initial(t)}` : `${U.initial(carrier)} runs for ${y}`, carrier, def: t, oob: U.chance(0.1) };
}

function fgChance(k, dist) {
  const kf = R.fx(k, 'kick');
  const maxR = 46 + ((k?.a.KPW || 70) - 40) * 0.3 + (R.has(k, 'longleg') ? 5 : 0) + 6 * kf + 12 * R.fx(k, 'range');
  if (dist > maxR + 2) return 0.03;
  const acc = (k?.a.KAC || 70);
  const p = U.clamp(0.995 - Math.max(0, dist - 28) * 0.016 * (115 - Math.min(110, acc)) / 40, 0.05, 0.99);
  return 1 - (1 - p) * (R.has(k, 'steady') ? 0.8 : 1) * (1 - 0.5 * kf);
}

/* punt distance for a punter, with abilities */
function puntDist(p) {
  return Math.round(40 + ((p?.a.KPW || 70) - 60) * 0.25 + U.gauss() * 5 + (R.has(p, 'longleg') ? 3 : 0) + 10 * R.fx(p, 'punt'));
}

/* ---------- season ---------- */
function newSeason(userAb, settings) {
  const games = L.schedule.map(([w, a, h], i) => ({ i, w, a, h, sa: null, sh: null }));
  const rec = {};
  for (const t of L.teams) rec[t.ab] = { w: 0, l: 0, t: 0, pf: 0, pa: 0, dw: 0, dl: 0, cw: 0, cl: 0 };
  return {
    v: 1, user: userAb, week: 1, phase: 'reg', games, rec, settings,
    inj: {}, depth: { ...L.T[userAb].depth }, ss: {}, log: [], playoffs: null, champ: null, ugames: [],
  };
}

function applyResult(S, g, sh, sa) {
  g.sh = sh; g.sa = sa;
  const H = S.rec[g.h], A = S.rec[g.a];
  H.pf += sh; H.pa += sa; A.pf += sa; A.pa += sh;
  const sameDiv = L.T[g.h].div === L.T[g.a].div, sameConf = L.T[g.h].conf === L.T[g.a].conf;
  if (sh === sa) { H.t++; A.t++; return; }
  const [W, Lo] = sh > sa ? [H, A] : [A, H];
  W.w++; Lo.l++;
  if (sameDiv) { W.dw++; Lo.dl++; }
  if (sameConf) { W.cw++; Lo.cl++; }
}

const pct = r => (r.w + 0.5 * r.t) / Math.max(1, r.w + r.l + r.t);

function sortTeams(S, abs) {
  return abs.slice().sort((a, b) => {
    const ra = S.rec[a], rb = S.rec[b];
    return pct(rb) - pct(ra) || (pct({ w: rb.dw, l: rb.dl, t: 0 }) - pct({ w: ra.dw, l: ra.dl, t: 0 })) ||
      (pct({ w: rb.cw, l: rb.cl, t: 0 }) - pct({ w: ra.cw, l: ra.cl, t: 0 })) || ((rb.pf - rb.pa) - (ra.pf - ra.pa)) || a.localeCompare(b);
  });
}

function divisions() {
  const D = {};
  for (const t of L.teams) (D[t.div] = D[t.div] || []).push(t.ab);
  return Object.keys(D).sort().map(k => [k, D[k]]);
}

function seeds(S, conf) {
  const divs = divisions().filter(([d]) => d.startsWith(conf));
  const winners = sortTeams(S, divs.map(([, abs]) => sortTeams(S, abs)[0]));
  const rest = sortTeams(S, L.teams.filter(t => t.conf === conf && !winners.includes(t.ab)).map(t => t.ab));
  return [...winners, ...rest.slice(0, 3)];
}

function startPlayoffs(S) {
  const P = { round: 0, names: ['Wild Card', 'Divisional', 'Conference', 'Championship'], seeds: {}, games: [], alive: {} };
  for (const c of ['AFC', 'NFC']) { P.seeds[c] = seeds(S, c); P.alive[c] = P.seeds[c].slice(); }
  S.playoffs = P; S.phase = 'post';
  makeRound(S);
}

function makeRound(S) {
  const P = S.playoffs, gs = [];
  if (P.round < 3) {
    for (const c of ['AFC', 'NFC']) {
      const al = P.alive[c].slice().sort((a, b) => P.seeds[c].indexOf(a) - P.seeds[c].indexOf(b));
      let list = al;
      if (P.round === 0) list = al.slice(1); // top seed rests
      while (list.length >= 2) { const h = list.shift(), a = list.pop(); gs.push({ w: 'P' + P.round, h, a, sh: null, sa: null, conf: c }); }
    }
  } else {
    gs.push({ w: 'P3', h: P.alive.AFC[0], a: P.alive.NFC[0], sh: null, sa: null, neutral: true });
  }
  P.games.push(gs);
}

function finishRound(S) {
  const P = S.playoffs, gs = P.games[P.round];
  for (const g of gs) {
    if (g.sh === g.sa) g.sh += 3; // playoff ties cannot stand (sudden death decided in sim)
    const loser = g.sh > g.sa ? g.a : g.h;
    for (const c of ['AFC', 'NFC']) P.alive[c] = P.alive[c].filter(x => x !== loser);
  }
  if (P.round === 3) { const g = gs[0]; S.champ = g.sh > g.sa ? g.h : g.a; S.phase = 'done'; return; }
  P.round++;
  makeRound(S);
}

function userGame(S) {
  if (S.phase === 'reg') return S.games.find(g => g.w === S.week && (g.h === S.user || g.a === S.user)) || null;
  if (S.phase === 'post') return S.playoffs.games[S.playoffs.round].find(g => g.h === S.user || g.a === S.user) || null;
  return null;
}

function simOthers(S) {
  const list = S.phase === 'reg' ? S.games.filter(g => g.w === S.week && g.sh == null) : S.playoffs.games[S.playoffs.round].filter(g => g.sh == null);
  for (const g of list) {
    if (g.h === S.user || g.a === S.user) continue;
    const [h, a] = simScore(L.T[g.h], L.T[g.a]);
    if (S.phase === 'reg') applyResult(S, g, h, a); else { g.sh = h; g.sa = a; }
  }
}

function advanceWeek(S) {
  // heal injuries one week
  for (const id of Object.keys(S.inj)) { S.inj[id]--; if (S.inj[id] <= 0) delete S.inj[id]; }
  if (S.phase === 'reg') {
    S.week++;
    if (S.week > 18) startPlayoffs(S);
  } else if (S.phase === 'post') finishRound(S);
}
