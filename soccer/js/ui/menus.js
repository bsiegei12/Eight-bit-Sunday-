// menus.js - title, kick-off setup, pause, team sheet, settings, controls and match reports.
// Every control works with mouse, touch, keyboard and gamepad through one focus system.
import { esc, h, drawKit, crestCanvas, BOARD_SVG, boardPos } from './draw.js';
import { inkOn } from './hud.js';
import { rating, allPlayers, bestOf } from './ratings.js';
import { store, DEFAULTS } from '../core/store.js';
import { MATCH_BUTTONS, DEFAULT_KEYS, DEFAULT_PAD, keyName } from '../input/input.js';
import { TEAMS, teamById, bestAwayKit, kitsClash } from '../data/teams.js';
import { FORMATION_NAMES, familiarity } from '../data/formations.js';
import { LEVELS as DIFFICULTY } from '../sim/difficulty.js';
import { CAMERAS } from '../render/cameras.js';
import { TIMES } from '../render/stadium.js';
import { clamp } from '../core/math.js';

const cyc = (list, cur, d) => list[(list.indexOf(cur) + d + list.length * 4) % list.length];
const PLAY = { possession: 'Patient passing side', press: 'High pressing side', direct: 'Direct, early balls forward', counter: 'Sits deep and breaks fast', balanced: 'Balanced side' };

export class Menus {
  constructor(root, game) { this.root = root; this.game = game; this.stack = []; this.cur = null; game.input.onMenu = c => this.command(c); root.addEventListener('focusin', e => { if (e.target !== this.last) { this.last = e.target; } }); }
  get open() { return !!this.cur; }

  show(name, args = {}, push = false) {
    if (push && this.cur) this.stack.push({ ...this.cur, focus: [...this.focusables()].indexOf(document.activeElement) }); else if (!push) this.stack.length = 0;
    this.render(name, args);
  }
  render(name, args, focus = -1) {
    this.root.replaceChildren(); this.cur = { name, args };
    const el = this[name](args); this.root.append(el); this.el = el;
    const f = this.focusables(); (f[focus] || el.querySelector('[data-first]') || f[0])?.focus({ preventScroll: true });
  }
  redraw() { const f = this.focusables().indexOf(document.activeElement), y = this.el.querySelector('.sheet').scrollTop; this.render(this.cur.name, this.cur.args, f); this.el.querySelector('.sheet').scrollTop = y; }
  back() { const s = this.stack.pop(); if (s) this.render(s.name, s.args, s.focus); else this.cur?.args.onBack?.(); this.game.audio.ui('back'); }
  hide() { this.root.replaceChildren(); this.cur = null; this.stack.length = 0; document.activeElement?.blur?.(); }

  // ------------------------------------------------------------------ focus and navigation

  focusables() { return this.el ? [...this.el.querySelectorAll('[data-nav]')].filter(e => e.offsetParent !== null && !e.disabled) : []; }
  command(c) {
    if (!this.cur || this.game.input.capture) return;
    const f = this.focusables(), a = document.activeElement;
    if (c === 'back') { this.back(); return; }
    if (c === 'start') { if (this.cur.name === 'pause') this.game.resume(); else a?.click?.(); return; }
    if (!f.includes(a)) { f[0]?.focus(); return; }
    if (c === 'ok') { a.click(); return; }
    if (c === 'prev' || c === 'next') { const t = [...this.el.querySelectorAll('[role=tab]')]; if (t.length) { const i = t.findIndex(x => x.getAttribute('aria-selected') === 'true'); t[(i + (c === 'next' ? 1 : -1) + t.length) % t.length].click(); } return; }
    if ((c === 'left' || c === 'right') && a.step) { a.step(c === 'left' ? -1 : 1); this.game.audio.ui('move'); return; }
    const r = a.getBoundingClientRect(), x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2; let best = null, bs = 1e9;
    for (const e of f) {
      if (e === a) continue; const q = e.getBoundingClientRect(), dx = clamp(x, q.left, q.right) - x, dy = clamp(y, q.top, q.bottom) - y, cx = (q.left + q.right) / 2 - x, cy = (q.top + q.bottom) / 2 - y;
      const [main, side] = c === 'up' ? [-cy, dx] : c === 'down' ? [cy, dx] : c === 'left' ? [-cx, dy] : [cx, dy]; if (main < 4) continue;
      const s = main + Math.abs(side) * 2.6; if (s < bs) { bs = s; best = e; }
    }
    if (best) { best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); this.game.audio.ui('move'); }
  }

  // ------------------------------------------------------------------ building blocks

  btn(text, fn, cls = 'btn') { const b = h(`<button class="${cls}" data-nav>${esc(text)}</button>`); b.addEventListener('click', () => { this.game.audio.unlock(); this.game.audio.ui('ok'); fn(b); }); return b; }
  /** A row whose value steps left and right. get() returns the text, step(d) changes it. */
  stepper(label, get, step, note = '') {
    const r = h(`<div class="row" data-nav tabindex="0" role="group" aria-label="${esc(label)}"><span>${esc(label)}${note ? `<small>${esc(note)}</small>` : ''}</span><div class="step"><button tabindex="-1" aria-label="Previous">‹</button><b></b><button tabindex="-1" aria-label="Next">›</button></div></div>`), v = r.querySelector('b');
    const paint = () => { v.textContent = get(); }; r.step = d => { step(d); paint(); }; paint(); r.paint = paint;
    const [p, n] = r.querySelectorAll('button'); p.onclick = e => { e.stopPropagation(); this.game.audio.unlock(); r.step(-1); }; n.onclick = e => { e.stopPropagation(); this.game.audio.unlock(); r.step(1); };
    r.addEventListener('click', e => { if (e.detail === 0) r.step(1); }); return r;
  }
  toggle(label, key, note) { const S = store.settings; return this.stepper(label, () => (S[key] !== false ? 'On' : 'Off'), () => { S[key] = S[key] === false; this.game.applySettings(); }, note); }
  slider(label, key, note) { const S = store.settings; return this.stepper(label, () => `${Math.round(S[key] * 100)}%`, d => { S[key] = clamp(Math.round(S[key] * 10 + d) / 10, 0, 1); this.game.applySettings(); }, note); }

  // ------------------------------------------------------------------ title

  title() {
    const R = store.data.record;
    const el = h(`<div class="screen title"><div class="sheet"><div><h1>Sunday <em>Eleven</em></h1><p class="lede">Eleven a side, twenty-four clubs, one match at a time.</p></div><nav class="menu"></nav><div class="tally num">${R.played ? `<span><b>${R.played}</b>played</span><span><b>${R.won}</b>won</span><span><b>${R.drawn}</b>drawn</span><span><b>${R.lost}</b>lost</span>` : ''}</div></div></div>`), n = el.querySelector('.menu');
    n.append(this.btn('Kick off', () => this.show('setup', { onBack: () => this.show('title') }), 'link'), this.btn('Controls', () => this.show('controls', {}, true), 'link'), this.btn('Settings', () => this.show('settings', {}, true), 'link'));
    return el;
  }

  // ------------------------------------------------------------------ kick-off setup

  setup() {
    const s = store.setup, el = h(`<div class="screen setup"><div class="sheet"><header><h2>Kick off</h2><p class="note">Left and right change a value.</p></header><div class="versus"><section class="club" data-s="home"></section><section class="options"></section><section class="club" data-s="away"></section></div></div></div>`);
    const club = side => {
      const c = el.querySelector(`[data-s=${side}]`), other = side === 'home' ? 'away' : 'home', kitKey = side + 'Kit', yours = s.side === (side === 'home' ? 0 : 1);
      const paint = () => {
        const t = teamById(s[side]);
        c.innerHTML = `${s.side === (side === 'home' ? 0 : 1) ? '<div class="you">Your team</div>' : ''}<div class="plate" data-nav tabindex="0" role="group" aria-label="${side} team"><button tabindex="-1" aria-label="Previous team">‹</button><div class="name">${esc(t.name)}</div><button tabindex="-1" aria-label="Next team">›</button></div><canvas role="img" aria-label="${esc(t.name)} kit"></canvas><div class="kit"></div><div class="ratings num"><div><b>${t.rating.att}</b>Attack</div><div><b>${t.rating.mid}</b>Midfield</div><div><b>${t.rating.def}</b>Defence</div></div><p class="style">${esc(t.formation)}. ${esc(PLAY[t.style])}.</p>`;
        drawKit(c.querySelector('canvas'), t, s[kitKey]);
        const plate = c.querySelector('.plate'), change = d => { let i = TEAMS.indexOf(teamById(s[side])); do i = (i + d + TEAMS.length) % TEAMS.length; while (TEAMS[i].id === s[other]); s[side] = TEAMS[i].id; if (side === 'home') s.homeKit = 0; s.awayKit = bestAwayKit(teamById(s.home), s.homeKit, teamById(s.away)); store.save(); both(); el.querySelector(`[data-s=${side}] .plate`).focus(); };
        plate.step = change; const [p, n] = plate.querySelectorAll('button'); p.onclick = () => change(-1); n.onclick = () => change(1);
        c.querySelector('.kit').append(this.stepper('Strip', () => ['Home', 'Away', 'Third'][s[kitKey]], d => { s[kitKey] = (s[kitKey] + d + 3) % 3; store.save(); drawKit(c.querySelector('canvas'), t, s[kitKey]); warn(); }));
      };
      return paint;
    };
    const paints = { home: club('home'), away: club('away') }, both = () => { paints.home(); paints.away(); ground?.paint(); warn(); };
    const O = el.querySelector('.options'), clashNote = h('<p class="note" role="status"></p>');
    const warn = () => { clashNote.textContent = kitsClash(teamById(s.home).kits[s.homeKit], teamById(s.away).kits[s.awayKit]) ? 'These two strips look alike. Change one to tell the sides apart.' : ''; };
    const save = f => d => { f(d); store.save(); };
    const homes = ['home', ...TEAMS.map(t => t.id)], ground = this.stepper('Stadium', () => (s.stadium === 'home' ? teamById(s.home) : teamById(s.stadium)).stadium, save(d => { s.stadium = cyc(homes, s.stadium, d); if (s.stadium === s.home) s.stadium = cyc(homes, s.stadium, d); }));
    O.append(
      this.stepper('You play as', () => (s.side === 0 ? 'Home side' : s.side === 1 ? 'Away side' : 'Watch only'), save(d => { s.side = cyc([0, 1, -1], s.side, d); both(); })),
      this.stepper('Difficulty', () => DIFFICULTY.find(d => d.id === s.difficulty).name, save(d => { s.difficulty = cyc(DIFFICULTY.map(x => x.id), s.difficulty, d); })),
      this.stepper('Half length', () => `${s.halfMinutes} min`, save(d => { s.halfMinutes = cyc([2, 3, 4, 5, 6, 8, 10], s.halfMinutes, d); })),
      ground, this.stepper('Kick-off time', () => TIMES[s.time].name, save(d => { s.time = cyc(Object.keys(TIMES), s.time, d); })), clashNote);
    const go = this.btn('Kick off', () => this.game.startMatch({ ...s }), 'btn big'); go.dataset.first = '1';
    O.append(go, this.btn('Random fixture', () => { const p = TEAMS.slice().sort(() => Math.random() - 0.5); s.home = p[0].id; s.away = p[1].id; s.homeKit = 0; s.awayKit = bestAwayKit(p[0], 0, p[1]); s.stadium = 'home'; s.time = cyc(Object.keys(TIMES), 'day', Math.floor(Math.random() * 3)); store.save(); this.redraw(); }, 'btn plain'), this.btn('Back', () => this.back(), 'btn plain'));
    both(); return el;
  }

  // ------------------------------------------------------------------ pause

  pause() {
    const g = this.game, m = g.match, el = h(`<div class="screen panel pause"><div class="sheet"><div><h2>Paused</h2><p class="note num">${esc(m.teams[0].data.name)} ${m.teams[0].goals} – ${m.teams[1].goals} ${esc(m.teams[1].data.name)}</p></div><nav class="menu"></nav></div></div>`), n = el.querySelector('nav'), L = (t, f) => n.append(this.btn(t, f, 'link'));
    L('Resume', () => g.resume()); if (g.controller) L('Team sheet', () => this.show('team', {}, true));
    L('Match stats', () => this.show('stats', {}, true)); L('Controls', () => this.show('controls', {}, true)); L('Settings', () => this.show('settings', {}, true));
    L('Restart match', () => this.show('confirm', { text: 'Restart the match?', detail: 'The score goes back to nil-nil.', yes: 'Restart', act: () => g.startMatch(g.lastSetup) }, true)); L('Leave match', () => this.show('confirm', { text: 'Leave the match?', detail: 'This result will not be counted.', yes: 'Leave', act: () => g.toTitle() }, true));
    this.cur.args.onBack = () => g.resume(); return el;
  }
  confirm({ text, detail, yes, act }) { const el = h(`<div class="screen panel"><div class="sheet"><div><h2>${esc(text)}</h2><p class="note">${esc(detail)}</p></div><div class="actions"></div></div></div>`); el.querySelector('.actions').append(this.btn(yes, act), this.btn('Cancel', () => this.back(), 'btn plain')); return el; }

  // ------------------------------------------------------------------ team sheet

  team() {
    const g = this.game, m = g.match, t = g.controller.team, T = t.tactics; let sel = null;
    const el = h(`<div class="screen panel team"><div class="sheet wide"><div class="cols"><div><div class="board">${BOARD_SVG}</div><p class="note help" role="status" style="margin-top:8px"></p></div><div><h2>Team sheet</h2><div class="ctl2"></div><h3 style="margin:16px 0 8px">Bench</h3><div class="benchlist"></div><div class="actions" style="margin-top:16px"></div></div></div></div></div>`);
    const board = el.querySelector('.board'), bench = el.querySelector('.benchlist'), help = el.querySelector('.help');
    const paint = () => {
      const at = document.activeElement?.dataset?.id;
      board.querySelectorAll('.chip').forEach(c => c.remove()); bench.replaceChildren();
      for (const p of t.active) {
        const q = boardPos(p.slot), out = t.subQueue.find(s => s.outId === p.id), fam = familiarity(p.data.pos, p.slot.pos);
        const c = h(`<button class="chip${sel === p ? ' sel' : ''}${out ? ' off' : ''}" data-nav data-id="${p.id}" style="left:${q.left}%;top:${q.top}%"><i style="background:${t.kit.a};color:${inkOn(t.kit.a)}">${p.data.number}</i><span>${esc(p.name)}</span><span style="opacity:.8${fam < 0.85 ? ';color:#ffb199' : ''}">${p.slot.pos} ${p.data.ovr}</span><em><u style="width:${Math.round(p.fitness * 100)}%"></u></em></button>`);
        c.onclick = () => { if (sel && sel !== p) { if (sel.isGK || p.isGK) help.textContent = 'The goalkeeper stays in goal.'; else { [sel.slot, p.slot] = [p.slot, sel.slot]; help.textContent = `${sel.name} and ${p.name} swap places.`; } sel = null; } else { sel = sel === p ? null : p; help.textContent = sel ? `${p.name} (${p.data.pos}) selected. Pick a substitute, or another player to swap places.` : ''; } paint(); };
        board.append(c);
      }
      for (const d of t.bench) {
        const q = t.subQueue.find(s => s.inId === d.id), b = h(`<button class="bench${q ? ' in' : ''}" data-nav data-id="${d.id}"><b>${d.pos}</b><span>${esc(d.last)}</span><span class="num">${d.ovr}</span></button>`);
        b.onclick = () => {
          if (q) { t.subQueue.splice(t.subQueue.indexOf(q), 1); help.textContent = `${d.last} sits back down.`; }
          else if (!sel) help.textContent = 'Pick the player coming off first.';
          else if ((d.pos === 'GK') !== sel.isGK) help.textContent = 'Swap a goalkeeper for a goalkeeper.';
          else if (m.queueSub(t, sel.id, d.id)) { help.textContent = `${d.last} replaces ${sel.name} at the next stoppage.`; sel = null; } else help.textContent = 'That change is not possible.';
          paint();
        }; bench.append(b);
      }
      if (!help.textContent) help.textContent = `${t.subsLeft - t.subQueue.length} substitutions left. Pick a player to swap or replace.`;
      if (at) el.querySelector(`[data-id="${at}"]`)?.focus({ preventScroll: true });
    };
    const five = (label, key, names, lo = 0, hi = 1) => { const n = names.length - 1, idx = () => clamp(Math.round((T[key] - lo) / (hi - lo) * n), 0, n); return this.stepper(label, () => names[idx()], d => { T[key] = lo + clamp(idx() + d, 0, n) / n * (hi - lo); }); };
    el.querySelector('.ctl2').append(
      this.stepper('Formation', () => t.formation, d => { m.reshape(t, cyc(FORMATION_NAMES, t.formation, d)); sel = null; paint(); }),
      five('Mentality', 'mentality', ['All-out defence', 'Defensive', 'Balanced', 'Attacking', 'All-out attack'], -1, 1), five('Pressing', 'press', ['Stand off', 'Low', 'Medium', 'High', 'Relentless']),
      five('Defensive line', 'line', ['Very deep', 'Deep', 'Normal', 'High', 'Very high']), five('Width', 'width', ['Narrow', 'Tight', 'Normal', 'Wide', 'Very wide']), five('Tempo', 'tempo', ['Patient', 'Measured', 'Normal', 'Quick', 'Direct']));
    el.querySelector('.actions').append(this.btn('Done', () => this.back()));
    paint(); return el;
  }

  // ------------------------------------------------------------------ settings and controls

  settings() {
    const S = store.settings, g = this.game, el = h('<div class="screen panel"><div class="sheet"><h2>Settings</h2><div class="body"></div><div class="actions"></div></div></div>'), B = el.querySelector('.body'), group = (t, ...r) => { const d = h(`<div class="group"><h3>${t}</h3></div>`); d.append(...r); B.append(d); };
    group('View', this.stepper('Match camera', () => CAMERAS.find(c => c.id === S.camera).name, d => { S.camera = cyc(CAMERAS.map(c => c.id), S.camera, d); g.applySettings(); }), this.slider('Zoom', 'zoom'), this.stepper('Graphics', () => ({ auto: 'Automatic', low: 'Low', medium: 'Medium', high: 'High' })[S.quality], d => { S.quality = cyc(['auto', 'low', 'medium', 'high'], S.quality, d); g.applySettings(true); }, 'Lower this if the match stutters.'), this.toggle('Radar', 'radar'), this.toggle('Control reminders', 'keyHints'), this.toggle('Goal replays', 'replays'));
    group('Sound', this.slider('Master', 'master'), this.slider('Crowd', 'crowd'), this.slider('Effects', 'effects'), this.toggle('Captions', 'captions'));
    if (window.speechSynthesis) B.lastElementChild.append(this.stepper('Spoken commentary', () => (S.voice ? 'On' : 'Off'), () => { S.voice = !S.voice; g.applySettings(); if (S.voice) g.audio.say('Good afternoon, and welcome to the match.', true); else g.audio.hush(); }, 'Uses your device\'s own voice.'));
    group('Assistance', this.toggle('Pass assistance', 'passAssist', 'Passes seek out a team-mate near your aim.'), this.toggle('Automatic switching', 'autoSwitch', 'Hands you a better-placed defender.'), this.toggle('Aim with the mouse', 'mouseAim', 'Mouse clicks pass and shoot at the cursor.'), this.toggle('Sprint at full stick (touch)', 'autoSprint'), this.toggle('Vibration', 'vibration'));
    el.querySelector('.actions').append(this.btn('Done', () => { store.save(); this.back(); }), this.btn('Restore defaults', () => { Object.assign(S, JSON.parse(JSON.stringify(DEFAULTS.settings))); delete S.keyHints; g.applySettings(true); this.redraw(); }, 'btn plain'));
    return el;
  }

  controls(args) {
    const I = this.game.input, tab = args.tab ||= I.device === 'pad' ? 'pad' : I.device === 'touch' ? 'touch' : 'keys';
    const el = h('<div class="screen panel"><div class="sheet wide"><h2>Controls</h2><div class="tabs" role="tablist"></div><div class="body"></div><div class="actions"></div></div></div>'), B = el.querySelector('.body');
    for (const [id, name] of [['keys', 'Keyboard and mouse'], ['pad', 'Gamepad'], ['touch', 'Touch'], ['tips', 'How to play']]) { const b = this.btn(name, () => { args.tab = id; this.redraw(); el.querySelector('[aria-selected=true]')?.focus(); }, ''); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', tab === id); if (tab === id) b.dataset.first = '1'; el.querySelector('.tabs').append(b); }
    if (tab === 'keys' || tab === 'pad') {
      const kb = tab === 'keys', t = h(`<table class="ctl"><thead><tr><th>${kb ? 'Key' : 'Button'}</th><th>With the ball</th><th>Without the ball</th></tr></thead><tbody></tbody></table>`), body = t.tBodies[0];
      const rows = [...(kb ? [['up', 'Move up'], ['down', 'Move down'], ['left', 'Move left'], ['right', 'Move right']].map(([id, n]) => ({ id, att: n, def: n })) : []), ...MATCH_BUTTONS.filter(b => kb || b.id !== 'skill')];
      for (const r of rows) {
        const tr = h('<table><tr><td></td><td></td><td></td></tr></table>').rows[0], name = () => (kb ? I.bind[r.id].map(keyName).join(' / ') : I.padLabel(r.id));
        const b = h(`<button class="bind" data-nav aria-label="Change ${esc(r.att)}">${esc(name())}</button>`);
        b.onclick = () => {
          if (I.capture) return; b.classList.add('wait'); b.textContent = kb ? 'Press a key' : 'Press a button';
          setTimeout(() => { I.capture = { kind: kb ? 'key' : 'pad', done: v => { b.classList.remove('wait'); if (v !== null) this.rebind(kb, r.id, v); this.redraw(); } }; }, 60);
        };
        tr.cells[0].append(b); tr.cells[1].textContent = r.att; tr.cells[2].textContent = r.def; body.append(tr);
      }
      B.append(t);
      B.append(h(kb ? '<p class="note" style="margin-top:10px">Mouse: left button passes, right button shoots, middle button plays a through ball, all toward the cursor. Hold a button for more power. Press Esc while changing a key to keep the old one.</p>'
        : `<p class="note" style="margin-top:10px">Left stick or d-pad moves. Flick the right stick for skill moves, or to pick a defender. ${I.pad() ? '' : 'No gamepad detected yet: connect one and press any button.'}</p>`));
      el.querySelector('.actions').append(this.btn('Restore defaults', () => { store.data[kb ? 'keys' : 'pad'] = null; store.save(); this.redraw(); }, 'btn plain'));
    } else if (tab === 'touch') B.append(h('<ul class="tips"><li>Put your left thumb anywhere on the left half to get a stick. Push it to the edge to sprint.</li><li>Buttons on the right change with the situation: Pass, Shoot, Lob and Through with the ball; Contain, Tackle, Slide and Rush without it.</li><li>Hold a button for more power, then let go.</li><li>Hold Curl and press Shoot for a finesse shot.</li><li>Skill performs a move in the direction of the stick.</li><li>Hold your phone sideways for the best view.</li></ul>'));
    else {
      const k = id => `<kbd>${esc(I.label(id))}</kbd>`;
      const tips = h(`<ul class="tips"><li>Hold ${k('pass')}, ${k('shoot')}, ${k('lob')} or ${k('through')} to charge, let go to play the ball. Around two thirds of the bar is a firm shot; the red end goes over.</li><li>Press a button before the ball arrives to hit it first time: a pass, a volley or a header.</li><li>Finesse shot: hold ${k('mod')} and shoot. It curls inside the far post.</li><li>Power shot: hold ${k('shield')} and shoot. It needs time and space.</li><li>Chip: hold ${k('switch')} and shoot when the keeper comes out.</li><li>Lofted through ball: hold ${k('switch')} and press ${k('through')}.</li><li>Tap ${k('switch')} with the ball to send a team-mate on a run.</li><li>From wide areas ${k('lob')} becomes a cross. More power looks for the far post.</li><li>Hold ${k('shield')} to keep your body between ball and marker.</li><li>Defending: hold ${k('pass')} to stay goal-side, and tackle with ${k('shoot')} when the ball leaves the dribbler's foot.</li><li>${k('lob')} slides in. Late or from behind means a foul, sometimes a card.</li><li>Set pieces: aim with the direction controls, then hold for power. At a penalty the direction you hold as you let go picks the corner.</li><li>Facing a penalty: hold a direction to choose the dive.</li><li>Sprinting drains the green bar, and fitness falls over the match. Use your five substitutions.</li></ul>`); if (I.device === 'touch') for (const li of [...tips.children]) if (li.textContent.includes(I.label('shield'))) li.remove();                // no shield button on touch
      B.append(tips);
    }
    el.querySelector('.actions').prepend(this.btn('Done', () => { store.save(); this.back(); })); return el;
  }
  rebind(kb, id, v) {
    if (kb) { const all = JSON.parse(JSON.stringify(this.game.input.bind)), old = all[id][0]; for (const k of Object.keys(all)) if (k !== id && all[k].includes(v)) { all[k] = all[k].filter(c => c !== v); if (!all[k].length) all[k] = [old]; } all[id] = [v, ...all[id].slice(1).filter(c => c !== v)]; store.data.keys = all; }
    else { const all = { ...this.game.input.padBind }, old = all[id]; for (const k of Object.keys(all)) if (k !== id && all[k] === v) all[k] = old; all[id] = v; store.data.pad = all; }
    store.save();
  }

  // ------------------------------------------------------------------ reports

  statRows(m) {
    const [a, b] = m.teams.map(t => t.stats), tot = a.possession + b.possession || 1, pc = (s) => (s.passes ? Math.round(s.passesOk / s.passes * 100) : 0), pa = Math.round(a.possession / tot * 100);
    const rows = [['Possession', pa, 100 - pa, '%'], ['Shots', a.shots, b.shots], ['On target', a.onTarget, b.onTarget], ['Expected goals', +a.xg.toFixed(1), +b.xg.toFixed(1)], ['Passes', a.passes, b.passes], ['Pass accuracy', pc(a), pc(b), '%'], ['Tackles won', a.tackles, b.tackles], ['Interceptions', a.interceptions, b.interceptions], ['Saves', a.saves, b.saves], ['Corners', a.corners, b.corners], ['Offsides', a.offsides, b.offsides], ['Fouls', a.fouls, b.fouls], ['Cards', a.yellow + a.red, b.yellow + b.red]];
    const c = m.teams.map(t => t.kit.a), show = v => (typeof v === 'number' && !Number.isInteger(v) ? v.toFixed(1) : v);
    return `<div class="num">${rows.map(([n, x, y, u = '']) => { const s = x + y || 1; return `<div class="stat"><b>${show(x)}${u}</b><div>${n}<div class="bar"><i style="width:${x / s * 100}%;background:${c[0]};box-shadow:inset 0 0 0 1px rgba(0,0,0,.3)"></i><i style="width:${y / s * 100}%;background:${c[1]};box-shadow:inset 0 0 0 1px rgba(0,0,0,.3)"></i></div></div><b>${show(y)}${u}</b></div>`; }).join('')}</div>`;
  }
  head(m) {
    const line = s => m.log.filter(e => e.side === s && (e.type === 'goal' || e.type === 'red')).map(e => `${esc(e.name)}${e.own ? ' (og)' : ''} ${e.m}${e.plus ? '+' + e.plus : ''}'${e.type === 'red' ? ' sent off' : ''}`).join('<br>');
    return `<div class="result"><div>${esc(m.teams[0].data.name)}</div><div class="score num">${m.teams[0].goals}–${m.teams[1].goals}</div><div>${esc(m.teams[1].data.name)}</div></div><div class="scorers num"><div>${line(0)}</div><div>${line(1)}</div></div>`;
  }
  stats() { const el = h(`<div class="screen report"><div class="sheet">${this.head(this.game.match)}${this.statRows(this.game.match)}<div class="actions"></div></div></div>`); el.querySelector('.actions').append(this.btn('Back', () => this.back())); return el; }
  half() {
    const g = this.game, el = h(`<div class="screen report"><div class="sheet"><h2>Half time</h2>${this.head(g.match)}${this.statRows(g.match)}<div class="actions"></div></div></div>`), A = el.querySelector('.actions');
    A.append(this.btn('Second half', () => g.secondHalf())); if (g.controller) A.append(this.btn('Team sheet', () => this.show('team', {}, true), 'btn plain')); this.cur.args.onBack = () => g.secondHalf(); return el;
  }
  full() {
    const g = this.game, m = g.match, best = bestOf(m), s = best.p.stats, did = best.p.isGK ? `${s.saves} saves` : [s.goals && `${s.goals} ${s.goals > 1 ? 'goals' : 'goal'}`, s.assists && `${s.assists} ${s.assists > 1 ? 'assists' : 'assist'}`, s.tackles + s.interceptions > 3 && `${s.tackles + s.interceptions} balls won`, `${s.passesOk} of ${s.passes} passes`].filter(Boolean).join(', ');
    const list = t => allPlayers(t).filter(p => p.stats.dist > 60).map(p => [p, rating(p, m)]).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([p, r]) => `<span>${esc(p.name)}</span><b>${r.toFixed(1)}</b>`).join('');
    const el = h(`<div class="screen report"><div class="sheet"><h2>Full time</h2>${this.head(m)}<div class="two">${this.statRows(m)}<div><div class="motm"><span class="note">Player of the match</span><strong>${esc(best.p.data.first)} ${esc(best.p.name)}</strong><span class="note">${esc(best.p.team.data.name)}. Rated ${best.r.toFixed(1)}. ${did}.</span></div>${m.teams.map(t => `<h3 style="margin-top:18px">${esc(t.data.short)}</h3><div class="rated num" style="margin-top:2px">${list(t)}</div>`).join('')}</div></div><div class="actions"></div></div></div>`), A = el.querySelector('.actions');
    A.append(this.btn('Rematch', () => g.startMatch(g.lastSetup)), this.btn('New fixture', () => g.toTitle('setup'), 'btn plain'), this.btn('Main menu', () => g.toTitle(), 'btn plain')); this.cur.args.onBack = () => g.toTitle(); return el;
  }
  message({ title, text, ok = 'Back to the menu', act }) { const el = h(`<div class="screen panel"><div class="sheet"><div><h2>${esc(title)}</h2><p class="note" style="margin-top:10px">${esc(text)}</p></div><div class="actions"></div></div></div>`); el.querySelector('.actions').append(this.btn(ok, act)); return el; }
}
export { crestCanvas, DEFAULT_KEYS, DEFAULT_PAD };
