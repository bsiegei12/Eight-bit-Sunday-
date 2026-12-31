// math.js - small maths helpers and a seedable random generator shared by the whole game.

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp01((v - a) / (b - a));
export const smoothstep = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Frame-rate independent exponential approach. */
export const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
export const approach = (a, b, step) => (a < b ? Math.min(b, a + step) : Math.max(b, a - step));
export const wrapAngle = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
export const angleDiff = (from, to) => wrapAngle(to - from);
export const approachAngle = (a, b, step) => { const d = angleDiff(a, b); return Math.abs(d) <= step ? wrapAngle(b) : wrapAngle(a + Math.sign(d) * step); };
export const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

/** Distance from point p to segment ab in the ground plane, plus the parameter along the segment. */
export function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 1e-9 ? clamp01(((px - ax) * dx + (pz - az) * dz) / l2) : 0;
  return { d: Math.hypot(px - ax - dx * t, pz - az - dz * t), t };
}

/** Deterministic random numbers (mulberry32), so a match can be replayed from its seed in tests. */
export class RNG {
  constructor(seed = 1) { this.s = seed >>> 0; this.spare = null; }
  next() {
    this.s = (this.s + 0x6D2B79F5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + this.next() * (b - a); }
  int(a, b) { return Math.floor(a + this.next() * (b - a + 1)); }
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  /** Normal distribution, clipped at 3 sigma so a single freak sample cannot break a pass or shot. */
  gauss(sigma = 1) {
    let u = 0, v = 0;
    while (!u) u = this.next();
    while (!v) v = this.next();
    return clamp(Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v), -3, 3) * sigma;
  }
  weighted(items, weight) {
    let total = 0;
    for (const it of items) total += Math.max(0, weight(it));
    let r = this.next() * total;
    for (const it of items) { r -= Math.max(0, weight(it)); if (r <= 0) return it; }
    return items[items.length - 1];
  }
}

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
