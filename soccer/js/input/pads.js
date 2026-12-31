// pads.js - makes any gamepad look like the standard one. Knows the odd layouts browsers report, applies the player's
// own calibration and dead zones, and follows whichever controller was touched last.
import { store } from '../core/store.js';

export const XBOX = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Guide'];
export const PLAYSTATION = ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'PS'];
export const AXIS_NAMES = { lx: 'Left stick, right', ly: 'Left stick, down', rx: 'Right stick, right', ry: 'Right stick, down' };
const N = 17;

// Layouts reported without the "standard" mapping. b: raw button for each standard one, lt/rt: trigger axes, dpad: axes, pov: a hat axis.
const LAYOUTS = {
  xpad: { ax: [0, 1, 3, 4], lt: 2, rt: 5, dpad: [6, 7], b: [0, 1, 2, 3, 4, 5, -1, -1, 6, 7, 9, 10, -1, -1, -1, -1, 8] },
  sony: { ax: [0, 1, 3, 4], lt: 2, rt: 5, dpad: [6, 7], b: [0, 1, 3, 2, 4, 5, -1, -1, 8, 9, 11, 12, -1, -1, -1, -1, 10] },
  direct: { ax: [0, 1, 2, 5], pov: 9, b: [1, 2, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11, -1, -1, -1, -1, 12] },
  plain: { ax: [0, 1, 2, 3], b: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16] },
};
export const isSony = id => /054c|playstation|dualshock|dualsense|^wireless controller/i.test(id || '');
const isXbox = id => /045e|xbox|x-box|xinput/i.test(id || '');
export function layoutFor(g) {
  if (g.mapping === 'standard') return LAYOUTS.plain;
  if (isSony(g.id)) return g.axes.length >= 10 ? LAYOUTS.direct : g.axes.length >= 8 ? LAYOUTS.sony : LAYOUTS.plain;
  if (isXbox(g.id) && g.axes.length >= 8) return LAYOUTS.xpad;
  return g.axes.length >= 10 ? LAYOUTS.direct : g.axes.length >= 8 ? LAYOUTS.xpad : LAYOUTS.plain;
}
/** A short, readable name for a controller. */
export function padName(id) {
  if (/dualsense|0ce6|0df2/i.test(id)) return 'DualSense controller'; if (/dualshock|09cc|05c4/i.test(id) || isSony(id)) return 'PlayStation controller'; if (isXbox(id)) return 'Xbox controller';
  if (/057e|nintendo|pro controller|joy-?con/i.test(id)) return 'Nintendo controller'; const s = String(id).replace(/\(.*$/, '').replace(/^[0-9a-f]{4}-[0-9a-f]{4}-/i, '').trim(); return s && s.length < 32 ? s : 'Controller';
}

/** Radial dead zone: nothing inside `inner`, full at `outer`, a smooth ramp between. Direction is never changed. */
export function deadZone(x, y, inner, outer, out) {
  const m = Math.hypot(x, y); if (m <= inner) { out.x = 0; out.y = 0; out.m = 0; return out; }
  const k = Math.min(1, (m - inner) / Math.max(0.05, outer - inner)); out.x = x / m * k; out.y = y / m * k; out.m = k; return out;
}

/** One control read from a saved mapping: { b } a button, { a, from, to } an axis, { a, at } one position of a hat. */
function level(g, s) {
  if (!s) return 0; if (s.b !== undefined) { const b = g.buttons[s.b]; return b ? Math.max(b.value || 0, b.pressed ? 1 : 0) : 0; }
  const v = g.axes[s.a]; if (v === undefined) return 0; if (s.at !== undefined) return Math.abs(v - s.at) < 0.32 ? 1 : 0;
  return Math.max(0, Math.min(1, (v - s.from) / (s.to - s.from || 1)));
}

export class Pads {
  constructor() { this.info = new Map(); this.active = null; this.state = { lx: 0, ly: 0, rx: 0, ry: 0, lm: 0, rm: 0, raw: [0, 0, 0, 0], b: new Array(N).fill(0), id: '', sony: false }; this._d = { x: 0, y: 0, m: 0 }; }
  list() { try { return [...(navigator.getGamepads?.() || [])].filter(g => g && g.connected && (g.axes.length >= 2 || g.buttons.length >= 4)); } catch { return []; } }

  /** Raw stick and button values in standard order, before dead zones. */
  raw(g, out) {
    const cal = store.data.pads?.[g.id], map = cal?.map, S = out.raw;
    let seen = this.info.get(g.index); if (!seen || seen.id !== g.id) this.info.set(g.index, seen = { id: g.id, used: 0, moved: [], last: null });
    if (map) {
      ['lx', 'ly', 'rx', 'ry'].forEach((k, i) => { const s = map[k]; S[i] = s ? Math.max(-1, Math.min(1, ((g.axes[s.a] ?? 0) - s.from) / (s.to - s.from || 1))) : 0; });
      for (let i = 0; i < N; i++) out.b[i] = level(g, map[i]);
    } else {
      const L = layoutFor(g); for (let i = 0; i < 4; i++) S[i] = g.axes[L.ax[i]] || 0;
      for (let i = 0; i < N; i++) { const b = g.buttons[L.b[i]]; out.b[i] = b ? Math.max(b.value || 0, b.pressed ? 1 : 0) : 0; }
      for (const [t, i] of [[L.lt, 6], [L.rt, 7]]) if (t !== undefined) { const v = g.axes[t] || 0; if (v) seen.moved[t] = true; out.b[i] = seen.moved[t] ? (v + 1) / 2 : 0; }      // a trigger axis reads 0 until it is first touched
      if (L.dpad) { const x = g.axes[L.dpad[0]] || 0, y = g.axes[L.dpad[1]] || 0; if (x || y) { out.b[14] = +(x < -0.5); out.b[15] = +(x > 0.5); out.b[12] = +(y < -0.5); out.b[13] = +(y > 0.5); } }
      if (L.pov !== undefined && g.axes[L.pov] !== undefined && Math.abs(g.axes[L.pov]) <= 1.01 && (g.axes[L.pov] || seen.moved[L.pov])) { seen.moved[L.pov] = true; const s = Math.round((g.axes[L.pov] + 1) * 3.5) % 8; out.b[12] = +(s === 7 || s <= 1); out.b[15] = +(s >= 1 && s <= 3); out.b[13] = +(s >= 3 && s <= 5); out.b[14] = +(s >= 5 && s <= 7); }
    }
    const c = cal?.centre; if (c) for (let i = 0; i < 4; i++) S[i] -= c[i];
    const r = cal?.range; if (r) { S[0] /= r[0]; S[1] /= r[0]; S[2] /= r[1]; S[3] /= r[1]; }
    return seen;
  }

  /** Read every controller, choose the one last touched, and return its state (or null). */
  poll() {
    let best = null, t = -1; const now = performance.now();
    for (const g of this.list()) {
      const s = this.raw(g, this.state), R = this.state.raw, sum = this.state.b.map(v => (v > 0.4 ? 1 : 0)).join('') + (Math.hypot(R[0], R[1]) > 0.45 ? 'L' : '') + (Math.hypot(R[2], R[3]) > 0.45 ? 'R' : '');
      if (s.last === null) s.last = sum; else if (sum !== s.last) { s.last = sum; s.used = now; }
      if (s.used > t) { t = s.used; best = g; }
    }
    if (!best) { this.active = null; return null; }
    this.active = best; const S = store.settings, o = this.state, d = this._d; this.raw(best, o); o.id = best.id; o.sony = isSony(best.id); o.pad = best;
    deadZone(o.raw[0], -o.raw[1], S.deadL, S.outer, d); o.lx = d.x; o.ly = d.y; o.lm = d.m;
    deadZone(o.raw[2], -o.raw[3], S.deadR, S.outer, d); o.rx = d.x; o.ry = d.y; o.rm = d.m;
    return o;
  }

  // ------------------------------------------------------------------ calibration

  cal(id) { const P = store.data.pads ||= {}; return P[id] ||= {}; }
  forget(id) { if (store.data.pads) delete store.data.pads[id]; store.save(); }

  /** Watches a controller at rest: where the sticks sit and how much they wander. */
  restSampler(g) { const n = [0, 0, 0, 0], lo = [9, 9, 9, 9], hi = [-9, -9, -9, -9]; let c = 0; const o = { raw: [0, 0, 0, 0], b: new Array(N).fill(0) }, hold = store.data.pads?.[g.id]?.centre, id = g.id;
    if (hold) delete store.data.pads[id].centre;
    return { add: pad => { this.raw(pad, o); c++; for (let i = 0; i < 4; i++) { n[i] += o.raw[i]; lo[i] = Math.min(lo[i], o.raw[i]); hi[i] = Math.max(hi[i], o.raw[i]); } },
      done: () => { const centre = n.map(v => v / Math.max(1, c)), off = [0, 2].map(i => Math.hypot(centre[i], centre[i + 1])), shake = [0, 2].map(i => Math.hypot(hi[i] - lo[i], hi[i + 1] - lo[i + 1]) / 2);
        if (off.some(v => v > 0.45)) { if (hold) this.cal(id).centre = hold; return { ok: false }; }                                                       // somebody was holding a stick
        this.cal(id).centre = centre.map(v => +v.toFixed(4)); store.save(); return { ok: true, off, dead: shake.map(s => Math.min(0.35, Math.max(0.08, Math.round((s * 2 + 0.06) * 50) / 50))) }; } }; }
  /** Watches full circles of both sticks: how far each one really reaches. */
  rangeSampler(id) { const reach = [new Array(16).fill(0), new Array(16).fill(0)], o = { raw: [0, 0, 0, 0], b: new Array(N).fill(0) }, old = store.data.pads?.[id]?.range; if (old) delete store.data.pads[id].range;
    return { reach, add: pad => { this.raw(pad, o); for (const s of [0, 1]) { const x = o.raw[s * 2], y = o.raw[s * 2 + 1], m = Math.hypot(x, y); if (m > 0.4) { const k = Math.floor((Math.atan2(y, x) + Math.PI) / (Math.PI * 2) * 15.999); reach[s][k] = Math.max(reach[s][k], m); } } },
      covered: () => reach.map(r => r.filter(v => v > 0).length / 16),
      done: () => { const range = reach.map(r => { const v = r.filter(x => x > 0).sort((a, b) => a - b); return v.length < 12 ? 1 : Math.min(1.15, Math.max(0.55, v[Math.floor(v.length * 0.25)])); }); this.cal(id).range = range.map(v => +v.toFixed(3)); store.save(); return range; } }; }

  /** The mapping wizard: names every control in turn and remembers what moved. */
  mapper(g) {
    const id = g.id, steps = [...Object.entries(AXIS_NAMES).map(([k, name]) => ({ k, name, stick: true })), ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 13, 14, 15].map(k => ({ k, name: (isSony(id) ? PLAYSTATION : XBOX)[k] }))];
    const map = {}; let i = 0, rest = [...g.axes], wait = true, seen = 0;
    const next = () => { i++; wait = true; };
    return { steps, get i() { return i; }, get step() { return steps[i]; }, get waiting() { return wait; }, skip: next,
      add: pad => {
        const s = steps[i]; if (!s) return; const quiet = !pad.buttons.some(b => b.pressed) && pad.axes.every((v, k) => Math.abs(v - rest[k]) < 0.25);
        if (wait) { if (quiet) { if (++seen > 6) { wait = false; seen = 0; rest = [...pad.axes]; } } else seen = 0; return; }
        const b = pad.buttons.findIndex(x => x.pressed); let a = -1, d = 0; pad.axes.forEach((v, k) => { const q = Math.abs(v - rest[k]); if (q > 0.6 && q > d) { d = q; a = k; } });
        if (s.stick) { if (a < 0) return; const v = pad.axes[a]; map[s.k] = { a, from: +rest[a].toFixed(3), to: v > rest[a] ? 1 : -1 }; next(); return; }
        if (a >= 0 && Math.abs(rest[a]) > 1.05) { map[s.k] = { a, at: +pad.axes[a].toFixed(3) }; next(); } else if (b >= 0) { map[s.k] = { b }; next(); } else if (a >= 0) { map[s.k] = { a, from: +rest[a].toFixed(3), to: pad.axes[a] > rest[a] ? 1 : -1 }; next(); }
      },
      done: () => { const c = this.cal(id); c.map = map; delete c.centre; delete c.range; store.save(); } };
  }
}
