// hub.js - the home of a career: overview, messages and competitions, the same for managers, players and tournaments.
import { h, date, money, plural, nth, weave } from '../dom.js';
import { crest, meter, form, ovr, face } from '../parts.js';
import { fixtureRow, standingTable, zoneKey, compBrowser, compView } from '../football.js';
import { managerTabs } from './manage.js';
import { playerTabs } from './mycareer.js';
import { trustWord } from '../../career/manager.js';
import { STATUS } from '../../career/player.js';
import { lastTable, runOf } from '../../season/comp.js';
import { L } from '../../season/quick.js';

const TABS = { manager: [['home', 'Overview'], ['mail', 'Messages'], ['squad', 'Squad'], ['tactics', 'Tactics'], ['market', 'Transfers'], ['club', 'Club'], ['comps', 'Competitions']], player: [['home', 'Overview'], ['mail', 'Messages'], ['train', 'Training'], ['story', 'My career'], ['deal', 'Contract'], ['comps', 'Competitions']], cup: [['home', 'Overview'], ['squad', 'Squad'], ['tactics', 'Tactics'], ['comps', 'Competition']] };
/** The heading, tabs and the Continue button around everything in a career. */
export function hubPage(ui, st, tab, body, o = {}) {
  const D = ui.game.desk, C = D.C, U = C.U, id = U.nt || U.club, t = C.teamInfo(id), n = C.unread(), m = C.today(), run = D.running, when = h('b.today', date(C.day, 'long'));
  const go = async () => { if (D.running) { D.stop(); return; } if (C.today()) { ui.open('matchday'); return; } const p = D.go(() => { when.textContent = date(C.day, 'long'); }); label(true); await p; }, label = on => { const b = page.el.querySelector('[data-key=act-go]'); if (b) { b.lastChild.textContent = on ? 'Stop' : text; page.el.classList.toggle('busy', on); } };
  const need = U.inbox.find(q => q.need && !q.done), text = U.over ? 'Look back' : m ? 'To the match' : need ? 'Answer a message' : 'Continue', press = () => { if (U.over) ui.open('over'); else if (need && !m) { st.tab = 'mail'; st.mail = need.id; ui.refresh(); } else go(); };
  const page = ui.page({
    title: U.mode === 'player' ? U.name : t?.name || 'Without a club', sub: U.mode === 'player' ? (t ? `${t.name}, number ${C.me.number}` : 'Without a club') : U.mode === 'cup' ? C.comp.name : `Manager: ${U.name}`, cls: 'solid hub', club: t || null, mark: t ? crest(t, 44) : null, tabs: TABS[U.mode].map(([k, name]) => [k, name, k === 'mail' && n ? n : 0]), tab, onTab: x => { if (D.running) D.stop(); Object.assign(st, { tab: x, sel: null, msg: '' }); ui.refresh(); }, aside: h('div.when', when, h('small', U.over ? 'The end' : m ? 'Match day' : nextText(C))),
    body, onBack: () => leave(ui), actions: [...(o.actions || []), { id: 'go', label: run ? 'Stop' : text, key: 'start', primary: true, fn: press }], note: o.note,
  }); if (tab === 'home') page.el.querySelector('[data-key=act-go]').dataset.first = ''; page.frame = o.frame; return page;
}
function nextText(C) { const m = C.nextMatch(); if (!m) return C.U.mode === 'cup' && !C.alive ? 'Out of the competition' : 'No match in the calendar'; const d = m.d - C.day; return d === 1 ? 'Next match tomorrow' : `Next match in ${plural(d, 'day')}`; }
async function leave(ui) { const D = ui.game.desk; if (D.running) { D.stop(); return; } if (await ui.ask({ title: 'Leave this career?', text: 'It is saved. You can come back to it from the main menu.', yes: 'Leave' })) { await D.leave(); ui.game.toTitle(); } }

// ------------------------------------------------------------------ overview

function matchCard(ui, C) {
  const m = C.nextMatch(); if (!m) return h('section.next.none', h('h2', 'Next match'), h('p.empty', C.U.mode === 'cup' && !C.alive ? 'You are out of the competition. You can follow it to the end.' : 'There is no match in the calendar yet.'));
  const at = C.scene(m), g = C.teamInfo(at.stadium), k = C.W.comps[m.k], side = id => { const t = C.teamInfo(id), pl = k.type === 'league' ? C.place(id) : null; return h('div.nt', { style: { '--weave': weaveOf(t) }, class: id === m.a ? 'aw' : 'hm' }, crest(t, 72), h('b', t.name), h('p', pl?.row.p ? nth(pl.pos) : k.type === 'league' ? '' : C.W.c.get(id) ? C.W.comp(C.W.c.get(id).lg)?.name || '' : '', form(C.formOf(id)))); };
  return h('section.next', h('header', h('b', C.matchTitle(m)), h('span', `${date(m.d, 'long')}. ${g.stadium}`)), h('div.vs', side(m.h), h('i', 'v'), side(m.a)));
}
const weaveOf = t => weave(t.kits[0], 22);

function calendar(ui, C, id, n = 6) { const l = C.fixtures(), i = l.findIndex(m => !m.x), a = Math.max(0, Math.min((i < 0 ? l.length : i) - 2, l.length - n)); return h('section', h('h2.sec', 'Calendar'), l.length ? h('div.fixlist', l.slice(a, a + n).map(m => fixtureRow(ui, C, m, C.mySide(m), { short: true }))) : h('p.empty', 'No matches yet.'), l.length > n ? h('button.btn.small', { 'data-nav': '', 'data-key': 'allfix', onclick: () => ui.open('fixtures') }, 'All matches') : null); }
function tableBox(ui, C) {
  const p = C.U.club && C.place(); if (p) { const k = p.comp, s = lastTable(k), g = Math.max(0, k.stages[s].groups.findIndex(l => l.includes(C.U.club))); return h('section', h('h2.sec', k.name), standingTable(ui, C, k, { s, g, mine: C.ids(), around: C.U.club, rows: 8, small: true })); }
  const k = C.U.mode === 'cup' ? C.comp : C.U.nt ? Object.values(C.W.comps).find(q => q.type === 'intl' && q.teams.includes(C.U.nt)) : null; if (!k) return null; const s = k.stages.findIndex(q => q.t === 'table'); if (s < 0) return null; const g = k.stages[s].groups.findIndex(l => l.includes(C.U.nt || C.U.club)); return h('section', h('h2.sec', k.stages[s].gn?.[g] || k.stages[s].n), standingTable(ui, C, k, { s, g: Math.max(0, g), mine: C.ids(), around: C.U.nt || C.U.club, rows: 8, small: true }), zoneKey(k, s));
}
const mailLine = (ui, C, st, q) => h('button.mail', { class: q.read && !(q.need && !q.done) ? '' : 'new', 'data-nav': '', 'data-key': 'q-' + q.id, onclick: () => { st.tab = 'mail'; st.mail = q.id; ui.refresh(); } }, h('b', q.title), h('small', date(q.d, 'day')), q.need && !q.done ? h('em', 'Answer needed') : null);
const mailBox = (ui, C, st, n = 5) => h('section', h('h2.sec', 'Messages'), C.U.inbox.length ? C.U.inbox.slice(0, n).map(q => mailLine(ui, C, st, q)) : h('p.empty', 'Nothing new.'));
const goalRow = g => h('li', { class: g.ok ? 'ok' : '' }, h('i.tick'), h('span', g.text, g.now ? h('small', g.now) : null));

function homeManager(ui, C, st) {
  const U = C.U, c = C.club; if (!c) return [h('p.lead', 'You are without a club. Offers come in as time goes by: press Continue and watch your messages.'), h('div.hubgrid', mailBox(ui, C, st, 8))];
  const W = C.W, hurt = c.squad.filter(p => W.hurt(p)).sort((a, b) => a.inj[1] - b.inj[1]), ban = c.squad.filter(p => p.ban && !W.hurt(p)), sad = c.squad.filter(p => p.mood < 0.36).sort((a, b) => a.mood - b.mood), end = c.squad.filter(p => p.until - W.day < 300 && !p.loan), news = [...hurt.slice(0, 5).map(p => [p, `${p.inj[0]}, back in ${plural(Math.max(1, p.inj[1] - W.day), 'day')}`, 'bad']), ...ban.map(p => [p, `Suspended for ${plural(p.ban, 'match', 'matches')}`, 'bad']), ...sad.slice(0, 3).map(p => [p, 'Unhappy', 'warn'])];
  return h('div.hubgrid', h('div', matchCard(ui, C), calendar(ui, C)), h('div', tableBox(ui, C), h('section', h('h2.sec', 'What the board expects'), h('div.trust', h('span', 'Confidence in you'), h('b', trustWord(U.trust)), meter(U.trust, 100, U.trust < 30 ? 'low' : '')), h('ul.goals', U.goals.map(g => { const s = C.goalState(g); return goalRow({ text: g.text, now: s.now, ok: s.ok }); })))),
    h('div', mailBox(ui, C, st), h('section', h('h2.sec', 'Team news'), news.length ? h('ul.teamnews', news.map(([p, t, k]) => h('li', h('button', { 'data-nav': '', 'data-key': 'n-' + p.id, onclick: () => ui.open('profile', { id: p.id }) }, h('b', p.name), h('small', { class: k }, t))))) : h('p.empty', 'Everybody is fit and available.'), end.length ? h('p.fnote', `${plural(end.length, 'contract')} ${end.length === 1 ? 'runs' : 'run'} out within ten months.`) : null)));
}
function homePlayer(ui, C, st) {
  const U = C.U, p = C.me, s = C.W.stats('me'), c = C.club, status = c ? STATUS[C.status()] : 'Looking for a club', m = C.nextMatch(), hurt = C.W.hurt(p), av = s[L.apps] ? s[L.rating] / s[L.apps] / 100 : 0;
  const you = h('section.you', face(p, { team: c?.team, size: 200 }), h('div', h('div.yo', ovr(p.o), h('span', h('b', status), h('small', U.captain ? 'Captain' : `${C.exact().toFixed(1)} overall`))), h('dl.facts', [['Matches', s[L.apps]], ['Goals', s[L.goals]], ['Assists', s[L.assists]], ['Rating', av ? av.toFixed(2) : '–']].map(([a, b]) => h('div', h('dt', a), h('dd', b)))), hurt ? h('p.warn', `${hurt[0]}. Back in ${plural(Math.max(1, hurt[1] - C.day), 'day')}.`) : p.ban ? h('p.warn', `Suspended for ${plural(p.ban, 'match', 'matches')}.`) : null));
  return h('div.hubgrid', h('div', matchCard(ui, C), calendar(ui, C)), h('div', you, h('section', h('h2.sec', 'What the manager thinks of you'), h('div.trust', h('span', 'Trust'), h('b', U.trust > 80 ? 'Relies on you' : U.trust > 62 ? 'Believes in you' : U.trust > 45 ? 'Willing to try you' : U.trust > 28 ? 'Not convinced' : 'Has doubts'), meter(U.trust, 100, U.trust < 30 ? 'low' : '')), c ? h('ul.goals', U.goalsFor.map(g => { const v = C.goalNow(g); return goalRow({ text: g.text, now: g.id === 'rate' ? (v ? v.toFixed(2) : '–') : `${v} so far`, ok: v >= g.to }); })) : null)),
    h('div', U.points >= 5 ? h('section.points', h('h2.sec', 'Ready to improve'), h('p', h('b', U.points.toFixed(1)), ' development points to spend'), h('button.btn', { 'data-nav': '', 'data-key': 'spend', onclick: () => { st.tab = 'train'; ui.refresh(); } }, 'To training')) : null, tableBox(ui, C), mailBox(ui, C, st, 4)));
}
function homeCup(ui, C, st) {
  const R = C.U.rec, r = runOf(C.comp, C.id), ko = C.comp.stages.some(s => s.t === 'ko'); return h('div.hubgrid', h('div', matchCard(ui, C), calendar(ui, C, null, 8)), h('div', tableBox(ui, C) || h('section', h('h2.sec', 'So far'), h('p', typeof r === 'string' ? r : 'Not started'))), h('div', h('section', h('h2.sec', 'Your record'), h('dl.facts', [['Played', R.p], ['Won', R.w], ['Drawn', R.d], ['Lost', R.l], ['Goals', `${R.gf}–${R.ga}`]].map(([a, b]) => h('div', h('dt', a), h('dd', b)))), ko && typeof r === 'string' ? h('p.fnote', r) : null), C.comp.champ ? h('section', h('h2.sec', 'Winners'), h('p.pl', crest(C.teamInfo(C.comp.champ), 34), h('b', C.W.name(C.comp.champ)))) : null, mailBox(ui, C, st, 4)));
}

// ------------------------------------------------------------------ messages

/** A letter: text, a list of players if there is one, and the answers. */
function letter(ui, C, st, q) {
  const D = ui.game.desk, texts = Array.isArray(q.text) ? q.text : [q.text], reply = async (id, label) => {
    let x; if (q.h === 'bid' && id === 'more') { const b = C.U.bids.find(b => b.id === q.bid); if (!b) return; x = await askFee(ui, b.fee); if (x === undefined) return; } const t = C.answer(q, id, x); D.touch(); if (t && !(q.reply === t && q.done)) ui.toast(t); ui.refresh();
  };
  const people = (q.list || []).map(id => C.p(id)).filter(Boolean), open = !q.done && q.acts;
  return h('article.letter', h('header', h('h2', q.title), h('p', `${q.from ? q.from + ', ' : ''}${date(q.d, 'long')}`)), texts.filter(Boolean).map(t => h('p', t)),
    people.length ? h('div.plist', people.map(p => { const s = C.seen ? C.seen(p) : null; return h('button', { 'data-nav': '', 'data-key': 'lp-' + p.id, onclick: () => ui.open('profile', { id: p.id }) }, h('span.pos', p.pos), h('b', p.name), h('small', `${p.age}, ${C.W.name(p.club) || p.clubName || 'no club'}`), s ? h('span.rng', s.exact ? String(s.ovr[0]) : `${s.ovr[0]}–${s.ovr[1]}`) : ovr(p.o)); })) : null,
    q.reply ? h('p.reply', q.reply) : null, open ? h('div.acts', q.acts.map(([id, label], i) => h('button.btn', { class: i ? '' : 'primary', 'data-nav': '', 'data-key': `a-${q.id}-${id}`, 'data-first': i ? null : '', onclick: () => reply(id, label) }, label)), q.until ? h('p.fnote', `Answer by ${date(q.until, 'day')}.`) : null) : null,
    q.pid && C.p(q.pid) && q.pid !== 'me' ? h('div.acts', h('button.btn.small', { 'data-nav': '', 'data-key': 'lprof', onclick: () => ui.open('profile', { id: q.pid }) }, `See ${C.p(q.pid).name}`)) : null, q.go ? h('div.acts', h('button.btn.small', { 'data-nav': '', 'data-key': 'lgo', onclick: () => { st.tab = q.go; ui.refresh(); } }, 'Go there')) : null);
}
const askFee = (ui, fee) => ui.pick({ title: 'How much do you want?', options: [1.1, 1.2, 1.35, 1.5, 1.75, 2].map(k => ({ value: Math.round(fee * k / 1e5) * 1e5, label: money(Math.round(fee * k / 1e5) * 1e5), sub: `${Math.round((k - 1) * 100)}% more` })), search: false });
function mailTab(ui, C, st) {
  const I = C.U.inbox; if (!I.length) return h('p.empty', 'No messages yet.'); const q = I.find(m => m.id === st.mail) || I.find(m => m.need && !m.done) || I[0]; if (!q.read) { q.read = 1; } st.mail = q.id;
  return h('div.split.mails', h('nav.side', { 'data-scroll': '', 'aria-label': 'Messages' }, I.slice(0, 80).map(m => h('button', { class: m.read && !(m.need && !m.done) ? '' : 'new', 'data-nav': '', 'data-key': 'q-' + m.id, 'aria-pressed': String(m === q), onclick: () => { st.mail = m.id; ui.refresh(); } }, h('b', m.title), h('small', `${date(m.d, 'day')}${m.need && !m.done ? '. Answer needed' : ''}`)))), h('div.main', { 'data-scroll': '' }, letter(ui, C, st, q)));
}

export const hubScreens = {
  hub(ui, args, st) {
    const C = ui.game.desk.C; if (!C) { setTimeout(() => ui.start('home'), 0); return ui.page({ title: 'Career', body: h('p.empty', 'No career is open.') }); } const mode = C.U.mode; let tab = st.tab || 'home'; if (!TABS[mode].some(t => t[0] === tab)) tab = 'home';
    if (tab === 'home') return hubPage(ui, st, tab, mode === 'manager' ? homeManager(ui, C, st) : mode === 'player' ? homePlayer(ui, C, st) : homeCup(ui, C, st));
    if (tab === 'mail') return hubPage(ui, st, tab, mailTab(ui, C, st));
    if (tab === 'comps') return hubPage(ui, st, tab, mode === 'cup' ? compView(ui, C, C.comp, st.comps ||= {}, C.ids()) : compBrowser(ui, C, st.comps ||= {}, C.ids()));
    const T = mode === 'player' ? playerTabs : managerTabs, r = T[tab](ui, C, st); return hubPage(ui, st, tab, r.body, r);
  },
  fixtures(ui) {
    const C = ui.game.desk.C, l = C.fixtures(), months = [...new Set(l.map(m => date(m.d, 'month')))]; return ui.page({ title: 'All matches', sub: C.teamInfo(C.U.nt || C.U.club)?.name, cls: 'solid', club: C.teamInfo(C.U.nt || C.U.club), body: h('div.fixcols', months.map(q => h('section', h('h2.sec', q), h('div.fixlist', l.filter(m => date(m.d, 'month') === q).map(m => fixtureRow(ui, C, m, C.mySide(m))))))), actions: [{ label: 'Done', primary: true, fn: () => ui.back() }] });
  },
  /** One competition on a page of its own. */
  comp(ui, args, st) { const C = ui.game.desk.C, k = C.W.comps[args.key]; return ui.page({ title: k.name, sub: C.seasonOf(k), cls: 'solid', body: compView(ui, C, k, st, C.ids()), actions: [{ label: 'Done', primary: true, fn: () => ui.back() }] }); },
};
