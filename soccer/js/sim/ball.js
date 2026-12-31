// ball.js - ball flight, bounce, roll, spin, goal frame and net collisions.
import { BALL_R, GRAVITY, GOAL, PITCH } from './constants.js';
import { clamp } from '../core/math.js';

const R = BALL_R;
/** The surface. roll: rolling resistance (m/s2). bounce: how much a bounce keeps. grip: friction during a bounce. slide: braking while the ball skids. */
const DRY = { roll: 1.05, bounce: 0.62, grip: 0.52, slide: 4.6 };
let turf = DRY;
/** A damp pitch is quicker and the ball skids on, standing water and snow hold it up. wet and snow: 0 to 1. */
export function turfFor(wet = 0, snow = 0) { const w = Math.max(0, Math.min(1, wet)); return { roll: DRY.roll * (1 - 0.20 * w + 0.6 * Math.max(0, w - 0.8)) * (1 + 0.32 * snow), bounce: DRY.bounce * (1 - 0.07 * w) * (1 - 0.16 * snow), grip: DRY.grip * (1 - 0.34 * w), slide: DRY.slide * (1 - 0.30 * w) }; }
/** Predictions, pass weights and the live ball all read the same surface. */
export function useTurf(t) { turf = t || DRY; }
const MAGNUS = 0.0036;

/** Quadratic drag coefficient. A real ball has a drag crisis: it is slippier when hit hard. */
export function dragK(speed) {
  const t = clamp((speed - 10) / 9, 0, 1);
  return 0.021 - 0.0095 * (t * t * (3 - 2 * t));
}

/** Plain kinematic state, so predictions and aiming use exactly the same physics as the live ball. */
export function makeState(b) {
  return { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, wx: b.wx, wy: b.wy, wz: b.wz };
}

/** Advance flight/roll by dt. Returns the vertical impact speed if the ball bounced this step, else 0. */
export function integrate(s, dt) {
  let hit = 0;
  const sp = Math.hypot(s.vx, s.vy, s.vz);
  const grounded = s.y <= R + 0.004 && Math.abs(s.vy) < 0.35;
  const k = dragK(sp) * sp;
  if (grounded) {
    s.y = R; s.vy = 0;
    // Slip between the ball's contact patch and the grass.
    const ux = s.vx + R * s.wz, uz = s.vz - R * s.wx;
    const slip = Math.hypot(ux, uz);
    if (slip > 0.12) {
      const dv = Math.min(turf.slide * dt, 0.4 * slip);
      const ax = -ux / slip * dv, az = -uz / slip * dv;
      s.vx += ax; s.vz += az;
      s.wz += 1.5 / R * ax; s.wx -= 1.5 / R * az;
    }
    const h = Math.hypot(s.vx, s.vz);
    if (h > 0) {
      const dec = Math.min(h, (turf.roll + k * h) * dt);
      const f = (h - dec) / h;
      s.vx *= f; s.vz *= f;
      if (slip <= 0.12) { s.wz = -s.vx / R; s.wx = s.vz / R; }
    }
    s.wy *= Math.exp(-1.6 * dt);
    // Sidespin still nudges a rolling ball a little.
    s.vx += MAGNUS * 0.35 * (s.wy * s.vz) * dt;
    s.vz -= MAGNUS * 0.35 * (s.wy * s.vx) * dt;
    s.x += s.vx * dt; s.z += s.vz * dt;
    return 0;
  }
  // Magnus force: w x v
  const mx = s.wy * s.vz - s.wz * s.vy;
  const my = s.wz * s.vx - s.wx * s.vz;
  const mz = s.wx * s.vy - s.wy * s.vx;
  s.vx += (-k * s.vx + MAGNUS * mx) * dt;
  s.vy += (-GRAVITY - k * s.vy + MAGNUS * my) * dt;
  s.vz += (-k * s.vz + MAGNUS * mz) * dt;
  const wd = Math.exp(-0.28 * dt);
  s.wx *= wd; s.wy *= wd; s.wz *= wd;
  s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
  if (s.y < R && s.vy < 0) {
    hit = -s.vy;
    s.y = R + (R - s.y) * 0.5;
    const e = turf.bounce * clamp(1.06 - hit * 0.012, 0.8, 1.05);
    s.vy = hit * e;
    const ux = s.vx + R * s.wz, uz = s.vz - R * s.wx;
    const slip = Math.hypot(ux, uz);
    if (slip > 1e-4) {
      const dv = Math.min(turf.grip * (1 + e) * hit, 0.4 * slip);
      const ax = -ux / slip * dv, az = -uz / slip * dv;
      s.vx += ax; s.vz += az;
      s.wz += 1.5 / R * ax; s.wx -= 1.5 / R * az;
    }
    if (s.vy < 0.55) { s.vy = 0; s.y = R; }
  }
  return hit;
}

/** Launch speed needed to roll a ball distance d and arrive at speed va (closed form of the roll+drag ODE). */
export function rollSpeedFor(d, va) {
  const k = 0.0165, a = turf.roll;
  return Math.sqrt((va * va + a / k) * Math.exp(2 * k * d) - a / k);
}
/** Time for a ball rolling at v0 to cover distance d (Infinity if it stops short). */
export function rollTime(v0, d) {
  const k = 0.0165, a = turf.roll;
  const v2 = (v0 * v0 + a / k) * Math.exp(-2 * k * d) - a / k;
  if (v2 <= 0) return Infinity;
  const c = Math.sqrt(k / a);
  return (Math.atan(v0 * c) - Math.atan(Math.sqrt(v2) * c)) / Math.sqrt(a * k);
}

export const PATH_DT = 0.05;
export const PATH_N = 84;

export class Ball {
  constructor() {
    this.x = 0; this.y = R; this.z = 0;
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.wx = 0; this.wy = 0; this.wz = 0;
    this.px = 0; this.py = R; this.pz = 0;     // previous tick, for render interpolation and swept tests
    this.owner = null;                         // player dribbling the ball
    this.held = null;                          // player with the ball in their hands
    this.kickId = 0;                           // increments on every kick or deflection
    this.path = { x: new Float32Array(PATH_N), y: new Float32Array(PATH_N), z: new Float32Array(PATH_N), id: -1, age: 99, n: PATH_N };
    this.netHit = null;
    this.frozen = false;
  }
  get speed() { return Math.hypot(this.vx, this.vy, this.vz); }
  get hspeed() { return Math.hypot(this.vx, this.vz); }
  place(x, z, y = R) {
    this.x = this.px = x; this.y = this.py = y; this.z = this.pz = z;
    this.vx = this.vy = this.vz = this.wx = this.wy = this.wz = 0;
    this.owner = null; this.held = null;
    this.kickId++;
  }
  setVel(vx, vy, vz, wx = null, wy = 0, wz = null) {
    this.vx = vx; this.vy = vy; this.vz = vz;
    this.wx = wx === null ? vz / R : wx;
    this.wz = wz === null ? -vx / R : wz;
    this.wy = wy;
  }

  /** Step the live ball. `emit(type, data)` reports bounces, posts and nets. */
  step(dt, emit) {
    this.px = this.x; this.py = this.y; this.pz = this.z;
    if (this.held || this.frozen) return;
    const sub = 4, h = dt / sub;
    for (let i = 0; i < sub; i++) {
      const ox = this.x, oy = this.y, oz = this.z;
      const hit = integrate(this, h);
      if (hit > 1.2) emit('bounce', { speed: hit, x: this.x, z: this.z });
      this.collideFrame(ox, oy, oz, emit);
      this.collideBoards();
    }
  }

  collideFrame(ox, oy, oz, emit) {
    const ax = Math.abs(this.x);
    if (ax < PITCH.HL - 1 || ax > PITCH.HL + 4) return;
    const side = Math.sign(this.x);
    const gx = PITCH.HL * side;
    const rr = R + GOAL.POST_R;
    // Uprights
    if (this.y < GOAL.H + rr) {
      for (const pz of [-GOAL.HW - GOAL.POST_R, GOAL.HW + GOAL.POST_R]) {
        const dx = this.x - gx, dz = this.z - pz, d = Math.hypot(dx, dz);
        if (d < rr && d > 1e-5) this.bounceOff(dx / d, 0, dz / d, rr - d, 0.62, emit);
      }
    }
    // Crossbar
    if (Math.abs(this.z) < GOAL.HW + GOAL.POST_R * 2) {
      const dx = this.x - gx, dy = this.y - (GOAL.H + GOAL.POST_R), d = Math.hypot(dx, dy);
      if (d < rr && d > 1e-5) this.bounceOff(dx / d, dy / d, 0, rr - d, 0.62, emit);
    }
    // Net: treat each panel as a two-sided soft wall.
    const lx = (this.x - gx) * side, lox = (ox - gx) * side;
    if (lx <= 0.02) return;
    const depthAt = y => GOAL.DEPTH + (GOAL.TOP_DEPTH - GOAL.DEPTH) * clamp(y / GOAL.H, 0, 1);
    const inside = lox < depthAt(oy) && Math.abs(oz) < GOAL.HW && oy < GOAL.H;
    if (inside) {
      let nx = 0, ny = 0, nz = 0;
      const back = depthAt(this.y);
      if (lx > back - R) { this.x = gx + side * (back - R); nx = -side; }
      if (Math.abs(this.z) > GOAL.HW - R) { nz = -Math.sign(this.z); this.z = -nz * (GOAL.HW - R); }
      if (this.y > GOAL.H - R && lx > 0.15) { ny = -1; this.y = GOAL.H - R; }
      if (nx || ny || nz) this.netContact(nx, ny, nz, emit);
    } else if (lx > 0.05) {
      const nowIn = lx < depthAt(this.y) && Math.abs(this.z) < GOAL.HW + R && this.y < GOAL.H + R;
      if (nowIn && lox > 0.02) {
        // Came from outside: side netting, roof or the back of the net.
        let nx = 0, ny = 0, nz = 0;
        if (Math.abs(oz) >= GOAL.HW) { nz = Math.sign(oz); this.z = nz * (GOAL.HW + R + 0.01); }
        else if (oy >= GOAL.H) { ny = 1; this.y = GOAL.H + R + 0.01; }
        else { nx = side; this.x = gx + side * (depthAt(this.y) + R); }
        this.netContact(nx, ny, nz, emit);
      }
    }
  }
  netContact(nx, ny, nz, emit) {
    const vn = this.vx * nx + this.vy * ny + this.vz * nz;
    if (vn >= 0) return;
    const sp = this.speed;
    if (sp > 1.5) { this.netHit = { x: this.x, y: this.y, z: this.z, speed: sp }; emit('net', this.netHit); }
    // The net gives: nearly all the normal speed is lost and the rest is damped.
    this.vx = (this.vx - vn * nx * 1.06) * 0.55;
    this.vy = (this.vy - vn * ny * 1.06) * 0.7;
    this.vz = (this.vz - vn * nz * 1.06) * 0.55;
    this.wx *= 0.4; this.wy *= 0.4; this.wz *= 0.4;
  }
  bounceOff(nx, ny, nz, push, e, emit) {
    this.x += nx * push; this.y += ny * push; this.z += nz * push;
    const vn = this.vx * nx + this.vy * ny + this.vz * nz;
    if (vn >= 0) return;
    this.vx -= (1 + e) * vn * nx; this.vy -= (1 + e) * vn * ny; this.vz -= (1 + e) * vn * nz;
    this.kickId++;
    emit('post', { speed: -vn, x: this.x, y: this.y, z: this.z });
  }
  /** Advertising boards stop the ball rolling into the stands. */
  collideBoards() {
    const bx = PITCH.HL + 5.6, bz = PITCH.HW + 4.6;
    if (Math.abs(this.x) > bx) { this.x = Math.sign(this.x) * bx; this.vx *= -0.35; this.vz *= 0.7; }
    if (Math.abs(this.z) > bz) { this.z = Math.sign(this.z) * bz; this.vz *= -0.35; this.vx *= 0.7; }
  }

  /** Predicted future positions every PATH_DT seconds; cached until the ball is disturbed. */
  predict() {
    const p = this.path;
    if (p.id === this.kickId && p.age < 4) return p;
    p.id = this.kickId; p.age = 0;
    const s = makeState(this);
    const h = PATH_DT / 3;
    for (let i = 0; i < PATH_N; i++) {
      p.x[i] = s.x; p.y[i] = s.y; p.z[i] = s.z;
      integrate(s, h); integrate(s, h); integrate(s, h);
    }
    return p;
  }
}
