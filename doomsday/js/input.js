/* input.js — keyboard, gamepads, mouse and touch, turned into virtual pads (one per fighter) and menu events. */
'use strict';

/* A virtual pad. h = held this step, p = pressed this step. Humans and the CPU drive fighters through the same pad. */
const KEYS = ['left', 'right', 'up', 'down', 'jump', 'atk', 'spc', 'pow', 'ult'];
class Pad {
  constructor() { this.h = {}; this.p = {}; this.prev = {}; for (const k of KEYS) { this.h[k] = false; this.p[k] = false; this.prev[k] = false; } }
  clear() { for (const k of KEYS) this.h[k] = false; }
  latch() { for (const k of KEYS) { this.p[k] = this.h[k] && !this.prev[k]; this.prev[k] = this.h[k]; } }
}

const INP = (() => {
  const down = new Set(), tapped = new Set(), nav = [];
  const BLOCK = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab', 'Backspace']);
  const SOLO = { left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], jump: ['ArrowUp', 'KeyW', 'Space'],
    atk: ['KeyJ', 'KeyZ'], spc: ['KeyK', 'KeyX'], pow: ['KeyL', 'KeyC'], ult: ['KeyI', 'KeyV'] };
  const DUO = [
    { left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'], jump: ['KeyW', 'Space'], atk: ['KeyF'], spc: ['KeyG'], pow: ['KeyH'], ult: ['KeyR', 'KeyT'] },
    { left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'], jump: ['ArrowUp'], atk: ['KeyJ', 'Numpad1'], spc: ['KeyK', 'Numpad2'], pow: ['KeyL', 'Numpad3'], ult: ['KeyI', 'Numpad0'] },
  ];
  const MENU = {
    up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
    ok: ['Enter', 'NumpadEnter', 'Space', 'KeyJ', 'KeyZ', 'KeyF'], back: ['Escape', 'Backspace', 'KeyK', 'KeyX', 'KeyG'],
  };
  const MENU2 = [
    { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], ok: ['KeyF', 'Space'], back: ['KeyG'] },
    { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], ok: ['KeyJ', 'Enter', 'NumpadEnter', 'Numpad1'], back: ['KeyK', 'Backspace', 'Numpad2'] },
  ];
  let twoP = false;
  const touch = {}; for (const k of KEYS) touch[k] = false;
  const ptr = { x: -1, y: -1, click: false, down: false, moved: false, wheel: 0 };
  let canvas = null, touchMode = false;
  const padPrev = [{}, {}, {}, {}];
  const padNav = [{}, {}, {}, {}];

  addEventListener('keydown', e => {
    if (BLOCK.has(e.code)) e.preventDefault();
    SND.init();
    if (!e.repeat) { tapped.add(e.code); down.add(e.code); }
    nav.push({ code: e.code, rep: e.repeat });
    if (touchMode && !e.repeat) setTouchMode(false);
  });
  addEventListener('keyup', e => down.delete(e.code));
  addEventListener('blur', () => { down.clear(); for (const k of KEYS) touch[k] = false; });

  function isHeld(codes) { for (const c of codes) if (down.has(c) || tapped.has(c)) return true; return false; }

  function gamepads() { try { return [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean); } catch (e) { return []; } }
  function readPad(gp) {
    const b = i => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5));
    const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
    return {
      left: b(14) || ax < -0.45, right: b(15) || ax > 0.45, up: b(12) || ay < -0.6, down: b(13) || ay > 0.6,
      jump: b(0), atk: b(2), spc: b(3), pow: b(1), ult: b(5) || b(7), guard: b(4) || b(6), start: b(9), back: b(8),
    };
  }
  /* which gamepad drives player i: solo → every pad drives P1; two humans → pad0/pad1, or the only pad drives P2 */
  function padFor(i) {
    const gps = gamepads();
    if (!gps.length) return [];
    if (!twoP) return i === 0 ? gps : [];
    if (gps.length === 1) return i === 1 ? gps : [];
    return gps[i] ? [gps[i]] : [];
  }

  /* fill a fighter's pad from the human player i */
  function poll(pad, i) {
    const map = twoP ? DUO[i] : SOLO;
    for (const k of KEYS) pad.h[k] = isHeld(map[k]);
    for (const gp of padFor(i)) {
      const g = readPad(gp);
      for (const k of KEYS) if (g[k]) pad.h[k] = true;
      if (g.up) pad.h.jump = true;
      if (g.guard) pad.h.down = true;
    }
    if (i === 0 && touchMode) for (const k of KEYS) if (touch[k]) pad.h[k] = true;
    pad.latch();
  }

  /* menu events this step: from every source, or only player i's keys (character select with two humans) */
  function menu(i = -1) {
    const ev = { up: false, down: false, left: false, right: false, ok: false, back: false, start: false };
    const map = i < 0 ? MENU : MENU2[i];
    for (const n of nav) {
      for (const k in map) if (map[k].includes(n.code) && (!n.rep || ['up', 'down', 'left', 'right'].includes(k))) ev[k] = true;
      if (i < 0 && (n.code === 'Enter' || n.code === 'Escape' || n.code === 'KeyP') && !n.rep) ev.start = ev.start || n.code !== 'Escape';
    }
    const gps = i < 0 ? gamepads() : padFor(i);
    gps.forEach((gp, j) => {
      const g = readPad(gp), pv = padPrev[j], nv = padNav[j];
      for (const k of ['up', 'down', 'left', 'right']) {
        if (g[k]) { nv[k] = (nv[k] || 0) + 1; if (nv[k] === 1 || (nv[k] > 18 && nv[k] % 6 === 0)) ev[k] = true; } else nv[k] = 0;
      }
      if (g.jump && !pv.jump) ev.ok = true;
      if ((g.pow || g.back) && !(pv.pow || pv.back)) ev.back = true;
      if (g.start && !pv.start) { ev.start = true; ev.ok = true; }
      padPrev[j] = g;
    });
    return ev;
  }
  /* the pause button on a gamepad or keyboard, outside menus */
  function pausePressed() {
    for (const n of nav) if (!n.rep && (n.code === 'Escape' || n.code === 'KeyP')) return true;
    for (const [j, gp] of gamepads().entries()) { const g = readPad(gp); if (g.start && !padPrev[j].start) { padPrev[j] = g; return true; } padPrev[j] = g; }
    return false;
  }
  function keyPressed(code) { return nav.some(n => n.code === code && !n.rep); }
  function endStep() { tapped.clear(); nav.length = 0; ptr.click = false; ptr.moved = false; ptr.wheel = 0; }

  /* pointer on the canvas, in screen pixels of the 480x270 game */
  function bindCanvas(cv) {
    canvas = cv;
    const pos = e => { const r = cv.getBoundingClientRect(); ptr.x = (e.clientX - r.left) * W / r.width; ptr.y = (e.clientY - r.top) * H / r.height; };
    cv.addEventListener('pointerdown', e => { SND.init(); pos(e); ptr.down = true; ptr.click = true; if (e.pointerType === 'touch') setTouchMode(true); });
    cv.addEventListener('pointermove', e => { pos(e); ptr.moved = true; });
    addEventListener('pointerup', () => { ptr.down = false; });
    addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !touchMode) setTouchMode(true); });
    cv.addEventListener('wheel', e => { ptr.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    cv.addEventListener('contextmenu', e => e.preventDefault());
  }

  /* on-screen controls for phones and tablets */
  function setTouchMode(on) { touchMode = on; document.body.classList.toggle('touch', on); }
  function bindTouch(root) {
    const stick = root.querySelector('.stick'), knob = root.querySelector('.knob');
    let sid = null, ox = 0, oy = 0;
    const setDir = (dx, dy) => {
      const r = 34; const m = Math.hypot(dx, dy); if (m > r) { dx = dx / m * r; dy = dy / m * r; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      touch.left = dx < -12; touch.right = dx > 12; touch.up = dy < -22; touch.down = dy > 20; touch.jump = !!touch.jumpBtn || dy < -26;
    };
    stick.addEventListener('pointerdown', e => {
      SND.init(); setTouchMode(true); sid = e.pointerId; stick.setPointerCapture(e.pointerId);
      const r = stick.getBoundingClientRect(); ox = r.left + r.width / 2; oy = r.top + r.height / 2; setDir(e.clientX - ox, e.clientY - oy); e.preventDefault();
    });
    stick.addEventListener('pointermove', e => { if (e.pointerId === sid) setDir(e.clientX - ox, e.clientY - oy); });
    const end = e => { if (e.pointerId !== sid) return; sid = null; touch.left = touch.right = touch.up = touch.down = false; touch.jump = !!touch.jumpBtn; knob.style.transform = ''; };
    stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
    for (const b of root.querySelectorAll('[data-k]')) {
      const k = b.dataset.k;
      const on = e => { SND.init(); setTouchMode(true); b.setPointerCapture(e.pointerId); b.classList.add('on'); if (k === 'jump') touch.jumpBtn = true; touch[k] = true; e.preventDefault(); };
      const off = () => { b.classList.remove('on'); if (k === 'jump') touch.jumpBtn = false; touch[k] = false; };
      b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
    }
  }

  return {
    Pad, poll, menu, pausePressed, keyPressed, endStep, bindCanvas, bindTouch, ptr,
    set twoP(v) { twoP = v; }, get twoP() { return twoP; },
    get touchMode() { return touchMode; }, setTouchMode,
    get anyGamepad() { return gamepads().length > 0; },
  };
})();
