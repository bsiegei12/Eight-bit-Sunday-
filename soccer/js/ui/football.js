// football.js - fixtures, tables, brackets and scorers, drawn the same way on every career screen.
import { h, date } from './dom.js';
import { crest, table, form } from './parts.js';
import { db } from '../data/db.js';
import { table as standing, standings, lastTable } from '../season/comp.js';
import { leaders } from '../season/season.js';
import { zones, LEAGUES } from '../season/rules.js';
import { L } from '../season/quick.js';

export const natName = c => db.nations.get(c)?.name || '';
/** A small button that opens a list: used for filters. options: [[value, label, sub]] */
export function choice(ui, { label, options, value, onChange, key }) { const now = options.find(o => o[0] === value) || options[0]; return h('button.btn.small.choice', { 'data-nav': '', 'data-key': key || 'ch-' + label, onclick: async () => { const v = await ui.pick({ title: label, value, options: options.map(([value, label, sub]) => ({ value, label, sub })) }); if (v !== undefined && v !== value) onChange(v); } }, h('span', label), h('b', now?.[1] ?? '')); }
/** Two or more words side by side that switch the view below them. */
export const switcher = (options, value, onChange, key = 'sw') => h('div.switch', { role: 'group' }, options.map(([v, t]) => h('button', { 'data-nav': '', 'data-key': `${key}-${v}`, 'aria-pressed': String(v === value), onclick: () => { if (v !== value) onChange(v); } }, t)));
/** Name of a player with a link to the profile. */
export const who = (ui, C, id, text) => { const p = C.p(id); return p ? h('button.link', { 'data-nav': '', 'data-key': 'w-' + id, onclick: e => { e.stopPropagation(); ui.open('profile', { id }); } }, text || p.name) : h('span', text || 'Former player'); };
export const clubTag = (C, id, size = 22) => { const t = C.teamInfo(id); return h('span.pl', crest(t, size), h('b', t?.name || C.W.name(id))); };

const outcome = (C, m, id) => { const w = C.won(m, id); return w > 0 ? 'W' : w < 0 ? 'L' : 'D'; };
/** One line of the calendar from one side's point of view. */
export function fixtureRow(ui, C, m, id, { short = false } = {}) {
  const home = m.h === id, o = home ? m.a : m.h, k = C.W.comps[m.k], r = m.x && outcome(C, m, id);
  return h('button.fix', { class: m.d === C.day && !m.x ? 'now' : '', 'data-nav': '', 'data-key': `m-${m.k}-${m.i}`, onclick: () => ui.open('match', { k: m.k, i: m.i }) }, h('span.d', date(m.d, 'day')), crest(C.teamInfo(o), 24), h('span.o', h('b', C.W.name(o)), h('small', `${m.nt ? 'Neutral ground' : home ? 'Home' : 'Away'}. ${short ? C.compName(k) : C.matchTitle(m)}`)), m.x ? h('span.sc', { class: r }, `${home ? m.x[0] : m.x[1]}–${home ? m.x[1] : m.x[0]}`, m.p ? h('small', `${home ? m.p[0] : m.p[1]}–${home ? m.p[1] : m.p[0]} pens`) : null) : h('span.sc.next', m.d === C.day ? 'Today' : ''));
}
/** A neutral line for lists of results. */
export function resultRow(ui, C, m, mine = []) { const t = i => { const id = i ? m.a : m.h; return h('span.t', { class: (i ? 'aw ' : 'hm ') + (mine.includes(id) ? 'me' : '') }, i ? null : h('b', C.W.name(id)), crest(C.teamInfo(id), 22), i ? h('b', C.W.name(id)) : null); }; return h('button.res', { 'data-nav': '', 'data-key': `m-${m.k}-${m.i}`, onclick: () => ui.open('match', { k: m.k, i: m.i }) }, t(0), h('span.x', m.x ? `${m.x[0]}–${m.x[1]}` : date(m.d, 'day').replace(/^\w+ /, ''), m.p ? h('small', `${m.p[0]}–${m.p[1]} pens`) : m.e ? h('small', 'a.e.t.') : null), t(1)); }

/** What a place in this table leads to. */
export function zonesOf(k, s = lastTable(k)) {
  if (k.type === 'cont') return [{ from: 1, to: 8, kind: 'ucl', text: 'Round of 16' }, { from: 9, to: 24, kind: 'po', text: 'Knockout play-offs' }]; if (k.type === 'intl') return [{ from: 1, to: 2, kind: 'ucl', text: 'Next round' }]; if (k.type !== 'league') return [];
  if (k.fmt === 'mls') return [{ from: 1, to: 7, kind: 'ucl', text: 'Play-offs' }, { from: 8, to: 9, kind: 'po', text: 'Wild card match' }]; if (k.fmt === 'mex') return [{ from: 1, to: 8, kind: 'ucl', text: 'Liguilla' }]; if (k.id === 'sco1' && s === 0) return [{ from: 1, to: 6, kind: 'up', text: 'Top six after the split' }]; return zones(k.id, k.teams.length);
}
/** A table of a league or group. around: show only the rows near this club. */
export function standingTable(ui, C, k, { s = lastTable(k), g = 0, mine = [], around = null, rows = 7, small = false } = {}) {
  let list = k.fmt === 'mex' && s === 'all' ? standings(k) : standing(k, s, g); const Z = zonesOf(k, s), n = list.length, zone = p => Z.filter(z => p >= z.from && p <= z.to).pop()?.kind || ''; list = list.map((r, i) => ({ ...r, pos: i + 1 }));
  if (around && n > rows) { const at = Math.max(0, Math.min(n - rows, list.findIndex(r => r.id === around) - Math.floor(rows / 2))); list = list.slice(at, at + rows); }
  const num = (id, label, get, title) => ({ id, label, title, num: true, get });
  return h('div', table({ cls: 'league' + (small ? ' small' : ''), rows: list, key: r => 't' + r.id, chunk: 60, onRow: r => ui.open('club', { id: r.id }), rowCls: r => `${zone(r.pos) ? 'z ' + zone(r.pos) : ''} ${mine.includes(r.id) ? 'me' : ''}`, cols: [{ id: 'p', label: '', num: true, w: '34px', get: r => r.pos }, { id: 'n', label: 'Club', head: true, cell: r => h('span.pl', crest(C.teamInfo(r.id), small ? 18 : 22), h('span', small ? C.W.nick(r.id) : C.W.name(r.id))) }, num('pl', 'P', r => r.p, 'Played'), ...(small ? [] : [num('w', 'W', r => r.w, 'Won'), num('d', 'D', r => r.d, 'Drawn'), num('l', 'L', r => r.l, 'Lost'), num('gf', 'GF', r => r.gf, 'Goals for'), num('ga', 'GA', r => r.ga, 'Goals against')]), num('gd', 'GD', r => (r.gd > 0 ? '+' + r.gd : r.gd < 0 ? '−' + -r.gd : '0'), 'Goal difference'), { ...num('pts', 'Pts', r => r.pts, 'Points'), cls: 'pts' }, ...(small ? [] : [{ id: 'f', label: 'Form', cell: r => form(C.formOf(r.id, 5, k.key)) }])] }));
}
export const zoneKey = (k, s) => { const Z = zonesOf(k, s); return Z.length ? h('p.zones', Z.map(z => h('span', { class: 'z ' + z.kind }, h('i'), z.text))) : null; };

/** Every round of a knockout competition, one column each. */
export function bracket(ui, C, k, mine = []) {
  const S = k.stages.map((s, i) => [s, i]).filter(([s]) => s.t === 'ko'); if (!S.length) return h('p.empty', 'The knockout rounds have not been drawn yet.');
  const tie = (t, s) => { const ms = t.m.map(i => k.m[i]), row = id => { if (!id) return h('div.te', h('span', 'To be decided')); const sc = ms.map(m => (m.x ? (m.h === id ? m.x[0] : m.x[1]) : null)), last = ms[ms.length - 1], pk = last?.p ? (last.h === id ? last.p[0] : last.p[1]) : null; return h('div.te', { class: (t.w === id ? 'won ' : t.w ? 'lost ' : '') + (mine.includes(id) ? 'me' : '') }, crest(C.teamInfo(id), 18), h('span', C.W.nick(id)), sc.map(v => h('b', v ?? '')), pk !== null ? h('small', `(${pk})`) : null); }; const m = ms.find(q => !q.x) || ms[ms.length - 1]; return h('button.tie', { 'data-nav': '', 'data-key': `tie-${m?.i}`, disabled: !m, onclick: () => ui.open('match', { k: k.key, i: m.i }) }, row(t.a), row(t.b), m && !m.x ? h('small.when', date(m.d, 'day')) : null); };
  return h('div.bracket', { 'data-scroll': '' }, S.map(([s]) => h('section', h('h2', s.n), h('div', s.ties.map(t => tie(t, s))))));
}
/** Four lists: goals, assists, ratings, clean sheets. */
export function scorers(ui, C, k, n = 10) {
  const min = Math.max(1, Math.round(Math.max(...Object.values(k.sc).map(s => s[L.apps]), 0) * 0.4)), one = (title, stat, fmt = v => v, m = 0) => { const l = leaders(C.W, k, stat, n, m); return h('section', h('h2.sec', title), l.length ? h('ol.rank', l.map((r, i) => h('li', h('button', { 'data-nav': '', 'data-key': `s-${stat}-${r.p.id}`, class: r.p.id === 'me' ? 'me' : '', onclick: () => ui.open('profile', { id: r.p.id }) }, h('i', i + 1), crest(C.teamInfo(k.type === 'intl' ? 'nt-' + r.p.nation : r.p.club), 18), h('span', r.p.name), h('b', fmt(r.v)))))) : h('p.empty', 'Nobody yet.')); };
  return h('div.fourup', one('Goals', 'goals'), one('Assists', 'assists'), one('Average rating', 'rating', v => v.toFixed(2), min), one('Clean sheets', 'cleanSheets'));
}
/** All that is known about a competition: table, rounds, knockout, scorers. st keeps the view. */
export function compView(ui, C, k, st, mine = []) {
  const T = k.stages.map((s, i) => [s, i]).filter(([s]) => s.t === 'table'), ko = k.stages.some(s => s.t === 'ko'), views = [T.length ? ['table', k.type === 'intl' ? 'Groups' : 'Table'] : null, ko || k.type !== 'league' ? ['ko', 'Knockout'] : null, ['games', 'Matches'], ['top', 'Scorers']].filter(Boolean); if (!views.some(v => v[0] === st.view)) st.view = ko && k.stages[k.cur]?.t === 'ko' ? 'ko' : views[0][0]; const set = v => { st.view = v; ui.refresh(); }; let body;
  if (st.view === 'table') {
    const at = T.some(([, i]) => i === st.stage) ? st.stage : T[T.length - 1][1], S = k.stages[at], gs = S.groups, many = gs.length > 2;
    body = [T.length > 1 ? switcher(T.map(([s, i]) => [i, s.n]), at, v => { st.stage = v; ui.refresh(); }, 'stg') : null, h('div', { class: many ? 'groups' : gs.length > 1 ? 'two' : '' }, gs.map((_, g) => h('section', gs.length > 1 ? h('h2.sec', S.gn?.[g] || `Group ${g + 1}`) : null, standingTable(ui, C, k, { s: at, g, mine, small: many })))), zoneKey(k, at)];
  } else if (st.view === 'ko') body = bracket(ui, C, k, mine);
  else if (st.view === 'top') body = scorers(ui, C, k, 12);
  else {
    const days = [...new Set(k.m.map(m => `${m.s}|${m.r}`))], name = q => { const [s, r] = q.split('|').map(Number), S = k.stages[s]; return S.t === 'table' ? `${T.length > 1 ? S.n + ', round ' : 'Round '}${r}` : S.legs === 2 ? `${S.n}, ${r === 2 ? 'second' : 'first'} leg` : S.n; }, next = k.m.find(m => !m.x), cur = days.includes(st.round) ? st.round : next ? `${next.s}|${next.r}` : days[days.length - 1], i = days.indexOf(cur), go = d => { st.round = days[(i + d + days.length) % days.length]; ui.refresh(); }, l = k.m.filter(m => `${m.s}|${m.r}` === cur).sort((a, b) => a.d - b.d || a.i - b.i);
    body = [h('div.rounds', h('button.arr', { 'data-nav': '', 'data-key': 'r-prev', onclick: () => go(-1), 'aria-label': 'Previous round' }, h('i.l')), choice(ui, { label: 'Round', key: 'r-pick', value: cur, options: days.map(q => [q, name(q)]), onChange: v => { st.round = v; ui.refresh(); } }), h('button.arr', { 'data-nav': '', 'data-key': 'r-next', onclick: () => go(1), 'aria-label': 'Next round' }, h('i.r'))), l.length ? [...new Set(l.map(m => m.d))].map(d => h('section', h('h2.sec', date(d, 'long')), h('div.reslist', l.filter(m => m.d === d).map(m => resultRow(ui, C, m, mine))))) : h('p.empty', 'No matches yet.')];
  }
  return [h('div.viewbar', switcher(views, st.view, set, 'view'), k.champ && k.champ !== 'none' ? h('p.champ', 'Winners: ', h('b', C.W.name(k.champ))) : null), body];
}
/** Pick a competition on the left, see it on the right. */
export function compBrowser(ui, C, st, mine) {
  const all = Object.values(C.W.comps).filter(k => k.type !== 'fr' && k.m.length), rank = k => (mine.some(id => k.teams.includes(id)) ? 0 : 100) + ({ league: 0, cup: 10, cont: 20, intl: 5, po: 30 }[k.type] || 0) + (LEAGUES[k.id]?.tier === 2 ? 5 : 0) - (LEAGUES[k.id]?.rich || 0), l = all.sort((a, b) => rank(a) - rank(b)), k = l.find(q => q.key === st.comp) || l[0]; if (!k) return h('p.empty', 'No competition is running at the moment.');
  const own = l.filter(q => rank(q) < 100), rest = l.filter(q => rank(q) >= 100), b = q => h('button', { 'data-nav': '', 'data-key': 'k-' + q.key, 'aria-pressed': String(q === k), onclick: () => { st.comp = q.key; st.round = null; st.stage = null; st.view = null; ui.refresh(); } }, h('b', q.name), h('small', q.type === 'cont' ? 'Europe' : natName(q.nat) || (q.type === 'intl' ? `${q.year}` : '')));
  return h('div.split', h('nav.side', { 'data-scroll': '', 'aria-label': 'Competitions' }, own.length && rest.length ? h('h2.sec', 'Yours') : null, own.map(b), rest.length && own.length ? h('h2.sec', 'All others') : null, rest.map(b)), h('div.main', { 'data-scroll': '' }, h('h2.title', `${k.name}`, h('small', C.seasonOf(k))), compView(ui, C, k, st, mine)));
}
