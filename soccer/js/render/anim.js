// anim.js - decides the pose of every player each frame. Locomotion comes from sampled gait curves whose stride is
// measured from the legs themselves, so feet do not skate; actions (kicks, tackles, dives) are keyframed clips
// timed from the simulation's own strike times; a final IK pass puts the boot on the ball.
import * as THREE from '../../vendor/three.module.min.js';
import { D, NDOF, makePose, mirrorPose, blendPose, legFK, legIK, lowestSole, clearFeet, makeLeg, LEG, armIK, chestFK, makeChest } from './rig.js';
import { clamp, clamp01, lerp, smoothstep, angleDiff, wrapAngle, damp } from '../core/math.js';
import { divePose, reflexPose } from '../sim/keeper.js';

const R = Math.PI / 180, TAU = Math.PI * 2;

// ---------------------------------------------------------------- gait curves (degrees, right leg, phase 0 = foot strike)
const GAIT = {
  walk: { hip: [27, 20, 10, 0, -10, -18, -13, 8, 25, 31], knee: [5, 15, 14, 8, 6, 14, 42, 62, 44, 12], ank: [-2, 8, 0, -6, -10, -6, 16, 6, 0, -3], arm: 20, elbow: 22, lean: 2, bounce: 0.0, yaw: 5, flight: 0 },
  jog: { hip: [34, 18, 0, -18, -29, -16, 12, 36, 44, 43], knee: [16, 36, 36, 26, 16, 44, 84, 92, 64, 28], ank: [0, -8, -16, -4, 24, 22, 10, 2, -4, -4], arm: 34, elbow: 78, lean: 6, bounce: 0.03, yaw: 9, flight: 1 },
  sprint: { hip: [44, 17, -14, -34, -24, 6, 44, 68, 75, 64], knee: [24, 34, 24, 16, 48, 96, 126, 114, 74, 34], ank: [6, -8, -10, 16, 34, 26, 10, 0, -5, 2], arm: 62, elbow: 92, lean: 12, bounce: 0.04, yaw: 12, flight: 1 },
};
const KEYS = ['hip', 'knee', 'ank'];
/** Periodic Catmull-Rom through evenly spaced samples. */
function curve(a, ph) {
  const n = a.length, x = (ph - Math.floor(ph)) * n, i = Math.floor(x), f = x - i;
  const p0 = a[(i + n - 1) % n], p1 = a[i % n], p2 = a[(i + 1) % n], p3 = a[(i + 2) % n];
  return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
}
/** Leg and trunk angles for a gait at a phase. */
function gaitPose(g, ph, out) {
  out.fill(0);
  const legs = [[D.legR, ph], [D.legL, ph + 0.5]];
  for (const [i, f] of legs) { out[i] = curve(g.hip, f) * R; out[i + 1] = 0.03; out[i + 2] = 0.08; out[i + 3] = Math.max(0.03, curve(g.knee, f) * R); out[i + 4] = curve(g.ank, f) * R; }
  const s = Math.cos(ph * TAU);
  for (const [i, k] of [[D.armR, -1], [D.armL, 1]]) {
    const sw = k * s;                                                                      // opposite arm to leg
    out[i] = (sw * g.arm - g.arm * 0.12) * R; out[i + 1] = 0.16 + g.arm * 0.002; out[i + 2] = -0.25;
    out[i + 3] = (g.elbow + sw * g.elbow * 0.28) * R; out[i + 4] = 0.1;
  }
  out[D.hYaw] = s * g.yaw * R; out[D.cYaw] = -s * g.yaw * 1.9 * R;
  out[D.hRoll] = Math.sin(ph * TAU) * 0.04; out[D.sRoll] = -Math.sin(ph * TAU) * 0.045;
  out[D.hPitch] = g.lean * 0.45 * R; out[D.sPitch] = g.lean * 0.4 * R; out[D.cPitch] = g.lean * 0.35 * R; out[D.nPitch] = -g.lean * 0.7 * R;
  return out;
}
// Measure every gait once: how far the planted foot travels per cycle, and how high the hips must ride.
const TMP = makePose(), LEGT = makeLeg();
for (const g of Object.values(GAIT)) {
  const N = 48, sole = [];
  let travel = 0, n = 0;
  for (let i = 0; i < N; i++) {
    const ph = i / N; gaitPose(g, ph, TMP); TMP[D.hYaw] = 0; sole.push(-lowestSole(TMP));
    const lo = g.flight ? 0.06 : 0.12, hi = g.flight ? 0.26 : 0.42;
    if (ph > lo && ph < hi) { const z0 = legFK(TMP, 1, LEGT).ankle.z; gaitPose(g, ph + 1 / N, TMP); TMP[D.hYaw] = 0; travel += (z0 - legFK(TMP, 1, LEGT).ankle.z) * N; n++; }
  }
  g.stride = travel / n; g.sole = sole;
  // Flight phase: a smooth bob that lets the feet leave the ground instead of dragging the hips down after them.
  const mid = g.flight ? 0.16 : 0.25, at = f => sole[Math.floor(((f % 1) + 1) % 1 * N)];
  g.base = at(mid) + g.bounce;
}
const hipLift = (g, ph) => { const s = g.sole[Math.floor((ph - Math.floor(ph)) * g.sole.length)]; return g.flight ? Math.max(s, g.base - g.bounce * Math.cos((ph - 0.16) * TAU * 2)) : s; };
const PA = makePose(), PB = makePose(), PC = makePose();
const SPEEDS = [[GAIT.walk, 1.5], [GAIT.jog, 4.2], [GAIT.sprint, 8.6]];
export function strideAt(v) { if (v <= 1.5) return GAIT.walk.stride * lerp(0.6, 1, clamp01(v / 1.5)); return v < 4.2 ? lerp(GAIT.walk.stride, GAIT.jog.stride, (v - 1.5) / 2.7) : lerp(GAIT.jog.stride, GAIT.sprint.stride, clamp01((v - 4.2) / 4.4)); }
export const gaitInfo = () => Object.fromEntries(Object.entries(GAIT).map(([k, g]) => [k, +g.stride.toFixed(2)]));

function locomotion(v, ph, out) {
  let a = SPEEDS[0], b = SPEEDS[0], f = 0;
  if (v > 4.2) { a = SPEEDS[1]; b = SPEEDS[2]; f = clamp01((v - 4.2) / 4.4); } else if (v > 1.5) { a = SPEEDS[0]; b = SPEEDS[1]; f = (v - 1.5) / 2.7; }
  gaitPose(a[0], ph, PA); PA[D.hy] = hipLift(a[0], ph);
  if (f > 0) { gaitPose(b[0], ph, PB); PB[D.hy] = hipLift(b[0], ph); blendPose(out, PA, PB, f); } else out.set(PA);
  return out;
}

// ---------------------------------------------------------------- standing poses
/** Describe a pose in degrees: { legR:[flex,abd,twist,knee,ankle], ..., hips:[pitch,yaw,roll], y } */
function pose(o) {
  const p = makePose(), put = (i, a) => a && a.forEach((v, k) => { p[i + k] = v * R; });
  put(D.hPitch, o.hips); put(D.sPitch, o.spine); put(D.cPitch, o.chest); put(D.nPitch, o.head);
  put(D.armR, o.armR || o.arms || [4, 9, -10, 14, 5]); put(D.armL, o.armL || o.arms || [4, 9, -10, 14, 5]);
  put(D.legR, o.legR || o.legs || [2, 5, 10, 4, 2]); put(D.legL, o.legL || o.legs || [2, 5, 10, 4, 2]);
  if (o.off) { p[0] = o.off[0]; p[1] = o.off[1]; p[2] = o.off[2]; }
  p.free = !!o.free;                                                                       // free = do not plant the feet
  return p;
}
const IDLE = pose({ legs: [3, 6, 10, 6, 3], spine: [2, 0, 0], arms: [3, 10, -12, 18, 5] });
const READY = pose({ legs: [30, 11, 14, 40, -8], hips: [10, 0, 0], spine: [10, 0, 0], chest: [6, 0, 0], head: [-16, 0, 0], arms: [16, 26, -10, 52, 0] });
const KEEPER = pose({ legs: [38, 14, 14, 52, -10], hips: [12, 0, 0], spine: [12, 0, 0], chest: [8, 0, 0], head: [-22, 0, 0], arms: [34, 34, 0, 58, 0] });
const SHIELD = pose({ legs: [26, 14, 14, 40, -8], hips: [8, 0, 0], spine: [6, 0, 0], head: [-6, 0, 0], arms: [-6, 58, 0, 46, 0] });
const HOLD = pose({ legs: [6, 6, 10, 10, 2], spine: [4, 0, 0], arms: [44, -4, -34, 84, 0] });

// ---------------------------------------------------------------- action clips
// Times are relative: -1 = start of the action, 0 = the strike (or contact), +1 = the end. Right-footed; mirrored for left.
const C = (keys) => keys.map(([t, o]) => ({ t, p: pose(o) }));
const CLIPS = {
  pass: C([[-1, { legR: [4, 6, 10, 20, 4], legL: [10, 4, 8, 16, 0] }],
    [-0.35, { hips: [2, 14, 0], legR: [-24, 10, 44, 46, -4], legL: [16, 2, 6, 24, -4], armL: [26, 34, 0, 26, 0], armR: [-18, 22, 0, 26, 0], spine: [6, -8, 0] }],
    [0, { hips: [4, -6, 0], legR: [22, 8, 58, 20, -8], legL: [6, 2, 6, 20, -2], armL: [8, 34, 0, 26, 0], armR: [-10, 26, 0, 26, 0], spine: [10, 4, 0] }],
    [0.45, { hips: [2, -12, 0], legR: [40, 4, 46, 16, 0], legL: [-4, 2, 6, 12, 4], armL: [-8, 26, 0, 24, 0], armR: [12, 22, 0, 26, 0], spine: [6, 6, 0] }],
    [1, { legR: [14, 5, 14, 16, 0], legL: [2, 5, 10, 10, 2] }]]),
  shot: C([[-1, { legR: [6, 6, 10, 24, 4], legL: [22, 4, 8, 18, -4], armL: [20, 30, 0, 30, 0] }],
    [-0.4, { hips: [-2, 26, 4], spine: [-6, -12, 0], chest: [-4, -14, 0], legR: [-38, 14, 16, 96, 26], legL: [28, 2, 6, 26, -10], armL: [26, 84, 0, 20, 0], armR: [-42, 34, 0, 34, 0], head: [10, -8, 0] }],
    [0, { hips: [8, -10, 6], spine: [14, 6, 0], chest: [8, 8, 0], legR: [26, 8, 10, 22, 38], legL: [2, 4, 6, 26, -4], armL: [34, 62, 0, 28, 0], armR: [-36, 40, 0, 28, 0], head: [16, 0, 0] }],
    [0.32, { hips: [0, -26, 4], spine: [10, 10, 0], chest: [6, 14, 0], legR: [78, 0, 6, 16, 28], legL: [-14, 4, 8, 12, 12], armL: [14, 40, 0, 40, 0], armR: [16, 46, 0, 30, 0], head: [4, 6, 0] }],
    [0.65, { hips: [4, -14, 0], spine: [8, 4, 0], legR: [44, 2, 8, 40, 6], legL: [-2, 4, 8, 14, 4], armL: [4, 26, 0, 40, 0], armR: [10, 26, 0, 34, 0] }],
    [1, { legR: [12, 5, 10, 18, 2], legL: [4, 5, 10, 10, 2] }]]),
  power: C([[-1, { legR: [6, 6, 10, 20, 4], legL: [10, 4, 8, 16, -2] }],
    [-0.62, { hips: [6, 10, 0], legR: [28, 6, 8, 60, 0], legL: [-14, 4, 8, 16, 14], armL: [-12, 40, 0, 50, 0], armR: [34, 30, 0, 60, 0] }],
    [-0.22, { hips: [-8, 34, 6], spine: [-12, -14, 0], chest: [-8, -18, 0], legR: [-48, 18, 16, 112, 30], legL: [34, 0, 6, 24, -12], armL: [36, 104, 0, 14, 0], armR: [-54, 40, 0, 30, 0], head: [16, -8, 0] }],
    [0, { hips: [12, -12, 6], spine: [18, 8, 0], chest: [10, 10, 0], legR: [28, 8, 10, 18, 40], legL: [0, 4, 6, 28, -4], armL: [40, 70, 0, 24, 0], armR: [-44, 46, 0, 24, 0], head: [18, 0, 0] }],
    [0.3, { hips: [-2, -34, 4], spine: [12, 12, 0], chest: [8, 18, 0], legR: [98, -4, 4, 14, 30], legL: [-20, 4, 8, 14, 22], armL: [6, 40, 0, 50, 0], armR: [30, 54, 0, 30, 0] }],
    [0.65, { hips: [6, -14, 0], legR: [40, 2, 8, 46, 6], legL: [4, 4, 8, 20, 0], armL: [4, 30, 0, 40, 0], armR: [10, 30, 0, 34, 0] }],
    [1, { legR: [10, 5, 10, 16, 2], legL: [6, 5, 10, 10, 2] }]]),
  lob: C([[-1, { legR: [4, 6, 10, 20, 4], legL: [18, 4, 8, 16, -4] }],
    [-0.4, { hips: [-4, 22, 6], spine: [-6, -10, 0], legR: [-30, 16, 24, 80, 14], legL: [24, 0, 6, 26, -8], armL: [18, 78, 0, 20, 0], armR: [-30, 34, 0, 30, 0], head: [12, 0, 0] }],
    [0, { hips: [-8, -4, 8], spine: [-6, 4, 0], legR: [30, 10, 30, 14, 12], legL: [-2, 2, 6, 20, 0], armL: [16, 70, 0, 20, 0], armR: [-24, 44, 0, 24, 0], head: [18, 0, 0] }],
    [0.4, { hips: [-12, -20, 4], spine: [-4, 8, 0], legR: [74, 2, 26, 8, 8], legL: [-18, 2, 8, 10, 14], armL: [0, 54, 0, 26, 0], armR: [10, 50, 0, 24, 0], head: [8, 0, 0] }],
    [1, { legR: [12, 5, 14, 16, 0], legL: [2, 5, 10, 10, 2] }]]),
  volley: C([[-1, { legR: [6, 10, 10, 30, 4], legL: [10, 4, 8, 18, 0] }],
    [-0.4, { hips: [-10, 30, -14], spine: [-4, -10, -12], legR: [-20, 40, 20, 100, 24], legL: [18, 0, 6, 28, -8], armL: [20, 90, 0, 18, 0], armR: [-30, 50, 0, 30, 0] }],
    [0, { hips: [-14, -10, -24], spine: [0, 6, -16], legR: [58, 34, 10, 24, 34], legL: [0, 0, 6, 24, 0], armL: [16, 96, 0, 16, 0], armR: [-24, 60, 0, 22, 0] }],
    [0.35, { hips: [-8, -40, -14], spine: [6, 12, -8], legR: [92, 10, 6, 14, 26], legL: [-12, 2, 8, 20, 10], armL: [0, 70, 0, 26, 0], armR: [20, 60, 0, 24, 0] }],
    [1, { legR: [12, 6, 10, 20, 2], legL: [6, 6, 10, 16, 2] }]]),
  header: C([[-1, { legs: [40, 8, 8, 64, -14], hips: [16, 0, 0], arms: [-34, 24, 0, 30, 0] }],
    [-0.35, { legR: [-22, 8, 8, 70, 24], legL: [-10, 8, 8, 50, 24], hips: [-10, 0, 0], spine: [-16, 0, 0], chest: [-12, 0, 0], head: [-14, 0, 0], arms: [44, 62, 0, 72, 0], free: 1 }],
    [0, { legR: [20, 8, 8, 40, 20], legL: [14, 8, 8, 34, 20], hips: [10, 0, 0], spine: [18, 0, 0], chest: [12, 0, 0], head: [16, 0, 0], arms: [-20, 52, 0, 72, 0], free: 1 }],
    [0.4, { legs: [28, 8, 8, 44, 0], hips: [14, 0, 0], spine: [10, 0, 0], arms: [-10, 40, 0, 50, 0] }],
    [1, { legs: [10, 6, 10, 16, 0] }]]),
  tackle: C([[-1, { legs: [26, 8, 10, 40, -6], hips: [10, 0, 0], arms: [10, 34, 0, 40, 0] }],
    [0, { hips: [10, 16, 0], spine: [16, -10, 0], legR: [58, 10, 40, 16, -8], legL: [6, 14, 14, 58, -6], armL: [30, 62, 0, 30, 0], armR: [-26, 48, 0, 34, 0], head: [6, 0, 0] }],
    [0.4, { hips: [14, 12, 0], spine: [16, -6, 0], legR: [50, 10, 36, 30, -6], legL: [0, 14, 14, 60, 0], armL: [20, 54, 0, 34, 0], armR: [-16, 44, 0, 34, 0] }],
    [1, { legs: [18, 7, 10, 26, -4], hips: [6, 0, 0] }]]),
  slide: C([[-1, { legs: [30, 8, 10, 50, -6], hips: [16, 0, 0] }],
    [-0.55, { off: [0, -0.62, -0.1], hips: [-46, 0, 26], spine: [16, 0, -8], legR: [44, 8, 10, 22, 20], legL: [40, 34, 30, 112, 20], armL: [-20, 70, 0, 30, 0], armR: [40, 60, 0, 40, 0], head: [30, 0, 0], free: 1 }],
    [0, { off: [0, -0.74, -0.1], hips: [-58, 0, 30], spine: [22, 0, -8], legR: [58, 4, 10, 6, 10], legL: [46, 40, 30, 116, 24], armL: [-46, 66, 0, 24, 0], armR: [50, 66, 0, 40, 0], head: [34, 0, 0], free: 1 }],
    [0.4, { off: [0, -0.72, -0.05], hips: [-40, 0, 26], spine: [26, 0, -6], legR: [50, 4, 10, 26, 10], legL: [54, 34, 30, 118, 20], armL: [-50, 50, 0, 20, 0], armR: [30, 50, 0, 40, 0], head: [20, 0, 0], free: 1 }],
    [0.75, { off: [0, -0.4, 0], hips: [20, 0, 8], spine: [20, 0, 0], legR: [80, 8, 10, 90, -10], legL: [0, 12, 10, 96, 30], armL: [20, 40, 0, 20, 0], armR: [30, 24, 0, 40, 0] }],
    [1, { legs: [14, 6, 10, 24, 0], hips: [8, 0, 0] }]]),
  stumble: C([[-1, { legs: [20, 8, 10, 30, 0] }],
    [0, { hips: [30, 8, 12], spine: [20, -6, 6], legR: [66, 10, 10, 70, 0], legL: [-20, 14, 14, 44, 24], armL: [70, 50, 0, 30, 0], armR: [20, 80, 0, 24, 0], head: [-20, 0, 0] }],
    [0.5, { hips: [22, -6, -6], spine: [14, 4, 0], legR: [8, 10, 10, 30, 10], legL: [50, 10, 10, 60, 0], armL: [30, 60, 0, 30, 0], armR: [44, 50, 0, 34, 0], head: [-14, 0, 0] }],
    [1, { legs: [16, 7, 10, 24, 0], hips: [6, 0, 0] }]]),
  fall: C([[-1, { legs: [20, 8, 10, 40, 0], hips: [16, 0, 0], arms: [40, 40, 0, 30, 0] }],
    [-0.45, { off: [0, -0.5, 0.2], hips: [62, 0, 16], spine: [10, 0, 0], legR: [10, 10, 10, 70, 30], legL: [30, 12, 10, 80, 30], arms: [110, 26, 0, 50, 0], head: [-34, 0, 0], free: 1 }],
    [0, { off: [0, -0.8, 0.3], hips: [86, 0, 20], spine: [-6, 0, 0], legR: [0, 12, 10, 20, 50], legL: [16, 14, 10, 60, 50], arms: [120, 40, 0, 80, 0], head: [-26, 0, 0], free: 1 }],
    [0.35, { off: [0, -0.8, 0.3], hips: [88, 0, 24], spine: [-6, 0, 0], legR: [4, 12, 10, 30, 50], legL: [40, 14, 10, 90, 40], arms: [80, 50, 0, 100, 0], head: [-20, 0, 0], free: 1 }],
    [0.72, { off: [0, -0.42, 0.05], hips: [40, 0, 4], spine: [20, 0, 0], legR: [96, 8, 10, 100, -10], legL: [10, 10, 10, 100, 40], arms: [60, 20, 0, 20, 0], head: [-20, 0, 0], free: 1 }],
    [1, { legs: [12, 6, 10, 20, 0], hips: [6, 0, 0] }]]),
  throwin: C([[-1, { legs: [4, 6, 8, 8, 0], arms: [150, 14, 0, 60, 0] }],
    [-0.4, { hips: [-8, 0, 0], spine: [-16, 0, 0], chest: [-12, 0, 0], legR: [10, 6, 8, 20, 0], legL: [-14, 6, 8, 20, 14], arms: [186, 14, 0, 100, 0], head: [6, 0, 0] }],
    [0, { hips: [6, 0, 0], spine: [16, 0, 0], chest: [12, 0, 0], legR: [16, 6, 8, 16, 0], legL: [-18, 6, 8, 16, 18], arms: [140, 14, 0, 14, 0] }],
    [0.5, { hips: [10, 0, 0], spine: [20, 0, 0], chest: [10, 0, 0], legR: [16, 6, 8, 16, 0], legL: [-14, 6, 8, 16, 18], arms: [70, 16, 0, 14, 0] }],
    [1, { legs: [6, 6, 10, 10, 0] }]]),
  gkthrow: C([[-1, { legs: [10, 8, 10, 16, 0], arms: [44, -4, -34, 84, 0] }],
    [-0.4, { hips: [0, 34, 0], spine: [-6, 14, 0], legR: [-10, 8, 14, 24, 8], legL: [26, 6, 8, 22, -8], armR: [-60, 60, 0, 16, 0], armL: [70, 20, 0, 20, 0] }],
    [0, { hips: [12, -10, 0], spine: [18, -10, 0], legR: [-16, 8, 14, 30, 20], legL: [30, 6, 8, 40, -10], armR: [90, 30, 0, 10, 0], armL: [-10, 40, 0, 40, 0] }],
    [0.5, { hips: [12, -20, 0], spine: [18, -14, 0], legR: [-6, 8, 14, 30, 20], legL: [24, 6, 8, 34, -8], armR: [120, 0, 0, 20, 0], armL: [-20, 30, 0, 40, 0] }],
    [1, { legs: [8, 6, 10, 12, 0] }]]),
  catch: C([[-1, { legs: [30, 10, 10, 44, -8], arms: [70, 6, -20, 60, 0], hips: [8, 0, 0] }],
    [0, { legs: [20, 9, 10, 30, -6], arms: [66, 0, -34, 78, 0], hips: [8, 0, 0], spine: [10, 0, 0] }],
    [1, { legs: [8, 7, 10, 12, 0], arms: [44, -4, -34, 84, 0], spine: [4, 0, 0] }]]),
  reachup: C([[-1, { legs: [36, 8, 10, 56, -10], arms: [60, 20, 0, 60, 0] }],
    [0, { legR: [50, 8, 8, 70, 20], legL: [-4, 6, 8, 14, 34], arms: [168, 8, 0, 16, 0], head: [-26, 0, 0], free: 1 }],
    [1, { legs: [16, 7, 10, 26, 0], arms: [44, -4, -34, 84, 0] }]]),
  smother: C([[-1, { legs: [40, 10, 10, 60, -10], hips: [20, 0, 0], arms: [60, 20, 0, 30, 0] }],
    [0, { off: [0, -0.76, 0.1], hips: [80, 0, 24], spine: [0, 0, 0], legR: [20, 14, 10, 40, 40], legL: [60, 14, 10, 100, 40], arms: [140, 6, 0, 30, 0], head: [-34, 0, 0], free: 1 }],
    [0.5, { off: [0, -0.76, 0.1], hips: [84, 0, 34], spine: [16, 0, 0], legR: [60, 14, 10, 90, 40], legL: [80, 14, 10, 110, 40], arms: [80, 0, 0, 90, 0], head: [-10, 0, 0], free: 1 }],
    [0.8, { off: [0, -0.4, 0], hips: [36, 0, 6], spine: [20, 0, 0], legR: [90, 8, 10, 100, -10], legL: [10, 10, 10, 100, 40], arms: [50, 0, -30, 84, 0], free: 1 }],
    [1, { legs: [12, 6, 10, 20, 0], arms: [44, -4, -34, 84, 0] }]]),
  spread: C([[-1, { legs: [36, 14, 14, 50, -10], hips: [10, 0, 0], arms: [30, 40, 0, 40, 0] }],
    [-0.4, { off: [0, -0.34, 0], hips: [6, 0, 0], legR: [40, 58, 30, 30, 0], legL: [40, 58, 30, 30, 0], arms: [24, 62, 0, 10, 0], spine: [10, 0, 0], free: 1 }],
    [0.3, { off: [0, -0.36, 0], hips: [6, 0, 0], legR: [40, 62, 30, 26, 0], legL: [40, 62, 30, 26, 0], arms: [20, 66, 0, 10, 0], spine: [10, 0, 0], free: 1 }],
    [1, { legs: [20, 8, 10, 30, 0] }]]),
  // A shot blocker: side on, one leg out, hands behind the back.
  block: C([[-1, { legs: [30, 10, 10, 44, -8], hips: [10, 0, 0], arms: [-10, 20, 0, 40, 0] }],
    [-0.35, { hips: [6, 10, 10], spine: [10, 0, 6], legR: [34, 34, 20, 14, 6], legL: [34, 10, 14, 74, -10], arms: [-46, 8, 40, 66, 0], head: [-6, 0, 0] }],
    [0.45, { hips: [6, 10, 10], spine: [10, 0, 6], legR: [32, 36, 20, 12, 6], legL: [36, 10, 14, 78, -10], arms: [-46, 8, 40, 66, 0], head: [-6, 0, 0] }],
    [1, { legs: [20, 8, 10, 32, -4], hips: [6, 0, 0], arms: [-10, 20, 0, 40, 0] }]]),
  stepover: C([[-1, { legs: [20, 8, 10, 34, -4], hips: [8, 0, 0] }],
    [-0.4, { hips: [8, 10, 0], spine: [8, 0, 0], legR: [46, -14, 0, 54, 10], legL: [14, 8, 10, 36, -6], arms: [10, 44, 0, 50, 0] }],
    [0, { hips: [10, -8, -6], spine: [8, 6, 8], legR: [50, 30, 10, 50, 10], legL: [16, 8, 10, 40, -8], armR: [10, 60, 0, 40, 0], armL: [20, 40, 0, 60, 0] }],
    [0.5, { hips: [12, -8, 4], legR: [10, 24, 20, 40, 0], legL: [40, 6, 10, 60, 0], arms: [10, 40, 0, 60, 0] }],
    [1, { legs: [20, 8, 10, 34, 0], hips: [10, 0, 0] }]]),
  roll: C([[-1, { legs: [20, 8, 10, 34, -4], hips: [8, 0, 0] }],
    [0, { hips: [8, 0, 8], spine: [8, 0, -8], legR: [34, 4, 20, 50, 20], legL: [10, 12, 10, 36, 0], arms: [6, 54, 0, 40, 0] }],
    [0.5, { hips: [8, 0, -4], legR: [20, 26, 20, 40, 6], legL: [16, 2, 10, 40, 0], arms: [6, 48, 0, 46, 0] }],
    [1, { legs: [20, 8, 10, 34, 0], hips: [10, 0, 0] }]]),
};
// Keeper key poses. Arms are only a starting point: they are aimed at the ball afterwards.
const KP = {
  push: pose({ legR: [34, 26, 16, 62, 6], legL: [26, 12, 12, 40, 6], hips: [14, 0, 8], spine: [10, 0, 4], chest: [6, 0, 0], arms: [30, 40, 0, 50, 0] }),
  knees: pose({ off: [0, -0.5, 0.02], hips: [26, 0, 6], spine: [22, 0, 0], chest: [8, 0, 0], legR: [66, 10, 10, 128, 30], legL: [96, 14, 12, 104, -14], head: [-26, 0, 0], arms: [40, 14, 0, 30, 0], free: 1 }),
  rise: pose({ hips: [24, 0, 0], spine: [16, 0, 0], chest: [8, 0, 0], legR: [44, 9, 10, 88, 8], legL: [74, 9, 10, 78, -16], head: [-24, 0, 0], arms: [30, 14, 0, 40, 0] }),
  scoop: pose({ hips: [40, 0, 0], spine: [30, 0, 0], chest: [16, 0, 0], legR: [106, 8, 14, 118, -14], legL: [50, 12, 26, 100, 40], head: [-30, 0, 0], arms: [70, 0, 0, 10, 0] }),
  take: pose({ hips: [10, 0, 0], spine: [12, 0, 0], chest: [6, 0, 0], legs: [26, 9, 10, 40, -8], head: [-10, 0, 0], arms: [60, 4, 0, 50, 0] }),
  high: pose({ hips: [-4, 0, 0], spine: [-6, 0, 0], legR: [44, 6, 8, 66, 20], legL: [-4, 6, 8, 16, 34], head: [-28, 0, 0], arms: [165, 8, 0, 16, 0], free: 1 }),
  tip: pose({ hips: [-8, 0, 0], spine: [-12, 0, 0], chest: [-8, 0, 0], legR: [10, 6, 8, 34, 34], legL: [-8, 8, 8, 40, 34], head: [-30, 0, 0], arms: [150, 20, 0, 20, 0], free: 1 }),
  lunge: pose({ hips: [8, 0, 14], spine: [8, 0, 8], legR: [26, 34, 24, 26, 4], legL: [30, 14, 14, 62, -8], head: [-12, 0, 0], arms: [20, 50, 0, 30, 0] }),
};
CLIPS.punt = CLIPS.power; CLIPS.setkick = CLIPS.shot; CLIPS.dragback = CLIPS.roll; CLIPS.roulette = CLIPS.roll;

// Reactions between passages of play. They only move the upper body, so a player can walk through them.
const CG = makeChest();
/** A pose whose wrists rest at a point: [out from the middle, height, forward]. */
const handsAt = (o, [x, y, z], pole) => { const p = pose(o); chestFK(p, CG); for (const side of [1, -1]) armIK(p, CG, side, -side * x, y, z, 1, pole); return p; };
const GESTURES = {
  rue: [handsAt({ head: [10, 0, 0] }, [0.125, 1.775, 0.0], [1, 0.1, 0.45]), handsAt({ spine: [-5, 0, 0], chest: [-4, 0, 0], head: [-8, 0, 0] }, [0.125, 1.77, -0.07], [1, 0.1, 0.35]), 0.35],
  argue: [pose({ arms: [30, 26, 40, 66, -20], spine: [2, 0, 0], head: [-6, 0, 0] }), pose({ arms: [50, 38, 46, 40, -30], spine: [6, 0, 0], head: [-10, 0, 0] }), 1.1],
  applaud: [handsAt({ head: [-4, 0, 0] }, [0.085, 1.33, 0.37], [0.4, -1, -0.2]), handsAt({ head: [-4, 0, 0] }, [0.2, 1.35, 0.36], [0.5, -1, -0.2]), 2.6],
  point: [pose({ armR: [84, 14, 0, 6, 0], armL: [8, 12, -10, 20, 5] }), pose({ armR: [78, 26, 0, 10, 0], armL: [8, 12, -10, 20, 5] }), 0.8],
  hips: [handsAt({ head: [8, 0, 0] }, [0.185, 1.09, 0.02], [1, 0, -0.55]), handsAt({ spine: [2, 0, 0], head: [16, 0, 0] }, [0.185, 1.09, 0.02], [1, 0, -0.55]), 0.3],
};
const UPPER = [D.sPitch, D.sYaw, D.sRoll, D.cPitch, D.cYaw, D.cRoll, D.nPitch, ...[0, 1, 2, 3, 4].flatMap(i => [D.armR + i, D.armL + i])].filter(i => i !== undefined);
const CHEERS = [
  { a: pose({ arms: [10, 158, 0, 10, 0], head: [-24, 0, 0], spine: [-8, 0, 0], legs: [6, 12, 10, 8, 2] }), hop: 0.0 },                       // arms wide to the crowd
  { a: pose({ armR: [168, 8, 0, 14, 0], armL: [20, 30, 0, 60, 0], head: [-18, 0, 0], legs: [14, 8, 10, 24, 0] }), hop: 0.16 },                  // fist up, jumping
  { a: pose({ armR: [70, 4, -40, 96, 0], armL: [62, 4, -40, 100, 0], spine: [-6, 0, 0], head: [-10, 0, 0], legs: [4, 12, 14, 8, 0] }), hop: 0 },  // folded arms
  { a: pose({ arms: [176, 12, 0, 6, 0], head: [-34, 0, 0], spine: [-4, 0, 0], legs: [4, 6, 10, 6, 0] }), hop: 0 },                            // pointing at the sky
  { a: pose({ armR: [96, 30, -30, 120, 0], armL: [-20, 30, 0, 70, 0], legs: [30, 10, 10, 44, -8], spine: [14, 0, 0] }), hop: 0.05 },           // fist pump
  { a: pose({ arms: [120, 40, 0, 40, 0], legs: [12, 8, 10, 20, 0], head: [-10, 0, 0] }), hop: 0.2 },                                        // team-mates joining in
];

function sampleClip(clip, t, out) {
  if (t <= clip[0].t) { out.set(clip[0].p); return clip[0].p.free ? 1 : 0; }
  for (let i = 1; i < clip.length; i++) if (t <= clip[i].t) {
    const a = clip[i - 1], b = clip[i], f = (t - a.t) / (b.t - a.t), s = f * f * (3 - 2 * f);
    blendPose(out, a.p, b.p, s); return lerp(a.p.free ? 1 : 0, b.p.free ? 1 : 0, s);
  }
  const l = clip[clip.length - 1]; out.set(l.p); return l.p.free ? 1 : 0;
}

// ---------------------------------------------------------------- per-player animator
const KEEP = { dive: 'dive', reflex: 'reflex', catch: 'take', tip: 'tip', punch: 'punch', smother: 'smother' };                                      // engine action → method
const PALM = 0.085, POLE = [0.75, -0.65, -0.35], ARM0 = new Float32Array(5);
const SCR3 = makePose(), SCR4 = makePose(), SCR5 = makePose(), CHEST = makeChest(), VT = new THREE.Vector3(), VS = new THREE.Vector3();
const SCR = makePose(), SCR2 = makePose(), LEGS = [makeLeg(), makeLeg()];
export class Animator {
  constructor(seed = 0) {
    this.pose = makePose(); this.pose.set(IDLE);
    this.phase = seed * 0.37 % 1; this.seed = seed * 1.7; this.t = seed;
    this.lookY = 0; this.lookP = 0; this.reverse = false; this.swing = 0; this.leanF = 0; this.leanS = 0;
    this.moveW = 0; this.crouch = 0; this.actW = 0; this.clipPose = makePose(); this.lastType = null; this.foot = 1; this.footW = 0; this.hug = 0; this.aim = null; this.grab = null; this.ballPos = null;
  }

  /**
   * p: simulation player (or anything with the same fields). s: { x, z, y, heading } interpolated for this frame.
   * ball: { x, y, z } interpolated. ctx: { dt, ahead, alert, ballLive }
   */
  update(p, s, ball, ctx) {
    const dt = ctx.dt, out = this.pose, k = p.data.height / 180;
    this.t += dt;
    const v = Math.hypot(p.vx, p.vz), a = p.action;
    // ---- legs: which way are we moving compared with where we face?
    const dir = v > 0.3 ? angleDiff(s.heading, Math.atan2(p.vz, p.vx)) : 0;                // + = toward the player's right
    const ad = Math.abs(dir);
    if (ad > 1.85) this.reverse = true; else if (ad < 1.35) this.reverse = false;
    let swing = this.reverse ? wrapAngle(dir + Math.PI) : dir;
    if (v < 0.4) swing = 0;
    this.swing = damp(this.swing, swing, 12, dt);
    const vv = v / k, eff = this.reverse ? Math.min(vv * 0.85, 4.2) : vv * lerp(1, 0.86, clamp01(ad / 1.5));
    this.phase += (this.reverse ? -1 : 1) * v * dt / Math.max(0.7, strideAt(eff) * k);
    this.moveW = damp(this.moveW, clamp01((v - 0.25) / 0.7), 14, dt);

    // ---- standing pose under the movement
    const alert = p.isGK && p.keeperSet ? KEEPER : p.shielding ? SHIELD : p.pressing || p.stun > 0 ? READY : null;
    this.crouch = damp(this.crouch, alert ? 1 : ctx.alert ? 0.3 : 0, 9, dt);
    blendPose(out, IDLE, alert || READY, this.crouch);
    if (ctx.holding) blendPose(out, out, HOLD, 1);
    const br = Math.sin(this.t * 1.7 + this.seed);
    out[D.cPitch] += br * 0.02; out[D.armR + 1] += br * 0.02; out[D.armL + 1] += br * 0.02; out[D.sRoll] += Math.sin(this.t * 0.7 + this.seed) * 0.02;
    // Light on the feet while alert.
    if (this.crouch > 0.2) { const b = Math.sin(this.t * 8 + this.seed) * 0.05 * this.crouch; out[D.legR + 3] += b; out[D.legL + 3] -= b; }
    if (this.moveW > 0.01) {
      locomotion(eff, this.phase, SCR);
      if (alert) { const w = clamp01(1 - (v - 3) / 4) * 0.55 * this.crouch; for (const i of [D.sPitch, D.cPitch, D.hPitch, D.armR, D.armR + 1, D.armR + 3, D.armL, D.armL + 1, D.armL + 3]) SCR[i] = lerp(SCR[i], alert[i], w); SCR[D.legR] += 0.2 * w; SCR[D.legL] += 0.2 * w; SCR[D.legR + 3] += 0.4 * w; SCR[D.legL + 3] += 0.4 * w; }
      if (ctx.holding) for (let i = D.armR; i < D.legR; i++) SCR[i] = HOLD[i];
      blendPose(out, out, SCR, this.moveW);
      // Point the pelvis toward the run and keep the chest facing play.
      const y = clamp(this.swing, -1.15, 1.15) * this.moveW, rest = (this.swing * this.moveW - y);
      out[D.hYaw] -= y; out[D.sYaw] += y * 0.55; out[D.cYaw] += y * 0.45;
      if (Math.abs(rest) > 0.02) { out[D.legR + 1] += rest * 0.4; out[D.legL + 1] -= rest * 0.4; }
    }
    // ---- lean into acceleration and turns
    const fx = Math.cos(s.heading), fz = Math.sin(s.heading);
    const af = p.ax * fx + p.az * fz, as = p.ax * -fz + p.az * fx;
    this.leanF = damp(this.leanF, clamp(af * 0.026, -0.3, 0.36), 9, dt); this.leanS = damp(this.leanS, clamp(as * 0.03, -0.42, 0.42) * clamp01(v / 4), 9, dt);
    out[D.hPitch] += this.leanF * 0.7; out[D.sPitch] += this.leanF * 0.3; out[D.hRoll] += this.leanS * 0.8; out[D.sRoll] += this.leanS * 0.2;
    out[D.legR] += this.leanF * 0.5; out[D.legL] += this.leanF * 0.5;                         // legs stay under the body
    if (p.fitness < 0.62 && v < 1 && !alert && !ctx.ballLive) { out[D.sPitch] += 0.35; out[D.nPitch] -= 0.2; }        // hands-on-knees tired

    // ---- actions
    let free = p.y > 0.02 ? 1 : 0;
    const type = a ? a.type : null;
    if (type && type !== this.lastType) this.foot = this.pickFoot(p, a, ball, s);
    if (a) this.foot = a.foot ?? this.foot;
    this.lastType = type;
    let w = 0;
    if (a) {
      const t = a.t + (ctx.ahead || 0);
      w = type === 'celebrate' ? clamp01(t / 0.4) * clamp01((a.dur - t) / 0.4) : clamp01(t / (type === 'pass' || type === 'dive' ? 0.05 : 0.09)) * clamp01((a.dur - t) / 0.14);
      free = Math.max(free, this.action(p, a, t, s, ball, SCR));
      if (type === 'celebrate') w *= 1 - clamp01((v - 1.5) / 2) * 0.75;
      this.clipPose.set(SCR); this.clipFree = free;
    }
    this.actW = a ? w : damp(this.actW, 0, 16, dt);
    if (this.actW > 0.01) {
      const run = type && ['pass', 'stepover', 'roll', 'stumble', 'tackle'].includes(type) ? clamp01((v - 3) / 4) * 0.35 : 0;   // keep some running rhythm in quick actions
      blendPose(out, out, this.clipPose, this.actW * (1 - run));
    }
    // ---- throw-in and carrying: hands on the ball
    if (ctx.holding === 'throw' && !a) for (let i = 0; i < 5; i++) out[D.armR + i] = out[D.armL + i] = CLIPS.throwin[0].p[D.armR + i];

    if (this.gest) {
      const q = this.gest; q.t += dt; if (q.t >= q.dur) this.gest = null; else { const G = GESTURES[q.name], f = 0.5 - 0.5 * Math.cos(q.t * G[2] * TAU), gw = clamp01(q.t / 0.35) * clamp01((q.dur - q.t) / 0.45) * (1 - clamp01((v - 3) / 2)) * (1 - this.actW) * (ctx.holding ? 0 : 1); if (gw > 0.01) for (const i of UPPER) out[i] = lerp(out[i], lerp(G[0][i], G[1][i], f), gw); }
    }
    // ---- look at the ball
    const lying = a && (type === 'fall' || type === 'slide' || type === 'dive' && a.t > 0.12 || type === 'smother');
    if (!lying) {
      const by = Math.atan2(ball.z - s.z, ball.x - s.x), d = Math.hypot(ball.x - s.x, ball.z - s.z);
      const want = clamp(angleDiff(s.heading, by), -1.3, 1.3) * clamp01(d / 0.8), wp = clamp(Math.atan2(1.6 * k - ball.y, Math.max(d, 0.7)), -0.6, d < 2 ? 0.7 : 0.25);
      this.lookY = damp(this.lookY, type === 'celebrate' ? 0 : want, 8, dt); this.lookP = damp(this.lookP, type === 'celebrate' ? 0 : wp, 8, dt);
      out[D.nYaw] += -this.lookY - (out[D.hYaw] + out[D.sYaw] + out[D.cYaw]) * 0.8; out[D.nPitch] += this.lookP * 0.8 - (out[D.hPitch] + out[D.sPitch] + out[D.cPitch]) * 0.55;
      out[D.nYaw] = clamp(out[D.nYaw], -1.35, 1.35);
    }

    // ---- boots on the ball for touches and strikes, then plant the feet
    this.ballIK(p, s, ball, a, ctx, k, out);
    if (free < 1) { const low = lowestSole(out); if (low < 0 || (this.moveW < 0.5 || this.actW > 0.4)) out[D.hy] -= low * (1 - free) * (low < 0 ? 1 : this.actW > 0.4 ? this.actW : 1 - this.moveW); }
    if (free > 0 && s.y < 0.6) clearFeet(out, -s.y / k);
    this.hands(p, s, ball, a, ctx, k, out);
    return out;
  }

  /** Show a reaction: rue, argue, applaud, point or hips. */
  react(name, dur = 2) { if (GESTURES[name]) this.gest = { name, t: 0, dur }; }

  pickFoot(p, a, ball, s) {
    if (a.type === 'setkick' || (a.spec && (a.spec.kind === 'finesse' || a.spec.kind === 'power' || a.spec.kind === 'punt'))) return p.data.foot === 'R' ? 1 : -1;
    const side = (ball.x - s.x) * -Math.sin(s.heading) + (ball.z - s.z) * Math.cos(s.heading);
    return side >= -0.05 === (p.data.foot === 'R') || Math.abs(side) > 0.16 ? (side >= 0 ? 1 : -1) : p.data.foot === 'R' ? 1 : -1;
  }

  action(p, a, t, s, ball, out) {
    const type = a.type;
    if (type === 'celebrate') {
      const c = CHEERS[a.style ?? 0]; out.set(c.a);
      out[D.hy] = 0; if (c.hop) { const h = Math.abs(Math.sin(t * 5.2)); out[D.hy] = h * c.hop; out[D.legR + 3] += h * 0.3; return h > 0.1 ? 1 : 0; }
      out[D.sRoll] += Math.sin(t * 2.5) * 0.08; return 0;
    }
    if (KEEP[type]) return this[KEEP[type]](p, a, t, out, s);
    let clip = CLIPS[type] || CLIPS.pass, u;
    if (type === 'setkick') {
      // Run-up first, then the strike.
      const start = Math.max(0, a.strike - 0.3);
      if (t < start) { out.set(this.pose); return 0; }
      clip = a.spec.kind === 'short' ? CLIPS.pass : a.spec.kind === 'lob' || a.spec.kind === 'cross' || a.spec.kind === 'chip' ? CLIPS.lob : CLIPS.shot;
      u = t < a.strike ? (t - start) / (a.strike - start) - 1 : (t - a.strike) / (a.dur - a.strike);
    } else {
      const at = a.strike ?? (type === 'slide' ? 0.3 : type === 'tackle' ? 0.14 : type === 'fall' ? 0.55 : type === 'smother' ? 0.25 : type === 'spread' ? 0.2 : a.dur * 0.42);
      u = t < at ? t / at - 1 : (t - at) / Math.max(0.05, a.dur - at);
    }
    let free = sampleClip(clip, clamp(u, -1, 1), out);
    if (type === 'block' ? a.side < 0 : this.foot < 0) { mirrorPose(out, SCR2); out.set(SCR2); }
    if (type === 'dragback' || type === 'roulette') { out[D.armR + 1] += 0.4; out[D.armL + 1] += 0.4; }
    return free;
  }

  // ---------------------------------------------------------------- goalkeeper movements
  // Each returns how free of the ground the feet are, and leaves this.aim = where the hands go: { x, y, z } in the
  // world, two = both hands, w = how far the arms have committed. hands() then bends the arms to get there.

  /** The dive uses the same reach model as the collision code, so what you see is what saves the ball. */
  dive(p, a, t, out, s) {
    const q = divePose(p, { ...a, t }), k = p.data.height / 180, side = a.side, low = a.style === 'low', get = 0.62, upT = Math.max(a.flight + 0.25, a.dur - get), up = clamp01((t - upT) / (a.dur - upT));
    const near = side > 0 ? D.legR : D.legL, far = side > 0 ? D.legL : D.legR, e = q.e, land = q.fall, go = smoothstep(0, 0.45, t / Math.max(0.12, a.reachT));
    // push off from the near leg, stretch, then lie on that side
    if (side > 0) out.set(KP.push); else mirrorPose(KP.push, out); const crouch = 0.17 * Math.sin(Math.min(1, t / 0.1) * Math.PI / 2) * (1 - e);
    const tilt = Math.min(1.40, q.tilt), hy = Math.max(q.hy, lerp(0, 0.215, land)); SCR3.set(out); const o = SCR3; o.fill(0);
    o[D.hRoll] = side * tilt; o[D.hYaw] = -side * 0.22 * land; o[D.hPitch] = 0.1 * (1 - land); o[D.sRoll] = side * lerp(0.14, -0.05, land); o[D.cRoll] = side * lerp(0.1, 0, land); o[D.sPitch] = lerp(-0.08, 0.16, land); o[D.nRoll] = -side * lerp(0.15, 0.4, land); o[D.nPitch] = -0.12;
    o[D.hy] = (hy - p.y) / k - LEG.hipHeight - crouch;
    o[near] = lerp(lerp(0.35, -0.12, e), 0.35, land); o[near + 1] = lerp(0.12, -(Math.PI / 2 - tilt) - 0.02, land); o[near + 3] = lerp(lerp(0.7, 0.18, e), 0.55, land); o[near + 4] = 0.55; o[near + 2] = 0.1;
    o[far] = lerp(lerp(0.35, 0.95, e), 0.75, land); o[far + 1] = lerp(0.2, 0.26, land); o[far + 3] = lerp(lerp(0.6, 1.35, e), 1.05, land); o[far + 4] = 0.45; o[far + 2] = 0.2;
    if (low) { o[far] = lerp(o[far], 0.6, e); o[far + 3] = lerp(o[far + 3], 0.75, e); }
    for (const i of [D.armR, D.armL]) { o[i] = lerp(0.7, 1.3, e); o[i + 1] = 0.4; o[i + 3] = 0.6; }
    blendPose(out, out, o, Math.max(go, land));
    let free = 1;
    if (up > 0) {                                                                         // roll on to the knees, then stand
      const A = up < 0.45 ? KP.knees : KP.rise, k1 = side > 0 ? A : mirrorPose(A, SCR4), f = up < 0.45 ? smoothstep(0, 0.45, up) : 1; if (up < 0.45) blendPose(out, out, k1, f); else { const K0 = side > 0 ? KP.knees : mirrorPose(KP.knees, SCR5), m = smoothstep(0.45, 0.8, up); blendPose(out, K0, k1, m); if (up > 0.8) blendPose(out, out, KEEPER, smoothstep(0.8, 1, up)); } free = 1 - smoothstep(0.5, 0.75, up);
    }
    const one = a.hands === 1 ? (a.style === 'high' ? -side : side) : 0;                       // the top hand for high ones, the near hand for low ones
    this.aim = { x: q.ax + p.fx * 0.2, y: Math.max(0.13, q.ay), z: q.az + p.fz * 0.2, one, w: smoothstep(0.02, 0.6, t / a.reachT) * (1 - smoothstep(0, 0.3, up)), rest: up > 0.05 && up < 0.6 ? side : 0 };
    return free;
  }
  /** No time to dive: a hand or a foot thrown out from where he stands. */
  reflex(p, a, t, out) {
    const q = reflexPose(p, { ...a, t }), side = a.side || 1, k = p.data.height / 180; out.set(KEEPER); if (side > 0) SCR3.set(KP.lunge); else mirrorPose(KP.lunge, SCR3); blendPose(out, out, SCR3, q.e);
    if (a.limb === 'leg') { const lat = Math.min(1.0, Math.abs(q.az - p.z)) / k; out[D.hy] -= 0.2 * q.e; out[side > 0 ? D.legR : D.legL] = 0.3; legIK(out, side, -side * lat, Math.max(0.1, (q.ay - 0.06) / k), 0.24, q.e); this.aim = null; return q.e * 0.85; }
    this.aim = { x: q.ax, y: q.ay, z: q.az, one: side, w: q.e }; return 0;
  }
  /** Straight at him: body behind the ball, hands to its height, then into the chest. */
  take(p, a, t, out, s) {
    const T = clamp(a.T ?? 0.16, 0.05, 0.4), e = smoothstep(0, 1, t / T), back = smoothstep(0.35, 1, (t - T) / Math.max(0.1, a.dur - T)), style = a.style || (a.ty < 0.5 ? 'low' : a.ty > 1.95 ? 'high' : 'chest'), P = style === 'low' ? KP.scoop : style === 'high' ? KP.high : KP.take;
    out.set(KEEPER); blendPose(out, out, P, e); if (style === 'high' && p.y < 0.05) { const m = clamp01(1 - p.y * 20); for (let i = D.legR; i < NDOF; i++) out[i] = lerp(out[i], KEEPER[i] * 0.5, m); } if (back > 0) blendPose(out, out, IDLE, back * (style === 'low' ? 1 : 0.7));
    this.aim = { x: p.x + p.fx * (style === 'low' ? 0.42 : style === 'high' ? 0.2 : 0.36), y: Math.max(0.12, a.ty ?? 1.1), z: (a.tz ?? p.z) + p.fz * 0.3, w: e * (1 - back) }; return p.y > 0.03 ? 1 : 0;
  }
  /** Up and over the bar with one hand. */
  tip(p, a, t, out) {
    const T = a.T || 0.16, e = smoothstep(0, 1, t / Math.max(0.1, T)), side = a.side || 1, down = smoothstep(0.55, 1, t / a.dur); out.set(KEEPER); if (side > 0) SCR3.set(KP.tip); else mirrorPose(KP.tip, SCR3); blendPose(out, out, SCR3, e * (1 - down)); out[D.hRoll] += side * 0.12 * e * (1 - down);
    const h = p.data.height / 100; this.aim = { x: p.x + p.fx * 0.16, y: p.y + lerp(h * 0.9, h * 1.26, e), z: p.z + clamp((a.tz ?? p.z) - p.z, -0.7, 0.7) * e, one: side, w: e * (1 - smoothstep(0.35, 0.8, t / a.dur)) }; return p.y > 0.03 ? 1 : 0;
  }
  /** Both fists through the ball. */
  punch(p, a, t, out) {
    const T = a.T || 0.16, e = smoothstep(0, 1, t / Math.max(0.1, T)), down = smoothstep(0.5, 1, t / a.dur); out.set(KEEPER); blendPose(out, out, KP.high, e * (1 - down)); const h = p.data.height / 100, thru = smoothstep(0, 0.12, t - T);
    this.aim = { x: p.x + p.fx * (0.18 + 0.3 * e + 0.12 * thru), y: p.y + lerp(h * 0.72, h * 1.12, e), z: p.z + p.fz * (0.18 + 0.3 * e) + clamp((a.tz ?? p.z) - p.z, -0.6, 0.6) * e, w: e * (1 - smoothstep(0.35, 0.75, t / a.dur)), tight: 1 }; return p.y > 0.03 ? 1 : 0;
  }
  /** Down at the striker's feet. */
  smother(p, a, t, out) {
    const at = 0.25, u = t < at ? t / at - 1 : (t - at) / Math.max(0.05, a.dur - at), free = sampleClip(CLIPS.smother, clamp(u, -1, 1), out); this.aim = { x: p.x + p.fx * 0.85, y: 0.16, z: p.z + p.fz * 0.85, w: smoothstep(0.03, 0.2, t) * (1 - smoothstep(0.45, 0.65, t)) }; return free;
  }

  /** Bend the arms so the hands are on the ball: reaching for a save, holding it, or throwing it in. */
  hands(p, s, ball, a, ctx, k, out) {
    const type = a?.type, held = ctx.holding === 'hands', thr = ctx.holding === 'throw', fx = Math.cos(s.heading), fz = Math.sin(s.heading), dt = ctx.dt; if (!a || !KEEP[type]) this.aim = null; this.ballPos = null;
    this.hug = held ? Math.min(1, this.hug + dt / (this.hug < 0.02 && type === 'dive' ? 0.9 : 0.34)) : 0; if (!held && !thr && !this.aim) { this.grab = null; return; }
    const M = (x, y, z) => { const dx = x - s.x, dz = z - s.z; return [(dx * fz - dz * fx) / k, (y - s.y) / k, (dx * fx + dz * fz) / k]; }, ch = chestFK(out, CHEST); let two = true, one = 0, w = 1, g;
    if (thr) { g = M(ball.x, ball.y, ball.z); w = clamp01(1 - (a && a.strike !== undefined ? (a.t - a.strike) / 0.12 : 0)); }
    else if (held) {
      if (!this.grab) { const q = this.aim; this.grab = q ? M(q.x, q.y, q.z) : M(ball.x, ball.y, ball.z); }
      VT.set(0, -0.015, 0.245).applyQuaternion(ch.q).add(ch.o); const m = smoothstep(0.15, 1, this.hug); g = [lerp(this.grab[0], VT.x, m), lerp(this.grab[1], VT.y, m), lerp(this.grab[2], VT.z, m)];
      if (type === 'gkthrow' || type === 'punt') { g = M(ball.x, ball.y, ball.z); one = type === 'gkthrow' ? 1 : 0; } g[1] = Math.max(g[1], (0.115 - s.y) / k);
      this.ballPos = { x: s.x + k * (g[2] * fx + g[0] * fz), y: s.y + k * g[1], z: s.z + k * (g[2] * fz - g[0] * fx) }; if (type === 'gkthrow' || type === 'punt') this.ballPos = null;
    } else { const q = this.aim; g = M(q.x, q.y, q.z); w = q.w; one = q.one || 0; this.tight = q.tight; this.grab = null; }
    if (one) two = false;
    // palms either side of the ball; the wrist sits a hand's length short of it
    VT.set(1, 0, 0).applyQuaternion(ch.q); const gap = (this.aim?.tight && !held ? 0.045 : 0.105) / k; for (const side of [1, -1]) {
      if (!two && side !== one) { if (this.aim?.w && !held) { const i = side > 0 ? D.armR : D.armL; out[i + 1] = lerp(out[i + 1], 0.9, w * 0.5); } continue; }
      const sg = side > 0 ? -1 : 1, i0 = side > 0 ? D.armR : D.armL, px = g[0] + (two ? VT.x * sg * gap : 0), py = Math.max((0.07 - s.y) / k, g[1] + (two ? VT.y * sg * gap : 0)), pz = g[2] + (two ? VT.z * sg * gap : 0), pole = held ? POLE : undefined;
      // The palm goes on the ball, and the palm sits a little way past the wrist along the forearm.
      VS.set(sg * 0.2, 0.17, 0.02).applyQuaternion(ch.q).add(ch.o); VS.set(px - VS.x, py - VS.y, pz - VS.z).normalize(); for (let i = 0; i < 5; i++) ARM0[i] = out[i0 + i];
      for (let n = 0; n < 3; n++) VS.lerp(armIK(out, ch, side, px - VS.x * PALM, py - VS.y * PALM, pz - VS.z * PALM, 1, pole), n ? 0.5 : 0.8).normalize(); const tx = px - VS.x * PALM, ty = py - VS.y * PALM, tz = pz - VS.z * PALM; for (let i = 0; i < 5; i++) out[i0 + i] = ARM0[i]; armIK(out, ch, side, tx, ty, tz, w, pole);
    }
  }

  ballIK(p, s, ball, a, ctx, k, out) {
    let w = 0, side = this.foot, behind = 0.13, ty = 0.09;
    if (a && a.strike !== undefined && a.type !== 'header' && a.type !== 'throwin' && a.type !== 'gkthrow') {
      const t = a.t + (ctx.ahead || 0) - a.strike;
      if (!a.missed) w = t < 0 ? smoothstep(-0.09, -0.005, t) : 1 - smoothstep(0.005, 0.07, t);
      if (t >= 0) this.hitAt ??= { x: ball.x, y: ball.y, z: ball.z }; else this.hitAt = null;
    } else {
      this.hitAt = null;
      if (p.touchPulse > 0.06 && ctx.ballLive) { side = p.lastTouchFoot; w = Math.sin(clamp01((0.24 - p.touchPulse) / 0.18) * Math.PI) * 0.75; }
      else if (p.trapPulse > 0.12) { side = p.lastTouchFoot; w = 0.5; }
    }
    this.footW = damp(this.footW, w, w > this.footW ? 60 : 22, ctx.dt);
    if (this.footW < 0.03) return;
    const b = this.hitAt || ball, dx = b.x - s.x, dz = b.z - s.z, fx = Math.cos(s.heading), fz = Math.sin(s.heading);
    const zz = (dx * fx + dz * fz) / k, xx = -(dx * -fz + dz * fx) / k, d = Math.hypot(xx, zz);
    if (d > 1.05 || b.y > 1.2) return;
    legIK(out, side, xx * (1 - 0.06 / Math.max(d, 0.1)), Math.max(ty, (b.y - 0.06) / k + 0.06), zz - behind, this.footW * clamp01((1.1 - d) / 0.25));
  }
}

/** A stand-in with the fields Animator reads, for the referee and menu models. */
export function puppet(data) { return { data, x: 0, y: 0, z: 0, vx: 0, vz: 0, ax: 0, az: 0, action: null, touchPulse: 0, trapPulse: 0, lastTouchFoot: 1, fitness: 1, stun: 0, isGK: false, fx: 1, fz: 0 }; }
