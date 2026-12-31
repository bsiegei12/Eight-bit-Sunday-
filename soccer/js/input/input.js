// input.js - keyboard, mouse, gamepad and touch, all reduced to the same intent for the match and the same few
// commands for the menus. Every match button can be rebound for keyboard and gamepad.
import { store } from '../core/store.js';
import { BUTTONS } from '../sim/controller.js';
import { Pads, XBOX, PLAYSTATION, padName, isSony } from './pads.js';

export const MATCH_BUTTONS = [
  { id: 'pass', att: 'Pass', def: 'Contain (hold)' },
  { id: 'shoot', att: 'Shoot (hold for power)', def: 'Standing tackle' },
  { id: 'lob', att: 'Lob or cross', def: 'Slide tackle' },
  { id: 'through', att: 'Through ball', def: 'Keeper rush (hold)' },
  { id: 'mod', att: 'Finesse modifier', def: 'Team-mate press (hold)' },
  { id: 'switch', att: 'Send a runner (tap)', def: 'Switch player' },
  { id: 'sprint', att: 'Sprint', def: 'Sprint' },
  { id: 'shield', att: 'Shield / slow dribble', def: 'Jockey' },
  { id: 'skill', att: 'Skill move + direction', def: '' },
  { id: 'attack', att: 'More attacking', def: 'More attacking' },
  { id: 'defend', att: 'More defensive', def: 'More defensive' },
  { id: 'pause', att: 'Pause', def: 'Pause' },
  { id: 'camera', att: 'Change camera', def: 'Change camera' },
];
export const DEFAULT_KEYS = {
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  pass: ['KeyJ'], shoot: ['KeyK'], lob: ['KeyL'], through: ['KeyI'], mod: ['KeyE'], switch: ['KeyQ'], sprint: ['ShiftLeft', 'ShiftRight'], shield: ['Space'], skill: ['KeyF'],
  attack: ['BracketRight'], defend: ['BracketLeft'], pause: ['Escape', 'KeyP'], camera: ['KeyC'],
};
export const DEFAULT_PAD = { pass: 0, shoot: 1, lob: 2, through: 3, switch: 4, mod: 5, shield: 6, sprint: 7, camera: 8, pause: 9 };
/** Ready-made gamepad layouts. "Classic" is ours; "Alternate" puts shooting on the left face button and lobs on the right one. */
export const PAD_PRESETS = {
  classic: { name: 'Classic', map: DEFAULT_PAD },
  alternate: { name: 'Alternate', map: { ...DEFAULT_PAD, shoot: 2, lob: 1 } },
  shoulder: { name: 'Sprint on the right bumper', map: { ...DEFAULT_PAD, sprint: 5, mod: 7 } },
};
const EDGE = ['pause', 'camera', 'attack', 'defend'];

export function keyName(code) {
  if (!code) return 'None';
  const map = { ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Left Alt', AltRight: 'Right Alt', Escape: 'Esc', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Semicolon: ';', Quote: '\'', Comma: ',', Period: '.', Slash: '/', Backslash: '\\', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`', Enter: 'Enter', Backspace: 'Backspace', CapsLock: 'Caps Lock' };
  return map[code] || code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
}

export class Input {
  constructor(canvas, touchRoot) {
    this.canvas = canvas; this.keys = new Set(); this.hit = new Set(); this.rel = new Set(); this.pads = new Pads();
    this.mouse = { x: 0, y: 0, moved: false, down: {} };
    this.device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard'; this.menuDevice = this.device === 'touch' ? 'touch' : 'mouse';
    this.was = new Array(17).fill(false); this.padFlick = false; this.menuHeld = {}; this.onMenu = null; this.onDevice = null; this.capture = null; this.inMatch = false; this.wants = [];
    this.touch = new TouchPad(touchRoot, this);
    addEventListener('keydown', e => this.keydown(e)); addEventListener('keyup', e => { if (this.keys.delete(e.code)) this.rel.add(e.code); });
    addEventListener('blur', () => this.releaseAll()); document.addEventListener('visibilitychange', () => document.hidden && this.releaseAll());
    canvas.addEventListener('mousemove', e => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.moved = true; });
    const btn = ['pass', 'through', 'shoot'];
    canvas.addEventListener('mousedown', e => { if (!this.inMatch || this.device === 'touch') return; e.preventDefault(); this.setDevice('keyboard'); this.mouse.x = e.clientX; this.mouse.y = e.clientY; const b = btn[e.button]; if (b) { this.mouse.down[b] = true; this.hit.add('m:' + b); } });
    addEventListener('mouseup', e => { const b = btn[e.button]; if (b && this.mouse.down[b]) { this.mouse.down[b] = false; this.rel.add('m:' + b); } });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('pointerdown', e => this.menuDev(e.pointerType === 'touch' ? 'touch' : 'mouse'), true); addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) this.menuDev('mouse'); }, true);
    addEventListener('gamepadconnected', e => this.onDevice?.('connected', padName(e.gamepad.id), e.gamepad));
    addEventListener('gamepaddisconnected', e => { const mine = this.device === 'pad' && (!this.pads.active || this.pads.active.index === e.gamepad.index); this.pads.info.delete(e.gamepad.index); this.onDevice?.('disconnected', padName(e.gamepad.id), e.gamepad, mine); if (mine) this.setDevice('keyboard'); });
  }
  get bind() { return { ...DEFAULT_KEYS, ...store.data.keys }; }
  get padBind() { return { ...DEFAULT_PAD, ...store.data.pad }; }
  get isPS() { return isSony(this.pads.active?.id || this.lastPad); }
  pad() { const s = this.pads.poll(); if (s) this.lastPad = s.id; return s; }
  releaseAll() { for (const k of this.keys) this.rel.add(k); this.keys.clear(); this.mouse.down = {}; this.touch.release(); this.menuFresh = true; }
  setDevice(d) { if (this.device !== d) { this.device = d; this.onDevice?.('change', d); } }
  /** What the menus are being driven with: decides whether focus or hover is highlighted, and which prompts show. */
  menuDev(d) { if (this.menuDevice === d) return; this.menuDevice = d; this.onMenuDevice?.(d); }

  // ------------------------------------------------------------------ names

  /** The name of a button on whatever the player is currently holding. */
  label(id, device = this.device) {
    if (device === 'pad') return this.padLabel(id);
    if (device === 'touch') return { pass: 'Pass', shoot: 'Shoot', lob: 'Lob', through: 'Through', sprint: 'Sprint', switch: 'Run / Switch', skill: 'Skill', mod: 'Curl', shield: 'Shield' }[id] || id;
    return keyName(this.bind[id]?.[0]);
  }
  padLabel(id) { const n = this.padBind[id]; return n === undefined ? (id === 'skill' ? 'Right stick' : id === 'attack' && store.settings.dpad === 'tactics' ? 'D-pad right' : id === 'defend' && store.settings.dpad === 'tactics' ? 'D-pad left' : 'None') : this.padButton(n); }
  padButton(n) { return (this.isPS ? PLAYSTATION : XBOX)[n] || `Button ${n}`; }

  // ------------------------------------------------------------------ keyboard

  keydown(e) {
    if (this.capture) { e.preventDefault(); const c = this.capture; if (e.repeat) return; if (c.kind === 'key') { this.capture = null; c.done(e.code === 'Escape' ? null : e.code); } else if (e.code === 'Escape') { this.capture = null; c.done(null); } return; }
    const typing = e.target?.matches?.('input:not([type=range]), textarea, select');
    if (typing && e.code !== 'Escape') { if (['ArrowDown', 'ArrowUp'].includes(e.code) && !e.target.matches('select')) { e.preventDefault(); this.menuDev('keys'); this.onMenu?.(e.code === 'ArrowDown' ? 'down' : 'up'); } return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const known = Object.values(this.bind).some(l => l.includes(e.code));
    if (this.inMatch && (known || e.code === 'Tab' || e.code === 'Enter')) e.preventDefault();
    if (!e.repeat) { this.keys.add(e.code); this.hit.add(e.code); if (known && this.inMatch) this.setDevice('keyboard'); }
    if (this.inMatch) return;
    const cmd = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Escape: 'back', Backspace: 'back', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', KeyQ: 'prev', KeyE: 'next', PageUp: 'prev', PageDown: 'next', KeyX: 'x', KeyZ: 'y' }[e.code];
    if (e.code === 'Enter' || e.code === 'Space') { this.menuDev('keys'); if (!e.repeat) { e.preventDefault(); this.setDevice('keyboard'); this.onMenu?.('ok'); } else e.preventDefault(); return; }
    if (e.code === 'Tab') this.menuDev('keys');
    if (cmd) { e.preventDefault(); if (e.repeat && !'up down left right'.includes(cmd)) return; this.menuDev('keys'); this.setDevice('keyboard'); this.onMenu?.(cmd); }
  }

  // ------------------------------------------------------------------ menus with a gamepad

  /** Repeatable direction commands from the gamepad. */
  pollMenu(dt) {
    const g = this.pad(); if (!g) return; const T = store.settings.trigger, b = i => g.b[i] > (i === 6 || i === 7 ? T : 0.5);
    const keep = () => { for (let i = 0; i < 17; i++) this.was[i] = b(i); };
    if (this.sampler) { this.sampler(g); keep(); return; }
    if (this.capture?.kind === 'pad') { for (let i = 0; i < 17; i++) if (b(i) && !this.was[i]) { const c = this.capture; this.capture = null; keep(); this.menuFresh = true; c.done(i); return; } keep(); return; }
    const ax = g.lx, ay = g.ly, v = Math.abs(ay) >= Math.abs(ax);
    const now = { up: b(12) || (v && ay > 0.5), down: b(13) || (v && ay < -0.5), left: b(14) || (!v && ax < -0.5), right: b(15) || (!v && ax > 0.5), ok: b(0), back: b(1), x: b(2), y: b(3), prev: b(4), next: b(5), start: b(9) };
    if (this.menuFresh) { this.menuFresh = false; for (const k of Object.keys(now)) this.menuHeld[k] = now[k] ? -1 : 0; }          // the button that opened the menu is still down
    for (const k of Object.keys(now)) {
      const h = this.menuHeld[k] || 0;
      if (!now[k]) { this.menuHeld[k] = 0; continue; }
      if (!h) { this.setDevice('pad'); this.menuDev('pad'); this.menuHeld[k] = 0.0001; this.onMenu?.(k); }
      else if (h > 0) { this.menuHeld[k] = h + dt; if (h > 0.36 && 'up down left right'.includes(k)) { this.menuHeld[k] = 0.27; this.onMenu?.(k); } }
    }
    if (Math.abs(g.ry) > 0.25) this.onScroll?.(-g.ry * dt * 1500);
    keep();
  }
  /** Call when a match (re)starts so that a held menu button does not count as a pass. */
  flush() { this.hit.clear(); this.rel.clear(); this.wants.length = 0; const g = this.pad(); if (g) { this.was = g.b.map(v => v > 0.35); this.block = [...this.was]; } this.touch.release(); }

  // ------------------------------------------------------------------ match

  /** Fill the controller's intent for this frame. `view` maps screen directions and the cursor onto the pitch. Returns one-off wishes: pause, camera, attack, defend. */
  poll(intent, view) {
    const bind = this.bind, down = {}, hit = {}, rel = {}, S = store.settings, wants = this.wants;
    let x = 0, y = 0, analog = 0, skill = null, flick = null, usedMouse = false;
    const kd = id => bind[id]?.some(c => this.keys.has(c)), press = id => bind[id]?.some(c => this.hit.has(c));
    x += (kd('right') ? 1 : 0) - (kd('left') ? 1 : 0); y += (kd('up') ? 1 : 0) - (kd('down') ? 1 : 0);
    if (!x && !y) for (const [id, dx, dy] of [['right', 1, 0], ['left', -1, 0], ['up', 0, 1], ['down', 0, -1]]) if (press(id)) { x += dx; y += dy; }               // a tap shorter than one frame still counts
    for (const b of BUTTONS) {
      if (kd(b)) down[b] = true; if (press(b)) hit[b] = true; if (bind[b]?.some(c => this.rel.has(c)) && !kd(b)) rel[b] = true;
      if (this.mouse.down[b]) { down[b] = true; usedMouse = true; } if (this.hit.has('m:' + b)) hit[b] = true; if (this.rel.has('m:' + b)) { rel[b] = true; usedMouse = true; }
    }
    if (press('skill')) skill = { x: 0, z: 0, stick: true };
    for (const id of EDGE) if (press(id)) wants.push(id);
    const g = this.pad();
    if (g) {
      const P = this.padBind, was = this.was, b = i => g.b[i] > (i === 6 || i === 7 ? S.trigger : 0.35);
      if (this.block) { let any = false; this.block.forEach((v, i) => { if (v && b(i)) any = true; else this.block[i] = false; }); if (!any) this.block = null; }
      const live = i => b(i) && !this.block?.[i], tactics = S.dpad === 'tactics';
      if (g.lm > 0) { x = g.lx; y = g.ly; analog = g.lm; this.setDevice('pad'); }
      else if (!tactics && (b(12) || b(13) || b(14) || b(15))) { x = (b(15) ? 1 : 0) - (b(14) ? 1 : 0); y = (b(12) ? 1 : 0) - (b(13) ? 1 : 0); this.setDevice('pad'); }
      if (tactics) { if (live(15) && !was[15]) wants.push('attack'); if (live(14) && !was[14]) wants.push('defend'); }
      for (const id of BUTTONS) { const i = P[id]; if (i === undefined) continue; const d = live(i); if (d) { down[id] = true; this.setDevice('pad'); } if (d && !was[i]) hit[id] = true; if (!d && was[i] && !down[id]) rel[id] = true; }
      if (g.rm > 0.62 && !this.padFlick) { this.padFlick = true; const w = view.toWorld(g.rx / g.rm, g.ry / g.rm); skill = w; flick = w; this.setDevice('pad'); } else if (g.rm < 0.3) this.padFlick = false;
      for (const id of [...EDGE, 'skill']) { const i = P[id]; if (i !== undefined && live(i) && !was[i]) { if (id === 'skill') skill = { x: 0, z: 0, stick: true }; else wants.push(id); } }
      for (let i = 0; i < 17; i++) was[i] = live(i);
    }
    const T = this.touch;
    if (T.active) {
      if (T.mag > 0.12) { x = T.x; y = T.y; analog = T.mag; if (S.autoSprint && T.mag > 0.93) down.sprint = true; }
      for (const id of BUTTONS) { if (T.down[id]) down[id] = true; if (T.hit[id]) hit[id] = true; if (T.rel[id]) rel[id] = true; }
      if (T.hit.skill) skill = { x: 0, z: 0, stick: true };
      T.hit = {}; T.rel = {};
    }
    if (S.sprintToggle) { if (hit.sprint) this.sprintOn = !this.sprintOn; if (Math.hypot(x, y) < 0.1) this.sprintOn = false; down.sprint = !!this.sprintOn; }
    this.hit.clear(); this.rel.clear();
    const l = Math.hypot(x, y), w = l > 0.05 ? view.toWorld(x / l, y / l) : { x: 0, z: 0 };
    intent.mx = w.x; intent.mz = w.z; intent.mag = analog || Math.min(1, l); intent.sprint = !!down.sprint; intent.down = down;
    Object.assign(intent.hit, hit); Object.assign(intent.rel, rel);
    if (skill) intent.skill = skill.stick ? (l > 0.2 ? w : { x: 0, z: 0 }) : skill;
    if (flick) intent.flick = flick;
    intent.aim = usedMouse && S.mouseAim ? view.cursorOnPitch(this.mouse.x, this.mouse.y) : null;
    this.look = g && g.rm > 0 ? { x: g.rx, y: g.ry } : null;
    return wants.splice(0);
  }

  rumble(strong, weak, ms) { if (!store.settings.vibration) return; if (this.device === 'pad') this.pads.active?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak })?.catch?.(() => {}); else if (this.device === 'touch') navigator.vibrate?.(Math.min(60, ms * strong)); }

  // ------------------------------------------------------------------ rebinding

  /** Give `id` a new key. Whatever used it before takes the old key, so nothing is ever left without one. Returns the name of the action it swapped with. */
  setKey(id, code) {
    const all = JSON.parse(JSON.stringify(this.bind)), old = all[id][0]; let swapped = null;
    for (const k of Object.keys(all)) if (k !== id && all[k].includes(code)) { swapped = k; all[k] = all[k].filter(c => c !== code); if (!all[k].length) all[k] = [old]; }
    all[id] = [code, ...all[id].slice(1).filter(c => c !== code)]; store.data.keys = all; store.save(); return swapped;
  }
  setPad(id, n) { const all = { ...this.padBind }, old = all[id]; let swapped = null; for (const k of Object.keys(all)) if (k !== id && all[k] === n) { swapped = k; if (old === undefined) delete all[k]; else all[k] = old; } all[id] = n; store.data.pad = all; store.save(); return swapped; }
}

/** On-screen stick and buttons. The stick appears wherever the thumb lands. */
class TouchPad {
  constructor(root, input) {
    this.root = root; this.input = input; this.active = false; this.x = this.y = this.mag = 0; this.down = {}; this.hit = {}; this.rel = {}; this.id = null;
    root.innerHTML = `<div class="t-zone"></div><div class="t-stick" hidden><i></i></div>
      <button class="t-btn t-pass" data-b="pass" tabindex="-1"></button><button class="t-btn t-shoot" data-b="shoot" tabindex="-1"></button><button class="t-btn t-lob" data-b="lob" tabindex="-1"></button><button class="t-btn t-through" data-b="through" tabindex="-1"></button>
      <button class="t-btn t-small t-sprint" data-b="sprint" tabindex="-1">Sprint</button><button class="t-btn t-small t-switch" data-b="switch" tabindex="-1"></button><button class="t-btn t-small t-mod" data-b="mod" tabindex="-1"></button><button class="t-btn t-small t-skill" data-b="skill" tabindex="-1">Skill</button>`;
    this.stick = root.querySelector('.t-stick'); this.knob = this.stick.firstElementChild;
    const zone = root.querySelector('.t-zone');
    zone.addEventListener('pointerdown', e => { if (this.id !== null) return; e.preventDefault(); this.id = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch { /* already gone */ } this.ox = e.clientX; this.oy = e.clientY; this.stick.hidden = false; this.stick.style.left = e.clientX + 'px'; this.stick.style.top = e.clientY + 'px'; this.move(e); input.setDevice('touch'); });
    zone.addEventListener('pointermove', e => { if (e.pointerId === this.id) this.move(e); });
    const end = e => { if (e.pointerId === this.id) { this.id = null; this.x = this.y = this.mag = 0; this.stick.hidden = true; } };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(n, end);
    for (const b of root.querySelectorAll('.t-btn')) {
      const k = b.dataset.b;
      b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* already gone */ } this.down[k] = true; this.hit[k] = true; b.classList.add('on'); input.setDevice('touch'); });
      const up = () => { if (this.down[k]) { this.down[k] = false; this.rel[k] = true; } b.classList.remove('on'); };
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, up); b.addEventListener('contextmenu', e => e.preventDefault());
    }
    this.mode('att');
  }
  mode(m) {
    if (this.m === m) return; this.m = m;
    const L = m === 'att' ? { pass: 'Pass', shoot: 'Shoot', lob: 'Lob', through: 'Through', switch: 'Run', mod: 'Curl' } : m === 'gk' ? { pass: 'Roll', shoot: 'Kick', lob: 'Kick', through: 'Throw', switch: 'Run', mod: 'Curl' } : { pass: 'Contain', shoot: 'Tackle', lob: 'Slide', through: 'Rush', switch: 'Switch', mod: 'Press' };
    for (const [k, v] of Object.entries(L)) this.root.querySelector(`[data-b=${k}]`).textContent = v;
    this.root.querySelector('[data-b=skill]').hidden = m === 'def';
  }
  move(e) { const R = 56 * (store.settings.touchSize || 1), dx = e.clientX - this.ox, dy = e.clientY - this.oy, l = Math.hypot(dx, dy); if (l > R * 1.35) { const k = (l - R * 1.35) / l; this.ox += dx * k; this.oy += dy * k; this.stick.style.left = this.ox + 'px'; this.stick.style.top = this.oy + 'px'; } const m = Math.min(1, l / R); this.x = l ? dx / l * m : 0; this.y = l ? -dy / l * m : 0; this.mag = m; this.knob.style.transform = `translate(${dx / (l || 1) * Math.min(l, R)}px, ${dy / (l || 1) * Math.min(l, R)}px)`; }
  release() { this.down = {}; this.hit = {}; this.rel = {}; this.x = this.y = this.mag = 0; this.id = null; this.stick.hidden = true; for (const b of this.root.querySelectorAll('.on')) b.classList.remove('on'); }
}
