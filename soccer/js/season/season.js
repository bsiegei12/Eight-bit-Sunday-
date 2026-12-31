// season.js - turns one season into the next: new competitions, play-offs, promotion and relegation, European places,
// tournaments for national teams, awards and the record books.
import { db } from '../data/db.js';
import { LEAGUES, CUPS, PLAYOFFS, EURO, CONT, INTL } from './rules.js';
import { day, ymd, weekday } from './cal.js';
import { makeLeague, makeCup, makeContinental, makeTournament, makePlayoff, standings, compKey } from './comp.js';
import { L } from './quick.js';
import { retire, intake, expire } from './growth.js';
import { clamp } from '../core/math.js';

const isCal = k => !!(LEAGUES[k.id]?.cal || LEAGUES[k.src]?.cal || CUPS[k.id]?.cal);
export function membership(W) { const by = {}; for (const c of W.c.values()) if (c.lg) (by[c.lg] ||= []).push(c.id); return by; }
/** The real fixture list of 2026/27, with real results from before the career began. */
function realList(W, lg, year, ids) {
  if (W.scope !== 'real' || year !== 2026 || !db.fixtures?.[lg]) return null; const cl = db.league(lg).clubs; if (cl.length !== ids.length || cl.some(c => !ids.includes(c))) return null;
  return db.fixtures[lg].map(([r, d, h, a, x, y]) => (x === undefined || d >= W.start ? [r, d, cl[h], cl[a]] : [r, d, cl[h], cl[a], x, y]));
}
function cupDays(nat, year) { const keep = [], mid = []; for (const C of Object.values(CUPS)) if (C.nat === nat && !C.cal) for (const d of C.dates) for (let i = 0; i < d.length; i += 2) { const t = day(d[i] > 6 ? year : year + 1, d[i], d[i + 1]), w = weekday(t); (w === 6 || w === 0 ? keep : mid).push(t); } return { keep, keepMid: mid }; }
function addLeague(W, lg, ids, year) { const o = { ...W.ctx, ...cupDays(LEAGUES[lg].nat, year), real: realList(W, lg, year, ids) }, k = makeLeague(lg, ids, year, o); k.real = !!o.real; W.comps[k.key] = k; }
function addCups(W, year, cal) { const by = membership(W); for (const [id, C] of Object.entries(CUPS)) { if (!!C.cal !== cal || C.skip === year) continue; const t = Object.entries(by).filter(([lg]) => LEAGUES[lg].nat === C.nat && LEAGUES[lg].tier <= (C.tiers || 9)).flatMap(([, l]) => l); if (t.length >= 8) { const k = makeCup(id, t, year, W.ctx); W.comps[k.key] = k; } } }

export function openSeason(W, year) {
  W.year = year; W._ctx = null; const by = membership(W); for (const [lg, ids] of Object.entries(by)) if (!LEAGUES[lg].cal) addLeague(W, lg, ids, year); addCups(W, year, false);
  if (W.scope === 'real') { const E = euroField(W, year); for (const id of ['ucl', 'uel', 'uecl']) if (E[id].length === 36) { const k = makeContinental(id, E[id], year, { ...W.ctx, real: year === 2026 ? realEuro(W, id) : null }); W.comps[k.key] = k; } }
}
export function openCalendar(W, year) { const by = membership(W); for (const [lg, ids] of Object.entries(by)) if (LEAGUES[lg].cal) addLeague(W, lg, ids, year); addCups(W, year, true); }
function realEuro(W, id) { const f = db.fixtures?.[id]; if (!f || !W.realEuro) return null; const cl = db.world.euro[id]; return f.map(([r, d, h, a, x, y]) => (x === undefined || d >= W.start ? [r, d, cl[h], cl[a]] : [r, d, cl[h], cl[a], x, y])); }

/** The 36 clubs of each European competition: the real field in 2026/27, afterwards whoever qualified. */
export function euroField(W, year) {
  const E = { ucl: [], uel: [], uecl: [] }, seen = new Set(), put = (k, id) => { if (id && W.c.has(id) && !seen.has(id) && E[k].length < 36) { seen.add(id); E[k].push(id); return true; } return false; }, real = year === 2026 && db.world?.euro, from = real || W.euro; W.realEuro = !!real?.ucl && ['ucl', 'uel', 'uecl'].every(k => real[k].length === 36 && real[k].every(id => W.c.has(id)));
  if (from) for (const k of ['ucl', 'uel', 'uecl']) for (const id of from[k] || []) put(k, id); if (!W.realEuro) {
    if (!from) { const best = n => [...W.c.values()].filter(c => c.nat === n && LEAGUES[c.lg]?.tier === 1).sort((a, b) => b.rep - a.rep).map(c => c.id); for (const [n, q] of Object.entries(EURO)) { const l = best(n); for (const k of ['ucl', 'uel', 'uecl']) for (let i = 0; i < q[k] + (q.cup === k ? 1 : 0) + (q.lcup === k ? 1 : 0); i++) put(k, l.shift()); } }
    // Places for the countries whose leagues are not played here go to their strongest clubs, then to the next best anywhere.
    const rest = [...W.c.values()].filter(c => !c.lg && !seen.has(c.id)).map(c => [c.id, c.rep + W.rng.gauss(4)]).sort((a, b) => b[1] - a[1]).map(c => c[0]), more = [...W.c.values()].filter(c => EURO[c.nat] && LEAGUES[c.lg]?.tier === 1 && !seen.has(c.id)).sort((a, b) => b.rep - a.rep).map(c => c.id); for (const k of ['ucl', 'uel', 'uecl']) while (E[k].length < 36 && (rest.length || more.length)) put(k, rest.shift() || more.shift());
  }
  for (const k in E) E[k].sort((a, b) => W.c.get(b).rep - W.c.get(a).rep); return E;
}
/** Who plays in Europe next season, country by country. */
function qualify(W) {
  const out = { ucl: [], uel: [], uecl: [] }, seen = new Set(), champ = id => { const k = W.comp(id, W.year); return k?.champ; }, put = (k, id) => { if (!id || seen.has(id)) return false; seen.add(id); out[k].push(id); return true; };
  put('ucl', champ('ucl')); put('ucl', champ('uel')); put('uel', champ('uecl')); const bonus = Object.entries(W.coef).filter(([n]) => EURO[n]).map(([n, v]) => [n, v / Math.max(1, ['ucl', 'uel', 'uecl'].reduce((s, k) => s + (W.comp(k, W.year)?.teams.filter(t => W.c.get(t)?.nat === n).length || 0), 0))]).sort((a, b) => b[1] - a[1]).slice(0, 2).map(b => b[0]); W.bonus = bonus; W.coef = {};
  for (const [n, q] of Object.entries(EURO)) {
    const lg = Object.keys(LEAGUES).find(l => LEAGUES[l].nat === n && LEAGUES[l].tier === 1), k = W.comp(lg, W.year); if (!k) continue; const t = standings(k).map(r => r.id), cups = Object.entries(CUPS).filter(([, C]) => C.nat === n), won = kind => champ(cups.find(([, C]) => C.euro === kind)?.[0]);
    const next = kd => { const id = t.find(x => !seen.has(x)); return put(kd, id); }; let u = q.ucl + (bonus.includes(n) ? 1 : 0); for (let i = 0; i < u; i++) if (seen.has(t[i]) && out.ucl.includes(t[i])) continue; else put('ucl', t[i]) || next('ucl');
    if (q.cup && !(won(q.cup) && put(q.cup, won(q.cup)))) next(q.cup); for (let i = 0; i < q.uel; i++) next('uel'); if (q.lcup && !(won(q.lcup) && put(q.lcup, won(q.lcup)))) next(q.lcup); const po = n === 'NED' ? champ('ned1po') : null; for (let i = 0; i < q.uecl; i++) (po && put('uecl', po)) || next('uecl');
  }
  return out;
}

/** Promotion play-offs start once both divisions have finished. */
export function playoffs(W, year = W.year) {
  let fresh = false; for (const id of Object.keys(PLAYOFFS)) { const lo = W.comps[compKey(id, year)], L0 = LEAGUES[id], up = L0.above && W.comps[compKey(L0.above, year)], key = compKey(id + 'po', year); if (!lo?.champ || W.comps[key] || (L0.above && !up?.champ)) continue; W.comps[key] = makePlayoff(id, year, up ? standings(up).map(r => r.id) : [], standings(lo).map(r => r.id), W.day + 5); fresh = true; } return fresh;
}
function moveUpDown(W, year, cal) {
  const news = []; for (const id of Object.keys(LEAGUES)) {
    if (!!LEAGUES[id].cal !== cal) continue;
    const lo = LEAGUES[id].above && W.comps[compKey(id, year)], up = lo && W.comps[compKey(LEAGUES[id].above, year)]; if (!lo || !up) continue; const U = LEAGUES[up.id], tu = standings(up).map(r => r.id), tl = standings(lo).map(r => r.id), po = W.comps[compKey(id + 'po', year)]?.champ, rise = tl.slice(0, LEAGUES[id].up || 0), fall = tu.slice(-(U.down || 0));
    if (po) { if (tl.includes(po)) { if (!rise.includes(po)) rise.push(po); if (U.duel) fall.push(tu[U.duel - 1]); } } const n = Math.min(rise.length, fall.length); fall.sort((a, b) => tu.indexOf(b) - tu.indexOf(a));
    for (const c of rise.slice(0, n)) { const x = W.c.get(c); x.lg = up.id; x.rep = Math.min(99, x.rep + 3.5); x.cash += 4e6 * U.rich; news.push(['up', c, up.id]); } for (const c of fall.slice(0, n)) { const x = W.c.get(c); x.lg = id; x.rep = Math.max(12, x.rep - 3); news.push(['down', c, id]); }
  }
  return news;
}

/** Reputation drifts toward what the last season showed. */
function drift(W, comps) { for (const k of comps) if (k.type === 'league') { const t = standings(k), n = t.length, reps = t.map(r => W.c.get(r.id)).sort((a, b) => b.rep - a.rep).map(c => c.rep); t.forEach((r, i) => { const c = W.c.get(r.id); if (c) c.rep = clamp(c.rep + (reps[i] - c.rep) * 0.13, 10, 99); }); } }

// ---------------------------------------------------------------- awards
const score = (s, p, lv) => (s[L.apps] < 1 ? 0 : (s[L.rating] / s[L.apps] / 100 - 6) * 10 * Math.min(1, s[L.apps] / 24) + s[L.goals] * (p.pos === 'ST' ? 0.13 : 0.2) + s[L.assists] * 0.14 + s[L.cleanSheets] * (p.pos === 'GK' ? 0.3 : 0.08)) * lv;
export function leaders(W, k, stat, n = 10, min = 0) { const i = L[stat]; return Object.entries(k.sc).filter(([, s]) => s[L.apps] >= min).map(([id, s]) => ({ p: W.p.get(id), s, v: stat === 'rating' ? s[i] / s[L.apps] / 100 : s[i] })).filter(r => r.p && r.v > 0 && (stat !== 'cleanSheets' || r.p.pos === 'GK')).sort((a, b) => b.v - a.v || a.s[L.mins] - b.s[L.mins]).slice(0, n); }
function awards(W, comps) {
  const out = [], line = r => r && { p: r.p.id, name: r.p.name, club: r.p.club, v: Math.round(r.v * 100) / 100 }, all = new Map();
  for (const k of comps) { const lv = k.type === 'cont' ? { ucl: 1.35, uel: 1, uecl: 0.8 }[k.id] : k.type === 'league' ? 0.45 + (LEAGUES[k.id].rich || 0.3) * 0.35 + (LEAGUES[k.id].rep - 60) * 0.012 : k.type === 'cup' ? 0.6 : 1.3; for (const [id, s] of Object.entries(k.sc)) { const p = W.p.get(id); if (!p) continue; const v = score(s, p, lv) * (k.champ === p.club ? 1.12 : 1); all.set(id, (all.get(id) || 0) + v); }
    if (k.type === 'league') { const rows = Object.entries(k.sc).map(([id, s]) => ({ p: W.p.get(id), s })).filter(r => r.p).map(r => ({ ...r, v: score(r.s, r.p, 1) })).sort((a, b) => b.v - a.v), young = rows.filter(r => r.p.age <= 21), gk = rows.filter(r => r.p.pos === 'GK').sort((a, b) => b.s[L.cleanSheets] - a.s[L.cleanSheets] || b.v - a.v), cs = gk[0] && { ...gk[0], v: gk[0].s[L.cleanSheets] }; const top = leaders(W, k, 'goals', 1)[0], as = leaders(W, k, 'assists', 1)[0]; out.push({ comp: k.id, name: k.name, best: line(rows[0]), young: line(young[0]), top: line(top), assist: line(as), gk: line(cs), team: teamOf(rows) }); }
    else if (['ucl', 'wc', 'euro', 'copa', 'uel'].includes(k.id)) { const rows = Object.entries(k.sc).map(([id, s]) => ({ p: W.p.get(id), s })).filter(r => r.p).map(r => ({ ...r, v: score(r.s, r.p, 1) })).sort((a, b) => b.v - a.v); out.push({ comp: k.id, name: k.name, best: line(rows[0]), top: line(leaders(W, k, 'goals', 1)[0]) }); } }
  const world = [...all].map(([id, v]) => ({ p: W.p.get(id), v: v + (W.p.get(id).o - 80) * 0.35 })).sort((a, b) => b.v - a.v).slice(0, 10).map(line); return { leagues: out, world, young: [...all].map(([id, v]) => ({ p: W.p.get(id), v })).filter(r => r.p.age <= 21).sort((a, b) => b.v - a.v).slice(0, 5).map(line) };
}
function teamOf(rows) { const want = { GK: 1, RB: 1, CB: 2, LB: 1, CM: 2, CAM: 1, RW: 1, ST: 1, LW: 1 }, to = { CDM: 'CM', LM: 'LW', RM: 'RW' }, out = []; for (const r of rows) { const k = to[r.p.pos] || r.p.pos; if (want[k]) { want[k]--; out.push([k, r.p.id, r.p.name, r.p.club]); } } return out; }

/** Close every competition that ends now, write the history and change divisions. */
function wrap(W, cal) {
  const comps = Object.values(W.comps).filter(k => isCal(k) === cal && (cal ? k.year < ymd(W.day)[0] : k.type === 'intl' || k.year <= W.year)); for (const k of comps) if (!cal || LEAGUES[k.id]) for (const m of k.m) if (!m.x) W.apply(m, W.sim(m));
  const year = comps[0]?.year ?? W.year, A = awards(W, comps), H = { year, cal, at: W.day, comps: comps.map(k => ({ id: k.id, src: k.src, type: k.type, name: k.name, champ: k.champ, second: k.second, who: k.champ && W.name(k.champ), top: leaders(W, k, 'goals', 3).map(r => [r.p.id, r.p.name, r.v]), table: k.type === 'league' ? standings(k).map(r => [r.id, r.pts, r.gd]) : undefined })), awards: A };
  if (!cal && W.scope === 'real') W.euro = qualify(W); drift(W, comps); H.moves = moveUpDown(W, year, cal);
  // One line per player and season for the career history.
  const by = new Map(); for (const k of comps) for (const [id, s] of Object.entries(k.sc)) { const t = by.get(id) || by.set(id, { all: new Array(s.length).fill(0), lg: [0, 0, 0] }).get(id); for (let i = 0; i < s.length; i++) t.all[i] += s[i]; if (k.type === 'league') { t.lg[0] += s[L.apps]; t.lg[1] += s[L.goals]; t.lg[2] += s[L.assists]; } }
  for (const [id, { all: s, lg }] of by) { const p = W.p.get(id); if (!p) continue; const c = W.c.get(p.club); p.hist.push([year, p.club, c?.lg || '', s[L.apps], s[L.goals], s[L.assists], s[L.cleanSheets], Math.round(s[L.rating] / Math.max(1, s[L.apps])), s[L.mins], Math.round(p.o * 10) / 10, ...lg]); if (p.hist.length > 6 && p.o < 78 && !p.tag) p.hist.shift(); if (!cal) p.yel = 0; }
  W.old.push(H); if (W.old.length > 40) { W.old.shift(); } W.hooks.review?.(H, comps); for (const k of comps) delete W.comps[k.key]; return H;
}
export function closeSeason(W) { wrap(W, false); expire(W); retire(W); intake(W); for (const c of W.c.values()) W.fund(c); }
export function closeCalendar(W) { if (Object.values(W.comps).some(k => isCal(k) && k.year < ymd(W.day)[0])) wrap(W, true); }

/** Tournaments for national teams begin in June. */
export function summer(W, y) {
  if (W.scope !== 'real') return; for (const [id, T] of Object.entries(INTL)) {
    if (y < T.first || (y - T.first) % T.every || W.comps[compKey(id, y)]) continue; const field = nationField(W, id, y), k = makeTournament(id, y, { ...W.ctx, teams: field, limit: (t, g) => g.filter(x => db.nations.get(x.slice(3)).conf === db.nations.get(t.slice(3)).conf).length < (db.nations.get(t.slice(3)).conf === 'UEFA' && id === 'wc' ? 2 : id === 'wc' ? 1 : 4) }); W.nat.clear(); W.comps[k.key] = k; W.hooks.tournament?.(k);
  }
}
/** The field of a tournament: hosts, then the strongest of each confederation. Qualifying is not played. */
export function nationField(W, id, y, noise = 1.6) {
  const T = INTL[id], str = new Map([...db.nations.values()].map(n => ['nt-' + n.code, W ? strengthOf(W, n.code) + W.rng.gauss(noise) : n.strength])), of = c => [...db.nations.values()].filter(n => n.conf === c && db.canField(n.code)).map(n => 'nt-' + n.code).sort((a, b) => str.get(b) - str.get(a)), host = (T.hosts[y] || []).map(c => 'nt-' + c), take = (l, n) => l.filter(t => !host.includes(t)).slice(0, Math.max(0, n - l.filter(t => host.includes(t)).length)); let out = host.slice();
  if (id === 'wc') { const q = { UEFA: 16, CAF: 10, AFC: 8, CONMEBOL: 6, CONCACAF: 6, OFC: 1 }; for (const c in q) out.push(...take(of(c), q[c])); const left = ['CAF', 'AFC', 'CONMEBOL', 'CONCACAF', 'OFC'].flatMap(of).filter(t => !out.includes(t)).sort((a, b) => str.get(b) - str.get(a)); while (out.length < 48) out.push(left.shift()); } else if (id === 'copa') out = [...of('CONMEBOL').slice(0, 10), ...of('CONCACAF').slice(0, 6)]; else out.push(...take(of('UEFA'), T.teams));
  return [...host.filter(h => out.includes(h)), ...out.filter(t => !host.includes(t)).sort((a, b) => str.get(b) - str.get(a))].slice(0, T.teams);
}
/** Level of a country's best fourteen; places nobody in this world can fill count as a little below the country's usual level. */
function strengthOf(W, code) { if (W._str?.d !== W.day) { const m = {}; for (const p of W.p.values()) (m[p.nation] ||= []).push(p.o); W._str = { d: W.day, m }; } const l = (W._str.m[code] || []).sort((a, b) => b - a).slice(0, 14), usual = (db.nations.get(code)?.strength ?? 60) - 4; while (l.length < 14) l.push(usual); return l.reduce((s, v) => s + v, 0) / 14; }
