// rig.js - the player model: one skinned mesh generated in code, a small skeleton, and the pose format every
// animation, replay and IK solver shares. The model faces +z, stands at y = 0 and is 1.80 m tall before scaling.
import * as THREE from '../../vendor/three.module.min.js';
import { clamp, clamp01, lerp } from '../core/math.js';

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
const BONES = [
  ['hips', -1, 0, 0.95, 0], ['spine', 0, 0, 1.06, 0], ['chest', 1, 0, 1.24, 0], ['neck', 2, 0, 1.49, -0.008], ['head', 3, 0, 1.57, 0.004],
  ['armR', 2, -0.183, 1.448, 0], ['foreR', 5, -0.196, 1.165, 0], ['handR', 6, -0.2, 0.915, 0],
  ['armL', 2, 0.183, 1.448, 0], ['foreL', 8, 0.196, 1.165, 0], ['handL', 9, 0.2, 0.915, 0],
  ['legR', 0, -0.095, 0.92, 0], ['shinR', 11, -0.095, 0.50, 0.004], ['footR', 12, -0.095, 0.085, 0],
  ['legL', 0, 0.095, 0.92, 0], ['shinL', 14, 0.095, 0.50, 0.004], ['footL', 15, 0.095, 0.085, 0],
];
const B = Object.fromEntries(BONES.map((b, i) => [b[0], i]));
export const LEG = { hipX: 0.095, hipY: -0.03, thigh: 0.42, shin: 0.415, ankleY: 0.085, hipHeight: 0.95 };

const E1 = new THREE.Euler(), order = 'ZXY';
export class Skeleton {
  constructor() {
    this.bones = BONES.map(([name]) => { const b = new THREE.Bone(); b.name = name; return b; });
    BONES.forEach(([, parent, x, y, z], i) => {
      const p = parent >= 0 ? BONES[parent] : null;
      this.bones[i].position.set(x - (p ? p[2] : 0), y - (p ? p[3] : 0), z - (p ? p[4] : 0));
      if (p) this.bones[parent].add(this.bones[i]);
    });
    this.root = this.bones[0];
  }
  apply(p) {
    const b = this.bones, set = (i, x, y, z) => b[i].quaternion.setFromEuler(E1.set(x, y, z, order));
    b[0].position.set(p[0], BONES[0][3] + p[1], p[2]);
    b[0].quaternion.setFromEuler(E1.set(p[3], p[4], p[5], 'YXZ'));
    set(1, p[6], p[7], p[8]); set(2, p[9], p[10], p[11]);
    set(3, p[12] * 0.4, p[13] * 0.4, p[14] * 0.4); set(4, p[12] * 0.6, p[13] * 0.6, p[14] * 0.6);
    for (const [a, i, s] of [[D.armR, 5, -1], [D.armL, 8, 1]]) { set(i, -p[a], s * p[a + 2], s * p[a + 1]); set(i + 1, -p[a + 3], 0, 0); set(i + 2, 0, 0, s * -p[a + 4]); }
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

// ---------------------------------------------------------------- geometry
// Texture atlas rectangles in pixels of a 512 x 512 sheet: x0, y0, x1, y1.
export const ATLAS = {
  torso: [0, 0, 512, 200], sleeveR: [0, 200, 128, 290], sleeveL: [128, 200, 256, 290],
  pelvis: [256, 200, 512, 240], shortR: [256, 240, 384, 300], shortL: [384, 240, 512, 300],
  armR: [0, 290, 64, 380], armL: [64, 290, 128, 380], skin: [130, 292, 254, 378],
  sock: [256, 300, 384, 380], boot: [384, 300, 512, 380], head: [0, 380, 256, 512], hair: [260, 384, 380, 508], hand: [388, 384, 508, 508],
};

class Builder {
  constructor() { this.pos = []; this.uv = []; this.si = []; this.sw = []; this.idx = []; }
  vert(x, y, z, px, py, w) {
    this.pos.push(x, y, z); this.uv.push(px / 512, 1 - py / 512);
    const l = w.slice(0, 4); while (l.length < 4) l.push([0, 0]);
    const sum = l.reduce((s, q) => s + q[1], 0) || 1;
    this.si.push(...l.map(q => q[0])); this.sw.push(...l.map(q => q[1] / sum));
    return this.pos.length / 3 - 1;
  }
  /**
   * Loft a closed tube through rings. Each ring: c = centre, r = [side, front, back] radii, w = bone weights,
   * optional n = tangent of the path (defaults to straight up/down), e = squareness.
   */
  tube(rings, seg, rect, { capStart = false, capEnd = false, flip = false } = {}) {
    const [x0, y0, x1, y1] = rect, rows = [];
    const len = [0]; for (let i = 1; i < rings.length; i++) len.push(len[i - 1] + Math.hypot(...rings[i].c.map((v, k) => v - rings[i - 1].c[k])));
    const total = len[len.length - 1] || 1;
    rings.forEach((g, i) => {
      const row = [], n = g.n ? new THREE.Vector3(...g.n).normalize() : new THREE.Vector3(0, 1, 0);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n), e = g.e ?? 2;
      for (let k = 0; k <= seg; k++) {
        const a = k / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), pw = 2 / e;
        const v = new THREE.Vector3(-Math.sign(c) * Math.abs(c) ** pw * g.r[0], 0, Math.sign(s) * Math.abs(s) ** pw * (s >= 0 ? g.r[1] : g.r[2] ?? g.r[1])).applyQuaternion(q);
        row.push(this.vert(g.c[0] + v.x, g.c[1] + v.y, g.c[2] + v.z, lerp(x0 + 1, x1 - 1, k / seg), lerp(y0 + 1, y1 - 1, g.v ?? len[i] / total), g.w));
      }
      rows.push(row);
    });
    for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < seg; k++) {
      const a = rows[i][k], b = rows[i][k + 1], c = rows[i + 1][k], d = rows[i + 1][k + 1];
      if (flip) this.idx.push(a, b, c, b, d, c); else this.idx.push(a, c, b, b, c, d);
    }
    const cap = (row, g, up) => { const m = this.vert(...g.c, (x0 + x1) / 2, up ? y0 + 1 : y1 - 1, g.w); for (let k = 0; k < seg; k++) up !== flip ? this.idx.push(m, row[k], row[k + 1]) : this.idx.push(m, row[k + 1], row[k]); };
    if (capStart) cap(rows[0], rings[0], true);
    if (capEnd) cap(rows[rows.length - 1], rings[rings.length - 1], false);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    // Weld normals along texture seams so the joins do not show.
    const n = g.attributes.normal, p = g.attributes.position, map = new Map();
    for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`; (map.get(k) || map.set(k, []).get(k)).push(i); }
    for (const l of map.values()) if (l.length > 1) { const v = new THREE.Vector3(); for (const i of l) v.add(V1.fromBufferAttribute(n, i)); v.normalize(); for (const i of l) n.setXYZ(i, v.x, v.y, v.z); }
    return g;
  }
}

function buildBody(hair) {
  const m = new Builder(), H = B.hips, S = B.spine, C = B.chest, N = B.neck, HD = B.head;
  // Shirt, collar to hem
  m.tube([
    { c: [0, 1.518, -0.012], r: [0.058, 0.056, 0.058], w: [[N, 0.7], [C, 0.3]] },
    { c: [0, 1.508, -0.01], r: [0.078, 0.068, 0.072], w: [[C, 0.75], [N, 0.25]] },
    { c: [0, 1.482, -0.008], r: [0.135, 0.085, 0.09], w: [[C, 1]], e: 2.2 },
    { c: [0, 1.44, -0.004], r: [0.178, 0.108, 0.106], w: [[C, 1]], e: 2.4 },
    { c: [0, 1.36, 0], r: [0.19, 0.125, 0.115], w: [[C, 1]], e: 2.5 },
    { c: [0, 1.26, 0], r: [0.18, 0.122, 0.11], w: [[C, 0.75], [S, 0.25]], e: 2.4 },
    { c: [0, 1.16, 0], r: [0.166, 0.112, 0.102], w: [[S, 0.65], [C, 0.35]], e: 2.3 },
    { c: [0, 1.06, 0], r: [0.163, 0.112, 0.104], w: [[S, 0.6], [H, 0.4]], e: 2.3 },
    { c: [0, 0.97, 0], r: [0.178, 0.127, 0.131], w: [[H, 0.85], [S, 0.15]], e: 2.3 },
    { c: [0, 0.875, 0], r: [0.196, 0.144, 0.156], w: [[H, 0.92], [B.legR, 0.04], [B.legL, 0.04]], e: 2.3 },
  ], 18, ATLAS.torso);
  // Shorts
  m.tube([
    { c: [0, 1.0, 0], r: [0.15, 0.108, 0.104], w: [[H, 1]], e: 2.3 },
    { c: [0, 0.9, 0], r: [0.17, 0.118, 0.122], w: [[H, 1]], e: 2.4 },
    { c: [0, 0.845, 0], r: [0.165, 0.106, 0.12], w: [[H, 0.8], [B.legR, 0.1], [B.legL, 0.1]], e: 2.4 },
    { c: [0, 0.8, 0], r: [0.07, 0.07, 0.08], w: [[H, 0.6], [B.legR, 0.2], [B.legL, 0.2]] },
  ], 14, ATLAS.pelvis, { capEnd: true });
  for (const [sx, leg, shin, foot, arm, fore, hand, sleeve, short, armT] of [
    [-1, B.legR, B.shinR, B.footR, B.armR, B.foreR, B.handR, ATLAS.sleeveR, ATLAS.shortR, ATLAS.armR],
    [1, B.legL, B.shinL, B.footL, B.armL, B.foreL, B.handL, ATLAS.sleeveL, ATLAS.shortL, ATLAS.armL]]) {
    const x = 0.095 * sx;
    m.tube([
      { c: [x * 0.86, 0.89, 0], r: [0.08, 0.1, 0.105], w: [[H, 0.7], [leg, 0.3]] },
      { c: [x, 0.8, 0], r: [0.094, 0.106, 0.112], w: [[leg, 0.85], [H, 0.15]] },
      { c: [x * 1.02, 0.7, 0], r: [0.099, 0.104, 0.108], w: [[leg, 1]] },
      { c: [x * 1.04, 0.6, 0], r: [0.104, 0.108, 0.11], w: [[leg, 1]] },
    ], 11, short);
    m.tube([                                                                              // thigh and knee
      { c: [x, 0.74, 0], r: [0.08, 0.085, 0.085], w: [[leg, 1]] },
      { c: [x, 0.62, 0.004], r: [0.069, 0.075, 0.073], w: [[leg, 1]] },
      { c: [x, 0.53, 0.006], r: [0.054, 0.058, 0.054], w: [[leg, 0.75], [shin, 0.25]] },
      { c: [x, 0.49, 0.008], r: [0.051, 0.056, 0.05], w: [[leg, 0.4], [shin, 0.6]] },
      { c: [x, 0.445, 0.004], r: [0.049, 0.05, 0.051], w: [[shin, 1]] },
    ], 9, ATLAS.skin);
    m.tube([                                                                              // sock
      { c: [x, 0.455, 0.004], r: [0.053, 0.054, 0.055], w: [[shin, 1]] },
      { c: [x, 0.38, -0.004], r: [0.056, 0.053, 0.064], w: [[shin, 1]] },
      { c: [x, 0.3, -0.006], r: [0.052, 0.049, 0.06], w: [[shin, 1]] },
      { c: [x, 0.2, -0.004], r: [0.041, 0.041, 0.046], w: [[shin, 1]] },
      { c: [x, 0.115, -0.004], r: [0.035, 0.038, 0.04], w: [[shin, 0.6], [foot, 0.4]] },
      { c: [x, 0.07, -0.004], r: [0.036, 0.042, 0.042], w: [[foot, 1]] },
    ], 9, ATLAS.sock);
    m.tube([                                                                              // boot, heel to toe
      { c: [x, 0.05, -0.082], r: [0.012, 0.016, 0.018], n: [0, 0, -1], w: [[foot, 1]] },
      { c: [x, 0.048, -0.066], r: [0.033, 0.046, 0.042], n: [0, 0, -1], w: [[foot, 1]] },
      { c: [x, 0.05, -0.01], r: [0.038, 0.046, 0.052], n: [0, 0, -1], w: [[foot, 1]] },
      { c: [x * 1.02, 0.04, 0.07], r: [0.044, 0.036, 0.044], n: [0, 0, -1], w: [[foot, 1]] },
      { c: [x * 1.04, 0.03, 0.135], r: [0.043, 0.026, 0.028], n: [0, 0, -1], w: [[foot, 1]] },
      { c: [x * 1.0, 0.026, 0.182], r: [0.024, 0.018, 0.016], n: [0, 0, -1], w: [[foot, 1]] },
    ], 9, ATLAS.boot, { capStart: true, capEnd: true });
    m.tube([                                                                              // sleeve
      { c: [0.1 * sx, 1.436, -0.002], r: [0.046, 0.068, 0.068], n: [-sx, 0.1, 0], w: [[C, 1]] },
      { c: [0.15 * sx, 1.434, -0.002], r: [0.056, 0.07, 0.069], n: [-sx, 0.6, 0], w: [[C, 0.6], [arm, 0.4]] },
      { c: [0.182 * sx, 1.394, 0], r: [0.056, 0.065, 0.063], n: [-0.4 * sx, 1, 0], w: [[arm, 0.88], [C, 0.12]] },
      { c: [0.192 * sx, 1.32, 0], r: [0.055, 0.061, 0.059], w: [[arm, 1]] },
      { c: [0.197 * sx, 1.225, 0], r: [0.058, 0.063, 0.061], w: [[arm, 1]] },
    ], 10, sleeve);
    m.tube([                                                                              // arm
      { c: [0.196 * sx, 1.32, 0], r: [0.045, 0.049, 0.048], w: [[arm, 1]] },
      { c: [0.196 * sx, 1.21, 0], r: [0.041, 0.044, 0.044], w: [[arm, 0.9], [fore, 0.1]] },
      { c: [0.197 * sx, 1.165, 0], r: [0.038, 0.041, 0.043], w: [[arm, 0.5], [fore, 0.5]] },
      { c: [0.198 * sx, 1.1, 0.002], r: [0.038, 0.044, 0.041], w: [[fore, 1]] },
      { c: [0.2 * sx, 0.99, 0], r: [0.029, 0.033, 0.032], w: [[fore, 1]] },
      { c: [0.2 * sx, 0.915, 0], r: [0.022, 0.028, 0.028], w: [[fore, 0.5], [hand, 0.5]] },
    ], 8, armT);
    m.tube([                                                                              // hand
      { c: [0.2 * sx, 0.925, 0], r: [0.021, 0.027, 0.027], w: [[hand, 1]] },
      { c: [0.2 * sx, 0.87, 0.006], r: [0.019, 0.045, 0.038], w: [[hand, 1]] },
      { c: [0.196 * sx, 0.81, 0.008], r: [0.018, 0.041, 0.034], w: [[hand, 1]] },
      { c: [0.186 * sx, 0.765, 0.01], r: [0.013, 0.031, 0.027], w: [[hand, 1]] },
    ], 7, ATLAS.hand, { capEnd: true });
  }
  m.tube([                                                                                // neck
    { c: [0, 1.6, 0.004], r: [0.052, 0.05, 0.058], w: [[HD, 1]] },
    { c: [0, 1.55, -0.004], r: [0.055, 0.054, 0.06], w: [[N, 0.6], [HD, 0.4]] },
    { c: [0, 1.485, -0.012], r: [0.066, 0.06, 0.066], w: [[N, 0.5], [C, 0.5]] },
  ], 10, ATLAS.skin);
  head(m, HD);
  if (hair > 0) hairCap(m, HD, hair);
  return m.geometry();
}

const HY = 1.682;                                                                           // centre of the skull
function skull(az, el, grow = 0) {
  // az: 0 = front, positive toward the player's left. el: -90..90 degrees in radians.
  const ce = Math.cos(el), se = Math.sin(el), front = Math.cos(az);
  let rx = 0.076, rz = front > 0 ? 0.094 : 0.102, ry = se > 0 ? 0.122 : 0.128;
  const jaw = clamp01(-se);
  rx *= 1 - jaw * 0.2; if (front < 0) rz *= 1 - jaw * 0.32; else rz *= 1 - jaw * 0.02;
  let x = Math.sin(az) * ce * rx, y = se * ry, z = front * ce * rz + 0.008;
  // Chin forward, brow and nose.
  if (front > 0) {
    z += Math.exp(-((el + 0.92) ** 2) / 0.05 - (az * az) / 0.18) * 0.016;
    z += Math.exp(-((el + 0.2) ** 2) / 0.018 - (az * az) / 0.022) * 0.026;
    z += Math.exp(-((el - 0.17) ** 2) / 0.012 - (az * az) / 0.5) * 0.005;
    z -= Math.exp(-((el - 0.0) ** 2) / 0.012 - ((Math.abs(az) - 0.42) ** 2) / 0.03) * 0.007;
  }
  const k = 1 + grow / 0.1;
  return [x * k, HY + y * k, z * k];
}
function head(m, bone) {
  const [x0, y0, x1, y1] = ATLAS.head, U = 20, V = 14, rows = [], w = [[bone, 1]];
  for (let j = 0; j <= V; j++) {
    const el = lerp(Math.PI / 2, -Math.PI / 2 * 0.98, j / V), row = [];
    for (let i = 0; i <= U; i++) { const az = lerp(-Math.PI, Math.PI, i / U); row.push(m.vert(...skull(az, el), lerp(x0 + 1, x1 - 1, i / U), lerp(y0 + 1, y1 - 1, j / V), w)); }
    rows.push(row);
  }
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = rows[j][i], b = rows[j][i + 1], c = rows[j + 1][i], d = rows[j + 1][i + 1]; m.idx.push(a, c, b, b, c, d); }
  for (const s of [-1, 1]) {                                                                // ears
    const c = [s * 0.076, HY - 0.012, -0.004], n = 7, mid = m.vert(c[0] + s * 0.012, c[1], c[2], 190, 330, w), ring = [];
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; ring.push(m.vert(c[0] + s * 0.004, c[1] + Math.sin(a) * 0.03, c[2] + Math.cos(a) * 0.017, 190, 330, w)); }
    for (let i = 0; i < n; i++) s > 0 ? m.idx.push(mid, ring[i + 1], ring[i]) : m.idx.push(mid, ring[i], ring[i + 1]);
  }
}
/** Hair as a shell over the skull. Each style is a hairline and a thickness function. */
function hairCap(m, bone, style) {
  const [x0, y0, x1, y1] = ATLAS.hair, U = 22, V = 9, w = [[bone, 1]], rows = [];
  const line = az => {                                                                     // how far down the hair reaches (elevation)
    const f = Math.abs(az), back = clamp01((f - 1.1) / 1.2);
    const base = { 1: 0.62, 2: 0.55, 3: 0.6, 4: 0.5, 5: 0.58, 6: 0.62, 7: 0.56 }[style];
    let e = lerp(base, -0.42, back);
    if (f > 0.95 && f < 1.5) e = Math.min(e, 0.05 - (f - 0.95) * 0.1);                         // sideburns
    if (style === 4) e = lerp(base, -0.72, back);
    return e;
  };
  const thick = (az, el, t) => {
    const top = clamp01(Math.sin(el)), f = Math.cos(az);
    if (style === 1) return 0.004;                                                          // buzz cut
    if (style === 2) return 0.008 + top * 0.012;                                            // short
    if (style === 3) return 0.006 + top * (0.02 + 0.018 * clamp01(f));                       // quiff
    if (style === 4) return 0.014 + (1 - top) * 0.012 + 0.004 * Math.sin(az * 9);               // longer
    if (style === 5) return 0.028 + 0.006 * Math.sin(az * 7 + el * 9);                        // afro
    if (style === 6) return Math.abs(Math.sin(az)) * Math.cos(el) < 0.34 ? 0.034 * (0.4 + top) : 0.003;    // mohawk
    return 0.012 + 0.006 * Math.sin(az * 14);                                              // rows
  };
  for (let j = 0; j <= V; j++) {
    const row = [];
    for (let i = 0; i <= U; i++) {
      const az = lerp(-Math.PI, Math.PI, i / U), el = lerp(Math.PI / 2, line(az), j / V), edge = j === V ? 0 : 1;
      row.push(m.vert(...skull(az, el, edge ? thick(az, el, j / V) + 0.002 : -0.003), lerp(x0, x1, i / U), lerp(y0, y1, j / V), w));
    }
    rows.push(row);
  }
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = rows[j][i], b = rows[j][i + 1], c = rows[j + 1][i], d = rows[j + 1][i + 1]; m.idx.push(a, c, b, b, c, d); }
  if (style === 4) {                                                                       // tied back
    m.tube([{ c: [0, HY + 0.03, -0.11], r: [0.02, 0.02, 0.02], n: [0, 0.4, 1], w }, { c: [0, HY + 0.02, -0.145], r: [0.03, 0.028, 0.028], n: [0, 0.6, 1], w }, { c: [0, HY - 0.015, -0.16], r: [0.018, 0.018, 0.018], n: [0, 1, 0.5], w }, { c: [0, HY - 0.05, -0.155], r: [0.004, 0.004, 0.004], w }], 7, ATLAS.hair, { capEnd: true });
  }
}

const cache = new Map();
export function bodyGeometry(hair) { if (!cache.has(hair)) cache.set(hair, buildBody(hair)); return cache.get(hair); }

// ---------------------------------------------------------------- the visible player
let REST = null;
export class Body {
  constructor(material, hair, height = 180, build = 0) {
    this.skel = new Skeleton();
    const geo = bodyGeometry(hair);
    this.mesh = new THREE.SkinnedMesh(geo, material);
    this.mesh.add(this.skel.root);
    this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(this.skel.bones));
    this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = false;
    this.group = new THREE.Group(); this.group.add(this.mesh);
    this.k = height / 180; const w = this.k * (1 + build * 0.055);
    this.group.scale.set(w, this.k, w);
  }
  set(x, y, z, heading, pose) {
    this.group.position.set(x, y, z);
    this.group.rotation.y = Math.PI / 2 - heading;
    this.skel.apply(pose);
  }
  headPosition(out) { return this.skel.bones[4].getWorldPosition(out); }
}
