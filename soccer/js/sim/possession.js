// possession.js - everything between a player and the ball that is not a kick: first touches, dribbling touches,
// interceptions, blocks, tackles, shoulder challenges, fouls and skill moves.
import { BALL_R, PITCH } from './constants.js';
import { clamp, clamp01, lerp, angleDiff, wrapAngle, segDist } from '../core/math.js';
import { skill } from './player.js';
import { executeKick, pressureOn } from './kicks.js';
import { SAVES } from './keeper.js';

const KICKS = { pass: 1, lob: 1, shot: 1, power: 1, volley: 1, header: 1, throwin: 1, gkthrow: 1, punt: 1, setkick: 1 };

/** Start a kicking action. The ball is actually struck later, when the foot arrives. */
export function beginKick(m, p, spec) {
  const b = m.ball;
  if (p.busy && !(spec.force)) return false;
  let type = { short: 'pass', through: 'pass', lob: 'lob', cross: 'lob', clear: 'lob', chip: 'lob', shot: 'shot', finesse: 'shot', power: 'power', header: 'header', throw: 'throwin', gkroll: 'gkthrow', punt: 'punt' }[spec.kind];
  if (spec.set) type = 'setkick';
  else if (spec.first && b.y > 0.5 && type !== 'header') type = 'volley';
  const a = p.start(type, { spec });
  const off = Math.abs(angleDiff(p.heading, Math.atan2(spec.az, spec.ax)));
  // Needs to open the body first. A player under human control is already shaping up while the button is held.
  if (off > 1.3 && !spec.set && type !== 'header') a.strike += p.controlled ? 0.03 + (off - 1.3) * 0.035 : 0.08 + (off - 1.3) * 0.07;
  if (spec.wound) a.strike = Math.max(type === 'power' ? 0.2 : 0.05, a.strike - spec.wound * 0.6);
  if (spec.eta !== undefined) a.strike = Math.max(0.05, spec.eta);
  a.dur = Math.max(a.dur, a.strike + 0.22);
  a.aim = Math.atan2(spec.az, spec.ax);
  p.pending = null;
  if (b.owner === p && !spec.set && !b.held && b.y < 0.5) setForKick(b, p, a);
  return true;
}

/** The last little touch before a kick: roll the ball to where the striking foot will be. */
function setForKick(b, p, a) {
  const T = a.strike, ctl = a.ctl ?? 0.5, k = 1 - (1 - ctl) * 0.25;
  const x = p.x + p.vx * T * k + Math.cos(a.aim) * 0.5, z = p.z + p.vz * T * k + Math.sin(a.aim) * 0.5;
  let dx = (x - b.x) / T, dz = (z - b.z) / T; const l = Math.hypot(dx, dz), max = p.speed + 7;
  if (l > max) { dx *= max / l; dz *= max / l; }
  b.setVel(dx, 0, dz);
}

/** Run kicks that are in progress; strike when the timing and the ball are both right. */
export function updateKick(m, p, dt) {
  const a = p.action;
  if (!a || !KICKS[a.type] || a.done) return;
  const b = m.ball, spec = a.spec;
  // Turn into the strike.
  if (a.type !== 'header' || p.y === 0) {
    const maxTurn = (p.controlled ? 14 : 9) * dt, d = angleDiff(p.heading, a.aim);
    const keep = a.type === 'power' || a.type === 'shot' ? 0.12 : 0.55;      // passes can be played slightly across the body
    if (Math.abs(d) > keep) p.heading = wrapAngle(p.heading + clamp(d, -maxTurn, maxTurn));
  }
  if (a.type === 'header' && !a.jumped && spec.jump > 0.05 && a.t >= a.strike - Math.min(a.strike, spec.jumpTime)) { a.jumped = true; p.vy = Math.sqrt(2 * 9.81 * spec.jump); }
  if (a.t + dt * 0.5 < a.strike) return;
  const d = Math.hypot(b.x - p.x, b.z - p.z);
  if (b.held === p) { a.done = true; releaseFromHands(m, p, spec); return; }
  const high = a.type === 'header', own = b.owner === p;
  const reachOk = high ? d < 0.95 && b.y > 0.9 + p.y * 0.5 && b.y < 2.35 + p.y : d < (own ? 1.6 : spec.first ? 1.25 : 1.15) && b.y < 1.35;
  const free = own || b.owner === null || (spec.first && b.owner?.team === p.team);
  if (reachOk && free && !b.held) {
    a.done = true;
    if (!spec.set && b.owner !== p) m.noteTouch(p, true);
    if (m.offsideWhistle) return;
    executeKick(m, p, spec);
  } else if (a.t > a.strike + 0.32 || (b.owner && b.owner !== p)) {
    // Mistimed: swing at fresh air, then carry on.
    a.done = true; a.missed = true;
  } else if (!high) a.t = Math.min(a.t, a.strike);         // hold the backswing until the ball arrives
}

function releaseFromHands(m, p, spec) {
  const b = m.ball, f = 0.45;
  if (spec.kind === 'punt') { b.x = p.x + p.fx * 0.7; b.z = p.z + p.fz * 0.7; b.y = 0.55; }
  else if (spec.kind === 'throw') { b.x = p.x + p.fx * f; b.z = p.z + p.fz * f; b.y = 2.15; }
  else { b.x = p.x + p.fx * 0.6; b.z = p.z + p.fz * 0.6; b.y = spec.power < 0.3 ? 0.35 : 1.8; }
  b.held = null;
  executeKick(m, p, spec);
}

// ---------------------------------------------------------------- carrying the ball

/** How far away the ball can be and still be played with the next stride. */
const stride = p => 1.12 + clamp01((p.speed - 4) / 5) * 0.28;

/**
 * Where the player wants to go is kept in `want`; `cmd` is what the legs do. Normally they are the same. Only when a
 * touch has got away from him does he have to run after the ball before he can do what he wants with it.
 */
export function followBall(m, p) {
  const b = m.ball, c = p.cmd, w = p.want;
  w.x = c.x; w.z = c.z; w.speed = c.speed; w.sprint = c.sprint;
  if (p.action && p.action.ctl === 0) return;
  const lead = 0.1, dx = b.x + (b.vx - p.vx) * lead - p.x, dz = b.z + (b.vz - p.vz) * lead - p.z, d = Math.hypot(dx, dz);
  const k = clamp01((d - stride(p) * 0.92) / 0.45);
  if (k <= 0) return;
  // Only a touch that has really got away makes a jogging player break into a sprint.
  const cap = c.sprint ? p.vSprint : lerp(Math.max(2.4, Math.min(c.speed, p.vJog)) * 1.06, p.vSprint, clamp01((d - 1.4) / 0.6));
  const need = Math.min(cap, b.hspeed * 0.98 + (d - 0.6) * 4), ux = dx / d, uz = dz / d;
  const cx = lerp(c.x * Math.min(c.speed, p.vSprint), ux * need, k), cz = lerp(c.z * Math.min(c.speed, p.vSprint), uz * need, k), l = Math.hypot(cx, cz) || 1;
  c.x = cx / l; c.z = cz / l; c.speed = l;
  if (l > p.vJog * 1.1) c.sprint = true;
}

/** The owner nudges the ball along with real touches; between touches the ball rolls freely and can be nicked. */
export function dribble(m, p, dt) {
  const b = m.ball, a = p.action, d = p.data, w = p.want;
  const dx = b.x - p.x, dz = b.z - p.z, dist = Math.hypot(dx, dz);
  if (dist > 2.6 || b.y > 2.3) { b.owner = null; m.emit('ranaway', { p }); return; }
  if (a && KICKS[a.type]) return;
  if (a && a.ctl === 0) { b.owner = null; return; }
  if (b.y > 0.55) return;
  const reach = stride(p), now = p.speed, since = 0.24 - p.touchPulse;                       // seconds since the last touch
  const standing = w.speed < 0.4, wx = w.x, wz = w.z;
  const shield = p.shielding ? 1 : 0, dri = skill(d.dribbling), ctrl = skill(d.ballControl);

  if (standing) {
    // Stand on the ball: kill it just in front, at once.
    if ((dist > 0.62 || b.hspeed > 0.6 + now * 0.4) && dist < reach + 0.25 && since > 0.07) {
      const T = 0.18, k = Math.max(0, 1 - p.brake * T / Math.max(now, 0.1) * 0.5);
      touchTo(m, p, p.x + p.vx * T * k + p.fx * 0.42, p.z + p.vz * T * k + p.fz * 0.42, T, 0);
      p.dribbleCd = 0.12;
    }
    return;
  }
  // A change of mind is acted on with the next stride: compare the way the ball is rolling with where he wants to go.
  const roll = b.hspeed > 0.8 ? Math.abs(angleDiff(Math.atan2(b.vz, b.vx), Math.atan2(wz, wx))) : Math.abs(angleDiff(Math.atan2(dz, dx), Math.atan2(wz, wx))) * 0.5;
  const change = roll > 0.35 && since > (roll > 1.2 ? 0.055 : 0.09), slower = b.hspeed > Math.max(now, w.speed) + 2.2 && w.speed < now - 1.2 && since > 0.1;
  if (p.dribbleCd > 0 && !change && !slower) return;
  if (dist > reach + (change ? 0.22 : 0)) return;

  const sp = Math.min(w.speed, p.maxSpeed(w.sprint, true));
  const turn = now > 1 ? Math.abs(angleDiff(Math.atan2(p.vz, p.vx), Math.atan2(wz, wx))) : 0, sharp = turn > 0.6;
  const sprint = w.sprint && !shield && now > p.vJog * 0.8;
  let T = sharp ? 0.2 : shield ? 0.22 : sprint ? lerp(0.44, 0.34, dri) : lerp(0.3, 0.24, dri);
  // Where will he be when he touches it again? His own momentum decides that.
  let ex = wx * sp - p.vx, ez = wz * sp - p.vz; const dv = Math.hypot(ex, ez), can = (sharp ? p.lateral : p.accel * 0.7) * p.zip * T, k = dv > can ? can / dv : 1;
  ex *= k; ez *= k;
  const mx = p.vx * T + ex * T * 0.5, mz = p.vz * T + ez * T * 0.5;
  let lead = shield ? 0.34 : 0.4 + now * (sprint ? lerp(0.095, 0.062, dri) : lerp(0.05, 0.03, dri));
  if (sharp) lead = 0.36 + (1 - clamp01(turn / 3)) * 0.2;
  // Heavy touches: tired, pressed, sprinting players with poor control push it too far.
  const press = pressureOn(p), care = m.touchCare(p);
  const rough = lerp(0.11, 0.02, ctrl) * (1 + press * 0.6 + (sprint ? 0.7 : 0) + (1 - p.fitness) * 0.6 + (sharp ? 0.2 : 0)) * care;
  const err = m.rng.gauss(rough);
  if (sprint && !sharp && m.rng.chance(lerp(0.065, 0.006, dri) * (1 + press) * care)) { lead += m.rng.range(0.4, 0.9); T += 0.1; p.stats.heavy = (p.stats.heavy || 0) + 1; }
  const ca = Math.cos(err * 1.5), sa = Math.sin(err * 1.5);
  const lx = (wx * ca - wz * sa) * lead * (1 + Math.abs(err)), lz = (wx * sa + wz * ca) * lead * (1 + Math.abs(err));
  touchTo(m, p, p.x + mx + lx, p.z + mz + lz, T, sprint ? m.rng.range(0, 0.3) : 0);
  p.dribbleCd = T * 0.82;
}

/** Give the ball the velocity that takes it to (x, z) in time T on the ground. */
function touchTo(m, p, x, z, T, hop) {
  const b = m.ball;
  // Players know where the lines are: a close-control touch is kept in play unless momentum makes that impossible.
  const inX = PITCH.HL - 0.45, inZ = PITCH.HW - 0.4;
  if (Math.abs(x) > inX && Math.abs(b.x) < PITCH.HL) x = Math.sign(x) * lerp(Math.abs(x), inX, 0.9);
  if (Math.abs(z) > inZ && Math.abs(b.z) < PITCH.HW) z = Math.sign(z) * lerp(Math.abs(z), inZ, 0.9);
  const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz);
  const v = d / T + 0.5 * 1.25 * T;
  const k = d > 1e-4 ? v / d : 0;
  b.setVel(dx * k, b.y > 0.2 ? Math.min(b.vy, 0) * 0.3 : hop, dz * k);
  const rx = -p.fz, rz = p.fx;
  p.lastTouchFoot = (dx * rx + dz * rz) + (b.x - p.x) * rx + (b.z - p.z) * rz >= 0 ? 1 : -1;
  p.touchPulse = 0.24;
  p.stats.touches++;
  m.noteTouch(p, false);
  m.emit('touch', { p, soft: true });
}

// ---------------------------------------------------------------- a loose ball meets players

/** Closest approach of the ball to a player during this tick, allowing for fast shots. */
function sweep(b, p) { return segDist(p.x, p.z, b.px, b.pz, b.x, b.z).d; }

export function resolveLooseBall(m, dt) {
  const b = m.ball;
  if (b.held || b.owner) return;
  // First-time actions queued by a human or the AI fire just before the ball arrives.
  for (const p of m.players) if (p.pending) tryFirstTime(m, p);

  let cands = null;
  const speed = b.speed;
  for (const p of m.players) {
    if (!p.active || p.touchCd > 0 || p.isGK && p.action && SAVES.has(p.action.type)) continue;
    if (p.isGK && m.canHandle(p) && speed > 11) continue;                             // a shot at the keeper is his hands' business
    if (p.down) { continue; }
    const d = sweep(b, p);
    if (d > 1.35) continue;
    (cands ||= []).push({ p, d });
  }
  if (!cands) return;
  cands.sort((x, y) => x.d - y.d);
  for (const { p, d } of cands) {
    const a = p.action;
    if (a && KICKS[a.type] && !a.done) { if (d < 1.2) return; continue; }       // about to strike it first time
    const h = b.y - p.y;
    const receiver = m.passTo === p;
    const mate = m.lastKickTeam === p.team && !receiver && m.passTo;
    const rel = Math.hypot(b.vx - p.vx, b.vy, b.vz - p.vz);

    // Body block: a fast ball that hits someone square on.
    const shotAt = (m.lastShot && m.lastShot.p.team !== p.team) || p.blockId === b.kickId;   // defenders stretch a leg at shots and crosses
    const wide = shotAt ? Math.max(p.blockId === b.kickId && h < 1.15 ? p.blockR : 0, h < 0.9 ? lerp(0.32, 0.46, clamp01(p.team.prof.cut)) : lerp(0.27, 0.34, clamp01(p.team.prof.cut))) : 0.34;
    if (d < wide && h < 1.75 && rel > (receiver ? 21 : 13.5)) {
      if (mate && m.lastShot) continue;                                          // team-mates get out of the way of shots
      if (shotAt && m.rng.chance(m.lastShot ? 0.5 : 0.75)) { p.stats.blocks++; m.emit('block', { p }); deflect(m, p, rel); } else blockBall(m, p, rel);
      return;
    }
    if (h > 2.0) continue;
    if (mate && m.passTo.timeTo(b.x, b.z) < 1.2 && d > 0.35 && speed > 5) continue;   // let it run to the intended receiver

    let reach = h < 0.75 ? 0.72 : h < 1.55 ? 0.55 : 0.42;
    if (receiver) reach += 0.22;
    else if (rel > 6) reach += 0.18 + skill(p.data.interceptions) * 0.14 + (p.traits.has('reader') ? 0.12 : 0);
    if (d > reach) continue;

    if (!receiver && m.lastKickTeam && m.lastKickTeam !== p.team && (rel > 7 || speed > 7)) {
      // Cutting out a pass takes anticipation. One attempt per kick.
      if (p.missedKick === b.kickId) continue;
      const since = m.time - m.lastKickAt;
      let chance = lerp(0.3, 0.82, skill(p.data.interceptions)) * clamp01(1.25 - rel / 36) * lerp(0.2, 1, clamp01(since / 0.5));
      chance *= lerp(1.15, 0.7, clamp01(d / reach)) * (h > 1 ? 0.8 : 1) * (p.controlled ? Math.max(1.1, p.team.prof.cut) : p.team.prof.cut) * (m.time < p.ai.lapse ? 0.3 : 1);
      if (!m.rng.chance(chance)) { p.missedKick = b.kickId; if (d < 0.4 && m.rng.chance(0.4)) { deflect(m, p, rel); return; } continue; }
      p.stats.interceptions++; p.team.stats.interceptions++;
      m.emit('intercept', { p });
    }
    firstTouch(m, p, rel, h);
    return;
  }
}

/** Defenders in the way of a shot throw a leg at it, if they react in time. */
export function throwBlocks(m, shooter, gz, gx = PITCH.HL * shooter.team.dir) {
  const b = m.ball, team = shooter.team.opp, sp = Math.max(8, b.speed);
  for (const q of team.active) {
    if (q.isGK || q.busy || q.stun > 0.1) continue;
    const s = segDist(q.x, q.z, b.x, b.z, gx, gz), D = Math.hypot(gx - b.x, gz - b.z) * s.t;
    if (D < 0.7 || D > 11 || s.d > 1.35) continue;
    const t = D / sp, d = q.data, sharp = skill(d.reactions * 0.4 + d.defAwareness * 0.6);
    const reach = 0.34 + Math.min(0.62, Math.max(0, t + lerp(0.02, 0.13, sharp)) * 4.4);
    if (s.d > reach || !m.rng.chance(lerp(0.35, 0.8, sharp) * (m.time < q.ai.lapse ? 0.3 : 1) * (q.controlled ? 1.1 : Math.min(q.team.prof.cut, 1.1)))) continue;
    const px = b.x + (gx - b.x) * s.t - q.x, pz = b.z + (gz - b.z) * s.t - q.z;
    q.heading = Math.atan2(b.z - q.z, b.x - q.x);
    q.start('block', { side: Math.sign(-q.fz * px + q.fx * pz) || 1, reach: Math.min(1, s.d / 0.9) });
    q.blockId = b.kickId; q.blockR = s.d + 0.2;
  }
}

function blockBall(m, p, rel) {
  const b = m.ball;
  let nx = b.x - p.x, nz = b.z - p.z; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
  if (l < 0.05) { nx = -b.vx / (b.hspeed || 1); nz = -b.vz / (b.hspeed || 1); }
  const vn = b.vx * nx + b.vz * nz;
  const e = m.rng.range(0.15, 0.4);
  const jx = m.rng.range(-2, 2), jz = m.rng.range(-2, 2);
  let vx = b.vx - (1 + e) * Math.min(vn, 0) * nx, vz = b.vz - (1 + e) * Math.min(vn, 0) * nz;
  vx = vx * 0.55 + jx; vz = vz * 0.55 + jz;
  b.setVel(vx, Math.abs(b.vy) * 0.4 + m.rng.range(0, 2.6), vz);
  b.kickId++;
  p.touchCd = 0.18; p.trapPulse = 0.2;
  m.noteTouch(p, true);
  if (m.lastShot) { p.stats.blocks++; m.emit('block', { p }); }
  m.emit('touch', { p, hard: rel });
  m.passTo = null;
}
function deflect(m, p, rel) {
  const b = m.ball, a = m.rng.range(-0.95, 0.95), k = m.rng.range(0.45, 0.8), c = Math.cos(a), s = Math.sin(a);
  b.setVel((b.vx * c - b.vz * s) * k, b.vy * 0.5 + m.rng.range(0, 1.5), (b.vx * s + b.vz * c) * k);
  b.kickId++; p.touchCd = 0.3;
  m.noteTouch(p, true); m.emit('touch', { p, hard: rel }); m.passTo = null;
}

/** Bring a moving ball under control. Quality depends on the pass, the pressure and the player. */
function firstTouch(m, p, rel, h) {
  const b = m.ball, d = p.data;
  if (p.isGK && m.canHandle(p)) { m.keeperGather(p); return; }
  const ctrl = skill(d.firstTouch) * 0.65 + skill(d.ballControl) * 0.35, press = pressureOn(p) * (p.traits.has('velcro') ? 0.5 : 1), care = m.touchCare(p);
  const hard = clamp01((rel - 5) / 24) * 0.75 + (h > 0.6 ? 0.18 : 0) + (h > 1.3 ? 0.12 : 0) + press * 0.18 + clamp01((p.speed - 5) / 4) * 0.16;
  const slack = (Math.max(0, hard - lerp(0.16, 0.52, ctrl)) + Math.abs(m.rng.gauss(lerp(0.10, 0.03, ctrl)))) * care;
  let dirx = p.cmd.x, dirz = p.cmd.z;
  if (p.cmd.speed < 0.4) { dirx = p.fx; dirz = p.fz; }
  m.noteTouch(p, true);
  if (m.offsideWhistle) return;
  p.stats.touches++;
  p.touchCd = 0.08; p.trapPulse = 0.3; p.touchPulse = 0.24;
  m.emit('touch', { p, hard: rel });
  if (slack > 0.62) {
    p.stats.lost++;
    m.emit('miscontrol', { p });
    // Miscontrolled: it runs away.
    const a = m.rng.range(-0.9, 0.9), c = Math.cos(a), s = Math.sin(a), k = lerp(0.3, 0.5, clamp01(slack - 0.6));
    b.setVel((b.vx * c - b.vz * s) * k + p.vx * 0.4, Math.min(2.2, Math.abs(b.vy) * 0.3), (b.vx * s + b.vz * c) * k + p.vz * 0.4);
    b.kickId++; p.touchCd = 0.3;
    m.passTo = null;
    return;
  }
  const T = 0.34, err = m.rng.gauss(slack * 0.9);
  const c = Math.cos(err), s = Math.sin(err);
  const push = (p.cmd.speed > 0.4 ? 0.5 + p.speed * 0.05 : 0.4) + slack * 1.9;
  let tx = p.x + p.vx * T + (dirx * c - dirz * s) * push, tz = p.z + p.vz * T + (dirx * s + dirz * c) * push;
  if (Math.abs(tz) > PITCH.HW - 0.4) tz = Math.sign(tz) * lerp(Math.abs(tz), PITCH.HW - 0.4, 0.85);
  b.setVel((tx - b.x) / T, h > 0.5 ? Math.min(0, b.vy) * 0.15 - 1.6 : 0, (tz - b.z) / T);
  b.owner = p; b.kickId++;
  p.dribbleCd = T * 0.75;
  m.onControl(p);
}

/** If the ball is about to reach a player who has queued a first-time action, start it on time. */
function tryFirstTime(m, p) {
  const b = m.ball, spec = p.pending;
  if (m.time > spec.expires || p.busy || !p.active) { if (m.time > spec.expires) p.pending = null; return; }
  if (p.touchCd > 0) return;
  // Look a third of a second ahead at 1/60 steps for the closest approach.
  let best = 1e9, bt = 0, by = 0;
  const path = b.predict(), age = path.age / 60;
  for (let i = 0; i <= 7; i++) {
    const t = i * 0.05 + age, k = Math.min(Math.floor(t / 0.05), path.n - 2), f = t / 0.05 - k;
    const bx = lerp(path.x[k], path.x[k + 1], f), bz = lerp(path.z[k], path.z[k + 1], f), y = lerp(path.y[k], path.y[k + 1], f);
    const d = Math.hypot(bx - p.x - p.vx * t * 0.9, bz - p.z - p.vz * t * 0.9);
    if (d < best) { best = d; bt = i * 0.05; by = y; }
  }
  if (best > 0.85 || by > 2.95) return;
  const aerial = by > 1.25;
  const jumpMax = lerp(0.28, 0.62, skill(p.data.jumping)) + (p.traits.has('aerial') ? 0.08 : 0);
  const headY = p.data.height / 100 - 0.12;
  if (aerial && by > headY + jumpMax + 0.15) return;
  const wind = aerial ? 0.24 : spec.kind === 'power' ? 0.3 : 0.17;
  if (bt > wind + 0.03) return;
  const go = { ...spec, first: true, eta: Math.max(0.03, bt) };
  if (aerial) {
    go.goal = spec.kind === 'shot' || spec.kind === 'finesse' || spec.kind === 'power' || spec.kind === 'chip';
    go.kind = 'header'; go.clear = spec.kind === 'lob' || spec.kind === 'clear' || spec.kind === 'cross';
    go.jump = clamp(by - headY, 0, jumpMax);
    go.jumpTime = go.jump > 0 ? Math.sqrt(2 * go.jump / 9.81) : 0;
    // Aerial duels: the better header, better placed, gets there.
    const rival = p.team.opp.active.find(o => !o.isGK && Math.hypot(o.x - b.x, o.z - b.z) < 1.3 && o.touchCd <= 0 && !o.busy);
    if (rival && !spec.dueled) {
      spec.dueled = true;
      const s = q => skill(q.data.heading) + skill(q.data.jumping) * 0.6 + skill(q.data.strength) * 0.4 + (q.data.height - 180) / 22 + (q.traits.has('targetman') ? 0.2 : 0) + (q.traits.has('aerial') ? 0.15 : 0) + (q.controlled ? m.profile.user.help * 0.35 : 0) - (!q.team.human && q.team.opp.human ? (1 - Math.min(1, q.team.prof.tackle)) * 0.5 : 0);
      if (!m.rng.chance(1 / (1 + Math.exp((s(rival) - s(p)) * 1.7)))) { p.pending = null; p.touchCd = 0.25; return; }
    }
  }
  if (go.kind === 'finesse' && by > 0.6) go.kind = 'shot';
  beginKick(m, p, go);
}

// ---------------------------------------------------------------- defending

/** help: 0..1, tackling assistance for a human. A longer lunge, a better chance, and fewer fouls. */
export function beginTackle(m, p, help = 0) {
  if (p.busy || p.isGK) return false;
  const b = m.ball, to = Math.atan2(b.z - p.z, b.x - p.x), d = Math.hypot(b.x - p.x, b.z - p.z);
  const off = angleDiff(p.heading, to);
  const swing = 0.7 + help * 0.9 + (p.controlled ? 0.25 : 0);
  if (d < 2.8 && Math.abs(off) < 1.6 + help) p.heading = wrapAngle(p.heading + clamp(off, -swing, swing));
  const a = p.start('tackle', { help });
  // A lunge: a short burst toward the ball.
  const k = clamp(d - 0.6, 0, 1.1 + help * 0.5) / 0.2;
  p.vx = lerp(p.vx, p.vx * 0.55 + p.fx * k, 0.8); p.vz = lerp(p.vz, p.vz * 0.55 + p.fz * k, 0.8);
  a.foot = angleDiff(p.heading, to) > 0 ? 1 : -1;
  return true;
}
export function beginSlide(m, p, help = 0) {
  if (p.busy || p.isGK) return false;
  const b = m.ball, t = 0.35;
  const to = Math.atan2(b.z + b.vz * t - p.z, b.x + b.vx * t - p.x);
  const off = angleDiff(p.heading, to);
  p.heading = wrapAngle(p.heading + clamp(off, -0.8 - help * 0.5, 0.8 + help * 0.5));
  const sp = Math.max(p.speed, 5) * 1.06 + 0.8;
  p.vx = p.fx * sp; p.vz = p.fz * sp;
  const a = p.start('slide', { help });
  a.foot = off > 0 ? 1 : -1;
  a.entry = sp;
  p.energy = Math.max(0, p.energy - 0.04);
  return true;
}

export function updateTackle(m, p) {
  const a = p.action;
  if (!a || a.done || (a.type !== 'tackle' && a.type !== 'slide')) return;
  if (a.t < a.from || a.t > a.to) return;
  const b = m.ball, slide = a.type === 'slide';
  const def = skill(slide ? p.data.slideTackle : p.data.standTackle), help = a.help || 0;
  const reach = (slide ? 1.45 : 1.02) + def * 0.18 + (p.traits.has('wall') ? 0.12 : 0) + (slide && p.traits.has('slider') ? 0.12 : 0) + help * 0.16;
  // The leg covers a capsule in front of the player.
  const tipx = p.x + p.fx * reach, tipz = p.z + p.fz * reach;
  const s = segDist(b.x, b.z, p.x, p.z, tipx, tipz);
  const ballOk = s.d < (slide ? 0.42 : 0.34) + def * 0.12 + help * 0.14 && b.y < (slide ? 0.45 : 0.7) && !b.held;
  const victim = b.owner && b.owner.team !== p.team ? b.owner : null;
  // Is an opponent's leg in the way before the ball?
  let man = null, mt = 9;
  for (const o of p.team.opp.active) {
    if (o.isGK && b.held === o || o.y > 0.35 || o.down) continue;
    const q = segDist(o.x, o.z, p.x, p.z, tipx, tipz);
    if (q.d < (slide ? 0.36 : 0.27) && q.t < mt) { man = o; mt = q.t; }
  }
  if (ballOk && (!man || s.t <= mt + 0.22 + help * 0.3)) {
    a.done = true;
    winBall(m, p, victim, slide, man);
    return;
  }
  if (man && a.t > a.from + 0.03) {
    a.done = true;
    if (!slide && help && m.rng.chance(help * 0.7)) return;                                 // assisted tackles pull out of a mistimed one
    commitFoul(m, p, man, slide, a);
  }
}

function winBall(m, p, victim, slide, man) {
  const b = m.ball, rng = m.rng;
  if (victim && !slide) {
    // A 50/50 decided by tackling against dribbling, strength and shielding.
    const atk = skill(victim.data.dribbling) * 0.6 + skill(victim.data.balance) * 0.25 + skill(victim.data.strength) * 0.2 + (victim.shielding ? 0.35 : 0);
    const dfd = skill(p.data.standTackle) * 0.85 + skill(p.data.strength) * 0.2;
    // Assistance shows here: a beginner's tackles mostly come off, an easy opponent's mostly do not.
    const soft = !p.team.human && victim.team.human ? Math.min(1, 0.45 + p.team.against(victim).tackle * 0.55) : 1, own = p.controlled ? (p.action?.help || 0) * 0.42 : 0;
    if (!rng.chance(clamp(0.42 + (dfd - atk) * 0.65 + own, 0.2, 0.95) * soft)) {
      p.stun = Math.max(p.stun, 0.34); m.emit('tackleMiss', { p });
      // Late: he gets a piece of the man instead.
      const behind = Math.cos(angleDiff(p.heading, victim.heading)) > 0.4;
      if (rng.chance((behind ? 0.42 : 0.2) * lerp(1.25, 0.6, skill(p.data.standTackle)) * lerp(0.8, 1.25, skill(p.data.aggression)) * (p.controlled ? 1 - (p.action?.help || 0) * 0.8 : 1))) commitFoul(m, p, victim, false, p.action || { help: 0 });
      return;
    }
  }
  p.stats.tackles++; p.team.stats.tackles++;
  if (victim) victim.stats.lost++;
  m.noteTouch(p, true);
  const clean = !slide && rng.chance(0.35 + skill(p.data.ballControl) * 0.4);
  if (clean) {
    b.setVel(p.vx * 0.7 + p.fx * 1.6, 0, p.vz * 0.7 + p.fz * 1.6);
    b.owner = p; p.dribbleCd = 0.18; b.kickId++;
    m.onControl(p);
  } else {
    const an = p.heading + rng.range(-0.75, 0.75), sp = slide ? rng.range(6, 11) : rng.range(3, 5.5);
    b.owner = null; b.setVel(Math.cos(an) * sp, slide ? rng.range(0, 1.8) : 0, Math.sin(an) * sp); b.kickId++;
    p.touchCd = slide ? 0.5 : 0.12;
  }
  m.passTo = null;
  if (victim) {
    victim.touchCd = 0.45;
    if (!victim.busy) victim.start(slide || man ? 'stumble' : 'stumble');
  } else if (man && slide && !man.busy) man.start('stumble');
  m.emit('tackle', { p, victim, slide });
}

function commitFoul(m, p, man, slide, a) {
  // From behind and at speed is worse.
  const behind = Math.cos(angleDiff(p.heading, man.heading)) > 0.5;
  const rel = Math.hypot(p.vx - man.vx, p.vz - man.vz);
  let sev = (slide ? p.traits.has('slider') ? 0.34 : 0.42 : 0.12) + (behind ? 0.22 : 0) + clamp01(rel / 10) * 0.25 + m.rng.range(-0.12, 0.14) - (a.help || 0) * 0.14;
  const hasIt = m.ball.owner === man;
  const near = Math.hypot(m.ball.x - man.x, m.ball.z - man.z) < 2.6;
  if (!near && !slide) { return; }
  // Referees let light contact go.
  const seen = slide ? 0.95 : hasIt ? 0.82 : 0.5;
  if (man.action === null || man.action.ctl > 0) man.start(sev > 0.42 ? 'fall' : 'stumble');
  if (hasIt) { m.ball.owner = null; man.touchCd = 0.4; }
  m.emit('contact', { p, man, sev });
  m.knock(man, sev, true);
  if (!m.rng.chance(seen)) return;
  m.foul(p, man, sev);
}

/** Players are solid. Resolves overlaps, and lets the stronger player win shoulder-to-shoulder battles. */
export function collidePlayers(m, dt) {
  const list = m.players;
  for (let i = 0; i < list.length; i++) {
    const p = list[i]; if (!p.active) continue;
    for (let j = i + 1; j < list.length; j++) {
      const q = list[j]; if (!q.active) continue;
      const dx = q.x - p.x, dz = q.z - p.z, d2 = dx * dx + dz * dz;
      const r = p.down || q.down ? 0.42 : 0.62;
      if (d2 > r * r || d2 < 1e-8) continue;
      if (Math.abs(p.y - q.y) > 0.9) continue;
      const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, pen = r - d;
      const mp = p.data.height * (1 + (p.data.build || 0) * 0.15) + p.data.strength * 0.8, mq = q.data.height * (1 + (q.data.build || 0) * 0.15) + q.data.strength * 0.8;
      const wp = mq / (mp + mq), wq = 1 - wp;
      p.x -= nx * pen * wp; p.z -= nz * pen * wp;
      q.x += nx * pen * wq; q.z += nz * pen * wq;
      const vn = (q.vx - p.vx) * nx + (q.vz - p.vz) * nz;
      if (vn < 0) {
        const j2 = -vn * 0.6;
        p.vx -= nx * j2 * wp; p.vz -= nz * j2 * wp; q.vx += nx * j2 * wq; q.vz += nz * j2 * wq;
      }
      if (p.team !== q.team) shoulder(m, p, q, dt);
    }
  }
}
function shoulder(m, p, q, dt) {
  const b = m.ball, o = b.owner === p ? p : b.owner === q ? q : null;
  if (!o || o.busy) return;
  const e = o === p ? q : p;
  if (e.busy || e.isGK) return;
  const s = x => skill(x.data.strength) + skill(x.data.balance) * 0.4 + (x.data.build || 0) * 0.15 + (x.traits.has('bruiser') ? 0.16 : 0);
  const soft = !e.team.human && o.team.human ? (1 - Math.min(1, e.team.against(o).tackle)) * 0.45 : 0;
  const edge = s(e) * (e.pressing ? 1.15 : 0.7) - s(o) * (o.shielding ? 1.7 : 1) - 0.12 - soft;
  if (m.rng.chance(clamp(0.5 + edge * 1.6, soft ? 0.01 : 0.06, 2.2) * dt)) {
    o.start('stumble'); b.owner = null;
    b.vx += m.rng.range(-1.5, 1.5); b.vz += m.rng.range(-1.5, 1.5); b.kickId++;
    o.touchCd = 0.35; o.stats.lost++;
    m.emit('contact', { p: e, man: o, sev: 0.1, shoulder: true });
    // Fair if it is shoulder to shoulder; a push in the back is a foul.
    if (Math.cos(Math.atan2(o.z - e.z, o.x - e.x) - o.heading) > 0.55 && m.rng.chance(e.controlled ? 0.3 : 0.5)) m.foul(e, o, 0.14 + m.rng.range(0, 0.14));
  }
}

/** Defenders close to a loose dribbling touch can simply take the ball. */
export function nickBall(m, dt) {
  const b = m.ball, o = b.owner;
  if (!o || b.y > 0.5) return;
  const od = Math.hypot(b.x - o.x, b.z - o.z);
  for (const p of o.team.opp.active) {
    if (p.busy || p.touchCd > 0 || p.stun > 0 || p.down) continue;
    const d = Math.hypot(b.x - p.x, b.z - p.z);
    if (d > 0.6 || od < 0.55 || d > od - 0.15) continue;                          // only a touch that has left his feet is up for grabs
    if (Math.abs(angleDiff(p.heading, Math.atan2(b.z - p.z, b.x - p.x))) > 1.9) continue;
    if (p.isGK && m.canHandle(p)) { m.keeperGather(p); return; }
    p.touchCd = 0.3;
    const ease = p.controlled ? 1 + m.profile.user.help : !p.team.human && o.team.human ? Math.min(1, p.team.against(o).tackle) : 1;
    if (!m.rng.chance(lerp(0.07, 0.25, skill(p.data.standTackle)) * (o.shielding ? 0.35 : 1) * ease)) continue;
    o.stats.lost++; p.stats.tackles++; p.team.stats.tackles++;
    o.touchCd = 0.35;
    m.noteTouch(p, true);
    m.emit('nick', { p, victim: o });
    b.owner = p; b.kickId++; p.touchCd = 0; p.dribbleCd = 0;
    m.onControl(p);
    return;
  }
}

// ---------------------------------------------------------------- skill moves

/** side: -1 left, 1 right (player's own left/right), 0 = straight. Returns true if the move started. */
export function beginSkill(m, p, type, side = 0) {
  const b = m.ball;
  if (p.busy || b.owner !== p || b.y > 0.4) return false;
  if (Math.hypot(b.x - p.x, b.z - p.z) > 1.15) return false;
  const a = p.start(type, { side });
  const fx = p.fx, fz = p.fz, rx = -fz, rz = fx;
  const sp = p.speed, q = skill(p.data.dribbling);
  a.exit = null;
  if (type === 'roll') {
    const lat = 3.4 + q * 1.2, fwd = Math.min(sp, 4) * 0.75;
    p.vx = fx * fwd + rx * side * lat; p.vz = fz * fwd + rz * side * lat;
    touchTo(m, p, p.x + p.vx * 0.34 + fx * 0.5, p.z + p.vz * 0.34 + fz * 0.5, 0.34, 0);
    a.dir = Math.atan2(fz, fx);
  } else if (type === 'stepover') {
    touchTo(m, p, p.x + p.vx * 0.36 + fx * 0.55, p.z + p.vz * 0.36 + fz * 0.55, 0.36, 0);
  } else if (type === 'roulette') {
    const s = side || 1, turn = p.heading + s * 0.55;
    const v = Math.max(3.2, sp * 0.75);
    p.vx = Math.cos(turn) * v; p.vz = Math.sin(turn) * v;
    touchTo(m, p, p.x + p.vx * 0.55 + Math.cos(turn) * 0.5, p.z + p.vz * 0.55 + Math.sin(turn) * 0.5, 0.55, 0);
    a.spin = s; a.from0 = p.heading; a.dir = turn; a.side = s;
  } else if (type === 'dragback') {
    a.from0 = p.heading; a.dir = wrapAngle(p.heading + Math.PI); a.side = side || 1;
    p.vx *= 0.3; p.vz *= 0.3;
    touchTo(m, p, p.x - fx * 0.75, p.z - fz * 0.75, 0.32, 0);
  }
  p.dribbleCd = a.dur * 0.85;
  // Nearby defenders may bite.
  const bonus = p.traits.has('trickster') ? 0.18 : 0;
  for (const o of p.team.opp.active) {
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d > 3.4 || o.isGK || o.busy) continue;
    const ch = 0.38 + (q - skill(o.data.defAwareness)) * 0.55 + (p.data.skill - 60) * 0.0048 + bonus - (o.controlled ? 0.25 : 0) + (p.controlled ? m.profile.user.help * 0.2 : 0);
    const used = (p.skillUsed = Math.max(0, (p.skillUsed || 0)));
    if (m.rng.chance(clamp(ch - used * 0.12, 0.08, 0.85))) { o.stun = Math.max(o.stun, m.rng.range(0.28, 0.5) + bonus); o.vx *= 0.55; o.vz *= 0.55; p.stats.dribbles++; }
  }
  p.skillUsed = (p.skillUsed || 0) + 1;                                          // spamming the same trick stops working
  m.emit('skill', { p, type });
  return true;
}

export function updateSkill(m, p, dt) {
  const a = p.action;
  p.skillUsed = Math.max(0, (p.skillUsed || 0) - dt * 0.16);
  if (!a) return;
  if (a.type === 'roulette') p.heading = wrapAngle(a.from0 + (a.spin * Math.PI * 2 + angleDiff(a.from0, a.dir)) * clamp01(a.t / (a.dur * 0.92)));
  else if (a.type === 'dragback') p.heading = wrapAngle(a.from0 + a.side * Math.PI * clamp01(a.t / (a.dur * 0.85)));
  else if (a.type === 'stepover' && a.t > a.dur * 0.62 && !a.burst) {
    a.burst = true;
    const sp = Math.min(p.speed + 1.6, p.maxSpeed(true, true)), dx = p.cmd.speed > 0.3 ? p.cmd.x : p.fx, dz = p.cmd.speed > 0.3 ? p.cmd.z : p.fz;
    p.vx = dx * sp; p.vz = dz * sp; p.dribbleCd = 0;
  }
}

export { KICKS };
