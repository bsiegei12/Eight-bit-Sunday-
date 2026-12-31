// cameras.js - the live match cameras and the cut-away shots used for intros, set pieces, celebrations and replays.
import * as THREE from '../../vendor/three.module.min.js';
import { PITCH } from '../sim/constants.js';
import { clamp, clamp01, lerp, damp, angleDiff } from '../core/math.js';

const HL = PITCH.HL, HW = PITCH.HW;
export const CAMERAS = [
  { id: 'broadcast', name: 'Broadcast', hint: 'Side-on television view. Best for passing.' },
  { id: 'tele', name: 'Wide', hint: 'Higher and further back, shows more of the shape.' },
  { id: 'close', name: 'Close', hint: 'Tighter side view, good on small screens.' },
  { id: 'end', name: 'End to end', hint: 'Behind the attack, up the pitch.' },
];

export class MatchCamera {
  constructor(aspect) {
    this.cam = new THREE.PerspectiveCamera(26, aspect, 0.3, 1200);
    this.mode = 'broadcast'; this.fx = 0; this.fz = 0; this.look = new THREE.Vector3(); this.pos = new THREE.Vector3(); this.fov = 26; this.yaw = 0;
    this.shot = null; this.shotT = 0; this.cutNext = true; this.endDir = 1; this.shake = 0; this.zoom = 0.5; this.t = 0;
  }
  /** Hide the stand the camera sits in. */
  get insideNear() { return this.cam.position.z > HW + 6; }

  play(name, data = {}) { this.shot = { name, ...data }; this.shotT = 0; this.cutNext = true; }
  stop() { if (this.shot) { this.shot = null; this.cutNext = true; } }

  update(dt, w) {
    this.t += dt; this.shotT += dt;
    const c = this.cam, P = this._p || (this._p = new THREE.Vector3()), L = this._l || (this._l = new THREE.Vector3());
    let fov = 26, rate = 6, portrait = clamp01((1.5 - c.aspect) / 0.9);
    if (this.shot && SHOTS[this.shot.name]) { const r = SHOTS[this.shot.name](this.shot, this.shotT, w, P, L); fov = r.fov; rate = r.rate ?? 7; this.snap = false; this.dof = r.dof || 0; }
    else {
      const b = w.ball, lead = w.lead ?? 0, m = this.mode; this.dof = 0;
      // Follow the ball with a soft dead zone so small touches do not shake the picture.
      const tx = clamp(b.x + b.vx * 0.32 + lead * 4, -HL + 6, HL - 6), tz = clamp(b.z + b.vz * 0.2, -HW, HW);
      if (this.cutNext) { this.fx = tx; this.fz = tz; }
      const k = Math.abs(tx - this.fx) > 12 ? 4.2 : 2.7;
      this.fx = damp(this.fx, tx, k, dt); this.fz = damp(this.fz, tz, 2.2, dt);
      const z = lerp(1.18, 0.82, this.zoom);
      if (m === 'end') {
        const d = w.dir || 1; this.endDir = d; P.set(clamp(this.fx - d * 17 * z, -HL - 9, HL + 9), 8.6 * z, this.fz * 0.82); L.set(this.fx + d * 9, 0.4, this.fz * 0.9); fov = 42; rate = 5;
      } else {
        const o = m === 'tele' ? [68, 30, 21.5, 0.8] : m === 'close' ? [51, 14, 21, 0.92] : [60, 20.5, 21.5, 0.86];       // distance, height, lens, how closely it follows
        P.set(this.fx * o[3], o[1], o[0] + this.fz * 0.14); L.set(this.fx * lerp(o[3], 1, 0.86), 0.2, this.fz * 0.62 - 1.5 + Math.max(0, this.fz - 16) * 0.32); fov = o[2] * z; rate = 9;
        fov *= lerp(1, 1.22, portrait);
      }
    }
    if (this.cutNext) { this.pos.copy(P); this.look.copy(L); this.fov = fov; this.cutNext = false; this.fresh = true; }
    else { const k = 1 - Math.exp(-rate * dt); this.pos.lerp(P, k); this.look.lerp(L, k); this.fov = damp(this.fov, fov, rate, dt); }
    c.position.copy(this.pos);
    if (this.shake > 0.001) { this.shake *= Math.exp(-5 * dt); c.position.x += Math.sin(this.t * 61) * this.shake * 0.2; c.position.y += Math.sin(this.t * 53 + 1) * this.shake * 0.2; }
    c.fov = this.fov; c.lookAt(this.look); c.updateProjectionMatrix(); c.updateMatrixWorld();
    // Heading used to turn stick directions into pitch directions. Side views stay locked to the touchline.
    if (!this.shot) this.yaw = this.mode === 'end' ? (this.endDir > 0 ? 0 : Math.PI) : -Math.PI / 2;
    else if (this.shot.steer) this.yaw = Math.atan2(this.look.z - this.pos.z, this.look.x - this.pos.x);
  }
  /** Screen-space stick (x right, y up) to pitch direction. */
  toWorld(x, y) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); return { x: c * y - s * x, z: s * y + c * x }; }
}

// Each shot fills P (camera position) and L (look-at point).
const SHOTS = {
  flyover(s, t, w, P, L) { const a = -2.2 + t * 0.16; P.set(Math.cos(a) * 74, 40 - t * 2.4, Math.sin(a) * 52); L.set(0, 2 + t * 0.6, 0); return { fov: 46, rate: 20 }; },
  centre(s, t, w, P, L) { P.set(-9 + t * 1.7, 1.5 + t * 0.25, 13 - t * 0.5); L.set(-2 + t * 1.1, 1.35, 0); return { dof: 0.6, fov: 30, rate: 20 }; },
  /** Slow push toward one player, from the front and from the side the light falls on. */
  hero(s, t, w, P, L) { const q = w.at(s.p), a = q.heading + (s.side || (Math.cos(q.heading) >= 0 ? 1 : -1)) * (0.8 - t * 0.06), d = (s.dist || 3.6) - t * 0.18; P.set(q.x + Math.cos(a) * d, 1.55 + q.y, q.z + Math.sin(a) * d); L.set(q.x, 1.42 + q.y, q.z); return { dof: 1, fov: 30, rate: 12 }; },
  /** Track a celebrating scorer from the front, staying inside the advertising boards. */
  celebrate(s, t, w, P, L) {
    const q = w.at(s.p), a = q.heading + 0.5, d = lerp(8, 5.4, clamp01(t / 3)); let x = clamp(q.x + Math.cos(a) * d, -HL - 3.2, HL + 3.2), z = clamp(q.z + Math.sin(a) * d, -HW - 3.4, HW + 3.4);
    const gap = Math.hypot(x - q.x, z - q.z); if (gap < 4.2) x = clamp(x - Math.sign(q.x || 1) * (4.6 - gap) * 1.3, -HL - 3.2, HL + 3.2);      // no room in front: slide along the boards
    P.set(x, 1.75, z); L.set(q.x, 1.2 + q.y, q.z); return { dof: 0.7, fov: 34, rate: 3.2 };
  },
  /** Behind the ball for direct free kicks and penalties. */
  strike(s, t, w, P, L) { const b = s.at, a = s.aim(), d = s.pen ? 9.5 : 8; P.set(b.x - Math.cos(a) * d, s.pen ? 2.9 : 2.9, b.z - Math.sin(a) * d); L.set(b.x + Math.cos(a) * 14, s.pen ? 0.9 : 1.6, b.z + Math.sin(a) * 14); return { fov: s.pen ? 34 : 38, rate: 7 }; },
  keeper(s, t, w, P, L) { P.set(s.gx + Math.sign(s.gx) * 8, 3.3, 0); L.set(s.gx - Math.sign(s.gx) * 11, 0.7, 0); return { fov: 40, rate: 8 }; },
  // Replay angles
  behindGoal(s, t, w, P, L) { const b = w.ball; P.set(s.gx * (1 + 8.2 / HL), 3.6, s.z0 > 0 ? -4.5 : 4.5); L.set(lerp(s.gx, b.x, 0.8), Math.max(0.7, b.y * 0.7), b.z * 0.85); return { fov: 32, rate: 7 }; },
  lowSide(s, t, w, P, L) { const b = w.ball; P.set(lerp(b.x, s.gx, 0.35), 1.7, clamp(b.z + (s.z0 > 0 ? -15 : 15), -HW - 2, HW + 2)); L.set(b.x, Math.max(0.8, b.y * 0.8), b.z); return { fov: 27, rate: 4.5 }; },
  shoulder(s, t, w, P, L) { const b = w.ball, a = Math.atan2(-s.z0, s.gx - s.x0), d = 8.5; P.set(s.x0 - Math.cos(a) * d, 3.1, s.z0 - Math.sin(a) * d); L.set(lerp(b.x, s.gx, 0.35), Math.max(0.6, b.y * 0.6), b.z * 0.8); return { fov: 34, rate: 6 }; },
  high(s, t, w, P, L) { const b = w.ball; P.set(s.gx * 0.62, 19, 33); L.set(lerp(b.x, s.gx, 0.4), 0.5, b.z * 0.6); return { fov: 30, rate: 4 }; },
  orbit(s, t, w, P, L) { const a = t * 0.05 + (s.a || 0); P.set(Math.cos(a) * 58, 17 + Math.sin(t * 0.1) * 3, Math.sin(a) * 30); L.set(0, 3, 0); return { fov: 48, rate: 20 }; },
};
export const steerYaw = (yaw, x, y) => ({ x: Math.cos(yaw) * y - Math.sin(yaw) * x, z: Math.sin(yaw) * y + Math.cos(yaw) * x });
