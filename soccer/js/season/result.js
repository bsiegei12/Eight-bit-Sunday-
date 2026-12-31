// result.js - one form for every result. A match played in 3D, one worked out on paper, or half of each: all end up as the same record.
import { rating, allPlayers, played } from '../sim/rating.js';
import { L, LINE } from './quick.js';

const BACK = new Set(['GK', 'CB', 'LB', 'RB']);

/** One player's numbers in a 3D match. */
export function lineFor(p, M, from = 0, end = Math.floor(M.clock)) {
  const q = p.stats, ga = p.team.opp.goals, on = Math.round(p.on || 0), min = Math.max(0, Math.min(end, Math.round(p.off ?? end)) - on), red = p.sentOff && (p.yellow > 1 || M.log.some(e => e.type === 'red' && e.player === p));
  return Object.assign(new Array(LINE.length).fill(0), { [L.apps]: 1, [L.starts]: on <= from && !from ? 1 : 0, [L.mins]: Math.max(1, min), [L.goals]: q.goals, [L.assists]: q.assists, [L.shots]: q.shots, [L.onTarget]: q.onTarget, [L.keyPasses]: q.keyPasses, [L.tackles]: q.tackles, [L.interceptions]: q.interceptions, [L.saves]: q.saves, [L.conceded]: q.conceded, [L.cleanSheets]: ga === 0 && min >= 60 && BACK.has(p.slot.pos) ? 1 : 0, [L.yellow]: M.log.some(e => !e.pre && e.type === 'yellow' && e.player === p) ? 1 : 0, [L.red]: red ? 1 : 0, [L.rating]: Math.round(rating(p, M) * 100), [L.passes]: q.passes, [L.passesOk]: q.passesOk, [L.xg]: Math.round(q.xg * 100) });
}
/** What has happened so far in a 3D match, as a record. Goals from before somebody took over (`pre`) are left out. */
export function fromMatch(M) {
  const over = M.phase === 'fulltime', end = over ? (M.half > 2 ? 120 : 90) : Math.max(M.from || 0, Math.min(Math.floor(M.clock), M.halfEnd)), from = Math.round(M.from || 0), at = e => e.m, tot = M.teams[0].stats.possession + M.teams[1].stats.possession || 1;
  const res = { x: M.teams.map(t => t.goals), ht: M.htScore || null, goals: [], cards: [], subs: [], inj: [], st: [], men: [], from, end }; if (over && M.half > 2) res.e = 1; if (M.pens) res.p = M.pens.slice();
  for (const e of M.log) {
    if (e.pre) continue; if (e.type === 'goal') res.goals.push([at(e), e.side, e.player?.id || 0, e.assistBy?.id || 0, e.own ? 'og' : e.pen ? 'pen' : '']); else if (e.type === 'yellow' || e.type === 'red') res.cards.push([at(e), e.side, e.player.id, e.type === 'red' ? 'r' : 'y']);
    else if (e.type === 'sub') res.subs.push([at(e), e.side, e.player.id, e.off.id]); else if (e.type === 'injury') res.inj.push([e.player.id, e.player.injury?.name || 'Knock', e.player.injury?.days || 3, at(e), e.side]);
  }
  for (const t of M.teams) {
    const s = t.stats; res.st.push({ shots: s.shots, onTarget: s.onTarget, poss: Math.round(s.possession / tot * 100), corners: s.corners, fouls: s.fouls, offsides: s.offsides, xg: Math.round(s.xg * 100) / 100, passes: s.passes, passesOk: s.passesOk });
    for (const p of allPlayers(t)) {
      const on = Math.round(p.on || 0), min = Math.min(end, Math.round(p.off ?? end)) - on; if (min <= 0 && !played(p)) continue; const line = lineFor(p, M, from, end);
      res.men.push({ id: p.id, side: t.side, pos: p.slot.pos, line, fit: p.fitness });
    }
  }
  return crown(res);
}
/** Put two parts of one match together. The second part continues the first. */
export function merge(a, b) {
  const la = (a.end ?? 90) - (a.from || 0), lb = Math.max(1, (b.e ? 120 : 90) - (a.end ?? 45)), men = new Map(a.men.map(m => [m.id, { ...m, line: m.line.slice() }]));
  for (const m of b.men) { const w = men.get(m.id); if (!w) { men.set(m.id, { ...m, line: m.line.slice() }); continue; } const x = w.line, y = m.line, T = Math.max(1, x[L.mins] + y[L.mins]), r = Math.max(300, Math.min(1000, 640 + (x[L.rating] - 640) * (x[L.mins] / T) ** 0.75 + (y[L.rating] - 640) * (y[L.mins] / T) ** 0.75)); for (let i = 0; i < x.length; i++) x[i] += y[i]; x[L.apps] = 1; x[L.starts] = Math.min(1, x[L.starts]); x[L.rating] = Math.round(r); x[L.yellow] = Math.min(1, x[L.yellow]); w.fit = m.fit ?? w.fit; }
  const st = [0, 1].map(i => { const p = a.st?.[i], q = b.st?.[i]; if (!p || !q) return p || q; const o = {}; for (const k in p) o[k] = k === 'poss' ? Math.round((p.poss * la + q.poss * lb) / (la + lb)) : Math.round((p[k] + q[k]) * 100) / 100; return o; });
  const r = { ...b, ht: a.ht || b.ht, goals: [...a.goals, ...b.goals], cards: [...a.cards, ...b.cards], subs: [...a.subs, ...b.subs], inj: [...a.inj, ...b.inj], st, men: [...men.values()], from: a.from || 0, end: b.end };
  for (const m of r.men) { const ga = r.x[1 - m.side]; m.line[L.cleanSheets] = ga === 0 && m.line[L.mins] >= 60 && BACK.has(m.pos) ? 1 : 0; } return crown(r);
}
/** Name the best player. */
export function crown(r) { let b = null; for (const m of r.men) { m.line[L.motm] = 0; if (m.line[L.mins] > 20 && (!b || m.line[L.rating] > b.line[L.rating])) b = m; } if (b) { b.line[L.motm] = 1; r.motm = b.id; } return r; }
/** The timeline of a record in the form the match screens use. name: id → short name. */
export function logOf(r, name) {
  const ev = [...r.goals.map(g => ({ type: 'goal', m: g[0], side: g[1], name: name(g[2]), id: g[2], assist: g[3] ? name(g[3]) : null, own: g[4] === 'og', pen: g[4] === 'pen' })), ...r.cards.map(c => ({ type: c[3] === 'r' ? 'red' : 'yellow', m: c[0], side: c[1], name: name(c[2]), id: c[2] })), ...r.subs.map(s => ({ type: 'sub', m: s[0], side: s[1], name: name(s[2]), out: name(s[3]), id: s[2] })), ...r.inj.map(i => ({ type: 'injury', m: i[3], side: i[4], name: name(i[0]), id: i[0] }))];
  return ev.map(e => ({ ...e, plus: 0, pre: 1 })).sort((a, b) => a.m - b.m);
}
