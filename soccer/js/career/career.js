// career.js - what both careers share: the day by day flow, matches (played, simulated or half of each), messages, records.
import { World } from '../season/world.js';
import { CUPS, CONT, INTL, LEAGUES } from '../season/rules.js';
import { standings, table, levelRules, runOf, lastTable, compKey } from '../season/comp.js';
import { quickMatch, L } from '../season/quick.js';
import { fromMatch, merge, logOf } from '../season/result.js';
import { fill } from '../season/money.js';
import { ymd, weekday, day as dayAt } from '../season/cal.js';
import { db } from '../data/db.js';
import { FORMATIONS } from '../data/formations.js';
import { weatherFor } from '../data/weather.js';
import { bestAwayKit } from '../data/teams.js';
import { RNG, clamp, hashString } from '../core/math.js';
import { nth, date, money, plural } from '../core/text.js';

export class Career {
  constructor(W, U) { this.W = W; this.U = U; this.stops = []; this.live = null; this.last = null; this.wire(); }
  /** Connect this career to its world. Subclasses add their own hooks. */
  wire() {
    const H = this.W.hooks = {}; H.mineClub = id => !!id && id === this.U.club; H.mine = m => this.isMine(m); H.lineup = (id, m, k) => (this.isMine(m) && id === this.mySide(m) ? this.lineup(m, k) : null); H.watch = m => this.isMine(m); H.result = (m, k, r) => { if (this.isMine(m)) this.onResult(m, k, r); };
    H.day = (d, wd, mo, dd) => this.onDay(d, wd, mo, dd); H.season = y => this.onSeason(y); H.calendar = y => this.onCalendar?.(y); H.review = (R, comps) => this.onReview(R, comps); H.champion = (k, t) => this.onChampion(k, t); H.stage = (k, S) => this.onStage(k, S); return H;
  }
  get day() { return this.W.day; }
  get club() { return this.W.c.get(this.U.club) || null; }
  get league() { return this.club ? this.W.comp(this.club.lg) : null; }
  get season() { const y = this.W.year; return `${y}/${String(y + 1).slice(2)}`; }
  /** The side that is mine in this match. */
  mySide(m) { return m.h === this.U.club || m.a === this.U.club ? this.U.club : this.U.nt; }
  isMine(m) { const c = this.U.club, n = this.U.nt; return (!!c && (m.h === c || m.a === c)) || (!!n && (m.h === n || m.a === n)); }
  p(id) { return this.W.p.get(id); }

  // ---------------------------------------------------------------- moving through time
  /** My unplayed match today. */
  today() { return this.W.matchesOn(this.W.day).find(m => !m.x && this.isMine(m)) || null; }
  /** The next match from today on. */
  nextMatch() { const a = this.U.club && this.W.next(this.U.club), b = this.U.nt && this.W.next(this.U.nt); return a && b ? (a.d <= b.d ? a : b) : a || b || null; }
  fixtures() { const l = this.U.club ? this.W.fixtures(this.U.club) : []; return this.U.nt ? [...l, ...this.W.fixtures(this.U.nt)].sort((a, b) => a.d - b.d) : l; }
  /** Go on one day. Returns the reason to stop, or null: { why: 'match', m } | { why: 'inbox', msg } | { why: 'review' } | { why: 'over' } */
  step() {
    if (this.U.over) return { why: 'over' }; const m = this.today(); if (m) return { why: 'match', m }; const q = this.U.inbox.find(q => q.need && !q.done); if (q) return { why: 'inbox', msg: q };
    this.stops = []; this.W.endDay(); this.tidyInbox(); return this.stops[0] || null;
  }
  stop(why, more) { this.stops.push({ why, ...more }); }

  // ---------------------------------------------------------------- messages
  /** Put something in the inbox. o: { need: has to be answered, acts: [[id, label, kind]], data, until, quiet } */
  post(kind, title, text, o = {}) { const { quiet, ...r } = o, q = { id: this.U.mid = (this.U.mid || 0) + 1, d: this.W.day, kind, title, text, ...r }; if (quiet) q.read = 1; this.U.inbox.unshift(q); if (o.need || o.halt) this.stop('inbox', { msg: q }); return q; }
  tidyInbox() { const I = this.U.inbox, d = this.W.day; for (const q of I) if (q.acts && !q.done && q.until && q.until < d) { q.done = 'late'; q.reply = 'No answer was given in time.'; this.expired?.(q); } if (I.length > 140) this.U.inbox = I.filter((q, i) => i < 110 || (q.acts && !q.done)); }
  unread() { return this.U.inbox.filter(q => !q.read || (q.need && !q.done)).length; }

  // ---------------------------------------------------------------- matches
  compName(k) { return k.type === 'fr' ? 'Friendly' : k.name; }
  /** "Premier League, round 12", "FA Cup, quarter-finals, second leg" */
  matchTitle(m) { const k = this.W.comps[m.k], S = k.stages[m.s]; if (k.type === 'fr') return 'Friendly'; if (S.t === 'table') return `${k.name}, ${S.groups.length > 1 && k.type === 'intl' ? S.gn[S.groups.findIndex(g => g.includes(m.h))] : `round ${m.r}`}`; return `${k.name}, ${S.n.toLowerCase()}${S.legs === 2 ? (m.leg === 1 ? ', first leg' : ', second leg') : ''}`; }
  teamInfo(id) { return this.W.c.get(id)?.team || db.team(id); }
  /** A team the way the 3D match wants it, with today's players. */
  matchTeam(id, men, fm, tac, lift = 0) {
    const t = this.teamInfo(id), players = men.map(p => this.W.matchPlayer(p, lift)), top = players.slice(0, 11), av = k => { const l = top.filter(p => k.includes(p.pos)); return Math.round(l.reduce((s, p) => s + p.ovr, 0) / Math.max(1, l.length)) || 60; };
    return { id: t.id, name: t.name, nick: t.nick || t.name, short: t.short, kits: t.kits, gkKits: t.gkKits, style: t.style, formation: fm, tactics: { ...tac }, stadium: t.stadium, capacity: t.capacity, city: t.city, league: t.league, country: t.country, national: t.national, tier: t.tier, players, rating: { att: av(['ST', 'LW', 'RW', 'CAM']), mid: av(['CM', 'CDM', 'LM', 'RM', 'CAM']), def: av(['CB', 'LB', 'RB', 'GK']) }, strength: Math.round(top.reduce((s, p) => s + p.ovr, 0) / 11), ovr: Math.round(top.reduce((s, p) => s + p.ovr, 0) / 11) };
  }
  /** Where, when and in what weather. Always the same answer for the same match. */
  scene(m) {
    const k = this.W.comps[m.k], rng = new RNG(hashString(`${this.W.seed}|${m.k}|${m.i}`)), nat = k.type === 'intl' ? null : this.teamInfo(m.h).nat, wd = weekday(m.d), [, mo] = ymd(m.d), mid = wd > 1 && wd < 6; let stadium = m.h;
    if (m.nt && k.type !== 'intl') { const cup = k.nat !== 'EUR' && db.team('nt-' + k.nat), big = [...this.W.c.values()].filter(c => c.id !== m.h && c.id !== m.a && c.team.capacity > 55000); stadium = cup ? cup.id : rng.pick(big.length ? big : [this.W.c.get(m.h)]).id; }
    const w = weatherFor(rng, this.teamInfo(stadium).country || '', mo); return { stadium, time: mid ? 'night' : rng.weighted([['day', 5], ['dusk', 3], ['night', 2]], x => x[1])[0], weather: w, fill: m.nt ? 0.98 : this.W.c.get(m.h) ? fill(this.W.c.get(m.h)) * (k.type === 'fr' ? 0.45 : 1) : 0.95 };
  }
  /** Start working through my match. Nothing is final until finish() or simRest(). */
  begin(m) { const k = this.W.comps[m.k], sides = [this.W.side(m.h, m, k), this.W.side(m.a, m, k)]; for (const s of sides) s.fm = null; this.live = { m, k, sides, at: 0, part: null, rules: levelRules(k, m), side: this.mySide(m) === m.h ? 0 : 1 }; sides[0].fm = this.fmOf(m.h, m, k); sides[1].fm = this.fmOf(m.a, m, k); return this.live; }
  fmOf(id, m, k) { return (this.isMine(m) && id === this.mySide(m) && this.lineup(m, k)?.formation) || this.W.c.get(id)?.fm || db.team(id).formation; }
  /** Simulate up to a minute. Returns the new part of the record. */
  simTo(until) { const V = this.live, r = quickMatch(this.W.rng, V.part ? V.state : V.sides, { neutral: !!V.m.nt, level: V.rules, from: V.at, x: V.part ? V.part.x : null, until }); r.from = V.at; r.end = r.e ? 120 : until; V.part = V.part ? merge(V.part, r) : r; V.state = r.state || null; V.at = r.end; return r; }
  /** Everything startMatch needs for the part from now to the end. */
  spec(o = {}) {
    const V = this.live, m = V.m, S = V.state || V.sides, ids = [m.h, m.a], fms = ids.map((id, i) => V.sides[i].fm), lift = this.lift?.(m) || 0, line = [], teams = ids.map((id, i) => {
      const slots = FORMATIONS[fms[i]], left = S[i].xi.slice(), xi = V.state ? slots.map(s => { const j = left.findIndex(q => q.pos === s.pos); return j < 0 ? null : left.splice(j, 1)[0]; }) : S[i].xi; if (V.state) xi.forEach((q, j) => { if (!q && left.length) xi[j] = left.shift(); });
      const men = [...xi.filter(Boolean).map(q => q.p), ...S[i].bench], t = this.matchTeam(id, men, fms[i], S[i].tactics, i === V.side ? lift : 0), by = new Map(t.players.map(p => [p.id, p])); line[i] = { xi: xi.map(q => q && by.get(q.p.id)), bench: S[i].bench.map(p => by.get(p.id)), formation: fms[i], tactics: S[i].tactics }; if (i === V.side) Object.assign(line[i], this.sheetExtra?.(line[i].xi, m) || null); return t;
    });
    const at = this.scene(m), k = V.k; const ground = this.teamInfo(at.stadium); return { home: teams[0], away: teams[1], homeKit: 0, awayKit: bestAwayKit(teams[0], 0, teams[1]), side: V.side, stadium: ground.id === m.h ? 'home' : ground.id, time: at.time, weather: at.weather, fill: at.fill, rules: { offside: true, fouls: true, injuries: this.U.injuries !== false && k.type !== 'fr', ...(V.rules || { extraTime: false }) }, lineups: line, title: this.matchTitle(m), career: this, start: V.at ? { clock: V.at, goals: V.part.x, log: logOf(V.part, id => this.p(id)?.last || ''), subsLeft: V.state.map(s => s.left), booked: V.state.flatMap(s => s.xi.filter(q => q.y).map(q => q.p.id)) } : null, ...o };
  }
  /** Take what was played in 3D so far into the record. Leaves the match ready to be simulated on. */
  absorb(M) {
    const V = this.live, r = fromMatch(M); V.part = V.part ? merge(V.part, r) : r; if (M.phase === 'fulltime') { V.state = null; V.at = r.end; return V.part; }
    V.state = M.teams.map((t, i) => ({ xi: t.active.filter(p => !(p.injury?.sev > 0.55)).map(p => { const q = this.p(p.id); q.fitness = p.fitness; return { p: q, pos: p.slot.pos, y: p.yellow ? 1 : 0, st: 0 }; }), bench: t.bench.map(d => this.p(d.id)), left: t.subsLeft, tactics: { ...t.tactics }, boost: V.sides[i].boost, pen: V.sides[i].pen, care: V.sides[i].care })); V.at = Math.min(89, r.end); if (M.half > 2) V.at = 89; return V.part;
  }
  /** Play the rest on paper and write the result down. */
  simRest() { const V = this.live; if (!V.part || V.state) this.simTo(90); return this.commit(); }
  /** The match is over: tell the world. */
  commit() { const V = this.live; this.last = { m: V.m, k: V.k, r: V.part, side: V.side }; this.live = null; this.W.apply(V.m, V.part); this.W.playDay(); this.afterMatch?.(this.last); return this.last; }
  /** From kick-off to the end in one go. */
  simulate(m = this.today()) { this.begin(m); this.simTo(90); return this.commit(); }

  // ---------------------------------------------------------------- the story so far
  onDay() {} onSeason() {} onReview() {} onResult() {} onStage() {}
  onChampion(k, t) { if (t === this.U.club || t === this.U.nt) { const T = { y: k.year, id: k.src || k.id, n: k.name, c: t, d: this.W.day }; if (k.type !== 'po' || k.src !== 'ned1') { (this.U.trophies ||= []).push(T); this.onTrophy?.(k, T); } } }
  /** Position in the league: { pos, of, row } */
  place(id = this.U.club) { const c = this.W.c.get(id), k = c && this.W.comp(c.lg); if (!k) return null; const g = k.stages[lastTable(k)].groups, i = Math.max(0, g.findIndex(l => l.includes(id))), t = table(k, lastTable(k), i), r = t.find(q => q.id === id); return r ? { pos: r.pos, of: t.length, row: r, comp: k } : null; }
  formOf(id, n = 5) { const c = this.W.fixtures(id).filter(m => m.x && this.W.comps[m.k].type !== 'fr'); return c.slice(-n).map(m => { const w = this.won(m, id); return w > 0 ? 'W' : w < 0 ? 'L' : 'D'; }); }
  /** 1, 0 or -1 for a side after 90 or 120 minutes. */
  won(m, id) { const i = m.h === id ? 0 : 1; return Math.sign(m.x[i] - m.x[1 - i]) || (m.p ? Math.sign(m.p[i] - m.p[1 - i]) : 0); }
  scoreText(m) { return `${m.x[0]}–${m.x[1]}${m.p ? ` (${m.p[0]}–${m.p[1]} on penalties)` : m.e ? ' after extra time' : ''}`; }
  runText(k, id) { const r = runOf(k, id); return typeof r === 'string' ? r : r ? `${nth(r.pos)}` : '–'; }
  /** Friendlies before the season: a few matches that count for nothing except sharpness. */
  friendlies(n = 3) {
    const W = this.W, c = this.club; if (!c || !this.league) return; const first = W.next(c.id, W.day + 1), start = LEAGUES[c.lg].cal ? null : dayAt(W.year, 7, 18); if (!start || start <= W.day || !first) return; const near = [...W.c.values()].filter(o => o.id !== c.id && o.lg && o.lg !== c.lg && Math.abs(o.rep - c.rep) < 16); if (near.length < n) return; const key = compKey('fr', W.year), opp = []; while (opp.length < n) { const o = W.rng.pick(near); if (!opp.includes(o)) opp.push(o); }
    const days = [start, start + 7, start + 13].filter(d => d < first.d - 5), K = { key, id: 'fr', type: 'fr', year: W.year, name: 'Friendly', nat: c.nat, tie: ['gd'], teams: [c.id, ...opp.map(o => o.id)], stages: [{ t: 'table', n: 'Friendlies', groups: [[c.id, ...opp.map(o => o.id)]] }], m: [], n: 0, cur: 0, champ: 'none', sc: {} }; days.forEach((d, i) => { const h = i % 2 ? opp[i].id : c.id, a = i % 2 ? c.id : opp[i].id; K.m.push({ i, k: key, s: 0, r: i + 1, d, h, a, x: null }); }); W.comps[key] = K; W.index();
  }
  toJSON() { return { mode: this.U.mode, world: this.W, user: this.U }; }
}
export { World, L, FORMATIONS, CUPS, CONT, INTL, LEAGUES, standings, table, runOf, lastTable, dayAt, ymd, weekday, db, RNG, clamp, hashString, nth, date, money, plural };
