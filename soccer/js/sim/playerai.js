// playerai.js - individual decisions: what to do on the ball, and how to carry out the team's off-ball tasks.
import { PITCH, BOX } from './constants.js';
import { clamp, clamp01, lerp, dist, angleDiff, segDist } from '../core/math.js';
import { skill } from './player.js';
import { rollSpeedFor, rollTime } from './ball.js';
import { expectedGoals, inCrossZone, leadPoint, pressureOn, arriveSpeed } from './kicks.js';
import { beginKick, beginTackle, beginSlide, beginSkill } from './possession.js';

const HL = PITCH.HL, HW = PITCH.HW;

/** Rough probability that a possession here ends in a goal. Team frame: attack toward +x. */
export function fieldValue(x, z) {
  const t = clamp01((x + HL) / (2 * HL));
  return 0.004 + 0.075 * t * t + 0.29 * Math.exp(-Math.hypot(HL - x, z) / 12.5);
}
const lossCost = (x, z) => 0.007 + fieldValue(-x, z) * 0.5;

const profile = (m, team) => team.prof;

/** Chance that a rolling pass from (x0,z0) to (x1,z1) gets there, given everyone's position and motion. */
function passChance(m, p, q, x0, z0, x1, z1, race = false) {
  const D = Math.hypot(x1 - x0, z1 - z0);
  const v0 = clamp(rollSpeedFor(D, arriveSpeed(race ? 'through' : 'short', D)), 8, 27);
  let worst = 9;
  for (const o of p.team.opp.active) {
    if (o.stun > 0.3 || o.down) continue;
    const lane = segDist(o.x + o.vx * 0.12, o.z + o.vz * 0.12, x0, z0, x1, z1);
    if (lane.d > 14) continue;
    if (lane.t > 0.01 && lane.t * D < 4.5 && lane.d < 1.0) { worst = Math.min(worst, -1.0 + lane.d * 0.9); continue; }   // he is standing in the way
    for (const f of race ? [0.12, 0.3, 0.5, 0.7] : [0.12, 0.3, 0.5, 0.7, 0.88, 1]) {
      const t = rollTime(v0, D * f);
      if (o.isGK && !m.canHandleArea(o, lerp(x0, x1, f), lerp(z0, z1, f)) && f < 1) continue;
      worst = Math.min(worst, o.timeTo(lerp(x0, x1, f), lerp(z0, z1, f), 0.85) + 0.24 - t);
    }
  }
  const T = rollTime(v0, D), mine = q.timeTo(x1, z1, 0.7);
  const late = Math.max(0, mine - T - 0.35);
  // Curve fitted to measured pass outcomes (see tests/calibration notes in the README).
  let P = clamp(0.77 + worst * (worst < 0 ? 0.85 : 0.5), 0.03, 0.985) * clamp01(1 - late * 0.7);
  P *= 1 - clamp01((D - 14) / 40) * lerp(0.6, 0.2, skill(p.data.shortPass));
  return { P, T };
}

/** Metres of free grass around a spot, looking mostly toward goal. */
function roomAt(opp, x, z, dir) {
  let r = 16;
  for (const o of opp.active) r = Math.min(r, dist(o.x, o.z, x + dir * 2.5, z));
  return r;
}

export function onBall(m, p, dt) {
  const k = p.ai, team = p.team, dir = team.dir, prof = profile(m, team);
  if (p.busy) { steer(m, p); return; }
  if (m.time >= (k.nextDecide || 0)) {
    k.nextDecide = m.time + 0.1 + prof.react * m.rng.range(0.45, 0.9);
    decide(m, p, prof);
    if (p.busy) return;
  }
  steer(m, p);
}

function decide(m, p, prof) {
  const team = p.team, opp = team.opp, dir = team.dir, rng = m.rng, k = p.ai, tac = team.tactics, role = p.role;
  // Simple sides only see simple things: each idea occurs to them, or it does not.
  const sees = (need, often = 1) => prof.wit >= 1 || rng.chance(clamp01((prof.wit - need) * 2 + 0.25) * often);
  // Player Career: the man you control has asked for the ball.
  const ask = team.wants && m.time < team.wants.until && team.wants.p !== p && team.wants.p.active ? team.wants : null;
  const X = p.x * dir, Z = p.z * dir;
  const N = u => u * (1 + rng.gauss(prof.noise)) + rng.gauss(prof.noise * 0.012);
  const press = pressureOn(p);
  // Possession that goes nowhere gets impatient: every metre gained is worth more as the move ages.
  const drive = (0.0015 + 0.00024 * Math.min(team.moveT || 0, 12)) * (0.7 + tac.tempo * 0.6 + team.mood * 0.5);
  const ahead = (x1, back = 0.35) => { const g = clamp(x1 - X, -20, 24); return (g > 0 ? g : g * back) * drive; };
  const settled = p.ownTime > lerp(1.25, 0.6, tac.tempo) * prof.tempo || press > 0.5;

  // --- carry: sample headings and see how much ground can be made
  let bestD = null, dU = -1e9;
  const v = p.maxSpeed(true, true);
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a);
    const look = 7;
    const tx = p.x + ux * look, tz = p.z + uz * look;
    if (Math.abs(tx) > HL - 0.8 || Math.abs(tz) > HW - 0.8) continue;
    let margin = 3;
    const turn = p.speed > 2 ? Math.abs(angleDiff(Math.atan2(p.vz, p.vx), a)) : Math.abs(angleDiff(p.heading, a)) * 0.6;
    const own = look / v + turn * 0.17;
    for (const o of opp.active) {
      if (o.stun > 0.15 || o.down) continue;
      margin = Math.min(margin, o.timeTo(tx, tz, 0.9) - own);
      const s = segDist(o.x + o.vx * 0.3, o.z + o.vz * 0.3, p.x, p.z, tx, tz);
      if (s.t > 0.1 && s.d < 1.5) margin = Math.min(margin, -0.3 + s.d * 0.3);
    }
    const P = clamp(0.62 + margin * 0.42 + (skill(p.data.dribbling) - 0.55) * 0.3, 0.04, 0.985);
    const x1 = tx * dir, z1 = tz * dir;
    const u = P * (fieldValue(x1, z1) + ahead(x1)) - (1 - P) * lossCost(x1, z1) - turn * 0.0012 - 0.012 * clamp01((Math.abs(z1) - (HW - 4)) / 4);
    if (u > dU) { dU = u; bestD = { a, ux, uz, margin, P, sprint: margin > 0.25 && ux * dir > -0.1 }; }
  }
  dU = N(dU);
  // With grass in front of him a player keeps running; after a while he looks to move it on.
  const room = bestD && bestD.margin > 0.3 && bestD.ux * dir > 0.3 ? 0.014 : 0.004;
  let best = { u: dU + room * (1 - press) * (1 + role.drib * 0.5) - Math.max(0, p.ownTime - 3) * 0.002, type: 'carry' };

  // --- shoot
  const toGoal = Math.hypot(HL - X, Z);
  if (toGoal < 34 && X > 12) {
    let xg = expectedGoals(m, p) * lerp(0.75, 1.3, toGoal < 17 ? skill(p.data.finishing) : skill(p.data.longShots));
    const face = Math.abs(angleDiff(p.heading, Math.atan2(-p.z, HL * dir - p.x)));
    xg *= face < 1.2 ? 1 : 0.6;
    if (toGoal > 24) xg *= 0.75;
    // A clear sight of goal from range is tempting, more so for good strikers of the ball and when the move has stalled.
    let sight = 1;
    for (const o of opp.active) { if (o.isGK) continue; const s = segDist(o.x, o.z, p.x, p.z, HL * dir, 0); if (s.t < 0.6) sight = Math.min(sight, clamp01((s.d - 0.5) / 1.4)); }
    const tempt = toGoal < 27 ? sight * lerp(0.05, 0.13, skill(p.data.longShots)) * (1 - press * 0.6) * (0.7 + Math.min(team.moveT || 0, 15) / 30) : 0;
    const u = N(xg * 1.25 + tempt * 1.2 * (1 + role.shoot * 0.4) + (toGoal < 18 ? 0.02 : 0) + team.mood * 0.012 + role.shoot * 0.006 + (ask?.kind === 'shoot' ? 0.07 : 0));
    if (u > best.u) best = { u, type: 'shoot', xg };
  }

  // --- pass
  if (settled || ask) {
    for (const q of team.active) {
      if (q === p) continue;
      const D = dist(p.x, p.z, q.x, q.z);
      if (D < 3.5 || D > 48) continue;
      if (q.isGK && (press < 0.4 || X > -10)) continue;
      const off = q.x * dir > team.offsideX + 0.25;
      if (off && q.x * dir > 0) continue;
      if (D < 34) {
        const L = leadPoint(p, q, 'short', team);
        const r = passChance(m, p, q, p.x, p.z, L.x, L.z);
        const open = roomAt(opp, L.x, L.z, dir);
        const lx = L.x * dir, lz = L.z * dir;
        const gain = fieldValue(lx, lz) * lerp(0.72, 1.08, clamp01(open / 5)) + ahead(lx, press > 0.4 ? 0.2 : 0.6) + 0.011 * clamp01((open - 4.5) / 9);
        let u = r.P * gain - (1 - r.P) * lossCost(lx, lz);
        if (q === m.lastPasser && p.ownTime < 1.2 && lx < X) u -= 0.003;              // avoid aimless ping-pong
        if (tac.build !== undefined) u += (D < 18 ? 1 : -1) * (0.5 - tac.build) * 0.0016;
        u = N(u);
        if (ask && ask.p === q && ask.kind !== 'shoot') u += (r.P > 0.42 ? 0.035 : 0.004) * (ask.kind === 'short' ? 1 : 0.6);
        if (u > best.u + 0.0012 * (1 - press)) best = { u, type: 'short', q, P: r.P };
      }
      // Through ball for a runner or into open grass
      const x = q.x * dir;
      const wanted = ask && ask.p === q && ask.kind === 'through';
      if (!q.isGK && x > X - 6 && D < 36 && (q.ai.run || wanted || (q.slot.line === 'att' && x > 0)) && (wanted || sees(0.3))) {
        for (const pw of [0.25, 0.75]) {
          const L = leadPoint(p, q, 'through', team, pw);
          const lx = L.x * dir, lz = L.z * dir;
          if (lx < x + 2) continue;
          const r = passChance(m, p, q, p.x, p.z, L.x, L.z, true);
          // Then it is a foot race: the runner is already moving, the defender still has to turn.
          let o1 = 9; for (const o of opp.active) o1 = Math.min(o1, o.timeTo(L.x, L.z, 0.8) + (o.isGK ? 0 : 0.25));
          const P = r.P * clamp01(0.62 + (o1 - Math.max(r.T, q.timeTo(L.x, L.z, 0.7))) * 0.75) * lerp(0.7, 1, skill(p.data.vision));
          const u = N(P * (fieldValue(lx, lz) * 1.12 + ahead(lx)) * (1 + role.risk * 0.12) - (1 - P) * lossCost(lx, lz) * (0.9 - role.risk * 0.25)) + (wanted && P > 0.25 ? 0.04 : 0);
          if (u > best.u + 0.001) best = { u, type: 'through', q, pw, P };
        }
      }
      // Lofted switch or ball over the top
      const over = ask && ask.p === q && ask.kind === 'lob';
      if ((D > 22 || (over && D > 12)) && !q.isGK && (over || sees(0.45))) {
        const T = 1.1 + D * 0.028, tx = q.x + q.vx * T * 0.7 + dir, tz = clamp(q.z + q.vz * T * 0.7, -HW + 1, HW - 1);
        let o1 = 9; for (const o of opp.active) o1 = Math.min(o1, o.timeTo(tx, tz, 0.8));
        const P = clamp01(0.4 + clamp(o1 - Math.max(T, q.timeTo(tx, tz, 0.8)), -1, 1) * 0.55) * lerp(0.62, 0.95, skill(p.data.longPass)) * (press > 0.5 ? 0.8 : 1);
        const u = N(P * (fieldValue(tx * dir, tz * dir) + ahead(tx * dir) + 0.013 * clamp01((roomAt(opp, tx, tz, dir) - 5) / 9)) - (1 - P) * lossCost(tx * dir, tz * dir) * 0.8);
        const v = u + (over ? 0.04 : 0) + ((tac.build ?? 0.5) - 0.5) * 0.007 + role.risk * 0.002;
        if (v > best.u + 0.005) best = { u: v, type: 'lob', q, P };
      }
    }
    // Cross
    if (inCrossZone(p) && X > HL - 27 && (sees(0.2) || X > HL - 9)) {
      let win = 0;
      for (const [sx, sz] of [[46, Math.sign(Z) * 3], [44, 0], [46, -Math.sign(Z) * 5]]) {
        let a = 9, d = 9;
        for (const q of team.active) if (q !== p && !q.isGK) a = Math.min(a, q.timeTo(sx * dir, sz * dir, 0.8));
        for (const o of opp.active) if (!o.isGK) d = Math.min(d, o.timeTo(sx * dir, sz * dir, 0.6));
        if (a < 1.5) win = Math.max(win, clamp01(0.45 + (d - a) * 0.5));
      }
      const u = N(win * 0.17 * lerp(0.7, 1.25, skill(p.data.crossing)) + (X > HL - 11 ? 0.025 : 0));
      if (u > best.u) best = { u, type: 'cross' };
    }
    // Hoof it when in trouble near our own goal
    if (X < -26 && press > 0.6) { const u = N(-0.012 + press * 0.012); if (u > best.u) best = { u, type: 'clear' }; }
  }

  k.plan = bestD;
  k.why = best.type; k.conf = best.P ?? null;
  if (best.type === 'carry') {
    // Take a man on when there is one in the way and the feet to do it.
    const o = nearestAhead(p);
    if (o && o.d < 2.6 && o.d > 1.2 && p.data.dribbling > 70 && X > -5 && (team.human || prof.wit > 0.3) && rng.chance(lerp(0.02, 0.2, skill(p.data.dribbling)) * (p.traits.has('trickster') ? 1.7 : 1) * (1 + role.drib * 0.5))) {
      const t = rng.weighted(['stepover', 'roll', 'roulette', 'dragback'], x => ({ stepover: 4, roll: 3, roulette: p.data.skill >= 72 ? 2 : 0, dragback: 1 })[x]);
      if (t === 'dragback' && X > HL - 20) return;
      beginSkill(m, p, t, o.side > 0 ? -1 : 1);
    }
    return;
  }
  if (best.type === 'shoot') { aiShoot(m, p, best.xg); return; }
  if (best.type === 'cross') { beginKick(m, p, { kind: 'cross', ax: 0.35 * dir, az: -Math.sign(p.z), power: rng.range(0.25, 0.9) }); return; }
  if (best.type === 'clear') { const az = Math.sign(p.z || 1) * rng.range(0.1, 0.7), l = Math.hypot(1, az); beginKick(m, p, { kind: 'clear', ax: dir / l, az: az / l, power: 0.7 }); return; }
  const q = best.q, l = dist(p.x, p.z, q.x, q.z);
  beginKick(m, p, { kind: best.type, ax: (q.x - p.x) / l, az: (q.z - p.z) / l, power: best.pw ?? clamp01((l - 6) / 28), target: q });
}

function nearestAhead(p) {
  let r = null;
  for (const o of p.team.opp.active) {
    if (o.isGK || o.down) continue;
    const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
    if (d > 3) continue;
    const f = (dx * p.fx + dz * p.fz) / d;
    if (f < 0.5) continue;
    if (!r || d < r.d) r = { d, side: dx * -p.fz + dz * p.fx, o };
  }
  return r;
}

/** Choose a corner the keeper is not covering, and the right kind of strike for the range. */
export function aiShoot(m, p, xg, first = false) {
  const team = p.team, dir = team.dir, rng = m.rng;
  const gk = team.opp.active.find(o => o.isGK);
  const D = Math.hypot(HL * dir - p.x, p.z);
  const open = gk ? (gk.z > p.z * 0.12 ? -1 : 1) : rng.pick([-1, 1]);
  const smart = lerp(0.6, 0.95, skill(p.data.composure));
  const side = rng.chance(smart) ? open : -open;
  const low = rng.chance(0.62);
  let kind = 'shot';
  if (!first) {
    if (gk && D < 19 && D > 7 && Math.abs(gk.x - HL * dir) > 7.5 && dist(gk.x, gk.z, p.x, p.z) > 4) kind = 'chip';
    else if (D > 16 && D < 25 && rng.chance(p.traits.has('finesse') ? 0.55 : 0.28)) kind = 'finesse';
    else if (D > 21 && pressureOn(p) < 0.1 && rng.chance(p.traits.has('cannon') ? 0.4 : 0.15)) kind = 'power';
  }
  const tz = side * rng.range(2.1, 3.15), ty = low ? rng.range(0.25, 0.7) : rng.range(1.1, 2.0);
  const l = Math.hypot(HL * dir - p.x, tz - p.z);
  const spec = { kind, ax: (HL * dir - p.x) / l, az: (tz - p.z) / l, power: clamp(0.32 + D / 44, 0, 0.8), tz, ty };
  if (first) { p.pending = { ...spec, expires: m.time + 0.7 }; return; }
  beginKick(m, p, spec);
}

function steer(m, p) {
  const k = p.ai, pl = k.plan, dir = p.team.dir;
  if (!pl) { p.move(dir, 0, p.vJog, false); return; }
  p.shielding = pl.P < 0.35;
  // Bend the run back infield before the line, not after it.
  const edge = Math.abs(p.z + p.vz * 0.45) - (HW - 1.3);
  if (edge > 0 && pl.uz * p.z > 0) { p.move(pl.ux, -Math.sign(p.z) * 0.35, pl.sprint ? p.vSprint : p.vJog, pl.sprint); return; }
  p.move(pl.ux, pl.uz, pl.sprint ? p.vSprint : pl.P < 0.35 ? 2 : p.vJog, pl.sprint);
}

// ---------------------------------------------------------------- off the ball

export function offBall(m, p, dt) {
  const k = p.ai, team = p.team, dir = team.dir, b = m.ball, prof = profile(m, team);
  p.shielding = false;
  if (p.busy) return;
  const toBall = Math.atan2(b.z - p.z, b.x - p.x);
  // Switched off for a moment: ambles, watches the ball, loses his man.
  if (m.time < k.lapse && !team.hasBall && k.task !== 'chase') { p.move(k.hx - p.x, k.hz - p.z, dist(p.x, p.z, k.hx, k.hz) > 1 ? 1.9 : 0, false, toBall); return; }
  switch (k.task) {
    case 'chase': chase(m, p, prof); return;
    case 'press': press(m, p, prof, dt); return;
    case 'run': {
      const r = k.run;
      if (!r) break;
      const x = p.x * dir, line = team.offsideX, played = !!m.passTo && m.passTo.team === team;
      // Stay level with the last man until the ball is played, then go. He needs room to stop from a sprint,
      // and has to come back when the line steps up and leaves him the wrong side of it.
      const room = lerp(0.6, 1.3, prof.support ?? 0.4) + Math.max(0, p.vx * dir) ** 2 / 26;
      if (!played && x > line - 0.25) p.move(-dir, clamp((r.z - p.z) * 0.05, -0.4, 0.4), x > line + 1.5 ? p.vSprint * 0.85 : p.vJog, x > line + 1.5, x > line + 1.5 ? null : toBall);
      else if (!played && x > line - room) p.move(-dir * 0.06, r.z - p.z, p.vJog * 0.75, false, toBall);
      else p.moveTo(r.x, r.z, p.vSprint, true);
      return;
    }
    case 'box': {
      const d = dist(p.x, p.z, k.tx, k.tz);
      p.moveTo(k.tx, k.tz, d > 5 ? p.vSprint : p.vJog, d > 5, d < 2 ? toBall : null);
      return;
    }
    default: {
      const tx = k.task === 'home' ? (k.tx || k.hx) : k.tx, tz = k.task === 'home' ? (k.tz || k.hz) : k.tz;
      const d = dist(p.x, p.z, tx, tz);
      const behind = (p.x - b.x) * dir > 2 && !team.hasBall;                             // caught upfield
      const off = team.hasBall && p.x * dir > team.offsideX + 0.4 && p.x * dir > 0;      // drifted offside: get back in play
      const urgent = k.task === 'cover' ? d > 3 : k.task === 'mark' ? d > 4 : off ? d > 1.5 : behind ? d > 14 : d > 16;
      const pace = urgent && p.energy > 0.15 ? p.vSprint : d > 4 ? p.vJog : d > 1.4 ? 3.1 : 1.7;
      p.moveTo(tx, tz, pace, urgent, d < 7 ? toBall : null);
    }
  }
}

function chase(m, p, prof) {
  const k = p.ai, b = m.ball, team = p.team;
  const dx = k.iX - p.x, dz = k.iZ - p.z, d = Math.hypot(dx, dz);
  const toBall = Math.atan2(b.z - p.z, b.x - p.x);
  let them = 9; for (const o of team.opp.active) them = Math.min(them, o.ai.iT);
  const race = them < k.iT + 0.9;
  if (d < 0.45) p.move(0, 0, 0, false, toBall);
  else {
    // Arrive with the ball rather than overrunning it.
    const need = k.iT > 0.15 ? d / k.iT : p.vSprint;
    const v = race ? p.vSprint : clamp(need * 1.12, 2, p.vSprint);
    p.move(dx, dz, Math.min(v, Math.sqrt(2 * 8 * d) + 0.6), v > p.vJog, d < 1.5 && !race ? toBall : null);
  }
  firstTimeChoice(m, p, prof);
}

/** Before the ball arrives, decide whether to play it first time. */
function firstTimeChoice(m, p, prof) {
  const k = p.ai, b = m.ball, dir = p.team.dir;
  if (p.pending || k.iT > 0.55 || k.ftId === b.kickId) return;
  k.ftId = b.kickId;
  const X = k.iX * dir, Z = k.iZ * dir, D = Math.hypot(HL - X, Z);
  const high = k.iY > 1.2;
  if (D < (high ? 14 : 19)) {
    const xg = expectedGoals(m, p, k.iX, k.iZ, high);
    // Heading at goal from the edge of the area is a waste; nod it on instead.
    if (m.rng.chance(high ? clamp((11.5 - D) / 5, 0.08, 0.92) : clamp(xg * 2.6 + pressureOn(p) * 0.3, 0.1, 0.9))) { aiShoot(m, p, xg, true); return; }
  }
  if (high || k.iY > 0.9) {
    const own = X < -HL + 28;
    p.pending = { kind: own ? 'clear' : 'short', ax: dir * 0.9, az: Math.sign(p.z) * 0.4 || 0.2, power: 0.5, expires: m.time + 0.7 };
    return;
  }
  // One-touch lay-off when closed down
  const press = pressureOn(p);
  if (press > 0.3 && m.rng.chance(lerp(0.12, 0.5, skill(p.data.shortPass)) * (0.6 + p.team.tactics.tempo * 0.6))) {
    let best = null, bs = 0.62;
    for (const q of p.team.active) {
      if (q === p || q.isGK) continue;
      const d = dist(p.x, p.z, q.x, q.z);
      if (d < 5 || d > 22 || q.x * dir > p.team.offsideX) continue;
      const r = passChance(m, p, q, k.iX, k.iZ, q.x + q.vx * 0.6, q.z + q.vz * 0.6);
      const s = r.P + (q.x - p.x) * dir * 0.008;
      if (s > bs) { bs = s; best = q; }
    }
    if (best) { const l = dist(p.x, p.z, best.x, best.z); p.pending = { kind: 'short', ax: (best.x - p.x) / l, az: (best.z - p.z) / l, power: 0.3, target: best, expires: m.time + 0.7 }; }
  }
}

/** Close the carrier down, stay goal-side, pick the moment to tackle. Also used for a human holding "contain". */
export function press(m, p, prof, dt, contain = false) {
  const b = m.ball, k = p.ai, team = p.team, o = b.owner && b.owner.team !== team ? b.owner : k.pressOn;
  if (!o) { p.moveTo(b.x, b.z, p.vSprint, true); return; }
  const gx = -HL * team.dir;
  const lead = clamp(dist(p.x, p.z, o.x, o.z) / 9, 0.12, 0.7);
  const cx = o.x + o.vx * lead, cz = o.z + o.vz * lead;
  const ux = gx - cx, uz = -cz, l = Math.hypot(ux, uz) || 1;
  let gap = contain ? 1.7 : k.gap ?? 1.4;
  // The scouted shooter gets closed down earlier around the box.
  if (Math.hypot(gx - o.x, o.z) < 27) gap = Math.min(gap, lerp(1.5, 0.9, team.adapt.close));
  const tx = cx + ux / l * gap, tz = cz + uz / l * gap;
  const d = dist(p.x, p.z, tx, tz), db = dist(p.x, p.z, b.x, b.z);
  const toBall = Math.atan2(b.z - p.z, b.x - p.x);
  const beaten = (p.x - o.x) * team.dir > 0.8;
  const fast = d > 2.6 || beaten || o.speed > p.vJog;
  p.pressing = db < 3;
  if (d > 0.3) p.move(tx - p.x, tz - p.z, fast ? p.vSprint : clamp(d * 3 + o.speed * 0.8, 1.5, p.vJog), fast, d < 3 && !beaten ? toBall : null);
  else p.move(o.vx, o.vz, o.speed, false, toBall);
  if (contain || p.busy || !b.owner || b.owner.team === team || p.stun > 0) return;

  // Tackle timing: much more likely when the ball is away from the dribbler's foot.
  const exposed = dist(b.x, b.z, o.x, o.z);
  const front = Math.abs(angleDiff(p.heading, toBall)) < 0.9;
  if (db < 1.42 && front) {
    const inBox = Math.abs(p.x - gx) < BOX.D && Math.abs(p.z) < BOX.HW;
    let rate = lerp(0.5, 1.33, skill(p.data.aggression)) * team.against(o).tackle * (exposed > 0.72 ? 2.4 : 0.8) * (o.shielding ? 0.45 : 1) * (inBox ? 0.75 : 1);
    const segm = segDist(o.x, o.z, p.x, p.z, b.x, b.z);
    if (segm.d < 0.3 && segm.t < 0.8) rate *= 0.12;                                        // his body is in the way: do not dive in
    if (p.yellow) rate *= 0.75;
    if (k.gap > 2.2 && exposed < 0.8) rate *= 0.35;                                         // told to stand off
    if (m.rng.chance(rate * dt)) { beginTackle(m, p); return; }
  }
  if (beaten && db > 1.3 && db < 2.5 && o.speed > 5) {
    const lastMan = !team.active.some(q => q !== p && !q.isGK && (q.x - o.x) * team.dir < -1);
    const inBox = Math.abs(o.x - gx) < BOX.D && Math.abs(o.z) < BOX.HW;
    const rate = (inBox ? 0.06 : 0.28) * team.against(o).tackle * lerp(0.4, 1.5, skill(p.data.aggression)) * (p.yellow ? 0.3 : 1) * (lastMan ? 1.4 : 1);
    if (m.rng.chance(rate * dt)) beginSlide(m, p);
  }
}
