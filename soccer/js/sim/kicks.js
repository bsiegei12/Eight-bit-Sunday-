// kicks.js - every way the ball leaves a player: aim, weight, spin and error for passes, crosses, shots, headers and throws.
import { BALL_R, GOAL, PITCH, BOX } from './constants.js';
import { integrate, rollSpeedFor, rollTime } from './ball.js';
import { clamp, clamp01, lerp, angleDiff, segDist } from '../core/math.js';
import { skill } from './player.js';

const HL = PITCH.HL, HW = PITCH.HW;

/** Simulate a launch until it crosses a goal line. Returns the crossing point, or null if it never gets there. */
function flyToPlane(x0, y0, z0, v, planeX) {
  const s = { x: x0, y: y0, z: z0, vx: v.vx, vy: v.vy, vz: v.vz, wx: v.wx, wy: v.wy, wz: v.wz };
  const dir = Math.sign(planeX - x0);
  for (let i = 0; i < 260; i++) {
    const ox = s.x, oy = s.y, oz = s.z;
    integrate(s, 1 / 90);
    if ((s.x - planeX) * dir >= 0) {
      const t = (planeX - ox) / (s.x - ox || 1e-6);
      return { y: lerp(oy, s.y, t), z: lerp(oz, s.z, t), t: (i + t) / 90 };
    }
    if (Math.abs(s.vx) < 0.4) break;
  }
  return null;
}

/** Build velocity and spin from azimuth, elevation, speed and spin rates (back: + lifts, side: + bends left). */
function launch(az, el, sp, back, side) {
  const dx = Math.cos(az), dz = Math.sin(az), h = Math.cos(el) * sp;
  return { vx: dx * h, vy: Math.sin(el) * sp, vz: dz * h, wx: -dz * back, wy: side, wz: dx * back };
}

/** Find the launch that sends the ball through (planeX, y, z) at the given speed and spin. */
export function solveShot(x0, y0, z0, planeX, y, z, sp, back, side) {
  let az = Math.atan2(z - z0, planeX - x0);
  const d = Math.hypot(planeX - x0, z - z0);
  let el = Math.atan2(y - y0, d) + 0.5 * 9.81 * d / (sp * sp) * 0.9;
  let v = launch(az, el, sp, back, side);
  for (let i = 0; i < 7; i++) {
    const h = flyToPlane(x0, y0, z0, v, planeX);
    if (!h) { sp *= 1.12; v = launch(az, el, sp, back, side); continue; }
    const ey = y - h.y, ez = z - h.z;
    if (Math.abs(ey) < 0.03 && Math.abs(ez) < 0.03) break;
    el = clamp(el + ey / d * 0.85, -0.1, 0.9);
    az += Math.atan2(ez, d) * 0.9 * Math.sign(Math.cos(az) || 1);
    v = launch(az, el, sp, back, side);
  }
  return v;
}

/** Solve a lofted ball that comes down through height `yEnd` at the target, for a chosen launch angle. */
export function solveLoft(x0, y0, z0, x1, z1, yEnd, el, back, side) {
  const D = Math.hypot(x1 - x0, z1 - z0);
  let az = Math.atan2(z1 - z0, x1 - x0);
  let sp = Math.sqrt(9.81 * D / Math.max(0.2, Math.sin(2 * el))) * 1.08 + 0.5;
  let v, tFlight = 1;
  for (let i = 0; i < 9; i++) {
    v = launch(az, el, sp, back, side);
    const s = { x: x0, y: y0, z: z0, ...v };
    let land = null, py = s.y;
    for (let k = 0; k < 420; k++) {
      const ox = s.x, oz = s.z; py = s.y;
      integrate(s, 1 / 90);
      if (s.vy < 0 && s.y <= Math.max(yEnd, BALL_R + 0.005)) { land = { x: s.x, z: s.z, t: k / 90 }; break; }
      if (Math.hypot(s.x - x0, s.z - z0) > D * 2.5) { land = { x: ox, z: oz, t: k / 90 }; break; }
    }
    if (!land) { sp *= 0.9; continue; }
    tFlight = land.t;
    const got = Math.hypot(land.x - x0, land.z - z0);
    const azErr = angleDiff(Math.atan2(land.z - z0, land.x - x0), Math.atan2(z1 - z0, x1 - x0));
    if (Math.abs(got - D) < 0.15 && Math.abs(azErr) < 0.004) break;
    az += azErr;
    sp = clamp(sp * (1 + (D - got) / Math.max(D, 1) * 0.52), 4, 40);
  }
  return { v, t: tFlight };
}

// ---------------------------------------------------------------- choosing a receiver

/** How exposed the straight line from a to b is: 0 = clear, 1 = an opponent is standing in it. */
export function laneBlock(opps, ax, az, bx, bz, ballSpeed = 15) {
  let worst = 0;
  const len = Math.hypot(bx - ax, bz - az);
  for (const o of opps) {
    if (!o.active) continue;
    const s = segDist(o.x, o.z, ax, az, bx, bz);
    if (s.t <= 0.03) continue;
    const t = s.t * len / ballSpeed;
    const margin = s.d - (0.75 + Math.max(0, t - 0.22) * 4.2);
    worst = Math.max(worst, clamp01(1 - margin / 2.2));
  }
  return worst;
}

export function findPassTarget(m, p, dx, dz, power, kind) {
  const help = p.controlled ? m.profile.user.pass : 0;
  // With assistance on, a man standing offside is only picked when there is nobody else in that direction.
  if (help > 0.55 && m.rules.offside) { const q = choosePassTarget(m, p, dx, dz, power, kind, true, 0); if (q) return q; }
  const q = choosePassTarget(m, p, dx, dz, power, kind, false, 0);
  // Nobody there at all: a beginner did not mean to give it away, so look further round for the best man who is free.
  return q || (help > 0.5 ? choosePassTarget(m, p, dx, dz, power, kind, m.rules.offside, (help - 0.5) * 2) : null);
}
function choosePassTarget(m, p, dx, dz, power, kind, onside, wide) {
  const team = p.team, help = p.controlled ? m.profile.user.pass : 0.4;                      // passing assistance: a wider cone, and safer choices
  const wanted = kind === 'short' ? lerp(9, 34, power) : kind === 'through' ? lerp(12, 34, power) : lerp(18, 52, power);
  let best = null, bs = wide ? 4 : 1.55;
  for (const q of team.active) {
    if (q === p || (q.isGK && kind !== 'short')) continue;
    const lead = kind === 'through' ? 0.5 : 0.25;
    const qx = q.x + q.vx * lead - p.x, qz = q.z + q.vz * lead - p.z;
    const d = Math.hypot(qx, qz);
    if (d < 2.2) continue;
    const ang = Math.abs(angleDiff(Math.atan2(dz, dx), Math.atan2(qz, qx)));
    if (ang > (wide ? lerp(1.2, 2.3, wide) : (kind === 'short' ? 0.95 : 0.85) * lerp(0.8, 1.3, help))) continue;
    let s = wide ? ang * 0.8 : (ang / lerp(0.36, 0.52, help)) ** 1.5 * 0.62;
    s += Math.abs(d - wanted) / 26 * lerp(0.8, 0.5, help);
    if (kind !== 'lob') s += laneBlock(team.opp.active, p.x, p.z, q.x + q.vx * 0.4, q.z + q.vz * 0.4) * lerp(0.12, 0.62, help);
    if (q.isGK) s += 0.45;
    if (q.offside || (q.x * team.dir > (team.offsideX || 99) + 0.15 && q.x * team.dir > 0)) { if (onside) continue; s += lerp(0.2, 0.75, help); }
    if (q.ai.run) s -= kind === 'short' ? 0.08 : 0.26;
    if (kind === 'through') s -= clamp((q.x - p.x) * team.dir / 30, -0.3, 0.3);
    if (s < bs) { bs = s; best = q; }
  }
  return best;
}

/** How fast a pass should still be rolling when it arrives: firm to feet, runner's pace for a through ball. */
export const arriveSpeed = (kind, D) => (kind === 'through' ? 8.2 : lerp(7.2, 10.2, clamp01((D - 6) / 20)));

/** Where to lead a receiver so that ball and runner arrive together. */
export function leadPoint(p, q, kind, team, power = 0.4) {
  let x = q.x, z = q.z;
  for (let i = 0; i < 4; i++) {
    const d = Math.hypot(x - p.x, z - p.z);
    const v0 = clamp(rollSpeedFor(d, arriveSpeed(kind, d)), 8, 27);
    const t = Math.min(rollTime(v0, d), 3) || 1;
    if (kind === 'through') {
      const push = lerp(4.5, 11, power);
      const run = q.ai.run;
      let ux = team.dir, uz = 0;
      if (run) { ux = run.x - q.x; uz = run.z - q.z; const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l; }
      else if (q.speed > 2.5) { ux = q.vx / q.speed * 0.6 + team.dir * 0.4; uz = q.vz / q.speed * 0.6; }
      const go = Math.min(q.vSprint * Math.max(0, t - 0.25), 24);
      const reach = Math.max(push * 0.6, Math.min(go, push + 4));
      x = q.x + ux * reach; z = q.z + uz * reach;
    } else {
      const k = Math.min(t, 1.3) * 0.92;
      x = q.x + q.vx * k; z = q.z + q.vz * k;
    }
  }
  return { x: clamp(x, -HL + 1, HL - 1.2), z: clamp(z, -HW + 0.8, HW - 0.8) };
}

// ---------------------------------------------------------------- executing

/** 0 = calm, 1 = an opponent is right on top of the player. */
export function pressureOn(p) {
  let best = 0;
  for (const o of p.team.opp.active) {
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d < 3.2) best = Math.max(best, clamp01((3.2 - d) / 2.2) * (o.down ? 0.2 : 1));
  }
  return best;
}

function errorScale(m, p, spec) {
  const team = p.team;
  let e = 1;
  const off = Math.abs(angleDiff(p.heading, Math.atan2(spec.az, spec.ax)));
  e += clamp01((off - 0.5) / 1.6) * 0.9;                          // striking across the body
  e += pressureOn(p) * lerp(0.75, 0.3, skill(p.data.composure));
  e += clamp01((p.speed - 4.5) / 4.5) * 0.45;
  if (spec.first) e += lerp(0.9, 0.32, skill(p.data.ballControl) * 0.5 + skill(p.data.reactions) * 0.5);
  if (spec.weak) e += (1 - p.data.weakFoot / 99) * 0.72;
  e += (1 - p.fitness) * 0.5;
  return e * (spec.set ? 0.8 : 1);
}

/** Which foot meets the ball, and whether it is the weaker one. */
export function chooseFoot(p, b, spec) {
  const rx = -p.fz, rz = p.fx;
  const side = (b.x - p.x) * rx + (b.z - p.z) * rz;        // + = ball on the right
  const natural = p.data.foot === 'R' ? 1 : -1;
  const cross = (Math.cos(p.heading) * spec.az - Math.sin(p.heading) * spec.ax);
  let foot = natural;
  if (side * natural < -0.16 || cross * natural > 0.75) foot = -natural;
  if (spec.kind === 'finesse' || spec.kind === 'power' || spec.set) foot = natural;
  return { foot, weak: foot !== natural };
}

/**
 * Strike the ball. `spec` holds kind, aim direction (ax, az), power 0..1 and optionally a target player or point.
 * Returns the velocity applied, after skill-based error.
 */
export function executeKick(m, p, spec) {
  const b = m.ball, rng = m.rng, d = p.data, team = p.team;
  const err = m.errors(p);
  const x0 = b.x, z0 = b.z, y0 = Math.max(b.y, BALL_R);
  const f = chooseFoot(p, b, spec); spec.weak = f.weak; p.lastTouchFoot = f.foot;
  const es = errorScale(m, p, spec);
  const kind = spec.kind;
  let v, target = spec.target ?? null, aim = null, shot = null;

  if (kind === 'shot' || kind === 'finesse' || kind === 'power' || kind === 'chip' || (kind === 'header' && spec.goal)) {
    shot = shotLaunch(m, p, spec, es * err.shot, x0, y0, z0, f.foot);
    v = shot.v;
  } else {
    const passMul = err.pass * (spec.set && p.traits.has('deadball') ? 0.6 : 1);
    if (kind === 'short' || kind === 'through') {
      if (!target && spec.auto !== false) target = findPassTarget(m, p, spec.ax, spec.az, spec.power, kind);
      aim = spec.point ?? (target ? leadPoint(p, target, kind, team, spec.power) : { x: x0 + spec.ax * lerp(10, 32, spec.power), z: z0 + spec.az * lerp(10, 32, spec.power) });
      const D = Math.max(1.5, Math.hypot(aim.x - x0, aim.z - z0));
      const arrive = arriveSpeed(kind, D) * (p.controlled ? lerp(lerp(0.86, 1.2, spec.power), 1.02, m.profile.user.pass) : 1) * (spec.firm ? 1.22 : 1);
      const cap = spec.throwin ? 15 : lerp(23, 28, skill(d.shortPass));
      let sp = clamp(rollSpeedFor(D, arrive), 7, cap);
      const q = kind === 'through' ? skill(d.vision) * 0.5 + skill(d.shortPass) * 0.5 + (p.traits.has('playmaker') ? 0.12 : 0) : skill(d.shortPass);
      const sig = lerp(0.062, 0.013, q) * es * passMul;
      const az = Math.atan2(aim.z - z0, aim.x - x0) + rng.gauss(sig);
      sp *= 1 + rng.gauss(lerp(0.07, 0.02, q) * es * passMul);
      const bobble = spec.first || y0 > 0.4 ? rng.range(0, 1.4) : D > 26 ? 1.6 : 0;
      v = { vx: Math.cos(az) * sp, vy: bobble + (y0 > 0.5 ? -1 : 0), vz: Math.sin(az) * sp, wx: null, wy: 0, wz: null };
    } else if (kind === 'throw' || kind === 'gkroll') {
      if (!target) target = findPassTarget(m, p, spec.ax, spec.az, spec.power * 0.8, 'short');
      const reach = kind === 'throw' ? lerp(9, 24, spec.power) : lerp(12, 34, spec.power);
      aim = target ? { x: target.x + target.vx * 0.5, z: target.z + target.vz * 0.5 } : { x: x0 + spec.ax * reach, z: z0 + spec.az * reach };
      let D = Math.hypot(aim.x - x0, aim.z - z0);
      const max = kind === 'throw' ? 26 : 38;
      if (D > max) { aim.x = x0 + (aim.x - x0) * max / D; aim.z = z0 + (aim.z - z0) * max / D; D = max; }
      const r = solveLoft(x0, y0, z0, aim.x, aim.z, D < 14 ? 0.35 : 0.9, D < 12 ? 0.12 : 0.42, 4, 0);
      v = r.v; jitter(v, rng, 0.02 * es, 0.03);
    } else if (kind === 'header') {
      // Cushioned or cleared header
      if (!target && !spec.clear) target = findPassTarget(m, p, spec.ax, spec.az, 0.1, 'short');
      const D = target ? clamp(Math.hypot(target.x - x0, target.z - z0), 4, 18) : 16;
      let az0 = target ? Math.atan2(target.z + target.vz * 0.6 - z0, target.x + target.vx * 0.6 - x0) : Math.atan2(spec.az, spec.ax);
      // Under the crossbar with a striker on his back, a defender puts it behind for a corner.
      if (spec.clear && !p.controlled && x0 * -team.dir > HL - 9 && Math.abs(z0) > 1 && pressureOn(p) > 0.25 && rng.chance(0.6)) az0 = Math.atan2(Math.sign(z0) * 1.2, -team.dir);
      const az = az0 + rng.gauss(lerp(0.2, 0.06, skill(d.heading)) * es);
      const sp = spec.clear ? lerp(11, 16, skill(d.heading)) : clamp(5 + D * 0.55, 7, 14);
      const el = spec.clear ? 0.6 : D > 9 ? 0.28 : -0.05;
      v = launch(az, el, sp, 0, 0);
      aim = { x: x0 + Math.cos(az) * D, z: z0 + Math.sin(az) * D };
    } else {
      // Lofted balls: lob, cross, clearance, punt
      const wide = kind === 'cross';
      if (!target && kind !== 'clear' && !spec.point) target = wide ? pickCrossTarget(m, p, spec) : findPassTarget(m, p, spec.ax, spec.az, spec.power, 'lob');
      let D = lerp(18, 48, spec.power), yEnd = 0.9, el = 0.62, back = 28, side = 0;
      if (kind === 'clear') { D = lerp(38, 58, spec.power); el = 0.7; }
      if (kind === 'punt') { D = lerp(42, 66, skill(d.gkKicking) * 0.6 + spec.power * 0.4); el = 0.74; }
      if (spec.point) aim = { ...spec.point };
      else if (target) {
        const T = 1.1 + Math.hypot(target.x - x0, target.z - z0) * 0.022;
        aim = wide ? { x: target.cx ?? target.x + target.vx * T * 0.8, z: target.cz ?? target.z + target.vz * T * 0.8 } : { x: target.x + target.vx * T * 0.8 + team.dir * 1.2, z: target.z + target.vz * T * 0.8 };
      } else aim = { x: x0 + spec.ax * D, z: z0 + spec.az * D };
      aim.x = clamp(aim.x, -HL + 1, HL - 1); aim.z = clamp(aim.z, -HW + 1, HW - 1);
      D = Math.hypot(aim.x - x0, aim.z - z0);
      if (wide) {
        yEnd = 1.75; el = spec.driven ? 0.24 : lerp(0.36, 0.48, clamp01(D / 40));
        side = f.foot * lerp(10, 34, skill(d.curve));
        back = 12;
      } else if (D < 16) el = 0.78;
      const q = wide ? skill(d.crossing) + (p.traits.has('crosser') ? 0.12 : 0) : kind === 'punt' ? skill(d.gkKicking) : skill(d.longPass) + (p.traits.has('switcher') ? 0.14 : 0);
      const sig = lerp(0.085, 0.022, clamp01(q)) * es * passMul;
      const a = rng.gauss(sig), l = 1 + rng.gauss(sig * 0.9);
      const ca = Math.cos(a), sa = Math.sin(a), ex = (aim.x - x0) * l, ez = (aim.z - z0) * l;
      const r = solveLoft(x0, y0, z0, x0 + ex * ca - ez * sa, z0 + ex * sa + ez * ca, yEnd, el, back, side);
      v = r.v;
    }
  }

  b.owner = null; b.held = null;
  b.x = x0; b.z = z0; b.y = y0;
  b.setVel(v.vx, v.vy, v.vz, v.wx, v.wy, v.wz);
  b.kickId++;
  p.touchCd = kind === 'header' ? 0.5 : 0.42;
  m.onKick(p, spec, target?.player ?? target, aim, shot);
  return v;
}

function jitter(v, rng, ang, spd) {
  const a = rng.gauss(ang), s = 1 + rng.gauss(spd), c = Math.cos(a), n = Math.sin(a);
  const x = v.vx, z = v.vz;
  v.vx = (x * c - z * n) * s; v.vz = (x * n + z * c) * s; v.vy *= s;
}

/** Pick where on the goal to aim from stick direction, then add skill-based scatter at the goal plane. */
function shotLaunch(m, p, spec, es, x0, y0, z0, foot) {
  const d = p.data, rng = m.rng, team = p.team;
  const gx = HL * team.dir;
  const dist = Math.hypot(gx - x0, z0);
  let tz, ty;
  const pw = clamp01(spec.power);
  if (spec.tz !== undefined) { tz = spec.tz; ty = spec.ty; }
  else {
    // Stick: across the goal picks the corner. A ray toward the goal is respected, then pulled inside the posts.
    const stick = clamp(spec.az * 1.25, -1, 1);
    const ray = spec.ax * team.dir > 0.15 ? z0 + spec.az / spec.ax * team.dir * (gx - x0) * team.dir : NaN;
    tz = Math.abs(stick) < 0.12 ? clamp(z0 * 0.18, -1.2, 1.2) : stick * 3.0;
    if (Number.isFinite(ray) && Math.abs(ray) < 7) tz = lerp(tz, clamp(ray, -3.25, 3.25), 0.55);
    tz = clamp(tz, -3.15, 3.15);
    ty = pw < 0.2 ? 0.25 : pw < 0.82 ? lerp(0.35, 1.95, (pw - 0.2) / 0.62) : lerp(2.0, 4.6, (pw - 0.82) / 0.18);
  }
  const sh = skill(d.shotPower);
  let sp, back = 6, side = 0, acc;
  const close = clamp01((22 - dist) / 14);
  const base = lerp(skill(d.longShots), skill(d.finishing), close);
  acc = spec.pen ? skill(d.penalties) * 0.75 + skill(d.composure) * 0.25 : spec.set ? skill(d.freeKicks) + (p.traits.has('deadball') ? 0.1 : 0) : spec.first && y0 > 0.38 ? base * 0.45 + skill(d.volleys) * 0.55 : base;
  if (spec.kind === 'header') { sp = lerp(11, 17, skill(d.heading)) * lerp(0.8, 1, pw) * (p.traits.has('aerial') ? 1.12 : 1); acc = skill(d.heading); back = 0; if (spec.tz === undefined) ty = lerp(0.3, 1.8, pw); }
  else if (spec.kind === 'finesse') {
    sp = lerp(18.5, 23.5, sh) * lerp(0.88, 1.04, pw); side = foot * lerp(26, 62, skill(d.curve)) * (p.traits.has('finesse') ? 1.2 : 1); acc = acc * 0.7 + skill(d.curve) * 0.4; back = 10;
    ty = Math.min(ty, 2.05);
  } else if (spec.kind === 'power') { sp = lerp(29, 36, sh) * (p.traits.has('cannon') ? 1.06 : 1); acc = acc * 0.75; back = -4; ty = Math.min(ty, 1.9); }
  else if (spec.kind === 'chip') {
    const land = Math.max(5, dist + 0.8);
    const r = solveLoft(x0, y0, z0, x0 + (gx - x0) * land / dist, z0 + (tz * 0.6 - z0) * land / dist, 1.0, dist < 12 ? 0.95 : 0.78, 20, 0);
    jitter(r.v, rng, 0.05 * es, 0.045 * es);
    return { v: r.v, tz, ty: 1.4, dist };
  } else sp = lerp(20.5, 30, sh) * lerp(0.74, 1.06, Math.min(pw, 0.9) / 0.9) * (spec.first ? 0.93 : 1);
  if (p.traits.has('poacher') && spec.first) es *= 0.8;
  if (dist > 14) es *= 1 + (dist - 14) * (spec.kind === 'finesse' ? 0.075 : 0.05);                         // range tells, most of all on a curled one
  if (spec.kind === 'header') es *= 1.75;                                                                  // nobody steers a header like a shot
  const spread = lerp(0.092, 0.03, clamp01(acc)) * es * (spec.kind === 'power' ? 1.15 : 1) * Math.max(dist, 7);
  tz += rng.gauss(spread); ty += rng.gauss(spread * 0.62) + (es > 1.6 ? spread * 0.25 : 0);
  ty = Math.max(0.11, ty);
  return { v: solveShot(x0, y0, z0, gx, ty, tz, sp, back, side), tz, ty, dist };
}

/** Crosses are aimed at areas: whoever attacks that area best gets the delivery. */
function pickCrossTarget(m, p, spec) {
  const team = p.team, dir = team.dir, near = Math.sign(p.z) || 1;
  const areas = [{ x: 46.5, z: near * 3.2 }, { x: 45.5, z: -near * 0.5 }, { x: 46, z: -near * 5 }, { x: 41, z: 0 }];
  let best = null, bs = -1e9;
  const wantFar = spec.power;
  for (let i = 0; i < areas.length; i++) {
    const a = areas[i], ax = a.x * dir;
    for (const q of team.active) {
      if (q === p || q.isGK) continue;
      const t = q.timeTo(ax, a.z, 0.8);
      let o = 9; for (const e of team.opp.active) if (!e.isGK) o = Math.min(o, e.timeTo(ax, a.z, 0.5));
      const s = -Math.abs(t - 1.15) * 1.2 + clamp(o - t, -1, 1) * 0.5 + skill(q.data.heading) * 0.5 - Math.abs(i / 2 - wantFar * 1.3) * 0.4;
      if (t < 2.4 && s > bs) { bs = s; best = { player: q, x: q.x, z: q.z, vx: 0, vz: 0, cx: ax, cz: a.z }; }
    }
  }
  if (!best) { const a = areas[spec.power > 0.6 ? 2 : 1]; best = { player: null, x: a.x * dir, z: a.z, vx: 0, vz: 0, cx: a.x * dir, cz: a.z }; }
  return best;
}

/** Is this a crossing position? */
export const inCrossZone = p => p.x * p.team.dir > HL - 30 && Math.abs(p.z) > BOX.HW - 6 && (Math.abs(p.z) > 11);

/** Chance of scoring from a spot, used by the AI and for the xG statistic. */
export function expectedGoals(m, p, x = p.x, z = p.z, header = false) {
  const gx = HL * p.team.dir;
  const dx = Math.abs(gx - x), d = Math.hypot(dx, z);
  const a = Math.abs(Math.atan2(z + GOAL.HW, dx) - Math.atan2(z - GOAL.HW, dx));
  let xg = 1 / (1 + Math.exp(-(2.6 * a - 0.12 * d - 1.2)));
  if (header) xg *= 0.45;
  let block = 0, gk = null;
  for (const o of p.team.opp.active) {
    if (o.isGK) { gk = o; continue; }
    const s = segDist(o.x, o.z, x, z, gx, clamp(z * 0.1, -2, 2));
    if (s.t > 0.02 && s.t < 0.98 && s.d < 1.3) block += (1.3 - s.d) / 1.3 * 0.45;
  }
  xg *= Math.max(0.15, 1 - block);
  if (gk) {
    const s = segDist(gk.x, gk.z, x, z, gx, 0);
    if (s.d > 2.6 || (gk.x - x) * p.team.dir < 0) xg = Math.min(0.93, xg * 2 + 0.2);
  } else xg = Math.min(0.95, xg * 3);
  return clamp(xg, 0.004, 0.95);
}
