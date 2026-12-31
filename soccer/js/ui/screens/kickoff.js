// kickoff.js - a single match: choose two clubs, strips, conditions and difficulty.
import { h, clubVars, frag, cyc } from '../dom.js';
import { stepper, toggle, slider, group, crest, kitCanvas, drawKit, ovr, btn, form } from '../parts.js';
import { store } from '../../core/store.js';
import { db } from '../../data/db.js';
import { bestAwayKit, kitsClash } from '../../data/teams.js';
import { LEVELS, SLIDERS, levelById, makeProfile } from '../../sim/difficulty.js';
import { TIMES } from '../../render/stadium.js';
import { CONDITIONS } from '../../data/weather.js';

const PLAY = { possession: 'Patient passing side', press: 'High pressing side', direct: 'Direct, early balls forward', counter: 'Sits deep and breaks fast', balanced: 'Balanced side' };
const lengths = [2, 3, 4, 5, 6, 8, 10, 15];

/** Pick a club. leagues: only these. note(team): a line under the name instead of the formation. */
export function chooseClub(ui, o) { ui.open('clubs', o); }

export const kickoffScreens = {
  kickoff(ui, args, st) {
    const s = store.setup, g = ui.game, save = () => { store.save(); }, redo = () => { save(); ui.refresh(); };
    const T = { home: db.team(s.home), away: db.team(s.away) }, clash = kitsClash(T.home.kits[s.homeKit], T.away.kits[s.awayKit]);
    const setClub = (side, id) => { const other = side === 'home' ? 'away' : 'home'; if (s[other] === id) s[other] = s[side]; s[side] = id; s.homeKit = 0; s.awayKit = bestAwayKit(db.team(s.home), 0, db.team(s.away)); save(); g.dressBackdrop?.(); };
    const panel = (side, i) => {
      const t = T[side], kit = side + 'Kit', art = kitCanvas(t, s[kit]), you = s.side === i;
      return h('section.clubp', { style: clubVars(t, s[kit]), class: you ? 'you' : '' }, h('div.weave'),
        h('button.clubpick', { 'data-nav': '', 'data-key': 'club-' + side, onclick: () => chooseClub(ui, { title: side === 'home' ? 'Home club' : 'Away club', value: t.id, onPick: id => setClub(side, id) }) }, crest(t, 64), h('span', h('b', t.name), h('small', `${db.leagueOf(t.id)?.name || ''}`)), h('i.chev')),
        h('div.clubart', art), h('dl.quad', [['Overall', t.ovr ?? Math.round((t.rating.att + t.rating.mid + t.rating.def) / 3)], ['Attack', t.rating.att], ['Midfield', t.rating.mid], ['Defence', t.rating.def]].map(([a, b]) => h('div', h('dt', a), h('dd', b)))),
        h('p.style', `${t.formation}. ${PLAY[t.style] || ''}.`),
        stepper(ui, { label: 'Strip', key: 'kit-' + side, options: [[0, 'Home'], [1, 'Away'], [2, 'Third']], value: s[kit], onChange: v => { s[kit] = v; save(); drawKit(art, t, v); ui.refresh(); } }),
        h('p.yours', you ? 'You control this side' : s.side < 0 ? 'Played by the computer' : 'Opponent'));
    };
    const L = levelById(s.difficulty), changed = Object.keys(s.sliders || {}).length;
    const mid = h('section.kset',
      stepper(ui, { label: 'You play as', options: [[0, 'Home side'], [1, 'Away side'], [-1, 'Watch only']], value: s.side, onChange: v => { s.side = v; redo(); } }),
      h('button.row.go', { 'data-nav': '', 'data-key': 'difficulty', onclick: () => ui.open('difficulty') }, h('span.lb', 'Difficulty', h('small', s.adaptive ? 'Adapts to your results' : changed ? `${changed} ${changed > 1 ? 'sliders' : 'slider'} changed` : 'Level and sliders')), h('b', L.name), h('i.chev')),
      stepper(ui, { label: 'Half length', options: lengths.map(n => [n, `${n} minutes`]), value: s.halfMinutes, onChange: v => { s.halfMinutes = v; save(); } }),
      h('button.row.go', { 'data-nav': '', 'data-key': 'ground', onclick: () => ui.open('clubs', { title: 'Stadium', grounds: true, value: s.stadium === 'home' ? s.home : s.stadium, onPick: id => { s.stadium = id === s.home ? 'home' : id; save(); } }) }, h('span.lb', 'Stadium'), h('b', (s.stadium === 'home' ? T.home : db.team(s.stadium) || T.home).stadium), h('i.chev')),
      stepper(ui, { label: 'Kick-off', options: Object.entries(TIMES).map(([k, v]) => [k, v.name]), value: s.time, onChange: v => { s.time = v; save(); g.dressBackdrop?.(); } }),
      stepper(ui, { label: 'Weather', options: [...Object.entries(CONDITIONS).map(([k, v]) => [k, v.name]), ['any', 'Leave to chance']], value: s.weather, onChange: v => { s.weather = v; save(); g.dressBackdrop?.(); } }),
      h('button.row.go', { 'data-nav': '', 'data-key': 'rules', onclick: () => ui.open('rules') }, h('span.lb', 'Match rules', h('small', rulesText(s))), h('i.chev')),
      clash ? h('p.warn', { role: 'status' }, 'These strips look alike. Change one to tell the sides apart.') : null);
    return ui.page({
      title: 'Kick off', cls: 'scrim kick', body: h('div.versus', panel('home', 0), mid, panel('away', 1)),
      actions: [{ label: 'Swap sides', key: 'y', fn: () => { [s.home, s.away] = [s.away, s.home]; [s.homeKit, s.awayKit] = [0, bestAwayKit(db.team(s.home), 0, db.team(s.away))]; redo(); } },
        { label: 'Random fixture', key: 'x', fn: () => { const l = db.leagueOf(s.home), p = db.clubsOf(l.id).slice().sort(() => Math.random() - 0.5); s.home = p[0].id; s.away = p[1].id; s.homeKit = 0; s.awayKit = bestAwayKit(p[0], 0, p[1]); s.stadium = 'home'; s.time = cyc(Object.keys(TIMES), 'day', Math.floor(Math.random() * 3)); redo(); g.dressBackdrop?.(); } },
        { label: 'Kick off', key: 'start', primary: true, first: '', fn: () => g.startMatch(g.exhibition()) }],
    });
  },

  clubs(ui, args, st) {
    const all = args.leagues || db.leagues, own = all.find(l => l.clubs.includes(args.value)), lg = st.league || own?.id || all[0].id, q = st.q || '', of = id => all.find(l => l.id === id).clubs.map(c => db.team(c)).filter(Boolean), allowed = args.leagues && new Set(all.flatMap(l => l.clubs)), look = s => db.searchClubs(s).filter(t => !allowed || allowed.has(t.id)).slice(0, 60);
    const list = q.trim().length > 1 ? look(q) : of(lg);
    const tile = t => h('button.ctile', { 'data-nav': '', 'data-key': 'c-' + t.id, 'data-first': t.id === args.value ? '' : null, class: t.id === args.value ? 'on' : '', style: clubVars(t), disabled: args.exclude === t.id, onclick: () => { ui.stack.pop(); args.onPick(t.id); ui.render(); } }, h('i.sw'), crest(t, 40), h('span', h('b', args.grounds ? t.stadium : t.name), h('small', args.grounds ? `${t.name}${t.capacity ? ', ' + t.capacity.toLocaleString('en-GB') + ' seats' : ''}` : args.note ? args.note(t) : t.formation)), args.grounds ? null : ovr(t.ovr ?? Math.round((t.rating.att + t.rating.mid + t.rating.def) / 3)));
    const grid = h('div.cgrid', list.map(tile));
    const find = h('input.field', { type: 'text', placeholder: 'Find a club', value: q, 'data-nav': '', 'data-key': 'find', 'aria-label': 'Find a club', oninput: e => { st.q = e.target.value; const l = st.q.trim().length > 1 ? look(st.q) : of(lg); grid.replaceChildren(...l.map(tile)); if (!l.length) grid.append(h('p.empty', 'No club with that name.')); } });
    return ui.page({ title: args.title || 'Choose a club', cls: 'solid clubsp', body: h('div.split', h('nav.side', { 'data-scroll': '', 'aria-label': 'Leagues' }, find, all.map(l => h('button', { 'data-nav': '', 'data-key': 'l-' + l.id, 'aria-pressed': String(l.id === lg && q.trim().length < 2), onclick: () => { st.league = l.id; st.q = ''; ui.refresh(); } }, h('b', l.name), h('small', l.country)))), h('div.main', { 'data-scroll': '' }, grid)) });
  },

  rules(ui, args, st) {
    const R = store.setup.rules, set = k => v => { R[k] = v; store.save(); };
    return ui.page({ title: 'Match rules', cls: 'solid narrow', body: group(null, toggle({ label: 'Offside', value: R.offside, onChange: set('offside') }), toggle({ label: 'Fouls and cards', value: R.fouls, onChange: set('fouls') }), toggle({ label: 'Injuries', value: R.injuries, onChange: set('injuries') }), toggle({ label: 'Extra time and penalties', note: 'If the match is level after 90 minutes, play on until somebody wins.', value: R.extraTime, onChange: set('extraTime') })), actions: [{ label: 'Done', primary: true, first: '', fn: () => ui.back() }] });
  },

  /** Six levels, nine sliders, and the option to let results move the level. In a match the changes apply at once. */
  difficulty(ui, args, st) {
    const s = store.setup, g = ui.game, live = g.state === 'match' && g.match, L = levelById(s.difficulty), P = makeProfile(L.id, s.sliders), n = Object.keys(s.sliders || {}).length;
    const apply = () => { store.save(); if (live) g.match.setProfile(L.id, s.sliders); };
    const level = l => h('button.lvl', { 'data-nav': '', 'data-key': 'lv-' + l.id, 'data-first': l.id === L.id ? '' : null, 'aria-pressed': String(l.id === L.id), onclick: () => { s.difficulty = l.id; s.sliders = {}; s.adaptX = null; store.save(); if (live) g.match.setProfile(l.id, {}); ui.refresh(); } }, h('b', l.name), h('span.pips', LEVELS.map((_, i) => h('i', { class: i <= LEVELS.indexOf(l) ? 'on' : '' }))));
    const sl = d => slider({ label: d.name, note: d.desc, value: Math.round(P.sliders[d.id]), step: 5, ends: [d.low, d.high], onChange: v => { (s.sliders ||= {})[d.id] = v; if (Math.abs(v - L.sliders[d.id]) < 1) delete s.sliders[d.id]; apply(); reset.disabled = !Object.keys(s.sliders).length; } });
    const reset = h('button.btn', { 'data-nav': '', 'data-key': 'reset', disabled: !n, onclick: () => { s.sliders = {}; apply(); ui.refresh(); } }, `Reset to ${L.name}`);
    return ui.page({
      title: 'Difficulty', cls: 'solid', sub: live ? 'Changes apply as soon as you go back to the match.' : null,
      body: h('div.split', h('nav.side.levels', { 'data-scroll': '', 'aria-label': 'Levels' }, LEVELS.map(level)), h('div.main', { 'data-scroll': '' }, h('div.lvlhead', h('h2', L.name), h('p', L.desc)),
        group(null, toggle({ label: 'Adaptive difficulty', note: 'Moves the level a little after each result, and slightly during a match, to keep games close. Off unless you turn it on.', value: s.adaptive, onChange: v => { s.adaptive = v; s.adaptX = null; store.save(); } })),
        group('Fine-tune', ...SLIDERS.map(sl)), h('div.acts', reset))),
      actions: [{ label: 'Done', primary: true, fn: () => ui.back() }],
    });
  },
};
const rulesText = s => { const R = s.rules, off = [!R.offside && 'no offside', !R.fouls && 'no fouls', !R.injuries && 'no injuries', R.extraTime && 'extra time and penalties'].filter(Boolean).join(', '); return off ? off[0].toUpperCase() + off.slice(1) : 'Standard'; };
