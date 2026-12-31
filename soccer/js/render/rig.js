// rig.js - the skeleton and the pose format every animation, replay and IK solver shares.
// The model faces +z, stands at y = 0 and is 1.80 m tall before scaling. people.js puts the bodies on it.
import * as THREE from '../../vendor/three.module.min.js';
import { clamp, lerp, smoothstep } from '../core/math.js';

// ---------------------------------------------------------------- pose layout
// A pose is a flat Float32Array of joint angles in radians. "abd" and "twist" point outward on both sides, so
// mirroring a pose only means swapping sides and flipping yaw, roll and sideways offsets.
export const D = {
  hx: 0, hy: 1, hz: 2, hPitch: 3, hYaw: 4, hRoll: 5, sPitch: 6, sYaw: 7, sRoll: 8, cPitch: 9, cYaw: 10, cRoll: 11,
  nPitch: 12, nYaw: 13, nRoll: 14,
  armR: 15, armL: 20,          // flex, abduct, twist, elbow, wrist
  legR: 25, legL: 30,          // flex, abduct, twist, knee, ankle
};
export const NDOF = 35;
export const makePose = () => new Float32Array(NDOF);

export function mirrorPose(src, out) {
  out.set(src);
  for (const i of [D.hx, D.hYaw, D.hRoll, D.sYaw, D.sRoll, D.cYaw, D.cRoll, D.nYaw, D.nRoll]) out[i] = -src[i];
  for (let i = 0; i < 5; i++) { out[D.armR + i] = src[D.armL + i]; out[D.armL + i] = src[D.armR + i]; out[D.legR + i] = src[D.legL + i]; out[D.legL + i] = src[D.legR + i]; }
  return out;
}
export function blendPose(out, a, b, w) { for (let i = 0; i < NDOF; i++) out[i] = a[i] + (b[i] - a[i]) * w; return out; }

// ---------------------------------------------------------------- skeleton
// Zero pose: arms and legs hanging straight down. The numbers are the joints of the average body in assets/body.json.
export const LEG = { hipX: 0.112, hipY: -0.0065, thigh: 0.4344, shin: 0.456, ankleY: 0.0952, hipHeight: 0.9921 };
export const ARM = { x: 0.204, y: 1.4581, z: 0.019, upper: 0.26, fore: 0.2773 };
const hip = LEG.hipHeight, leg = s => [[s * LEG.hipX, hip + LEG.hipY, 0], [s * LEG.hipX, hip + LEG.hipY - LEG.thigh, 0], [s * LEG.hipX, LEG.ankleY, 0]];
const arm = s => [[s * ARM.x, ARM.y, ARM.z], [s * ARM.x, ARM.y - ARM.upper, ARM.z], [s * ARM.x, ARM.y - ARM.upper - ARM.fore, ARM.z]];
const REST = [[0, hip, 0], [0, 1.147, 0], [0, 1.2926, 0], [0, 1.5228, -0.0063], [0, 1.6333, 0.0265], ...arm(-1), ...arm(1), ...leg(-1), ...leg(1)];
const NAMES = ['hips', 'spine', 'chest', 'neck', 'head', 'armR', 'foreR', 'handR', 'armL', 'foreL', 'handL', 'legR', 'shinR', 'footR', 'legL', 'shinL', 'footL'];
const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 0, 14, 15];
export const BONE_COUNT = NAMES.length;
export const restJoints = () => REST.map(p => p.slice());

const E1 = new THREE.Euler(), order = 'ZXY';
export class Skeleton {
  /** rest: joint positions in the zero pose; people.js moves the shoulders, neck and head to fit each build. */
  constructor(rest = REST) {
    this.bones = NAMES.map(name => { const b = new THREE.Bone(); b.name = name; return b; });
    rest.forEach(([x, y, z], i) => { const q = PARENT[i], p = q >= 0 ? rest[q] : [0, 0, 0]; this.bones[i].position.set(x - p[0], y - p[1], z - p[2]); if (q >= 0) this.bones[q].add(this.bones[i]); });
    this.root = this.bones[0]; this.shoulder = [this.bones[5].position.clone(), this.bones[8].position.clone()];
  }
  apply(p) {
    const b = this.bones, set = (i, x, y, z) => b[i].quaternion.setFromEuler(E1.set(x, y, z, order));
    b[0].position.set(p[0], hip + p[1], p[2]);
    b[0].quaternion.setFromEuler(E1.set(p[3], p[4], p[5], 'YXZ'));
    set(1, p[6], p[7], p[8]); set(2, p[9], p[10], p[11]);
    set(3, p[12] * 0.4, p[13] * 0.4, p[14] * 0.4); set(4, p[12] * 0.6, p[13] * 0.6, p[14] * 0.6);
    for (const [a, i, s] of [[D.armR, 5, -1], [D.armL, 8, 1]]) {
      set(i, -p[a], s * p[a + 2], s * p[a + 1]); set(i + 1, -p[a + 3], 0, 0); set(i + 2, 0, 0, s * -p[a + 4]);
      // The collarbone lifts the shoulder as the arm goes up.
      const up = (1 - Math.cos(p[a]) * Math.cos(p[a + 1])) / 2, k = smoothstep(0.3, 1, up), r = this.shoulder[s < 0 ? 0 : 1]; b[i].position.set(r.x - s * 0.028 * k, r.y + 0.062 * k, r.z);
    }
    for (const [a, i, s] of [[D.legR, 11, -1], [D.legL, 14, 1]]) { set(i, -p[a], s * p[a + 2], s * p[a + 1]); set(i + 1, p[a + 3], 0, 0); set(i + 2, p[a + 4], 0, 0); }
  }
}

// ---------------------------------------------------------------- light-weight kinematics (no scene graph needed)
const Q1 = new THREE.Quaternion(), V1 = new THREE.Vector3();
/** Ankle, heel and toe of one leg in model space. side: 1 = right, -1 = left. */
export function legFK(p, side, out) {
  const a = side > 0 ? D.legR : D.legL, s = side > 0 ? -1 : 1;
  const f = p[a], ab = s * p[a + 1], k = p[a + 3], an = p[a + 4];
  // In the leg's own plane, then rotated outward by the abduction angle.
  const kz = Math.sin(f) * LEG.thigh, ky = -Math.cos(f) * LEG.thigh;
  const sh = f - k, az = kz + Math.sin(sh) * LEG.shin, ay = ky - Math.cos(sh) * LEG.shin;
  const pt = sh - an, c = Math.cos(pt), n = Math.sin(pt);            // foot pitch: toe direction in (z, y)
  const ca = Math.cos(ab), sa = Math.sin(ab);
  Q1.setFromEuler(E1.set(p[3], p[4], p[5], 'YXZ'));
  const place = (o, z, y) => { V1.set(s * LEG.hipX - y * sa, LEG.hipY + y * ca, z).applyQuaternion(Q1); o.x = V1.x + p[0]; o.y = V1.y + LEG.hipHeight + p[1]; o.z = V1.z + p[2]; };
  place(out.ankle, az, ay);
  place(out.heel, az - 0.07 * c + 0.085 * n, ay - 0.07 * n - 0.085 * c);
  place(out.toe, az + 0.17 * c + 0.085 * n, ay + 0.17 * n - 0.085 * c);
  return out;
}
export const makeLeg = () => ({ ankle: new THREE.Vector3(), heel: new THREE.Vector3(), toe: new THREE.Vector3() });
const LR = makeLeg(), LL = makeLeg();
/** Height of the lowest point of either boot. */
export function lowestSole(p) { legFK(p, 1, LR); legFK(p, -1, LL); return Math.min(LR.heel.y, LR.toe.y, LL.heel.y, LL.toe.y); }

/** Bend one leg so its ankle reaches a model-space point, blended by weight. */
export function legIK(p, side, tx, ty, tz, w) {
  if (w <= 0.01) return;
  const a = side > 0 ? D.legR : D.legL, s = side > 0 ? -1 : 1;
  Q1.setFromEuler(E1.set(p[3], p[4], p[5], 'YXZ')).invert();
  V1.set(tx - p[0], ty - LEG.hipHeight - p[1], tz - p[2]).applyQuaternion(Q1);
  V1.x -= s * LEG.hipX; V1.y -= LEG.hipY;
  const L = clamp(V1.length(), 0.25, LEG.thigh + LEG.shin - 0.004); V1.normalize();
  const fa = Math.asin(clamp(V1.z, -1, 1)), ab = Math.atan2(V1.x, -V1.y) * s;
  const cosK = (LEG.thigh ** 2 + LEG.shin ** 2 - L * L) / (2 * LEG.thigh * LEG.shin), knee = Math.PI - Math.acos(clamp(cosK, -1, 1));
  const cosB = (LEG.thigh ** 2 + L * L - LEG.shin ** 2) / (2 * LEG.thigh * L), beta = Math.acos(clamp(cosB, -1, 1));
  p[a] = lerp(p[a], fa + beta, w); p[a + 1] = lerp(p[a + 1], clamp(ab, -0.6, 1.2), w); p[a + 3] = lerp(p[a + 3], knee, w);
}

/** Fold any leg whose boot would sink below the turf (floor = height of the turf in model space). */
export function clearFeet(p, floor) {
  for (let side = 1; side >= -1; side -= 2) for (let i = 0; i < 2; i++) { legFK(p, side, LR); const low = Math.min(LR.heel.y, LR.toe.y) - floor; if (low > -0.004) break; legIK(p, side, LR.ankle.x, LR.ankle.y - low, LR.ankle.z, 1); }
}

// ---------------------------------------------------------------- arms: put a hand somewhere
const QA = new THREE.Quaternion(), QB = new THREE.Quaternion(), QC = new THREE.Quaternion(), QI = new THREE.Quaternion(), O = new THREE.Vector3(), T1 = new THREE.Vector3(), U1 = new THREE.Vector3(), P1 = new THREE.Vector3(), F1 = new THREE.Vector3();
/** Position (out.o) and rotation (out.q) of the chest in model space for a pose. */
export function chestFK(p, out) {
  QA.setFromEuler(E1.set(p[3], p[4], p[5], 'YXZ')); O.set(REST[1][0] - REST[0][0], REST[1][1] - REST[0][1], 0).applyQuaternion(QA); O.x += p[0]; O.y += hip + p[1]; O.z += p[2];
  QA.multiply(QB.setFromEuler(E1.set(p[6], p[7], p[8], order))); T1.set(0, REST[2][1] - REST[1][1], 0).applyQuaternion(QA); O.add(T1); QA.multiply(QB.setFromEuler(E1.set(p[9], p[10], p[11], order)));
  out.o.copy(O); out.q.copy(QA); return out;
}
const FORE = new THREE.Vector3();
export const makeChest = () => ({ o: new THREE.Vector3(), q: new THREE.Quaternion() });
/** Bend one arm so its wrist reaches a model-space point. side: 1 = right, -1 = left. pole: where the elbow points, in the chest's frame (x = outward). */
export function armIK(p, chest, side, tx, ty, tz, w, pole = [0.45, -0.8, -0.4]) {
  const a = side > 0 ? D.armR : D.armL, s = side > 0 ? -1 : 1; QI.copy(chest.q).invert(); T1.set(tx - chest.o.x, ty - chest.o.y, tz - chest.o.z).applyQuaternion(QI);
  let lift = 0, f = 0, ab = 0, tw = 0, el = 0;
  for (let i = 0; i < 2; i++) {                                                             // twice, because a raised arm lifts its own shoulder
    U1.set(T1.x - s * (ARM.x - 0.028 * lift), T1.y - (ARM.y - REST[2][1] + 0.062 * lift), T1.z - ARM.z); const L = clamp(U1.length(), 0.12, ARM.upper + ARM.fore - 0.006); U1.normalize();
    el = Math.PI - Math.acos(clamp((ARM.upper ** 2 + ARM.fore ** 2 - L * L) / (2 * ARM.upper * ARM.fore), -1, 1)); const be = Math.acos(clamp((ARM.upper ** 2 + L * L - ARM.fore ** 2) / (2 * ARM.upper * L), -1, 1));
    P1.set(s * pole[0], pole[1], pole[2]); P1.addScaledVector(U1, -P1.dot(U1)); if (P1.lengthSq() < 1e-5) P1.set(0, 0, -1); P1.normalize();
    F1.copy(U1).multiplyScalar(L); U1.multiplyScalar(Math.cos(be)).addScaledVector(P1, Math.sin(be)); F1.addScaledVector(U1, -ARM.upper).normalize(); FORE.copy(F1).applyQuaternion(chest.q);
    // Two ways to describe the same arm: up over the front, or round the side. Take the one nearer to where it is now.
    f = Math.asin(clamp(U1.z, -1, 1)); ab = Math.atan2(s * U1.x, -U1.y); const f2 = Math.PI - f, a2 = ab + Math.PI, off = (x, y) => Math.abs(x - p[a]) + Math.abs(Math.atan2(Math.sin(y - p[a + 1]), Math.cos(y - p[a + 1]))); if (off(f2, a2) < off(f, ab)) { f = f2; ab = a2; }
    QC.setFromEuler(E1.set(-f, 0, s * ab, order)).invert(); F1.applyQuaternion(QC); tw = el > 0.06 ? s * Math.atan2(F1.x, F1.z) : 0;
    lift = smoothstep(0.3, 1, (1 - Math.cos(f) * Math.cos(ab)) / 2);
  }
  const near = (from, to) => { let q = to - from; while (q > Math.PI) q -= Math.PI * 2; while (q < -Math.PI) q += Math.PI * 2; return from + q * w; };
  p[a] = lerp(p[a], f, w); p[a + 1] = near(p[a + 1], ab); p[a + 2] = near(p[a + 2], tw); p[a + 3] = lerp(p[a + 3], el, w); p[a + 4] = lerp(p[a + 4], 0, w);
  return FORE;                                                                               // which way the hand continues
}
