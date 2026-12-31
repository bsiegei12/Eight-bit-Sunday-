// manager.js - Manager Career: one club at a time, its players, money, board, scouts and academy, over as many seasons as you last.
import { Career, World, L, FORMATIONS, CUPS, LEAGUES, standings, dayAt, ymd, db, clamp, hashString, nth, date, money, plural } from './career.js';
import { zones, CONT } from '../season/rules.js';
import { interest, asking, needs } from '../season/market.js';
import { wageOf, nice, upkeep, income } from '../season/money.js';
import { level, youngster } from '../season/growth.js';
import { ATTRS, ATTR_NAMES, WEIGHTS } from '../data/ratings.js';
import { pools } from '../data/people.js';
import { FOCUS } from './training.js';
import { withSheet } from './sheet.js';

export const STAFF = {
  assistant: ['Assistant manager', 'Everybody develops faster.'], attack: ['Attacking coach', 'Attackers develop faster.'], defence: ['Defensive coach', 'Defenders and holding midfielders develop faster.'], keepers: ['Goalkeeping coach', 'Goalkeepers develop faster.'],
  fitness: ['Fitness coach', 'Players tire less and get hurt less often.'], physio: ['Head physio', 'Injured players come back sooner.'], scout: ['Chief scout', 'Faster reports, and more of them at once.'], academy: ['Academy director', 'Better young players come through.'],
};
export const STAFF_WAGE = [0, 1500, 4000, 9000, 20000, 42000];
export const SQUAD_ROLES = ['Youth prospect', 'Backup', 'Rotation', 'First team', 'Key player'], SHARE = [0.04, 0.14, 0.4, 0.68, 0.84];
export const LOADS = { light: ['Light', 'Fresher legs, slower progress.'], normal: ['Normal', 'A balance of work and rest.'], hard: ['Hard', 'Faster progress, tired legs and more injuries.'] };
export const trustWord = v => (v >= 82 ? 'Delighted' : v >= 64 ? 'Happy' : v >= 46 ? 'Satisfied' : v >= 30 ? 'Concerned' : v >= 16 ? 'Losing patience' : 'Ready to act');
export const moodWord = v => (v >= 0.8 ? 'Very happy' : v >= 0.66 ? 'Happy' : v >= 0.5 ? 'Content' : v >= 0.36 ? 'Unsettled' : 'Unhappy');
const LINE_COACH = { GK: 'keepers', CB: 'defence', LB: 'defence', RB: 'defence', CDM: 'defence', CM: 'attack', CAM: 'attack', LM: 'attack', RM: 'attack', LW: 'attack', RW: 'attack', ST: 'attack' };
const FACILITY = [0, 3e6, 9e6, 22e6, 48e6];                                          // price of going up from level 1, 2, 3, 4

export class ManagerCareer extends withSheet(Career) {
  static create({ seed = 1, scope = 'real', club, name, nation = 'ENG', injuries = true, onDay } = {}) {
    const W = World.create({ seed, scope }), U = { mode: 'manager', name, nation, club, inbox: [], trophies: [], hist: [], news: [], know: {}, short: [], deals: {}, jobs: [], bids: [], acad: [], staff: {}, fac: { training: 1, youth: 1 }, trust: 62, rep: 40, games: 0, sheet: {}, books: {}, ledger: [], plan: {}, load: 'normal', pre: [], done: [], injuries, born: W.day, rec: { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 } };
    U.rep = clamp(W.c.get(club).rep * 0.55 + 14, 25, 62); const C = new ManagerCareer(W, U), lg = W.c.get(club).lg, start = lg === 'usa1' ? dayAt(2027, 1, 18) : W.day; if (start > W.day) { U.club = ''; while (W.day < start) { W.endDay(); onDay?.(W.day); } U.club = club; U.inbox = []; } C.takeOver(club, true); return C;
  }
  wire() {
    const H = super.wire(), me = f => p => (p.club === this.U.club || p.tag === 'ac' ? f(p) : undefined);
    H.train = me(p => this.coaching(p)); H.tire = me(() => 1.08 - 0.045 * this.staff('fitness') + (this.U.load === 'hard' ? 0.07 : this.U.load === 'light' ? -0.06 : 0)); H.heal = me(() => 1.12 - 0.07 * this.staff('physio'));
    H.book = (kind, v) => { const B = this.U.books; B[kind] = (B[kind] || 0) + v; }; H.week = (c, w) => this.payday(c, w); H.offer = (p, c, fee) => this.offerIn(p, c, fee); H.youth = c => (c.id === this.U.club ? false : undefined); H.share = () => clamp(0.55 + this.U.trust / 250, 0.55, 0.95);
    H.expired = p => { if (p.club === this.U.club) { this.post('contract', `${p.name} has left`, `The contract of ${p.name} ran out and was not renewed. ${p.last} leaves for nothing.`); this.U.gone = (this.U.gone || 0) + 1; } }; H.retired = p => { if (p.club === this.U.club) this.post('player', `${p.name} retires`, `${p.name} has decided to stop playing at ${p.age}.`); if (p.tag === 'ac') return false; };
  }
  staff(k) { return this.U.staff[k]?.lvl || 1; }
  coaching(p) { const U = this.U, x = 0.78 + 0.04 * this.staff('assistant') + 0.05 * this.staff(p.tag === 'ac' ? 'academy' : LINE_COACH[p.pos]) + 0.035 * (p.tag === 'ac' ? U.fac.youth : U.fac.training); return x * (U.load === 'hard' ? 1.12 : U.load === 'light' ? 0.86 : 1); }

  // ---------------------------------------------------------------- the job
  /** Start at a club. */
  takeOver(id, first = false) {
    const U = this.U, W = this.W, old = this.club; if (old && old.id !== id) { this.endSpell(); for (const p of this.academy()) { p.tag = 0; W.move(p, old.id); } }
    U.club = id; const c = this.club, L5 = clamp(Math.round((c.rep - 28) / 14), 1, 5); U.since = W.day; U.trust = 62; U.games = 0; U.deals = {}; U.bids = []; U.jobs = []; U.short = first ? [] : U.short; U.acad = []; U.offers = []; U.fired = 0; U.warn = 0; U.pre = []; U.spell = { p: 0, w: 0, d: 0, l: 0 }; U.fac = { training: clamp(L5 + (hashString(id + 't') % 3) - 1, 1, 5), youth: clamp(L5 + (hashString(id + 'y') % 3) - 1, 1, 5) }; U.books = { y: W.year };
    for (const k in STAFF) U.staff[k] = this.person(k, clamp(L5 + (hashString(id + k) % 3) - 1, 1, 5)); for (const p of c.squad) { p.squad = this.expectRole(p); p.share = SHARE[p.squad]; }
    this.freshSheet(c.fm, c.tac); U.goals = this.setGoals(); for (let i = 0; i < 6 + L5; i++) this.addAcademy(15 + W.rng.next() * 2.4);
    this.post('board', first ? `Welcome to ${c.team.name}` : `Your new job: ${c.team.name}`, [`The board of ${c.team.name} is glad to have you. This season we expect this from you: ${U.goals.map(g => g.text.toLowerCase()).join('; ')}.`, `You have ${money(c.tb)} for transfers and ${money(c.wb)} a week for wages. The squad earns ${money(this.wages())} a week today.`], { from: 'The board' }); this.friendlies(3); this.candidates();
  }
  endSpell() { const U = this.U, c = this.club; if (!c) return; U.hist.push({ from: U.since, to: this.W.day, club: c.id, name: c.team.name, ...U.spell, cups: U.trophies.filter(t => t.c === c.id && t.d >= U.since).map(t => `${t.n} ${t.y}`) }); }
  /** What the board wants this season. */
  setGoals() {
    const W = this.W, c = this.club, k = this.league, G = []; if (!k) return G; const n = k.fmt === 'mls' ? k.stages[0].groups.find(g => g.includes(c.id)).length : k.teams.length, mates = (k.fmt === 'mls' ? k.stages[0].groups.find(g => g.includes(c.id)) : k.teams).map(id => W.c.get(id)).sort((a, b) => level(b) - level(a)), rank = mates.indexOf(c) + 1, Lg = LEAGUES[c.lg], Z = zones(c.lg, n), to = kd => Z.filter(z => z.kind === kd).reduce((m, z) => Math.max(m, z.to), 0), euro = Math.max(to('ucl'), to('uel'), to('uecl')), safe = n - (Lg.down || 0) - (Lg.duel ? 1 : 0);
    const L1 = [[1, Lg.tier === 1 ? `Win ${k.name}` : `Win ${k.name}`], [to('up'), 'Win promotion'], [to('po'), 'Reach the promotion play-offs'], [to('ucl'), 'Qualify for the Champions League'], [euro, 'Qualify for Europe'], [k.fmt === 'mls' ? 8 : k.fmt === 'mex' ? 8 : 0, 'Reach the play-offs'], [Math.floor(n / 2), 'Finish in the top half'], [safe, 'Stay up']].filter(q => q[0] > 0).sort((a, b) => a[0] - b[0]);
    const t = L1.find(q => q[0] >= rank) || [n, 'Finish as high as you can']; G.push({ id: 'league', text: t[1], to: t[0], w: 3 });
    const cup = Object.entries(CUPS).find(([id, C]) => C.nat === c.nat && C.euro && W.comp(id)?.teams.includes(c.id))?.[0], all = cup && W.comp(cup).teams.map(id => W.c.get(id)).sort((a, b) => level(b) - level(a)).indexOf(c) + 1, step = r => (r <= 2 ? 2 : r <= 4 ? 4 : r <= 9 ? 8 : r <= 18 ? 16 : 32), say = { 2: 'Reach the final of the', 4: 'Reach the semi-finals of the', 8: 'Reach the quarter-finals of the', 16: 'Reach the last 16 of the', 32: 'Reach the last 32 of the' }; if (cup) { const s = step(all); G.push({ id: 'cup', comp: cup, text: `${say[s]} ${CUPS[cup].name}`, to: s, w: 1 }); }
    const E = ['ucl', 'uel', 'uecl'].map(id => W.comp(id, W.year)).find(q => q?.teams.includes(c.id)); if (E) { const r = E.teams.map(id => W.c.get(id)).sort((a, b) => level(b) - level(a)).indexOf(c) + 1, s = r <= 3 ? 4 : r <= 8 ? 8 : r <= 15 ? 16 : 24; G.push({ id: 'euro', comp: E.id, text: s === 24 ? `Get through the league phase of the ${E.name}` : `${say[s]} ${E.name}`, to: s, w: 1.5 }); }
    const odd = hashString(c.id + W.year) % 3; if (odd === 0) G.push({ id: 'kids', text: 'Give players aged 21 or under 3,000 minutes', to: 3000, w: 1 }); else G.push({ id: 'money', text: 'End the season without debt', to: 0, w: 1 }); return G;
  }
  /** How far a club got in a knockout competition: 1 winner, 2 final, 4 semi-finals ... */
  reached(id, club = this.U.club) { const k = this.W.comp(id, this.W.year) || this.W.comp(id); if (!k) return 99; if (k.champ === club) return 1; let b = 99; for (const S of k.stages) if (S.t === 'ko' && (S.ties.some(t => t.a === club || t.b === club) || S.byes?.includes(club))) b = Math.min(b, S.ties.length * 2 + (S.byes?.length || 0)); else if (S.top?.includes(club)) b = Math.min(b, 16); if (b === 99 && k.type === 'cont') return 25; return b === 16 && k.type === 'cont' && k.stages[1]?.ties.some(t => t.a === club || t.b === club) && !(k.stages[2]?.ties.some(t => t.a === club || t.b === club)) ? 24 : b; }
  goalState(g) {
    const W = this.W; if (g.id === 'league') { const p = this.place(); return p ? { now: p.row.p ? nth(p.pos) : 'Not started', ok: p.pos <= g.to } : { now: '–', ok: false }; } if (g.id === 'cup' || g.id === 'euro') { const r = this.reached(g.comp), k = W.comp(g.comp, W.year); return { now: k ? this.runText(k, this.U.club) + (typeof this.runText(k, this.U.club) === 'string' ? '' : '') : '–', ok: r <= g.to }; }
    if (g.id === 'kids') { const v = this.club.squad.filter(p => p.age <= 21).reduce((s, p) => s + W.stats(p.id)[L.mins], 0) + (this.U.kids || 0); return { now: `${Math.round(v).toLocaleString('en-GB')} minutes`, ok: v >= g.to }; } return { now: money(this.club.cash), ok: this.club.cash >= 0 };
  }

  // ---------------------------------------------------------------- team sheet
  squadNow() { return this.club.squad; }
  avail(p) { return this.W.ready(p) && p.club === this.U.club; }
  /** Registered for the league: at most `max` players over 21. */
  registered(p) { const R = LEAGUES[this.club.lg]?.reg; return !R?.max || p.age <= 21 || !(this.U.cut || []).includes(p.id); }
  overList() { const R = LEAGUES[this.club.lg]?.reg; if (!R?.max) return null; const l = this.club.squad.filter(p => p.age > 21); return { max: R.max, n: l.length, list: l.sort((a, b) => b.o - a.o) }; }
  foreign() { const R = LEAGUES[this.club.lg]?.reg; if (!R?.foreign) return null; const n = this.club.squad.filter(p => p.nation !== this.club.nat).length; return { max: R.foreign, n }; }
  register() { const o = this.overList(); this.U.cut = o ? o.list.slice(o.max).map(p => p.id) : []; }
  canPlay(p, k) { return this.avail(p) && (k?.type !== 'league' || this.registered(p)); }
  /** What the engine asks for on match day. */
  lineup(m, k) {
    const S = this.U.sheet; if (!this.club) return null; if (S.auto) this.autoPick(m, k.type === 'cup' ? 0.6 : 0.35); const r = this.repair(m), care = 1.14 - 0.06 * this.staff('fitness') + (this.U.load === 'hard' ? 0.2 : this.U.load === 'light' ? -0.12 : 0); return { xi: r.xi, bench: r.bench, formation: S.fm, tactics: S.tac, takers: S.takers, captain: S.cap, care };
  }

  // ---------------------------------------------------------------- after a match
  onResult(m, k, r) {
    const U = this.U, c = this.club, s = m.h === c.id ? 0 : 1, o = this.W.c.get(s ? m.h : m.a), me = this.won(m, c.id), fr = k.type === 'fr'; for (const q of r.men) if (q.side === s && q.fit !== undefined && this.p(q.id)) { /* tiredness was already worked out from the minutes */ }
    for (const p of c.squad) { if (this.W.hurt(p) || fr) continue; const q = r.men.find(x => x.id === p.id), v = q ? Math.min(1, q.line[L.mins] / 90) : 0; p.share = Math.round(((p.share || 0) * 0.86 + v * 0.14) * 1000) / 1000; p.mood = clamp(p.mood + me * 0.008 + (q && q.line[L.rating] > 750 ? 0.012 : 0), 0.05, 1); }
    if (fr) return; U.games++; for (const R of [U.rec, U.spell]) { R.p++; R[me > 0 ? 'w' : me < 0 ? 'l' : 'd']++; } U.rec.gf += r.x[s]; U.rec.ga += r.x[1 - s];
    const d = (o ? level(c) - level(o) : 0) + (m.nt ? 0 : s ? -2.2 : 2.2), win = 1 / (1 + Math.exp(-(d - 1.6) / 5.4)), lose = 1 / (1 + Math.exp((d + 1.6) / 5.4)), exp = 3 * win + (1 - win - lose), pts = me > 0 ? 3 : me === 0 ? 1 : 0; U.trust = clamp(U.trust + (pts - exp) * (k.type === 'league' ? 1.25 : 1.05), 0, 100); U.rep = clamp(U.rep + (pts - exp) * 0.09, 5, 99);
    const big = Math.abs(r.x[0] - r.x[1]) >= 4; if (big) this.news(`${this.W.nick(m.h)} ${r.x[0]}–${r.x[1]} ${this.W.nick(m.a)}`, me > 0 ? 'The supporters will talk about this one for a while.' : 'A night to forget.');
  }
  news(title, text = '') { this.U.news.unshift({ d: this.W.day, title, text }); this.U.news.length = Math.min(60, this.U.news.length); }

  // ---------------------------------------------------------------- the days between
  onDay(d, wd, mo, dd) {
    const U = this.U, c = this.club, W = this.W; if (!c) { if (dd === 1 || dd === 15) this.jobOffers(3); return; } this.scouting(d); if (wd === 1) this.weekly(); if (dd === 1) this.monthly(mo); if (mo === 3 && dd === 10) this.youthDay();
    for (const q of [...U.pre]) if (q.day <= d) { const p = this.p(q.pid); U.pre.splice(U.pre.indexOf(q), 1); if (p) this.sign(p, q); } if (U.build && U.build.day <= d) { U.fac[U.build.k] = Math.min(5, U.fac[U.build.k] + 1); this.post('board', U.build.k === 'training' ? 'The new training ground is open' : 'The new academy building is open', 'The work is finished. You will see the difference in how players develop.'); U.build = null; }
    if (mo === 8 && dd === 30) this.post('transfer', 'The transfer window closes tomorrow', 'Last chance to bring somebody in or let somebody go before January.', { from: 'Assistant manager' }); if (mo === 1 && dd === 1 && c.nat !== 'BRA') this.post('transfer', 'The January window is open', 'Clubs can sign players until the end of the month. Players whose contracts end in June may now agree to join another club for free.', { from: 'Assistant manager' });
    if (U.trust < 12 && U.games > 8 && !U.fired) this.fire(); else if (U.trust < 26 && U.games > 6 && (U.warn || 0) < d - 60) { U.warn = d; this.post('board', 'The board is worried', 'Results have not been good enough. If they do not improve soon we will have to think about your position.', { from: 'The board', halt: true }); }
  }
  payday(c, _) { const f = (c.fix || 0) / 52, up = upkeep(c), w = c.squad.reduce((s, p) => s + p.wage * (p.loan?.share ?? 1), 0) + this.lentCost(), st = this.staffCost(), tv = f * (this._tv ??= (() => { const i = income(c); return i.tv / (i.tv + i.sponsors); })()); this.W.pay(c, tv, 'tv'); this.W.pay(c, f - tv, 'sponsors'); this.W.pay(c, -up, 'upkeep'); this.W.pay(c, -w, 'wages'); this.W.pay(c, -st, 'staff'); }
  lentOut() { return [...this.W.p.values()].filter(p => p.loan?.from === this.U.club); }
  lentCost() { return this.lentOut().reduce((s, p) => s + p.wage * (1 - (p.loan.share ?? 1)), 0); }
  staffCost() { return Object.values(this.U.staff).reduce((s, q) => s + (q?.wage || 0), 0); }
  wages() { return this.club.squad.reduce((s, p) => s + p.wage * (p.loan?.share ?? 1), 0); }
  /** Players notice how much they play. */
  weekly() {
    const U = this.U, W = this.W, c = this.club; for (const p of c.squad) { const want = SHARE[p.squad ?? 2], fair = wageOf(p.o, c.lg, c.rep), aim = clamp(0.64 + (W.hurt(p) ? 0 : clamp((p.share ?? want) - want, -0.6, 0.25) * 0.55) + (p.wage < fair * 0.7 ? -0.1 : p.wage > fair * 1.15 ? 0.05 : 0) + c.form * 0.06 + (p.listed ? -0.08 : 0), 0.08, 0.95); p.mood = clamp(p.mood + (aim - p.mood) * 0.11, 0.05, 1); }
    if (U.games > 5) { const sad = c.squad.filter(p => p.mood < 0.36 && !p.loan && (p.talk || 0) < W.day - 75 && !W.hurt(p)).sort((a, b) => b.o - a.o)[0]; if (sad && W.rng.chance(0.6)) this.complaint(sad); }
    for (const p of c.squad) if (p.train?.promise && p.train.promise < W.day) { const ok = (p.share || 0) >= SHARE[p.squad] * 0.75; p.train = p.train.pos ? { pos: p.train.pos, v: p.train.v } : null; p.mood = clamp(p.mood + (ok ? 0.12 : -0.22), 0.05, 1); if (!ok) this.post('player', `${p.last} feels let down`, `You promised ${p.name} more football and it did not happen.`); }
  }
  complaint(p) { p.talk = this.W.day; this.post('player', `${p.name} wants to talk`, `"I came here to play. I have not been getting the minutes a ${SQUAD_ROLES[p.squad].toLowerCase()} should get, and I would like to know where I stand."`, { from: p.name, need: true, h: 'complaint', pid: p.id, until: this.W.day + 7, acts: [['promise', 'Promise more minutes'], ['wait', 'Ask for patience'], ['leave', 'You may leave if an offer comes']] }); }
  monthly(mo) {
    const U = this.U, W = this.W, c = this.club, pl = this.place(), g = U.goals.find(q => q.id === 'league'); if (pl && g && pl.row.p > 5) { const d = pl.pos - g.to; U.trust = clamp(U.trust + (d <= 0 ? 1.8 : -Math.min(5, d * 0.8)), 0, 100); }
    for (const p of [...c.squad, ...this.academy()]) { const f = FOCUS[U.plan[p.id]]; if (f?.attrs.length && p.age < 33) { p.shape ||= {}; for (const k of f.attrs) p.shape[k] = Math.round(clamp((p.shape[k] || 0) + (p.age < 24 ? 0.55 : 0.32) * this.coaching(p), -10, 10) * 100) / 100; } if (p.train?.pos) { p.train.v = Math.min(100, p.train.v + (p.age < 24 ? 14 : 9) * this.coaching(p)); if (p.train.v >= 100) { if (!p.alt.includes(p.train.pos)) p.alt = [...p.alt, p.train.pos]; this.post('player', `${p.name} has learned a new position`, `${p.last} can now play as a ${p.train.pos}.`, { quiet: true }); p.train = null; } } }
    if (mo === 12) { const l = c.squad.filter(p => p.until < W.day + 220 && !p.loan).sort((a, b) => b.o - a.o); if (l.length) this.post('contract', `${plural(l.length, 'contract')} end in June`, `From January these players may talk to other clubs: ${l.slice(0, 8).map(p => p.name).join(', ')}${l.length > 8 ? ' and others' : ''}.`, { from: 'Assistant manager', go: 'squad' }); }
    if (mo % 2 === 0) this.candidates(); if (mo > 9 || mo < 5) { if (W.rng.chance(0.07)) this.jobOffers(1); } const k = this.league; if (k?.type === 'league' && pl?.row.p > 3) this.monthAward(k, mo);
  }
  /** Manager of the month: points in the last month compared with what the squad's strength suggests. */
  monthAward(k, mo) { const from = this.W.day - 31, S = new Map(k.teams.map(id => [id, [0, 0]])); for (const m of k.m) if (m.x && m.d >= from) for (const [id, i] of [[m.h, 0], [m.a, 1]]) { const s = S.get(id); s[1]++; s[0] += m.x[i] > m.x[1 - i] ? 3 : m.x[0] === m.x[1] ? 1 : 0; } const l = [...S].filter(([, s]) => s[1] > 2).map(([id, s]) => [id, s[0] / s[1] - (level(this.W.c.get(id)) - 70) * 0.03]).sort((a, b) => b[1] - a[1]); if (l[0]?.[0] === this.U.club) { this.U.rep = Math.min(99, this.U.rep + 0.8); this.U.trust = Math.min(100, this.U.trust + 3); (this.U.awards ||= []).push({ d: this.W.day, n: 'Manager of the month', c: k.name }); this.post('award', 'Manager of the month', `You are the ${k.name} manager of the month.`); } }

  // ---------------------------------------------------------------- answers
  /** Reply to a message. Returns the text of what happened. */
  answer(q, act, x) {
    if (!q || q.done) return ''; const W = this.W, p = q.pid && this.p(q.pid); let t = '';
    if (q.h === 'complaint' && p) { if (act === 'promise') { p.mood = clamp(p.mood + 0.16, 0, 1); p.train = { ...(p.train || {}), promise: W.day + 42 }; t = `${p.last} is satisfied for now and expects to play more over the next six weeks.`; } else if (act === 'wait') { const ok = W.rng.chance(0.35 + this.U.rep / 160); p.mood = clamp(p.mood + (ok ? 0.08 : -0.06), 0, 1); t = ok ? `${p.last} accepts it and will keep working.` : `${p.last} is not convinced.`; } else { p.listed = 1; p.mood = clamp(p.mood + 0.05, 0, 1); t = `${p.last} is now on the transfer list.`; } }
    else if (q.h === 'bid') { const b = this.U.bids.find(b => b.id === q.bid); if (!b || !p) t = 'The offer is no longer there.'; else if (act === 'yes') t = this.sell(b); else if (act === 'no') { this.U.bids.splice(this.U.bids.indexOf(b), 1); const c = W.c.get(b.from); if (c.rep > this.club.rep + 9 && p.o > level(this.club) - 1) { p.mood = clamp(p.mood - 0.1, 0, 1); t = `You turned down ${c.team.name}. ${p.last} would have liked to hear them out.`; } else t = `You turned down ${c.team.name}.`; } else if (act === 'more') t = this.haggle(b, x, q); if (act === 'more' && q.keep) { q.keep = 0; q.reply = t; return t; } }
    else if (q.h === 'job') { if (act === 'yes') { this.takeOver(q.club); t = `You are the new manager of ${W.name(q.club)}.`; for (const o of this.U.inbox) if (o.h === 'job' && !o.done && o !== q) { o.done = 'late'; o.reply = 'You took another job.'; } } else t = `You turned down ${W.name(q.club)}.`; }
    q.done = act; q.read = 1; q.reply = t; return t;
  }
  expired(q) { if (q.h === 'bid') this.U.bids = this.U.bids.filter(b => b.id !== q.bid); if (q.h === 'complaint') { const p = this.p(q.pid); if (p) p.mood = clamp(p.mood - 0.1, 0, 1); } }

  // ---------------------------------------------------------------- what is known about players
  know(p) {
    if (p.club === this.U.club || p.tag === 'ac') return 1; const k = this.U.know[p.id] || 0, c = this.W.c.get(p.club), mine = this.club; return Math.max(k, p.o >= 83 ? 0.8 : p.o >= 79 ? 0.72 : 0, mine && c && c.lg === mine.lg ? 0.74 : 0, mine && c && c.nat === mine.nat ? 0.6 : 0.42);
  }
  /** What the screens may show: { ovr: [low, high], pot: [low, high] or null, exact } */
  seen(p) { const k = this.know(p), h = hashString(p.id + this.U.name), w = k >= 0.7 ? 0 : k >= 0.55 ? 3 : 5, o = Math.round(p.o), a = w ? h % (w + 1) : 0, q = Math.round(p.pot), s = k >= 0.99 ? 1 : 4, b = h % (s + 1); return { exact: !w, ovr: w ? [Math.max(40, o - a), Math.min(99, o - a + w)] : [o, o], pot: k >= 0.99 || (k >= 0.7 && p.age < 28) ? [Math.max(o, q - b), Math.min(97, q - b + s)] : null, know: k }; }
  scouts() { return { all: Math.max(1, this.staff('scout')), busy: this.U.jobs.length }; }
  /** Send somebody to watch a player, or to look for players. brief: { pos, maxAge, minOvr, maxFee, nat } */
  scout(target) {
    const s = this.scouts(), lvl = this.staff('scout'); if (s.busy >= s.all) return 'All your scouts are busy.'; if (target.pid) { if (this.U.jobs.some(j => j.pid === target.pid)) return 'A scout is already watching this player.'; const days = Math.max(2, 9 - lvl); this.U.jobs.push({ pid: target.pid, until: this.W.day + days }); return `A scout is on the way. The report will arrive in ${plural(days, 'day')}.`; }
    const days = Math.max(4, 15 - lvl * 2); this.U.jobs.push({ brief: target.brief, until: this.W.day + days }); return `The search has started. Expect names in ${plural(days, 'day')}.`;
  }
  scouting(d) {
    for (const j of [...this.U.jobs]) if (j.until <= d) {
      this.U.jobs.splice(this.U.jobs.indexOf(j), 1); if (j.pid) { const p = this.p(j.pid); if (!p) continue; this.U.know[p.id] = 1; this.post('scout', `Report: ${p.name}`, this.report(p), { from: this.U.staff.scout.name, pid: p.id }); continue; }
      const b = j.brief, lvl = this.staff('scout'), l = [...this.W.p.values()].filter(p => p.club !== this.U.club && !p.tag && (!b.pos || p.pos === b.pos || p.alt.includes(b.pos)) && p.age <= (b.maxAge || 99) && p.o >= (b.minOvr || 0) && (!b.nat || this.W.c.get(p.club)?.nat === b.nat) && (!b.maxFee || asking(this.W, p) <= b.maxFee) && interest(this.W, p, this.club) > 0.4).map(p => [p, p.o + (p.age < 24 ? (p.pot - p.o) * 0.45 : 0) - Math.max(0, p.age - 29) + this.W.rng.gauss(4.5 - lvl * 0.7)]).sort((a, c) => c[1] - a[1]).slice(0, 3 + lvl).map(q => q[0]);
      for (const p of l) this.U.know[p.id] = 1; this.post('scout', l.length ? `${plural(l.length, 'player')} worth a look` : 'The search found nobody', l.length ? 'These players fit what you asked for, would consider joining us, and are now fully scouted.' : 'Nobody who fits would come to us at the moment. Try a wider search.', { from: this.U.staff.scout.name, list: l.map(p => p.id) });
    }
  }
  report(p) { const a = p.a, w = WEIGHTS[p.pos], own = ATTRS.filter(k => (w[k] || 0) > 0.02), s = own.sort((x, y) => a[y] - a[x]), lvl = level(this.club), role = SQUAD_ROLES[this.expectRole(p)].toLowerCase(), g = p.pot - p.o; return [`${p.name}, ${p.age}, ${p.pos}. Strongest in ${s.slice(0, 3).map(k => ATTR_NAMES[k].toLowerCase()).join(', ')}. Less convincing in ${s.slice(-2).map(k => ATTR_NAMES[k].toLowerCase()).join(' and ')}.`, `${p.o > lvl + 1.5 ? 'Would improve our first eleven at once' : p.o > lvl - 2 ? 'Good enough for our first team' : p.o > lvl - 6 ? 'Would give us depth' : 'Not good enough for us yet'}: we see ${p.last} as a ${role} here. ${g > 9 ? 'A very big talent.' : g > 4 ? 'Still has a good deal to come.' : g > 1.5 ? 'Can still get a little better.' : 'What you see is what you get.'}`, `${p.club || p.clubName ? `Would cost about ${money(asking(this.W, p))}` : 'Is without a club'} and expects around ${money(this.ask(p).wage)} a week.`]; }

  // ---------------------------------------------------------------- buying
  expectRole(p, c = this.club) { const d = p.o - level(c); return p.age < 20 && d < -4 ? 0 : d >= 2.2 ? 4 : d >= -1.6 ? 3 : d >= -5 ? 2 : 1; }
  /** Why a player would or would not come. */
  mind(p) { const W = this.W, c = this.club, i = interest(W, p, c), f = W.c.get(p.club), t = i > 0.72 ? 'Keen to join' : i > 0.5 ? 'Would listen' : i > 0.38 ? 'Needs convincing' : 'Not interested'; const why = i >= 0.5 ? '' : f && f.rep > c.rep + 8 ? `Sees ${W.nick(c.id)} as a step down.` : p.o > level(c) + 6 ? 'Wants to play at a higher level.' : p.o < level(c) - 7 ? 'Doubts there would be enough football.' : 'Happy at the present club.'; return { i, text: t, why }; }
  ask(p, own = false) { const c = this.club, young = p.age < 24 ? (p.pot - p.o) * 0.3 : 0, i = own ? clamp(p.mood, 0.2, 0.9) : interest(this.W, p, c), base = wageOf(p.o + young * 0.5, c.lg, c.rep); return { wage: nice(Math.max(base * (1.24 - i * 0.42), p.wage * (own ? 1.02 : i > 0.75 ? 0.95 : 1.08))), years: p.age < 24 ? 5 : p.age < 28 ? 4 : p.age < 31 ? 3 : p.age < 34 ? 2 : 1, role: this.expectRole(p) }; }
  deal(p) { return this.U.deals[p.id] || (this.U.deals[p.id] = { patience: 3, stage: p.club || p.clubName ? 'fee' : 'terms', fee: 0, d: this.W.day }); }
  /** Can anything be done about this player now? Returns a reason not to, or ''. */
  blocked(p) { const D = this.U.deals[p.id], c = this.club; if (!c) return 'You have no club.'; if (p.club === c.id) return 'Already at the club.'; if (p.loan) return 'On loan at the moment.'; if (D?.off > this.W.day) return `Talks broke down. Try again after ${date(D.off)}.`; if (this.U.pre.some(q => q.pid === p.id)) return 'Has already agreed to join you.'; if (this.W.day - p.joined < 120 && p.club && this.W.day > this.W.start + 120) return 'Only joined the present club recently.'; const F = this.foreign(); if (F && p.nation !== c.nat && F.n >= F.max) return `The league allows ${F.max} foreign players and you have ${F.n}.`; if (c.squad.length >= 40) return 'The squad is full: 40 players.'; return ''; }
  free(p) { return !p.club && !p.clubName; }
  /** Contract runs out within six months: may sign for nothing and join in July. */
  bosman(p) { return !!p.club && p.until - this.W.day < 183 && !p.loan; }
  /** Offer a fee, or a loan. Returns { state: 'yes' | 'counter' | 'no' | 'off', fee, text } */
  bid(p, { fee = 0, loan = false, share = 1 }) {
    const W = this.W, D = this.deal(p), c = this.club, s = W.c.get(p.club), who = s ? s.team.name : p.clubName; D.kind = loan ? 'loan' : 'buy'; const over = (n, t) => { D.patience -= n; if (D.patience <= 0) { D.off = W.day + 25; return { state: 'off', text: `${who} have ended the talks.` }; } return { state: 'no', text: t }; };
    if (loan) { if (!s) return { state: 'no', text: `${who} do not lend players.` }; const role = p.o - level(s), young = p.age < 24; if (role > -2.5 && !(young && role > -5)) return over(1, `${who} need ${p.last} themselves.`); if (share < (role < -6 ? 0.4 : 0.7)) return over(1, `${who} want you to pay at least ${role < -6 ? 40 : 70}% of the wages.`); D.stage = 'terms'; D.fee = 0; D.share = share; return { state: 'yes', text: `${who} agree to the loan until the end of June.` }; }
    if (fee > c.tb) return { state: 'no', text: `You have ${money(c.tb)} to spend.` }; const want = D.want ||= nice(asking(W, p) * (0.96 + W.rng.next() * 0.16)), last = s && s.squad.length < 19; if (last) return over(3, `${who} cannot let anybody go: their squad is too small.`);
    if (fee >= want * 0.985) { D.stage = 'terms'; D.fee = fee; return { state: 'yes', text: `${who} accept ${money(fee)}. You can now talk to ${p.last}.` }; } const r = fee / want; if (r < 0.55) return over(1.5, `${who} are not taking that seriously.`); if (r < 0.8) { const q = over(1, `${who} say no. They would think about ${money(want)}.`); D.said = want; return q; }
    D.want = nice(want * (0.93 + 0.07 * r) - (want - fee) * 0.25); D.patience -= 0.8; if (D.patience <= 0) { D.off = W.day + 25; return { state: 'off', text: `${who} have ended the talks.` }; } D.said = D.want; return { state: 'counter', fee: D.want, text: `${who} want ${money(D.want)}.` };
  }
  /** Offer a contract. o: { wage, years, role }. own: a new deal for one of your players. */
  terms(p, o, own = false) {
    const W = this.W, c = this.club, D = this.deal(p), A = D.ask ||= this.ask(p, own), i = own ? clamp(p.mood + 0.1, 0, 1) : interest(W, p, c, o.wage); const loan = D.kind === 'loan' && !own; if (loan) { D.done = 1; return { state: 'yes', text: `${p.name} agrees to come on loan.` }; }
    if (!own && i < 0.3) { D.off = W.day + 60; return { state: 'off', text: `${p.name} does not want to join. ${this.mind(p).why}` }; } const room = c.wb - this.wages() + (own ? p.wage : 0); if (o.wage > room) return { state: 'no', text: `That is over your wage budget: ${money(Math.max(0, room))} a week is left.` };
    let need = A.wage; const gap = A.role - o.role; if (gap > 0) need *= 1 + gap * 0.09; if (gap < 0) need *= 0.97; if (o.years > A.years + 1) need *= 1.06; if (o.years < A.years - 1) need *= 1.04; const r = o.wage / need; if (gap > 1 && p.age > 21) { D.patience -= 1; if (D.patience <= 0) { D.off = W.day + 40; return { state: 'off', text: `${p.name} has ended the talks.` }; } return { state: 'no', text: `${p.last} expects to be a ${SQUAD_ROLES[A.role].toLowerCase()} here.` }; }
    if (r >= 0.985) { D.done = 1; D.offer = o; return { state: 'yes', text: `${p.name} accepts.` }; } D.patience -= r < 0.7 ? 1.6 : 0.9; if (D.patience <= 0) { D.off = W.day + 40; return { state: 'off', text: `${p.name} has ended the talks.` }; } D.ask.wage = nice(A.wage * 0.985); return { state: r < 0.7 ? 'no' : 'counter', wage: nice(need), text: r < 0.7 ? `${p.last} finds that offer far too low and had ${money(need)} a week in mind.` : `${p.last} wants ${money(need)} a week for that role.` };
  }
  /** Sign the papers. If the window is shut he comes when it opens. */
  complete(p, o = this.U.deals[p.id]?.offer) {
    const W = this.W, D = this.U.deals[p.id], Q = { pid: p.id, fee: D?.fee || 0, loan: D?.kind === 'loan', share: D?.share ?? 1, wage: o?.wage, years: o?.years, role: o?.role ?? this.expectRole(p) }; delete this.U.deals[p.id]; const [y, m] = ymd(W.day); if (m === 6 && !this.free(p) && !LEAGUES[this.club.lg].cal) { Q.day = dayAt(y, 7, 1); this.U.pre.push(Q); return `${p.name} will join on ${date(Q.day)}, when the new season begins.`; } if (D?.bosman) { Q.day = dayAt(m > 6 ? y + 1 : y, 7, 1); Q.fee = 0; this.U.pre.push(Q); return `${p.name} will join on ${date(Q.day)}.`; }
    if (W.window() || this.free(p)) return this.sign(p, Q); Q.day = m >= 9 ? dayAt(y + 1, 1, 1) : dayAt(y, 7, 1); this.U.pre.push(Q); return `The window is closed. ${p.name} will join on ${date(Q.day)}.`;
  }
  sign(p, q) {
    const W = this.W, c = this.club, was = p.club || p.clubName || '', [y, m] = ymd(W.day); if (q.fee > c.tb + c.cash) q.fee = Math.max(0, c.tb); if (q.loan) { const w = p.wage, u = p.until; W.move(p, c.id, { loan: { from: p.club, until: dayAt(m > 6 ? y + 1 : y, 7, 1), share: q.share } }); p.wage = w; p.until = u; } else W.move(p, c.id, { fee: q.fee, wage: q.wage, years: q.years }); p.clubName = ''; p.squad = q.role; p.share = SHARE[q.role]; p.mood = 0.72; p.train = null; p.shape ||= null; this.U.short = this.U.short.filter(id => id !== p.id);
    this.U.done.unshift({ d: W.day, pid: p.id, name: p.name, other: was, fee: q.fee, in: 1, loan: q.loan ? 1 : 0 }); this.U.done.length = Math.min(80, this.U.done.length); this.register(); this.news(`${W.nick(c.id)} sign ${p.name}`, was ? `From ${W.name(was)}${q.loan ? ' on loan' : q.fee ? ` for ${money(q.fee)}` : ' on a free transfer'}.` : 'On a free transfer.'); this.post('transfer', `${p.name} has joined`, `${p.name} is now our player${q.loan ? ' until the end of June' : ''} and will wear number ${p.number}.`, { pid: p.id, quiet: true }); return `${p.name} has signed.`;
  }
  renew(p, o) { const [y, m] = ymd(this.W.day); p.wage = o.wage; p.until = dayAt(y + o.years + (m > 6 ? 0 : -1), 6, 30); if (p.until <= this.W.day) p.until = dayAt(y + 1, 6, 30); p.squad = o.role; p.mood = clamp(p.mood + 0.12, 0, 1); delete this.U.deals[p.id]; return `${p.name} has signed until ${date(p.until, 'month')}.`; }

  // ---------------------------------------------------------------- selling
  offerIn(p, c, fee, loan = false) {
    const U = this.U; if (U.bids.some(b => b.pid === p.id && b.from === c.id) || U.bids.filter(b => b.pid === p.id).length > 2 || (p.said || 0) > this.W.day - 20) return null; const b = { id: U.bn = (U.bn || 0) + 1, pid: p.id, from: c.id, fee, loan, max: nice(Math.max(fee * 1.04, asking(this.W, p) * (0.9 + this.W.rng.next() * 0.35))), until: this.W.day + 6 }; if (b.max > c.tb) b.max = Math.max(fee, c.tb); U.bids.push(b);
    this.post('transfer', loan ? `${c.team.name} want ${p.name} on loan` : `${c.team.name} offer ${money(fee)} for ${p.name}`, loan ? `They would take ${p.last} until the end of June, pay all the wages and promise regular football.` : [`${c.team.name} have made an offer of ${money(fee)} for ${p.name}. We value ${p.last} at ${money(this.W.value(p))}.`, `${p.last} is ${moodWord(p.mood).toLowerCase()} here and has a contract until ${date(p.until, 'month')}.`], { h: 'bid', bid: b.id, pid: p.id, from: c.team.name, until: b.until, need: p.o > level(this.club) - 3 || p.listed || loan, acts: loan ? [['yes', 'Accept'], ['no', 'Turn it down']] : [['yes', 'Accept'], ['more', 'Ask for more'], ['no', 'Turn it down']] }); return b;
  }
  haggle(b, want, q) { const c = this.W.c.get(b.from), p = this.p(b.pid); if (want <= b.max) { b.fee = want; q.title = `${c.team.name} offer ${money(want)} for ${p.name}`; q.text = `${c.team.name} have agreed to pay ${money(want)}. It is up to you.`; q.acts = [['yes', 'Accept'], ['no', 'Turn it down']]; q.keep = 1; return `${c.team.name} agree to ${money(want)}.`; } if (want > b.max * 1.3 || b.asked) { this.U.bids.splice(this.U.bids.indexOf(b), 1); return `${c.team.name} walk away.`; } b.asked = 1; b.fee = b.max; q.title = `${c.team.name} offer ${money(b.max)} for ${p.name}`; q.text = `${c.team.name} will go to ${money(b.max)} and not a cent further.`; q.acts = [['yes', 'Accept'], ['no', 'Turn it down']]; q.keep = 1; return `${c.team.name} raise their offer to ${money(b.max)}. It is their last.`; }
  sell(b) {
    const W = this.W, p = this.p(b.pid), c = W.c.get(b.from), U = this.U; U.bids = U.bids.filter(q => q.pid !== p.id); for (const q of U.inbox) if (q.h === 'bid' && q.pid === p.id && !q.done && q.bid !== b.id) { q.done = 'late'; q.reply = 'The player has gone elsewhere.'; } if (!W.window()) return 'The window is closed, so the deal cannot go through.'; if (this.club.squad.length <= 16) return 'The board will not let the squad drop below 16 players.';
    const [y, m] = ymd(W.day); if (b.loan) { const w = p.wage; W.move(p, c.id, { loan: { from: this.U.club, until: dayAt(m > 6 ? y + 1 : y, 7, 1), share: 1 } }); p.wage = w; } else W.move(p, c.id, { fee: b.fee, years: p.age < 28 ? 4 : p.age < 32 ? 3 : 2 }); U.done.unshift({ d: W.day, pid: p.id, name: p.name, other: c.id, fee: b.loan ? 0 : b.fee, in: 0, loan: b.loan ? 1 : 0 }); this.settleSheet(); this.register(); this.news(`${p.name} leaves for ${c.team.name}`, b.loan ? 'On loan until the end of June.' : `The fee is ${money(b.fee)}.`); return `${p.name} has joined ${c.team.name}${b.loan ? ' on loan' : ` for ${money(b.fee)}`}.`;
  }
  /** Ring round for a buyer or a club to borrow him. Returns how many answered. */
  offerAround(p, loan = false) {
    const W = this.W; if (!W.window()) return 'The window is closed.'; if ((p.said || 0) > W.day - 12) return 'You asked around only recently. Give it a few days.'; const lvl = p.o, l = [...W.c.values()].filter(c => c.lg && c.id !== this.U.club && Math.abs(level(c) - lvl - (loan ? -1 : 0)) < (loan ? 4 : 5) && c.squad.length < 30 && (loan || c.tb > W.value(p) * 0.6) && interest(W, p, c) > 0.38).map(c => [c, (needs(c).find(n => n.pos === p.pos)?.gap || 0) + W.rng.gauss(2)]).sort((a, b) => b[1] - a[1]).slice(0, loan ? 3 : 2 + (p.listed ? 1 : 0)); let n = 0; for (const [c] of l) if (W.rng.chance(loan ? 0.75 : p.listed ? 0.8 : 0.6)) { const b = this.offerIn(p, c, nice(Math.min(c.tb, W.value(p) * (0.75 + W.rng.next() * 0.3))), loan); if (b) n++; } p.said = W.day; return n ? `${plural(n, 'club')} answered. See your messages.` : `Nobody is interested in ${p.last} at the moment.`;
  }
  release(p) { const cost = nice(p.wage * clamp((p.until - this.W.day) / 7, 0, 104) * 0.5); this.W.pay(this.club, -cost, 'wages'); this.W.move(p, ''); p.clubName = ''; this.settleSheet(); this.register(); return `${p.name} has been released. It cost ${money(cost)}.`; }
  recall(p) { const w = p.wage, u = p.until; this.W.move(p, this.U.club, { loan: 1 }); p.loan = null; p.wage = w; p.until = u; this.register(); return `${p.name} is back at the club.`; }

  // ---------------------------------------------------------------- the club
  person(k, lvl) { const r = this.W.rng, codes = ['ENG', 'ESP', 'GER', 'ITA', 'FRA', 'NED', 'POR', 'SCO', 'BRA', 'ARG', this.club?.nat].filter(c => pools[db.poolOf(c)]), nat = r.chance(0.55) && codes.includes(this.club?.nat) ? this.club.nat : r.pick(codes.length ? codes : ['ENG']), P = pools[db.poolOf(nat)] || [['Alex'], ['Stone']]; return { name: `${r.pick(P[0])} ${r.pick(P[1])}`, nat, lvl, wage: STAFF_WAGE[lvl], k }; }
  candidates() { const L5 = clamp(Math.round((this.club.rep - 28) / 14), 1, 5), r = this.W.rng; this.U.pool = Object.fromEntries(Object.keys(STAFF).map(k => [k, [0, 1, 2].map(() => this.person(k, clamp(L5 + r.int(-1, 2), 1, 5)))])); }
  hire(k, i) { const n = this.U.pool[k][i], old = this.U.staff[k], cost = nice((old?.wage || 0) * 20); if (this.club.cash < cost) return 'There is not enough money to pay off the present contract.'; if (cost) this.W.pay(this.club, -cost, 'staff'); this.U.staff[k] = n; this.U.pool[k].splice(i, 1); return `${n.name} is the new ${STAFF[k][0].toLowerCase()}.${cost ? ` Paying off ${old.name} cost ${money(cost)}.` : ''}`; }
  facilityPrice(k) { const l = this.U.fac[k]; return l >= 5 ? 0 : nice(FACILITY[l] * (0.45 + (LEAGUES[this.club.lg]?.rich || 0.4) * 0.6)); }
  /** Ask the board for something. what: 'transfer' | 'wages' | 'training' | 'youth' */
  request(what) {
    const U = this.U, c = this.club, W = this.W, last = (U.asked ||= {})[what] || -999; if (W.day - last < 120) return { ok: false, text: 'The board has answered that question recently. Ask again in a few months.' }; const luck = W.rng.next() * 24 - 12;
    if (what === 'training' || what === 'youth') { const cost = this.facilityPrice(what); if (!cost) return { ok: false, text: 'It is already the best there is.' }; if (U.build) return { ok: false, text: 'Another building project is still going on.' }; if (c.cash < cost * 1.25) { return { ok: false, text: `It would cost ${money(cost)}, and the club cannot afford that now.` }; } U.asked[what] = W.day; if (U.trust + luck < 45) return { ok: false, text: 'The board would rather see better results first.' }; W.pay(c, -cost, 'building'); U.build = { k: what, day: W.day + 150 + U.fac[what] * 30 }; return { ok: true, text: `The board agrees. The work costs ${money(cost)} and will be finished in ${date(U.build.day, 'month')}.` }; }
    U.asked[what] = W.day; const spare = c.cash - c.inc * 0.08; if (U.trust + luck < 52 || spare < c.inc * 0.03) return { ok: false, text: spare < c.inc * 0.03 ? 'There is no money to spare.' : 'The board does not think the results justify it.' }; const v = nice(Math.min(spare * 0.45, c.inc * 0.12)); if (what === 'transfer') { c.tb += v; return { ok: true, text: `The board adds ${money(v)} to your transfer budget.` }; } const w = nice(v / 80); c.wb += w; return { ok: true, text: `The board raises the wage budget by ${money(w)} a week.` };
  }
  /** Move money between the two budgets. share: 0..1 of the total for transfers. One euro a week in wages is worth 52 a year. */
  splitBudget(tb) { const c = this.club, all = c.tb + Math.max(0, c.wb - this.wages()) * 52; c.tb = Math.round(clamp(tb, 0, all)); c.wb = Math.round(this.wages() + (all - c.tb) / 52); }

  // ---------------------------------------------------------------- academy
  academy() { return this.U.acad.map(id => this.p(id)).filter(Boolean); }
  addAcademy(age, boost = 0) { const c = this.club, W = this.W, r = youngster(W, c, level(c), db.nations.get(c.nat), { age, boost: boost - 4.5 + (this.staff('academy') - 3) * 0.9 + (this.U.fac.youth - 3) * 1.1 }), p = W.addPlayer(r, ''); W.free.delete(p.id); p.tag = 'ac'; p.clubName = `${c.team.name} academy`; p.wage = 0; p.until = W.day + 2000; this.U.acad.push(p.id); return p; }
  youthDay() { const n = 3 + Math.round(this.staff('academy') * 0.6 + this.W.rng.next() * 2), l = Array.from({ length: n }, () => this.addAcademy(15 + this.W.rng.next() * 1.6)).sort((a, b) => b.pot - a.pot); this.post('youth', `${n} new faces in the academy`, `${l[0].pot > level(this.club) + 2 ? `The academy staff cannot stop talking about ${l[0].name}, a ${l[0].pos}.` : l[0].pot > level(this.club) - 4 ? `${l[0].name}, a ${l[0].pos}, looks the most promising.` : 'A solid group without an obvious star.'}`, { from: this.U.staff.academy.name, go: 'academy' }); }
  promote(p) { p.tag = 0; p.clubName = ''; this.U.acad = this.U.acad.filter(id => id !== p.id); this.W.move(p, this.U.club, { wage: nice(wageOf(p.o, this.club.lg, this.club.rep) * 0.55), years: 3 }); p.squad = 0; p.share = 0.04; this.register(); return `${p.name} has signed professional terms and joins the first team.`; }
  dropYouth(p) { this.U.acad = this.U.acad.filter(id => id !== p.id); this.W.remove(p); return `${p.name} has left the academy.`; }

  // ---------------------------------------------------------------- the end of a season
  onReview(H, comps) {
    const U = this.U, W = this.W, c = this.club; if (!c) return; const lg = comps.find(k => k.type === 'league' && k.teams.includes(c.id)); if (!lg) return; const t = standings(lg), i = t.findIndex(r => r.id === c.id), rows = U.goals.map(g => { const s = this.goalState(g); return { text: g.text, now: s.now, ok: s.ok, w: g.w }; }), sum = rows.reduce((s, r) => s + (r.ok ? r.w : -r.w), 0); U.trust = clamp(U.trust + sum * 4.5, 0, 100); U.rep = clamp(U.rep + sum * 0.9 + (lg.champ === c.id ? 3 : 0), 5, 99);
    const men = c.squad.map(p => ({ p, s: W.stats(p.id) })).filter(q => q.s[L.apps] > 4), best = f => men.sort((a, b) => f(b) - f(a))[0], bp = best(q => q.s[L.rating] / q.s[L.apps] + Math.min(20, q.s[L.apps])), tg = best(q => q.s[L.goals]); U.review = { y: H.year, club: c.id, pos: i + 1, of: t.length, pts: t[i].pts, comp: lg.name, goals: rows, trust: U.trust, cups: U.trophies.filter(q => q.y === H.year && q.c === c.id).map(q => q.n), best: bp && { id: bp.p.id, n: bp.p.name, r: bp.s[L.rating] / bp.s[L.apps] / 100, a: bp.s[L.apps] }, top: tg && { id: tg.p.id, n: tg.p.name, g: tg.s[L.goals] }, awards: H.awards.leagues.find(a => a.comp === lg.id), world: H.awards.world.slice(0, 3), books: { ...U.books }, rec: { ...U.spell } }; (U.seasons ||= []).push({ y: H.year, club: c.id, n: c.team.name, comp: lg.name, pos: i + 1, of: t.length, cups: U.review.cups }); U.kids = 0;
    if (sum > 0 && lg.champ === c.id) (U.awards ||= []).push({ d: W.day, n: 'Manager of the season', c: lg.name }); this.stop('review');
  }
  onSeason() { const c = this.club; if (!c) return; if (!LEAGUES[c.lg].cal) this.freshSeason(); }
  onCalendar() { const c = this.club; if (c && LEAGUES[c.lg].cal) this.freshSeason(); }
  freshSeason() {
    const U = this.U, c = this.club, W = this.W; U.ledger.push(U.books); if (U.ledger.length > 12) U.ledger.shift(); U.books = { y: W.year }; this._tv = undefined; if (U.trust < 22) { this.fire(); return; } for (const p of c.squad) { p.yel = 0; if (p.squad === undefined || p.squad === 0) p.squad = this.expectRole(p); } for (const p of this.academy()) if ((W.day - p.dob) / 365.25 >= 19.5) this.dropYouth(p); this.settleSheet(); this.register(); U.goals = this.setGoals(); this.friendlies(3); this.candidates();
    this.post('board', `Season ${this.season}`, [`This season the board expects: ${U.goals.map(g => g.text.toLowerCase()).join('; ')}.`, `You have ${money(c.tb)} for transfers and ${money(c.wb)} a week for wages.`], { from: 'The board' }); if (U.rep > c.rep - 6) this.jobOffers(W.rng.int(0, 2));
  }
  fire() { const U = this.U, c = this.club, n = c.team.name; this.endSpell(); for (const p of this.academy()) { p.tag = 0; this.W.move(p, c.id); } U.acad = []; U.club = ''; U.fired = 1; U.rep = Math.max(8, U.rep - 7); U.goals = []; this.post('board', `${n} have let you go`, 'The board has decided to end your contract. Thank you for your work. Other clubs will be in touch.', { from: 'The board', halt: true }); this.jobOffers(3); }
  jobOffers(n) { const U = this.U, W = this.W, c = this.club, l = [...W.c.values()].filter(q => q.lg && q.id !== U.club && q.rep <= U.rep + 12 && (c ? q.rep > c.rep - 2 : q.rep > U.rep - 26) && !U.inbox.some(m => m.h === 'job' && !m.done && m.club === q.id)); if (!l.length) return; for (let i = 0; i < n; i++) { const q = W.rng.pick(l), k = W.comp(q.lg); this.post('job', `${q.team.name} want you as manager`, `${q.team.name} play in ${k?.name || LEAGUES[q.lg].name}. They would give you ${money(q.tb)} for transfers. ${c ? `Taking the job means leaving ${c.team.name} at once.` : ''}`, { h: 'job', club: q.id, from: q.team.name, until: W.day + 20, acts: [['yes', 'Take the job'], ['no', 'Turn it down']] }); } }
  onTrophy(k, T) { this.U.rep = clamp(this.U.rep + (k.type === 'cont' ? 4 : k.type === 'league' ? 3 : 1.5), 5, 99); this.U.trust = clamp(this.U.trust + 10, 0, 100); this.post('award', k.type === 'po' ? `${this.W.name(T.c)} win the play-offs` : `You have won ${/^(La|Serie|Ligue|MLS|Liga|Bundesliga|LaLiga|Eredivisie)/.test(k.name) ? '' : 'the '}${k.name}`, 'Enjoy it. The whole club will remember this.', { trophy: T }); }
  onChampion(k, t) { super.onChampion(k, t); if (k.type === 'league' && LEAGUES[k.id].tier === 1 || k.type === 'cont' || k.id === 'eng_fa') this.news(`${this.W.name(t)} are ${k.type === 'league' ? 'champions' : 'the winners'}`, `${k.name} ${k.type === 'league' && !LEAGUES[k.id].cal ? `${k.year}/${String(k.year + 1).slice(2)}` : k.year}.`); }
}
export { CONT };
