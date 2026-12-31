// match.js - everything shown around a live match: pause, team management, statistics, half time and full time.
import { h, clubVars, cyc, plural } from '../dom.js';
import { crest, table, group, matchRating, btn, ovr } from '../parts.js';
import { board, tacticsForm, rolesForm, takersForm } from '../teamsheet.js';
import { rating, allPlayers, bestOf, played, summary } from '../../sim/rating.js';
import { FORMATIONS, familiarity } from '../../data/formations.js';
import { store } from '../../core/store.js';

const when = e => `${e.m}${e.plus ? '+' + e.plus : ''}'`;
const full = p => `${p.data.first ? p.data.first + ' ' : ''}${p.data.last || p.name}`;

/** Score, scorers and competition: the head of every report. */
export function scoreHead(m, title) {
  const side = i => { const t = m.teams[i], own = m.log.filter(e => e.side === i && (e.type === 'goal' || e.type === 'red')); return h('div.sh', { style: clubVars({ kit: t.kit }), class: i ? 'aw' : 'hm' }, crest(t.data, 54), h('b', t.data.name), h('ul', own.map(e => h('li', { class: e.type }, `${e.name}${e.own ? ' (own goal)' : e.pen ? ' (pen)' : ''} ${when(e)}`)))); };
  const agg = m.rules.aggregate; return h('div.scorehead', side(0), h('div.big', title ? h('small', title) : null, h('strong', `${m.teams[0].goals}–${m.teams[1].goals}`), m.pens ? h('small', `${m.pens[0]}–${m.pens[1]} on penalties`) : null, agg ? h('small', `Aggregate ${m.total(0)}–${m.total(1)}`) : null), side(1));
}
export function statRows(m) {
  const [a, b] = m.teams.map(t => t.stats), tot = a.possession + b.possession || 1, pc = s => (s.passes ? Math.round(s.passesOk / s.passes * 100) : 0), pa = Math.round(a.possession / tot * 100);
  const rows = [['Possession', pa, 100 - pa, '%'], ['Shots', a.shots, b.shots], ['On target', a.onTarget, b.onTarget], ['Expected goals', +a.xg.toFixed(2), +b.xg.toFixed(2)], ['Passes', a.passes, b.passes], ['Pass accuracy', pc(a), pc(b), '%'], ['Tackles won', a.tackles, b.tackles], ['Interceptions', a.interceptions, b.interceptions], ['Saves', a.saves, b.saves], ['Corners', a.corners, b.corners], ['Offsides', a.offsides, b.offsides], ['Fouls', a.fouls, b.fouls], ['Yellow cards', a.yellow, b.yellow], ['Red cards', a.red, b.red]];
  return h('div.statrows', { style: { '--a': m.teams[0].kit.a, '--b': m.teams[1].kit.a } }, rows.map(([n, x, y, u = '']) => { const s = x + y || 1; return h('div.statrow', { class: x + y ? '' : 'nil' }, h('b', x + u), h('span', n), h('b', y + u), h('div.duel', h('i', { style: { width: `${x / s * 100}%` } }), h('i', { style: { width: `${y / s * 100}%` } }))); }));
}
function playerTable(ui, m, st) {
  const rows = m.teams.flatMap(t => allPlayers(t).filter(played).map(p => ({ id: p.id, p, t, r: rating(p, m) })));
  return table({ rows, sort: st.sort || 'r', dir: st.dir || -1, onSort: (s, d) => { st.sort = s; st.dir = d; ui.refresh(); }, cols: [
    { id: 'n', label: 'Player', head: true, get: q => q.p.name, cell: q => h('span.pl', crest(q.t.data, 20), h('b', q.p.name), h('small', q.p.slot.pos)) }, { id: 'r', label: 'Rating', num: true, get: q => q.r, cell: q => matchRating(q.r) },
    ...[['goals', 'Goals'], ['assists', 'Assists'], ['shots', 'Shots'], ['onTarget', 'On target'], ['keyPasses', 'Key passes'], ['passes', 'Passes'], ['tackles', 'Tackles'], ['interceptions', 'Interc.'], ['saves', 'Saves'], ['fouls', 'Fouls']].map(([k, l]) => ({ id: k, label: l, num: true, get: q => q.p.stats[k], cell: q => (k === 'passes' && q.p.stats.passes ? `${q.p.stats.passesOk}/${q.p.stats.passes}` : q.p.stats[k] || '–') })), { id: 'd', label: 'Km', num: true, get: q => q.p.stats.dist, cell: q => (q.p.stats.dist / 1000 * m.clockRate / 5.4).toFixed(1) }] });
}
/** Every shot, drawn where it was taken. Size is the chance, filled means goal. */
function shotMap(m) {
  const S = m.shotLog, side = s => S.filter(q => q.side === s), X = q => (q.side === 0 ? 52.5 + q.x : 52.5 - q.x), Y = q => (q.side === 0 ? 34 + q.z : 34 - q.z);
  const svg = `<svg viewBox="-1 -1 107 70" role="img" aria-label="Shot map"><g class="lines"><rect width="105" height="68"/><path d="M52.5 0v68"/><circle cx="52.5" cy="34" r="9.15"/><rect y="13.84" width="16.5" height="40.32"/><rect x="88.5" y="13.84" width="16.5" height="40.32"/><rect y="24.84" width="5.5" height="18.32"/><rect x="99.5" y="24.84" width="5.5" height="18.32"/></g>${S.map(q => `<circle class="shot s${q.side} ${q.out}" cx="${X(q).toFixed(1)}" cy="${Y(q).toFixed(1)}" r="${(0.7 + Math.sqrt(q.xg) * 2.6).toFixed(2)}"><title>${q.p.name}, ${q.m}', ${q.xg.toFixed(2)} xG, ${q.out === 'goal' ? 'goal' : q.out === 'saved' ? 'saved' : q.out === 'blocked' ? 'blocked' : 'off target'}</title></circle>`).join('')}</svg>`;
  return h('div.shotmap', { style: { '--a': m.teams[0].kit.a, '--b': m.teams[1].kit.a, '--ai': m.teams[0].kit.b, '--bi': m.teams[1].kit.b } }, h('div', { html: svg }), h('p.key', h('span.k.goal'), 'Goal', h('span.k'), 'Saved, blocked or wide. A bigger circle is a better chance.'),
    h('div.two', [0, 1].map(s => h('div', h('h2', m.teams[s].data.name), side(s).length ? h('ol.shots', side(s).map(q => h('li', h('span', q.m + "'"), h('b', q.p.name), h('span', q.out === 'goal' ? 'Goal' : q.out === 'saved' ? 'Saved' : q.out === 'blocked' ? 'Blocked' : 'Off target'), h('i', q.xg.toFixed(2))))) : h('p.empty', 'No shots yet.')))));
}
const EV = { goal: 'Goal', yellow: 'Yellow card', red: 'Red card', sub: 'Substitution', injury: 'Injury' };
export const timeline = m => (m.log.length ? h('ol.events', m.log.map(e => h('li', { class: `${e.type} s${e.side}` }, h('span.min', when(e)), h('i.ev', { class: e.type }), h('span', h('b', e.type === 'sub' ? `${e.name} for ${e.out}` : e.name), h('small', e.type === 'goal' ? (e.own ? 'Own goal' : e.pen ? 'Penalty' : e.assist ? `Assist: ${e.assist}` : 'Goal') : EV[e.type]))))) : h('p.empty', 'Nothing to report yet.'));

export const matchScreens = {
  pause(ui) {
    const g = ui.game, m = g.match, spec = g.spec, item = (t, f, key) => h('button.hitem', { 'data-nav': '', 'data-key': key || t, onclick: f }, h('b', t));
    const el = h('div.page.scrim.pausep', { style: clubVars({ kit: (g.controller?.team || g.mine || m.teams[0]).kit }) }, h('div.hleft', h('h1', 'Paused'), g.pauseNote ? h('p.warn', g.pauseNote) : null, h('nav.hnav', { 'aria-label': 'Pause menu' }, item('Resume', () => g.resume(), 'resume'), g.mine ? item('Team management', () => ui.open('team')) : null, item('Match facts', () => ui.open('stats')), item('Difficulty', () => ui.open('difficulty')), item('Controls', () => ui.open('controls')), item('Settings', () => ui.open('settings')),
      spec.career ? null : item('Restart match', async () => { if (await ui.ask({ title: 'Restart the match?', text: 'The score goes back to nil–nil.', yes: 'Restart' })) g.startMatch(spec); }),
      item(spec.career ? 'Simulate the rest' : 'Leave match', async () => { if (spec.career) { if (await ui.ask({ title: 'Simulate the rest?', text: 'The computer plays out the remaining minutes from the current score.', yes: 'Simulate' })) g.simulateRest(); } else if (await ui.ask({ title: 'Leave the match?', text: 'This result will not be counted.', yes: 'Leave', danger: true })) g.toTitle(); }))),
    h('aside.hright.wide', scoreHead(m, spec.title), g.controller && spec.lock ? g.talk(m) : null, timeline(m)));
    return { el, onBack: () => g.resume(), actions: [{ key: 'start', fn: () => g.resume() }] };
  },

  team(ui, args, st) {
    const g = ui.game, m = g.match, t = g.mine, tab = st.tab || 'lineup', bySlot = t.active.slice().sort((a, b) => a.index - b.index), short = p => ({ id: p.id, name: p.name, number: p.data.number, ovr: p.data.ovr, pos: p.data.pos, alt: p.data.alt, fit: p.fitness });
    const men = bySlot.map(p => ({ id: p.id, name: p.name, pos: p.slot.pos, role: p.role?.id })); let body;
    if (tab === 'lineup') {
      const out = id => t.subQueue.find(s => s.outId === id), inn = id => t.subQueue.find(s => s.inId === id), left = t.subsLeft - t.subQueue.length;
      body = board(ui, st, {
        club: t.data, kit: t.data.kits.indexOf(t.kit), slots: bySlot.map(p => p.slot), xi: bySlot.map(p => ({ ...short(p), mark: out(p.id) ? 'Off' : p.injury ? 'Hurt' : p.yellow ? 'Booked' : p.id === t.captain ? 'C' : '' })), bench: t.bench.map(d => ({ id: d.id, name: d.last, number: d.number, ovr: d.ovr, pos: d.pos, alt: d.alt, fit: d.fitness ?? 1, mark: inn(d.id) ? 'Coming on' : '' })),
        hint: `${plural(left, 'substitution')} left. Pick a player, then pick who to swap with.`,
        onSwap: (a, b) => {
          const pa = bySlot.find(p => p.id === a), pb = bySlot.find(p => p.id === b), da = t.bench.find(d => d.id === a), db = t.bench.find(d => d.id === b);
          if (pa && pb) { if (pa.isGK || pb.isGK) return 'The goalkeeper stays in goal.'; [pa.slot, pb.slot] = [pb.slot, pa.slot]; return `${pa.name} and ${pb.name} change places.`; }
          const p = pa || pb, d = da || db; if (!p || !d) return 'Both of those are on the bench.'; const q = out(p.id) || inn(d.id); if (q) { t.subQueue.splice(t.subQueue.indexOf(q), 1); return 'That substitution is cancelled.'; }
          if ((d.pos === 'GK') !== p.isGK) return 'Swap a goalkeeper for a goalkeeper.'; return m.queueSub(t, p.id, d.id) ? `${d.last} will replace ${p.name} at the next stoppage.` : left <= 0 ? 'No substitutions left.' : 'That change is not possible.';
        },
      });
    } else if (tab === 'tactics') body = tacticsForm(ui, { formation: t.formation, T: t.tactics, onFormation: f => { m.reshape(t, f); }, onChange: () => { t.base = { ...t.tactics }; } });
    else if (tab === 'roles') body = rolesForm(ui, men, (p, id) => { const q = t.active.find(x => x.id === p.id); q.role = g.roleById(q.slot.pos, id); ui.refresh(); });
    else body = takersForm(ui, men.filter(p => p.pos !== 'GK'), { captain: t.captain, ...t.takers }, (k, v) => { if (k === 'captain') t.captain = v || t.captain; else t.takers[k] = v; });
    return ui.page({ title: 'Team management', cls: 'solid', club: { kit: t.kit }, tabs: [['lineup', 'Line-up'], ['tactics', 'Tactics'], ['roles', 'Roles'], ['takers', 'Set pieces']], tab, onTab: x => { st.tab = x; st.sel = null; st.msg = ''; ui.refresh(); }, body, actions: [{ label: 'Done', primary: true, fn: () => ui.back() }] });
  },

  stats(ui, args, st) {
    const m = ui.game.match, tab = st.tab || 'sum';
    return ui.page({ title: 'Match facts', cls: 'solid', tabs: [['sum', 'Summary'], ['players', 'Players'], ['shots', 'Shots'], ['events', 'Timeline']], tab, onTab: x => { st.tab = x; ui.refresh(); }, body: tab === 'sum' ? [scoreHead(m, ui.game.spec?.title), statRows(m)] : tab === 'players' ? playerTable(ui, m, st) : tab === 'shots' ? shotMap(m) : timeline(m), actions: [{ label: 'Done', primary: true, fn: () => ui.back() }] });
  },

  half(ui) {
    const g = ui.game, m = g.match, [title, go] = { 2: ['Half time', 'Start second half'], 3: ['Level after 90 minutes', 'Start extra time'], 4: ['Extra time, half time', 'Start second period'], 5: ['Penalties to decide it', 'Start the shoot-out'] }[m.next] || ['Half time', 'Carry on'];
    return ui.page({ title, cls: 'scrim report', noBack: true, onBack: () => {}, body: h('div.reportcols', h('div', scoreHead(m, g.spec?.title), g.talk?.(m) || null, statRows(m)), h('div', h('h2.sec', 'What happened'), timeline(m))), actions: [g.mine ? { label: 'Team management', key: 'x', fn: () => ui.open('team') } : null, { label: 'Match facts', key: 'y', fn: () => ui.open('stats') }, { label: go, key: 'start', primary: true, first: '', fn: () => g.nextHalf() }] });
  },

  full(ui) {
    const g = ui.game, m = g.match, best = bestOf(m), p = best.p, list = t => allPlayers(t).filter(played).map(q => [q, rating(q, m)]).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const w = m.winner, title = m.pens ? `${m.teams[w].data.name} win on penalties` : m.half > 2 ? 'After extra time' : 'Full time';
    const acts = g.spec.career ? [{ label: 'Continue', key: 'start', primary: true, first: '', fn: () => g.finishMatch() }] : [{ label: 'Main menu', quiet: true, fn: () => g.toTitle() }, { label: 'New fixture', key: 'x', fn: () => g.toTitle('kickoff') }, { label: 'Rematch', key: 'start', primary: true, first: '', fn: () => g.startMatch(g.spec) }];
    return ui.page({ title, cls: 'scrim report', noBack: true, onBack: () => {}, body: h('div.reportcols', h('div', scoreHead(m, g.spec?.title), g.adaptNote ? h('p.warn', g.adaptNote) : null, statRows(m)), h('div', h('div.motm', { style: clubVars({ kit: p.team.kit }) }, h('small', 'Player of the match'), h('b', full(p)), h('span', `${p.team.data.name}. ${summary(p)}.`), matchRating(best.r)), h('div.two', m.teams.map(t => h('div', h('h2.sec', t.data.short || t.data.name), h('ol.rated', list(t).map(([q, r]) => h('li', h('span', q.name), matchRating(r))))))))), actions: [{ label: 'Match facts', key: 'y', fn: () => ui.open('stats') }, ...acts] });
  },
};
