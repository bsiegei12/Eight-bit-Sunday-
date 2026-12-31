// main.js - starts the game: checks the browser, loads the typeface, puts the first screen up.
import { Game, fatal } from './game.js';
import { loadPeople } from './render/people.js';
import { db } from './data/db.js';
import { store } from './core/store.js';

async function boot() {
  let gl = null; try { gl = document.createElement('canvas').getContext('webgl2'); } catch { /* handled below */ }
  if (!gl) { fatal('No 3D graphics here', 'Sunday Eleven needs WebGL 2. Turn on hardware acceleration in your browser settings, or open the page in a current version of Chrome, Edge, Firefox or Safari.'); return; }
  gl.getExtension('WEBGL_lose_context')?.loseContext(); const people = loadPeople(), facts = db.load().catch(e => { console.error(e); return null; }), wait = ms => new Promise(r => setTimeout(r, ms));
  try { await Promise.race([Promise.all(['800 20px Archivo', '800 condensed 20px Archivo', '800 condensed 20px Archivo'].map((f, i) => document.fonts.load(f, i === 2 ? 'Şđ' : 'Aa1'))), wait(2500)]); } catch { /* fall back to system fonts */ }
  await people; db.edits = store.data.edits || {}; const data = await facts; if (data) for (const id in db.edits) db.applyEdit(id); const game = new Game(); await game.desk.refreshList(); if (location.search.includes('debug')) window.game = game;
  game.backdrop(); game.state = 'menu'; game.ui.start('home'); requestAnimationFrame(t => game.frame(t));
  if (!data) game.ui.toast('The database of real clubs could not be loaded. The original clubs are still here.', 'bad');
  await wait(120); const b = document.getElementById('boot'); b.classList.add('done'); setTimeout(() => { if (b.className === 'done') b.hidden = true; }, 600);
}
boot().catch(e => { console.error(e); fatal('Something went wrong while loading', e.message); });
