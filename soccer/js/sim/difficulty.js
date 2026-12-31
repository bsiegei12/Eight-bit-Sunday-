// difficulty.js - how good the opposition is and how much help the player gets.
// A level changes behaviour: how fast the CPU reads the game, how often it loses concentration, what it is able to
// think of on the ball. It never touches the players' ratings. Nine sliders sit on top; each level is a preset for them.
import { clamp, clamp01, lerp } from '../core/math.js';

/**
 * CPU behaviour per level.
 * noise: how badly options are judged   wit: range of ideas (0 = short passes and hopeful shots, 1 = everything)
 * passErr / touch: execution error      press / tackle: how eagerly the carrier is closed down and challenged
 * cut: share of passes read             lapse: chance per second that a defender switches off
 * tempo: time taken on the ball         runs: movement ahead of the ball      adapt: learns your habits
 * mates: the same numbers for the team-mates the CPU runs for you
 * help: tackling help for you, 0..1     auto: contain also pokes the ball away when it is there to be won
 */
export const LEVELS = [
  { id: 'rookie', name: 'Rookie', desc: 'For your first matches. Opponents stand off, react late and make mistakes. Passing, shooting and tackling are strongly assisted.',
    cpu: { noise: 0.66, wit: 0.05, passErr: 2.0, touch: 1.95, press: 0.16, tackle: 0.18, cut: 0.22, lapse: 0.22, tempo: 2.0, runs: 0.28, adapt: 0, pace: 0.88 },
    mates: { react: 0.12, noise: 0.07, press: 1, tackle: 1.05, cut: 1.4, runs: 1.5, support: 1, keeper: 1.13, pace: 1.02 }, help: 1, auto: true,
    sliders: { shoot: 95, pass: 92, sprint: 60, touch: 8, mark: 4, react: 4, oppShot: 9, keeper: 12, speed: 40 } },
  { id: 'amateur', name: 'Amateur', desc: 'Opponents keep their shape and pass more reliably, but still give you plenty of time on the ball.',
    cpu: { noise: 0.48, wit: 0.22, passErr: 1.65, touch: 1.65, press: 0.32, tackle: 0.32, cut: 0.38, lapse: 0.14, tempo: 1.68, runs: 0.46, adapt: 0.05, pace: 0.92 },
    mates: { react: 0.13, noise: 0.08, press: 1, tackle: 1.02, cut: 1.32, runs: 1.4, support: 0.92, keeper: 1.1, pace: 1.015 }, help: 0.85, auto: true,
    sliders: { shoot: 86, pass: 86, sprint: 57, touch: 16, mark: 15, react: 15, oppShot: 19, keeper: 25, speed: 44 } },
  { id: 'semi', name: 'Semi-Pro', desc: 'A balanced contest. Organised without the ball, sensible with it, and beatable with patient football.',
    cpu: { noise: 0.33, wit: 0.45, passErr: 1.36, touch: 1.36, press: 0.52, tackle: 0.5, cut: 0.56, lapse: 0.08, tempo: 1.38, runs: 0.66, adapt: 0.18, pace: 0.955 },
    mates: { react: 0.15, noise: 0.09, press: 0.98, tackle: 1, cut: 1.22, runs: 1.26, support: 0.76, keeper: 1.07, pace: 1.01 }, help: 0.64, auto: true,
    sliders: { shoot: 73, pass: 74, sprint: 53, touch: 28, mark: 29, react: 31, oppShot: 31, keeper: 38, speed: 47 } },
  { id: 'pro', name: 'Professional', desc: 'Close to the real thing. Better positions, better decisions, better finishing, and less help for you.',
    cpu: { noise: 0.21, wit: 0.72, passErr: 1.13, touch: 1.12, press: 0.78, tackle: 0.76, cut: 0.8, lapse: 0.035, tempo: 1.15, runs: 0.86, adapt: 0.42, pace: 0.985 },
    mates: { react: 0.18, noise: 0.105, press: 0.94, tackle: 0.96, cut: 1.12, runs: 1.12, support: 0.56, keeper: 1.03, pace: 1 }, help: 0.38, auto: false,
    sliders: { shoot: 58, pass: 59, sprint: 50, touch: 40, mark: 44, react: 48, oppShot: 44, keeper: 48, speed: 50 } },
  { id: 'world', name: 'World Class', desc: 'Presses in packs, moves the ball quickly and reads what you are about to do.',
    cpu: { noise: 0.12, wit: 0.95, passErr: 0.95, touch: 0.95, press: 1.02, tackle: 1.02, cut: 1, lapse: 0.01, tempo: 0.98, runs: 1.02, adapt: 0.7, pace: 1 },
    mates: { react: 0.21, noise: 0.12, press: 0.9, tackle: 0.92, cut: 1.04, runs: 1.02, support: 0.42, keeper: 1, pace: 1 }, help: 0.16, auto: false,
    sliders: { shoot: 43, pass: 44, sprint: 50, touch: 50, mark: 58, react: 66, oppShot: 55, keeper: 58, speed: 50 } },
  { id: 'legend', name: 'Legendary', desc: 'Consistent, ruthless, and it changes its game plan to stop yours.',
    cpu: { noise: 0.05, wit: 1, passErr: 0.76, touch: 0.78, press: 1.26, tackle: 1.22, cut: 1.16, lapse: 0, tempo: 0.82, runs: 1.18, adapt: 1, pace: 1 },
    mates: { react: 0.23, noise: 0.14, press: 0.88, tackle: 0.9, cut: 0.98, runs: 1, support: 0.35, keeper: 1, pace: 1 }, help: 0, auto: false,
    sliders: { shoot: 29, pass: 30, sprint: 50, touch: 58, mark: 76, react: 86, oppShot: 69, keeper: 69, speed: 50 } },
];
/** Nobody at the controls: both sides simply play to their ratings. */
export const NEUTRAL = { noise: 0.15, wit: 0.88, passErr: 1, touch: 1, press: 1, tackle: 1, cut: 1, lapse: 0.012, tempo: 1, runs: 1, adapt: 0.6, pace: 1, react: 0.237, mark: 0.036, lagMark: 0.042, shotErr: 0.984, keeper: 1, support: 0.4 };
export const levelById = id => LEVELS.find(l => l.id === id) || LEVELS[{ elite: 4, icon: 5 }[id] ?? 1];

export const SLIDERS = [
  { id: 'shoot', name: 'Shooting assistance', low: 'Manual', high: 'Full', desc: 'Steers your shots toward the open corner, keeps them down and trims the scatter.' },
  { id: 'pass', name: 'Passing assistance', low: 'Manual', high: 'Full', desc: 'Finds the team-mate you mean from a rough direction, weighs the pass and trims the error.' },
  { id: 'sprint', name: 'Your sprint speed', low: 'Slower', high: 'Faster', desc: 'Top speed of your team. 50 is true to the ratings.' },
  { id: 'touch', name: 'First-touch error', low: 'Perfect', high: 'Heavy', desc: 'How far the ball can bounce off your players and how often a sprint touch gets away.' },
  { id: 'mark', name: 'Opponent marking', low: 'Loose', high: 'Tight', desc: 'How close defenders stay to your players.' },
  { id: 'react', name: 'Opponent reactions', low: 'Slow', high: 'Instant', desc: 'How quickly the CPU responds to passes, turns and loose balls.' },
  { id: 'oppShot', name: 'Opponent shot accuracy', low: 'Wild', high: 'Clinical', desc: 'How well the CPU finishes.' },
  { id: 'keeper', name: 'Opponent goalkeeper', low: 'Beatable', high: 'Superb', desc: 'Reactions, reach and handling of the keeper you shoot at.' },
  { id: 'speed', name: 'Game speed', low: 'Slower', high: 'Faster', desc: 'Speed of the whole match.' },
];

const mix = (a, b, t) => { const o = {}; for (const k of Object.keys(a)) o[k] = typeof a[k] === 'number' ? lerp(a[k], b[k], t) : a[k]; return o; };
/** Two-sided slider: `lo` at 0, `mid` at 50, `hi` at 100. */
const bend = (v, lo, mid, hi) => (v < 50 ? lerp(lo, mid, v / 50) : lerp(mid, hi, (v - 50) / 50));

/** A point between levels, 0 = Rookie to 5 = Legendary. Used directly by adaptive difficulty. */
function blend(x) {
  const i = clamp(Math.floor(x), 0, LEVELS.length - 1), j = Math.min(i + 1, LEVELS.length - 1), t = clamp01(x - i), a = LEVELS[i], b = LEVELS[j];
  return { cpu: mix(a.cpu, b.cpu, t), mates: mix(a.mates, b.mates, t), sliders: mix(a.sliders, b.sliders, t), help: lerp(a.help, b.help, t), auto: (t < 0.5 ? a : b).auto };
}

/**
 * Everything the simulation needs to know about difficulty.
 * @param level   level id, or a number 0..5
 * @param sliders overrides, only the ones the player has changed
 * @param solo    the user has one player only: both teams play close to their ratings, and the level shows where it meets the user
 */
export function makeProfile(level = 'pro', sliders = null, solo = false) {
  const x = typeof level === 'number' ? clamp(level, 0, LEVELS.length - 1) : LEVELS.indexOf(levelById(level));
  const b = blend(x), s = { ...b.sliders, ...(sliders || {}) }, A = s.shoot / 100, P = s.pass / 100;
  const cpu = {
    ...b.cpu, react: bend(s.react, 0.74, 0.29, 0.07), mark: bend(s.mark, 4.4, 0.1, -0.7), lagMark: bend(s.mark, 0.6, 0.05, -0.05),
    shotErr: bend(s.oppShot, 2.5, 1, 0.6), keeper: bend(s.keeper, 0.5, 0.97, 1.24), support: 0.4,
  };
  const mates = { ...b.mates, wit: 1, passErr: lerp(1.25, 0.55, P), shotErr: lerp(1.2, 0.5, A), touch: s.touch / 50, lapse: 0, tempo: 1, adapt: 0.35, mark: 0, lagMark: 0 };
  const near = (o, t) => { const r = { ...o }; for (const k of Object.keys(NEUTRAL)) if (typeof r[k] === 'number') r[k] = lerp(r[k], NEUTRAL[k], t); return r; };
  return {
    x, id: LEVELS[Math.round(x)].id, name: LEVELS[Math.round(x)].name, sliders: s, cpu: solo ? near(cpu, 0.82) : cpu, mates: solo ? near(mates, 0.9) : mates, duel: solo ? cpu : null,
    user: { shot: A, pass: P, shotErr: lerp(1.3, 0.3, A), passErr: lerp(1.35, 0.3, P), touch: s.touch / 50, sprint: bend(s.sprint, 0.92, 1, 1.09), help: b.help, auto: b.auto },
    speed: bend(s.speed, 0.78, 1, 1.2),
  };
}

/** Adaptive difficulty: where the next match should be pitched, given how the last one went. Only used when switched on. */
export function adaptLevel(x, { gf, ga, xgf = gf, xga = ga }) {
  const margin = clamp((gf - ga) * 0.7 + (xgf - xga) * 0.3, -4, 4);
  return clamp(x + (margin > 0.4 ? 0.12 + margin * 0.11 : margin < -0.4 ? -0.18 + margin * 0.13 : 0), 0, LEVELS.length - 1);
}
/** Small nudges during a match, so a one-sided game does not stay one-sided. */
export const adaptInMatch = (x, base, diff) => clamp(x + clamp(diff, -2, 2) * 0.2, Math.max(0, base - 0.8), Math.min(LEVELS.length - 1, base + 0.6));
