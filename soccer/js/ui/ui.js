// ui.js - the interface framework. One stack of screens, one way to move and press that is shared by mouse, touch,
// keyboard and gamepad, and one rule that keeps presses reliable: a screen is never rebuilt while a finger is down on it.
import { h, clubVars } from './dom.js';
import { clamp } from '../core/math.js';

const SEL = '[data-nav]:not([disabled])';
const GLYPH = {
  xbox: { ok: 'A', back: 'B', x: 'X', y: 'Y', prev: 'LB', next: 'RB', start: 'Menu' }, sony: { ok: '✕', back: '○', x: '□', y: '△', prev: 'L1', next: 'R1', start: 'Options' },
  keys: { ok: 'Enter', back: 'Esc', x: 'X', y: 'Z', prev: 'Q', next: 'E', start: '' },
};

export class UI {
  constructor(root, game) {
    this.root = root; this.game = game; this.input = game.input; this.screens = {}; this.stack = []; this.modals = []; this.held = false; this.stale = false;
    this.stage = h('div.stage'); this.layer = h('div.layer'); this.toasts = h('div.toasts', { role: 'status', 'aria-live': 'polite' }); root.append(this.stage, this.layer, this.toasts);
    const I = this.input; I.onMenu = c => this.command(c); I.onMenuDevice = () => this.device(); I.onScroll = px => this.scroller()?.scrollBy(0, px); this.device();
    root.addEventListener('pointerdown', () => { this.held = true; clearTimeout(this.wait); }, true);
    const up = () => { clearTimeout(this.wait); this.wait = setTimeout(() => this.letGo(), 60); };
    addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
    root.addEventListener('click', e => { this.held = false; clearTimeout(this.wait); if (e.target.closest(`${SEL}, button`)) { game.audio.unlock(); game.audio.ui('ok'); } if (this.stale) setTimeout(() => this.letGo(), 0); }, true);
  }
  letGo() { this.held = false; if (this.stale) this.refresh(); }
  add(screens) { Object.assign(this.screens, screens); }
  get isOpen() { return this.stack.length > 0; }
  get top() { return this.stack[this.stack.length - 1]; }
  get name() { return this.top?.name; }
  /** True while the current screen covers the whole view: there is no need to draw the stadium behind it. */
  get solid() { return !!this.top?.view?.el.classList.contains('solid'); }

  // ------------------------------------------------------------------ the stack

  open(name, args = {}) { this.remember(); this.stack.push({ name, args, state: {} }); this.render(); }
  swap(name, args = {}) { this.stack.pop(); this.stack.push({ name, args, state: {} }); this.render(); }
  /** Start again from one screen. */
  start(name, args = {}) { this.closeModals(); this.stack.length = 0; this.stack.push({ name, args, state: {} }); this.render(); }
  close() { this.closeModals(); this.stack.length = 0; this.stage.replaceChildren(); this.stale = false; document.activeElement?.blur?.(); }
  back() {
    this.game.audio.ui('back'); const v = this.top?.view; if (!v) return;
    if (v.onBack) { v.onBack(); return; } if (this.stack.length > 1) { this.stack.pop(); this.render(); }
  }
  /** Go back until `name` is on top. */
  backTo(name) { const i = this.stack.findIndex(s => s.name === name); if (i >= 0) { this.stack.length = i + 1; this.render(); } }
  render() {
    const t = this.top; if (!t) return; this.stale = false; const v = t.view = this.screens[t.name](this, t.args, t.state); this.stage.replaceChildren(v.el); this.glyphs(v.el);
    const s = v.el.querySelectorAll('[data-scroll]'); t.scroll?.forEach(([a, b], i) => { if (s[i]) { s[i].scrollTop = a; s[i].scrollLeft = b; } }); v.after?.();
    if (!this.modals.length) this.focus(t.focus);
  }
  refresh() { if (!this.top) return; if (this.held) { this.stale = true; return; } this.remember(); this.render(); }
  remember() { const t = this.top; if (!t?.view) return; const f = this.focusables(t.view.el), i = f.indexOf(document.activeElement); if (i >= 0) t.focus = f[i].dataset.key || '#' + i; t.scroll = [...t.view.el.querySelectorAll('[data-scroll]')].map(e => [e.scrollTop, e.scrollLeft]); }
  focus(key) {
    const f = this.focusables(), el = (key && (key[0] === '#' ? f[Math.min(+key.slice(1), f.length - 1)] : f.find(e => e.dataset.key === key))) || f.find(e => e.dataset.first !== undefined) || f.find(e => !e.closest('.ph, .pf')) || f[0];
    if (el && !(el.matches('input') && this.input.menuDevice === 'touch')) el.focus({ preventScroll: !key });
  }

  // ------------------------------------------------------------------ moving around

  get scope() { return this.modals.length ? this.modals[this.modals.length - 1].el : this.top?.view?.el; }
  focusables(el = this.scope) { return el ? [...el.querySelectorAll(SEL)].filter(e => e.offsetParent !== null || e.getClientRects().length) : []; }
  scroller() { const a = document.activeElement, s = this.scope; for (let e = a; e && e !== s; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e; return s?.querySelector('[data-scroll]'); }
  command(c) {
    if (!this.isOpen || this.input.capture) return; const v = this.top.view, M = this.modals[this.modals.length - 1]; let a = document.activeElement;
    if (c === 'back') { if (M) { if (M.cancel) { this.game.audio.ui('back'); M.close(); } } else this.back(); return; }
    const f = this.focusables();
    if (!M) {
      if (c === 'prev' || c === 'next') { this.tab(c === 'next' ? 1 : -1); return; }
      if (c === 'x' || c === 'y' || c === 'start') { const act = v.actions?.find(q => q.key === c && !q.disabled); if (act) { this.game.audio.ui('ok'); act.fn(); return; } if (c === 'start' && f.includes(a)) a.click(); return; }
    } else if ('prev next x y'.includes(c)) return;
    if (!f.includes(a)) { const near = a?.closest?.(SEL); if (!near || !f.includes(near)) { this.focus(this.top.focus); return; } a = near; a.focus({ preventScroll: true }); }          // after a click inside a row, the keys go on from that row
    if (c === 'ok' || c === 'start') { if (a.matches('input[type=text]')) { if (this.input.menuDevice === 'pad') this.typeInto(a); } else a.click(); return; }
    if ((c === 'left' || c === 'right') && a.step) { a.step(c === 'left' ? -1 : 1); this.game.audio.ui('move'); return; }
    const best = this.nearest(a, f, c); if (best) { best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); this.game.audio.ui('move'); }
    else if (c === 'up' || c === 'down') this.scroller()?.scrollBy(0, c === 'up' ? -90 : 90);
  }
  nearest(a, f, c) {
    // Buttons inside a row that can be opened itself: right goes in, left comes back out.
    const inside = f.filter(e => e !== a && a.contains(e)), host = f.find(e => e !== a && e.contains(a)); if (c === 'right' && inside.length) return inside[0];
    if (host && (c === 'left' || c === 'right')) { const l = f.filter(e => e !== host && host.contains(e)), i = l.indexOf(a) + (c === 'left' ? -1 : 1); return l[i] || (c === 'left' ? host : null); }
    const r = a.getBoundingClientRect(), x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2; let best = null, bs = 1e9;
    for (const e of f) {
      if (e === a || e === host || a.contains(e)) continue; const q = e.getBoundingClientRect(); if (!q.width) continue;
      const v = c === 'up' || c === 'down', gap = c === 'up' ? r.top - q.bottom : c === 'down' ? q.top - r.bottom : c === 'left' ? r.left - q.right : q.left - r.right; if (gap < -Math.min(v ? r.height : r.width, v ? q.height : q.width) * 0.45) continue;
      const off = v ? (q.left > r.right ? q.left - r.right : q.right < r.left ? r.left - q.right : 0) : (q.top > r.bottom ? q.top - r.bottom : q.bottom < r.top ? r.top - q.bottom : 0);
      const mid = v ? Math.abs(clamp(x, q.left, q.right) - x) : Math.abs((q.top + q.bottom) / 2 - y), s = Math.max(0, gap) + off * 2.4 + mid * (off ? 0.4 : 0.12) + (!v && off ? 400 : 0); if (s < bs) { bs = s; best = e; }
    }
    return best;
  }
  tab(d) { const t = [...(this.top.view.el.querySelectorAll('.tabs [role=tab]') || [])]; if (t.length < 2) return; const i = t.findIndex(x => x.getAttribute('aria-selected') === 'true'); t[(i + d + t.length) % t.length].click(); }

  // ------------------------------------------------------------------ prompts that match the device in hand

  device() { const d = this.input.menuDevice; document.body.dataset.nav = d; this.glyphs(this.root); }
  glyphs(el) { const d = this.input.menuDevice, set = d === 'pad' ? GLYPH[this.input.isPS ? 'sony' : 'xbox'] : d === 'keys' ? GLYPH.keys : null; for (const g of el.querySelectorAll('.gl')) { const s = set?.[g.dataset.g] || ''; g.textContent = s; g.hidden = !s; } }

  // ------------------------------------------------------------------ the frame around a screen

  /**
   * @param o { title, sub, club, kit, tabs: [[id, name]], tab, onTab, body, actions: [{ label, key, fn, primary, disabled }], onBack, noBack, cls, aside }
   */
  page(o) {
    const back = !o.noBack && (o.onBack || this.stack.length > 1);
    const el = h('div.page', { class: o.cls || 'solid', style: o.club ? clubVars(o.club, o.kit || 0) : null },
      o.club ? h('div.band') : null,
      h('header.ph',
        back ? h('button.backb', { onclick: () => this.back(), 'aria-label': 'Back', tabindex: -1 }, h('i')) : null,
        o.mark || null, h('div.pt', h('h1', o.title), o.sub ? h('p', o.sub) : null),
        o.tabs ? h('nav.tabs', { role: 'tablist' }, h('span.gl', { 'data-g': 'prev' }), o.tabs.map(([id, name, dot]) => h('button', { role: 'tab', tabindex: -1, 'aria-selected': String(id === o.tab), onclick: () => o.onTab(id) }, name, dot ? h('i.dot', dot === true ? '' : dot) : null)), h('span.gl', { 'data-g': 'next' })) : null,
        o.aside ? h('div.aside', o.aside) : null),
      h('main.pm', { 'data-scroll': '' }, o.body),
      h('footer.pf',
        h('div.legend', h('span', h('span.gl', { 'data-g': 'ok' }), 'Select'), back ? h('span', h('span.gl', { 'data-g': 'back' }), 'Back') : null),
        o.note ? h('p.fnote', o.note) : null,
        h('div.acts', (o.actions || []).filter(Boolean).map((a, i) => h('button.btn', { class: a.primary ? 'primary' : a.quiet ? 'quiet' : '', disabled: a.disabled, 'data-nav': '', 'data-key': 'act-' + (a.id || i), 'data-first': a.first, onclick: () => a.fn() }, a.key ? h('span.gl', { 'data-g': a.key }) : null, a.label)))));
    if (!(o.actions || []).filter(Boolean).length && !o.note) el.classList.add('nofoot');
    return { el, onBack: o.onBack, actions: (o.actions || []).filter(Boolean), after: () => { el.querySelector('.tabs [aria-selected=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); o.after?.(); } };
  }

  // ------------------------------------------------------------------ dialogs

  modal(build, { cancel = true, cls = '' } = {}) {
    const from = document.activeElement, m = { cancel }; m.close = () => { const i = this.modals.indexOf(m); if (i < 0) return; this.modals.splice(i, 1); wrap.remove(); m.onClose?.(); if (from?.isConnected) from.focus({ preventScroll: true }); else this.focus(this.top?.focus); };
    const box = h('div.dialog', { class: cls, role: 'dialog', 'aria-modal': 'true' }), wrap = h('div.veil', { onpointerdown: e => { if (e.target === wrap && cancel) { e.preventDefault(); m.close(); } } }, box); m.el = box;
    this.modals.push(m); box.append(build(m)); this.layer.append(wrap); this.glyphs(box); const f = this.focusables(), first = f.find(e => e.dataset.first !== undefined) || f[0]; if (first && !(first.matches('input') && this.input.menuDevice === 'touch')) first.focus({ preventScroll: true }); first?.scrollIntoView({ block: 'nearest' }); return m;
  }
  closeModals() { for (const m of [...this.modals].reverse()) { m.onClose = null; m.close(); } }
  /** A yes or no question. Resolves to true or false. */
  ask({ title, text, yes = 'Yes', no = 'Cancel', danger }) {
    return new Promise(done => { let v = false; const m = this.modal(m => h('div.askbox', h('h2', title), text ? (Array.isArray(text) ? text : [text]).map(t => (t instanceof Node ? t : h('p', t))) : null, h('div.acts', h('button.btn', { class: danger ? 'danger' : 'primary', 'data-nav': '', 'data-first': '', onclick: () => { v = true; m.close(); } }, yes), no ? h('button.btn', { 'data-nav': '', onclick: () => m.close() }, no) : null))); m.onClose = () => done(v); });
  }
  tell(o) { return this.ask({ yes: 'OK', no: null, ...o }); }
  /** Choose one of a list. options: [{ value, label, sub, mark }]. Resolves to the value, or undefined when cancelled. */
  pick({ title, options, value, search = options.length > 14, cls = '' }) {
    return new Promise(done => {
      let v; const m = this.modal(m => {
        const list = h('div.picklist', { 'data-scroll': '' }), draw = q => { list.replaceChildren(...options.filter(o => !q || `${o.label} ${o.sub || ''}`.toLowerCase().includes(q)).slice(0, 300).map(o => h('button.pickrow', { 'data-nav': '', 'data-first': o.value === value ? '' : null, class: o.value === value ? 'on' : '', onclick: () => { v = o.value; m.close(); } }, o.mark || null, h('b', o.label), o.sub ? h('span', o.sub) : null))); };
        draw(''); return h('div', h('h2', title), search ? h('input.field', { type: 'text', placeholder: 'Search', 'data-nav': '', 'aria-label': 'Search', oninput: e => draw(e.target.value.trim().toLowerCase()) }) : null, list);
      }, { cls: 'pickbox ' + cls }); m.onClose = () => done(v);
      const on = m.el.querySelector('.pickrow.on'); if (on) { on.focus({ preventScroll: true }); on.scrollIntoView({ block: 'center' }); }
    });
  }
  /** Typing with a gamepad. */
  typeInto(input) {
    const max = +input.maxLength > 0 ? +input.maxLength : 24; let text = input.value;
    this.modal(m => {
      const out = h('div.typed', text || ' '), set = t => { text = t.slice(0, max); out.textContent = text || ' '; }, rows = ['1234567890', 'qwertyuiop', 'asdfghjkl', "zxcvbnm'-"];
      return h('div', out, h('div.osk', rows.map(r => h('div', [...r].map(c => h('button', { 'data-nav': '', onclick: () => set(text + (!text || /[ '-]$/.test(text) ? c.toUpperCase() : c)) }, c)))), h('div', h('button.wide', { 'data-nav': '', onclick: () => set(text + ' ') }, 'Space'), h('button.wide', { 'data-nav': '', onclick: () => set(text.slice(0, -1)) }, 'Delete'), h('button.wide', { 'data-nav': '', onclick: () => { input.value = text; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); m.close(); } }, 'Done'))));
    }, { cls: 'oskbox' });
  }
  toast(text, kind = '') { const t = h('div.toast', { class: kind }, text); this.toasts.append(t); while (this.toasts.children.length > 3) this.toasts.firstChild.remove(); setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 2800 + text.length * 25); }
}
