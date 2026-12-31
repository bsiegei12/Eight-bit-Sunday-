// player.js - Player Career: one created player, from first training session to last match.
import { Career, World, L, FORMATIONS, LEAGUES, standings, dayAt, ymd, db, clamp, hashString, nth, date, money, plural, RNG } from './career.js';
import { interest } from '../season/market.js';
import { wageOf, nice } from '../season/money.js';
import { level } from '../season/growth.js';
import { familiarity } from '../data/formations.js';
import { makeAttributes, overall, WEIGHTS, ATTRS, ATTR_NAMES, STYLES, POSITION_NAMES } from '../data/ratings.js';
import { naturalRole } from '../data/roles.js';
import { promise } from '../data/people.js';
import { merge } from '../season/result.js';
import { FOCUS, focusFor, LEARN } from './training.js';

export const ME = 'me';
/** Where a career can begin. */
export const STARTS = {
  prospect: { name: 'Academy prospect', desc: '17 years old and raw, with the most room to grow.', age: 17, ovr: 60 },
  pro: { name: 'Young professional', desc: '19 years old and ready for a lower division, or a bench higher up.', age: 19, ovr: 67 },
  ready: { name: 'Ready to play', desc: '21 years old. Good enough to start for many first-division clubs.', age: 21, ovr: 74 },
};
/** Groups of attributes that starting points go into. */
export const BUILD = { pace: ['Pace', ['acceleration', 'sprint']], shooting: ['Shooting', ['finishing', 'shotPower', 'longShots', 'volleys', 'positioning', 'penalties']], passing: ['Passing', ['shortPass', 'longPass', 'vision', 'crossing', 'curve', 'freeKicks']], dribbling: ['Dribbling', ['dribbling', 'ballControl', 'firstTouch', 'agility', 'balance', 'skill']], defending: ['Defending', ['defAwareness', 'marking', 'standTackle', 'slideTackle', 'interceptions', 'heading']], physical: ['Physical', ['stamina', 'strength', 'jumping', 'aggression', 'reactions']] };
export const BUILD_GK = { diving: ['Diving', ['gkDiving']], handling: ['Handling', ['gkHandling']], reflexes: ['Reflexes', ['gkReflexes', 'reactions']], positioning: ['Positioning', ['gkPositioning']], kicking: ['Kicking', ['gkKicking', 'shortPass', 'longPass']] };
export const buildFor = pos => (pos === 'GK' ? BUILD_GK : BUILD);
/** Attributes for a new player. pts: { pace: -3..3 }: each point moves the group by two and a half. */
export function startAttributes({ pos, start, height, style, pts = {}, seed = 'new' }) {
  const S = STARTS[start] || STARTS.prospect, a = makeAttributes({ seed: `${seed}|${pos}`, pos, ovr: S.ovr, age: S.age, height, styles: style ? [style] : [] }), G = buildFor(pos); for (const k in G) for (const q of G[k][1]) a[q] = clamp(a[q] + (pts[k] || 0) * 2.5, 12, 90); return a;
}
/** Development points needed for the next step of an attribute. */
export const cost = v => (v < 60 ? 2 : v < 68 ? 3 : v < 74 ? 4 : v < 78 ? 6 : v < 82 ? 8 : v < 86 ? 11 : v < 89 ? 15 : v < 92 ? 21 : v < 95 ? 30 : 45);
/** The better you already are at something, the slower it grows. */
const room = v => clamp((98 - v) / 32, 0.06, 1);
export const STATUS = ['Reserve', 'Substitute', 'Rotation player', 'First-team player', 'Key player'];
export const MAX_STYLES = o => (o >= 86 ? 4 : o >= 78 ? 3 : 2);
export const STYLE_PRICE = 40, STYLE_NEED = 74;

const NOTE = { goal: ['Score a goal', l => l[L.goals] > 0], assist: ['Set up a goal', l => l[L.assists] > 0], involve: ['Score or set up a goal', l => l[L.goals] + l[L.assists] > 0], shot: ['Get a shot on target', l => l[L.onTarget] > 0], chance: ['Create a chance for a team-mate', l => l[L.keyPasses] > 0], pass: ['Complete 70% of your passes', l => l[L.passes] > 2 && l[L.passesOk] / l[L.passes] >= 0.7], passGk: ['Complete 60% of your passes', l => l[L.passes] > 1 && l[L.passesOk] / l[L.passes] >= 0.6], win: ['Win the ball twice', l => l[L.tackles] + l[L.interceptions] > 1], win1: ['Win the ball back once', l => l[L.tackles] + l[L.interceptions] > 0], clean: ['Keep a clean sheet', (l, r, s) => r.x[1 - s] === 0], conc: ['Concede no more than one', (l, r, s) => r.x[1 - s] < 2], card: ['Stay out of the referee\'s book', l => !l[L.yellow] && !l[L.red]], rate: ['Match rating of 7 or better', l => l[L.rating] >= 700], save: ['Make a save', l => l[L.saves] > 0] };
const JOBS = { ST: ['goal', 'shot', 'pass'], LW: ['involve', 'chance', 'shot'], CAM: ['chance', 'involve', 'pass'], LM: ['chance', 'pass', 'win1'], CM: ['pass', 'chance', 'win1'], CDM: ['win', 'pass', 'card'], LB: ['win', 'conc', 'pass'], CB: ['win', 'conc', 'card'], GK: ['conc', 'save', 'passGk'] };
const jobOf = pos => JOBS[{ RW: 'LW', RM: 'LM', RB: 'LB' }[pos] || pos];

export class PlayerCareer extends Career {
  static create(o) {
    const W = World.create({ seed: o.seed || 1, scope: o.scope || 'real' }), S = STARTS[o.start] || STARTS.prospect, U = { mode: 'player', name: `${o.first} ${o.last}`.trim(), nation: o.nation, club: o.club, inbox: [], trophies: [], news: [], points: 6, trust: 45, plan: 'balanced', load: 'normal', learn: null, jobs: null, call: null, marks: {}, log: [], seasons: [], awards: [], injuries: o.injuries !== false, born: W.day, offers: [], agent: 0, nt: '', want: 0, start: o.start };
    const known = startAttributes({ ...o, seed: o.seed }), lg = W.c.get(o.club).lg, start = lg === 'usa1' ? dayAt(2027, 1, 18) : W.day; if (start > W.day) { while (W.day < start) { W.endDay(); o.onDay?.(W.day); } }
    const [y] = ymd(W.day), p = W.addPlayer({ id: ME, first: o.first, last: o.last, nation: o.nation, pos: o.pos, alt: o.alt ? [o.alt] : [], foot: o.foot, height: o.height, dob: dayAt(y - S.age, 3, 12) - (hashString(o.last) % 60), number: 0, ovr: S.ovr, potential: 93, look: o.look, styles: o.style ? [o.style] : [], build: o.build ?? 0, est: 0, club: o.club, caps: 0, goals: 0 }, o.club); p.known = known; p.tag = 'user'; p.rev = 1; p.train = null; p.o = overall({ ...known, pos: p.pos }); p.ovr0 = p.o; p.pot = promise(p.o, p.age, p.pos, 0.8); const c = W.c.get(o.club); c.squad.push(p); p.number = o.number && !c.squad.some(q => q !== p && q.number === o.number) ? o.number : W.shirt(c, p); p.wage = nice(wageOf(p.o, c.lg, c.rep) * 0.8); p.until = dayAt(ymd(W.day)[0] + (ymd(W.day)[1] > 6 ? 3 : 2), 6, 30); p.joined = W.day; W.index();
    const C = new PlayerCareer(W, U); C.arrive(true); return C;
  }
  wire() {
    const H = super.wire(); H.offer = () => null; H.tire = p => (p.id === ME ? (this.U.load === 'hard' ? 1.12 : this.U.load === 'light' ? 0.92 : 1) : 1); H.tournament = k => this.callUp(k); H.expired = p => (p.id === ME ? false : undefined); H.retired = p => (p.id === ME ? false : undefined); H.mineClub = () => false;
  }
  get me() { return this.W.p.get(ME); }
  attrs() { return this.me.a; }
  refresh() { const p = this.me; p.rev = (p.rev || 0) + 1; p.o = Math.round(this.exact() * 100) / 100; p.pot = promise(p.o, p.age, p.pos, 0.8); }
  /** Overall with decimals, so progress can be shown. */
  exact(pos = this.me.pos) { const w = WEIGHTS[pos], k = this.me.known; let s = 0; for (const q in w) s += w[q] * k[q]; return s; }

  // ---------------------------------------------------------------- place in the squad
  arrive(first = false) {
    const p = this.me, c = this.club, U = this.U, d = p.o - level(c); U.trust = Math.round(clamp(48 + d * 1.8, 36, 72)); U.since = this.W.day; U.spell = { a: 0, g: 0, s: 0 }; U.captain = 0; U.want = 0; U.offers = []; U.goalsFor = this.seasonGoals(); const st = this.status();
    this.post('club', first ? `Welcome to ${c.team.name}` : `Your first day at ${c.team.name}`, [`You wear number ${p.number}. The manager sees you as a ${STATUS[st].toLowerCase()} for now.`, st < 2 ? 'Train well and take the minutes you get. Every good match brings you closer to the first eleven.' : 'You are close to the first eleven already. Now prove it on the pitch.'], { from: 'The manager' }); if (first) this.friendlies(3);
  }
  /** The slots of the club's formation I could fill, best first. */
  slotFor(fm = this.club.fm) { const p = this.me; return FORMATIONS[fm].map((s, i) => [familiarity(p.pos, s.pos, p.alt), i, s]).sort((a, b) => b[0] - a[0])[0]; }
  /** The people ahead of me or behind me for the same place. */
  rivals() { const c = this.club, s = this.slotFor()[2].pos, n = FORMATIONS[c.fm].filter(q => q.pos === s).length; return { pos: s, n, list: c.squad.filter(p => p.id !== ME && familiarity(p.pos, s, p.alt) > 0.93).sort((a, b) => b.o - a.o) }; }
  /** What the manager adds or takes away when comparing me with the others. */
  favour() { const U = this.U; return (U.trust - 50) * 0.085 + (U.captain ? 1.5 : 0); }
  status() { const p = this.me, r = this.rivals(), v = p.o + this.favour(), a = r.list.filter(q => q.o > v).length, d = v - level(this.club); return a < r.n ? (d > 1.5 && this.U.trust > 62 ? 4 : 3) : a < r.n + 1 ? 2 : a < r.n + 3 ? 1 : 0; }
  /** The manager's team for this match. The same answer however often it is asked. */
  lineup(m, k) {
    const nt = this.mySide(m) === this.U.nt, id = this.mySide(m), key = `${m.k}|${m.i}`, sq = nt ? this.W.natSquad(id) : this.club.squad, fm = nt ? db.team(id).formation : this.club.fm; let C = this.U.call; if (!C || C.key !== key || C.d !== this.W.day) {
      const rng = new RNG(hashString(key + this.W.seed)), easy = k.type === 'cup' || k.type === 'fr', chance = (easy ? 2.2 : 0) + rng.gauss(1.1), s = this.W.pick(sq, fm, { rest: k.type === 'fr' ? 0.5 : easy ? 0.5 : 0.28, rate: p => (p.id === ME ? this.favour() + chance : 0) }), at = s.xi.findIndex(p => p?.id === ME), off = s.bench.some(p => p.id === ME), p = this.me, gap = p.o - level(this.club || { squad: sq }), near = clamp(0.62 + (this.U.trust - 40) / 80 + gap * 0.03 + (easy ? 0.2 : 0), 0.3, 0.96);
      if (at < 0 && !off && this.W.ready(p) && (easy || rng.next() < clamp(1 + (gap + 6) * 0.09 + (this.U.trust - 40) / 120, 0.3, 1))) { while (s.bench.length > 8) s.bench.splice(s.bench.findLastIndex(q => q.pos !== 'GK' || p.pos === 'GK'), 1); s.bench.push(p); } const bench = s.bench.some(q => q.id === ME); C = this.U.call = { key, d: this.W.day, xi: s.xi.map(q => q.id), bench: s.bench.map(q => q.id), fm, at, on: at < 0 && bench && rng.next() < near ? Math.round(clamp(88 - near * 34 + rng.gauss(7), k.type === 'fr' ? 46 : 50, 86)) : 0, note: null }; C.role = at >= 0 ? 'start' : bench ? 'bench' : 'out'; C.why = this.W.hurt(p) ? 'injured' : p.ban ? 'suspended' : ''; const pos = at >= 0 ? FORMATIONS[fm][at].pos : this.slotFor(fm)[2].pos; C.pos = pos; C.jobs = jobOf(pos).slice(); if (rng.chance(0.4)) C.jobs[2] = 'rate';
    }
    const P = i => this.p(i); return { xi: C.xi.map(P), bench: C.bench.map(P), formation: C.fm, tactics: (nt ? null : this.club.tac) || undefined, captain: this.U.captain && !nt ? ME : null };
  }
  /** Selection for the next match, on the day. { role: 'start' | 'bench' | 'out', pos, on, jobs: [{ id, text }] } */
  selection(m = this.today()) { if (!m) return null; const k = this.W.comps[m.k]; this.lineup(m, k); const C = this.U.call; return { ...C, jobs: C.jobs.map(id => ({ id, text: NOTE[id][0] })) }; }
  sheetExtra(xi) { const p = xi.find(q => q?.id === ME); return { captain: this.U.captain && p ? ME : null, autoMentality: true, takers: p && this.U.captain ? { penalty: ME } : {} }; }
  /** Everything needed to walk out with the team, or null when there is nothing to play. */
  enter() {
    const C = this.U.call; if (C.role === 'start') return this.spec({ lock: ME }); return this.comeOn() ? this.spec({ lock: ME }) : null;
  }
  /** Among the substitutes: nobody else decides when I come on. */
  sit() { const S = this.live.sides[this.live.side]; S.bench = S.bench.filter(p => p.id !== ME); }
  /** The jobs of this match and which are done. l: my line so far, r: { x: [home, away] } */
  jobsNow(l, r, side) { return (this.U.call?.jobs || []).map(id => ({ id, text: NOTE[id][0], ok: !!NOTE[id][1](l, r, side), late: ['clean', 'conc', 'card', 'rate', 'pass', 'passGk'].includes(id) })); }
  /** From the bench: the match runs on paper until my minute comes, then I replace somebody. Returns false when I am not needed. */
  comeOn() {
    const V = this.live, C = this.U.call, S = V.sides[V.side]; if (C.role === 'start') return true; S.bench = S.bench.filter(p => p.id !== ME); if (!C.on) return false; this.simTo(C.on); this.seal(); const st = V.state[V.side], p = this.me, fresh = new Set(V.part.subs.filter(s => s[1] === V.side).map(s => s[2])), line = st.xi.filter(q => q.pos !== 'GK' || p.pos === 'GK'), out = line.map(q => [familiarity(p.pos, q.pos, p.alt) * 10 + (1 - this.W.fitness(q.p)) * 1.5 - (q.p.o - 70) * 0.04 - (fresh.has(q.p.id) ? 6 : 0), q]).sort((a, b) => b[0] - a[0])[0][1]; if (!st.left) st.left = 1; st.left--; const i = st.xi.indexOf(out); st.xi[i] = { p, pos: out.pos, i: out.i, y: 0, st: 0 }; V.part.subs.push([C.on, V.side, ME, out.p.id]); C.pos = out.pos; C.for = out.p.last; return true;
  }
  simulate(m = this.today()) { this.begin(m); this.lineup(m, this.live.k); this.U.half = 1; this.comeOn(); return this.simRest(); }

  // ---------------------------------------------------------------- after a match
  onResult(m, k, r) {
    const U = this.U, C = U.call, s = this.mySide(m) === m.h ? 0 : 1, q = r.men.find(x => x.id === ME), p = this.me, me = this.won(m, this.mySide(m)), club = this.mySide(m) === U.club, played = q && q.line[L.mins] > 0, sim = U.half; U.half = 0; this.report = { m, k, r, side: s, line: q?.line || null, pos: q?.pos, jobs: [], pts: 0, trust: 0, text: '', firsts: [] }; const R = this.report; if (!played) { R.text = C?.role === 'bench' ? 'You stayed on the bench this time.' : ''; return; }
    const l = q.line, rt = l[L.rating] / 100, short = l[L.mins] < 40; let ok = 0; for (const id of C?.jobs || []) { const v = !!NOTE[id][1](l, r, s); if (v) ok++; R.jobs.push({ text: NOTE[id][0], ok: v }); } const F = k.type === 'fr' ? 0.35 : 1, age = p.age < 22 ? 1.15 : p.age < 26 ? 1 : p.age < 30 ? 0.8 : 0.55, disc = R.disc = this.discipline ?? null; this.discipline = null;
    R.pts = Math.max(0, Math.round((l[L.mins] / 90 * 1.2 + Math.max(-0.5, rt - 6) * 0.9 + ok * 0.45 + (l[L.goals] + l[L.assists]) * 0.3) * age * F * (sim ? 0.85 : 1) * 10) / 10); U.points = Math.round((U.points + R.pts) * 10) / 10; const before = U.trust, gain = ((rt - 6.55) * (short ? 1.7 : 3) + ok * 0.55 - (C.jobs.length - ok) * 0.3 + me * 0.35 + (disc !== null ? (disc - 0.6) * 2.2 : 0) - l[L.red] * 5) * F; U.trust = clamp(U.trust + gain * (gain > 0 && U.trust > 50 ? Math.max(0.12, 1.15 - (U.trust - 50) / 52) : 1), 0, 100); R.trust = U.trust - before; R.rt = rt;
    for (const a of this.growthFrom(q.pos, l)) p.known[a[0]] = Math.min(97, p.known[a[0]] + a[1] * room(p.known[a[0]]) * age * F); this.refresh(); if (F < 1) { R.text = this.words(rt, ok, R); return; }
    const M = U.marks, was = { ...M }; M.a = (M.a || 0) + 1; M.g = (M.g || 0) + l[L.goals]; M.s = (M.s || 0) + l[L.assists]; M.cs = (M.cs || 0) + l[L.cleanSheets]; if (club) { U.spell.a++; U.spell.g += l[L.goals]; U.spell.s += l[L.assists]; } const first = t => { R.firsts.push(t); U.log.unshift({ d: this.W.day, t }); }; if (!was.a) first(`First professional match, for ${this.W.nick(this.mySide(m))}`); if (l[L.starts] && !was.st) { M.st = 1; first('First start'); } if (l[L.goals] && !was.g) first(`First goal, against ${this.W.nick(s ? m.h : m.a)}`); if (l[L.goals] > 2) { M.h = (M.h || 0) + 1; first(`Hat-trick against ${this.W.nick(s ? m.h : m.a)}`); }
    for (const n of [50, 100, 200, 300, 400, 500, 600]) if (was.a < n && M.a >= n) first(`${n} matches as a professional`); for (const n of [25, 50, 100, 150, 200, 300, 400]) if ((was.g || 0) < n && M.g >= n) first(`${n} career goals`); if (r.motm === ME) M.motm = (M.motm || 0) + 1; R.text = this.words(rt, ok, R);
  }
  /** Playing makes you better at what you do. */
  growthFrom(pos, l) { const w = WEIGHTS[pos], v = 0.045 * l[L.mins] / 90 * clamp(l[L.rating] / 100 - 5.6, 0.2, 2.6), out = Object.keys(w).sort((a, b) => w[b] - w[a]).slice(0, 7).map(k => [k, v]); if (l[L.goals]) out.push(['finishing', 0.08 * l[L.goals]]); if (l[L.assists]) out.push(['vision', 0.07 * l[L.assists]]); if (l[L.tackles] + l[L.interceptions] > 1) out.push(['standTackle', 0.05], ['interceptions', 0.05]); return out; }
  words(rt, ok, R) {
    const pick = a => a[(this.W.day + ok) % a.length], n = R.jobs.length, A = rt >= 8.4 ? pick(['That was the best player on the pitch by a distance. I could not ask for more.', 'Outstanding. Play like that and your name is the first on my sheet.']) : rt >= 7.4 ? pick(['Very good today. You made a real difference.', 'I liked that a lot. More of the same next time.']) : rt >= 6.7 ? pick(['A solid match. You did your job.', 'Decent. There is more in you than that, though.']) : rt >= 6 ? pick(['You were quiet today. I need you more involved.', 'Not bad, not good. Ask for the ball more.']) : pick(['That was not good enough. Put it behind you and work this week.', 'You made it hard for the others today. We need to talk in training.']);
    const B = ok === n ? ' You did everything I asked of you.' : ok === 0 ? ' And listen to what I ask of you before the match.' : '', D = R.disc === null ? '' : R.disc < 0.45 ? ' You were out of position far too often.' : R.disc > 0.8 ? ' You kept your position well.' : ''; return A + B + D;
  }

  // ---------------------------------------------------------------- the week
  onDay(d, wd, mo, dd) {
    const U = this.U, W = this.W, p = this.me; if (wd === 1) this.week(); if (dd === 1) this.month(mo); if (!U.club && dd % 7 === 0) this.findClubs(2); if (W.window(d)) { const eager = (U.want ? 0.1 : 0.022) + (p.o > level(this.club || { squad: [] }) + 1 ? 0.03 : 0); if (U.club && W.rng.chance(eager) && W.day - U.since > 150) this.findClubs(1); }
    for (const o of [...U.offers]) if (o.until < d) U.offers.splice(U.offers.indexOf(o), 1); if (U.pre && U.pre.day <= d) { const o = U.pre; U.pre = null; this.joinClub(o); } if (p.until <= d && U.club && !U.pre) { this.post('contract', 'Your contract has run out', `You are free to sign for any club. Interested clubs will be in touch.`, { halt: true }); this.leave(''); this.findClubs(3); }
    if (p.loan && p.loan.until <= d) { const h = p.loan.from; const w = p.wage, u = p.until; W.move(p, h, { loan: 1 }); p.loan = null; p.wage = w; p.until = u; U.club = h; this.arrive(); }
  }
  week() {
    const U = this.U, p = this.me, F = FOCUS[U.plan], hurt = this.W.hurt(p), age = p.age < 20 ? 1.25 : p.age < 23 ? 1.1 : p.age < 26 ? 0.9 : p.age < 29 ? 0.65 : p.age < 32 ? 0.4 : 0.25, k = (U.load === 'hard' ? 1.3 : U.load === 'light' ? 0.65 : 1) * age * (hurt ? 0.15 : 1), list = F.attrs.length ? F.attrs : Object.keys(WEIGHTS[p.pos]), per = F.attrs.length ? 0.42 / Math.max(2.4, F.attrs.length) : 0.5 / list.length; for (const a of list) p.known[a] = Math.min(97, p.known[a] + per * k * room(p.known[a]));
    const yrs = (this.W.day - p.dob) / 365.25; if (yrs > 30) { const v = (yrs - 29.5) * 0.028; for (const a of ['sprint', 'acceleration', 'agility', 'stamina', 'jumping', 'balance']) p.known[a] = Math.max(30, p.known[a] - v * (p.pos === 'GK' ? 0.5 : 1)); if (yrs > 33) for (const a of Object.keys(WEIGHTS[p.pos])) p.known[a] = Math.max(35, p.known[a] - (yrs - 32.5) * 0.022 * (p.pos === 'GK' ? 0.35 : 1)); }
    if (U.learn && !hurt) { U.learn.v = Math.min(100, U.learn.v + 5.5 * (p.age < 23 ? 1.2 : 1) * (U.load === 'hard' ? 1.2 : 1)); if (U.learn.v >= 100) { if (!p.alt.includes(U.learn.pos)) p.alt = [...p.alt, U.learn.pos]; this.post('training', 'A new position', `You can now play as a ${POSITION_NAMES[U.learn.pos].toLowerCase()} as well.`, { quiet: false }); U.log.unshift({ d: this.W.day, t: `Learned to play as a ${POSITION_NAMES[U.learn.pos].toLowerCase()}` }); U.learn = null; } }
    U.points = Math.round((U.points + (hurt ? 0.1 : U.load === 'hard' ? 0.9 : U.load === 'light' ? 0.4 : 0.6) * (p.age < 30 ? 1 : 0.6)) * 10) / 10; U.trust = clamp(U.trust + (U.load === 'hard' ? 0.35 : U.load === 'light' ? -0.15 : 0.1) + (50 - U.trust) * 0.004, 0, 100); if (U.load === 'hard' && !hurt && this.W.rng.chance(0.012)) { const n = 5 + this.W.rng.int(0, 16); p.inj = ['Muscle strain', this.W.day + n]; this.post('medical', 'Hurt in training', `A muscle strain will keep you out for about ${plural(n, 'day')}.`, { from: 'Club doctor' }); } this.refresh();
  }
  month(mo) {
    const U = this.U, W = this.W, p = this.me, c = this.club; if (!c) return; const k = this.league, pl = this.place(); if (k && pl?.row.p > 3 && p.last5?.length > 2) { const mine = p.last5.reduce((a, b) => a + b, 0) / p.last5.length; let top = true; for (const id of k.teams) for (const q of W.c.get(id).squad) if (q !== p && q.last5?.length > 2 && q.last5.reduce((a, b) => a + b, 0) / q.last5.length > mine) { top = false; break; } if (top && mine > 7.3) { this.award('Player of the month', k.name); U.points += 6; this.post('award', 'Player of the month', `You are the ${k.name} player of the month.`); } }
    if (!U.captain && U.trust > 84 && U.spell.a > 55 && p.age > 21 && !this.pendingMail('captain')) this.post('club', 'The armband', '"I have watched you lead this team without the armband. I want you to wear it from now on."', { from: 'The manager', h: 'captain', need: true, acts: [['yes', 'Accept the captaincy'], ['no', 'Not now']] });
    if (p.until - W.day < 400 && U.trust > 34 && !p.loan && !this.pendingMail('deal') && (U.dealAt || 0) < W.day - 60) this.contractOffer(); if (this.status() < 2 && p.age < 23 && W.window() && (U.loanAt || 0) < W.day - 100 && !p.loan && W.rng.chance(0.5)) { U.loanAt = W.day; this.post('club', 'A loan could help you', 'You are not getting many minutes here. The manager would let you go on loan if you want regular football.', { from: 'The manager', h: 'loan', until: W.day + 12, acts: [['yes', 'Find me a club'], ['no', 'I will fight for my place']] }); }
  }
  pendingMail(h) { return this.U.inbox.some(q => q.h === h && !q.done); }
  award(n, comp) { this.U.awards.unshift({ d: this.W.day, n, c: comp }); this.U.log.unshift({ d: this.W.day, t: `${n}, ${comp}` }); }
  /** Spend points on an attribute. */
  improve(k) { const p = this.me, v = Math.floor(p.known[k]), c = cost(v); if (this.U.points < c || v >= 97) return false; this.U.points = Math.round((this.U.points - c) * 10) / 10; p.known[k] = Math.min(97.9, p.known[k] + 1); this.refresh(); return true; }
  /** What a play style asks for before it can be learned. */
  styleNeeds(id) { const t = STYLES[id].tilt, p = this.me; return Object.entries(t).filter(([, v]) => v > 1).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => ({ k, name: ATTR_NAMES[k], have: Math.floor(p.known[k]), need: STYLE_NEED, ok: p.known[k] >= STYLE_NEED })); }
  learnStyle(id) { const p = this.me; if (p.styles.includes(id) || p.styles.length >= MAX_STYLES(p.o) || this.U.points < STYLE_PRICE || this.styleNeeds(id).some(n => !n.ok)) return false; this.U.points -= STYLE_PRICE; p.styles = [...p.styles, id]; this.U.log.unshift({ d: this.W.day, t: `New play style: ${STYLES[id].name}` }); return true; }

  // ---------------------------------------------------------------- contracts and moves
  package(c, role) { const p = this.me, W = this.W, form = clamp((p.form || 0) * 0.08 + 1, 0.9, 1.15); return { wage: nice(wageOf(p.o + (p.age < 23 ? 2 : 0), c.lg, c.rep) * form), years: p.age < 29 ? 4 : p.age < 32 ? 3 : 2, role }; }
  roleAt(c) { const d = this.me.o - level(c); return d > 2 ? 4 : d > -1 ? 3 : d > -4 ? 2 : d > -8 ? 1 : 0; }
  contractOffer() { const c = this.club, o = this.package(c, this.status()); this.U.dealAt = this.W.day; o.wage = nice(Math.max(o.wage, this.me.wage * 1.05)); this.post('contract', `${c.team.name} offer you a new contract`, `${money(o.wage)} a week until June ${ymd(this.W.day)[0] + o.years}. You earn ${money(this.me.wage)} now.`, { h: 'deal', o, need: true, until: this.W.day + 14, acts: [['yes', 'Sign'], ['more', 'Ask for more'], ['no', 'Not now']] }); }
  /** Clubs that would like to have me now. */
  findClubs(n, loan = false) {
    const W = this.W, p = this.me, U = this.U, l = [...W.c.values()].filter(c => c.lg && c.id !== U.club && !U.offers.some(o => o.club === c.id) && p.o > level(c) - (loan ? 3.5 : p.age < 22 ? 7 : 3) && p.o < level(c) + (loan ? 4 : 7) && (loan || !U.club || c.rep > this.club.rep - (U.want ? 14 : 3) || p.o - level(this.club) < -5)).map(c => [c, c.rep * 0.12 + W.rng.gauss(3) + (c.nat === p.nation ? 1 : 0)]).sort((a, b) => b[1] - a[1]).slice(0, n * 4); let made = 0;
    for (let i = 0; i < n && l.length; i++) { const [c] = l.splice(W.rng.int(0, Math.min(3, l.length - 1)), 1)[0], fee = loan || !U.club ? 0 : nice(W.value(p) * (0.95 + W.rng.next() * 0.3)), pk = this.package(c, this.roleAt(c)), o = { club: c.id, fee, loan, ...pk, wage: loan ? p.wage : pk.wage, until: W.day + 10, id: U.on = (U.on || 0) + 1 }; U.offers.push(o); made++; this.post('transfer', loan ? `${c.team.name} would take you on loan` : `${c.team.name} want to sign you`, [`${c.team.name} play in ${W.comp(c.lg)?.name || LEAGUES[c.lg].name}. ${loan ? 'The loan would last until the end of June and your wages stay the same.' : `They offer ${money(o.wage)} a week for ${plural(o.years, 'year')}${fee ? ` and would pay ${this.club.team.name} ${money(fee)}` : ''}.`}`, `They see you as a ${STATUS[o.role].toLowerCase()}.`], { h: 'move', oid: o.id, club: c.id, from: c.team.name, until: o.until, need: true, acts: loan ? [['yes', 'Go on loan'], ['no', 'Stay']] : [['yes', 'Sign'], ['more', 'Ask for more'], ['no', 'Turn it down']] }); } return made;
  }
  answer(q, act) {
    const U = this.U, W = this.W, p = this.me; if (!q || q.done) return ''; let t = ''; const raise = (o, max) => { const ok = W.rng.chance(o.asked ? 0.25 : 0.62); if (!ok) return null; o.asked = 1; o.wage = nice(o.wage * (1.06 + W.rng.next() * max)); return o; };
    if (q.h === 'captain') { if (act === 'yes') { U.captain = 1; U.log.unshift({ d: W.day, t: `Named captain of ${this.club.team.name}` }); t = 'You are the new captain.'; } else { U.trust = Math.max(0, U.trust - 2); t = 'The manager understands.'; } }
    else if (q.h === 'loan') { if (act === 'yes') { const n = this.findClubs(3, true); t = n ? `${plural(n, 'club')} would take you. See your messages.` : 'No club at the right level has room at the moment.'; } else { U.trust = Math.min(100, U.trust + 2); t = 'The manager likes that answer.'; } }
    else if (q.h === 'deal') { if (act === 'yes') { const [y] = ymd(W.day); p.wage = q.o.wage; p.until = dayAt(y + q.o.years, 6, 30); U.trust = Math.min(100, U.trust + 3); t = `Signed until June ${y + q.o.years}.`; } else if (act === 'more') { const o = raise(q.o, 0.12); if (o) { q.text = `The club has improved its offer: ${money(o.wage)} a week. That is final.`; q.acts = [['yes', 'Sign'], ['no', 'Not now']]; q.reply = 'The club has raised its offer.'; return q.reply; } t = 'The club would not go higher and has withdrawn the offer for now.'; } else t = 'You leave it for now. The offer may come again.'; }
    else if (q.h === 'move') { const o = U.offers.find(x => x.id === q.oid); if (!o) t = 'The offer is no longer there.'; else if (act === 'yes') t = this.accept(o); else if (act === 'more') { const n = raise(o, 0.18); if (n) { q.text = [`${W.name(o.club)} now offer ${money(o.wage)} a week. They will not go higher.`]; q.acts = [['yes', 'Sign'], ['no', 'Turn it down']]; q.reply = 'They have raised their offer.'; return q.reply; } U.offers.splice(U.offers.indexOf(o), 1); t = `${W.name(o.club)} have lost patience and look elsewhere.`; } else { U.offers.splice(U.offers.indexOf(o), 1); t = `You turned down ${W.name(o.club)}.`; } }
    q.done = act; q.read = 1; q.reply = t; return t;
  }
  accept(o) { const W = this.W, U = this.U; for (const q of U.inbox) if (q.h === 'move' && !q.done && q.oid !== o.id) { q.done = 'late'; q.reply = 'You signed for another club.'; } U.offers = []; const [y, m] = ymd(W.day); if ((W.window() && m !== 6) || !U.club) return this.joinClub(o); o.day = m > 6 ? dayAt(y + 1, 1, 1) : dayAt(y, 7, 1); U.pre = o; return `Agreed. You will join ${W.name(o.club)} on ${date(o.day)}.`; }
  joinClub(o) { const W = this.W, p = this.me, from = this.U.club; this.leave(o.club); const [y, m] = ymd(W.day); if (o.loan) { const w = p.wage, u = p.until; W.move(p, o.club, { loan: { from, until: dayAt(m > 6 ? y + 1 : y, 7, 1) } }); p.wage = w; p.until = u; } else { W.move(p, o.club, { fee: o.fee, wage: o.wage, years: o.years }); p.clubName = ''; } this.U.club = o.club; this.U.log.unshift({ d: W.day, t: `${o.loan ? 'On loan to' : 'Signed for'} ${W.name(o.club)}${o.fee ? ` for ${money(o.fee)}` : ''}` }); this.arrive(); W.index(); return `You are now a ${W.name(o.club)} player.`; }
  leave(to) { const U = this.U, c = this.club; if (c) { (U.spells ||= []).push({ club: c.id, n: c.team.name, from: U.since, to: this.W.day, ...U.spell }); } if (!to) { this.W.move(this.me, ''); this.W.free.delete(ME); U.club = ''; U.captain = 0; } }
  /** Tell the club you want to go, or that you have changed your mind. */
  askToLeave() { const U = this.U; U.want = U.want ? 0 : 1; if (U.want) { U.trust = clamp(U.trust - 9, 0, 100); return this.W.window() ? `Other clubs know you are available. ${this.findClubs(1) ? 'One has already been in touch.' : ''}` : 'Other clubs know. Offers can come when the window opens.'; } U.trust = clamp(U.trust + 2, 0, 100); return 'You have told the manager you want to stay.'; }

  // ---------------------------------------------------------------- season by season
  /** What to aim for this season. */
  seasonGoals() { const p = this.me, st = this.status(), n = LEAGUES[this.club?.lg]?.legs ? 34 : 30, ap = Math.round(n * [0.15, 0.3, 0.5, 0.7, 0.8][st]), g = { ST: 0.42, LW: 0.26, RW: 0.26, CAM: 0.22, LM: 0.14, RM: 0.14, CM: 0.1 }[p.pos], G = [{ id: 'apps', text: `Play ${ap} matches`, to: ap }]; if (p.pos === 'GK') G.push({ id: 'cs', text: `Keep ${Math.max(2, Math.round(ap * 0.25))} clean sheets`, to: Math.max(2, Math.round(ap * 0.25)) }); else if (g) G.push({ id: 'ga', text: `Score or set up ${Math.max(2, Math.round(ap * g * 1.3))} goals`, to: Math.max(2, Math.round(ap * g * 1.3)) }); else G.push({ id: 'won', text: `Win the ball ${ap * 2} times`, to: ap * 2 }); G.push({ id: 'rate', text: 'Average rating of 6.9', to: 6.9 }); return G; }
  goalNow(g) { const s = this.W.stats(ME); return { apps: s[L.apps], ga: s[L.goals] + s[L.assists], cs: s[L.cleanSheets], won: s[L.tackles] + s[L.interceptions], rate: s[L.apps] ? Math.round(s[L.rating] / s[L.apps]) / 100 : 0 }[g.id]; }
  onReview(H, comps) {
    const U = this.U, c = this.club, W = this.W, lg = c && comps.find(k => k.type === 'league' && k.teams.includes(c.id)); if (!lg) return; const s = W.stats(ME), t = standings(lg), i = t.findIndex(r => r.id === c.id), goals = U.goalsFor.map(g => ({ text: g.text, now: this.goalNow(g), ok: this.goalNow(g) >= g.to })), won = [], A = H.awards, a = A.leagues.find(q => q.comp === lg.id), got = (n, w) => { won.push(n); this.award(n, w); };
    if (a) { if (a.best?.p === ME) got('Player of the season', lg.name); if (a.young?.p === ME) got('Young player of the season', lg.name); if (a.top?.p === ME) got('Top scorer', lg.name); if (a.assist?.p === ME) got('Most assists', lg.name); if (a.gk?.p === ME) got('Goalkeeper of the season', lg.name); if (a.team?.some(q => q[1] === ME)) got('Team of the season', lg.name); } const wr = A.world.findIndex(q => q.p === ME); if (wr === 0) got('World player of the year', 'all leagues'); else if (wr > 0) got(`World player of the year: ${nth(wr + 1)}`, 'all leagues'); if (A.young[0]?.p === ME) got('World young player of the year', 'all leagues');
    const pts = goals.filter(g => g.ok).length * 8 + won.length * 10; U.points += pts; U.trust = clamp(U.trust + goals.filter(g => g.ok).length * 2 - 2, 0, 100); U.review = { y: H.year, club: c.id, pos: i + 1, of: t.length, pts: t[i].pts, comp: lg.name, goals, won, gain: pts, line: s, ovr: this.me.o, cups: U.trophies.filter(q => q.y === H.year).map(q => q.n), world: A.world.slice(0, 3), best: a?.best, top: a?.top }; U.seasons.push({ y: H.year, club: c.id, n: c.team.name, comp: lg.name, pos: i + 1, a: s[L.apps], g: s[L.goals], s: s[L.assists], r: s[L.apps] ? s[L.rating] / s[L.apps] / 100 : 0, cs: s[L.cleanSheets], o: Math.round(this.me.o), cups: U.review.cups, won }); this.stop('review');
  }
  onSeason() { if (this.club && !LEAGUES[this.club.lg].cal) this.fresh(); } onCalendar() { if (this.club && LEAGUES[this.club.lg].cal) this.fresh(); }
  fresh() { const U = this.U; if (U.nt) U.nt = ''; if (this.me.age >= 41) { this.retire(); return; } U.goalsFor = this.seasonGoals(); this.friendlies(3); this.post('club', `Season ${this.season}`, `The manager sees you as a ${STATUS[this.status()].toLowerCase()}. Your targets: ${U.goalsFor.map(g => g.text.toLowerCase()).join('; ')}.`, { from: 'The manager' }); }
  /** National team tournaments: the call may come. */
  callUp(k) { const id = 'nt-' + this.U.nation, U = this.U; if (!k.teams.includes(id)) return; const l = this.W.natSquad(id); if (l.some(p => p.id === ME)) { U.nt = id; this.post('award', `You are going to the ${k.name}`, `You have been named in the ${db.team(id).name} squad.`, { halt: true }); U.log.unshift({ d: this.W.day, t: `Named in the ${db.team(id).name} squad for the ${k.name} ${k.year}` }); } else if (this.me.o > 70) this.post('news', `Not in the squad for the ${k.name}`, `${db.team(id).name} will go without you this time.`); }
  onStage(k) { if (this.U.nt && k.type === 'intl') this.W.index(); }
  onChampion(k, t) { super.onChampion(k, t); if (k.type === 'intl') { this.U.nt = ''; } }
  onTrophy(k, T) { this.U.log.unshift({ d: this.W.day, t: `Won the ${k.name}` }); this.U.points += 15; this.post('award', `You have won ${/^(La|Serie|Ligue|MLS|Liga|Bundesliga|Eredivisie)/.test(k.name) ? '' : 'the '}${k.name}`, 'A medal for your collection.', { trophy: T }); }
  retire() { const U = this.U; if (U.over) return; this.leave(''); U.over = { d: this.W.day, age: this.me.age }; U.log.unshift({ d: this.W.day, t: 'Retired' }); this.stop('over'); }
}
export { focusFor, LEARN, FOCUS, interest, naturalRole, merge, ATTRS };
