// talk.js - what the assistant or the manager says at half time. Every remark comes from numbers of the match that is being played.
import { lineFor } from '../season/result.js';
import { rating } from '../sim/rating.js';
import { L } from '../season/quick.js';
import { plural } from '../core/text.js';

/** Remarks for a manager. S: [mine, theirs] = { shots, onTarget, xg, poss, goals }, men: [{ name, fit, yellow }] */
export function advice(S, men, half = 1) {
  const [a, b] = S, out = [], gd = a.goals - b.goals; if (a.shots + b.shots > 1) { if (a.xg > b.xg * 1.6 && a.xg > 0.4) out.push(gd > 0 ? 'We deserve the lead: the better chances are ours.' : `We have the better chances, ${a.xg.toFixed(1)} expected goals to ${b.xg.toFixed(1)}. Keep going, it will come.`); else if (b.xg > a.xg * 1.6 && b.xg > 0.4) out.push(gd > 0 ? 'The score flatters us. They have had the better chances.' : 'They get through us too easily. A deeper line or a calmer tempo would help.'); else out.push('It is even. One good move can decide this.'); }
  if (a.poss < 38) out.push(`Only ${a.poss}% of the ball. Shorter passes would give the others a rest.`); else if (a.poss > 62 && a.shots < 5) out.push(`We have ${a.poss}% of the ball and do too little with it. More width, or a quicker tempo.`); if (a.shots > 5 && a.onTarget / a.shots < 0.3) out.push(`${plural(a.shots, 'shot')}, ${a.onTarget} on target. Let us work the ball closer before we shoot.`);
  const tired = men.filter(p => p.fit < 0.56).sort((x, y) => x.fit - y.fit), booked = men.filter(p => p.yellow); if (tired.length) out.push(`${tired.slice(0, 2).map(p => p.name).join(' and ')} ${tired.length === 1 ? 'looks' : 'look'} tired.`); if (booked.length) out.push(`${booked.slice(0, 2).map(p => p.name).join(' and ')} ${booked.length === 1 ? 'has' : 'have'} a yellow card. ${half === 1 ? 'Think about a change.' : 'Careful.'}`); if (gd <= -2 && out.length < 4) out.push('We are two behind: nothing to lose now. Go forward.'); return out.slice(0, 4);
}
/** The user's own player during a match: rating and which jobs are done. jobs: ids and tests from player.js */
export function myMatch(M, id, C) {
  const t = M.teams[C.live.side], p = [...t.active, ...(t.off || [])].find(q => q.id === id); if (!p) return null; let l = lineFor(p, M, C.live.at || 0); const r = { x: [M.teams[0].goals, M.teams[1].goals] }; return { p, line: l, rating: rating(p, M), jobs: C.jobsNow(l, r, C.live.side), mins: l[L.mins] };
}
/** The manager to the user's player at half time. */
export function wordFor(q) { const n = q.jobs.filter(j => j.ok).length, open = q.jobs.find(j => !j.ok), A = q.rating >= 7.6 ? 'Excellent first half. Keep doing exactly that.' : q.rating >= 6.8 ? 'Good so far. Keep asking for the ball.' : q.rating >= 6.2 ? 'You are in the match, but I want to see more of you.' : 'Wake up. I need far more from you after the break.'; return [A, n === q.jobs.length ? 'You have done everything I asked. Stay switched on.' : open ? `Still to do: ${open.text.toLowerCase()}.` : '']; }
