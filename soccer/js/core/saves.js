// saves.js - career files, kept in the browser's own database and packed small. Without that database they last until the page is closed.
const NAME = 'sunday-eleven', has = typeof indexedDB !== 'undefined';
const zip = async text => (globalThis.CompressionStream ? new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()) : text);
const unzip = async data => (typeof data === 'string' ? data : new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
const done = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

class Saves {
  constructor() { this.mem = new Map(); this.volatile = false; this.db = null; }
  async open() {
    if (this.db || this.volatile) return this.db; try { if (!has) throw new Error('no database'); const r = indexedDB.open(NAME, 1); r.onupgradeneeded = () => { r.result.createObjectStore('meta', { keyPath: 'id' }); r.result.createObjectStore('data'); }; this.db = await Promise.race([done(r), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]); this.db.onversionchange = () => { this.db.close(); this.db = null; }; } catch { this.volatile = true; } return this.db;
  }
  /** Newest first. */
  async list() { const db = await this.open(), l = db ? await done(db.transaction('meta').objectStore('meta').getAll()) : [...this.mem.values()].map(v => v.meta); return l.sort((a, b) => b.at - a.at); }
  /** Store a career. meta is what lists show; text is the career as JSON. */
  async write(id, meta, text) {
    const data = await zip(text), db = await this.open(), old = db ? await done(db.transaction('meta').objectStore('meta').get(id)) : this.mem.get(id)?.meta, m = { ...(old?.title ? { title: old.title } : null), ...meta, id, at: Date.now(), size: data.length }; if (!db) { this.mem.set(id, { meta: m, data }); return m; }
    const t = db.transaction(['meta', 'data'], 'readwrite'); t.objectStore('meta').put(m); t.objectStore('data').put(data, id); await new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error || new Error('The save was refused')); }); return m;
  }
  /** Give a career a name of its own, or '' to go back to the usual one. */
  async rename(id, title) { const m = (await this.list()).find(q => q.id === id); if (!m) return; m.title = title.trim().slice(0, 40); const db = await this.open(); if (!db) { this.mem.get(id).meta = m; return; } const t = db.transaction('meta', 'readwrite'); t.objectStore('meta').put(m); await new Promise(ok => { t.oncomplete = t.onerror = ok; }); }
  async read(id) { const db = await this.open(), data = db ? await done(db.transaction('data').objectStore('data').get(id)) : this.mem.get(id)?.data; if (!data) throw new Error('This career is no longer stored here.'); return JSON.parse(await unzip(data)); }
  async remove(id) { const db = await this.open(); if (!db) { this.mem.delete(id); return; } const t = db.transaction(['meta', 'data'], 'readwrite'); t.objectStore('meta').delete(id); t.objectStore('data').delete(id); await new Promise(ok => { t.oncomplete = t.onerror = ok; }); }
  /** A career as a file to keep or take to another device. */
  async toFile(id) { const meta = (await this.list()).find(m => m.id === id), career = await this.read(id), data = await zip(JSON.stringify({ sundayEleven: 1, meta, career })); return new Blob([data], { type: 'application/octet-stream' }); }
  async fromFile(file) { const buf = new Uint8Array(await file.arrayBuffer()), text = buf[0] === 0x1f && buf[1] === 0x8b ? await unzip(buf) : new TextDecoder().decode(buf), o = JSON.parse(text); if (o?.sundayEleven !== 1 || !o.career?.world?.players || !o.career.user?.mode) throw new Error('This is not a Sunday Eleven career file.'); return o; }
}
export const saves = new Saves();
/** Hand a file to the browser's downloads. */
export function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }
