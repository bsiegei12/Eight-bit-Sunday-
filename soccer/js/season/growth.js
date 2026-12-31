// growth.js - how players change over the years: progress, decline, retirement, contracts running out, young players coming through.
import { clamp } from '../core/math.js';
import { db } from '../data/db.js';
import { makePerson } from '../data/people.js';
import { LEAGUES } from './rules.js';
import { ymd } from './cal.js';
import { wageOf } from './money.js';

export const PEAK = { GK: 31, CB: 28.5, CDM: 28, CM: 27.5, CAM: 27, LB: 27, RB: 27, LM: 26.5, RM: 26.5, LW: 26.5, RW: 26.5, ST: 27.5 }, FALL = { GK: 34.5, CB: 31.5, CDM: 31, CM: 31, CAM: 30.5, LB: 30, RB: 30, LM: 29.5, RM: 29.5, LW: 29.5, RW: 29.5, ST: 30.5 };
export const yearsOf = (p, day) => (day - p.dob) / 365.25;
/** How fast a player can improve in a year at this age, as a share of what is left to his potential. */
export const pace = a => (a < 17 ? 0.24 : a < 19 ? 0.3 : a < 21 ? 0.36 : a < 23 ? 0.38 : a < 25 ? 0.36 : a < 27 ? 0.3 : 0.2);
/** What a year of age takes away. */
export const loss = (a, pos) => Math.max(0, (a - FALL[pos]) * 0.62 + 0.3);

export function develop(W) {
  for (const p of W.p.values()) {
    if (p.tag === 'user') continue; const a = yearsOf(p, W.day), play = clamp(p.min / 290, 0, 1.15), k = W.hooks.train?.(p) ?? 1, r = 0.7 + W.rng.next() * 0.6; p.min = 0;
    if (a < PEAK[p.pos] && p.pot > p.o) p.o = Math.min(p.pot, p.o + (p.pot - p.o) * pace(a) / 12 * (0.5 + 0.85 * play) * r * k);
    if (a < 24) { const f = p.form || 0; p.pot = clamp(p.pot + (play > 0.5 ? clamp(f, -1, 1) * 0.05 : play < 0.15 && a > 19 ? -0.06 : 0), p.o, 95); } if (a > FALL[p.pos]) { p.o = Math.max(40, p.o - loss(a, p.pos) / 12 * (1.15 - 0.25 * play) * r / Math.max(0.7, k)); p.pot = Math.min(p.pot, Math.max(p.o, p.pot - 0.05)); }
    p.o = Math.round(p.o * 1000) / 1000;
  }
}
export function retire(W) {
  const gone = []; for (const p of [...W.p.values()]) { if (p.tag === 'user') continue; const a = yearsOf(p, W.day) - (p.pos === 'GK' ? 2.5 : 0); let q = a < 33 ? 0 : a < 34 ? 0.06 : a < 35 ? 0.14 : a < 36 ? 0.28 : a < 37 ? 0.45 : a < 38 ? 0.62 : a < 40 ? 0.8 : 0.94; if (p.o > 80) q *= 0.55; if (!p.club && !p.clubName && a > 31) q += 0.35; if (!p.club && !p.clubName && W.day - p.joined > 250) q += p.o < 64 ? 0.85 : p.o < 72 ? 0.5 : 0.2; if (W.rng.chance(q)) { gone.push(p); if (W.hooks.retired?.(p) === false) continue; W.remove(p); } } W.gone = gone.filter(p => p.o >= 74 || (p.caps || 0) >= 50).sort((a, b) => b.o - a.o).slice(0, 30).map(p => [p.name, p.age, p.nation]); return gone;
}
/** Contracts that end on 30 June and loans that are over. */
export function expire(W) { for (const p of [...W.p.values()]) { if (p.loan && p.loan.until <= W.day) { const home = p.loan.from; W.move(p, W.c.has(home) ? home : '', { loan: 1 }); p.loan = null; } if (p.club && p.until <= W.day && p.tag !== 'user') { if (W.hooks.expired?.(p) === false) continue; W.move(p, ''); p.clubName = ''; } } }

/** Every summer two or three young players join each club; now and then one of them is special. */
export function intake(W) {
  W.trim = clamp((W.trim || 0) - (top(W) - (W.base ||= top(W))) * 0.7, -7, 3);
  for (const c of W.c.values()) {
    if (W.hooks.youth?.(c) === false) continue; const lvl = level(c), n = c.lg ? 2 + (W.rng.chance(0.4) ? 1 : 0) : 1, N = db.nations.get(c.nat); for (let i = 0; i < n; i++) W.addYouth(c, lvl, N);
    while (c.squad.length > 31) { const out = c.squad.filter(p => W.year && yearsOf(p, W.day) > 20.5).sort((a, b) => a.o + (a.age < 23 ? (a.pot - a.o) * 0.5 : 0) - b.o - (b.age < 23 ? (b.pot - b.o) * 0.5 : 0))[0]; if (!out || W.hooks.mineClub?.(c.id)) break; W.move(out, ''); out.clubName = ''; }
  }
}
/** Average of the best 600 players in the world. New generations are made a little weaker or stronger so that it stays where it began. */
export const top = W => { const l = [...W.p.values()].map(p => p.o).sort((a, b) => b - a).slice(0, 600); return l.reduce((s, v) => s + v, 0) / l.length; };
export const level = c => { const l = c.squad.map(p => p.o).sort((a, b) => b - a).slice(0, 14); return l.length ? l.reduce((s, v) => s + v, 0) / l.length : (LEAGUES[c.lg]?.rep || 60) * 0.5 + 30; };
const WANT = ['GK', 'CB', 'CB', 'LB', 'RB', 'CDM', 'CM', 'CM', 'CAM', 'LW', 'RW', 'ST', 'ST'];
export function youngster(W, c, lvl, N, { age = 16.2 + W.rng.next() * 2, boost = 0, pos = W.rng.pick(WANT) } = {}) {
  const r = W.rng, abroad = r.chance(0.16) ? r.pick(['BRA', 'FRA', 'ARG', 'SEN', 'NGA', 'ESP', 'GER', 'NED', 'POR', 'CIV', 'DEN', 'USA', 'BEL', 'GHA']) : null, nat = abroad || N?.code || 'ENG', star = r.chance(0.045), pot = clamp(lvl - 3 + (W.trim || 0) + boost + r.gauss(5) + (star ? 8 + r.next() * 5 : 0), 48, 94), ovr = clamp(pot - 12 - (19 - age) * 3.2 + r.gauss(2.4), 40, 76);
  return makePerson(r, { id: W.newId('y'), nation: nat, pool: db.poolOf(nat), pos, ovr: Math.min(ovr, pot - 2), age, day: W.day, potential: pot });
}
