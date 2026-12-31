// db.js - the football database every screen and mode reads from: leagues, clubs, players and national teams.
// Facts come from js/data/real (see its sources); ratings are the game's estimates; the player's own edits sit on top.
import { TEAMS, kitTone, colorDistance } from './teams.js';
import { LEAGUES } from '../season/rules.js';
import { pools, round, fillSquad, matchReady, ageAt } from './people.js';
import { FORMATIONS, pickLineup } from './formations.js';
import { fold, dayOf } from '../core/text.js';
import { hashString } from '../core/math.js';

const PALETTE = { r: '#d3152b', dr: '#8a1420', cl: '#6d1b3b', ga: '#7d1c33', b: '#1f5fc4', rb: '#1b45a4', db: '#14234e', sb: '#79bde9', az: '#1f8fdc', w: '#f5f5f1', k: '#17191d', y: '#f7d117', am: '#f3a51d', gd: '#c6a24a', o: '#f06a22', g: '#0f8a49', dg: '#0e4a30', lg: '#83d64a', p: '#54298a', pk: '#f2a5c4', gy: '#a4abb5', cr: '#f2ead3', tq: '#1fb5a8', bw: '#6a4527' };
const col = c => (c?.[0] === '#' ? c : PALETTE[c] || PALETTE.w);
export const kitOf = s => { const [pattern, a, b, shorts, socks, num] = s.split(','); return { pattern, a: col(a), b: col(b), shorts: col(shorts), socks: col(socks), num: col(num) }; };
const TACTICS = { possession: { press: 0.55, line: 0.6, width: 0.6, tempo: 0.35 }, press: { press: 0.9, line: 0.75, width: 0.55, tempo: 0.65 }, direct: { press: 0.45, line: 0.45, width: 0.65, tempo: 0.8 }, counter: { press: 0.3, line: 0.25, width: 0.5, tempo: 0.85 }, balanced: { press: 0.5, line: 0.5, width: 0.55, tempo: 0.55 } };
export const tacticsFor = style => ({ mentality: 0, build: 0.5, ...(TACTICS[style] || TACTICS.balanced) });
const SHAPES = { possession: ['4-3-3', '4-3-3', '4-2-3-1', '4-1-2-1-2'], press: ['4-2-3-1', '4-3-3', '3-4-3', '4-2-3-1'], direct: ['4-4-2', '4-4-2', '3-5-2', '4-2-3-1'], counter: ['4-2-3-1', '3-5-2', '5-3-2', '4-4-2'], balanced: ['4-2-3-1', '4-1-4-1', '4-3-3', '4-4-2'] };
/** Third shirt: whichever neutral strip is furthest from the other two. */
function third(home, away) { const far = c => Math.min(colorDistance(c.a, kitTone(home)), colorDistance(c.a, kitTone(away))); return [['#f5f5f2', '#1c1f26'], ['#16181d', '#f5f5f2'], ['#ffd21f', '#1c1f26'], ['#19b8a6', '#10201e'], ['#ff6a3d', '#1c1f26']].map(([a, num]) => ({ pattern: 'plain', a, b: num, shorts: a, socks: a, num })).sort((x, y) => far(y) - far(x))[0]; }
const KEEPER = [['#c8e62e', '#1b1d22'], ['#f0762b', '#1b1d22'], ['#2fbf71', '#12241a'], ['#e65aa0', '#2a0f1c'], ['#5b6470', '#f5f5f2']].map(([a, num]) => ({ pattern: 'plain', a, b: num, shorts: a, socks: a, num }));
const keepers = kits => [0, 1].map(i => KEEPER.slice().sort((x, y) => Math.min(colorDistance(y.a, kitTone(kits[i])), colorDistance(y.a, kits[1 - i].a) * 0.6 + 60) - Math.min(colorDistance(x.a, kitTone(kits[i])), colorDistance(x.a, kits[1 - i].a) * 0.6 + 60))[0]);

/** A club or national team in the shape the match engine wants. The squad is worked out the first time it is needed. */
class Side {
  constructor(o) { Object.assign(this, o); this.kits.push(third(...this.kits)); this.gkKits = keepers(this.kits); this.tactics = tacticsFor(this.style); this._p = null; }
  get players() { return this._p || (this._p = this.squad().map(p => matchReady(p))); }
  set players(v) { this._p = v; }
  get formation() { return this._f || (this._f = this.shape && FORMATIONS[this.shape] ? this.shape : bestShape(this)); }
  set formation(f) { this._f = f; }
  get rating() { const top = this.players.slice().sort((a, b) => b.ovr - a.ovr), avg = f => { const l = top.filter(f).slice(0, 4); return Math.round(l.reduce((s, p) => s + p.ovr, 0) / Math.max(1, l.length)); }; return { att: avg(p => 'ST LW RW CAM'.includes(p.pos)), mid: avg(p => ['CM', 'CDM', 'LM', 'RM', 'CAM'].includes(p.pos)), def: avg(p => ['CB', 'LB', 'RB', 'GK'].includes(p.pos)) }; }
  get strength() { return this._s ?? (this._s = Math.round(pickLineup(this.squad(), this.formation).xi.reduce((s, p) => s + p.ovr, 0) / 11)); }
  forget() { this._p = null; this._s = undefined; }
}
/** The formation that suits the squad best among the ones that fit the club's style. */
function bestShape(t) { const l = SHAPES[t.style] || SHAPES.balanced, sq = t.squad(); let b = l[0], bs = -1; [...new Set(l)].forEach((f, i) => { const s = pickLineup(sq, f).xi.reduce((v, p) => v + p.ovr, 0) - i * 3 + (hashString(t.id + f) % 7) * 0.6; if (s > bs) { bs = s; b = f; } }); return b; }

const FIELDS = ['id', 'first', 'last', 'nation', 'pos', 'alt', 'foot', 'height', 'dob', 'number', 'ovr', 'potential', 'caps', 'goals', 'joined', 'until', 'est', 'known', 'hist', 'look', 'loan', 'clubName'];
const ORDER = ['eng1', 'esp1', 'ger1', 'ita1', 'fra1', 'ned1', 'por1', 'sco1', 'eng2', 'usa1', 'mex1', 'bra1', 'ksa1', 'eng3', 'esp2', 'ger2', 'ita2', 'fra2', 'ned2', 'por2', 'sco2', 'bra2', 'ksa2'];
const CONF = { UEFA: 'Europe', CONMEBOL: 'South America', CONCACAF: 'North and Central America', CAF: 'Africa', AFC: 'Asia and Australia', OFC: 'Oceania' };

class DB {
  constructor() {
    this.teams = new Map(TEAMS.map(t => [t.id, Object.assign(t, { league: 'original', country: '', nick: t.name.length > 14 ? t.name.split(' ')[0] : t.name })])); this.leagues = [this.original()]; this.people = new Map(); this.nations = new Map(); this.world = null; this.day = dayOf('2026-12-31'); this.edits = {}; this.clubs = new Map();
  }
  original() { return { id: 'original', name: 'Original clubs', country: 'Sunday Eleven', kind: 'original', clubs: TEAMS.map(t => t.id), note: 'Fictional clubs and players made for this game.' }; }
  /** Read the real data. read(name) returns parsed JSON; by default it is fetched next to this file. */
  async load(read = fetcher) {
    const [w, p, f, c] = await Promise.all(['world.json', 'players.json', 'fixtures.json', 'worldcup.json'].map(read)); this.world = w; this.fixtures = f; this.cup = c; this.day = dayOf(w.built); Object.assign(pools, w.pools);
    for (const [code, name, conf, home, away, pool, strength] of w.nations) this.nations.set(code, { code, name, conf, home, away, pool, strength });
    for (const [club, rows] of Object.entries(p)) for (const r of rows) { const o = {}; FIELDS.forEach((k, i) => { o[k] = r[i] ?? (k === 'alt' ? '' : k === 'clubName' || k === 'foot' ? '' : 0); }); o.alt = o.alt ? o.alt.split('/') : []; o.club = club === 'x' ? '' : club; o.age = ageAt(o, this.day); o.ovr0 = o.ovr; if (!o.known) o.known = null; if (!o.look) o.look = null; if (o.styles0) o.styles = o.styles0; this.people.set(o.id, o); }
    for (const [id, name, nick, code, nat, league, city, stadium, capacity, founded, level, long, home, away, style, shape, extra] of w.clubs) { const t = new Side({ id, name, nick, short: code, nat, league, city, stadium: stadium || `${city || nick} Stadium`, capacity: capacity || Math.round(6000 + Math.max(0, long - 58) ** 1.6 * 330), founded, level, long, kits: [kitOf(home), kitOf(away)], style, shape, extra, country: this.nations.get(nat)?.name || '', squad: () => this.squad(id) }); this.teams.set(id, t); this.clubs.set(id, t); }
    const real = w.leagues.map(l => ({ ...l, name: LEAGUES[l.id].name, country: this.nations.get(LEAGUES[l.id].nat)?.name || '', kind: 'club', tier: LEAGUES[l.id].tier })).sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
    for (const n of this.nations.values()) { const id = 'nt-' + n.code; this.teams.set(id, new Side({ id, code: n.code, name: n.name, nick: n.name, short: n.code, nat: n.code, league: 'nt-' + n.conf, national: true, stadium: `${n.name} National Stadium`, capacity: Math.round(18000 + Math.max(0, n.strength - 60) ** 1.4 * 620), level: n.strength, kits: [kitOf(n.home), kitOf(n.away)], style: ['possession', 'press', 'balanced', 'counter', 'direct'][hashString(n.code) % 5], country: CONF[n.conf], squad: () => this.nationSquad(n.code) })); }
    const nt = Object.entries(CONF).map(([c, name]) => ({ id: 'nt-' + c, name, country: 'National teams', kind: 'national', clubs: [...this.nations.values()].filter(n => n.conf === c && this.canField(n.code)).sort((a, b) => b.strength - a.strength).map(n => 'nt-' + n.code) })).filter(l => l.clubs.length);
    this.byClub = new Map(); for (const o of this.people.values()) if (o.club) (this.byClub.get(o.club) || this.byClub.set(o.club, []).get(o.club)).push(o); this.leagues = [...real, ...nt, this.original()]; for (const id in this.edits) this.applyEdit(id); this.ready = true; return this;
  }
  league(id) { return this.leagues.find(l => l.id === id); }
  leagueOf(clubId) { return this.league(this.team(clubId)?.league); }
  /** A match-ready club or national team: name, kits, formation, squad. */
  team(id) { return this.teams.get(id) || null; }
  clubsOf(leagueId) { return (this.league(leagueId)?.clubs || []).map(id => this.team(id)).filter(Boolean); }
  searchClubs(q) { const s = fold(q.trim()); return [...this.teams.values()].filter(t => fold(t.name).includes(s) || fold(t.nick || '').includes(s) || fold(t.short).startsWith(s)); }

  poolOf(nat) { return this.nations.get(nat)?.pool || 'eng'; }
  /** Short records of a club's squad: the real players, then made-up ones for places no source fills. */
  squad(id) {
    const t = this.clubs.get(id); if (t._sq) return t._sq; const have = (this.byClub.get(id) || []).map(p => round(p, this.poolOf(p.nation))), f = { ENG: ['IRL', 'SCO', 'FRA', 'BRA', 'NGA'], ESP: ['ARG', 'FRA', 'POR'], GER: ['AUT', 'FRA', 'TUR', 'DEN'], ITA: ['ARG', 'FRA', 'BRA', 'CRO'], FRA: ['SEN', 'CIV', 'MLI', 'BRA'], NED: ['BEL', 'DEN', 'GER'], POR: ['BRA', 'BRA', 'ESP'], SCO: ['ENG', 'IRL'], USA: ['CAN', 'ARG', 'COL', 'ENG'], MEX: ['ARG', 'COL', 'URU'], KSA: ['BRA', 'POR', 'SEN'], BRA: ['ARG', 'URU', 'COL'] }[t.nat] || ['BRA', 'SEN', 'FRA'];
    const made = have.length >= 23 && have.some(p => p.pos === 'GK') ? [] : fillSquad({ id, nation: t.nat, pool: this.poolOf(t.nat), strength: t.level - 0.5, have, day: this.day, foreign: f.map(n => [n, this.poolOf(n)]) }); for (const p of made) { p.age = ageAt(p, this.day); p.ovr0 = p.ovr; this.people.set(p.id, p); } return t._sq = [...have, ...made];
  }
  canField(code) { return !!this.cup?.squads?.[code] || (this._per ||= [...this.people.values()].reduce((m, p) => ((m[p.nation] = (m[p.nation] || 0) + 1), m), {}))[code] >= 8 || this.nations.get(code).strength > 62; }
  /** The national squad: the World Cup party where there was one, otherwise the best players of that nationality. */
  nationSquad(code) {
    const cup = this.cup?.squads?.[code], n = this.nations.get(code), all = [...this.people.values()].filter(p => p.nation === code && !p.gen), pick = cup ? cup.map(([id, number]) => ({ ...this.people.get(id), number })) : [];
    if (!cup) { const caps = { GK: 3, CB: 5, LB: 2, RB: 2, CDM: 3, CM: 3, CAM: 2, LM: 1, RM: 1, LW: 2, RW: 2, ST: 3 }, c = {}; for (const p of all.sort((a, b) => b.ovr - a.ovr)) { c[p.pos] = (c[p.pos] || 0) + 1; if (c[p.pos] <= caps[p.pos] && pick.length < 26) pick.push({ ...p, number: 0 }); } }
    const have = pick.map(p => round(p, n.pool)), made = have.length >= 22 ? [] : fillSquad({ id: 'nt-' + code, nation: code, pool: n.pool, strength: n.strength - 4, have, day: this.day }); for (const p of made) { p.age = ageAt(p, this.day); p.ovr0 = p.ovr; } const used = new Set(have.map(p => p.number).filter(Boolean)); let k = 1; for (const p of have) if (!p.number) { while (used.has(k)) k++; p.number = k; used.add(k); } return [...have, ...made];
  }
  person(id) { return this.people.get(id) || null; }

  // ---- the player's own changes to the database
  /** Change a player: { ovr, potential, pos, attrs: { finishing: 80 } }. null puts the original back. */
  edit(id, change) { if (change) this.edits[id] = { ...this.edits[id], ...change, attrs: { ...this.edits[id]?.attrs, ...change.attrs } }; else delete this.edits[id]; this.applyEdit(id); }
  applyEdit(id) { const p = this.people.get(id), e = this.edits[id]; if (!p) return; const o = p.own || (p.own = { ovr: p.ovr, potential: p.potential, pos: p.pos }); Object.assign(p, o, e ? { ovr: e.ovr ?? o.ovr, potential: Math.max(e.potential ?? o.potential, e.ovr ?? o.ovr), pos: e.pos ?? o.pos } : null); p.edit = e || null; p.ovr0 = p.ovr; for (const t of this.teams.values()) if (t.id === p.club || (t.national && t.code === p.nation)) t.forget?.(); }
}
async function fetcher(name) { const url = new URL('./real/' + name, import.meta.url); if (url.protocol === 'file:') { const { readFile } = await import('node:fs/promises'); return JSON.parse(await readFile(url, 'utf8')); } const r = await fetch(url); if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.json(); }
export const db = new DB();
