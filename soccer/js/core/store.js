// store.js - settings, key bindings and match history, kept in localStorage. Works (without saving) when storage is blocked.
const KEY = 'sunday-eleven-v1';

export const DEFAULTS = {
  settings: {
    camera: 'broadcast', zoom: 0.5, quality: 'auto', master: 0.8, crowd: 0.8, effects: 0.9, voice: false,
    passAssist: true, autoSwitch: true, mouseAim: true, radar: true, captions: true, replays: true, vibration: true, autoSprint: true, side: 'right',
  },
  setup: { home: 'har', away: 'vul', homeKit: 0, awayKit: 1, side: 0, stadium: 'home', time: 'day', difficulty: 'amateur', halfMinutes: 4 },
  keys: null, pad: null,
  record: { played: 0, won: 0, drawn: 0, lost: 0, goals: 0, conceded: 0, recent: [] },
};

const clone = o => JSON.parse(JSON.stringify(o));
const merge = (base, over) => { const out = clone(base); if (over && typeof over === 'object') for (const k of Object.keys(over)) { if (out[k] && typeof out[k] === 'object' && !Array.isArray(out[k]) && over[k] && typeof over[k] === 'object') out[k] = merge(out[k], over[k]); else if (over[k] !== undefined) out[k] = over[k]; } return out; };

class Store {
  constructor() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* blocked or corrupt: start fresh */ }
    this.data = merge(DEFAULTS, saved);
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); return true; } catch { return false; } }
  get settings() { return this.data.settings; }
  get setup() { return this.data.setup; }
  addResult(r) {
    const s = this.data.record; s.played++; s.goals += r.gf; s.conceded += r.ga;
    if (r.gf > r.ga) s.won++; else if (r.gf < r.ga) s.lost++; else s.drawn++;
    s.recent.unshift(r); s.recent.length = Math.min(s.recent.length, 8); this.save();
  }
}
export const store = new Store();
