// keeper.js - goalkeeper decisions and saves: positioning, shot-stopping, one-on-ones, crosses and distribution.
import { PITCH, GOAL, BOX } from './constants.js';
import { clamp, clamp01, lerp, dist, segDist, angleDiff } from '../core/math.js';
import { skill } from './player.js';
import { beginKick } from './possession.js';
import { laneBlock } from './kicks.js';
import { PATH_DT } from './ball.js';

const HL = PITCH.HL;

export const inOwnBox = (p, x = p.x, z = p.z) => (x * -p.team.dir) > HL - BOX.D && Math.abs(z) < BOX.HW;

/** Where and when the live ball will cross a vertical plane x = plane. */
function crossing(m, planeX) {
  const b = m.ball, path = b.predict(), age = path.age / 60;
  const s = Math.sign(b.vx) || 1;
  if ((planeX - b.x) * s < 0) return null;
  for (let i = 1; i < path.n; i++) {
    if ((path.x[i] - planeX) * s >= 0) {
      const f = (planeX - path.x[i - 1]) / ((path.x[i] - path.x[i - 1]) || 1e-6);
      return { t: Math.max(0, (i - 1 + f) * PATH_DT - age), y: lerp(path.y[i - 1], path.y[i], f), z: lerp(path.z[i - 1], path.z[i], f) };
    }
  }
  return null;
}

export function keeperThink(m, p, dt) {
  const b = m.ball, team = p.team, dir = team.dir, gx = -HL * dir, k = p.ai;
  const boost = m.keeperBoost(team);
  p.keeperSet = false;

  if (b.held === p) { distribute(m, p, dt); return; }
  if (p.action && p.action.ctl < 0.3) return;
  if (b.owner === p) { clearWithFeet(m, p); return; }

  const toBall = Math.atan2(b.z - p.z, b.x - p.x);
  const incoming = b.vx * -dir > 4 && !b.owner && !b.held;
  // ---- a shot (or anything heading for goal)
  if (incoming) {
    const goal = crossing(m, gx);
    if (goal && Math.abs(goal.z) < GOAL.HW + 0.45 && goal.y < GOAL.H + 0.4 && goal.t < 2.2 && m.canHandle(p)) {
      if (k.shotId !== b.kickId) {
        k.shotId = b.kickId;
        const close = clamp01(1 - goal.t / 0.6);
        let react = lerp(0.29, 0.15, skill(p.data.gkReflexes)) / boost - (p.data.style === 'cat' ? 0.03 * close : 0);
        // From point-blank a set keeper commits early and hopes; a long backswing gives the shot away.
        if (goal.t < 0.5 && p.keeperSetT > 0.15 && m.rng.chance(lerp(0.4, 0.78, skill(p.data.gkReflexes)) * boost)) react *= 0.2;
        if (m.lastShot?.kind === 'power') react *= 0.55;
        k.reactAt = m.time + Math.max(0.03, react * m.rng.range(0.85, 1.2)) * (p.keeperSetT > 0.3 ? 0.9 : 1.12);
        // Reading the flight: bend and pace make it harder.
        const sig = lerp(0.46, 0.15, skill(p.data.gkPositioning)) * (0.6 + Math.abs(b.wy) / 45 + b.speed / 55) / boost * clamp(0.72 / goal.t, 0.3, 1);       // a long flight gives him time to see it
        k.misZ = m.rng.gauss(sig); k.misY = m.rng.gauss(sig * 0.45);
      }
      if (m.time < k.reactAt) { p.move(0, 0, 0, false, toBall); return; }
      saveShot(m, p, goal, boost);
      return;
    }
  }
  // ---- loose balls and crosses he can reach first
  if (!b.owner && !b.held && m.canHandleArea(p)) {
    const path = b.predict(), age = path.age / 60;
    const reachY = 2.35 + skill(p.data.jumping) * 0.3;
    for (let i = 1; i < 56; i++) {
      const t = i * PATH_DT - age;
      if (t < 0 || path.y[i] > reachY) continue;
      if (!inOwnBox(p, path.x[i], path.z[i])) continue;
      const out = Math.abs(path.x[i] - gx), wide = Math.abs(path.z[i]);
      if (path.y[i] > 1.2 && (out > 9.5 || wide > 11)) continue;           // stay home for deeper crosses
      const mine = p.timeTo(path.x[i], path.z[i], 0.8) + 0.12 / boost;
      if (mine > t) continue;
      let theirs = 9, ours = 9;
      for (const o of team.opp.active) theirs = Math.min(theirs, o.timeTo(path.x[i], path.z[i], 0.9));
      for (const o of team.active) if (o !== p) ours = Math.min(ours, o.timeTo(path.x[i], path.z[i], 0.9));
      const brave = 0.18 - skill(p.data.gkPositioning) * 0.14;
      if (theirs < mine + brave && !(path.y[i] > 1.7 && mine < t - 0.05)) break;
      if (ours < mine - 0.5 && b.hspeed < 8 && theirs > ours + 1.4 && path.y[i] < 1) break;    // a defender has it under control
      p.move(path.x[i] - p.x, path.z[i] - p.z, 9, true, null);
      if (dist(p.x, p.z, path.x[i], path.z[i]) < 0.5) p.move(0, 0, 0, false, toBall);
      if (path.y[i] > 2.0 && t < 0.3 && p.y === 0 && !p.busy) { p.vy = 2.6; p.start('catch', { ty: path.y[i] }); }
      return;
    }
  }
  // ---- one-on-one
  const o = b.owner && b.owner.team !== team ? b.owner : null;
  const ballOut = Math.abs(b.x - gx), rush = k.rushHeld;
  if (o) {
    let covered = false;
    for (const q of team.active) if (q !== p && dist(q.x, q.z, gx, 0) < dist(o.x, o.z, gx, 0) - 0.4 && segDist(q.x, q.z, b.x, b.z, gx, 0).d < 3.4) covered = true;
    const nearGoal = ballOut < (p.data.style === 'sweeper' ? 25 : 20) && Math.abs(b.z) < 17;
    if ((nearGoal && !covered) || rush) {
      const d = dist(p.x, p.z, b.x, b.z), loose = dist(o.x, o.z, b.x, b.z);
      if (d < 2.1 && b.y < 0.7 && inOwnBox(p, b.x, b.z) && (loose > 0.6 || d < 1.4) && !p.busy) { smother(m, p); return; }
      // Close the angle, but slow down to set as the striker gets near.
      const hold = rush ? 0 : lerp(2.6, 1.7, skill(p.data.gkPositioning));
      const want = clamp(d - hold, 0, 9), ang = Math.atan2(gx - b.x, -b.z);
      const tx = b.x + Math.sin(ang) * hold, tz = b.z + Math.cos(ang) * hold;
      const fast = d > 9.5 || rush;
      if (want > 0.3) p.move(tx - p.x, tz - p.z, fast ? 8 : 4.2, fast, toBall); else p.move(0, 0, 0, false, toBall);
      p.keeperSet = d < 12;
      p.keeperSetT = d < 12 && !fast ? 1 : 0;
      return;
    }
  }
  if (rush && !team.hasBall) { p.move(b.x - p.x, b.z - p.z, 9, true, null); return; }

  // ---- normal position: on the line between ball and goal centre
  const D = Math.hypot(b.x - gx, b.z);
  const sweeper = p.data.style === 'sweeper' ? 1.35 : 1;
  let out = lerp(1.1, 4.6, clamp01((D - 8) / 22));
  if (D > 34) out = lerp(4.6, 13, clamp01((D - 34) / 45)) * (team.hasBall ? 1.15 : 1) * sweeper;
  const angle = Math.atan2(Math.abs(b.z), Math.abs(b.x - gx));
  if (angle > 1) out *= lerp(1, 0.35, clamp01((angle - 1) / 0.5));
  const ux = (b.x - gx) / (D || 1), uz = b.z / (D || 1);
  let tx = gx + ux * out, tz = uz * out;
  if (angle > 0.9) tz = clamp(b.z * 0.2, -GOAL.HW + 0.35, GOAL.HW - 0.35) * lerp(0.6, 1, clamp01((angle - 0.9) / 0.5));
  tx = clamp(tx * dir, -HL + 0.35, 0) * dir;
  const d = dist(p.x, p.z, tx, tz), danger = D < 32 && !team.hasBall;
  if (d > 0.18) p.move(tx - p.x, tz - p.z, d > 5 ? 6.5 : danger ? Math.min(4.4, d * 4) : Math.min(2.6, d * 2), d > 9, D < 45 ? toBall : null);
  else p.move(0, 0, 0, false, toBall);
  p.keeperSet = D < 30 && !team.hasBall;
  p.keeperSetT = p.keeperSet && p.speed < 2.5 ? (p.keeperSetT || 0) + dt : 0;
}

function saveShot(m, p, goal, boost) {
  const b = m.ball, dir = p.team.dir;
  // Meet the ball at his own depth, not on the line.
  const at = crossing(m, p.x + dir * 0.25) || goal;
  const tz = at.z + p.ai.misZ * clamp01(at.t * 2.2), ty = Math.max(0.1, at.y + p.ai.misY * clamp01(at.t * 2));
  const dz = tz - p.z, ad = Math.abs(dz), face = Math.atan2(b.z - p.z, b.x - p.x);
  // Point-blank: no time to dive, so make himself as big as possible.
  if (at.t < 0.26 && ad < 1.25 && ty < 1.7 && ad > 0.25 && dist(b.x, b.z, p.x, p.z) < 7 && !p.busy) {
    p.start('spread', {}); p.heading = face; p.vx *= 0.4; p.vz = Math.sign(dz) * Math.min(1.6, ad * 1.5);
    return;
  }
  if (ad < 0.5) {
    p.move(0, dz, Math.min(3.4, ad * 7), false, face);
    if (at.t < 0.28 && !p.busy) {
      if (ty > 1.95) p.vy = clamp((ty - 1.95) * 5, 0, 3.2);
      p.start('catch', { ty, dur: 0.62 });
    }
    return;
  }
  const vd = lerp(4.3, 6.0, skill(p.data.gkDiving)) * Math.min(boost, 1.08);
  const armReach = ty > 1.9 ? 0.9 : 1.05;
  const need = Math.max(0, ad - armReach), tNeed = need / vd + 0.1;
  if (at.t > tNeed + 0.12 && at.t > 0.4) { p.move(0, dz, 4.6, false, face); return; }     // steps across first
  const a = p.start('dive', { side: 0, ty, tz });
  p.heading = face;
  // side: +1 dives to his own right
  a.side = Math.sign(dz * p.fx) || 1;
  const T = Math.max(0.1, at.t);
  const v = clamp((need + 0.05) / T, 0.5, vd);
  p.vz = Math.sign(dz) * v; p.vx *= 0.3;
  a.flight = clamp(T + 0.12, 0.3, 0.6);
  a.reachT = clamp(T, 0.08, 0.4);
  p.vy = ty > 1.7 ? lerp(2.6, 3.6, clamp01((ty - 1.7) / 0.8)) : ty > 0.7 ? 1.7 : 0.4;
  m.emit('dive', { p });
}

function smother(m, p) {
  const b = m.ball, t = 0.18;
  p.heading = Math.atan2(b.z + b.vz * t - p.z, b.x + b.vx * t - p.x);
  const d = dist(p.x, p.z, b.x + b.vx * t, b.z + b.vz * t), v = clamp((d - 0.5) / 0.22, 2, 7.5);
  p.vx = p.fx * v; p.vz = p.fz * v;
  p.start('smother');
}

/**
 * The keeper's reach during a dive, as points in world space: hip, shoulder and hands. The body tips over toward
 * the ball and the arms stretch for the spot he is aiming at. The animator uses the same pose.
 */
export function divePose(p, a) {
  const e = clamp01(a.t / a.reachT), fall = clamp01((a.t - a.flight) / 0.25);
  const rx = -p.fz * a.side, rz = p.fx * a.side;
  const lat = Math.max(0, (a.tz - p.z) * Math.sign(rz || 1));
  const tilt = lerp(clamp01(lat / 1.5) * 1.35 * e * (a.ty < 0.7 ? 1.12 : 1), 1.5, fall);
  const hipY = lerp(lerp(0.88, a.ty < 0.7 ? 0.35 : 0.8, e), 0.2, fall) + p.y;
  const sl = Math.sin(tilt) * 0.55, sy = hipY + Math.cos(tilt) * 0.55;
  // Hands: straight at the target, limited by arm length.
  let hl = lat - sl, hy = a.ty - sy; const d = Math.hypot(hl, hy) || 1, L = Math.min(d, 0.74) * e;
  hl = sl + hl / d * L; hy = Math.max(0.1, sy + hy / d * L);
  return { hx: p.x, hy: hipY, hz: p.z, sx: p.x + rx * sl, sy, sz: p.z + rz * sl, ax: p.x + rx * hl, ay: hy, az: p.z + rz * hl, tilt, e, fall };
}

function pointSeg(x, y, z, ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, l2 = dx * dx + dy * dy + dz * dz;
  const t = l2 > 1e-6 ? clamp01(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / l2) : 0;
  return { d: Math.hypot(x - ax - dx * t, y - ay - dy * t, z - az - dz * t), t };
}

/** Test the keeper's body and arms against the ball. Runs every tick for both keepers. */
export function keeperContact(m, p) {
  const b = m.ball;
  if (b.held || p.touchCd > 0 || !m.canHandle(p) || b.owner?.team === p.team) return;
  const a = p.action;
  const h = p.data.height / 100, hand = skill(p.data.gkHandling), boost = m.keeperBoost(p.team);
  const parts = [];                                                          // [ax, ay, az, bx, by, bz, radius, isArm]
  if (a && a.type === 'dive') {
    if (a.t < a.reachT + 0.15 && b.vx * -p.team.dir > 2) {
      // Eyes on the ball: the hands keep correcting while he is in the air.
      const c = crossing(m, p.x + p.team.dir * 0.2), k = Math.exp(-m.dt * lerp(2.5, 6, skill(p.data.gkReflexes)));
      if (c) { p.ai.misZ *= k; p.ai.misY *= k; a.tz = c.z + p.ai.misZ; a.ty = Math.max(0.1, c.y + p.ai.misY); }
    }
    const q = divePose(p, a);
    parts.push([q.hx, q.hy, q.hz, q.sx, q.sy, q.sz, 0.27, 0], [q.sx, q.sy, q.sz, q.ax, q.ay, q.az, 0.17 + hand * 0.07, 1]);
    parts.push([q.hx, q.hy, q.hz, q.hx - (q.sx - q.hx) * 1.2, Math.max(0.12, q.hy - 0.75), q.hz - (q.sz - q.hz) * 1.2, 0.14, 0]);       // trailing legs
  } else if (a && a.type === 'smother') {
    if (a.t > 0.75) return;
    parts.push([p.x - p.fx * 0.3, 0.3, p.z - p.fz * 0.3, p.x + p.fx * 1.05, 0.18, p.z + p.fz * 1.05, 0.38, 1]);
  } else if (a && a.type === 'spread') {
    const e = clamp01(a.t / 0.14) * (1 - clamp01((a.t - 0.4) / 0.2)), sx = -p.fz, sz = p.fx;
    for (const s of [-1, 1]) {
      parts.push([p.x, 0.75, p.z, p.x + sx * s * 0.8 * e, 0.14, p.z + sz * s * 0.8 * e, 0.17, 0]);      // legs split
      parts.push([p.x, 1.2, p.z, p.x + sx * s * 0.8 * e, 0.8, p.z + sz * s * 0.8 * e, 0.16, 1]);        // arms wide and low
    }
    parts.push([p.x, 0.7, p.z, p.x, 1.55, p.z, 0.3, 0]);
  } else {
    // On his feet: a standing capsule, plus arms if he is set.
    if (a && a.ctl === 0) return;
    parts.push([p.x, 0.2 + p.y, p.z, p.x, (a && a.type === 'catch' ? h + 0.55 : h + 0.2) + p.y, p.z, 0.42 + (p.keeperSet || a ? 0.14 : 0), 0]);
  }
  // Swept test: sample the ball's path this tick.
  const st = b.hspeed * m.dt > 0.25 ? 4 : 1;
  let hit = null;
  for (let i = 1; i <= st; i++) {
    const f = i / st, x = lerp(b.px, b.x, f), y = lerp(b.py, b.y, f), z = lerp(b.pz, b.z, f);
    for (const [ax, ay, az, bx, by, bz, r, arm] of parts) {
      const s = pointSeg(x, y, z, ax, ay, az, bx, by, bz);
      if (s.d < r && (!hit || s.d / r < hit.d)) hit = { d: s.d / r, t: arm ? s.t : 0, x, y, z };
    }
  }
  if (!hit) return;
  const rel = Math.hypot(b.vx - p.vx, b.vy, b.vz - p.vz);
  const o = b.owner;
  if (o && a?.type !== 'smother' && !m.rng.chance(0.25)) return;
  const wasShot = !!m.lastShot && m.lastShot.p.team !== p.team;
  b.x = hit.x; b.y = Math.max(0.11, hit.y); b.z = hit.z; b.owner = null;
  const stretch = a?.type === 'dive' ? clamp01(hit.t) * clamp01(Math.abs(b.z - p.z) / 1.15) : 0;
  const holdP = clamp(lerp(0.54, 0.98, hand) * boost - Math.max(0, rel - 13) * lerp(0.055, 0.032, hand) - stretch * 0.38 - (hit.y > 2.1 ? 0.12 : 0) - hit.d * 0.12, 0.02, 0.99);
  if (wasShot) { p.stats.saves++; m.emit('save', { p, rel, held: false, stretch }); }
  m.noteTouch(p, true);
  if (m.rng.chance(holdP)) { m.keeperGather(p); return; }
  // Parry: push it wide and away. At full stretch he may only get fingertips to it.
  p.touchCd = 0.4;
  const tip = stretch > 0.8 && m.rng.chance(clamp((rel - 19) / 42, 0.02, 0.25));
  const out = p.team.dir, side = Math.sign(b.z - p.z || b.z || 1);
  if (tip) { b.setVel(b.vx * 0.74, b.vy * 0.7 + m.rng.range(0.5, 4.5), b.vz * 0.7 + side * m.rng.range(2, 7)); }
  else {
    const good = skill(p.data.gkReflexes) * 0.5 + hand * 0.5;
    const lat = m.rng.range(3.5, 7.5) * (0.6 + good * 0.6) + rel * 0.08, fwd = m.rng.range(0.5, 5) * (1.2 - good * 0.6) + rel * 0.06;
    const back = stretch > 0.2 && m.rng.chance(0.72);                       // turned round the post
    b.setVel(back ? -out * m.rng.range(2, 5) : out * fwd, m.rng.range(0.4, 3), side * lat);
  }
  b.kickId++;
  if (m.lastShot) m.savedShot = { ...m.lastShot, at: m.time };
  m.passTo = null; m.lastShot = null;
  m.emit('touch', { p, hard: rel });
}

function distribute(m, p, dt) {
  const k = p.ai, team = p.team;
  if (p.action) return;
  k.holdT = (k.holdT || 0) + dt;
  p.move(0, 0, 0, false, p.controlled && k.aimFace != null ? k.aimFace : team.dir > 0 ? 0 : Math.PI);
  const limit = 5.8;
  if (p.controlled && k.holdT < limit) return;                                // the human decides
  if (k.holdT < 1.1 + (k.wait ??= m.rng.range(0.2, 1.4))) {
    // Walk to the edge of the area while team-mates move up.
    const edge = -team.dir * (HL - BOX.D + 1.5);
    if ((edge - p.x) * team.dir > 0.5) p.move(team.dir, 0, 2.6, false, null);
    return;
  }
  let best = null, bs = 0.5;
  for (const q of team.active) {
    if (q === p) continue;
    const d = dist(p.x, p.z, q.x, q.z);
    if (d < 8 || d > 36) continue;
    let opp = 9; for (const o of team.opp.active) opp = Math.min(opp, dist(o.x, o.z, q.x, q.z));
    const s = clamp01((opp - 3) / 7) + (1 - laneBlock(team.opp.active, p.x, p.z, q.x, q.z, 14)) * 0.5 - d * 0.008 - 0.35 * team.tactics.tempo;
    if (s > bs) { bs = s; best = q; }
  }
  k.wait = null;
  if (best) {
    const ax = best.x - p.x, az = best.z - p.z, l = Math.hypot(ax, az);
    beginKick(m, p, { kind: 'gkroll', ax: ax / l, az: az / l, power: 0.5, target: best });
  } else {
    const az = m.rng.range(-0.35, 0.35), l = Math.hypot(1, az);
    beginKick(m, p, { kind: 'punt', ax: team.dir / l, az: az / l, power: 0.7 });
  }
}

/** Back-passes and balls outside the area: use his feet. */
function clearWithFeet(m, p) {
  if (p.busy) return;
  const team = p.team;
  let near = 99; for (const o of team.opp.active) near = Math.min(near, o.timeTo(p.x, p.z, 0.8));
  if (p.controlled) return;
  if (p.ownTime < 0.35 && near > 0.9) { p.move(team.dir, 0, 1.5); return; }
  let best = null, bs = 0.35;
  for (const q of team.active) {
    if (q === p) continue;
    const d = dist(p.x, p.z, q.x, q.z);
    if (d < 6 || d > 38) continue;
    let opp = 9; for (const o of team.opp.active) opp = Math.min(opp, dist(o.x, o.z, q.x, q.z));
    const s = clamp01((opp - 2) / 6) * 0.7 + (1 - laneBlock(team.opp.active, p.x, p.z, q.x, q.z, 15)) * 0.6 - d * 0.006;
    if (s > bs) { bs = s; best = q; }
  }
  if (best && near > 0.6) { const l = dist(p.x, p.z, best.x, best.z); beginKick(m, p, { kind: 'short', ax: (best.x - p.x) / l, az: (best.z - p.z) / l, power: 0.5, target: best }); }
  else { const az = Math.sign(p.z || 1) * 0.5, l = Math.hypot(1, az); beginKick(m, p, { kind: 'clear', ax: team.dir / l, az: az / l, power: 0.7 }); }
}
