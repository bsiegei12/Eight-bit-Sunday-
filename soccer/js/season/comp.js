// comp.js - runs a competition of any kind: fixtures, tables, draws and who goes through.
// Everything is plain data, so a competition can be saved exactly as it is.
//
// comp  = { key, id, type 'league|cup|cont|intl|po', fmt, name, year, nat, tie, teams, stages, m, n results so far, cur stage, champ, sc player stats }
// stage = { t: 'table', n name, groups [[club]], gn names, carry [stages that count too] } or { t: 'ko', n, ties [{ a, b, w, m [match index] }], legs }
// match = { i, k comp key, s stage, r round, d day, h, a, x [home, away] or null, e 1 after extra time, p [penalties], leg, tie, nt neutral ground, g goals }
import { LEAGUES, CUPS, PLAYOFFS, CONT, INTL, KO_NAMES } from './rules.js';
import { roundRobin, leaguePhase, openDraw, groupDraw, placeThirds, shuffle } from './draw.js';
import { day, roundDays, euroDates, nearest, weekday } from './cal.js';

export const compKey = (id, year) => `${id}:${year}`;
const base = (id, type, year, o) => ({ key: compKey(id, year), id, type, year, teams: [], stages: [], m: [], n: 0, cur: 0, champ: null, sc: {}, ...o });
function add(c, s, r, d, h, a, more) { const m = { i: c.m.length, k: c.key, s, r, d, h, a, x: null, ...more }; c.m.push(m); return m; }
const dateIn = (year, cal) => ([m, d]) => day(cal || m > 6 ? year : year + 1, m, d);

// ---------------------------------------------------------------- building

/** Matches of one round spread over a weekend or a midweek. The last round kicks off together. */
function spread(rng, d, i, mid, last) { if (last) return d; const w = rng.next(); return mid ? d - (w < 0.45 ? 1 : 0) : weekday(d) === 6 ? d + (w < 0.42 ? 1 : w > 0.95 ? -1 : 0) : d; }

/**
 * A league season. o: { rng, real: [[round, day, home, away, hs, as]], conf: club -> conference, keep: [days], keepMid: [days] }
 */
export function makeLeague(id, teams, year, o) {
  const L = LEAGUES[id], c = base(id, 'league', year, { name: L.name, nat: L.nat, fmt: L.fmt || '', tie: L.tie, teams: teams.slice() }), at = dateIn(year, L.cal), n = teams.length;
  const off = (L.off || []).filter(() => !L.offOnce || L.offOnce === year).map(([a, b, x, y]) => [day(year, a, b), day(a <= 6 || L.cal ? year : year + (x <= 6 ? 1 : 0), x, y)]);
  const span = { from: at(L.from), to: at(L.to), year, off, keep: o.keep, keepMid: o.keepMid, euro: ['ENG', 'ESP', 'ITA', 'GER', 'FRA', 'NED', 'POR', 'SCO'].includes(L.nat) };
  const lay = (s, rounds, sp, first = 1) => { const days = roundDays(rounds.length, sp); rounds.forEach((r, i) => r.forEach(([h, a], j) => add(c, s, first + i, spread(o.rng, days[i].day, j, days[i].mid, i > rounds.length - 2), h, a))); };
  if (L.fmt === 'mls') return makeMls(c, L, o, span);
  if (L.fmt === 'mex') {
    c.stages.push({ t: 'table', n: 'Apertura', groups: [teams.slice()] }); lay(0, roundRobin(teams, 1, o.rng), { ...span, to: day(year, 11, 8) });
    c.flip = c.m.map(m => [m.r, m.a, m.h]); return c;
  }
  c.stages.push({ t: 'table', n: L.fmt === 'split' ? 'Regular season' : 'League', groups: [teams.slice()] });
  if (o.real?.length) for (const [r, d, h, a, x, y] of o.real) add(c, 0, r, d, h, a, x === undefined || x === null ? null : { x: [x, y] });
  else if (L.fmt === 'split') { lay(0, roundRobin(teams, 3, o.rng).slice(0, (n - 1) * 3), { ...span, to: day(year + 1, 4, 11) }); }
  else lay(0, roundRobin(teams, L.legs, o.rng), span);
  c.m.sort((a, b) => a.d - b.d || a.r - b.r); c.m.forEach((m, i) => { m.i = i; }); c.n = c.m.filter(m => m.x).length; return c;
}

/** Two conferences. Everybody meets its own conference home and away and six from the other one; in 2026/27 only a 14-match season was played. */
function makeMls(c, L, o, span) {
  const E = c.teams.filter(t => o.conf(t) !== 'W'), W = c.teams.filter(t => o.conf(t) === 'W'), sprint = c.year === 2026; c.stages.push({ t: 'table', n: sprint ? 'Sprint season' : 'Regular season', groups: [E, W], gn: ['Eastern Conference', 'Western Conference'] });
  const e = roundRobin(E, sprint ? 1 : 2, o.rng), w = roundRobin(W, sprint ? 1 : 2, o.rng), rounds = Array.from({ length: Math.max(e.length, w.length) }, (_, i) => [...(e[i] || []), ...(w[i] || [])]);
  if (!sprint) { const x = shuffle(o.rng, E), y = shuffle(o.rng, W), k = Math.min(x.length, y.length); for (let r = 0; r < 6; r++) rounds.splice(3 + r * 5, 0, x.slice(0, k).map((t, i) => (r % 2 ? [y[(i + r) % k], t] : [t, y[(i + r) % k]]))); }
  const days = roundDays(rounds.length, sprint ? { ...span, from: day(2027, 2, 13), to: day(2027, 4, 25), off: [] } : span); rounds.forEach((r, i) => r.forEach(([h, a], j) => add(c, 0, i + 1, spread(o.rng, days[i].day, j, days[i].mid, i === rounds.length - 1), h, a)));
  return c;
}

/** A knockout cup. o: { rng, tierOf: club -> division, repOf } */
export function makeCup(id, teams, year, o) {
  const C = CUPS[id], c = base(id, 'cup', year, { name: C.name, nat: C.nat, teams: teams.slice() }); nextCupRound(c, teams, o, true); return c;
}
function nextCupRound(c, left, o, first) {
  const C = CUPS[c.id], size = 2 ** Math.floor(Math.log2(left.length)), pre = left.length - size, at = dateIn(c.year, C.cal); let pairs, byes = [], n = left.length;
  if (pre > 0) { const s = left.slice().sort((a, b) => (o.tierOf(b) - o.tierOf(a)) || (o.repOf(a) - o.repOf(b))), play = s.slice(0, pre * 2); byes = s.slice(pre * 2); pairs = openDraw(o.rng, play); n = size * 2; } else pairs = openDraw(o.rng, left);
  const back = Math.round(Math.log2(n)), D = C.dates, k = D.length - back, dd = D[Math.max(0, k)], shift = k < 0 ? k * 14 : 0, two = !!C.two?.includes(back) && dd.length > 2, names = C.names || [];
  const name = n <= 8 ? KO_NAMES[n] : names[names.length - (back - 3)] || (pre > 0 && first ? 'First round' : KO_NAMES[n] || 'First round');
  if (C.low) pairs = pairs.map(([a, b]) => (o.tierOf(a) < o.tierOf(b) ? [b, a] : [a, b]));
  addKo(c, name, pairs, { legs: two ? 2 : 1, days: [at(dd) + shift, two ? at(dd.slice(2)) : 0], neutral: n === 2, byes, r: 1, rng: o.rng, mid: true });
}

/** Add a knockout stage. In a two-legged tie the first named club is at home in the second leg. */
export function addKo(c, name, pairs, { legs = 1, days, neutral = false, byes = [], rng, r = 1, more = null, spreadDays = null }) {
  const s = c.stages.length, ties = pairs.map(([a, b]) => ({ a, b, w: null, m: [] })); c.stages.push({ t: 'ko', n: name, ties, legs, ...(byes.length ? { byes } : null), ...more });
  ties.forEach((t, i) => {
    const o = spreadDays ? spreadDays(i, ties.length) : ties.length > 2 && rng ? (rng.chance(0.5) ? 1 : 0) : 0;
    if (legs === 2) { t.m.push(add(c, s, r, days[0] + o, t.b, t.a, { leg: 1, tie: i }).i, add(c, s, r, days[1] + o, t.a, t.b, { leg: 2, tie: i }).i); }
    else t.m.push(add(c, s, r, days[0] + o, t.a, t.b, { tie: i, ...(neutral ? { nt: 1 } : null) }).i);
  });
  c.cur = s; return s;
}

/** Champions League, Europa League or Conference League. teams: 36 clubs, best seeds first. */
export function makeContinental(id, teams, year, o) {
  const C = CONT[id], c = base(id, 'cont', year, { name: C.name, nat: 'EUR', tie: ['gd', 'gf', 'ag', 'w', 'aw'], teams: teams.slice() }), D = euroDates(year); c.stages.push({ t: 'table', n: 'League phase', groups: [teams.slice()] });
  const days = C.games === 6 ? [...D.league.slice(1, 6), D.league[5] + 7] : D.league, thu = C.mid === 4;
  if (o.real?.length) for (const [r, d, h, a, x, y] of o.real) add(c, 0, r, d, h, a, x === undefined || x === null ? null : { x: [x, y] });
  else leaguePhase(o.rng, teams, C.games, o.nationOf).forEach((rd, r) => rd.forEach(([h, a], i) => add(c, 0, r + 1, days[r] + (thu ? 2 : r === C.games - 1 ? 1 : i % 2), h, a)));
  c.n = c.m.filter(m => m.x).length; return c;
}

/**
 * World Cup, European Championship or Copa América. o: { rng, groups: [[team]] or teams in seeding order, real: [[group round, day, home, away, x, y]] }
 */
export function makeTournament(id, year, o) {
  const T = INTL[id], start = day(year, ...T.from), groups = o.groups || groupDraw(o.rng, Array.from({ length: 4 }, (_, i) => o.teams.slice(i * T.groups, (i + 1) * T.groups)), T.groups, o.limit), letters = 'ABCDEFGHIJKL';
  const c = base(id, 'intl', year, { name: T.name, nat: 'INT', tie: id === 'copa' ? ['gd', 'gf', 'hp'] : ['hp', 'hd', 'hg', 'gd', 'gf'], teams: groups.flat() }); c.stages.push({ t: 'table', n: 'Group stage', groups, gn: groups.map((_, i) => `Group ${letters[i]}`) });
  if (o.real?.length) for (const [r, d, h, a, x, y] of o.real) add(c, 0, r, d, h, a, { nt: 1, ...(x === undefined || x === null ? null : { x: [x, y] }) });
  else groups.forEach((g, gi) => [[[0, 1], [2, 3]], [[0, 2], [3, 1]], [[3, 0], [1, 2]]].forEach((rd, r) => rd.forEach(([x, y], j) => { const per = Math.max(1, Math.ceil(T.groups / 6)); add(c, 0, r + 1, start + r * 6 + (r === 2 ? Math.floor(gi / Math.max(1, T.groups / 4)) : Math.floor((gi * 2 + j) / (per * 2 + 1)) % 6), g[x], g[y], { nt: 1 }); })));
  c.m.sort((a, b) => a.d - b.d); c.m.forEach((m, i) => { m.i = i; }); c.n = c.m.filter(m => m.x).length; return c;
}

/** Promotion and relegation play-offs. up / down: final tables (club ids) of the two divisions. */
export function makePlayoff(id, year, upper, lower, from) {
  const P = PLAYOFFS[id], c = base(id + 'po', 'po', year, { name: P.name, nat: LEAGUES[id].nat, src: id, A: upper, B: lower, from, step: 0 }); c.teams = [...new Set(P.steps.flatMap(s => s.t.flat()).filter(r => /^[AB]\d/.test(r)).map(r => ref(c, r)))].filter(Boolean); playoffStep(c); return c;
}
const place = (c, t) => { const i = c.B.indexOf(t); return i >= 0 ? 100 + i : c.A.indexOf(t); };
function ref(c, r) {
  if (r[0] === 'A') return c.A[r.slice(1) - 1]; if (r[0] === 'B') return c.B[r.slice(1) - 1];
  if (r[0] === 'W') { const [s, t] = r.slice(1).split('.').map(Number); return c.stages[s - 1].ties[t].w; }
  const w = c.stages[r.slice(2) - 1].ties.map(t => t.w).sort((a, b) => place(c, a) - place(c, b)); return r[0] === 'H' ? w[0] : w[w.length - 1];
}
function playoffStep(c) {
  const P = PLAYOFFS[c.src], S = P.steps[c.step], last = c.step === P.steps.length - 1, d = c.from + (c.lastDay ? 0 : 0), gap = S.legs === 2 ? 4 : 0; const day1 = c.step ? c.lastDay + (last ? 6 : 4) : d;
  addKo(c, S.n, S.t.map(t => t.map(r => ref(c, r))), { legs: S.legs || 1, days: [day1, day1 + gap], neutral: !!S.neutral, spreadDays: i => i % 2 }); c.lastDay = day1 + gap + 1; c.step++;
}

// ---------------------------------------------------------------- tables

const memo = new WeakMap();
const blank = id => ({ id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0, aw: 0, ag: 0, form: [] });
function tally(rows, m, side) {
  const [h, a] = m.x, H = rows.get(m.h), A = rows.get(m.a);
  if (H && side !== 'a') { H.p++; H.gf += h; H.ga += a; if (h > a) { H.w++; H.pts += 3; } else if (h < a) H.l++; else { H.d++; H.pts++; } H.form.push(h > a ? 'W' : h < a ? 'L' : 'D'); }
  if (A && side !== 'h') { A.p++; A.gf += a; A.ga += h; A.ag += a; if (a > h) { A.w++; A.aw++; A.pts += 3; } else if (a < h) A.l++; else { A.d++; A.pts++; } A.form.push(a > h ? 'W' : a < h ? 'L' : 'D'); }
}
/** Put clubs that are level into order, one rule after another. Head-to-head only counts once those clubs have all played each other. */
function separate(rows, tie, ms) {
  if (rows.length < 2) return rows; if (!tie.length) return rows; const [k, ...rest] = tie; let val;
  if (k[0] === 'h') {
    const ids = new Set(rows.map(r => r.id)), own = ms.filter(m => ids.has(m.h) && ids.has(m.a)); if (own.some(m => !m.x) || !own.length) return separate(rows, rest, ms);
    const mini = new Map(rows.map(r => [r.id, blank(r.id)])); for (const m of own) tally(mini, m); val = r => { const q = mini.get(r.id); return k === 'hp' ? q.pts : k === 'hd' ? q.gf - q.ga : q.gf; };
  } else val = r => r[k];
  const by = new Map(); for (const r of rows) { const v = val(r); (by.get(v) || by.set(v, []).get(v)).push(r); }
  return [...by.keys()].sort((a, b) => b - a).flatMap(v => separate(by.get(v), by.size > 1 && k[0] === 'h' ? tie : rest, ms));
}
/** The table of a stage. side: 'h' home matches only, 'a' away matches only. */
export function table(c, s = lastTable(c), g = 0, side = '') {
  let box = memo.get(c); if (!box || box.n !== c.n || box.m !== c.m.length) memo.set(c, box = { n: c.n, m: c.m.length, t: {} }); const key = s + '|' + g + side; if (box.t[key]) return box.t[key];
  const S = c.stages[s], ids = S.groups[g], rows = new Map(ids.map(id => [id, blank(id)])), ms = c.m.filter(m => (m.s === s || S.carry?.includes(m.s)) && (rows.has(m.h) || rows.has(m.a))), done = ms.filter(m => m.x).sort((a, b) => a.d - b.d);
  for (const m of done) tally(rows, m, side); const list = [...rows.values()]; for (const r of list) { r.gd = r.gf - r.ga; r.pts -= c.ded?.[r.id] || 0; }
  const by = new Map(); for (const r of list) (by.get(r.pts) || by.set(r.pts, []).get(r.pts)).push(r); let out = [...by.keys()].sort((a, b) => b - a).flatMap(p => separate(by.get(p), c.tie, ms));
  if (S.halves) out = S.halves.flatMap(h => out.filter(r => h.includes(r.id))); out.forEach((r, i) => { r.pos = i + 1; }); return box.t[key] = out;
}
export const lastTable = c => { for (let i = Math.min(c.cur, c.stages.length - 1); i >= 0; i--) if (c.stages[i].t === 'table') return i; return 0; };
/** Final or current order of a league, whatever its format. */
export function standings(c) {
  if (c.fmt === 'mls') { const s = c.stages[0]; return s.groups.flatMap((_, g) => table(c, 0, g)).sort((a, b) => b.pts - a.pts || b.w - a.w || b.gd - a.gd || b.gf - a.gf); }
  if (c.fmt === 'mex') { const t = new Map(c.teams.map(id => [id, blank(id)])); for (const m of c.m) if (m.x && c.stages[m.s].t === 'table') tally(t, m); const l = [...t.values()]; for (const r of l) r.gd = r.gf - r.ga; return l.sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf); }
  return table(c, lastTable(c));
}

// ---------------------------------------------------------------- playing

/** Goals over both legs from the point of view of this match: [home, away], or null for a single match. */
export function firstLeg(c, m) { if (m.leg !== 2) return null; const f = c.m[c.stages[m.s].ties[m.tie].m[0]]; return f.x ? [f.x[1], f.x[0]] : [0, 0]; }
/** What happens when this match is level at the end: { extraTime, penalties, aggregate }, or null if a draw stands. */
export function levelRules(c, m) {
  const S = c.stages[m.s]; if (S.t === 'table' || m.leg === 1) return null; const aggregate = firstLeg(c, m), P = c.type === 'po' ? PLAYOFFS[c.src] : null, final = S.ties.length === 1;
  if (c.fmt === 'mex' && !final) return { extraTime: false, penalties: false, aggregate, rank: true }; if (P?.rank) return { extraTime: true, penalties: false, aggregate, rank: true };
  if (c.type === 'cup' && CUPS[c.id].pens && !final) return { extraTime: false, penalties: true, aggregate }; if (c.type === 'intl' && INTL[c.id].pensEarly && !final) return { extraTime: false, penalties: true, aggregate };
  return { extraTime: true, penalties: true, aggregate };
}
/** Write down a result: { x: [home, away], e, p, g }. */
export function record(c, m, r) { m.x = r.x; if (r.e) m.e = 1; if (r.p) m.p = r.p; if (r.g) m.g = r.g; c.n++; const S = c.stages[m.s]; if (S.t === 'ko') { const t = S.ties[m.tie]; if (t.m.every(i => c.m[i].x)) t.w = winnerOf(c, m, t); } return m; }
function winnerOf(c, m, t) {
  const f = firstLeg(c, m) || [0, 0], h = m.x[0] + f[0], a = m.x[1] + f[1]; if (h !== a) return h > a ? m.h : m.a; if (m.p) return m.p[0] > m.p[1] ? m.h : m.a;
  return t.a;                                                                        // level and the rules prefer the better placed side, which is always named first
}
/** Winner of a match on the day, or -1 for a draw: 0 home, 1 away. */
export const outcome = m => (!m.x ? null : m.x[0] !== m.x[1] ? (m.x[0] > m.x[1] ? 0 : 1) : m.p ? (m.p[0] > m.p[1] ? 0 : 1) : -1);

/** Move on when a stage is complete. o as in the makers above. Returns what happened: [{ type: 'stage' | 'champion', ... }]. */
export function settle(c, o) {
  const out = [];
  while (c.champ === null) {
    const S = c.stages[c.cur], ms = c.m.filter(m => m.s === c.cur); if (!ms.length || ms.some(m => !m.x)) break; const before = c.stages.length; onward(c, S, o);
    if (c.champ !== null) out.push({ type: 'champion', comp: c, team: c.champ }); else if (c.stages.length > before) out.push({ type: 'stage', comp: c, stage: c.cur }); else break;
  }
  return out;
}
const winners = S => [...(S.byes || []), ...S.ties.map(t => t.w)];
function crown(c, w) { c.champ = w; const S = c.stages[c.cur]; if (S.t === 'ko' && S.ties.length === 1) c.second = S.ties[0].a === w ? S.ties[0].b : S.ties[0].a; }

function onward(c, S, o) {
  const last = Math.max(...c.m.filter(m => m.s === c.cur).map(m => m.d));
  if (c.type === 'league') {
    if (c.fmt === 'split' && c.cur === 0) {
      const t = table(c, 0).map(r => r.id), half = t.length / 2, halves = [t.slice(0, half), t.slice(half)], rounds = halves.map(h => roundRobin(h, 1, o.rng)); c.stages.push({ t: 'table', n: 'After the split', groups: [t], carry: [0], halves }); c.cur = 1; const s0 = nearest(day(c.year + 1, 4, 24), 6);
      for (let r = 0; r < rounds[0].length; r++) rounds.forEach((R, i) => R[r].forEach(([h, a]) => add(c, 1, 34 + r, (r < 3 ? s0 + r * 7 : r === 3 ? s0 + 18 : s0 + 21) + (i && r < 3 ? 1 : 0), h, a))); return;
    }
    if (c.fmt === 'mls') { mlsRound(c, S, last); return; }
    if (c.fmt === 'mex') { mexRound(c, S, last, o); return; }
    const t = standings(c); c.champ = t[0].id; c.second = t[1].id; return;
  }
  if (c.type === 'cup') { const w = winners(S); if (w.length === 1) crown(c, w[0]); else nextCupRound(c, w, o); return; }
  if (c.type === 'po') { if (c.step < PLAYOFFS[c.src].steps.length) playoffStep(c); else crown(c, S.ties[0].w); return; }
  if (c.type === 'cont') { euroRound(c, S, o); return; }
  if (c.type === 'intl') { cupBracket(c, S, last, o); }
}

function euroRound(c, S, o) {
  const D = euroDates(c.year), thu = CONT[c.id].mid === 4 ? 2 : 0, wk = i => (thu ? 2 : i % 2), pos = new Map(table(c, 0).map(r => [r.id, r.pos])), seedFirst = p => p.map(([a, b]) => (pos.get(a) < pos.get(b) ? [a, b] : [b, a])), t = table(c, 0).map(r => r.id);
  if (S.t === 'table') { const flip = o.rng.chance(0.5) ? 1 : 0, P = (a, b) => [t[a - 1], t[b - 1]]; c.path = flip; addKo(c, 'Play-offs', [P(16, 17 + flip), P(9, 24 - flip), P(12, 21 + flip), P(13, 20 - flip), P(14, 19 + flip), P(11, 22 - flip), P(10, 23 + flip), P(15, 18 - flip)], { legs: 2, days: D.playoff, spreadDays: wk, more: { top: t.slice(0, 8) } }); return; }
  const w = S.ties.map(x => x.w), name = S.n;
  if (name === 'Play-offs') { const T = S.top; addKo(c, 'Round of 16', [[T[0], w[0]], [T[7], w[1]], [T[4], w[2]], [T[3], w[3]], [T[2], w[4]], [T[5], w[5]], [T[6], w[6]], [T[1], w[7]]], { legs: 2, days: D.r16, spreadDays: wk }); return; }
  const pairs = []; for (let i = 0; i + 1 < w.length; i += 2) pairs.push([w[i], w[i + 1]]);
  if (w.length === 8) addKo(c, 'Quarter-finals', seedFirst(pairs), { legs: 2, days: D.qf, spreadDays: wk }); else if (w.length === 4) addKo(c, 'Semi-finals', seedFirst(pairs), { legs: 2, days: D.sf, spreadDays: wk });
  else if (w.length === 2) addKo(c, 'Final', pairs, { days: [c.id === 'ucl' ? D.final : c.id === 'uel' ? D.finalE : D.finalC], neutral: true }); else crown(c, w[0]);
}

function cupBracket(c, S, last, o) {
  const T = INTL[c.id], gap = Math.max(2, Math.round(T.r1.length / 4));
  if (S.t === 'table') {
    const L = 'ABCDEFGHIJKL', tabs = S.groups.map((_, g) => table(c, 0, g)), thirds = tabs.map((t, g) => ({ ...t[2], group: L[g], team: t[2].id })).sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || (o.repOf ? o.repOf(b.team) - o.repOf(a.team) : 0)).slice(0, T.best); c.thirds = thirds.map(t => t.team);
    const spots = T.r1.flat().filter(r => r[0] === '3').map(r => r.slice(1)), put = placeThirds(spots, thirds); let k = 0;
    const at = r => (r[0] === '3' ? put[k++] : tabs[L.indexOf(r[1])][r[0] - 1].id); addKo(c, T.names[0], T.r1.map(([a, b]) => [at(a), at(b)]), { days: [last + 2], neutral: true, spreadDays: i => Math.floor(i / Math.max(1, T.r1.length / 5)) }); return;
  }
  // `next` numbers the ties one after another through all the rounds.
  if (S.third) { addKo(c, 'Final', [S.then], { days: [last + 1], neutral: true }); return; }
  let from = 0; for (let i = 1; i < c.cur; i++) from += c.stages[i].ties.length; const all = c.stages.slice(1).flatMap(s => s.ties.map(t => t.w)), done = from + S.ties.length - T.r1.length, n = S.ties.length / 2; if (n < 1) { crown(c, S.ties[0].w); return; }
  if (n === 1 && T.third) { const out = S.ties.map(t => (t.w === t.a ? t.b : t.a)); addKo(c, 'Third place', [out], { days: [last + 3], neutral: true, more: { third: 1, then: S.ties.map(t => t.w) } }); return; }
  const pairs = T.next.slice(done, done + n).map(([a, b]) => [all[a], all[b]]); addKo(c, T.names[T.names.length - 1 - Math.log2(n)], pairs, { days: [last + (n === 1 ? 4 : 3)], neutral: true, spreadDays: i => Math.floor(i / Math.max(1, Math.ceil(n / Math.max(1, gap)))) });
}

function mlsRound(c, S, last) {
  const names = ['Round One', 'Conference semi-finals', 'Conference finals', 'MLS Cup'], order = standings(c).map(r => r.id), better = p => p.map(([a, b]) => (order.indexOf(a) < order.indexOf(b) ? [a, b] : [b, a]));
  if (S.t === 'table') { const pairs = [0, 1].flatMap(g => { const t = table(c, 0, g).slice(0, 8).map(r => r.id); return [[t[0], t[7]], [t[3], t[4]], [t[2], t[5]], [t[1], t[6]]]; }); c.stages[0].through = 8; addKo(c, names[0], pairs, { days: [last + 6], spreadDays: i => i % 2 }); return; }
  const w = S.ties.map(t => t.w); if (w.length === 1) { crown(c, w[0]); return; } const pairs = []; for (let i = 0; i < w.length; i += 2) pairs.push([w[i], w[i + 1]]); addKo(c, names[c.cur], better(pairs), { days: [nearest(last + 7, 6)], spreadDays: i => i % 2 });
}

/** Liga MX: Apertura and Clausura each end in play-offs for the best eight. */
function mexRound(c, S, last, o) {
  const s = lastTable(c), t = table(c, s).map(r => r.id), half = s === 0 ? 'Apertura' : 'Clausura', better = p => p.sort((x, y) => t.indexOf(x) - t.indexOf(y)), pair = l => { const q = better(l.slice()), out = []; while (q.length) out.push([q.shift(), q.pop()]); return out; };
  if (S.t === 'table') { S.through = 8; addKo(c, `${half} quarter-finals`, pair(t.slice(0, 8)), { legs: 2, days: [last + (s === 0 ? 11 : 4), last + (s === 0 ? 14 : 7)], spreadDays: i => i % 2 }); return; }
  const w = S.ties.map(x => x.w); if (w.length > 1) { addKo(c, w.length === 4 ? `${half} semi-finals` : `${half} final`, pair(w), { legs: 2, days: [last + 3, last + 6], spreadDays: i => i % 2 }); return; }
  if (s === 0) { c.champs = [w[0]]; c.stages.push({ t: 'table', n: 'Clausura', groups: [c.teams.slice()] }); c.cur = c.stages.length - 1; const days = roundDays(17, { from: day(c.year + 1, 1, 9), to: day(c.year + 1, 5, 2), year: c.year }); for (const [r, h, a] of c.flip) add(c, c.cur, r, spread(o.rng, days[r - 1].day, 0, days[r - 1].mid, r === 17), h, a); delete c.flip; }
  else { c.champs.push(w[0]); crown(c, w[0]); }
}

/** Where a club stands in plain words: "3rd", "Quarter-finals", "Winners", "Out in the fifth round". */
export function runOf(c, id) {
  if (c.champ === id) return 'Winners'; let best = null, out = false; for (const S of c.stages) if (S.t === 'ko') { for (const t of S.ties) if (t.a === id || t.b === id) { best = S.n; out = t.w !== null && t.w !== id; } if (S.byes?.includes(id)) { best = S.n; out = false; } }
  if (best === 'Third place') { const t = c.stages.find(S => S.n === 'Third place' && S.t === 'ko')?.ties.find(q => q.a === id || q.b === id); return t?.w === id ? 'Third place' : t?.w ? 'Fourth place' : 'Third-place match'; }
  if (best) return best === 'Final' && out ? 'Runners-up' : out ? `Out in the ${best.toLowerCase()}` : best; for (let s = c.stages.length - 1; s >= 0; s--) if (c.stages[s].t === 'table') for (let g = 0; g < c.stages[s].groups.length; g++) { const r = table(c, s, g).find(q => q.id === id); if (r) return r; } return null;
}
/** Still in it? */
export function alive(c, id) { if (c.champ !== null) return false; let seen = false; for (let i = c.stages.length - 1; i >= 0; i--) { const S = c.stages[i]; if (S.t === 'ko') { const t = S.ties.find(q => q.a === id || q.b === id); if (t) return t.w === null || t.w === id; if (S.byes?.includes(id) || S.top?.includes(id)) return true; if (i < c.stages.length) seen = true; } else if (S.groups.some(g => g.includes(id))) return !seen || c.type === 'league'; } return false; }
