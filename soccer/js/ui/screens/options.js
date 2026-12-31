// options.js - settings, the control layout for every device, and the controller test and calibration screen.
import { h, cyc } from '../dom.js';
import { stepper, toggle, slider, group } from '../parts.js';
import { store, DEFAULTS } from '../../core/store.js';
import { MATCH_BUTTONS, PAD_PRESETS, keyName } from '../../input/input.js';
import { padName, isSony } from '../../input/pads.js';
import { CAMERAS } from '../../render/cameras.js';

const pc = v => `${Math.round(v * 100)}%`;

/** A generic controller, drawn so that every part can light up while it is pressed. */
function padArt(sony) {
  const c = (n, x, y, r = 11) => `<circle data-n="${n}" cx="${x}" cy="${y}" r="${r}"/>`, box = (n, x, y, w, he, r = 5) => `<rect data-n="${n}" x="${x}" y="${y}" width="${w}" height="${he}" rx="${r}"/>`;
  const L = sony ? { ls: [135, 128], rs: [225, 128], dp: [92, 84] } : { ls: [92, 84], rs: [222, 128], dp: [134, 128] }, f = [268, 84], [dx, dy] = L.dp;
  const t = h('div.padart', { html: `<svg viewBox="0 0 360 214" role="img" aria-label="Controller"><path class="shell" d="M96 36C62 36 46 58 36 104 27 146 20 196 48 202c24 5 34-34 60-38h144c26 4 36 43 60 38 28-6 21-56 12-98-10-46-26-68-60-68-16 0-22 6-36 6h-96c-14 0-20-6-36-6z"/>
    ${box(6, 70, 6, 46, 14)}${box(4, 64, 23, 58, 9, 4)}${box(7, 244, 6, 46, 14)}${box(5, 238, 23, 58, 9, 4)}${box(8, 150, 62, 20, 9, 4)}${box(9, 190, 62, 20, 9, 4)}
    ${c(0, f[0], f[1] + 21)}${c(1, f[0] + 21, f[1])}${c(2, f[0] - 21, f[1])}${c(3, f[0], f[1] - 21)}
    ${box(12, dx - 7, dy - 23, 14, 16, 3)}${box(13, dx - 7, dy + 7, 14, 16, 3)}${box(14, dx - 23, dy - 7, 16, 14, 3)}${box(15, dx + 7, dy - 7, 16, 14, 3)}
    <circle class="well" cx="${L.ls[0]}" cy="${L.ls[1]}" r="22"/><circle class="well" cx="${L.rs[0]}" cy="${L.rs[1]}" r="22"/>${c(10, ...L.ls, 14)}${c(11, ...L.rs, 14)}
    ${(sony ? ['✕', '○', '□', '△'] : ['A', 'B', 'X', 'Y']).map((s, i) => `<text x="${f[0] + [0, 21, -21, 0][i]}" y="${f[1] + [21, 0, 0, -21][i] + 4}">${s}</text>`).join('')}</svg>` });
  const q = Object.fromEntries([...t.querySelectorAll('[data-n]')].map(e => [e.dataset.n, e]));
  t.paint = s => { for (const [n, e] of Object.entries(q)) e.classList.toggle('on', s.b[n] > 0.4); q[10].setAttribute('transform', `translate(${s.lx * 9} ${-s.ly * 9})`); q[11].setAttribute('transform', `translate(${s.rx * 9} ${-s.ry * 9})`); }; return t;
}
/** One stick, live: where it is, the dead zone inside and the reach outside. */
function stickPlot(label) {
  const t = h('figure.plot', { html: '<svg viewBox="-55 -55 110 110" aria-hidden="true"><circle class="rim" r="50"/><circle class="outer" r="48"/><circle class="dead" r="8"/><path class="arc"/><path class="ax" d="M-50 0h100M0-50v100"/><circle class="raw" r="4"/><circle class="dot" r="5"/></svg>' }, h('figcaption', label)), s = t.querySelector.bind(t);
  t.paint = (rx, ry, x, y, dead, outer) => { s('.raw').setAttribute('cx', rx * 50); s('.raw').setAttribute('cy', ry * 50); s('.dot').setAttribute('cx', x * 50); s('.dot').setAttribute('cy', -y * 50); s('.dead').setAttribute('r', dead * 50); s('.outer').setAttribute('r', outer * 50); };
  t.arcs = r => { s('.arc').setAttribute('d', r.map((v, i) => { if (!v) return ''; const a = i / 16 * Math.PI * 2 - Math.PI, b = a + Math.PI / 8.4; return `M${Math.cos(a) * 52} ${Math.sin(a) * 52}A52 52 0 0 1 ${Math.cos(b) * 52} ${Math.sin(b) * 52}`; }).join('')); }; return t;
}

export const optionScreens = {
  settings(ui, args, st) {
    const S = store.settings, g = ui.game, tab = st.tab || 'view', set = (k, full) => v => { S[k] = v; g.applySettings(full); };
    const tg = (label, k, note) => toggle({ label, note, value: S[k] !== false, onChange: set(k) }), vol = (label, k, note) => slider({ label, note, min: 0, max: 1, step: 0.05, value: S[k], format: pc, onChange: set(k) });
    const body = {
      view: () => [group('Camera', stepper(ui, { label: 'Match camera', options: CAMERAS.map(c => [c.id, c.name, c.hint]), value: S.camera, onChange: set('camera') }), vol('Zoom', 'zoom'), tg('Goal replays', 'replays'), tg('Close-ups when play stops', 'closeups')),
        group('Graphics', stepper(ui, { label: 'Quality', note: 'Automatic steps down by itself when the match stutters.', options: [['auto', 'Automatic'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], value: S.quality, onChange: set('quality', true) })),
        group('On screen', tg('Radar', 'radar'), tg('Control reminders', 'keyHints'), tg('Commentary captions', 'captions'))],
      sound: () => [group(null, vol('Overall volume', 'master'), vol('Crowd', 'crowd'), vol('Effects', 'effects'), window.speechSynthesis ? toggle({ label: 'Spoken commentary', note: "Uses your device's own voice.", value: S.voice, onChange: v => { S.voice = v; g.applySettings(); if (v) g.audio.say('Good afternoon, and welcome to the match.', true); else g.audio.hush(); } }) : null)],
      play: () => [group('Assistance', tg('Assisted passing', 'passAssist', 'Passes look for the team-mate you are aiming at. Off means every pass goes exactly where you point.'), tg('Automatic switching', 'autoSwitch', 'Hands you a better-placed defender when yours is out of the play.')),
        group('Feel', toggle({ label: 'Sprint is a switch', note: 'Press once to start sprinting instead of holding the button.', value: S.sprintToggle, onChange: set('sprintToggle') }), tg('Aim with the mouse', 'mouseAim', 'Mouse clicks pass and shoot at the cursor.'), tg('Sprint at full stick on touch screens', 'autoSprint'), tg('Vibration', 'vibration')),
        group(null, h('button.row.go', { 'data-nav': '', onclick: () => ui.open('difficulty') }, h('span.lb', 'Difficulty and gameplay sliders'), h('i.chev')), h('button.row.go', { 'data-nav': '', onclick: () => ui.open('controls') }, h('span.lb', 'Controls and controller setup'), h('i.chev')))],
      data: () => [group('Saved on this device', h('button.row.go', { 'data-nav': '', onclick: async () => { if (await ui.ask({ title: 'Put every setting back?', text: 'Camera, sound, graphics and assistance return to their defaults. Your controls, results and careers stay.', yes: 'Restore settings' })) { Object.assign(S, JSON.parse(JSON.stringify(DEFAULTS.settings))); g.applySettings(true); ui.refresh(); ui.toast('Settings restored'); } } }, h('span.lb', 'Restore default settings')),
        h('button.row.go', { 'data-nav': '', onclick: async () => { if (await ui.ask({ title: 'Clear your match record?', text: 'Wins, losses and recent results from single matches are removed.', yes: 'Clear record', danger: true })) { store.data.record = JSON.parse(JSON.stringify(DEFAULTS.record)); store.save(); ui.toast('Record cleared'); } } }, h('span.lb', 'Clear match record')), h('button.row.go', { 'data-nav': '', onclick: () => ui.open('edits') }, h('span.lb', 'Your player edits', h('small', 'Ratings you have changed: load, save or undo them')), h('i.chev')), ...[['manager', 'Manager careers'], ['player', 'Player careers'], ['cup', 'Tournaments']].map(([mode, label]) => h('button.row.go', { 'data-nav': '', onclick: () => { if (g.desk.C) { ui.toast('Leave the open career first.'); return; } ui.open('careers', { mode }); } }, h('span.lb', label, h('small', 'Rename, delete, save as a file')), h('i.chev')))), group('About the data', h('button.row.go', { 'data-nav': '', onclick: () => { ui.open('database'); ui.top.state.tab = 'about'; ui.render(); } }, h('span.lb', 'Sources, dates and licences'), h('i.chev')))],
    };
    return ui.page({ title: 'Settings', cls: 'solid narrow', tabs: [['view', 'Picture'], ['sound', 'Sound'], ['play', 'Gameplay'], ['data', 'Data']], tab, onTab: t => { st.tab = t; ui.refresh(); }, body: body[tab](), actions: [{ label: 'Done', primary: true, fn: () => { store.save(); ui.back(); } }] });
  },

  controls(ui, args, st) {
    const I = ui.game.input, S = store.settings, tab = st.tab || args.tab || (I.device === 'pad' ? 'pad' : I.menuDevice === 'touch' ? 'touch' : 'keys'), live = [], conn = I.pads.list()[0], save = k => v => { S[k] = v; store.save(); };
    const bindRow = (id, name, att, def, kind) => {
      const b = h('button.bind', { 'data-nav': '', 'data-key': `b-${id}`, 'aria-label': `Change ${att}` }, h('kbd', name));
      b.onclick = () => { if (I.capture) return; b.classList.add('wait'); b.firstChild.textContent = kind === 'key' ? 'Press a key' : 'Press a button'; I.capture = { kind, done: v => { b.classList.remove('wait'); if (v !== null) { const sw = kind === 'key' ? I.setKey(id, v) : I.setPad(id, v); ui.toast(sw ? `Swapped with "${MATCH_BUTTONS.find(q => q.id === sw)?.att || sw}"` : 'Saved'); } ui.refresh(); } }; clearTimeout(st.cap); st.cap = setTimeout(() => { if (I.capture && b.isConnected && b.classList.contains('wait')) { I.capture = null; ui.refresh(); } }, 8000); };
      const row = h('div.bindrow', b, h('span', att), h('span', def)); if (kind === 'key') live.push(() => row.classList.toggle('lit', I.bind[id].some(c => I.keys.has(c)))); else live.push(() => row.classList.toggle('lit', I.pads.active && I.pads.state.b[I.padBind[id]] > 0.4)); return row;
    };
    const head = kind => h('div.bindrow.head', h('span', kind), h('span', 'With the ball'), h('span', 'Without the ball'));
    const k = id => h('kbd', I.label(id)), actions = [{ label: 'Done', primary: true, fn: () => { store.save(); ui.back(); } }]; let body;
    if (tab === 'keys') {
      body = [h('p.lead', 'Pick a control to change it. A key that is already in use swaps places, so nothing is left without one.'), h('div.binds', head('Key'), [['up', 'Move up'], ['down', 'Move down'], ['left', 'Move left'], ['right', 'Move right']].map(([id, n]) => bindRow(id, I.bind[id].map(keyName).join(' / '), n, n, 'key')), MATCH_BUTTONS.map(b => bindRow(b.id, I.bind[b.id].map(keyName).join(' / '), b.att, b.def, 'key'))),
        h('p.lead', 'Mouse: left button passes, right button shoots, middle button plays a through ball, all toward the cursor. Hold a button for more power.')];
      actions.unshift({ label: 'Restore defaults', key: 'x', fn: () => { store.data.keys = null; store.save(); ui.refresh(); ui.toast('Keyboard controls restored'); } });
    } else if (tab === 'pad') {
      const cur = Object.entries(PAD_PRESETS).find(([, p]) => JSON.stringify(Object.entries(p.map).sort()) === JSON.stringify(Object.entries(I.padBind).sort()))?.[0] || 'own';
      body = [h('p.lead', conn ? `${padName(conn.id)} connected.` : 'No controller found yet. Connect one and press any button on it.'),
        group(null, stepper(ui, { label: 'Layout', options: [...Object.entries(PAD_PRESETS).map(([id, p]) => [id, p.name]), ...(cur === 'own' ? [['own', 'Your own']] : [])], value: cur, onChange: v => { if (PAD_PRESETS[v]) { store.data.pad = { ...PAD_PRESETS[v].map }; store.save(); ui.refresh(); } } }), stepper(ui, { label: 'D-pad', options: [['move', 'Moves the player'], ['tactics', 'Left and right change mentality']], value: S.dpad, onChange: v => { save('dpad')(v); ui.refresh(); } })),
        h('div.binds', head('Button'), h('div.bindrow.fixed', h('kbd', 'Left stick'), h('span', 'Move and aim'), h('span', 'Move')), h('div.bindrow.fixed', h('kbd', 'Right stick'), h('span', 'Skill moves'), h('span', 'Switch to the player in that direction')), MATCH_BUTTONS.map(b => bindRow(b.id, I.padLabel(b.id), b.att, b.def, 'pad')))];
      actions.unshift({ label: 'Restore defaults', key: 'x', fn: () => { store.data.pad = null; S.dpad = 'move'; store.save(); ui.refresh(); ui.toast('Controller layout restored'); } });
    } else if (tab === 'test') {
      const L = stickPlot('Left stick'), R = stickPlot('Right stick'), art = padArt(isSony(conn?.id)), said = h('p.said', { role: 'status' }), who = h('p.lead'), rate = h('p.rate');
      live.push(() => {
        const s = I.pads.active ? I.pads.state : null; who.textContent = s ? `${padName(s.id)}${store.data.pads?.[s.id] ? ', calibrated' : ''}` : 'No controller found yet. Connect one and press any button on it.'; if (!s) return;
        L.paint(s.raw[0], s.raw[1], s.lx, s.ly, S.deadL, S.outer); R.paint(s.raw[2], s.raw[3], s.rx, s.ry, S.deadR, S.outer); art.paint(s);
        const on = s.b.map((v, i) => (v > 0.4 ? I.padButton(i) : null)).filter(Boolean); said.textContent = on.length ? on.join(', ') : 'Press buttons and move the sticks: they light up here.'; rate.textContent = `Left ${pc(s.lm)}  Right ${pc(s.rm)}  ${I.padButton(6)} ${pc(s.b[6])}  ${I.padButton(7)} ${pc(s.b[7])}`;
      });
      body = [who, h('div.padlab', L, art, R), said, rate,
        group('Sensitivity', ...[['Left stick dead zone', 'deadL', 'Raise this if the player walks without you touching the stick.'], ['Right stick dead zone', 'deadR', 'Raise this if skill moves fire by themselves.']].map(([label, key, note]) => slider({ label, note, min: 0, max: 0.4, step: 0.01, value: S[key], format: pc, onChange: save(key) })), slider({ label: 'Full stick at', note: 'Lower this if you cannot reach full speed.', min: 0.6, max: 1, step: 0.01, value: S.outer, format: pc, onChange: save('outer') }), slider({ label: 'Trigger point', note: 'How far a trigger is pulled before it counts.', min: 0.05, max: 0.9, step: 0.05, value: S.trigger, format: pc, onChange: save('trigger') })),
        group('Setup', h('button.row.go', { 'data-nav': '', 'data-key': 'cal', disabled: !conn, onclick: () => calibrate(ui, L, R) }, h('span.lb', 'Calibrate the sticks', h('small', 'Finds the centre, any drift, and how far each stick reaches. Takes ten seconds.')), h('i.chev')),
          h('button.row.go', { 'data-nav': '', 'data-key': 'map', disabled: !conn, onclick: () => mapAll(ui) }, h('span.lb', 'Teach it every button', h('small', 'For controllers whose buttons come out wrong. You press each one when asked.')), h('i.chev')),
          h('button.row.go', { 'data-nav': '', 'data-key': 'forget', disabled: !conn || !store.data.pads?.[conn.id], onclick: () => { I.pads.forget(conn.id); ui.refresh(); ui.toast('Calibration removed'); } }, h('span.lb', 'Forget this calibration')))];
      actions.unshift({ label: 'Default sensitivity', fn: () => { for (const q of ['deadL', 'deadR', 'outer', 'trigger']) S[q] = DEFAULTS.settings[q]; store.save(); ui.refresh(); } });
    } else if (tab === 'touch') {
      body = [group(null, slider({ label: 'Button size', min: 0.75, max: 1.4, step: 0.05, value: S.touchSize, format: pc, onChange: v => { save('touchSize')(v); ui.game.syncTouch(); } }), toggle({ label: 'Left-handed', note: 'Buttons on the left, stick on the right.', value: S.touchLeft, onChange: v => { save('touchLeft')(v); ui.game.syncTouch(); } }), toggle({ label: 'Sprint at full stick', value: S.autoSprint, onChange: save('autoSprint') })),
        h('ul.tips', ['Put a thumb anywhere on the stick half of the screen. Push it to the edge to sprint.', 'The buttons change with the situation: Pass, Shoot, Lob and Through with the ball; Contain, Tackle, Slide and Rush without it.', 'Hold a button for more power, then let go.', 'Hold Curl and press Shoot for a finesse shot.', 'Skill performs a move in the direction of the stick.', 'Hold your phone sideways for the best view.'].map(t => h('li', t)))];
    } else {
      body = h('div.howto', [['Passing', [['Hold ', k('pass'), ' for a firmer pass, tap it for a short one. The first-time ball works too: press before the ball arrives.'], [k('through'), ' plays the ball into space for a runner. With ', k('switch'), ' held it is lofted.'], [k('lob'), ' switches play. From wide areas it becomes a cross; more power looks for the far post.'], ['Tap ', k('switch'), ' with the ball to send a team-mate on a run.']]],
        ['Shooting', [['Hold ', k('shoot'), ' and let go. Around two thirds of the bar is a firm shot; the red end goes over.'], ['Finesse: hold ', k('mod'), ' and shoot. It curls inside the far post.'], ['Power: hold ', k('shield'), ' and shoot. It needs time and space.'], ['Chip: hold ', k('switch'), ' and shoot when the keeper comes out.']]],
        ['Dribbling', [['Sprint only into space: the ball runs further ahead of you.'], ['Hold ', k('shield'), ' to keep your body between the ball and your marker.'], [k('skill'), ' with a direction beats a man who commits too early.']]],
        ['Defending', [['Hold ', k('pass'), ' to stay goal-side of the man with the ball. On the easier levels this also wins the ball.'], ['Press ', k('shoot'), ' to tackle when the dribbler takes a heavy touch. ', k('lob'), ' slides, which is a risk in your own box.'], [k('switch'), ' takes over a better-placed player.'], ['Hold ', k('through'), ' to bring your goalkeeper out, ', k('mod'), ' to send a team-mate to press.']]],
        ['Set pieces', [['Penalties: hold ', k('shoot'), ' for height, hold a direction for the corner, let go.'], ['Facing one: hold a direction to dive that way, or ', k('pass'), ' to stay in the middle.']]]].map(([t, l]) => h('section', h('h2', t), h('ul.tips', l.map(x => h('li', x))))));
    }
    const p = ui.page({ title: 'Controls', cls: 'solid', tabs: [['keys', 'Keyboard'], ['pad', 'Controller'], ['test', 'Test and calibrate'], ['touch', 'Touch'], ['help', 'How to play']], tab, onTab: t => { I.capture = null; st.tab = t; ui.refresh(); }, body, actions });
    p.frame = () => { const now = I.pads.list().length > 0; if (now !== !!conn && !I.capture && !ui.modals.length) { ui.refresh(); return; } for (const f of live) f(); }; p.onBack = () => { I.capture = null; store.save(); if (ui.stack.length > 1) { ui.stack.pop(); ui.render(); } }; return p;
  },
};

/** Three short steps: hands off, full circles, done. */
function calibrate(ui) {
  const I = ui.game.input, P = I.pads, L = stickPlot('Left stick'), R = stickPlot('Right stick'), title = h('h2'), text = h('p'), acts = h('div.acts'); let stage = 0, t = 0, rest = null, range = null, res = null, last = performance.now(), idle = 0;
  const m = ui.modal(() => h('div.askbox', title, text, h('div.padlab.small', L, R), acts), { cancel: true, cls: 'calbox' }); m.onClose = () => { I.sampler = null; I.menuFresh = true; };
  const say = (a, b) => { title.textContent = a; text.textContent = b; }, go = n => { stage = n; t = 0; idle = 0;
    if (n === 0) { rest = P.restSampler(P.active); say('Let go of both sticks', 'Put the controller down or hold it without touching the sticks.'); }
    if (n === 1) { range = P.rangeSampler(P.active.id); say('Turn both sticks in full circles', 'Push each stick to its edge and go all the way round, slowly, twice.'); }
    if (n === 2) { const r = range.done(); store.settings.deadL = res.dead[0]; store.settings.deadR = Math.max(res.dead[1], 0.12); store.save(); say('Calibrated', `Drift: left ${pc(res.off[0])}, right ${pc(res.off[1])}. Dead zones are now ${pc(store.settings.deadL)} and ${pc(store.settings.deadR)}.${r.some(v => v < 0.9) ? ' One stick does not reach its full range; that is now corrected.' : ''}`); I.sampler = null; I.menuFresh = true; acts.append(h('button.btn.primary', { 'data-nav': '', onclick: () => { m.close(); ui.refresh(); } }, 'Done')); acts.firstChild.focus(); } };
  if (!P.active) { m.close(); return; } go(0);
  I.sampler = s => {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; t += dt; L.paint(s.raw[0], s.raw[1], s.lx, s.ly, store.settings.deadL, 1); R.paint(s.raw[2], s.raw[3], s.rx, s.ry, store.settings.deadR, 1);
    if (stage === 0 && t > 0.5) { rest.add(s.pad); if (t > 1.8) { res = rest.done(); if (res.ok) go(1); else { say('A stick was being held', 'Let go of both sticks and we will try again.'); setTimeout(() => stage === 0 && go(0), 1200); stage = -1; } } }
    else if (stage === -1) { if (t > 1.3) go(0); }
    else if (stage === 1) { range.add(s.pad); L.arcs(range.reach[0]); R.arcs(range.reach[1]); const c = range.covered(); idle = c.every(v => v >= 0.95) ? idle + dt : 0; if ((idle > 0.6 && t > 3) || (t > 3 && s.b.some(v => v > 0.5)) || t > 25) go(2); }
  };
}
/** Walk through every control on the controller and remember what it sends. */
function mapAll(ui) {
  const I = ui.game.input, P = I.pads; if (!P.active) return; const M = P.mapper(P.active), title = h('h2'), text = h('p'), bar = h('div.prog', h('i')); let at = -1, t = 0, last = performance.now();
  const m = ui.modal(() => h('div.askbox', h('p.small', 'Teach it every button'), title, text, bar), { cancel: true, cls: 'calbox' }); m.onClose = () => { I.sampler = null; I.menuFresh = true; };
  I.sampler = s => {
    const now = performance.now(); t += Math.min(0.1, (now - last) / 1000); last = now; M.add(s.pad); if (M.i !== at) { at = M.i; t = 0; } const step = M.step;
    if (!step) { M.done(); I.sampler = null; m.close(); ui.refresh(); ui.toast('Every button is set up'); return; }
    title.textContent = step.stick ? `Push the ${step.name.toLowerCase()}` : `Press ${step.name}`; text.textContent = M.waiting ? 'Let go of everything first.' : `If it does not have one, wait: skipping in ${Math.max(0, Math.ceil(9 - t))}.`; bar.firstChild.style.width = `${at / M.steps.length * 100}%`; if (t > 9) M.skip();
  };
}
