// keeper.js - the goalkeeper: where to stand, when to come, how to read a shot, which save to make, and what happens
// when glove meets ball. He is never moved faster than his legs allow. Every save is a timed action whose reach grows
// out of his body, and the animator draws exactly the same reach, so what you see is what stops the ball.
import { PITCH, GOAL, BOX, GRAVITY } from './constants.js';
import { clamp, clamp01, lerp, dist, segDist, angleDiff } from '../core/math.js';
import { skill } from './player.js';
import { beginKick } from './possession.js';
import { laneBlock } from './kicks.js';
import { PATH_DT } from './ball.js';

const HL = PITCH.HL;
export const inOwnBox = (p, x = p.x, z = p.z) => (x * -p.team.dir) > HL - BOX.D && Math.abs(z) < BOX.HW;
/** Actions in which keeperContact, not the outfield rules, decides what happens to the ball. */
export const SAVES = new Set(['dive', 'smother', 'spread', 'reflex', 'catch', 'tip', 'punch']);

/** What this goalkeeper can do, from his ratings and the difficulty setting. Everything is 0 (poor) to 1 (superb). */
export function ability(m, p) {
  const d = p.data, q = m.keeperBoost(p.team), S = v => clamp01(skill(v) * 0.94 + (q - 1) * 0.95);
  const reflex = S(d.gkReflexes * 0.75 + d.reactions * 0.25), pos = S(d.gkPositioning), hand = S(d.gkHandling), dive = S(d.gkDiving);
  return {
    q, reflex, pos, hand, dive,
    react: lerp(0.3, 0.165, reflex) / Math.sqrt(clamp(q, 0.6, 1.2)),          // seconds from strike to first move
    speed: lerp(2.7, 4.35, dive) * lerp(0.86, 1, clamp01((q - 0.5) / 0.5)),   // sideways speed of the push-off
    misread: lerp(0.52, 0.13, pos * 0.5 + reflex * 0.5),                      // metres, first impression of where it is going
    learn: lerp(2.2, 6.5, reflex),                                            // how fast that impression is corrected
    shuffle: lerp(2.7, 3.7, S(d.agility)),
    brave: S(d.aggression * 0.4 + d.gkPositioning * 0.6),
    height: d.height / 100,
  };
}

/** Where and when the live ball will cross a vertical plane x = plane. */
export function crossing(m, planeX) {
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
/** A ball on its way into (or very near) this goal. */
function threat(m, p) {
  const b = m.ball, dir = p.team.dir;
  if (b.owner || b.held || b.vx * -dir < 3.5) return null;
  const g = crossing(m, -HL * dir);
  return g && Math.abs(g.z) < GOAL.HW + 0.6 && g.y < GOAL.H + 0.5 && g.t < 2.6 ? g : null;
}

export function keeperThink(m, p, dt) {
  const b = m.ball, k = p.ai, team = p.team;
  p.keeperSet = false;
  if (b.held === p) { distribute(m, p, dt); return; }
  if (p.action && p.action.ctl < 0.3) { recover(m, p); return; }
  if (b.owner === p) { clearWithFeet(m, p); return; }
  const A = ability(m, p);
  look(m, p, A, dt);
  const goal = threat(m, p);
  if (goal && m.canHandle(p)) {
    if (!k.shot || k.shot.id !== b.kickId) readShot(m, p, A, goal);
    if (k.mustDive) { if (!k.manual) p.move(0, 0, 0, false, Math.atan2(b.z - p.z, b.x - p.x)); return; }      // the player in charge of him has to do it
    if (m.time < k.shot.at) { p.move(0, 0, 0, false, Math.atan2(b.z - p.z, b.x - p.x)); p.keeperSet = true; return; }
    makeSave(m, p, A, goal, dt);
    return;
  }
  k.shot = null;
  if (k.manual) { p.keeperSet = p.speed < 3 && Math.abs(b.x - p.x) < 30; return; }
  if (claim(m, p, A)) return;
  if (closeDown(m, p, A)) return;
  if (k.rushHeld && !team.hasBall) { p.move(b.x - p.x, b.z - p.z, 9, true, null); return; }
  hold(m, p, A, dt);
}

/** He follows the ball with his eyes, a little behind it. Slow readers are caught out by quick square passes. */
function look(m, p, A, dt) {
  const b = m.ball, k = p.ai, r = 1 - Math.exp(-dt * lerp(3.2, 11, A.pos));
  if (k.seenX === undefined || Math.abs(k.seenX - b.x) + Math.abs(k.seenZ - b.z) > 40) { k.seenX = b.x; k.seenZ = b.z; }
  k.seenX += (b.x - k.seenX) * r; k.seenZ += (b.z - k.seenZ) * r;
  if (!(m.time < k.errAt)) { k.errAt = m.time + m.rng.range(0.9, 1.9); const s = lerp(0.6, 0.06, A.pos); k.errZ = m.rng.gauss(s); k.errOut = m.rng.gauss(s * 0.9); }
  k.still = p.speed < 1.4 && !p.busy ? (k.still || 0) + dt : 0;
}

// ---------------------------------------------------------------- shots

/** The moment a shot is struck: how long until he moves, and how far out his first impression is. */
function readShot(m, p, A, goal) {
  const b = m.ball, k = p.ai, rng = m.rng, again = k.shot && m.time - k.shot.at < 0.6;
  let wait = A.react * rng.range(0.88, 1.18);
  if (goal.t < 0.6 && k.still > 0.1 && rng.chance(lerp(0.12, 0.5, A.pos))) wait *= 0.6;        // set, and reads the backswing
  if (m.lastShot?.kind === 'power') wait *= 0.6;
  if (!(k.still > 0.08)) wait += 0.045;                                                       // caught on the move
  let hidden = 0;
  for (const q of m.players) {
    if (q === p || !q.active || q === m.lastShot?.p) continue;
    const s = segDist(q.x, q.z, b.x, b.z, p.x, p.z);
    if (s.t > 0.06 && s.t < 0.94 && s.d < 0.42) hidden++;
  }
  wait += Math.min(hidden, 2) * 0.045;                                                        // unsighted
  if (again) wait *= 0.8;                                                                     // already moving: a deflection wrong-foots him less if he is quick
  const sig = A.misread * (0.5 + Math.abs(b.wy) / 55 + b.speed / 58) * clamp(0.72 / Math.max(goal.t, 0.1), 0.3, 1.1) * (1 + hidden * 0.2);
  k.shot = { id: b.kickId, at: m.time + Math.max(0.035, wait), ez: rng.gauss(sig), ey: rng.gauss(sig * 0.45) };
}

/** Where on its way in can he best get to it? Dropping back helps when the ball is above him or bending away. */
function meet(m, p, A, s) {
  const dir = p.team.dir, top = A.height * 1.24 + 0.42;
  let best = null, bs = 1e9;
  for (let i = 0; i < 6; i++) {
    const x = lerp(p.x, -HL * dir + dir * 0.12, i / 5), c = crossing(m, x + dir * 0.28);
    if (!c) continue;
    const w = clamp01(c.t * 2.4), z = c.z + s.ez * w, y = Math.max(0.1, c.y + s.ey * w), dx = Math.abs(x - p.x), dz = Math.abs(z - p.z);
    const need = Math.hypot(dx / 2.9, Math.max(0, dz - 1.05) / A.speed) + Math.max(0, y - top) * 4 + i * 0.012, late = need - c.t * 0.85;
    const v = late < 0 ? late * 0.1 + i * 0.05 : late;
    if (v < bs) { bs = v; best = { x, z, y, t: c.t }; }
  }
  return best;
}

function makeSave(m, p, A, goal, dt) {
  const b = m.ball, dir = p.team.dir, k = p.ai, s = k.shot, face = Math.atan2(b.z - p.z, b.x - p.x);
  const fade = Math.exp(-A.learn * dt); s.ez *= fade; s.ey *= fade;
  const at = meet(m, p, A, s);
  // It is past him: turn and chase, no pointless dive.
  if (!at || (b.x - p.x) * dir < 0.1) { p.move(-dir * 0.5, b.z - p.z, p.vJog, false, null); return; }
  const T = at.t, tz = at.z, ty = at.y, dz = tz - p.z, ad = Math.abs(dz), dx = at.x - p.x, back = Math.abs(dx) > 0.25;
  p.keeperSet = true;
  // Going wide or over, as far as he can tell: escort it.
  if (Math.abs(goal.z + s.ez * 0.7) > GOAL.HW + 0.2 || goal.y + s.ey * 0.7 > GOAL.H + 0.28) { p.move(dx * 0.5, dz, Math.min(2.4, ad * 2), false, face); return; }
  // Time to get his body behind it.
  const walk = Math.hypot(ad, dx) / A.shuffle + 0.13;
  if ((ad < 0.42 && !back) || walk < T) {
    const l = Math.hypot(dx, dz);
    if (l > 0.1) p.move(dx, dz, Math.min(A.shuffle, l * 9), false, face); else p.move(0, 0, 0, false, face);
    if (T < 0.34 && ad < 0.55 && !p.busy) handsTo(m, p, A, ty, tz, T);
    return;
  }
  // Point-blank: no time to dive. Throw out a hand or a foot, or make himself big.
  if (T < 0.3 && ad < 1.3 && !p.busy) {
    const near = m.lastShot ? dist(m.lastShot.p.x, m.lastShot.p.z, p.x, p.z) : 9;
    p.heading = face;
    if (near < 4.2 && ty < 1.5) { p.start('spread'); p.vx *= 0.4; p.vz = Math.sign(dz) * Math.min(1.7, ad * 1.6); }
    else { const a = p.start('reflex', { tz, ty, limb: ty < 0.62 ? 'leg' : 'arm' }); a.side = Math.sign(dz * p.fx) || 1; p.vx *= 0.4; p.vz = Math.sign(dz) * clamp((ad - 0.7) / Math.max(T, 0.09), 0, A.speed * 0.6); }
    m.emit('dive', { p, small: true });
    return;
  }
  const need = Math.max(0, ad - (ty > 1.9 ? 1.02 : 1.16)), tNeed = need / A.speed + 0.13;
  if (T > tNeed + 0.1 && T > 0.36) { p.move(dx * 1.4, dz, A.shuffle, false, face); return; }    // quick feet first
  // Beaten all ends up: keepers do not dive for what they cannot reach.
  if (need > A.speed * T + 1.0) { p.move(0, dz, 2, false, face); return; }
  startDive(m, p, A, tz, ty, T, dx);
}

/** Straight at him: choose hands for the height, and jump if it is above them. */
function handsTo(m, p, A, ty, tz, T) {
  const style = ty < 0.5 ? 'low' : ty < 1.15 ? 'waist' : ty < 1.95 ? 'chest' : 'high', a = p.start('catch', { ty, tz, style, T, dur: style === 'low' ? 0.72 : 0.6 });
  if (ty > A.height + 0.35) { p.vy = Math.sqrt(2 * GRAVITY * clamp(ty - A.height - 0.3, 0, 0.55)); if (m.ball.speed > 22 || ty > 2.2) { a.type = 'tip'; a.dur = 0.9; a.ctl = 0; a.side = Math.sign((tz - p.z) * p.fx) || 1; } }
}

export function startDive(m, p, A, tz, ty, T, dx = 0) {
  const b = m.ball, dz = tz - p.z, ad = Math.abs(dz), high = ty > 1.55;
  p.heading = Math.atan2(b.z - p.z, b.x - p.x);
  const need = Math.max(0, ad - (ty > 1.9 ? 1.02 : 1.16)), v = clamp((need + 0.06) / Math.max(0.1, T - 0.03), 0.6, A.speed), strain = need / Math.max(0.05, A.speed * T);
  const a = p.start('dive', { ty, tz, side: Math.sign(dz * p.fx) || 1, v0: p.vz, vz: Math.sign(dz) * v });
  // Both hands when there is time to get there; the top hand alone buys the last few centimetres.
  a.hands = strain > 0.82 || (high && strain > 0.6) || T < 0.24 ? 1 : 2;
  a.style = ty < 0.6 ? 'low' : high ? 'high' : 'mid';
  p.vx = dx ? clamp(dx / Math.max(0.15, T), -3, 3) : p.vx * 0.3;
  a.flight = clamp(T + 0.1, 0.28, 0.62);
  a.reachT = clamp(T, 0.09, 0.4);
  a.dur = lerp(1.62, 1.22, skill(p.data.agility));
  p.vy = high ? lerp(2.3, 3.5, clamp01((ty - 1.55) / 0.85)) : ty > 0.7 ? 1.6 : 0.35;
  m.emit('dive', { p });
  return a;
}

/** On the ground with the ball still loose: scramble for it instead of lying there. */
function recover(m, p) {
  const a = p.action, b = m.ball;
  if ((a.type !== 'dive' && a.type !== 'reflex' && a.type !== 'spread') || b.owner || b.held || a.t < (a.type === 'dive' ? a.flight + 0.16 : 0.4)) return;
  const d = dist(p.x, p.z, b.x, b.z), A = ability(m, p);
  if (d < 2.3 && b.y < 0.7 && m.canHandle(p)) {
    let them = 9; for (const o of p.team.opp.active) them = Math.min(them, o.timeTo(b.x, b.z, 0.7));
    if (them < 0.9 || b.hspeed < 3) { smother(m, p, lerp(3.4, 5.6, A.reflex)); return; }
  }
  a.dur = Math.min(a.dur, Math.max(a.t + 0.2, lerp(1.4, 1.02, A.reflex)));                     // up quickly, there is danger
}

// ---------------------------------------------------------------- coming for the ball

/** Loose balls and crosses: come and claim, punch, sweep up behind the defence, or stay at home. */
function claim(m, p, A) {
  const b = m.ball, team = p.team, dir = team.dir, gx = -HL * dir, k = p.ai;
  if (b.owner || b.held || m.time < (k.stayUntil || 0)) return false;
  const path = b.predict(), age = path.age / 60, toBall = Math.atan2(b.z - p.z, b.x - p.x), reach = A.height * 1.22, top = reach + lerp(0.3, 0.62, skill(p.data.jumping));
  const crossed = b.y > 1.4 || path.y[Math.min(10, path.n - 1)] > 1.6;
  for (let i = 0; i < 60; i++) {
    const t = i * PATH_DT - age, x = path.x[i], y = path.y[i], z = path.z[i];
    if (t < 0 || y > top) continue;
    const out = (x - gx) * dir, wide = Math.abs(z), box = inOwnBox(p, x, z);
    if (out < -0.2) break;
    if (!box) {
      // Sweeper: a ball over the top that he can reach first, with his feet.
      if (y > 0.8 || out > lerp(24, 34, A.brave) || wide > 22) continue;
      const mine = p.timeTo(x, z, 0.5) + lerp(0.5, 0.12, A.pos);
      if (mine > t + 0.02) continue;
      let theirs = 9; for (const o of team.opp.active) theirs = Math.min(theirs, o.timeTo(x, z, 0.8));
      let ours = 9; for (const o of team.active) if (o !== p) ours = Math.min(ours, o.timeTo(x, z, 0.8));
      if (theirs < Math.max(mine, t) + lerp(0.75, 0.25, A.brave) || ours < theirs - 0.25) return false;
      p.moveTo(x, z, p.vSprint, true); k.sweeping = true;
      return true;
    }
    if (y > 1.35 && (out > lerp(6.5, 11, A.brave) || wide > lerp(7, 12, A.brave))) continue;      // too far to come through a crowd
    const jump = Math.max(0, y - reach), up = Math.sqrt(2 * jump / GRAVITY);
    const mine = p.timeTo(x, z, 0.55) + lerp(0.26, 0.05, A.pos);
    if (mine > t) continue;
    let theirs = 9, ours = 9, crowd = 0;
    for (const o of team.opp.active) { const q = o.timeTo(x, z, 0.8); theirs = Math.min(theirs, q); if (q < t + 0.12) crowd++; }
    for (const o of team.active) if (o !== p) ours = Math.min(ours, o.timeTo(x, z, 0.8));
    const above = y > 1.95;                                                                    // hands beat heads
    if (theirs < Math.max(mine, t) - (above ? 0.5 : -lerp(0.3, 0.02, A.brave))) { if (y < 1.4) break; continue; }
    if (ours < mine - 0.45 && theirs > ours + 1.2 && y < 1 && b.hspeed < 8) break;              // a defender has it under control
    if (crossed && above && crowd > 1 && m.rng.chance(lerp(0.03, 0, A.brave))) { k.stayUntil = m.time + 0.8; return false; }
    const d = dist(p.x, p.z, x, z), lead = Math.max(up, 0.18);
    if (d > 0.4) { const v = t > 0.1 ? clamp(d / t * 1.15, 1.5, 9) : 9; p.move(x - p.x, z - p.z, v, v > 5, d < 3 ? toBall : null); } else p.move(0, 0, 0, false, toBall);
    if (t < lead + 0.03 && d < 1.5 && !p.busy) {
      const box2 = crowd > 0 && above, punch = box2 && (m.rng.chance(clamp(0.18 + crowd * 0.24 - A.hand * 0.3 + (b.speed - 14) * 0.02 + (m.wet || 0) * 0.15, 0.04, 0.9)));
      if (jump > 0.02) p.vy = Math.sqrt(2 * GRAVITY * Math.min(jump + 0.06, 0.62));
      p.start(punch ? 'punch' : 'catch', { ty: y, tz: z, T: Math.max(0.1, t), style: y > 1.9 ? 'high' : y > 1.15 ? 'chest' : y > 0.5 ? 'waist' : 'low', cross: crossed });
      if (d > 0.35) { p.vx = (x - p.x) / Math.max(t, 0.12); p.vz = (z - p.z) / Math.max(t, 0.12); const l = p.speed; if (l > 5) { p.vx *= 5 / l; p.vz *= 5 / l; } }
      m.emit('claim', { p, punch, crowd });
    }
    return true;
  }
  k.sweeping = false;
  return false;
}

/** One against one: come out to shrink the goal, slow down before the striker can knock it past, stay big. */
function closeDown(m, p, A) {
  const b = m.ball, team = p.team, dir = team.dir, gx = -HL * dir, k = p.ai, o = b.owner && b.owner.team !== team ? b.owner : null;
  if (!o) { k.duel = 0; return false; }
  const rush = !!k.rushHeld, D = Math.hypot(b.x - gx, b.z), lim = p.traits.has('sweeper') ? 25 : lerp(15.5, 21, A.brave);
  if (!rush && (D > lim || Math.abs(b.z) > 15 + (D < 9 ? 6 : 0))) { k.duel = 0; return false; }
  // Is anybody going to challenge him?
  let cover = 0;
  for (const q of team.active) {
    if (q === p || q.down) continue;
    const s = segDist(q.x, q.z, b.x, b.z, gx, b.z * 0.25);
    if (s.t > 0.02 && s.d < 2.6 && dist(q.x, q.z, gx, 0) < D - 0.3) cover++;
  }
  const running = (o.vx * -dir) > 2 || D < 13;
  if (!rush && (cover || !running)) { k.duel = 0; return false; }
  k.duel ||= m.time + lerp(0.55, 0.05, A.pos);                                                // spotting it takes a moment
  if (m.time < k.duel && !rush) return false;
  const d = dist(p.x, p.z, b.x, b.z), loose = dist(o.x, o.z, b.x, b.z), toBall = Math.atan2(b.z - p.z, b.x - p.x);
  // At his feet, or a touch too heavy: go down and take it.
  const mine = p.timeTo(b.x + b.vx * 0.25, b.z + b.vz * 0.25, 0.9), theirs = o.timeTo(b.x + b.vx * 0.25, b.z + b.vz * 0.25, 0.5);
  if (inOwnBox(p, b.x, b.z) && b.y < 0.6 && !p.busy && ((d < 2.2 && (loose > 0.8 || mine < theirs + 0.05)) || (d < 1.35 && m.rng.chance(lerp(0.05, 0.22, A.brave))))) { smother(m, p, lerp(5, 7.6, A.reflex)); return true; }
  // Close enough to fill the goal, not so close that he can be walked round; right on top of him near the posts.
  const hold = rush ? 0 : Math.min(D * 0.62, lerp(lerp(6.4, 4.9, A.brave), lerp(3.4, 2.2, A.brave), clamp01((11 - D) / 5)));
  const mid = bisector(b.x, b.z, gx), tx = b.x + Math.cos(mid) * hold, tz = b.z + Math.sin(mid) * hold;
  const want = dist(p.x, p.z, tx, tz), far = d > 8.5 || loose > 1.3;
  const winding = o.action && o.action.spec && !o.action.done && o.action.t < o.action.strike, standing = o.speed < 1.5 && D < 15;
  if ((winding || (standing && d < 9)) && d < 14 && !rush) p.move(0, 0, 0, false, toBall);       // the foot is going back, or he is weighing it up: get set
  else if (want > 0.25) p.move(tx - p.x, tz - p.z, rush || far ? p.vSprint : Math.min(4.4, want * 3), rush || far, toBall);
  else p.move(0, 0, 0, false, toBall);
  p.keeperSet = d < 13;
  return true;
}

export function smother(m, p, speed = 7) {
  const b = m.ball, t = 0.18;
  p.heading = Math.atan2(b.z + b.vz * t - p.z, b.x + b.vx * t - p.x);
  const d = dist(p.x, p.z, b.x + b.vx * t, b.z + b.vz * t), v = clamp((d - 0.5) / 0.22, 1.6, speed);
  p.vx = p.fx * v; p.vz = p.fz * v;
  p.start('smother');
  m.emit('dive', { p });
}

/** Direction from the ball that splits the angle between the posts. */
function bisector(x, z, gx) {
  const a = Math.atan2(-GOAL.HW - z, gx - x), c = Math.atan2(GOAL.HW - z, gx - x);
  return a + angleDiff(a, c) / 2;
}

/** Normal play: on the line that splits the angle, off his line by an amount that suits the danger. */
function hold(m, p, A, dt) {
  const k = p.ai, team = p.team, dir = team.dir, gx = -HL * dir, b = m.ball, toBall = Math.atan2(b.z - p.z, b.x - p.x);
  let X = k.seenX, Z = k.seenZ;
  const ours = team.hasBall;
  // A cross or a square pass is on its way: move for where it is going, not where it is. Better readers go sooner.
  if (!b.owner && !b.held && b.hspeed > 7 && !ours) {
    let e = null; for (const o of team.opp.active) if (!e || o.ai.iT < e.ai.iT) e = o;
    if (e && e.ai.iT < 2.4) { const f = lerp(0.3, 1, A.pos) * clamp01((2.4 - e.ai.iT) / 0.9); X += (e.ai.iX - X) * f; Z += (e.ai.iZ - Z) * f; }
  }
  const D = Math.hypot(X - gx, Z);
  let out = D < 11 ? lerp(0.5, 1.9, clamp01((D - 3) / 8)) : D < 20 ? lerp(1.9, 3.1, (D - 11) / 9) : D < 36 ? lerp(3.1, 5.2, (D - 20) / 16) : lerp(5.2, 15, clamp01((D - 36) / 42)) * (ours ? 1.2 : 1) * lerp(0.75, 1.15, A.brave) * (p.traits.has('sweeper') ? 1.3 : 1) * lerp(0.75, 1.2, team.tactics.line);
  out = Math.max(0.35, out + k.errOut * clamp01(D / 25));
  // From a tight angle he stands at the near post; a cross needs him a step back toward the middle.
  const ang = Math.atan2(Math.abs(Z), Math.abs(X - gx)), tight = clamp01((ang - 0.95) / 0.45), mid = bisector(X, Z, gx);
  const reachLine = Math.abs(gx - X) / Math.max(0.05, Math.abs(Math.cos(mid))), along = Math.max(0, reachLine - out / Math.max(0.35, Math.abs(Math.cos(mid))));
  let tx = X + Math.cos(mid) * along, tz = Z + Math.sin(mid) * along + k.errZ * clamp01(D / 16);
  if (tight > 0) {
    const post = Math.sign(Z) * lerp(GOAL.HW - 0.55, 1.4, clamp01((D - 9) / 22));
    tx = lerp(tx, gx + dir * lerp(0.4, 1.1, clamp01((D - 6) / 18)), tight); tz = lerp(tz, post, tight);
  }
  tx = clamp(tx * dir, -HL + 0.3, -HL + 22) * dir; tz = clamp(tz, -GOAL.HW - 1, GOAL.HW + 1);
  const d = dist(p.x, p.z, tx, tz), danger = D < 32 && !ours;
  // The foot goes back: stop, get set, be on the balls of his feet when it is struck.
  const o = b.owner, winding = o && o.team !== team && o.action && o.action.spec && !o.action.done && ['shot', 'power', 'volley', 'lob', 'header'].includes(o.action.type);
  if (winding && D < 34 && d < 2.5 && m.rng.chance(lerp(0.35, 1, A.pos))) p.move(0, 0, 0, false, toBall);
  else if (d > 0.14) {
    // Small steps when it is close, a crossover run when the ball has been switched, a proper run back when he is stranded.
    const urgent = danger && d > 1.1, v = d > 6 ? p.vSprint * 0.92 : urgent ? lerp(A.shuffle, 5.6, clamp01((d - 1.1) / 1.6)) : d > 2.5 ? 4.6 : danger ? Math.min(A.shuffle, d * 5) : Math.min(2.8, d * 2.2);
    p.move(tx - p.x, tz - p.z, v, d > 6 || urgent, D < 48 || d < 3 ? toBall : null);
  }
  else p.move(0, 0, 0, false, toBall);
  p.keeperSet = D < 32 && !ours;
}

/** A human playing in goal presses dive. The stick gives the side; reading the height is the keeper's own skill. */
export function manualDive(m, p, it) {
  if (p.busy || m.ball.held === p) return;
  const b = m.ball, A = ability(m, p), U = m.profile.user, goal = threat(m, p), side = it ? Math.sign(it.mz) : 0, dir = p.team.dir;
  if (!goal) {
    const d = dist(p.x, p.z, b.x, b.z);
    if (d < 3.4 && b.y < 1 && m.canHandle(p) && !(b.owner && b.owner.team === p.team)) { smother(m, p, lerp(5, 7.6, A.reflex)); return; }
    if (!side) { p.start('spread'); return; }
    startDive(m, p, A, p.z + side * 2.3, 0.9, 0.42); return;
  }
  const at = crossing(m, p.x + dir * 0.28) || goal, dz = at.z - p.z, right = !side || Math.sign(dz) === side || Math.abs(dz) < 0.55;
  if (!right) { startDive(m, p, A, p.z + side * 2.4, 0.9, 0.42); return; }
  const err = lerp(0.34, 0.05, U.help), tz = at.z + m.rng.gauss(err), ty = Math.max(0.1, at.y + m.rng.gauss(err * 0.6));
  if (Math.abs(dz) < 0.55) handsTo(m, p, A, ty, tz, at.t); else if (at.t < 0.24 && Math.abs(dz) < 1.3) { const a = p.start('reflex', { tz, ty, limb: ty < 0.62 ? 'leg' : 'arm' }); a.side = Math.sign(dz * p.fx) || 1; p.vz = Math.sign(dz) * 1.6; } else startDive(m, p, A, tz, ty, Math.min(at.t, 0.55));
}

// ---------------------------------------------------------------- reach and contact

/**
 * The keeper's reach during a dive, as points in world space: hip, shoulder and hands. The body tips over toward
 * the ball and the arms stretch for the spot he is aiming at. The animator uses the same pose.
 */
export function divePose(p, a) {
  const e = clamp01(a.t / a.reachT), fall = clamp01((a.t - a.flight) / 0.22);
  const rx = -p.fz * a.side, rz = p.fx * a.side;
  const lat = Math.max(0, (a.tz - p.z) * Math.sign(rz || 1));
  const tilt = lerp(clamp01(lat / 1.45) * 1.38 * e * (a.ty < 0.7 ? 1.12 : 1), 1.52, fall);
  const hipY = lerp(lerp(0.88, a.ty < 0.6 ? 0.3 : a.ty < 1.2 ? 0.62 : 0.86, e), 0.19, fall) + p.y;
  const T = 0.56, sl = Math.sin(tilt) * T, sy = hipY + Math.cos(tilt) * T;
  // Hands: straight at the target, limited by arm length. One hand reaches a little further than two.
  let hl = lat - sl, hy = a.ty - sy; const d = Math.hypot(hl, hy) || 1, L = Math.min(d, a.hands === 1 ? 0.8 : 0.72) * e;
  hl = sl + hl / d * L; hy = Math.max(0.1, sy + hy / d * L);
  return { hx: p.x, hy: hipY, hz: p.z, sx: p.x + rx * sl, sy, sz: p.z + rz * sl, ax: p.x + rx * hl, ay: hy, az: p.z + rz * hl, tilt, e, fall, lat };
}
/** A stab with a hand or foot from a standing start. */
export function reflexPose(p, a) {
  const e = clamp01(a.t / 0.13) * (1 - clamp01((a.t - 0.42) / 0.2)), arm = a.limb === 'arm', oy = arm ? 1.38 : 0.86, L = arm ? 0.86 : 0.98;
  const dz = a.tz - p.z, dy = Math.max(0.12, a.ty) - oy, d = Math.hypot(dz, dy) || 1, l = Math.min(d, L) * e;
  return { ox: p.x + p.fx * 0.1, oy, oz: p.z + Math.sign(dz) * 0.14, ax: p.x + p.fx * 0.3, ay: oy + dy / d * l, az: p.z + dz / d * l, e };
}

function pointSeg(x, y, z, s) {
  const dx = s[3] - s[0], dy = s[4] - s[1], dz = s[5] - s[2], l2 = dx * dx + dy * dy + dz * dz;
  const t = l2 > 1e-6 ? clamp01(((x - s[0]) * dx + (y - s[1]) * dy + (z - s[2]) * dz) / l2) : 0;
  return { d: Math.hypot(x - s[0] - dx * t, y - s[1] - dy * t, z - s[2] - dz * t), t };
}
const partList = [];
/** The capsules that can touch the ball right now: [ax, ay, az, bx, by, bz, radius, kind]. */
function bodyParts(p, a, A) {
  const P = partList; P.length = 0;
  const type = a?.type, h = A.height, y = p.y;
  if (type === 'dive') {
    const q = divePose(p, a);
    P.push([q.hx, q.hy, q.hz, q.sx, q.sy, q.sz, 0.26, 'body'], [q.sx, q.sy, q.sz, q.ax, q.ay, q.az, 0.17 + A.hand * 0.06 + (a.hands === 2 ? 0.03 : 0), 'hand']);
    P.push([q.hx, q.hy, q.hz, q.hx - (q.sx - q.hx) * 1.2, Math.max(0.12, q.hy - 0.75), q.hz - (q.sz - q.hz) * 1.2, 0.13, 'leg']);
  } else if (type === 'smother') {
    if (a.t < 0.75) P.push([p.x - p.fx * 0.3, 0.3, p.z - p.fz * 0.3, p.x + p.fx * 1.05, 0.18, p.z + p.fz * 1.05, 0.38, 'hand']);
  } else if (type === 'spread') {
    const e = clamp01(a.t / 0.14) * (1 - clamp01((a.t - 0.42) / 0.2)), sx = -p.fz, sz = p.fx;
    for (const s of [-1, 1]) {
      P.push([p.x, 0.75, p.z, p.x + sx * s * 0.82 * e, 0.14, p.z + sz * s * 0.82 * e, 0.17, 'leg']);
      P.push([p.x, 1.2, p.z, p.x + sx * s * 0.82 * e, 0.85, p.z + sz * s * 0.82 * e, 0.16, 'hand']);
    }
    P.push([p.x, 0.6, p.z, p.x, 1.5, p.z, 0.28, 'body']);
  } else if (type === 'reflex') {
    const q = reflexPose(p, a);
    P.push([q.ox, q.oy, q.oz, q.ax, q.ay, q.az, 0.17, a.limb === 'arm' ? 'hand' : 'leg'], [p.x, 0.25, p.z, p.x, 1.55, p.z, 0.3, 'body']);
  } else if (type === 'punch' || type === 'tip') {
    const e = clamp01(a.t / Math.max(0.1, a.T || 0.16)), up = lerp(h * 0.95, h * 1.24, e) + y;
    P.push([p.x, h * 0.75 + y, p.z, p.x + p.fx * 0.22, up, p.z + clamp((a.tz ?? p.z) - p.z, -0.75, 0.75) * e, 0.22, 'hand'], [p.x, 0.2 + y, p.z, p.x, h * 0.85 + y, p.z, 0.32, 'body']);
  } else {
    if (a && a.ctl === 0) return P;
    // On his feet: a standing capsule, plus the hands if he is ready for it.
    const hands = type === 'catch', side = hands && a.tz !== undefined ? clamp(a.tz - p.z, -0.4, 0.4) : 0;
    P.push([p.x, 0.15 + y, p.z, p.x + p.fx * 0.12, (hands ? h * 1.24 : h * 1.06) + y, p.z + side, 0.34 + (hands ? 0.16 : p.keeperSet ? 0.1 : 0.02), hands ? 'hand' : 'body']);
  }
  return P;
}

/** Test the keeper's body and arms against the ball. Runs every tick for both keepers. */
export function keeperContact(m, p) {
  const b = m.ball;
  if (b.held || p.touchCd > 0 || !m.canHandle(p) || b.owner?.team === p.team) return;
  if (Math.abs(b.x - p.x) > 4 || Math.abs(b.z - p.z) > 4) return;
  const a = p.action, A = ability(m, p), k = p.ai;
  if (a && (a.type === 'dive' || a.type === 'reflex' || a.type === 'catch') && k.shot && a.t < (a.reachT || 0.3) + 0.15 && b.vx * -p.team.dir > 2) {
    // Eyes on the ball: the hands keep correcting on the way.
    const c = crossing(m, p.x + p.team.dir * 0.2), f = Math.exp(-m.dt * A.learn);
    if (c) { k.shot.ez *= f; k.shot.ey *= f; a.tz = c.z + k.shot.ez; a.ty = Math.max(0.1, c.y + k.shot.ey); }
  }
  const parts = bodyParts(p, a, A);
  if (!parts.length) return;
  // Swept test: sample the ball's path this tick.
  const st = b.speed * m.dt > 0.2 ? 5 : 1;
  let hit = null;
  for (let i = 1; i <= st && !hit; i++) {
    const f = i / st, x = lerp(b.px, b.x, f), y = lerp(b.py, b.y, f), z = lerp(b.pz, b.z, f);
    for (const s of parts) { const q = pointSeg(x, y, z, s); if (q.d < s[6] + 0.03 && (!hit || q.d / s[6] < hit.d)) hit = { d: q.d / s[6], t: q.t, kind: s[7], x, y, z }; }
  }
  if (!hit) return;
  const rel = Math.hypot(b.vx - p.vx, b.vy, b.vz - p.vz), o = b.owner;
  if (o && a?.type !== 'smother' && !m.rng.chance(0.25)) return;
  const shot = m.lastShot && m.lastShot.p.team !== p.team ? m.lastShot : null, type = a?.type || 'stand', rng = m.rng;
  b.x = hit.x; b.y = Math.max(0.11, hit.y); b.z = hit.z; b.owner = null;
  const stretch = type === 'dive' ? clamp01(hit.t) * clamp01((Math.abs(b.z - p.z) - 0.35) / 0.95) : 0;
  const pace = clamp01((rel - 10) / 24), H = A.hand;
  let keep = 0.02;                                                                           // chance of holding it
  if (type === 'catch') keep = lerp(0.8, 1, H) - pace * pace * lerp(1, 0.55, H) - (a.cross ? lerp(0.12, 0.02, H) : 0) - hit.d * 0.05;
  else if (type === 'stand') keep = lerp(0.72, 0.97, H) - pace * lerp(1, 0.62, H);
  else if (type === 'dive') keep = a.hands === 2 && hit.kind === 'hand' ? lerp(0.5, 0.96, H) - pace * lerp(0.95, 0.68, H) - stretch * 0.28 : 0.03 * H;
  else if (type === 'smother') keep = lerp(0.74, 0.98, H) - pace * 0.5;
  else if (type === 'spread' || type === 'reflex') keep = rel < 11 ? 0.3 * H : 0.02;
  keep -= (m.wet || 0) * 0.08;
  const held = type !== 'punch' && type !== 'tip' && rng.chance(clamp(keep, 0.01, 0.995));
  if (shot) m.creditSave(p, { rel, held, stretch, kind: type, point: { x: b.x, y: b.y, z: b.z }, close: shot.dist < 9 });
  m.noteTouch(p, true);
  if (held) { m.keeperGather(p); return; }
  pushAway(m, p, A, a, hit, rel, stretch);
  b.kickId++;
  if (m.lastShot) { m.savedShot = m.lastShot; m.savedShot.at = m.time; }
  m.passTo = null; m.lastShot = null;
  m.emit('touch', { p, hard: rel });
}

/** Where a ball he cannot hold ends up. Good keepers turn it round the post; poor ones leave it in front of a striker. */
function pushAway(m, p, A, a, hit, rel, stretch) {
  const b = m.ball, rng = m.rng, out = p.team.dir, type = a?.type || 'stand', side = Math.sign(b.z - p.z) || Math.sign(b.z) || 1, good = A.hand * 0.5 + A.reflex * 0.5;
  p.touchCd = 0.36;
  if (type === 'punch') {
    const an = (out > 0 ? 0 : Math.PI) + clamp((b.z * 0.09 + rng.range(-0.5, 0.5)) * out, -1.15, 1.15), v = lerp(10, 15.5, A.hand) * rng.range(0.85, 1.1);
    b.setVel(Math.cos(an) * v, rng.range(4.5, 6.8), Math.sin(an) * v); m.emit('punch', { p }); return;
  }
  if (type === 'tip' || (hit.y > 1.98 && hit.kind === 'hand')) {                              // up and over
    b.setVel(b.vx * rng.range(0.45, 0.62), rng.range(3.4, 5.2) * lerp(0.75, 1.1, good), b.vz * 0.5 + side * rng.range(0.5, 2.5)); return;
  }
  if (hit.kind !== 'hand') {                                                                  // legs and body: it goes where it goes
    const v = rel * rng.range(0.25, 0.5), an = (out > 0 ? 0 : Math.PI) + rng.range(-1.25, 1.25);
    b.setVel(Math.cos(an) * v, rng.range(0.3, 3.2), Math.sin(an) * v); return;
  }
  if (stretch > 0.72 && a.hands === 1) {                                                      // fingertips: a nudge, not a stop
    const f = lerp(0.35, 1, good) * rng.range(0.6, 1.3);
    b.setVel(b.vx * lerp(0.9, 0.55, f), b.vy * 0.7 + rng.range(0, 2.4), b.vz * 0.8 + side * f * rng.range(4.5, 8.5)); return;
  }
  const round = stretch > 0.15 && rng.chance(lerp(0.42, 0.9, good)), lat = side * (rng.range(3.4, 7) * lerp(0.6, 1.2, good) + rel * 0.08);
  b.setVel(round ? -out * rng.range(1.5, 4.5) : out * (rng.range(0.6, 4.6) * lerp(1.25, 0.7, good) + rel * 0.06), rng.range(0.3, 2.8), lat);
}

// ---------------------------------------------------------------- with the ball

function distribute(m, p, dt) {
  const k = p.ai, team = p.team;
  if (p.action) return;
  k.holdT = (k.holdT || 0) + dt;
  p.move(0, 0, 0, false, p.controlled && k.aimFace != null ? k.aimFace : team.dir > 0 ? 0 : Math.PI);
  const limit = 5.8;
  if (p.controlled && k.holdT < limit) return;                                // the human decides
  if (k.holdT < 0.9 + (k.wait ??= m.rng.range(0.2, 1.3) * (1.2 - team.tactics.tempo * 0.5))) {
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
    const s = clamp01((opp - 3) / 7) + (1 - laneBlock(team.opp.active, p.x, p.z, q.x, q.z, 14)) * 0.5 - d * 0.008 - 0.35 * (team.tactics.build ?? team.tactics.tempo);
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
