// hair.js - hair, long beards and headbands, grown on each player's own skull.
// The scalp is sampled once in polar coordinates round the crown; a style is a set of lengths on that sheet plus
// optional extras such as a bun or braids. Short and curly hair is drawn as thin shells the shader thins out.
import { clamp, clamp01, lerp, smoothstep } from '../core/math.js';

const TAU = Math.PI * 2, NT = 44, NP = 56, TMAX = 2.75, TILT = 0.42;
const AX = [0, Math.cos(TILT), -Math.sin(TILT)], FW = [0, Math.sin(TILT), Math.cos(TILT)];   // the crown axis leans back
const DIR = (() => { const d = new Float32Array(NT * NP * 3); for (let j = 0; j < NT; j++) for (let i = 0; i < NP; i++) { const t = j / (NT - 1) * TMAX, f = i / NP * TAU, s = Math.sin(t), c = Math.cos(t), o = (j * NP + i) * 3; d[o] = s * Math.sin(f); d[o + 1] = c * AX[1] + s * Math.cos(f) * FW[1]; d[o + 2] = c * AX[2] + s * Math.cos(f) * FW[2]; } return d; })();

/** Shoot rays from inside the skull and remember where they leave it: the point, the same point on the average head, and the normal. */
function scalpOf(shape, a) {
  const ey = shape.J[20], C = [0, ey[1] + 0.028, ey[2] - 0.094], n = NT * NP, dist = new Float32Array(n).fill(9), at = new Float32Array(n * 9), hp = a.parts.head, T = a.idx[0], P = shape.P, B = a.pos, N = shape.N, polar = [];
  for (let v = hp.v[0]; v < hp.v[0] + hp.v[1]; v++) { const x = P[v * 3] - C[0], y = P[v * 3 + 1] - C[1], z = P[v * 3 + 2] - C[2], c = y * AX[1] + z * AX[2], f = y * FW[1] + z * FW[2]; polar[v] = [Math.atan2(Math.hypot(f, x), c), Math.atan2(x, f)]; }
  for (let k = hp.i0[0]; k < hp.i0[0] + hp.i0[1]; k += 3) {
    const i0 = T[k], i1 = T[k + 1], i2 = T[k + 2], A = polar[i0], Q = polar[i1], R = polar[i2]; if (Math.min(A[0], Q[0], R[0]) > TMAX) continue;
    const wrap = v => { while (v > Math.PI) v -= TAU; while (v < -Math.PI) v += TAU; return v; }, f1 = wrap(Q[1] - A[1]), f2 = wrap(R[1] - A[1]); let lo = Math.min(0, f1, f2), hi = Math.max(0, f1, f2), t0 = Math.min(A[0], Q[0], R[0]), t1 = Math.max(A[0], Q[0], R[0]); if (hi - lo > 2.6) { lo = 0; hi = TAU; t0 = 0; }
    const a0 = i0 * 3, a1 = i1 * 3, a2 = i2 * 3, e1 = [P[a1] - P[a0], P[a1 + 1] - P[a0 + 1], P[a1 + 2] - P[a0 + 2]], e2 = [P[a2] - P[a0], P[a2 + 1] - P[a0 + 1], P[a2 + 2] - P[a0 + 2]], s = [C[0] - P[a0], C[1] - P[a0 + 1], C[2] - P[a0 + 2]], q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], tn = e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2];
    for (let j = Math.max(0, Math.floor(t0 / TMAX * (NT - 1)) - 1), je = Math.min(NT - 1, Math.ceil(t1 / TMAX * (NT - 1)) + 1); j <= je; j++) for (let ii = Math.floor((A[1] + lo) / TAU * NP) - 1, ie = Math.ceil((A[1] + hi) / TAU * NP) + 1; ii <= ie; ii++) {
      const i = ((ii % NP) + NP) % NP, c = j * NP + i, d0 = DIR[c * 3], d1 = DIR[c * 3 + 1], d2 = DIR[c * 3 + 2], px = d1 * e2[2] - d2 * e2[1], py = d2 * e2[0] - d0 * e2[2], pz = d0 * e2[1] - d1 * e2[0], det = e1[0] * px + e1[1] * py + e1[2] * pz; if (Math.abs(det) < 1e-12) continue;
      const u = (s[0] * px + s[1] * py + s[2] * pz) / det, v = (d0 * q[0] + d1 * q[1] + d2 * q[2]) / det, t = tn / det; if (u < -1e-3 || v < -1e-3 || u + v > 1.002 || t < 0.03 || t >= dist[c]) continue; const w = 1 - u - v; dist[c] = t;
      for (let m = 0; m < 3; m++) { at[c * 9 + m] = w * P[a0 + m] + u * P[a1 + m] + v * P[a2 + m]; at[c * 9 + 3 + m] = w * B[a0 + m] + u * B[a1 + m] + v * B[a2 + m]; at[c * 9 + 6 + m] = w * N[a0 + m] + u * N[a1 + m] + v * N[a2 + m]; }
    }
  }
  for (let j = 1; j < NT; j++) for (let i = 0; i < NP; i++) { const c = j * NP + i; if (dist[c] > 5) for (let m = 0; m < 9; m++) at[c * 9 + m] = at[(c - NP) * 9 + m]; }
  return { C, at, get(t, f, out) { const y = clamp(t / TMAX, 0, 1) * (NT - 1), j = Math.min(NT - 2, Math.floor(y)), v = y - j, x = ((f / TAU % 1) + 1) % 1 * NP, i = Math.floor(x), u = x - i, i1 = (i + 1) % NP; for (let m = 0; m < 9; m++) out[m] = lerp(lerp(at[(j * NP + i % NP) * 9 + m], at[(j * NP + i1) * 9 + m], u), lerp(at[((j + 1) * NP + i % NP) * 9 + m], at[((j + 1) * NP + i1) * 9 + m], u), v); return out; } };
}

// ---------------------------------------------------------------- the hairline, on the average head
const EY = 1.70906, AZ = [0, 18, 34, 46, 55, 63, 71, 78, 86, 92, 98, 106, 118, 135, 150, 180], LINE = [0.077, 0.078, 0.075, 0.064, 0.046, 0.022, 0.012, 0.013, 0.013, 0.006, -0.012, -0.034, -0.052, -0.062, -0.066, -0.066];
const interp = (X, Y, v) => { if (v <= X[0]) return Y[0]; for (let i = 1; i < X.length; i++) if (v <= X[i]) return lerp(Y[i - 1], Y[i], (v - X[i - 1]) / (X[i] - X[i - 1])); return Y[Y.length - 1]; };
const azOf = b => Math.atan2(Math.abs(b[0]), b[2] - 0.035) * 180 / Math.PI;
function lineAt(az, s) {
  let y = interp(AZ, LINE, az); const l = s.line || {};
  y += (l.up || 0) * smoothstep(70, 30, az) + (l.temple || 0) * Math.exp(-(((az - 38) / 14) ** 2)) + (l.nape || 0) * smoothstep(110, 140, az);
  if (l.side !== undefined) y = Math.max(y, l.side * smoothstep(48, 66, az) + (1 - smoothstep(48, 66, az)) * -1);                // hair only above this height on the sides and back
  return EY + y;
}

// ---------------------------------------------------------------- styles
// Lengths in metres: top (crown), front (fringe), side, back. mode: shell short straight | curl | strand | cap. line: see lineAt.
const st = o => ({ mode: 'shell', top: 0.01, front: 0.01, side: 0.004, back: 0.005, layers: 5, scalp: 0.85, low: 0.7, edge: 0.25, lean: [0, 0, 0], ...o });
export const HAIR = {
  bald: st({ mode: 'none', scalp: 0.05, low: 0.05, name: 'Bald' }),
  shaved: st({ mode: 'none', scalp: 0.42, low: 0.34, name: 'Shaved' }),
  buzz: st({ top: 0.004, front: 0.0035, side: 0.0025, back: 0.0025, layers: 3, scalp: 0.8, low: 0.62, name: 'Buzz cut' }),
  fade: st({ top: 0.008, front: 0.007, side: 0.003, back: 0.003, layers: 4, low: 0.16, line: { side: 0.052 }, name: 'Skin fade' }),
  crop: st({ mode: 'strand', top: 0.017, front: 0.014, side: 0.0045, back: 0.005, layers: 4, low: 0.42, line: { side: 0.03 }, lean: [0, -0.2, 0.5], name: 'Textured crop' }),
  short: st({ mode: 'strand', top: 0.02, front: 0.017, side: 0.009, back: 0.009, layers: 4, lean: [0.15, 0, 0.1], name: 'Short' }),
  classic: st({ mode: 'strand', top: 0.026, front: 0.028, side: 0.01, back: 0.011, layers: 4, part: 0.9, lean: [-0.5, 0, -0.2], name: 'Side parting' }),
  quiff: st({ mode: 'strand', top: 0.03, front: 0.046, side: 0.006, back: 0.007, layers: 4, low: 0.45, line: { side: 0.028 }, lean: [0, 0.2, -0.65], edge: 0.5, name: 'Quiff' }),
  pomp: st({ mode: 'strand', top: 0.034, front: 0.056, side: 0.004, back: 0.004, layers: 4, low: 0.2, line: { side: 0.052 }, lean: [0.1, 0.1, -0.7], edge: 0.55, name: 'Pompadour fade' }),
  slick: st({ mode: 'strand', top: 0.016, front: 0.02, side: 0.008, back: 0.012, layers: 3, lean: [0, 0, -0.9], edge: 0.35, name: 'Slicked back' }),
  spiky: st({ mode: 'strand', top: 0.034, front: 0.036, side: 0.007, back: 0.008, layers: 5, spikes: 1, lean: [0, 0.3, 0], edge: 0.45, name: 'Spiky' }),
  fringe: st({ mode: 'strand', top: 0.024, front: 0.024, side: 0.012, back: 0.013, layers: 4, line: { up: -0.016 }, lean: [0.1, -0.5, 0.7], edge: 0.55, name: 'Fringe' }),
  curtains: st({ mode: 'strand', top: 0.026, front: 0.034, side: 0.017, back: 0.016, layers: 4, part: 0, line: { up: -0.004, temple: -0.02 }, lean: [0, -0.1, 0.1], edge: 0.6, name: 'Curtains' }),
  mid: st({ mode: 'strand', top: 0.028, front: 0.03, side: 0.022, back: 0.026, layers: 4, line: { nape: -0.02 }, wave: 0.14, lean: [0.1, 0, -0.35], edge: 0.6, drop: 0.035, name: 'Medium' }),
  long: st({ mode: 'strand', top: 0.018, front: 0.02, side: 0.022, back: 0.026, layers: 3, part: 0, wave: 0.12, lean: [0, 0, -0.35], edge: 0.7, drop: 0.19, name: 'Shoulder length' }),
  mullet: st({ mode: 'strand', top: 0.024, front: 0.02, side: 0.006, back: 0.02, layers: 4, wave: 0.1, lean: [0, 0, 0.1], edge: 0.6, drop: 0.075, dropFrom: 118, name: 'Mullet' }),
  tied: st({ mode: 'strand', top: 0.009, front: 0.01, side: 0.007, back: 0.009, layers: 2, lean: [0, 0, -0.6], extra: 'bun', name: 'Tied back' }),
  pony: st({ mode: 'strand', top: 0.01, front: 0.011, side: 0.007, back: 0.009, layers: 2, lean: [0, 0, -0.6], extra: 'pony', name: 'Ponytail' }),
  topknot: st({ mode: 'strand', top: 0.01, front: 0.01, side: 0.003, back: 0.003, layers: 2, low: 0.2, line: { side: 0.045 }, lean: [0, 0, -0.6], extra: 'knot', name: 'Top knot' }),
  curlTop: st({ mode: 'curl', top: 0.034, front: 0.034, side: 0.006, back: 0.006, layers: 8, low: 0.2, line: { side: 0.048 }, edge: 0.65, name: 'Curly top fade' }),
  curls: st({ mode: 'curl', top: 0.034, front: 0.03, side: 0.02, back: 0.024, layers: 8, edge: 0.65, name: 'Curly' }),
  bigCurls: st({ mode: 'curl', top: 0.058, front: 0.05, side: 0.044, back: 0.05, layers: 10, edge: 0.75, coarse: 1, name: 'Big curls' }),
  afro: st({ mode: 'curl', top: 0.04, front: 0.035, side: 0.03, back: 0.034, layers: 8, edge: 0.75, fine: 1, name: 'Afro' }),
  afroBig: st({ mode: 'curl', top: 0.078, front: 0.066, side: 0.064, back: 0.07, layers: 11, edge: 0.85, fine: 1, name: 'Big afro' }),
  flat: st({ mode: 'curl', top: 0.026, front: 0.03, side: 0.004, back: 0.004, layers: 7, low: 0.18, line: { side: 0.055 }, edge: 0.8, fine: 1, name: 'High-top fade' }),
  waves: st({ top: 0.005, front: 0.0045, side: 0.003, back: 0.003, layers: 3, scalp: 0.92, low: 0.3, name: 'Waves' }),
  twists: st({ mode: 'none', scalp: 0.8, low: 0.2, tubes: { len: 0.036, r: 0.0055, n: 58, stand: 0.75, side: 0.045 }, name: 'Twists' }),
  dreads: st({ mode: 'none', scalp: 0.85, low: 0.5, tubes: { len: 0.13, r: 0.0058, n: 62, stand: 0.25 }, name: 'Dreadlocks' }),
  dreadsUp: st({ mode: 'none', scalp: 0.85, low: 0.2, tubes: { len: 0.085, r: 0.0056, n: 52, stand: 0.45, side: 0.045 }, name: 'High dreadlocks' }),
  rows: st({ mode: 'cap', top: 0.006, front: 0.006, side: 0.005, back: 0.006, rows: 1, scalp: 0.45, low: 0.4, name: 'Cornrows' }),
  braids: st({ mode: 'cap', top: 0.006, front: 0.006, side: 0.005, back: 0.006, rows: 1, scalp: 0.45, low: 0.4, extra: 'braids', name: 'Braids' }),
  mohawk: st({ mode: 'strand', top: 0.036, front: 0.036, side: 0.002, back: 0.03, layers: 5, strip: 0.026, scalp: 0.5, low: 0.12, edge: 0.6, lean: [0, 0.3, -0.1], name: 'Mohawk' }),
  thinning: st({ top: 0.004, front: 0.003, side: 0.007, back: 0.007, layers: 4, scalp: 0.28, low: 0.75, line: { up: 0.022, temple: 0.03 }, thin: 1, name: 'Thinning' }),
};

class Sheet {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.ao = []; this.kind = []; this.sway = []; this.idx = []; }
  get n() { return this.kind.length; }
  /** A grid of points; normals come from the grid itself. wrap: the last column repeats the first. */
  grid(pts, rows, cols, kind, ao, { sway = null, wrap = true, uvAt = null } = {}) {
    const o = this.n, g = (j, i) => pts[j * cols + i];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const l = i ? g(j, i - 1) : wrap ? g(j, cols - 2) : g(j, 0), r = i < cols - 1 ? g(j, i + 1) : wrap ? g(j, 1) : g(j, i), u = g(Math.max(0, j - 1), i), d = g(Math.min(rows - 1, j + 1), i), p = g(j, i);
      const ax = r[0] - l[0], ay = r[1] - l[1], az = r[2] - l[2], bx = d[0] - u[0], by = d[1] - u[1], bz = d[2] - u[2]; let nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax, m = Math.hypot(nx, ny, nz);
      if (m < 1e-9 && p.n) { nx = p.n[0]; ny = p.n[1]; nz = p.n[2]; m = 1; } m = m || 1; this.pos.push(p[0], p[1], p[2]); this.nor.push(nx / m, ny / m, nz / m); const q = uvAt ? uvAt(j, i) : [i / (cols - 1), j / (rows - 1)]; this.uv.push(q[0], q[1]); this.ao.push(typeof ao === 'function' ? ao(j, i) : ao); this.kind.push(kind); this.sway.push(sway ? sway(j, i) : 0);
    }
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) { const a = o + j * cols + i, b = a + 1, c = a + cols, d = c + 1; this.idx.push(a, c, b, b, c, d); }
  }
  /** A tube through points with radii; used for buns, tails, braids and locks. */
  tube(path, radii, seg, kind, ao, { sway = null, flat = 1 } = {}) {
    const pts = [], cols = seg + 1; let up = [0, 0, 1];
    path.forEach((p, k) => {
      const q = path[Math.min(k + 1, path.length - 1)], r = path[Math.max(k - 1, 0)], t = norm([q[0] - r[0], q[1] - r[1], q[2] - r[2]]); let x = cross(up, t); if (Math.hypot(...x) < 0.05) x = cross([1, 0, 0], t); x = norm(x); const y = cross(t, x); up = y;
      for (let i = 0; i <= seg; i++) { const a = i / seg * TAU, c = Math.cos(a) * radii[k], s = Math.sin(a) * radii[k] * flat; pts.push([p[0] + x[0] * c + y[0] * s, p[1] + x[1] * c + y[1] * s, p[2] + x[2] * c + y[2] * s]); }
    });
    this.grid(pts, path.length, cols, kind, ao, { sway });
  }
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = v => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
/** Smooth noise that wraps round the head: gives hair clumps instead of a helmet. */
const hash = (x, y, s) => { const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return n - Math.floor(n); };
const lumps = (x, y, wrapX, s) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), h = (p, q) => hash(((p % wrapX) + wrapX) % wrapX, q, s); return lerp(lerp(h(i, j), h(i + 1, j), a), lerp(h(i, j + 1), h(i + 1, j + 1), a), b); };
const rnd = s => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);

/** How far to draw the scalp in under the hair (metres), for a point on the average head. The hair sheet is coarser than the skull, so without this the skull shows through it. */
export function tuck(id, x, y, z) {
  const s = HAIR[id] || HAIR.short; if (s.mode === 'none') return 0; const b = [x, y, z], az = azOf(b); return 0.0045 * smoothstep(0.004, 0.022, y - lineAt(az, s)) * Math.max(smoothstep(EY + 0.03, EY + 0.045, y), smoothstep(116, 126, az));
}
/** Everything on the head that is not skin, as plain arrays, or null. kind: see the shader in people.js. */
export function hairMesh(shape, look, lod, a, masks) {
  const s = HAIR[look.hair] || HAIR.short, sheet = new Sheet(), S = scalpOf(shape, a), far = lod > 0, U = far ? 18 : 52, V = far ? 6 : 13, tmp = new Float32Array(9), sd = (look.seed || 7) % 997, seed = rnd((look.seed || 7) >>> 0);
  const ey = shape.J[20][1], end = new Float32Array(U + 1), len = look.len ?? 1;
  // Where does hair stop along each ray from the crown?
  for (let i = 0; i <= U; i++) { const f = i / U * TAU; let t = 0.12; for (; t < TMAX - 0.06; t += 0.035) { S.get(t, f, tmp); const b = tmp.subarray(3, 6); if (b[1] < lineAt(azOf(b), s) + (lumps(f / TAU * 40, 1, 40, sd) - 0.5) * 0.005) break; } end[i] = Math.max(0.16, t - 0.018); }
  if (!far) for (let k = 0; k < 2; k++) { const e = end.slice(); for (let i = 0; i <= U; i++) end[i] = (e[(i + U - 1) % U] + 2 * e[i % U] + e[(i + 1) % U]) / 4; }
  const zone = b => { const az = azOf(b), up = smoothstep(EY + 0.045, EY + 0.1, b[1]), fr = smoothstep(0.055, 0.115, b[2]) * smoothstep(80, 40, az), bk = smoothstep(96, 136, az); return { up, fr, bk, az }; };
  const lengthAt = (b, q) => {
    const z = zone(b), low = lerp(s.side, s.back, z.bk), high = lerp(s.top, s.front, z.fr); let l = lerp(low, high, z.up);
    if (s.strip) l = lerp(0.0015, z.up > 0.02 || z.bk > 0.4 ? Math.max(s.top, s.back) : l, smoothstep(s.strip + 0.014, s.strip, Math.abs(b[0])));
    if (s.thin) l *= lerp(1, 0.55 + 0.45 * (1 - z.up), 1);
    return l * len * lerp(1, s.edge, smoothstep(0.72, 1, q));
  };
  const lean = s.lean, rows = V + 1, cols = U + 1, base = [], tip = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const q = (j / V) ** 0.92, f = i / U * TAU, t = Math.max(0.004, end[i] * q); S.get(t, f, tmp); const p = [tmp[0], tmp[1], tmp[2]], b = [tmp[3], tmp[4], tmp[5]], n = norm([tmp[6], tmp[7], tmp[8]]), z = zone(b); let l = lengthAt(b, q);
    if (s.mode === 'strand') l *= 0.80 + 0.40 * lumps(f / TAU * 17, q * 3.2 + f * 0.4, 17, sd); else if (s.mode === 'curl') l *= 0.84 + 0.32 * lumps(f / TAU * 13, q * 5, 13, sd);
    if (s.wave) l *= 1 + s.wave * Math.sin(f * 7 + q * 6) * z.up + s.wave * 0.6 * Math.sin(f * 13 + q * 11);
    if (s.spikes) l *= 0.62 + 0.55 * Math.abs(Math.sin(f * 9 + Math.sin(q * 9) * 2)) * (0.6 + 0.4 * Math.sin(q * 22));
    if (s.rows) l *= 0.35 + 0.75 * Math.abs(Math.sin(b[0] * 235 + (b[2] < 0 ? 0 : 0)));
    let dx = lean[0], dy = lean[1], dz = lean[2]; if (s.part !== undefined) { const side = Math.sign(b[0] - 0.034 * s.part) || 1, gap = smoothstep(0, 0.014, Math.abs(b[0] - 0.034 * s.part)); dx = side * 0.55; l *= lerp(0.4, 1, gap) * (s.part && side < 0 ? 1 : s.part ? 0.8 : 1); }
    const g = z.up * l * 0.9, d = [n[0] * l + dx * g, n[1] * l + dy * g, n[2] * l + dz * g]; p.n = n; base.push(p); tip.push(d);
  }
  const at = (k, tuck = 0) => base.map((p, i) => { const d = tip[i], j = Math.floor(i / cols), e = j === V ? tuck : 0, q = [p[0] + d[0] * k - p.n[0] * e, p[1] + d[1] * k - p.n[1] * e, p[2] + d[2] * k - p.n[2] * e]; q.n = p.n; return q; });
  const shade = k => (j, i) => { const z = base[j * cols + i]; return lerp(0.55, 1, k) * lerp(1, 0.8, smoothstep(ey + 0.02, ey - 0.05, z[1])); };
  if (s.mode !== 'none') {
    if (far) sheet.grid(at(0.8, 0.002), rows, cols, 0, shade(0.9));
    else if (s.mode === 'cap') sheet.grid(at(1, 0.002), rows, cols, s.rows ? 0.4 : 0, shade(0.9));
    else {
      const K = s.layers, strand = s.mode === 'strand', first = strand ? 0.5 : 0; sheet.grid(at(strand ? first : 0.08, 0.0015), rows, cols, strand ? 0.1 : 0.2, shade(0.3));
      for (let k = 1; k <= K; k++) { const h = first + (1 - first) * k / K, fr = Math.min(0.97, k / K * 0.94); sheet.grid(at(h, strand ? 0.0015 : 0), rows, cols, (strand ? 1 : s.mode === 'curl' ? (s.fine ? 4 : s.coarse ? 5 : 3) : 2) + fr, shade(0.3 + 0.7 * k / K)); }
    }
  }
  const skull = (az, y) => { let bt = 0, best = 9; const f = az; for (let t = 0.3; t < TMAX; t += 0.04) { S.get(t, f, tmp); const e = Math.abs(tmp[4] - y); if (e < best) { best = e; bt = t; } } S.get(bt, f, tmp); return { p: [tmp[0], tmp[1], tmp[2]], n: norm([tmp[6], tmp[7], tmp[8]]) }; };
  // Hair that hangs past the hairline: curtains that start high under the top layer and fall round the neck.
  if (s.drop && !(far && s.drop < 0.05)) {
    const from = s.dropFrom ?? 74, L = s.drop * len, R = far ? 4 : 9, C2 = far ? 13 : 41, half = Math.PI - from * Math.PI / 180;
    for (let layer = 0; layer < (far ? 1 : 4); layer++) {
      const pts = []; for (let r = 0; r <= R; r++) for (let c = 0; c < C2; c++) {
        const w = c / (C2 - 1) * 2 - 1, az = Math.PI + w * half, q = r / R, k = skull(az, lerp(EY + 0.044, EY + 0.03, Math.abs(w))), n = norm([k.n[0], 0, k.n[2]]), out = 0.007 + layer * 0.0055 + 0.004 * (lumps(c * 0.45, layer, 99, sd) - 0.5), fall = L + k.p[1] - ey + 0.052, y = k.p[1] + 0.012 - q * fall * (0.93 + 0.12 * lumps(c * 0.6, layer * 3, 99, sd));
        const below = clamp01((ey - 0.045 - y) / 0.05), nk = lerp(0, -0.016, below * (1 - smoothstep(0.10, 0.2, ey - 0.045 - y))), wv = (s.wave || 0) * 0.05 * Math.sin(q * 9 + c * 0.5) * q, p = [k.p[0] + n[0] * (out + nk + wv) * (1 - 0.1 * below), y, k.p[2] + n[2] * (out + nk + wv) - below * 0.004]; p.n = n; pts.push(p);
      }
      sheet.grid(pts, R + 1, C2, far ? 0 : layer ? 1 + layer * 0.24 : 0.1, j => lerp(0.62, 0.95, (j / R + layer / 4) / 2), { wrap: false, sway: j => (j / R) ** 1.6 * Math.min(1, L * 6), uvAt: (j, i) => [0.2 + i / (C2 - 1) * 0.6, 0.3 + 0.7 * j / R] });
    }
  }
  const seg = far ? 5 : 9;
  if (s.extra === 'bun' || s.extra === 'knot') {
    const k = s.extra === 'knot' ? skull(Math.PI, EY + 0.098) : skull(Math.PI, EY + 0.052), r = (s.extra === 'knot' ? 0.024 : 0.028) * len, c = [0, k.p[1] + k.n[1] * 0.004, k.p[2] + k.n[2] * 0.004], u = k.n, P = f => [c[0], c[1] + u[1] * f, c[2] + u[2] * f];
    sheet.tube([P(-0.006), P(0.004), P(0.012), P(0.026), P(0.04), P(0.05), P(0.054)], [r * 0.5, r * 0.55, r * 0.95, r * 1.1, r * 0.95, r * 0.5, 0.001], seg + 3, far ? 0 : 0.6, 0.85); if (!far) sheet.tube([P(0.001), P(0.004), P(0.007)], [r * 0.62, r * 0.7, r * 0.62], 10, 7, 0.9);
  }
  if (s.extra === 'pony') {
    const k = skull(Math.PI, EY + 0.05), c = k.p, L = 0.16 * len, path = [], rr = []; for (let i = 0; i <= 8; i++) { const q = i / 8; path.push([0, c[1] + k.n[1] * 0.004 + 0.018 * Math.sin(Math.min(1, q * 3) * 1.6) - L * q ** 1.3, c[2] - 0.004 - 0.045 * Math.sin(Math.min(1, q * 2.2) * 1.57) + 0.012 * q]); rr.push([0.011, 0.013, 0.02, 0.024, 0.024, 0.022, 0.018, 0.011, 0.002][i]); }
    sheet.tube(path, rr, seg, far ? 0 : 0.6, 0.85, { sway: j => (j / 8) ** 1.4 }); if (!far) sheet.tube([path[0], [0, path[0][1] + 0.003, path[0][2] - 0.007]], [0.0145, 0.0145], 9, 7, 0.9);
  }
  const lock = (p, n, L, r, stand, k) => {                                                          // one twist or lock: out of the scalp, then falling
    const path = [], R = far ? 3 : L > 0.06 ? 6 : 4, out = Math.min(0.02, L * 0.6), j1 = (seed() - 0.5) * 0.5, j2 = (seed() - 0.5) * 0.5; for (let i = 0; i <= R; i++) { const q = i / R, up = stand; path.push([p[0] + n[0] * (out + L * up * 0.7) * Math.sin(q * 1.4) + j1 * L * q * 0.5, p[1] + n[1] * L * up * q + 0.012 * Math.sin(q * 2.6) * (1 - up) - L * (1 - up) * q ** 1.4, p[2] + n[2] * (out + L * up * 0.7) * Math.sin(q * 1.4) + j2 * L * q * 0.5]); }
    sheet.tube(path, path.map((_, i) => r * (i === path.length - 1 ? 0.45 : 1)), far ? 3 : 5, k, 0.86, { sway: j => (j / R) ** 1.5 * Math.min(1, L * 7) });
  };
  if (s.tubes) {
    const t = s.tubes, n = far ? Math.round(t.n * 0.45) : t.n; for (let i = 0; i < n; i++) { const f = i * 2.39996, q = Math.sqrt((i + 0.6) / n), e = end[Math.round(((f / TAU) % 1) * U)]; let th = e * q * 0.97; S.get(th, f, tmp); if (t.side !== undefined) { let g = 0; while (tmp[4] < EY + t.side && g++ < 20) { th *= 0.93; S.get(th, f, tmp); } } const front = tmp[5] > 0.09; lock([tmp[0], tmp[1], tmp[2]], norm([tmp[6], tmp[7], tmp[8]]), t.len * len * (0.8 + seed() * 0.35) * (front && t.stand < 0.4 ? 0.62 : 1), t.r * (far ? 1.45 : 1), t.stand, 8); }
  }
  if (s.extra === 'braids') { const n = far ? 5 : 11; for (let i = 0; i < n; i++) { const f = Math.PI + (i / (n - 1) - 0.5) * 2.2, k = skull(f, lineAt(180, s) + 0.012); lock(k.p, k.n, 0.14 * len * (0.85 + seed() * 0.3), 0.006 * (far ? 1.4 : 1), 0.12, 8); } }
  if (look.band) {                                                                                // a sports headband
    const n = far ? 14 : 36, pts = [], R = 3; for (let r = 0; r <= R; r++) for (let i = 0; i <= n; i++) { const f = i / n * TAU, y = lerp(EY + 0.076, EY + 0.034, (1 - Math.cos(f)) / 2), k = skull(f, y), w = (r / R - 0.5) * 0.024, g = lengthAt([k.p[0], y, k.p[2]], 0.5) * 0.55 + (r === 0 || r === R ? 0.002 : 0.0046); const p = [k.p[0] + k.n[0] * g, k.p[1] - w, k.p[2] + k.n[2] * g]; p.n = k.n; pts.push(p); }
    sheet.grid(pts, R + 1, n + 1, 7, 0.95);
  }
  const bl = look.beard?.len || 0; if (bl > 0 && !far && masks) beard(sheet, shape, look, a, masks, bl);
  if (!sheet.n) return null;
  return { n: sheet.n, pos: sheet.pos, nor: sheet.nor, uv: sheet.uv, ao: sheet.ao, kind: sheet.kind, sway: sheet.sway, idx: sheet.idx };
}

/** Thin shells over the painted beard so long beards stand away from the face. */
function beard(sheet, shape, look, a, masks, len) {
  const h = a.parts.head, T = a.idx[0], W = new Map(), tri = [], area = look.beard.area || 0;
  const val = v => { if (!W.has(v)) { const x = Math.min(511, a.uv[v * 2] / 65535 * 512 | 0), y = Math.min(1023, (1 - a.uv[v * 2 + 1] / 65535) * 1024 | 0), b = a.pos.subarray(v * 3, v * 3 + 3); let m = masks.beard[y * 512 + x] / 255; m = smoothstep(0.3, 0.7, m); if (area === 1 || area === 3) m *= smoothstep(0.036, 0.024, Math.abs(b[0])); if (area === 2) m *= smoothstep(1.63, 1.6374, b[1]); if (area === 3) m *= smoothstep(1.6374, 1.63, b[1]); W.set(v, m * (0.55 + 0.75 * smoothstep(1.64, 1.59, b[1]))); } return W.get(v); };
  for (let k = h.i0[0]; k < h.i0[0] + h.i0[1]; k += 3) if (val(T[k]) + val(T[k + 1]) + val(T[k + 2]) > 0.5) tri.push(T[k], T[k + 1], T[k + 2]);
  const vs = [...new Set(tri)], map = new Map(vs.map((v, i) => [v, i])), K = len > 0.006 ? 5 : 3;
  for (let k = 1; k <= K; k++) { const o = sheet.n, f = k / K; for (const v of vs) { const w = val(v) * len * f; for (let c = 0; c < 3; c++) { sheet.pos.push(shape.P[v * 3 + c] + shape.N[v * 3 + c] * w - (c === 1 ? w * 0.35 : 0)); sheet.nor.push(shape.N[v * 3 + c]); } sheet.uv.push(a.uv[v * 2] / 65535, a.uv[v * 2 + 1] / 65535); sheet.ao.push(0.55 + 0.45 * f); sheet.kind.push(6 + Math.min(0.9, f * 0.9 + (1 - clamp01(val(v))) * 0.3)); sheet.sway.push(0); } for (const t of tri) sheet.idx.push(o + map.get(t)); }
}
