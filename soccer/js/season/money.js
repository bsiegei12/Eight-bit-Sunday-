// money.js - what players are worth and earn, and what clubs take in. All amounts are the game's own estimates in euros.
import { clamp } from '../core/math.js';
import { LEAGUES } from './rules.js';

const later = p => (p.pos === 'GK' ? 3 : p.pos === 'CB' ? 1 : 0);
/** Market value. day: today, for the time left on the contract. */
export function valueOf(p, day, lg) {
  const a = p.age - later(p), o = p.o + (p.age < 24 ? (p.pot - p.o) * 0.38 * Math.min(1, (24 - p.age) / 3) : 0), x = o - 75, base = Math.exp(2.4 + 0.1877 * x - 0.00122 * x * x) * 1e6;
  const age = a < 26 ? 1.15 : a < 29 ? 1 : a < 30 ? 0.85 : a < 31 ? 0.7 : a < 32 ? 0.55 : a < 33 ? 0.42 : a < 34 ? 0.3 : a < 35 ? 0.2 : 0.12, left = p.until ? (p.until - day) / 365 : 2, term = left < 0.5 ? 0.45 : left < 1 ? 0.65 : left < 2 ? 0.9 : left < 3 ? 1 : 1.06, L = LEAGUES[lg];
  return nice(base * age * term * (L ? 0.88 + L.rich * 0.14 : 0.9));
}
/** Weekly wage a player of this level expects at a club in this league. */
export function wageOf(o, lg, rep = 70) { const x = o - 75, L = LEAGUES[lg]; return nice(Math.exp(10.78 + 0.1537 * x - 0.00104 * x * x) * (0.5 + (L ? L.rich : 0.4) * 0.55) * (0.75 + rep / 280)); }
/** Two significant figures, three above a million. */
export function nice(v) { if (v <= 0) return 0; const k = 10 ** (Math.floor(Math.log10(v)) - (v >= 1e6 ? 2 : 1)); return Math.round(v / k) * k; }
export const ticket = rep => 9 + Math.max(0, rep - 40) ** 1.35 * 0.32;
export const commercial = rep => Math.exp(0.0975 * rep - 3.87) * 1e6;
/** Expected yearly income: television and prizes, tickets, sponsors. */
export function income(c, place = 0.5) { const L = LEAGUES[c.lg] || {}, gate = c.team.capacity * fill(c) * ticket(c.rep) * 22; return { tv: (L.pot || 1) * 1e6 * (1.3 - place * 0.6), gate, sponsors: commercial(c.rep) }; }
/** Running a club costs more than its players: grounds, staff, travel. */
export const upkeep = c => (c.inc || 0) * 0.27 / 52;
export const fill = c => clamp(0.62 + (c.rep - 55) * 0.009 + (c.form || 0) * 0.05, 0.35, 0.99);
