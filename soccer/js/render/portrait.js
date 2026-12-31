// portrait.js - head and shoulders pictures of players for the menus, photographed from the same models that play the match.
// Pictures are queued and taken a few per frame, so opening a squad never freezes the page.
import * as THREE from '../../vendor/three.module.min.js';
import { Person, ready as peopleReady } from './people.js';
import { makePose, D } from './rig.js';
import { paintKit } from './kits.js';
import { lookOf } from '../data/appearance.js';

const S = 224, KEEP = 420, SHEETS = 12;
const POSE = (() => { const p = makePose(); for (const [i, s] of [[D.armR, 1], [D.armL, 1]]) { p[i] = 0.05; p[i + 1] = 0.16 * s; p[i + 3] = 0.12; } return p; })();

export class Portraits {
  constructor(renderer) {
    this.r = renderer; this.done = new Map(); this.queue = []; this.sheets = new Map(); this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(9.4, 1, 0.5, 12);
    const key = new THREE.DirectionalLight('#fff4e6', 2.3), rim = new THREE.DirectionalLight('#cfe0ff', 1.6), fill = new THREE.HemisphereLight('#e6edf6', '#8a8f96', 1.9); key.position.set(1.5, 1.7, 3); rim.position.set(-2.4, 1.4, -2); this.scene.add(key, rim, fill);
    this.a = new THREE.WebGLRenderTarget(S, S, { type: THREE.HalfFloatType, samples: 4 }); this.b = new THREE.WebGLRenderTarget(S, S, { depthBuffer: false }); this.px = new Uint8Array(S * S * 4);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.pass = new THREE.Scene();
    const q = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { t: { value: this.a.texture } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: 'varying vec2 u; void main(){ u = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `varying vec2 u; uniform sampler2D t;
      void main(){ vec4 c = texture2D(t, vec2(u.x, 1. - u.y)); vec3 x = c.rgb / max(c.a, .001) * .98; x = (x * (2.35 * x + .05)) / (x * (2.25 * x + .62) + .13); x = clamp(x, 0., 1.); gl_FragColor = vec4(mix(x * 12.92, 1.055 * pow(max(x, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, x)), c.a); }` })); q.frustumCulled = false; this.pass.add(q);
  }
  sheet(kit, team, gk) { const k = JSON.stringify([kit, team?.id, gk]); let t = this.sheets.get(k); if (t) { this.sheets.delete(k); this.sheets.set(k, t); return t; } t = paintKit(kit, { team, gk, size: 512 }); this.sheets.set(k, t); if (this.sheets.size > SHEETS) { const [o, v] = this.sheets.entries().next().value; v.dispose(); this.sheets.delete(o); } return t; }

  /** A canvas showing this player in this strip. It is filled in when the picture is ready. o: { team, gk, size } */
  get(d, kit, o = {}) {
    const c = document.createElement('canvas'), px = o.size || 96; c.width = c.height = px; c.className = 'face'; c.setAttribute('aria-hidden', 'true'); const id = [d.id ?? d.name, o.team?.id, kit?.a, kit?.b, kit?.p, lookOf(d).seed, d.lookRev || 0].join('|'), have = this.done.get(id);
    if (have) { this.done.delete(id); this.done.set(id, have); this.paint(c, have); } else { const q = this.queue.find(q => q.id === id); if (q) q.to.push(c); else this.queue.push({ id, d, kit, o, to: [c] }); } return c;
  }
  paint(c, bmp) { const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height); c.classList.add('on'); }
  /** Take pictures for up to `ms` milliseconds. Call once per frame. */
  tick(ms = 7) { if (!this.queue.length || !peopleReady()) return; const t = performance.now(); do { const q = this.queue.shift(); if (q.to.some(c => c.isConnected || c.keep)) this.take(q); } while (this.queue.length && performance.now() - t < ms); }
  take(q) {
    const { d, kit, o } = q, r = this.r, look = lookOf(d), b = new Person(this.sheet(kit, o.team, o.gk), look, { height: d.height || 180, long: look.sleeves === 'long' || o.gk, gloves: o.gk, folds: true, far: false }); b.setLod(0); b.set(0, 0, 0, Math.PI / 2 - 0.20, POSE); this.scene.add(b.group);
    const y = 1.655 * b.k; this.cam.position.set(0, y + 0.03, 2.9); this.cam.lookAt(0, y, 0); this.cam.updateMatrixWorld();
    const old = r.getRenderTarget(), col = r.getClearColor(new THREE.Color()), al = r.getClearAlpha(), sh = r.shadowMap.enabled, au = r.autoClear; r.shadowMap.enabled = false; r.autoClear = true; r.setClearColor(0, 0); r.setRenderTarget(this.a); r.render(this.scene, this.cam); r.setRenderTarget(this.b); r.render(this.pass, this.flat); r.readRenderTargetPixels(this.b, 0, 0, S, S, this.px); r.setRenderTarget(old); r.setClearColor(col, al); r.shadowMap.enabled = sh; r.autoClear = au;
    this.scene.remove(b.group); b.dispose(); const bmp = document.createElement('canvas'); bmp.width = bmp.height = S; bmp.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(this.px), S, S), 0, 0); this.done.set(q.id, bmp); if (this.done.size > KEEP) this.done.delete(this.done.keys().next().value); for (const c of q.to) this.paint(c, bmp);
  }
  /** Forget pictures, for example after a player's look was edited. */
  forget() { this.done.clear(); }
}

let shared = null;
export const openStudio = renderer => (shared = new Portraits(renderer));
/** A picture of a player as a canvas element. Before the studio is open it stays an empty frame. */
export const photo = (d, kit, o) => (shared ? shared.get(d, kit, o) : Object.assign(document.createElement('canvas'), { className: 'face' }));
