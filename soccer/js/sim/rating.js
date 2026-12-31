// rating.js - a 3 to 10 match rating per player from what he actually did, and the reports built on it.
import { clamp } from '../core/math.js';

export function rating(p, m) {
  const s = p.stats, t = p.team, acc = s.passes > 3 ? s.passesOk / s.passes : 0.75, back = p.slot.line === 'def' || p.isGK, on = Math.max(0, (p.off ?? Math.min(m.clock, m.halfEnd)) - (p.on || 0)), share = clamp(on / 60, 0.25, 1);
  let r = 6.3 + s.goals * 1.05 + s.assists * 0.7 + s.onTarget * 0.1 + s.keyPasses * 0.09 + s.dribbles * 0.05 + (acc - 0.75) * 1.5 * share + Math.min(s.passesOk, 45) * 0.008 + s.tackles * 0.09 + s.interceptions * 0.09 + s.blocks * 0.12 + s.clearances * 0.03 - s.lost * 0.035 - s.fouls * 0.1 - p.yellow * 0.3 - (p.sentOff ? 1.6 : 0);
  if (p.isGK) r += s.saves * 0.34 - s.conceded * 0.34;
  if (back && on > 55 && t.opp.goals === 0) r += 0.55 * share; else if (back) r -= t.opp.goals * 0.11 * share;
  if (m.phase === 'fulltime') r += (t.goals > t.opp.goals ? 0.25 : t.goals < t.opp.goals ? -0.2 : 0) * share;
  return clamp(r, 3, 10);
}
export const allPlayers = t => [...t.players, ...(t.off || [])];
export const played = p => p.stats.dist > 60 || p.off !== undefined;
export function bestOf(m) { let b = null, s = -1; for (const t of m.teams) for (const p of allPlayers(t)) { const r = rating(p, m); if (r > s) { s = r; b = p; } } return { p: b, r: s }; }

/** "2 goals, 1 assist": the short version of a player's afternoon. */
export function summary(p) {
  const s = p.stats, n = (v, one, many = one + 's') => (v ? `${v} ${v === 1 ? one : many}` : null);
  if (p.isGK) return [n(s.saves, 'save'), n(s.conceded, 'conceded', 'conceded') || 'clean sheet'].filter(Boolean).join(', ');
  return [n(s.goals, 'goal'), n(s.assists, 'assist'), n(s.keyPasses, 'key pass', 'key passes'), n(s.tackles + s.interceptions, 'ball won', 'balls won'), `${s.passesOk} of ${s.passes} passes`].filter(Boolean).slice(0, 3).join(', ');
}
