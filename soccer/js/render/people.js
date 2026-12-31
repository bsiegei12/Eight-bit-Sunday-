// people.js - the footballers: one public-domain human model shaped, dressed and coloured for each player.
// The model faces +z and stands at y = 0. Data comes from assets/body.bin (see tools/build_body.py).
import * as THREE from '../../vendor/three.module.min.js';
import { BONE_COUNT, restJoints, Skeleton } from './rig.js';
import { hairMesh, HAIR, tuck } from './hair.js';

const url = f => new URL('../../assets/' + f, import.meta.url);
export const KIT = 0, SKIN = 1, HEAD = 2, EYE = 3, STRANDS = 4;
let A = null, masks = null, loading = null;

/** Load the model once. Everything else in this file needs it. */
export const ready = () => !!A;
export function loadPeople() {
  return loading ||= (async () => {
    const [meta, bin, img] = await Promise.all([fetch(url('body.json')).then(r => r.json()), fetch(url('body.bin')).then(r => r.arrayBuffer()), image(url('face.webp'))]);
    A = unpack(meta, bin); masks = packMasks(img); return A;
  })();
}
const image = u => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('A picture file could not be loaded.')); i.src = u.href; });
const TYPES = { int16: Int16Array, uint16: Uint16Array, uint8: Uint8Array, int8: Int8Array };
export function unpack(m, buf) {
  const v = n => { const [o, k, t] = m.views[n]; return new TYPES[t](buf, o, k); }, n = m.n, pos = new Float32Array(n * 3), q = v('pos'); for (let i = 0; i < n * 3; i++) pos[i] = q[i] * m.posScale;
  const par = new Float32Array(n), pq = v('par'); for (let i = 0; i < n; i++) par[i] = pq[i] * m.parScale;
  return { meta: m, n, pos, par, uv: v('uv'), ao: v('ao'), mat: v('mat'), part: v('part'), weld: v('weld'), si: v('si'), sw: v('sw'), idx: [v('idx0'), v('idx1')], parts: Object.fromEntries(m.parts.map((p, i) => [p.name, { ...p, i }])), atlas: m.atlas, joints: m.jointPos,
    morphs: Object.fromEntries(m.morphs.map(q => [q.name, { ...q, i: v('mi_' + q.name), d: v('md_' + q.name) }])) };
}
function packMasks(img) {
  const W = 512, H = 1024, beard = new Uint8Array(W * H), c = document.createElement('canvas'); c.width = W * 6; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); const px = g.getImageData(0, 0, W * 6, H).data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) beard[y * W + x] = px[(y * W * 6 + W + x) * 4];
  const tex = [0, 1].map(k => {
    const o = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let q = 0; q < 4; q++) { const p = k * 4 + q, i = ((H - 1 - y) * W + x) * 4 + q; o[i] = p < 6 ? px[(y * W * 6 + p * W + x) * 4] : 255; }
    const t = new THREE.DataTexture(o, W, H, THREE.RGBAFormat); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
  });
  return Object.assign(tex, { beard });
}
export const atlas = () => A.atlas;

// ---------------------------------------------------------------- shape
/** Vertex positions, normals and joints of one person. look.face and look.build are morph weights. */
export function shapeOf(look, a = A) {
  const P = a.pos.slice(), J = a.joints.map(p => p.slice()), all = { ...raceOf(look.race), ...look.build, ...look.face };
  for (const [name, w] of Object.entries(all)) {
    const m = a.morphs[name]; if (!m || !w) continue; const s = m.scale * w, { i, d } = m; for (let k = 0; k < i.length; k++) { const v = i[k] * 3; P[v] += d[k * 3] * s; P[v + 1] += d[k * 3 + 1] * s; P[v + 2] += d[k * 3 + 2] * s; }
    if (m.joints) for (let k = 0; k < J.length; k++) for (let c = 0; c < 3; c++) J[k][c] += m.joints[k][c] * w;
  }
  return { P, J, N: normalsOf(P, a) };
}
// The base body is an even mix, so a pure type needs its own offset and none of the others.
const raceOf = r => (r ? { cauc: (r[0] - .36) / .64 * +(r[0] > .36), afro: (r[1] - .34) / .66 * +(r[1] > .34), asia: (r[2] - .30) / .70 * +(r[2] > .30) } : {});
function normalsOf(P, a) {
  // The close model gives the normals. A few vertices belong only to the distant model and take theirs from it.
  const N = new Float32Array(a.n * 3), W = a.weld, seen = new Uint8Array(a.n); for (const v of a.idx[0]) seen[W[v]] = 1;
  for (const [T, far] of [[a.idx[0], false], [a.idx[1], true]]) for (let t = 0; t < T.length; t += 3) {
    if (far && seen[W[T[t]]] && seen[W[T[t + 1]]] && seen[W[T[t + 2]]]) continue; const i = T[t] * 3, j = T[t + 1] * 3, k = T[t + 2] * 3, ax = P[j] - P[i], ay = P[j + 1] - P[i + 1], az = P[j + 2] - P[i + 2], bx = P[k] - P[i], by = P[k + 1] - P[i + 1], bz = P[k + 2] - P[i + 2], nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    for (const v of [T[t], T[t + 1], T[t + 2]]) { if (far && seen[W[v]]) continue; const q = W[v] * 3; N[q] += nx; N[q + 1] += ny; N[q + 2] += nz; }
  }
  for (let v = 0; v < a.n; v++) { const q = W[v] * 3, l = Math.hypot(N[q], N[q + 1], N[q + 2]) || 1; if (W[v] === v) { N[q] /= l; N[q + 1] /= l; N[q + 2] /= l; } else { N[v * 3] = N[q]; N[v * 3 + 1] = N[q + 1]; N[v * 3 + 2] = N[q + 2]; } }
  return N;
}

/** Bone inverses that carry the modelling pose (arms out, elbows bent) to the rig's hanging pose, with limbs fitted to the rig's lengths. */
/** Rest joints for this build: limbs keep the rig's lengths, the trunk, neck and shoulders follow the body. */
export function restOf(J) {
  const R = restJoints(); for (const i of [1, 2, 3, 4]) R[i] = J[i].slice(); for (const i of [5, 8]) { const d = [J[i][0] - R[i][0], J[i][1] - R[i][1], J[i][2] - R[i][2]]; for (let k = i; k < i + 3; k++) for (let c = 0; c < 3; c++) R[k][c] += d[c]; } return R;
}
export function bindOf(J, R = restOf(J)) {
  const inv = [], M = new THREE.Matrix4(), S = new THREE.Matrix4(), T = new THREE.Matrix4(), v = new THREE.Vector3();
  const at = i => new THREE.Vector3(...J[i]), len = (a, b) => at(a).distanceTo(at(b)), rl = (a, b) => Math.hypot(R[a][0] - R[b][0], R[a][1] - R[b][1], R[a][2] - R[b][2]);
  for (let i = 0; i < BONE_COUNT; i++) {
    M.identity(); let k = 1;
    if (i >= 5 && i <= 10) {                                                 // arms: 5 6 7 right, 8 9 10 left
      const s = i < 8 ? -1 : 1, b = i < 8 ? 5 : 8, e = b + 1, w = b + 2, tip = i < 8 ? 17 : 18, from = i === b ? b : e, to = i === b ? e : w, dir = (i === w ? at(tip).sub(at(w)) : at(to).sub(at(from))).normalize();
      const y = dir.clone().negate(), u = at(e).sub(at(b)).normalize().negate(), x = new THREE.Vector3().crossVectors(u, new THREE.Vector3(0, 0, 1)).normalize(), z = new THREE.Vector3().crossVectors(x, y).normalize(); x.crossVectors(y, z); M.makeBasis(x, y, z); if (i !== w) k = rl(from, to) / len(from, to);
    } else if (i === 11 || i === 14 || i === 12 || i === 15) k = rl(i, i + 1) / len(i, i + 1);
    M.invert(); T.makeTranslation(-J[i][0], -J[i][1], -J[i][2]); S.makeScale(1, k, 1); inv.push(new THREE.Matrix4().multiplyMatrices(S, M).multiply(T));
  }
  return inv;
}

// ---------------------------------------------------------------- geometry
const EXPR = ['blink', 'shout', 'smile', 'strain'];
/** One level of detail as a BufferGeometry. opts: { long: long sleeves, gloves, hair: style, lod: 0 near | 1 far } */
export function geometryOf(shape, look, { lod = 0, long = false, gloves = false, bare = false } = {}) {
  const a = A, parts = a.meta.parts.filter(p => !(lod && p.name.startsWith('eye'))), take = p => p.v[lod ? 2 : 1], hair = bare ? null : hairMesh(shape, look, lod, a, masks); let nv = hair ? hair.n : 0, ni = hair ? hair.idx.length : 0; for (const p of parts) { nv += take(p); ni += p[lod ? 'i1' : 'i0'][1]; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), info = new Float32Array(nv * 4), si = new Uint8Array(nv * 4), sw = new Uint8Array(nv * 4), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), ex = lod ? null : [0, 1, 2].map(() => new Int8Array(nv * 4)); let o = 0, q = 0; const map = new Int32Array(a.n).fill(-1);
  for (const p of parts) {
    const [v0] = p.v, n = take(p), src = a.idx[lod], [i0, ic] = p[lod ? 'i1' : 'i0'], fore = p.name.startsWith('arm'), hand = p.name.startsWith('hand');
    for (let k = 0; k < n; k++) {
      const v = v0 + k, d = o + k; map[v] = d; let grow = 0, mat = p.mat; const t = a.par[v];
      if (fore && (long || (gloves && t > 1.72))) { grow = 0.0045; mat = KIT; } if (hand && gloves) { grow = 0.0065; mat = KIT; }
      if (hair && mat === HEAD) grow = -tuck(look.hair, a.pos[v * 3], a.pos[v * 3 + 1], a.pos[v * 3 + 2]);
      for (let c = 0; c < 3; c++) { nor[d * 3 + c] = shape.N[v * 3 + c]; pos[d * 3 + c] = shape.P[v * 3 + c] + shape.N[v * 3 + c] * grow; }
      uv[d * 2] = a.uv[v * 2] / 65535; uv[d * 2 + 1] = a.uv[v * 2 + 1] / 65535; info[d * 4] = mat; info[d * 4 + 1] = p.mat === KIT ? t : 0; info[d * 4 + 2] = a.ao[v] / 255; info[d * 4 + 3] = hand ? 1 : p.mat === KIT ? 0 : t;
      for (let c = 0; c < 4; c++) { si[d * 4 + c] = a.si[v * 4 + c]; sw[d * 4 + c] = a.sw[v * 4 + c]; }
    }
    for (let k = 0; k < ic; k++) idx[q++] = map[src[i0 + k]]; o += n;
  }
  if (ex) EXPR.forEach((name, e) => { const m = a.morphs[name], s = m.scale / FACE_SCALE * 127; for (let k = 0; k < m.i.length; k++) { const d = map[m.i[k]]; if (d < 0) continue; for (let c = 0; c < 3; c++) { const f = e * 3 + c; ex[f >> 2][d * 4 + (f & 3)] = Math.max(-127, Math.min(127, Math.round(m.d[k * 3 + c] * s))); } } });
  if (hair) { for (let k = 0; k < hair.n; k++) { const d = o + k; for (let c = 0; c < 3; c++) { pos[d * 3 + c] = hair.pos[k * 3 + c]; nor[d * 3 + c] = hair.nor[k * 3 + c]; } uv[d * 2] = hair.uv[k * 2]; uv[d * 2 + 1] = hair.uv[k * 2 + 1]; info[d * 4] = STRANDS; info[d * 4 + 1] = hair.sway?.[k] ?? 0; info[d * 4 + 2] = hair.ao[k]; info[d * 4 + 3] = hair.kind[k]; si[d * 4] = 4; sw[d * 4] = 255; } for (const i of hair.idx) idx[q++] = o + i; }
  const g = new THREE.BufferGeometry(), at = (n, arr, k, norm) => g.setAttribute(n, new THREE.BufferAttribute(arr, k, norm));
  at('position', pos, 3); at('normal', nor, 3); at('uv', uv, 2); at('aInfo', info, 4); at('skinIndex', si, 4); at('skinWeight', sw, 4, true); if (ex) ex.forEach((e, i) => at('aEx' + i, e, 4, true)); else [0, 1, 2].forEach(i => g.setAttribute('aEx' + i, new THREE.BufferAttribute(zeros(nv), 4, true)));
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.6); return g;
}
const FACE_SCALE = 0.03, zeros = n => new Int8Array(n * 4);

// ---------------------------------------------------------------- material
const V_HEAD = /* glsl */`
attribute vec4 aInfo; attribute vec4 aEx0, aEx1, aEx2; uniform vec4 uExpr; uniform vec3 uSway; uniform float uTime; varying vec4 vInfo; varying vec3 vRest;
`, V_BODY = /* glsl */`
vInfo = aInfo; vRest = position;
transformed += (aEx0.xyz * uExpr.x + vec3(aEx0.w, aEx1.xy) * uExpr.y + vec3(aEx1.zw, aEx2.x) * uExpr.z + aEx2.yzw * uExpr.w) * ${FACE_SCALE.toFixed(3)};
{ float s = aInfo.y; if (s > 0.001) { float w = sin(uTime * 9.0 + position.x * 21.0 + position.y * 17.0) * 0.18 + sin(uTime * 14.3 + position.z * 31.0) * 0.12; transformed += uSway * s * (1.0 + w) * (dot(normal, uSway) < 0.0 ? 0.3 : 1.0); } }
`, V_TUCK = /* glsl */`
// The waist of the shorts always loses to the shirt hanging over it, so a lifted knee cannot push the shorts through the hem.
if (aInfo.x < 0.5 && uv.x > 0.5 && uv.y > 0.28 && uv.y < 0.53) { vec4 q = projectionMatrix * vec4(mvPosition.xy, mvPosition.z - 0.055 * smoothstep(0.785, 0.88, position.y), 1.0); gl_Position.z = q.z / q.w * gl_Position.w; }
`, F_HEAD = /* glsl */`
varying vec4 vInfo; varying vec3 vRest; uniform sampler2D uMaskA, uMaskB, uFold; uniform vec3 uSkin, uHair, uTips, uBeardC, uBand, uBrowC, uIris, uLip; uniform vec4 uBeard; uniform vec4 uFace; uniform float uWet; uniform vec2 uCloth; uniform sampler2D uMark; uniform vec4 uNum, uEdge, uShortNum; uniform vec3 uBoot, uBoot2;
float hash1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash1(i), hash1(i + vec2(1, 0)), f.x), mix(hash1(i + vec2(0, 1)), hash1(i + vec2(1, 1)), f.x), f.y); }
int gMat; float gRough; vec3 gScatter; vec3 gBump;
`, F_COLOR = /* glsl */`
gMat = int(vInfo.x + 0.5); gRough = 0.86; gScatter = vec3(0.0); gBump = vec3(0.0); float aoK = 0.62;
if (gMat == 0) {
  vec3 kc = texture2D(map, vMapUv).rgb; vec2 mk = vec2(0.0);
  // name and number: back of the shirt, front of the shirt (national teams) and one leg of the shorts
  if (vMapUv.y > 0.53) {
    vec2 q = vec2((vMapUv.x - 0.75) / 0.8377, (vMapUv.y - 0.768) / 0.662) / vec2(0.345, 0.375) + 0.5; vec2 gx = vec2(dFdx(q.x), dFdy(q.x));
    if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) mk = texture2D(uMark, q).rg;
    if (uNum.w > 0.5) { vec2 f = vec2((vMapUv.x - 0.25) / 0.8377, (vMapUv.y - 0.785) / 0.662) / vec2(0.135, 0.105) + 0.5; if (f.x > 0.0 && f.x < 1.0 && f.y > 0.0 && f.y < 1.0) mk = texture2D(uMark, vec2(f.x, f.y * 0.74 + 0.05)).rg; }
    kc = mix(kc, uEdge.rgb, clamp(mk.g * uEdge.w, 0.0, 1.0)); kc = mix(kc, uNum.rgb, mk.r);
  } else if (vMapUv.x > 0.75 && vMapUv.y > 0.28) {
    vec2 f = vec2((vMapUv.x - 0.84) / 0.36, (vMapUv.y - 0.345) / 0.806) / vec2(0.075, 0.062) + 0.5; if (f.x > 0.0 && f.x < 1.0 && f.y > 0.0 && f.y < 1.0) kc = mix(kc, uShortNum.rgb, texture2D(uMark, vec2(f.x, f.y * 0.74 + 0.05)).r * uShortNum.w);
  }
#ifdef FOLDS
  vec4 fo = texture2D(uFold, vec2(vRest.x * 1.15 + vRest.z * 0.75, vRest.y * 0.95)); gBump = vec3((fo.xy - 0.5) * uCloth.x, 0.0); diffuseColor.rgb *= 0.90 + 0.20 * fo.z;
#endif
  bool boot = vMapUv.x > 0.75 && vMapUv.y < 0.28 && vMapUv.y > 0.07;
  if (boot) { vec2 b = vec2((vMapUv.x - 0.75) * 4.0, (0.28 - vMapUv.y) * 5.0); float up = sin(b.x * 6.2832), sole = smoothstep(-0.28, -0.36, up); kc = mix(uBoot, uBoot2, smoothstep(0.02, 0.05, abs(fract(b.y * 1.6 + abs(b.x - 0.25) * 1.5) - 0.5) - 0.36) * smoothstep(0.30, 0.36, b.y) * step(b.y, 0.80)); float lace = smoothstep(0.93, 0.96, up) * step(0.42, b.y) * step(b.y, 0.70); kc = mix(kc, mix(uBoot2, vec3(0.9), 0.4) * (0.55 + 0.45 * step(0.5, fract(b.y * 26.0))), lace); kc = mix(kc, uBoot2 * 0.55 + 0.02, sole); }
  diffuseColor.rgb *= kc; gRough = boot ? 0.42 : uCloth.y; if (!boot) gRough = mix(gRough, 0.55, uWet);
} else if (gMat == 1 || gMat == 2) {
  vec3 s = uSkin; vec4 ma = vec4(0.0, 0.0, 0.0, 0.5), mb = vec4(0.0, 0.1, 0.0, 0.0); if (gMat == 2) { ma = texture2D(uMaskA, vMapUv); mb = texture2D(uMaskB, vMapUv); }
  else { float n = noise2(vRest.xy * 90.0 + vRest.z * 60.0) * 0.5 + noise2(vRest.xy * 26.0 + vRest.z * 19.0) * 0.5; ma.w = 0.44 + n * 0.12; mb.y = vInfo.w > 0.99 ? 0.30 : 0.12; aoK = 0.8; }
  if (gMat == 2) aoK = 0.85;
  float lum = dot(s, vec3(0.3, 0.59, 0.11)); s *= 1.0 + (ma.w - 0.5) * 1.15; s = mix(s, s * vec3(1.18, 0.74, 0.70), clamp(mb.y * (0.55 + 0.75 * smoothstep(0.02, 0.35, lum)), 0.0, 1.0));
  s = mix(s, uLip, ma.z * 0.72); gRough = mix(0.60, 0.42, ma.z); gRough = mix(gRough, 0.34, uWet * 0.8);
  if (gMat == 2) {
    float bz = smoothstep(uBeard.w - 0.012, uBeard.w + 0.004, 0.0);
    float mou = smoothstep(${(1.6344 - .004).toFixed(4)}, ${(1.6344 + .003).toFixed(4)}, vRest.y), low = 1.0 - mou, goat = 1.0 - smoothstep(0.024, 0.036, abs(vRest.x)); float area = uBeard.y < 0.5 ? 1.0 : uBeard.y < 1.5 ? goat : uBeard.y < 2.5 ? mou * goat : low * goat;
    float b = ma.y * area; b = mix(b, smoothstep(0.10, 0.42, b), uBeard.z); vec3 bc = uBeardC * 0.85; s = mix(s, mix(s, bc, 0.90), clamp(b * uBeard.x, 0.0, 0.96)); gRough = mix(gRough, 0.78, b * uBeard.x);
    s = mix(s, uBrowC, clamp(ma.x * uFace.x, 0.0, 0.97)); float hy = mix(uFace.z, uFace.y, smoothstep(1.725, 1.785, vRest.y)); s = mix(s, mix(s, uHair, 0.9), clamp(mb.x * hy, 0.0, 0.96));
  }
  diffuseColor.rgb = s; gScatter = uSkin * vec3(0.55, 0.20, 0.13);
} else if (gMat == 3) {
  vec2 e = (vMapUv - 0.5) * 2.0; float r = length(e), a = atan(e.y, e.x); vec3 w = vec3(0.80, 0.77, 0.74) * (1.0 - 0.25 * smoothstep(0.55, 1.0, r)); vec3 ir = uIris * (0.65 + 0.7 * noise2(vec2(a * 9.0, r * 9.0))) * (1.0 - 0.75 * smoothstep(0.36, 0.47, r)) * (0.75 + 0.6 * smoothstep(0.16, 0.36, r));
  vec3 c = mix(ir, w, smoothstep(0.455, 0.50, r)); c = mix(vec3(0.008), c, smoothstep(0.165, 0.20, r)); c *= 1.0 - 0.45 * smoothstep(0.10, 0.62, e.y); diffuseColor.rgb = c; gRough = 0.07; aoK = 0.0;
} else {
  float k = vInfo.w; vec2 h = vMapUv; vec3 base = uHair;
  if (k > 6.95 && k < 7.5) { diffuseColor.rgb = uBand; gRough = 0.9; aoK = 0.6; }
  else { 
    float st = noise2(vec2(h.x * 150.0, h.y * 7.0)) * 0.6 + noise2(vec2(h.x * 420.0, h.y * 19.0)) * 0.4; vec3 c; float f = fract(k) * 1.03;
    if (k > 7.5) { float br = abs(fract(h.y * 9.0 + abs(fract(h.x * 2.0) - 0.5) * 0.9) - 0.5) * 2.0; c = base * (0.55 + 0.7 * br); gBump.x = (br - 0.5) * 0.6; }
    else if (k > 5.95) { vec2 q = vec2(vRest.x * 900.0 + vRest.z * 520.0, vRest.y * 420.0); float d = noise2(q) * 0.65 + noise2(q * 2.3 + 11.0) * 0.35; d = smoothstep(0.2, 0.8, d); if (d < f) discard; c = uBeardC * (0.60 + 0.5 * f) * (0.8 + 0.4 * d); gBump.x = (d - 0.5) * 0.5; }
    else if (k > 2.95) { float sc = k > 4.95 ? 150.0 : k > 3.95 ? 460.0 : 230.0; vec3 q = vRest * sc; float d = noise2(q.xy + q.z * 0.61) * 0.5 + noise2(q.zy * 1.07 + q.x * 0.53 + 7.0) * 0.5; d = smoothstep(0.18, 0.82, d); if (d < f * 0.93) discard; c = mix(base, uTips, smoothstep(0.45, 0.9, f)) * (0.42 + 0.72 * f) * (0.72 + 0.56 * d); gBump.x = (d - 0.5) * 0.9; }
    else if (k > 1.95) { float d = hash1(floor(vec2(vRest.x * 700.0 + vRest.y * 210.0, vRest.z * 700.0 + vRest.y * 330.0))); if (d < f) discard; c = mix(base, uTips, f * 0.7) * (0.6 + 0.5 * f) * (0.8 + 0.4 * d); }
    else if (k > 0.95) { float al = noise2(vec2(h.x * 118.0 + f * 3.0, h.y * 5.0)) * 0.62 + noise2(vec2(h.x * 330.0, h.y * 11.0)) * 0.38, tipw = smoothstep(0.90, 1.0, h.y) * 0.30; if (al < f * 0.62 + tipw) discard; c = mix(base, uTips, f * 0.8) * (0.62 + 0.76 * st) * (0.8 + 0.3 * f); gBump.x = (st - 0.5) * 0.9; }
    else if (k > 0.3 && k < 0.5) { float g = abs(sin(vRest.x * 235.0)), ch = abs(fract(vRest.z * 95.0 + g * 0.5) - 0.5) * 2.0; c = mix(uSkin * 0.62, base * (0.6 + 0.6 * ch), smoothstep(0.22, 0.42, g)); }
    else { if (k > 0.05 && k < 0.15 && noise2(vec2(h.x * 460.0, h.y * 6.0)) < smoothstep(0.93, 1.0, h.y) * 0.9) discard; c = base * (0.50 + 0.76 * st); gBump.x = (st - 0.5) * 1.2; }
    diffuseColor.rgb = c; gRough = 0.72; aoK = 0.9;
  }
}
diffuseColor.rgb *= mix(1.0, vInfo.z, aoK);
`;
let folds = null;
/** A tiling sheet of cloth creases: x and y slope, and a little shading. */
function foldTexture() {
  if (folds) return folds; const S = 256, hgt = new Float32Array(S * S), rnd = (() => { let s = 77; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
  for (let i = 0; i < 70; i++) { const cx = rnd() * S, cy = rnd() * S, a = (rnd() - .5) * 1.5 + (rnd() < .3 ? 1.2 : 0), L = 30 + rnd() * 70, w = 3 + rnd() * 6, h = (rnd() < .5 ? 1 : -1) * (.4 + rnd() * .6), c = Math.cos(a), s = Math.sin(a), R = Math.ceil(L + 12); for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const u = (x * s + y * c) / L, v = (x * c - y * s) / w + Math.sin(u * 3 + i) * .7; if (Math.abs(u) > 1) continue; hgt[((cy + y + S * 4 | 0) % S) * S + ((cx + x + S * 4 | 0) % S)] += h * Math.exp(-v * v) * (1 - u * u); } }
  const d = new Uint8Array(S * S * 4), H = (x, y) => hgt[((y + S) % S) * S + (x + S) % S]; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4; d[i] = 128 + Math.max(-127, Math.min(127, (H(x - 1, y) - H(x + 1, y)) * 190)); d[i + 1] = 128 + Math.max(-127, Math.min(127, (H(x, y - 1) - H(x, y + 1)) * 190)); d[i + 2] = 128 + Math.max(-127, Math.min(127, H(x, y) * 70)); d[i + 3] = 255; }
  folds = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); folds.wrapS = folds.wrapT = THREE.RepeatWrapping; folds.generateMipmaps = true; folds.minFilter = THREE.LinearMipmapLinearFilter; folds.magFilter = THREE.LinearFilter; folds.anisotropy = 4; folds.needsUpdate = true; return folds;
}
const lin = h => new THREE.Color(h), tint = (h, w) => { const c = lin(h || '#ffffff'); return new THREE.Vector4(c.r, c.g, c.b, w); };
const contrastOf = h => { const n = parseInt(h.slice(1), 16), l = ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11; return l > 120 ? '#1a1c22' : '#e8ebee'; };
let none = null; const blank = () => (none ||= (() => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; })());
export function personMaterial(kitMap, look, { folds: withFolds = true, marks = null, colors = null, front = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ map: kitMap, roughness: 0.8, metalness: 0, side: THREE.DoubleSide }), hair = lin(look.hairColor || '#1c1410'), brow = hair.clone().lerp(lin('#0d0907'), 0.35), skin = lin(look.skin);
  const lip = skin.clone().multiply(new THREE.Color(1.02, 0.60, 0.58)).lerp(lin('#8c3f3a'), 0.16), b = look.beard || {};
  const U = m.userData.u = { uMaskA: { value: masks[0] }, uMaskB: { value: masks[1] }, uFold: { value: foldTexture() }, uSkin: { value: skin }, uHair: { value: hair }, uBrowC: { value: brow }, uIris: { value: lin(look.eyes || '#3a2415') }, uLip: { value: lip }, uBeard: { value: new THREE.Vector4(b.len ? Math.max(0.93, b.dark || 0) : b.dark || 0, b.area || 0, b.len ? 1 : 0, 0) }, uFace: { value: new THREE.Vector4(look.brow ?? 1, look.scalp ?? HAIR[look.hair]?.scalp ?? 0.85, look.low ?? HAIR[look.hair]?.low ?? 0.7, 0) }, uTips: { value: lin(look.tips || look.hairColor || '#1c1410') }, uBeardC: { value: b.color ? lin(b.color) : brow.clone().lerp(hair, 0.4) }, uBand: { value: lin(look.band || '#f4f4f0') }, uExpr: { value: new THREE.Vector4() }, uSway: { value: new THREE.Vector3() }, uTime: { value: 0 }, uWet: { value: 0 }, uCloth: { value: new THREE.Vector2(1.0, 0.82) },
    uMark: { value: marks || blank() }, uNum: { value: tint(colors?.num, front ? 1 : 0) }, uEdge: { value: tint(colors?.edge, colors?.edge ? 1 : 0) }, uShortNum: { value: tint(colors?.shorts, colors ? 1 : 0) }, uBoot: { value: lin(look.boots || '#16181c') }, uBoot2: { value: lin(look.boots2 || contrastOf(look.boots || '#16181c')) } };
  if (withFolds) m.defines = { ...m.defines, FOLDS: 1 }; m.customProgramCacheKey = () => 'person' + (withFolds ? 1 : 0);
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + V_HEAD).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + V_BODY).replace('#include <project_vertex>', '#include <project_vertex>\n' + V_TUCK);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + F_HEAD).replace('#include <map_fragment>', F_COLOR).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', `if (gMat == 0) { vec3 q0 = dFdx(vRest), q1 = dFdy(vRest); vec3 tx = normalize(cross(vec3(0.0, 1.0, 0.0), vec3(vRest.x, 0.0, vRest.z + 0.012) + 1e-4)); vec3 vx = normalize(mat3(viewMatrix) * tx); normal = normalize(normal - gBump.x * normalize(cross(normal, vec3(0.0, 1.0, 0.0)) + 1e-4) * 0.75 - gBump.y * vec3(0.0, 1.0, 0.0) * 0.55); }
#ifdef USE_MAP
else if (gMat == 4 && gBump.x != 0.0) { vec3 e0 = dFdx(-vViewPosition), e1 = dFdy(-vViewPosition); vec2 d0 = dFdx(vMapUv), d1 = dFdy(vMapUv); vec3 hx = e0 * d1.y - e1 * d0.y; float hl = dot(hx, hx); if (hl > 0.0) normal = normalize(normal + hx * inversesqrt(hl) * gBump.x * 0.5); }
#endif`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
if (gScatter.r > 0.0) { float nl = dot(normal, directionalLights[0].direction); reflectedLight.directDiffuse += gScatter * directionalLights[0].color * (max(0.0, (nl + 0.45) / 1.45) - max(0.0, nl)) * 0.16; }
#endif`);
  };
  return m;
}

// ---------------------------------------------------------------- the visible player
export class Person {
  /** kitMap: shared shirt texture. o: { height, gloves, long, near: build the close-up model too } */
  constructor(kitMap, look, o = {}) {
    this.look = look; this.k = (o.height || 180) / 180; const shape = shapeOf(look), rest = restOf(shape.J); this.skel = new Skeleton(rest); this.lods = [o.near === false ? null : geometryOf(shape, look, { lod: 0, long: o.long, gloves: o.gloves }), null]; this.lods[1] = o.far === false ? this.lods[0] : geometryOf(shape, look, { lod: 1, long: o.long, gloves: o.gloves });
    this.material = personMaterial(kitMap, look, o); this.mesh = new THREE.SkinnedMesh(this.lods[1], this.material); this.mesh.add(this.skel.root); this.mesh.updateMatrixWorld(true); this.mesh.bind(new THREE.Skeleton(this.skel.bones, bindOf(shape.J, rest)), new THREE.Matrix4());
    this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = false; this.group = new THREE.Group(); this.group.add(this.mesh); this.group.scale.setScalar(this.k); this.u = this.material.userData.u; this.lod = 1;
  }
  set(x, y, z, heading, pose) { this.group.position.set(x, y, z); this.group.rotation.y = Math.PI / 2 - heading; this.skel.apply(pose); }
  setLod(l) { if (!this.lods[l]) l = 1; if (l !== this.lod) { this.lod = l; this.mesh.geometry = this.lods[l]; } }
  headPosition(out) { return this.skel.bones[4].getWorldPosition(out); }
  dispose() { new Set(this.lods).forEach(g => g?.dispose()); this.material.dispose(); this.mesh.skeleton.dispose(); }
}
