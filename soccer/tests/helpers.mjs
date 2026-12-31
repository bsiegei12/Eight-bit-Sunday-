import { Match } from '../js/sim/match.js';
import { TEAMS } from '../js/data/teams.js';
import { HumanController } from '../js/sim/controller.js';
export { Match, TEAMS, HumanController };
export const make = (o = {}) => new Match({ home: TEAMS[0], away: TEAMS[1], seed: 1, halfMinutes: 2, difficulty: 'pro', ...o });
/** Step until cond(m) or the time limit. Returns the events seen. */
export function until(m, cond, sec = 60, each) { const ev = []; for (let i = 0; i < sec * 60 && !cond(m); i++) { each?.(m); m.step(); ev.push(...m.drain()); } return ev; }
/** Put the ball on the ground at a player's feet in open play, everyone else far away. */
export function solo(m, p, x, z) {
  m.phase = 'play'; m.restart = null; m.passTo = null; m.players.forEach((q, i) => { q.resetTo(-q.team.dir * (q.isGK ? 51 : 46 - (i % 11)), q.isGK ? 0 : 31 * (i % 2 ? 1 : -1), 0); q.action = null; });
  m.players.forEach(q => { q.touchCd = 0; }); m.drain(); p.resetTo(x, z, p.team.dir > 0 ? 0 : Math.PI); m.ball.place(x + p.team.dir * 0.4, z); m.ball.owner = p; m.possTeam = p.team; m.rethink = true;
}
/** Identity check that does not try to print whole matches when it fails. */
export const same = (a, b) => { if (a !== b) throw new Error(`expected ${b?.name ?? b}, got ${a?.name ?? a}`); };
