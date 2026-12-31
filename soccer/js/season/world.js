// world.js - the whole football world of a career: every club, player and competition, moving forward one day at a time.
// No screen code here: tests and both careers use the same object. Everything that has to be saved is plain data.
import { RNG, clamp, lerp, hashString } from '../core/math.js';
import { db, tacticsFor } from '../data/db.js';
import { attributesOf, makePerson, matchReady, round } from '../data/people.js';
import { FORMATIONS, familiarity as fam } from '../data/formations.js';
import { LEAGUES, CUPS, CONT, INTL } from './rules.js';
import { ageOn, day as dayAt, ymd, windows, weekday } from './cal.js';
import { table, standings, record, settle, levelRules, compKey, makeTournament, makeContinental, makeCup } from './comp.js';
import { quickMatch, L, LINE } from './quick.js';
import { valueOf, wageOf, nice, income, ticket, fill, upkeep } from './money.js';
import { openSeason, closeSeason, openCalendar, closeCalendar, summer, playoffs, nationField, euroField, membership as membershipOf } from './season.js';
import { develop, youngster, top } from './growth.js';
import { cpuMarket, renewals, topUp } from './market.js';

const STAT = ['first', 'last', 'nation', 'pos', 'alt', 'foot', 'height', 'dob', 'styles', 'look', 'build', 'ovr0', 'known', 'est', 'gen', 'clubName', 'edit', 'caps', 'goals'];
const DYN = ['club', 'o', 'pot', 'until', 'wage', 'number', 'fit', 'fitDay', 'mood', 'form', 'inj', 'ban', 'yel', 'loan', 'listed', 'joined', 'hist', 'min', 'last5', 'tag', 'squad', 'train', 'talk', 'shape', 'rev', 'share'];
export class WP {                                                                 // a player in this world
  get ovr() { return Math.round(this.o); } get name() { return this.first ? `${this.first} ${this.last}` : this.last; } get potential() { return Math.round(this.pot); }
  get a() { return attributesOf(this, this.o, this.age); }
}
export const blankLine = () => new Array(LINE.length).fill(0);

export class World {
  constructor() { this.p = new Map(); this.c = new Map(); this.comps = {}; this.old = []; this.byDay = new Map(); this.news = []; this.free = new Set(); this.coef = {}; this.nid = 1; this.v = 1; this.moves = []; this.hooks = {}; this.nat = new Map(); this.held = null; }

  // ---------------------------------------------------------------- beginning
  /** scope: 'real' or 'original'. start: first day of the career. quiet: called now and then with the share done. */
  static create({ seed = 1, scope = 'real', start = dayAt(2026, 7, 1) } = {}) {
    const W = new World(); W.rng = new RNG(seed); W.seed = seed; W.scope = scope; W.year = 2026; W.day = dayAt(2026, 7, 1); W.start = Math.max(start, W.day);
    if (scope === 'original') db.leagues.find(l => l.id === 'original').clubs.forEach((id, i) => W.addClub(db.team(id), i < 12 ? 'orig1' : 'orig2')); else { for (const l of db.leagues) if (l.kind === 'club') for (const id of l.clubs) W.addClub(db.team(id), l.id); for (const t of db.clubs.values()) if (!t.league) W.addClub(t, ''); }
    if (scope === 'real') for (const r of db.people.values()) if (!r.club && r.clubName) W.addPlayer(r, '');
    W.squads(); W.base = top(W); for (const c of W.c.values()) W.fund(c, true); openSeason(W, 2026); if (scope === 'real') openCalendar(W, 2026); W.index(); return W;
  }
  /**
   * One competition on its own, without leagues, money or transfers: a tournament for national teams, a European cup or a domestic cup.
   * The World Cup of 2026 uses its real groups and squads; every other field is worked out from the database.
   */
  static single({ seed = 1, id }) {
    const W = new World(); W.rng = new RNG(seed); W.seed = seed; W.scope = 'cup'; W.year = 2026; W.day = dayAt(2026, 8, 1); W.fixed = {}; let k; const I = INTL[id];
    if (I) {
      const y = I.first, groups = id === 'wc' && db.cup?.groups ? db.cup.groups.map(g => g.map(c => 'nt-' + c)) : null, teams = groups ? groups.flat() : nationField(null, id, y, 0); W.year = y; W.day = dayAt(y, ...I.from) - 3;
      for (const t of teams) { const code = t.slice(3); W.fixed[code] = db.nationSquad(code).map(r => { const p = W.p.get(r.id) || W.addPlayer(r, ''); p.number = r.number; p.clubName = db.team(r.club)?.name || r.clubName || (r.gen ? 'Club not in the database' : ''); return p.id; }); }
      k = makeTournament(id, y, { ...W.ctx, teams, groups, limit: (t, g) => g.filter(x => db.nations.get(x.slice(3)).conf === db.nations.get(t.slice(3)).conf).length < 4 });
    } else {
      const C = CUPS[id], put = (l, lg) => { for (const c of l) if (!W.c.has(c)) W.addClub(db.team(c), lg); }; if (id === 'orig_cup') db.leagues.find(l => l.id === 'original').clubs.forEach((c, i) => put([c], i < 12 ? 'orig1' : 'orig2')); else for (const l of db.leagues) if (l.kind === 'club' && (CONT[id] || LEAGUES[l.id].nat === C.nat)) put(l.clubs, l.id); if (CONT[id]) for (const t of db.clubs.values()) if (!t.league) put([t.id], '');
      if (CONT[id]) { const E = euroField(W, 2026), keep = new Set(E[id]); for (const c of [...W.c.values()]) if (!keep.has(c.id)) { for (const [pid, p] of W.p) if (p.club === c.id) W.p.delete(pid); W.c.delete(c.id); } W._ctx = null; k = makeContinental(id, E[id], 2026, W.ctx); W.day = Math.min(...k.m.map(m => m.d)) - 3; } else { const t = Object.values(membershipOf(W)).flat(); k = makeCup(id, t, 2026, W.ctx); W.day = Math.min(...k.m.map(m => m.d)) - 3; }
      W.squads();
    }
    W.start = W.day; for (const p of W.p.values()) { p.age = ageOn(p.dob, W.day); p.fitDay = W.day; } W.free.clear(); W.comps[k.key] = k; W.index(); return W;
  }
  addClub(t, lg) {
    const LG = LEAGUES[lg], level = t.level ?? t.strength, c = { id: t.id, team: t, lg, nat: t.nat || LG?.nat || '', rep: clamp((level * 0.6 + (t.long ?? level) * 0.4 - 50) * 2.5 + (t.extra || 0), 12, 99), cash: 0, tb: 0, wb: 0, fm: t.formation, tac: { ...t.tactics }, form: 0, squad: [], conf: t.extra && t.nat === 'USA' ? t.extra : t.conf };
    this.c.set(t.id, c); const list = t.squad ? db.squad(t.id) : t.players; for (const r of list) this.addPlayer(r, t.id); return c;
  }
  addPlayer(r, club) {
    const p = new WP(); for (const k of STAT) if (r[k] !== undefined) p[k] = r[k]; p.id = r.id; p.club = club; p.o = r.ovr0 ?? r.ovr; p.ovr0 = p.o; p.pot = Math.max(r.potential || p.o, p.o); p.number = r.number || 0; p.alt = r.alt || []; round(p, db.poolOf(p.nation));
    if (r.finishing) { p.known = {}; for (const k in attributesOf({ ...r, id: r.id, known: null })) if (typeof r[k] === 'number') p.known[k] = r[k]; } if (!p.dob) p.dob = this.day - Math.round((r.age || 25) * 365.25 + (hashString(r.id) % 360)); p.age = ageOn(p.dob, this.day);
    Object.assign(p, { fit: 1, fitDay: this.day, mood: 0.62, form: 0, inj: null, ban: 0, yel: 0, loan: null, listed: 0, joined: r.joined || this.day - 400, hist: [], min: 0, last5: [] }); const c = this.c.get(club), h = hashString('c' + p.id);
    p.until = r.until && r.until > this.day ? r.until : dayAt(2027 + (p.age < 23 ? 2 : p.age < 30 ? 1 : 0) + h % (p.age > 32 ? 1 : 3), 6, 30); p.wage = c ? wageOf(p.o, c.lg, c.rep) : wageOf(p.o, '', 60); this.p.set(p.id, p); if (!club) { p.club = ''; if (!p.clubName) this.free.add(p.id); } return p;
  }
  squads() { for (const c of this.c.values()) c.squad = []; for (const p of this.p.values()) if (p.club) this.c.get(p.club)?.squad.push(p); }
  /** Budgets for a new season from what the club earns. */
  fund(c, first = false) {
    const lg = this.comps[compKey(c.lg, this.year - 1)], n = lg ? standings(lg).findIndex(r => r.id === c.id) / lg.teams.length : 0.5, i = income(c, n < 0 ? 0.5 : n), all = i.tv + i.gate + i.sponsors, wages = c.squad.reduce((s, p) => s + (p.wage || 0), 0) * 52;
    c.wb = nice(Math.max(all * 0.6, wages * 1.04) / 52); if (first) c.cash = nice(all * 0.22); else if (!this.hooks.mineClub?.(c.id)) c.cash = clamp(c.cash, -all * 0.05, all * 0.4); c.tb = nice(clamp(all * 0.13 + c.cash * 0.4, all * 0.02, all * 0.6)); c.inc = all; c.fix = i.tv + i.sponsors;
  }

  /** Money in or out of a club. kind: what for, kept in the books of the user's own club. */
  pay(c, v, kind) { c.cash += v; if (this.hooks.mineClub?.(c.id)) this.hooks.book?.(kind, v); }

  // ---------------------------------------------------------------- looking things up
  name(id) { return id.startsWith?.('nt-') ? db.team(id).name : this.c.get(id)?.team.name || db.team(id)?.name || id; }
  nick(id) { const t = this.c.get(id)?.team || db.team(id); return t?.nick || t?.name || id; }
  comp(id, year) { return this.comps[compKey(id, year ?? this.yearOf(id))]; }
  yearOf(id) { return LEAGUES[id]?.cal || CUPS[id]?.cal ? ymd(this.day)[0] : this.year; }
  leagueOf(clubId) { const c = this.c.get(clubId); return c && this.comp(c.lg); }
  /** Competitions a club or national team is in this season. */
  compsOf(id) { return Object.values(this.comps).filter(k => k.teams.includes(id)); }
  fixtures(id) { const l = []; for (const k of this.compsOf(id)) for (const m of k.m) if (m.h === id || m.a === id) l.push(m); return l.sort((a, b) => a.d - b.d); }
  next(id, from = this.day) { let b = null; for (const k of this.compsOf(id)) for (const m of k.m) if (!m.x && (m.h === id || m.a === id) && m.d >= from && (!b || m.d < b.d)) b = m; return b; }
  matchesOn(d) { return this.byDay.get(d) || []; }
  value(p) { return valueOf(p, this.day, this.c.get(p.club)?.lg); }
  /** Season figures of a player: totals over the competitions in progress (friendlies do not count), or one competition. */
  stats(id, key = null) { const t = blankLine(); for (const k in this.comps) if (key ? k === key : this.comps[k].type !== 'fr') { const s = this.comps[k].sc[id]; if (s) for (let i = 0; i < t.length; i++) t[i] += s[i]; } return t; }
  fitness(p) { return Math.min(1, p.fit + (this.day - p.fitDay) * 0.058); }
  hurt(p) { return p.inj && p.inj[1] > this.day ? p.inj : null; }
  ready(p) { return !this.hurt(p) && !p.ban; }
  window(d = this.day) { const [, m, q] = ymd(d); return m === 7 || m === 8 || (m === 9 && q === 1) || m === 1 || (m === 2 && q === 1); }

  // ---------------------------------------------------------------- team selection
  /** Best available eleven and bench. o: { rest: how much tiredness counts, rate: p => extra points, need: number on the bench } */
  pick(squad, fm, o = {}) {
    const slots = FORMATIONS[fm] || FORMATIONS['4-3-3'], used = new Set(), xi = new Array(11), rest = o.rest ?? 0.2, pool = squad.filter(p => this.ready(p)), short = pool.length < 14 ? squad.filter(p => !this.ready(p) && !p.ban && !(this.hurt(p)?.[1] - this.day > 12)) : [], men = [...pool, ...short], worth = new Map(); if (men.length < 11) for (const p of squad) if (!men.includes(p)) men.push(p);
    for (const p of men) worth.set(p, (p.o + (p.form || 0) * 1.6 + (o.rate ? o.rate(p) : 0)) * (1 - rest + rest * this.fitness(p))); const order = [...slots.keys()].sort((a, b) => (HARD[slots[b].pos] || 0) - (HARD[slots[a].pos] || 0));
    for (const i of order) { let b = null, bv = -1; for (const p of men) { if (used.has(p)) continue; const v = worth.get(p) * fam(p.pos, slots[i].pos, p.alt); if (v > bv) { bv = v; b = p; } } used.add(b); xi[i] = b; }
    const left = men.filter(p => !used.has(p)).sort((a, b) => worth.get(b) - worth.get(a)), gk = left.find(p => p.pos === 'GK'), bench = [...(gk ? [gk] : []), ...left.filter(p => p.pos !== 'GK').slice(0, (o.need || 9) - (gk ? 1 : 0))]; return { xi, bench };
  }
  /** Everything quickMatch needs to know about one side. */
  side(id, m, k) {
    const c = this.c.get(id), nt = !c, squad = nt ? this.natSquad(id) : c.squad, fm = nt ? db.team(id).formation : c.fm, own = this.hooks.lineup?.(id, m, k), big = k.type === 'cont' || (k.type === 'league' ? 1 : 0), sel = own || this.pick(squad, fm, { rest: big ? 0.3 : 0.55 }), slots = FORMATIONS[own?.formation || fm] || FORMATIONS['4-3-3'], w = p => { p.fitness = this.fitness(p); return p; };
    return { xi: sel.xi.map((p, i) => ({ p: w(p), pos: slots[i].pos })), bench: sel.bench.map(w), tactics: own?.tactics || c?.tac || tacticsFor(db.team(id).style), boost: own?.boost || 0, pen: own?.takers?.penalty, care: own?.care, sel };
  }
  /** The best squad a country can call on, worked out afresh when players have changed. */
  natSquad(id) {
    const code = id.slice(3), box = this.nat.get(code); if (this.fixed?.[code]) return this.fixed[code].map(i => this.p.get(i)); if (box && this.day - box.d < 45) return box.l; const pool = (this._nat && this._natDay === this.day ? this._nat : (this._natDay = this.day, this._nat = [...this.p.values()].reduce((m, p) => ((m.get(p.nation) || m.set(p.nation, []).get(p.nation)).push(p), m), new Map()))).get(code) || [], cap = { GK: 3, CB: 5, LB: 2, RB: 2, CDM: 3, CM: 4, CAM: 2, LM: 2, RM: 2, LW: 3, RW: 3, ST: 4 }, n = {}, l = [];
    for (const p of pool.filter(p => !this.hurt(p) || this.hurt(p)[1] - this.day < 14).sort((a, b) => b.o + b.form - a.o - a.form)) { n[p.pos] = (n[p.pos] || 0) + 1; if (n[p.pos] <= cap[p.pos] && l.length < 26) l.push(p); }
    const N = db.nations.get(code) || { pool: 'eng', strength: 60 }; if (l.length < 20 || !l.some(p => p.pos === 'GK')) { const rng = new RNG(hashString(code + this.year)), want = ['GK', 'GK', 'CB', 'CB', 'CB', 'LB', 'RB', 'CDM', 'CM', 'CM', 'CAM', 'LW', 'RW', 'ST', 'ST', 'CB', 'CM', 'LW', 'RW', 'ST', 'CDM', 'LB', 'RB']; want.forEach((pos, i) => { if ((n[pos] || 0) < (pos === 'GK' ? 2 : want.slice(0, i + 1).filter(x => x === pos).length) && l.length < 23) { const r = makePerson(rng, { id: `n-${code}-${this.year}-${i}`, nation: code, pool: N.pool, pos, ovr: N.strength - 4 + rng.gauss(2), age: 21 + rng.next() * 9, day: this.day }), p = this.p.get(r.id) || this.addPlayer(r, ''); p.tag = 'abroad'; p.clubName ||= 'Club outside this database'; this.free.delete(p.id); n[pos] = (n[pos] || 0) + 1; l.push(p); } }); }
    this.nat.set(code, { d: this.day, l }); return l;
  }

  // ---------------------------------------------------------------- playing
  /** Play a match on paper. */
  sim(m, extra = {}) { const k = this.comps[m.k], h = this.side(m.h, m, k), a = this.side(m.a, m, k); return quickMatch(this.rng, [h, a], { neutral: !!m.nt, level: levelRules(k, m), ...extra }); }
  /** Enter a result: tables, player figures, tiredness, cards, injuries, money. */
  apply(m, r) {
    const k = this.comps[m.k], own = this.hooks.watch?.(m, k); record(k, m, { x: r.x, e: r.e, p: r.p, g: own || k.watch ? r.goals : r.goals.length ? r.goals.map(g => [g[0], g[1], g[2], g[3], g[4]]) : undefined }); if (r.motm) m.b = r.motm; const men = new Set();
    for (const q of r.men) {
      const p = this.p.get(q.id); if (!p) continue; men.add(p.id); const s = k.sc[p.id] || (k.sc[p.id] = blankLine()); for (let i = 0; i < s.length; i++) s[i] += q.line[i]; const min = q.line[L.mins], rt = q.line[L.rating] / 100;
      p.fit = clamp(this.fitness(p) - (this.hooks.tire?.(p) ?? 1) * min / 90 * (p.pos === 'GK' ? 0.07 : lerp(0.36, 0.17, clamp(((p.a.stamina || 65) - 45) / 50, 0, 1))) - (r.e ? 0.05 : 0), 0.25, 1); p.fitDay = this.day; p.min += min; if (min > 20) { p.last5.unshift(Math.round(rt * 10) / 10); p.last5.length = Math.min(5, p.last5.length); p.form = clamp((p.last5.reduce((x, y) => x + y, 0) / p.last5.length - 6.8) * 0.9, -1.5, 1.5) * Math.min(1, p.last5.length / 3); }
      if (k.type === 'intl') p.caps = (p.caps || 0) + 1, p.goals = (p.goals || 0) + q.line[L.goals]; if (q.line[L.yellow] && k.type === 'league') { p.yel++; if (p.yel % 5 === 0) p.ban++; } if (q.line[L.red]) p.ban += this.rng.chance(0.5) ? 1 : this.rng.chance(0.6) ? 2 : 3;
    }
    for (const id of [m.h, m.a]) for (const p of this.c.get(id)?.squad || []) if (p.ban && !men.has(p.id)) p.ban--; for (const [id, name, days] of r.inj) { const p = this.p.get(id); if (p) p.inj = [name, this.day + Math.max(1, Math.round(days * (this.hooks.heal?.(p) ?? 1))) + 1]; }
    for (const [i, id] of [m.h, m.a].entries()) { const c = this.c.get(id); if (!c) continue; const w = Math.sign(r.x[i] - r.x[1 - i]); c.form = clamp(c.form * 0.82 + w * 0.3, -1, 1); if (i === 0 && !m.nt) this.pay(c, Math.round(c.team.capacity * fill(c) * ticket(c.rep) * (k.type === 'cont' ? 1.25 : k.type === 'cup' ? 0.75 : k.type === 'fr' ? 0.3 : 1)), 'tickets'); if (k.type === 'cont' && k.stages[m.s].t === 'table' && w >= 0) this.pay(c, CONT[k.id][w > 0 ? 'win' : 'draw'] * 1e6, 'prizes'); }
    if (k.type === 'cont') for (const [i, id] of [m.h, m.a].entries()) { const n = this.c.get(id)?.nat; if (n) this.coef[n] = (this.coef[n] || 0) + (r.x[i] > r.x[1 - i] ? 2 : r.x[0] === r.x[1] ? 1 : 0) * ({ ucl: 1.5, uel: 1.1, uecl: 0.8 }[k.id] || 1); }
    this.hooks.result?.(m, k, r); return r;
  }
  /** The user's match today, if there is one that has not been played. */
  mine() { const id = this.held; return id ? this.matchesOn(this.day).find(m => !m.x && this.hooks.mine?.(m)) || null : null; }
  /** Play everybody else's matches today. */
  playDay() { for (const m of this.matchesOn(this.day)) if (!m.x && !this.hooks.mine?.(m)) { const c = this.comps[m.k]; if (c) this.apply(m, this.sim(m)); } }
  /** Finish today and wake up tomorrow. Call it once every match of the day has been played. */
  endDay() {
    this.playDay(); let fresh = false; for (const k of Object.values(this.comps)) if (k.champ === null && k.m.length) { const e = settle(k, this.ctx); if (e.length) { fresh = true; for (const x of e) this.stage(x); } } if (fresh) { if (this.scope !== 'cup') playoffs(this); this.index(); }
    this.day++; const [y, mo, d] = ymd(this.day), wd = weekday(this.day); if (this.scope === 'cup') { this.hooks.day?.(this.day, wd, mo, d); return this.day; }
    if (wd === 1) { for (const c of this.c.values()) { const w = c.squad.reduce((s, p) => s + (p.wage || 0), 0); if (this.hooks.mineClub?.(c.id)) this.hooks.week?.(c, w); else c.cash += (c.fix || 0) / 52 - upkeep(c) - w; } }
    if (d === 1) this.month(mo, y); if (this.window()) { if (this.rng.chance(0.75)) cpuMarket(this); if (wd === 4) topUp(this); } this.hooks.day?.(this.day, wd, mo, d); return this.day;
  }
  month(mo, y) {
    for (const p of this.p.values()) p.age = ageOn(p.dob, this.day); develop(this); if (mo === 7) { closeSeason(this); openSeason(this, y); this.index(); this.hooks.season?.(y); } if (mo === 1 && this.scope === 'real') { closeCalendar(this); openCalendar(this, y); this.index(); this.hooks.calendar?.(y); } if (mo === 6) summer(this, y), this.index(); if (mo === 5) renewals(this);
  }
  /** Something was decided in a competition: prize money, news, and the next round's clashes moved. */
  stage(e) {
    const k = e.comp; if (e.type === 'champion') { const c = this.c.get(e.team), C = CONT[k.id]; if (c) { c.rep = clamp(c.rep + (k.type === 'cont' ? 1.6 : k.type === 'league' ? 0.9 : 0.4), 10, 99.5); if (C) this.pay(c, C.champ * 1e6, 'prizes'); else if (CUPS[k.id]) this.pay(c, CUPS[k.id].pot * 1e6, 'prizes'); } this.hooks.champion?.(k, e.team); return; }
    const S = k.stages[k.cur]; if (k.type === 'cont' && S.t === 'ko') { const C = CONT[k.id], pay = { 'Play-offs': 1, 'Round of 16': C.r16, 'Quarter-finals': C.qf, 'Semi-finals': C.sf, Final: C.f }[S.n] || 0; for (const t of S.ties) for (const id of [t.a, t.b]) { const c = this.c.get(id); if (c && pay) this.pay(c, pay * 1e6, 'prizes'); } } this.hooks.stage?.(k, S);
  }
  get ctx() { return this._ctx || (this._ctx = { rng: this.rng, nationOf: id => this.c.get(id)?.nat || 'X', repOf: id => this.c.get(id)?.rep ?? db.team(id)?.level ?? 0, tierOf: id => LEAGUES[this.c.get(id)?.lg]?.tier ?? 9, conf: id => this.c.get(id)?.conf || (this.c.get(id)?.team.conf ?? 'E') }); }

  // ---------------------------------------------------------------- the calendar
  /** Sort every unplayed match into its day, moving league matches out of the way of cups and Europe. */
  index() {
    this.byDay = new Map(); const busy = new Map(), put = (id, d) => { (busy.get(id) || busy.set(id, new Set()).get(id)).add(d); }, free = (id, d) => { const b = busy.get(id); return !b || !(b.has(d) || b.has(d - 1) || b.has(d + 1)); }, all = Object.values(this.comps).flatMap(k => k.m), rank = { intl: 0, cont: 1, cup: 2, po: 2, league: 3 };
    for (const m of all) if (m.x) { put(m.h, m.d); put(m.a, m.d); } const todo = all.filter(m => !m.x).sort((a, b) => rank[this.comps[a.k].type] - rank[this.comps[b.k].type] || a.d - b.d);
    for (const m of todo) {
      const ok = d => d >= this.day && free(m.h, d) && free(m.a, d); if (!ok(m.d) || (m.o && ok(m.o))) { const o = m.o || m.d; let d = -1; if (ok(o)) d = o; else for (let i = 1; i < 75 && d < 0; i++) for (const t of i < 3 ? [o + i, o - i] : [o + i]) if (ok(t) && !(this.comps[m.k].type === 'league' && weekday(t) === 5 && i > 2)) { d = t; break; } if (d >= 0) { if (d !== m.d) m.o ??= m.d; m.d = d; if (m.o === d) delete m.o; } else if (m.d < this.day) m.d = this.day; }
      put(m.h, m.d); put(m.a, m.d);
    }
    for (const m of all) (this.byDay.get(m.d) || this.byDay.set(m.d, []).get(m.d)).push(m);
  }

  // ---------------------------------------------------------------- people moving
  /** Put a player in another club. '' means without a club. */
  move(p, to, { fee = 0, wage = 0, years = 3, loan = null } = {}) {
    const from = this.c.get(p.club), c = this.c.get(to); if (from) from.squad.splice(from.squad.indexOf(p), 1); this.free.delete(p.id); if (from && fee) { this.pay(from, fee, 'sales'); from.tb += Math.round(fee * (this.hooks.mineClub?.(from.id) ? this.hooks.share?.() ?? 0.75 : 0.75)); } if (c && fee) { this.pay(c, -fee, 'transfers'); c.tb = Math.max(0, c.tb - fee); }
    if (!loan && (fee || (to && p.o >= 70) || p.o >= 80)) { this.moves.push([this.day, p.id, p.club || p.clubName || '', to, fee]); if (this.moves.length > 1500) this.moves.shift(); } p.club = to; p.listed = 0; p.joined = this.day; p.loan = loan; if (!c) { this.free.add(p.id); p.number = 0; return; }
    if (!loan) { p.wage = wage || wageOf(p.o, c.lg, c.rep); const [y, m] = ymd(this.day); p.until = dayAt(y + years + (m > 6 ? 0 : -1), 6, 30); p.mood = Math.max(p.mood, 0.66); } p.number = this.shirt(c, p); c.squad.push(p); p.last5 = []; p.form = 0;
  }
  shirt(c, p) { const taken = new Set(c.squad.map(q => q.number)); if (p.number && !taken.has(p.number)) return p.number; const like = { GK: [1, 13, 12, 31], CB: [4, 5, 15, 24, 3], LB: [3, 21, 23], RB: [2, 22, 12], CDM: [6, 16, 4], CM: [8, 14, 18, 16], CAM: [10, 20, 18], LM: [11, 21], RM: [7, 17], LW: [11, 17, 21], RW: [7, 19, 17], ST: [9, 19, 29, 23] }[p.pos] || []; for (const n of [...like, ...Array(74).keys()].map((n, i) => (i < like.length ? n : n - like.length + 25))) if (n > 0 && n < 100 && !taken.has(n)) return n; return 99; }
  addYouth(c, lvl, N, o) { const r = youngster(this, c, lvl, N, o), p = this.addPlayer({ ...r, club: c.id }, c.id); p.number = 0; p.number = this.shirt(c, p); p.wage = nice(p.wage * 0.5); c.squad.push(p); return p; }
  remove(p) { const c = this.c.get(p.club); if (c) c.squad.splice(c.squad.indexOf(p), 1); this.free.delete(p.id); this.p.delete(p.id); }
  nationOf(c) { return db.nations.get(c.nat); }
  newId(k) { return `${k}${this.nid++}`; }
  /** The squad as the 3D match wants it: full attributes, today's form and fitness in. */
  matchPlayer(p, lift = 0) { const o = clamp(p.o + (p.form || 0) * 0.8 + ((p.mood ?? 0.62) - 0.62) * 5 + lift, 40, 97), r = matchReady(p, o, p.age); r.fitness = this.fitness(p); r.name = p.name; return r; }

  // ---------------------------------------------------------------- saving
  /** Round what is kept and rebuild what is derived, so that a loaded game carries on exactly like the one that was saved. */
  tidy() { for (const p of this.p.values()) for (const k of DYN) if (typeof p[k] === 'number' && !Number.isInteger(p[k])) p[k] = Math.round(p[k] * 1000) / 1000; this.squads(); this.free = new Set([...this.p.values()].filter(p => !p.club && !p.tag && !p.clubName).map(p => p.id)); this.nat.clear(); this._nat = this._pos = null; this._natDay = this._mDay = -1; }
  toJSON() {
    this.tidy();
    const z = v => (v === '' || v === null || v === undefined || v === false ? 0 : v), pack = p => { const o = [p.id]; for (const k of STAT) o.push(z(p[k])); for (const k of DYN) o.push(z(p[k])); while (o[o.length - 1] === 0) o.pop(); return o; };
    return { v: this.v, seed: this.seed, rs: this.rng.s, scope: this.scope, year: this.year, day: this.day, start: this.start, nid: this.nid, base: this.base, trim: this.trim, fixed: this.fixed, coef: this.coef, euro: this.euro, old: this.old, moves: this.moves, comps: this.comps, players: [...this.p.values()].map(pack), clubs: [...this.c.values()].map(({ team, squad, ...c }) => c) };
  }
  static from(s) {
    const W = new World(); Object.assign(W, { v: s.v, seed: s.seed, scope: s.scope, year: s.year, day: s.day, start: s.start, nid: s.nid, base: s.base, trim: s.trim, fixed: s.fixed, coef: s.coef || {}, euro: s.euro, old: s.old || [], moves: s.moves || [], comps: s.comps }); W.rng = new RNG(1); W.rng.s = s.rs;
    for (const r of s.players) { const p = new WP(); p.id = r[0]; STAT.forEach((k, i) => { p[k] = r[1 + i] || (k === 'alt' || k === 'styles' ? [] : r[1 + i] ?? 0); }); DYN.forEach((k, i) => { p[k] = r[1 + STAT.length + i] ?? 0; }); for (const k of ['hist', 'last5']) p[k] ||= []; for (const k of ['inj', 'loan', 'known', 'look', 'edit', 'shape', 'train']) p[k] ||= null; p.club ||= ''; p.clubName ||= ''; p.first ||= ''; p.age = ageOn(p.dob, W.day); W.p.set(p.id, p); }
    for (const c of s.clubs) W.c.set(c.id, { ...c, team: db.team(c.id), squad: [] }); W.tidy(); W.index(); return W;
  }
}
const HARD = { GK: 9, CB: 5, ST: 6, LB: 5, RB: 5, CDM: 3, LW: 4, RW: 4, LM: 4, RM: 4, CAM: 3, CM: 2 };
