// constants.js - pitch geometry (metres) and simulation-wide numbers.
// World axes: x runs goal to goal, z runs touchline to touchline, y is up. The centre spot is the origin.

export const PITCH = { L: 105, W: 68, HL: 52.5, HW: 34 };
export const GOAL = { HW: 3.66, H: 2.44, DEPTH: 2.0, TOP_DEPTH: 0.9, POST_R: 0.06 };
export const BOX = { D: 16.5, HW: 20.16 };
export const SIX = { D: 5.5, HW: 9.16 };
export const PEN_SPOT = 11;
export const CIRCLE_R = 9.15;

export const BALL_R = 0.11;
export const GRAVITY = 9.81;

export const TICK = 1 / 60;

/** Difficulty levels change how well and how quickly the CPU thinks, not the laws of physics. */
export const DIFFICULTY = [
  { id: 'rookie', name: 'Rookie', react: 0.52, noise: 0.42, passErr: 1.65, shotErr: 1.55, press: 0.55, tackle: 0.55, keeper: 0.80, pace: 0.93, tempo: 1.55, adapt: 0.0, cut: 0.55, mark: 2.2, desc: 'Slow to react, loose passing. Learn the controls here.' },
  { id: 'amateur', name: 'Amateur', react: 0.36, noise: 0.28, passErr: 1.3, shotErr: 1.28, press: 0.75, tackle: 0.75, keeper: 0.92, pace: 0.97, tempo: 1.25, adapt: 0.25, cut: 0.7, mark: 1.6, desc: 'Gives you time on the ball but punishes big mistakes.' },
  { id: 'pro', name: 'Professional', react: 0.24, noise: 0.16, passErr: 1.0, shotErr: 1.0, press: 1.0, tackle: 1.0, keeper: 1.0, pace: 1.0, tempo: 1.0, adapt: 0.6, cut: 1.0, mark: 0, desc: 'A fair contest. Players perform to their ratings.' },
  { id: 'elite', name: 'Elite', react: 0.15, noise: 0.08, passErr: 0.82, shotErr: 0.85, press: 1.2, tackle: 1.2, keeper: 1.06, pace: 1.0, tempo: 0.85, adapt: 0.85, cut: 1.12, mark: -0.3, desc: 'Presses hard, passes quickly and spots your habits.' },
  { id: 'icon', name: 'Icon', react: 0.09, noise: 0.03, passErr: 0.68, shotErr: 0.72, press: 1.35, tackle: 1.35, keeper: 1.12, pace: 1.0, tempo: 0.72, adapt: 1.0, cut: 1.22, mark: -0.5, desc: 'Ruthless. Reads your patterns and shuts them down.' },
];
