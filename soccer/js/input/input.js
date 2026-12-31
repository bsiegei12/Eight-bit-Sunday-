// input.js - keyboard, mouse, gamepad and touch, all reduced to the same intent for the match and the same few
// commands for the menus. Every match button can be rebound for keyboard and gamepad.
import { store } from '../core/store.js';
import { BUTTONS } from '../sim/controller.js';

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
  { id: 'pause', att: 'Pause', def: 'Pause' },
  { id: 'camera', att: 'Change camera', def: 'Change camera' },
];
export const DEFAULT_KEYS = {
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  pass: ['KeyJ'], shoot: ['KeyK'], lob: ['KeyL'], through: ['KeyI'], mod: ['KeyE'], switch: ['KeyQ'], sprint: ['ShiftLeft', 'ShiftRight'], shield: ['Space'], skill: ['KeyF'], pause: ['Escape', 'KeyP'], camera: ['KeyC'],
};
export const DEFAULT_PAD = { pass: 0, shoot: 1, lob: 2, through: 3, switch: 4, mod: 5, shield: 6, sprint: 7, camera: 8, pause: 9 };
const XBOX = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right'];
const PLAYSTATION = ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right'];

export function keyName(code) {
  if (!code) return 'None';
  const map = { ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Left Alt', AltRight: 'Right Alt', Escape: 'Esc', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Semicolon: ';', Quote: '\'', Comma: ',', Period: '.', Slash: '/', Backquote: '`', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=' };
  return map[code] || code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
}

export class Input {
  constructor(canvas, touchRoot) {
    this.canvas = canvas; this.keys = new Set(); this.hit = new Set(); this.rel = new Set();
    this.mouse = { x: 0, y: 0, moved: false, down: {} }; this.mouseAct = {};
    this.device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard';
    this.padPrev = []; this.padFlick = false; this.menuHeld = {}; this.onMenu = null; this.onDevice = null; this.capture = null; this.inMatch = false;
    this.touch = new TouchPad(touchRoot, this);
    this.logical = {};
    addEventListener('keydown', e => this.keydown(e)); addEventListener('keyup', e => { if (this.keys.delete(e.code)) this.rel.add(e.code); });
    addEventListener('blur', () => this.releaseAll()); document.addEventListener('visibilitychange', () => document.hidden && this.releaseAll());
    canvas.addEventListener('mousemove', e => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.moved = true; });
    const btn = ['pass', 'through', 'shoot'];
    canvas.addEventListener('mousedown', e => { if (!this.inMatch || this.device === 'touch') return; e.preventDefault(); this.setDevice('keyboard'); this.mouse.x = e.clientX; this.mouse.y = e.clientY; const b = btn[e.button]; if (b) { this.mouse.down[b] = true; this.hit.add('m:' + b); } });
    addEventListener('mouseup', e => { const b = btn[e.button]; if (b && this.mouse.down[b]) { this.mouse.down[b] = false; this.rel.add('m:' + b); } });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('gamepadconnected', e => { this.onDevice?.('connected', e.gamepad); });
    addEventListener('gamepaddisconnected', e => { this.onDevice?.('disconnected', e.gamepad); if (this.device === 'pad') this.setDevice('keyboard'); });
  }
  get bind() { return { ...DEFAULT_KEYS, ...store.data.keys }; }
  get padBind() { return { ...DEFAULT_PAD, ...store.data.pad }; }
  releaseAll() { for (const k of this.keys) this.rel.add(k); this.keys.clear(); this.mouse.down = {}; this.touch.release(); this.logical = {}; this.menuFresh = true; }
  setDevice(d) { if (this.device !== d) { this.device = d; this.onDevice?.('change', d); } }

  /** The name of a button on whatever the player is currently holding. */
  label(id) {
    if (this.device === 'pad') { const n = this.padBind[id]; return n === undefined ? (id === 'skill' ? 'Right stick' : 'None') : (this.isPS ? PLAYSTATION : XBOX)[n] || `Button ${n}`; }
    if (this.device === 'touch') return { pass: 'Pass', shoot: 'Shoot', lob: 'Lob', through: 'Through', sprint: 'Sprint', switch: 'Run / Switch', skill: 'Skill', mod: 'Curl', shield: 'Shield' }[id] || id;
    return keyName(this.bind[id]?.[0]);
  }
  padLabel(id) { const n = this.padBind[id]; return n === undefined ? 'None' : (this.isPS ? PLAYSTATION : XBOX)[n] || `Button ${n}`; }

  keydown(e) {
    if (this.capture) { e.preventDefault(); const c = this.capture; if (c.kind === 'key') { this.capture = null; c.done(e.code === 'Escape' ? null : e.code); } else if (e.code === 'Escape') { this.capture = null; c.done(null); } return; }
    if (e.target?.matches?.('input[type=text]')) return;
    const known = Object.values(this.bind).some(l => l.includes(e.code));
    if (this.inMatch && known) e.preventDefault();
    if (!e.repeat) { this.keys.add(e.code); this.hit.add(e.code); if (known) this.setDevice('keyboard'); }
    if (this.inMatch) return;
    const cmd = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Escape: 'back', Backspace: 'back' }[e.code] || (!e.target?.matches?.('input') && { KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' }[e.code]);
    if (cmd) { e.preventDefault(); this.setDevice('keyboard'); this.onMenu?.(cmd); }
  }

  pad() { let best = null; try { for (const g of navigator.getGamepads?.() || []) if (g && g.connected && (!best || g.mapping === 'standard')) best = g; } catch { /* blocked by the page's permissions */ } if (best) this.isPS = /054c|playstation|dualshock|dualsense|^wireless controller/i.test(best.id); return best; }

  /** Menus: repeatable direction commands from the gamepad. */
  pollMenu(dt) {
    const g = this.pad(); if (!g) return;
    const b = i => !!g.buttons[i]?.pressed, ax = g.axes[0] || 0, ay = g.axes[1] || 0;
    if (this.capture?.kind === 'pad') { for (let i = 0; i < g.buttons.length; i++) if (b(i) && !this.padPrev[i]) { const c = this.capture; this.capture = null; this.padPrev = g.buttons.map(x => x.pressed); c.done(i); return; } this.padPrev = g.buttons.map(x => x.pressed); return; }
    const now = { up: b(12) || ay < -0.55, down: b(13) || ay > 0.55, left: b(14) || ax < -0.55, right: b(15) || ax > 0.55, ok: b(0), back: b(1), prev: b(4), next: b(5), start: b(9) };
    if (this.menuFresh) { this.menuFresh = false; for (const k of Object.keys(now)) this.menuHeld[k] = now[k] ? 0.0001 : 0; }          // the button that opened the menu is still down
    for (const k of Object.keys(now)) {
      const h = this.menuHeld[k] || 0;
      if (now[k]) { if (!h) { this.setDevice('pad'); this.onMenu?.(k); this.menuHeld[k] = 0.0001; } else { this.menuHeld[k] = h + dt; if (h > 0.42 && 'up down left right'.includes(k)) { this.menuHeld[k] = 0.31; this.onMenu?.(k); } } } else this.menuHeld[k] = 0;
    }
    this.padPrev = g.buttons.map(x => x.pressed);
  }
  /** Call when a match (re)starts so that a held menu button does not count as a pass. */
  flush() { this.hit.clear(); this.rel.clear(); this.logical = {}; const g = this.pad(); if (g) { this.padPrev = g.buttons.map(x => x.pressed); this.padBlock = g.buttons.map(x => x.pressed); } this.touch.release(); }

  /** Fill the controller's intent for this frame. `view` maps screen directions and the cursor onto the pitch. */
  poll(intent, view) {
    const bind = this.bind, down = {}, hit = {}, rel = {}, S = store.settings;
    let x = 0, y = 0, analog = 0, skill = null, flick = null, usedMouse = false;
    const kd = id => bind[id]?.some(c => this.keys.has(c));
    x += (kd('right') ? 1 : 0) - (kd('left') ? 1 : 0); y += (kd('up') ? 1 : 0) - (kd('down') ? 1 : 0);
    for (const b of BUTTONS) {
      if (kd(b)) down[b] = true; if (bind[b]?.some(c => this.hit.has(c))) hit[b] = true; if (bind[b]?.some(c => this.rel.has(c)) && !kd(b)) rel[b] = true;
      if (this.mouse.down[b]) { down[b] = true; } if (this.hit.has('m:' + b)) hit[b] = true; if (this.rel.has('m:' + b)) { rel[b] = true; usedMouse = true; }
      if (this.mouse.down[b]) usedMouse = true;
    }
    const press = id => bind[id]?.some(c => this.hit.has(c));
    if (press('skill')) skill = { x: 0, z: 0, stick: true };
    if (press('pause')) this.want = 'pause'; if (press('camera')) this.want = 'camera';
    const g = this.pad();
    if (g) {
      const P = this.padBind, was = this.padPrev, b = i => !!g.buttons[i] && (g.buttons[i].pressed || g.buttons[i].value > 0.35);
      if (this.padBlock) { let any = false; this.padBlock.forEach((v, i) => { if (v && b(i)) any = true; else this.padBlock[i] = false; }); if (!any) this.padBlock = null; }
      const live = i => b(i) && !this.padBlock?.[i];
      let gx = g.axes[0] || 0, gy = -(g.axes[1] || 0); const m = Math.hypot(gx, gy);
      if (m > 0.18) { const k = Math.min(1, (m - 0.18) / 0.72) / m; x = gx * k; y = gy * k; analog = Math.min(1, (m - 0.18) / 0.72); this.setDevice('pad'); }
      if (b(12) || b(13) || b(14) || b(15)) { x = (b(15) ? 1 : 0) - (b(14) ? 1 : 0); y = (b(12) ? 1 : 0) - (b(13) ? 1 : 0); }
      for (const id of BUTTONS) { const i = P[id]; if (i === undefined) continue; const d = live(i); if (d) { down[id] = true; this.setDevice('pad'); } if (d && !was[i]) hit[id] = true; if (!d && was[i] && !down[id]) rel[id] = true; }
      const rx = g.axes[2] || 0, ry = -(g.axes[3] || 0), rm = Math.hypot(rx, ry);
      if (rm > 0.7 && !this.padFlick) { this.padFlick = true; const w = view.toWorld(rx / rm, ry / rm); skill = w; flick = w; } else if (rm < 0.35) this.padFlick = false;
      for (const id of ['pause', 'camera']) if (live(P[id]) && !was[P[id]]) this.want = id;
      this.padPrev = g.buttons.map((_, i) => live(i));
    }
    const T = this.touch;
    if (T.active) {
      if (T.mag > 0.12) { x = T.x; y = T.y; analog = T.mag; if (S.autoSprint && T.mag > 0.93) down.sprint = true; }
      for (const id of BUTTONS) { if (T.down[id]) down[id] = true; if (T.hit[id]) hit[id] = true; if (T.rel[id]) rel[id] = true; }
      if (T.hit.skill) skill = { x: 0, z: 0, stick: true };
      T.hit = {}; T.rel = {};
    }
    this.hit.clear(); this.rel.clear();
    const l = Math.hypot(x, y), w = l > 0.05 ? view.toWorld(x / l, y / l) : { x: 0, z: 0 };
    intent.mx = w.x; intent.mz = w.z; intent.mag = analog || Math.min(1, l); intent.sprint = !!down.sprint; intent.down = down;
    Object.assign(intent.hit, hit); Object.assign(intent.rel, rel);
    if (skill) intent.skill = skill.stick ? (l > 0.2 ? w : { x: 0, z: 0 }) : skill;
    if (flick) intent.flick = flick;
    intent.aim = usedMouse && S.mouseAim ? view.cursorOnPitch(this.mouse.x, this.mouse.y) : null;
    const want = this.want; this.want = null; return want;
  }

  rumble(strong, weak, ms) { if (!store.settings.vibration) return; if (this.device === 'pad') this.pad()?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch?.(() => {}); else if (this.device === 'touch') navigator.vibrate?.(Math.min(60, ms * strong)); }
}

/** On-screen stick and buttons. The stick appears wherever the thumb lands. */
class TouchPad {
  constructor(root, input) {
    this.root = root; this.input = input; this.active = false; this.x = this.y = this.mag = 0; this.down = {}; this.hit = {}; this.rel = {}; this.id = null;
    root.innerHTML = `<div class="t-zone"></div><div class="t-stick" hidden><i></i></div>
      <button class="t-btn t-pass" data-b="pass"></button><button class="t-btn t-shoot" data-b="shoot"></button><button class="t-btn t-lob" data-b="lob"></button><button class="t-btn t-through" data-b="through"></button>
      <button class="t-btn t-small t-sprint" data-b="sprint">Sprint</button><button class="t-btn t-small t-switch" data-b="switch"></button><button class="t-btn t-small t-mod" data-b="mod"></button><button class="t-btn t-small t-skill" data-b="skill">Skill</button>`;
    this.stick = root.querySelector('.t-stick'); this.knob = this.stick.firstElementChild;
    const zone = root.querySelector('.t-zone');
    zone.addEventListener('pointerdown', e => { if (this.id !== null) return; e.preventDefault(); this.id = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch { /* already gone */ } this.ox = e.clientX; this.oy = e.clientY; this.stick.hidden = false; this.stick.style.left = e.clientX + 'px'; this.stick.style.top = e.clientY + 'px'; this.move(e); input.setDevice('touch'); });
    zone.addEventListener('pointermove', e => { if (e.pointerId === this.id) this.move(e); });
    const end = e => { if (e.pointerId === this.id) { this.id = null; this.x = this.y = this.mag = 0; this.stick.hidden = true; } };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
    for (const b of root.querySelectorAll('.t-btn')) {
      const k = b.dataset.b;
      b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* already gone */ } this.down[k] = true; this.hit[k] = true; b.classList.add('on'); input.setDevice('touch'); });
      const up = () => { if (this.down[k]) { this.down[k] = false; this.rel[k] = true; } b.classList.remove('on'); };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('contextmenu', e => e.preventDefault());
    }
    this.mode('att');
  }
  mode(m) {
    if (this.m === m) return; this.m = m;
    const L = m === 'att' ? { pass: 'Pass', shoot: 'Shoot', lob: 'Lob', through: 'Through', switch: 'Run', mod: 'Curl' } : m === 'gk' ? { pass: 'Roll', shoot: 'Kick', lob: 'Kick', through: 'Throw', switch: 'Run', mod: 'Curl' } : { pass: 'Contain', shoot: 'Tackle', lob: 'Slide', through: 'Rush', switch: 'Switch', mod: 'Press' };
    for (const [k, v] of Object.entries(L)) this.root.querySelector(`[data-b=${k}]`).textContent = v;
    this.root.querySelector('[data-b=skill]').hidden = m === 'def';
  }
  move(e) { const R = 56, dx = e.clientX - this.ox, dy = e.clientY - this.oy, l = Math.hypot(dx, dy); if (l > R * 1.35) { const k = (l - R * 1.35) / l; this.ox += dx * k; this.oy += dy * k; this.stick.style.left = this.ox + 'px'; this.stick.style.top = this.oy + 'px'; } const m = Math.min(1, l / R); this.x = l ? dx / l * m : 0; this.y = l ? -dy / l * m : 0; this.mag = m; this.knob.style.transform = `translate(${this.x * R}px, ${-this.y * R}px)`; }
  release() { this.down = {}; this.hit = {}; this.rel = {}; this.x = this.y = this.mag = 0; this.id = null; this.stick.hidden = true; for (const b of this.root.querySelectorAll('.on')) b.classList.remove('on'); }
}
