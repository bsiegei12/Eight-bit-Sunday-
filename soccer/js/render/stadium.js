// stadium.js - stands, roofs, boards, screens, floodlights and surroundings for each ground.
import * as THREE from '../../vendor/three.module.min.js';
import { PITCH } from '../sim/constants.js';
import { RNG, clamp01, lerp, hashString } from '../core/math.js';
import { FONT } from './kits.js';
import { Sky, airOf } from './sky.js';
import { Crowd, WHO } from './crowd.js';

// Four families of ground. Every club's stadium picks one plus its own colours and mowing pattern.
const STYLES = {
  bowl: { tiers: [{ d: 0, y: 1.3, rows: 20, run: 0.84, rise: 0.42 }, { d: 18.4, y: 14.2, rows: 17, run: 0.82, rise: 0.56 }], roof: { from: 7, h: 29, tilt: 2.2 }, corners: true, lights: 'roof' },
  classic: { tiers: [{ d: 0, y: 1.2, rows: 17, run: 0.84, rise: 0.42 }, { d: 14.8, y: 11.4, rows: 11, run: 0.82, rise: 0.52 }], roof: { from: 5, h: 21, tilt: 1.2, posts: true }, corners: false, lights: 'towers' },
  amphitheatre: { tiers: [{ d: 0, y: 1.4, rows: 34, run: 0.86, rise: 0.45 }], roof: null, corners: true, lights: 'towers' },
  compact: { tiers: [{ d: 0, y: 1.0, rows: 14, run: 0.84, rise: 0.42 }], roof: { from: 2.5, h: 11.5, tilt: 0.8, posts: true }, corners: false, lights: 'towers' },
};
export function stadiumFor(team) {
  const h = hashString(team.stadium || team.name || team.id), cap = team.capacity || 25000;
  const style = cap > 52000 ? 'bowl' : cap > 36000 ? (h % 2 ? 'classic' : 'amphitheatre') : cap > 24000 ? 'classic' : 'compact';
  return { id: team.id, name: team.stadium || team.name, club: team.name, capacity: cap, style, mowing: h % 4, color: team.kits[0].a, accent: team.kits[0].b, fill: team.fill };
}

const A = 61.5, BB = 42.5, CR = 9;                                                       // inner edge of the stands
/** Walk round the inside of the bowl. Each point has a position, an outward normal and its distance along the stand. */
function ring(corners) {
  const parts = { far: [], near: [], left: [], right: [], c: [] }, step = 6;
  const line = (list, x0, z0, x1, z1, nx, nz) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / step); for (let i = 0; i <= n; i++) list.push({ x: lerp(x0, x1, i / n), z: lerp(z0, z1, i / n), nx, nz }); };
  const ex = corners ? A - CR : A - 5, ez = corners ? BB - CR : BB - 4;
  line(parts.far, -ex, -BB, ex, -BB, 0, -1); line(parts.right, A, -ez, A, ez, 1, 0); line(parts.near, ex, BB, -ex, BB, 0, 1); line(parts.left, -A, ez, -A, -ez, -1, 0);
  if (corners) for (const [cx, cz, a0] of [[ex, -ez, -Math.PI / 2], [ex, ez, 0], [-ex, ez, Math.PI / 2], [-ex, -ez, Math.PI]]) { const l = []; for (let i = 0; i <= 6; i++) { const a = a0 + i / 6 * Math.PI / 2, nx = Math.cos(a), nz = Math.sin(a); l.push({ x: cx + nx * CR, z: cz + nz * CR, nx, nz }); } l.near = cz > 0; parts.c.push(l); }
  return parts;
}
const at = (q, d, y) => [q.x + q.nx * d, y, q.z + q.nz * d];
const mid = (a, b, f) => ({ x: lerp(a.x, b.x, f), z: lerp(a.z, b.z, f), nx: lerp(a.nx, b.nx, f), nz: lerp(a.nz, b.nz, f) });

class Mesher {
  constructor() { this.p = []; this.c = []; this.u = []; this.i = []; this.col = new THREE.Color(); }
  quad(a, b, c, d, color, uv = [0, 0, 1, 0, 1, 1, 0, 1]) { const n = this.p.length / 3; this.p.push(...a, ...b, ...c, ...d); this.col.set(color); for (let k = 0; k < 4; k++) this.c.push(this.col.r, this.col.g, this.col.b); this.u.push(...uv); this.i.push(n, n + 1, n + 2, n, n + 2, n + 3); }
  /** Sweep a profile segment (d0,y0)-(d1,y1) along the ring points. m: metres of texture per repeat along the stand. */
  sweep(pts, d0, y0, d1, y1, color, m = 0) { let L = 0; for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z), u0 = m ? L / m : 0, u1 = m ? (L + l) / m : 1; L += l; this.quad(at(a, d0, y0), at(b, d0, y0), at(b, d1, y1), at(a, d1, y1), color, [u0, 0, u1, 0, u1, 1, u0, 1]); } }
  /** An upright box from two corners. */
  box(x0, y0, z0, x1, y1, z1, color) { const q = (a, b, c, d) => this.quad(a, b, c, d, color); q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); q([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]); q([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); q([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); }
  mesh(mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setIndex(this.i); g.computeVertexNormals(); return new THREE.Mesh(g, mat); }
}

const SPONSORS = [['KORVO TYRES', '#ffcf33', '#17181c'], ['BRIGHTFERN TEA', '#0f5b43', '#f5efdc'], ['EIGHT-BIT SUNDAY', '#ff4b2b', '#fff6e4'], ['OAKHOLLOW BANK', '#1d2f6f', '#ffffff'], ['ZIPPLE', '#f4f1e8', '#e2356b'], ['NIMBUS & SON', '#23262e', '#8fe3ff'], ['PADDLEWICK TOOLS', '#d9e021', '#1b1d22'], ['MOONCRATE', '#5a2ec4', '#ffe39a']];
const lumOf = c => { const k = new THREE.Color(c); return 0.3 * Math.sqrt(k.r) + 0.59 * Math.sqrt(k.g) + 0.11 * Math.sqrt(k.b); };
/** Lettering that can be read on this colour: the club's second colour if it stands out, otherwise black or white. */
const inkFor = (bg, want) => (Math.abs(lumOf(bg) - lumOf(want)) > 0.42 ? want : lumOf(bg) > 0.5 ? '#15181c' : '#f7f8f6');
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
function boardTexture() {
  const t = canvas(4096, 64, g => { const w = 4096 / SPONSORS.length; SPONSORS.forEach(([s, bg, fg], i) => { g.fillStyle = bg; g.fillRect(i * w, 0, w + 1, 64); g.fillStyle = fg; g.font = `800 condensed 50px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, (i + 0.5) * w, 34, w - 40); }); }); t.wrapS = THREE.RepeatWrapping; return t;
}
/** Rows of windows for the boxes between the tiers and for the houses beyond. */
const windows = (w, h, nx, ny, lit, rng, on, off) => canvas(w, h, g => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { g.fillStyle = rng.chance(lit) ? rng.pick(on) : off; g.fillRect((x + 0.14) * w / nx, (y + 0.2) * h / ny, w / nx * 0.72, h / ny * 0.6); } });

export class Stadium {
  constructor(scene, renderer, def, { time = 'day', weather = 'clear', density = 1, awayColor = '#ffffff', shadows = 2048, floods = 4, env = true } = {}) {
    this.group = new THREE.Group(); scene.add(this.group); this.scene = scene; this.def = def; this.nearGroup = new THREE.Group(); this.group.add(this.nearGroup);          // nearGroup hides while the main camera sits inside it
    this.t = 0; this.excite = 0.12; this.exciteAway = 0.1; this.rng = new RNG(hashString(def.name)); 
    const T = this.T = airOf(time, weather), S = this.S = STYLES[def.style], parts = ring(S.corners); this.night = time === 'night' ? 1 : T.flood * 0.7;
    this.sky = new Sky(T); this.group.add(this.sky.mesh); this.env = env ? this.sky.environment(renderer, def.color) : null; scene.environment = this.env; scene.environmentIntensity = T.env;
    this.wall = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.93 }); this.crowd = new Crowd(renderer, T, { home: def.color, home2: def.accent, away: awayColor });
    this.stands(S, parts, def, T); this.people(S, parts, def, density); this.boards(T); this.benches(def); this.screens(S, def); this.beyond(S, T); this.lights(S, T, shadows, floods);
    for (const [i, m] of this.crowd.build().entries()) if (m) (i ? this.nearGroup : this.group).add(m); const fl = this.crowd.flags(); if (fl) this.group.add(fl);
    const far = 640 * T.far; scene.fog = new THREE.Fog(T.fog, 95 * T.far, far); scene.background = null;
  }

  stands(S, parts, def, T) {
    const seat = new THREE.Color(def.color).lerp(new THREE.Color('#22262e'), 0.28), seatHex = '#' + seat.getHexString(), seat2 = '#' + seat.clone().lerp(new THREE.Color(def.accent), 0.7).getHexString(), concrete = '#84888d', dark = '#3d4148', steel = '#5a6068', main = new Mesher(), near = new Mesher(), glass = new Mesher(), band = new Mesher(), glassN = new Mesher(), bandN = new Mesher();
    const sections = this.sections = [[parts.far, 0], [parts.left, 0], [parts.right, 0], [parts.near, 1], ...parts.c.map(l => [l, l.near ? 1 : 0])], top = S.tiers[S.tiers.length - 1], backD = this.backD = top.d + top.rows * top.run, backY = this.backY = top.y + top.rows * top.rise;
    for (const [pts, isNear] of sections) {
      const len = pts.length - 1;
      S.tiers.forEach((t, ti) => {
        const m = isNear && ti > 0 ? near : main; if (ti) (isNear ? bandN : band).sweep(pts, t.d - 0.03, t.y - 1.15, t.d - 0.03, t.y - 0.15, '#ffffff', 34);        // light ribbon on the balcony
        m.sweep(pts, t.d, ti ? t.y - 2.1 : 0, t.d, t.y, ti ? '#22262e' : dark); m.sweep(pts, t.d + 0.02, t.y + 0.98, t.d + 0.02, t.y + 1.05, '#c9ced4');
        for (let r = 0; r < t.rows; r++) { const d = t.d + r * t.run, y = t.y + r * t.rise; m.sweep(pts, d, y, d, y + t.rise, r % 9 === 8 ? concrete : (r + ti * 3) % 13 === 4 ? seat2 : seatHex); m.sweep(pts, d, y + t.rise, d + t.run, y + t.rise, concrete); }
        // stairways
        for (let i = 0; i < len; i += 2) { const q = pts[i], n = mid(pts[i], pts[Math.min(i + 1, len)], 0.5), tx = -n.nz, tz = n.nx, w = 0.55; for (let r = 0; r < t.rows; r++) { const d = t.d + r * t.run, y = t.y + r * t.rise, e = (dd, yy, s) => { const p = at(q, dd, yy); return [p[0] + tx * w * s, p[1], p[2] + tz * w * s]; }; m.quad(e(d - 0.02, y, -1), e(d - 0.02, y, 1), e(d - 0.02, y + t.rise + 0.01, 1), e(d - 0.02, y + t.rise + 0.01, -1), '#a3a7ab'); m.quad(e(d - 0.02, y + t.rise + 0.02, -1), e(d - 0.02, y + t.rise + 0.02, 1), e(d + t.run, y + t.rise + 0.02, 1), e(d + t.run, y + t.rise + 0.02, -1), '#b9bdc0'); } }
        if (ti === 0 && S.tiers[1]) { const e = t.d + t.rows * t.run, y = t.y + t.rows * t.rise, y1 = S.tiers[1].y - 2.1; (isNear ? glassN : glass).sweep(pts, e, y + 0.5, e, y1, '#ffffff', 12); m.sweep(pts, e, y, e, y + 0.5, dark); m.sweep(pts, e, y1, S.tiers[1].d, y1, '#2a2e36'); }
      });
      const m = isNear ? near : main;
      if (S.roof) {
        const F = S.roof, y0 = F.h + F.tilt, y1 = F.h, b = backD + 1.5; m.sweep(pts, backD, backY, backD, y1, '#4c5158'); m.sweep(pts, F.from, y0, b, y1, '#33373f'); m.sweep(pts, F.from, y0 + 0.9, b, y1 + 0.9, '#b9bfc6'); m.sweep(pts, F.from, y0 - 0.15, F.from, y0 + 0.95, def.color); m.sweep(pts, F.from - 0.03, y0 + 0.3, F.from - 0.03, y0 + 0.44, def.accent);
        for (let i = 0; i <= len; i++) { const q = pts[i]; m.quad(at(q, F.from, y0 - 1.3), at(q, b, y1 - 1.9), at(q, b, y1), at(q, F.from, y0), '#6b7178'); }                    // roof beams
        for (const f of [0.18, 0.42, 0.68]) { const d = lerp(F.from, b, f), y = lerp(y0, y1, f); m.sweep(pts, d, y - 0.7, d, y - 0.02, '#565c64'); }
        if (F.posts) for (let i = 1; i < len; i += 2) { const p = at(pts[i], backD * 0.72, 0); m.box(p[0] - 0.15, 0, p[2] - 0.15, p[0] + 0.15, y1 + 0.4, p[2] + 0.15, '#d8dbe0'); }
      } else m.sweep(pts, backD, backY, backD, backY + 1.4, dark);
      const hh = S.roof ? S.roof.h + 0.9 : backY + 1.4; m.sweep(pts, backD + 1.6, 0, backD + 1.6, hh, '#8d9298'); for (let i = 0; i <= len; i++) { const q = pts[i]; m.quad(at(q, backD + 1.6, 0), at(q, backD + 2.7, 0), at(q, backD + 2.3, hh), at(q, backD + 1.6, hh), steel); }
      if (!S.corners) for (const e of [pts[0], pts[len]]) for (const t of S.tiers) m.quad(at(e, t.d, 0), at(e, t.d + t.rows * t.run, 0), at(e, t.d + t.rows * t.run, t.y + t.rows * t.rise), at(e, t.d, t.y), '#6d737b');        // end walls of separate stands
    }
    // Tunnel under the far stand
    main.box(-2.6, 0, -BB - 0.6, 2.6, 2.9, -BB + 0.9, def.color); main.box(-2.0, 0, -BB + 0.75, 2.0, 2.4, -BB + 0.93, '#0b0c0e');
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1300, 1300), new THREE.MeshStandardMaterial({ color: S.corners ? '#4b4f52' : '#46553c', roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.09; const apron = new THREE.Mesh(new THREE.PlaneGeometry(136, 98), new THREE.MeshStandardMaterial({ color: '#3b4a3d', roughness: 0.95 })); apron.rotation.x = -Math.PI / 2; apron.position.y = -0.045; apron.receiveShadow = true; this.group.add(ground, apron);
    const pane = this.pane = new THREE.MeshStandardMaterial({ color: '#1d2a33', roughness: 0.12, metalness: 0.2, side: THREE.DoubleSide, emissive: '#ffd9a0', emissiveMap: windows(512, 64, 16, 1, 0.8, this.rng, ['#ffe3b8', '#ffd08c', '#fff1d8', '#d9b283'], '#1a1410'), emissiveIntensity: 0.12 + 0.85 * this.night }); pane.emissiveMap.wrapS = THREE.RepeatWrapping;
    const rib = this.ribbon = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, map: canvas(2048, 64, (g, w, h) => { const n = 2; for (let i = 0; i < n; i++) { g.fillStyle = def.color; g.fillRect(i * w / n, 0, w / n, h); g.fillStyle = inkFor(def.color, def.accent); g.font = `800 expanded 44px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(def.club.toUpperCase(), (i + 0.5) * w / n, 35, w / n - 60); } }) }); rib.map.wrapS = THREE.RepeatWrapping; rib.color.setScalar(0.75 + 0.35 * this.night);
    for (const [m, mat, g] of [[main, this.wall, this.group], [near, this.wall, this.nearGroup], [glass, pane, this.group], [glassN, pane, this.nearGroup], [band, rib, this.group], [bandN, rib, this.nearGroup]]) if (m.i.length) g.add(m.mesh(mat));
    // The roofs shade the ground: a hidden copy that only the sun's shadow map sees.
    if (S.roof && T.id !== 'night') { const c = new Mesher(); for (const [pts] of sections) c.sweep(pts, S.roof.from, S.roof.h + S.roof.tilt, backD + 1.5, S.roof.h, '#000'); const m = c.mesh(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })); m.castShadow = true; this.shade = m; this.group.add(m); }
    if (S.roof) { const W = Math.min(46, def.name.length * 2.3), t = canvas(1024, 64, (g, w, h) => { g.fillStyle = '#f4f6f5'; g.font = `800 expanded 52px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(def.name.toUpperCase(), w / 2, h / 2 + 3, w - 20); }), sign = new THREE.Mesh(new THREE.PlaneGeometry(W, W / 16), new THREE.MeshBasicMaterial({ map: t, transparent: true })); sign.material.color.setScalar(0.9); sign.position.set(0, S.roof.h + S.roof.tilt + 1.0 + W / 32, -BB - S.roof.from + 0.1); this.group.add(sign); }
  }

  people(S, parts, def, density) {
    const rng = new RNG(hashString(def.name) + 5), C = this.crowd, gap = 0.60 / Math.sqrt(density), fill = def.fill ?? 0.94, home = S.corners ? -50 : -48;
    for (const [pts, isNear] of this.sections) S.tiers.forEach((t, ti) => {
      for (let r = 0; r < t.rows; r++) {
        if (density < 0.5 && r % 2) continue; const d = t.d + (r + 0.5) * t.run, y = t.y + (r + 1) * t.rise;
        for (let i = 0; i + 1 < pts.length; i++) {
          const a = pts[i], b = pts[i + 1], x0 = a.x + a.nx * d, z0 = a.z + a.nz * d, x1 = b.x + b.nx * d, z1 = b.z + b.nz * d, len = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(len / gap);
          for (let k = 0; k < n; k++) {
            if (!rng.chance(fill)) continue; const f = (k + 0.5 + rng.range(-0.14, 0.14)) / n; if ((i % 2 ? 1 - f : f) * len < 0.8) continue;                       // keep the stairs clear
            const x = lerp(x0, x1, f), z = lerp(z0, z1, f), away = x > 40 && z < -18 && ti === 0, sing = away || (x < home && ti === 0);
            C.add(x, y, z, rng.next(), rng.next(), away ? WHO.away : WHO.home, S.roof ? clamp01((d - S.roof.from) / 14) * 0.42 : 0, sing || rng.chance(0.05), isNear && ti > 0);
          }
        }
      }
    });
    // Big flags among the singing sections.
    const t0 = S.tiers[0]; for (let i = 0; i < Math.round(16 * Math.min(1, density + 0.2)); i++) { const away = i % 5 === 4, r = rng.int(2, Math.max(3, t0.rows - 4)), d = t0.d + (r + 0.5) * t0.run, x = (away ? 1 : -1) * (A + d), z = away ? rng.range(-34, -20) : rng.range(-28, 28); C.flag(x, t0.y + (r + 1) * t0.rise + 1.7, z, away ? 1 : 0, rng.next(), rng.next()); }
    // Stewards along the front, photographers behind the boards at each end.
    for (let x = -46; x <= 46; x += 11.5) for (const z of [-BB + 0.7]) if (Math.abs(x) > 4) C.add(x + rng.range(-1, 1), 0, z, rng.next(), rng.next(), WHO.steward, 0, true, false);
    for (const s of [-1, 1]) for (let z = -26; z <= 26; z += 6.5) if (Math.abs(z) > 8) C.add(s * (A - 0.8), 0, z + rng.range(-1.5, 1.5), rng.next(), rng.next(), rng.chance(0.5) ? WHO.steward : WHO.staff, 0, rng.chance(0.5), false);
  }

  boards(T) {
    const tex = this.boardTex = boardTexture(), m = this.boardMat = new THREE.MeshBasicMaterial({ map: tex }), back = new THREE.MeshStandardMaterial({ color: '#23262d', roughness: 0.8 }); m.color.setScalar(T.id === 'night' ? 1.15 : T.id === 'dusk' ? 0.95 : 0.8);
    const X = PITCH.HL + 5, Z = PITCH.HW + 4.3, H = 0.92;
    const side = (len, x, z, ry, u0) => {
      const g = new THREE.PlaneGeometry(len, H), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * len / 58); const f = new THREE.Mesh(g, m); f.position.set(x, H / 2, z); f.rotation.y = ry; this.group.add(f);
      const b = new THREE.Mesh(new THREE.BoxGeometry(len, H, 0.12), back); b.position.set(x - Math.sin(ry) * 0.08, H / 2, z - Math.cos(ry) * 0.08); b.rotation.y = ry; b.castShadow = true; this.group.add(b);
    };
    side(X * 2 - 2, 0, -Z, 0, 0); side(X * 2 - 2, 0, Z, Math.PI, 0.3); for (const s of [-1, 1]) for (const k of [-1, 1]) side(Z - 6.5, s * X, k * (Z + 5.5) / 2, s < 0 ? Math.PI / 2 : -Math.PI / 2, 0.5 + k * 0.2); for (const s of [-1, 1]) side(10.5, s * (X + 0.6), 0, s < 0 ? Math.PI / 2 : -Math.PI / 2, 0.1);
  }

  /** Dugouts with the substitutes, and a coach at the edge of each technical area. */
  benches(def) {
    const glass = new THREE.MeshStandardMaterial({ color: '#b9d3df', transparent: true, opacity: 0.3, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false }), m = new Mesher(), C = this.crowd, rng = this.rng;
    for (const s of [-1, 1]) {
      const X = s * 13, Z = -40.6, roof = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 10, 14, 1, true, Math.PI * 0.98, Math.PI * 0.55), glass); roof.rotation.z = Math.PI / 2; roof.position.set(X, 0.45, Z); this.group.add(roof); m.box(X - 5, 0, Z - 1.3, X + 5, 0.34, Z + 0.3, '#2b3038');
      for (let i = 0; i < 9; i++) { const x = X - 4.2 + i * 1.05; m.box(x - 0.33, 0.34, Z - 0.95, x + 0.33, 0.62, Z - 0.35, def.color); m.box(x - 0.33, 0.62, Z - 1.05, x + 0.33, 1.42, Z - 0.92, def.color); if (i !== 8) C.add(x, 0.16, Z - 0.5, rng.next(), rng.next(), i < 2 ? WHO.staff : s < 0 ? WHO.subHome : WHO.subAway, 0.12, false, false); }
      C.add(X - s * 3.4, 0, Z + 2.9, 0.2 + s * 0.1, 0.55, WHO.staff, 0, true, false); C.add(X + s * 2.2, 0, Z + 2.3, 0.7, 0.35, WHO.staff, 0, true, false);
    }
    const o = m.mesh(this.wall); o.castShadow = true; this.group.add(o);
  }

  /** Two video screens that carry the score. */
  screens(S, def) {
    const c = this.screenC = document.createElement('canvas'); c.width = 512; c.height = 256; const t = this.screenT = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; this.screenM = new THREE.MeshBasicMaterial({ map: t }); this.screenM.color.setScalar(0.95 + 0.25 * this.night); const y = S.roof ? S.roof.h - (S.tiers[1] ? 6.5 : 3.2) : this.backY + 5.5, w = S.tiers.length > 1 || !S.roof ? 13 : 8.5, frame = new THREE.MeshStandardMaterial({ color: '#15171b', roughness: 0.6 });
    for (const [x, z] of S.corners ? [[A + this.backD * 0.42, -BB - this.backD * 0.30], [-A - this.backD * 0.42, -BB - this.backD * 0.30]] : [[A - 1.5, -BB + 1.5], [-A + 1.5, -BB + 1.5]]) { const g = new THREE.Group(), p = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 2), this.screenM), b = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, w / 2 + 0.6, 0.5), frame); b.position.z = -0.3; g.add(p, b); if (!S.corners) for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.4, y, 0.4), frame); l.position.set(s * w * 0.3, -y / 2, -0.35); g.add(l); } g.position.set(x, y, z); g.lookAt(0, 2, 6); this.group.add(g); }
    this.show(null);
  }
  /** s: { a, b, home, away, clock, colors: [a, b] } or null for the club's name. big: one word that fills the screen. */
  show(s, big = null) {
    const key = JSON.stringify([s, big]); if (key === this.screenKey) return; this.screenKey = key; const g = this.screenC.getContext('2d'), D = this.def; g.fillStyle = big ? D.color : '#0a0e10'; g.fillRect(0, 0, 512, 256); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f3f6f4';
    if (big) { g.fillStyle = inkFor(D.color, D.accent); g.font = `900 expanded 128px ${FONT}`; g.fillText(big, 256, 134, 480); }
    else if (!s) { g.fillStyle = D.color; g.fillRect(0, 0, 512, 256); g.fillStyle = inkFor(D.color, D.accent); g.font = `800 expanded 64px ${FONT}`; g.fillText(D.club, 256, 130, 470); }
    else { s.colors.forEach((c, i) => { g.fillStyle = c; g.fillRect(i ? 266 : 20, 34, 226, 12); }); g.fillStyle = '#f3f6f4'; g.font = `700 62px ${FONT}`; g.fillText(s.home, 133, 90, 220); g.fillText(s.away, 379, 90, 220); g.font = `800 104px ${FONT}`; g.fillText(`${s.a}`, 133, 174); g.fillText(`${s.b}`, 379, 174); g.font = `600 34px ${FONT}`; g.fillStyle = '#aebbb7'; g.fillText(s.clock, 256, 226); }
    this.screenT.needsUpdate = true;
  }

  /** Trees and the town outside. */
  beyond(S, T) {
    const rng = new RNG(hashString(this.def.name)), M = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0), r0 = this.backD + 78, day = T.id === 'day', haze = new THREE.Color(T.fog);
    const leaf = new THREE.IcosahedronGeometry(1, 3), lp = leaf.attributes.position, lc = new Float32Array(lp.count * 3); for (let i = 0; i < lp.count; i++) { v.fromBufferAttribute(lp, i); const k = 1 + 0.16 * Math.sin(v.x * 7 + 1) * Math.sin(v.y * 6) * Math.sin(v.z * 8 + 2) + 0.10 * Math.sin(v.x * 17 + v.z * 11) * Math.sin(v.y * 15 + 1), shade = 0.45 + 0.55 * clamp01((v.y + 1) / 1.6); lp.setXYZ(i, v.x * k, v.y * k, v.z * k); lc.fill(shade, i * 3, i * 3 + 3); } leaf.setAttribute('color', new THREE.BufferAttribute(lc, 3)); leaf.computeVertexNormals();
    const N = 210, tree = new THREE.InstancedMesh(leaf, new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true }), N * 2); for (let i = 0; i < N; i++) { const a = rng.range(0, 6.28), r = r0 + rng.range(0, 60), k = rng.range(3.2, 6.2), x = Math.cos(a) * r * 1.12, z = Math.sin(a) * r, c = col.set('#3a5528').lerp(new THREE.Color('#66743a'), rng.next() * 0.6).clone(); for (let j = 0; j < 2; j++) { M.compose(v.set(x + j * k * rng.range(-0.8, 0.8), k * (1.05 + j * 0.5), z + j * k * rng.range(-0.8, 0.8)), q.setFromAxisAngle(up, a + j), s.set(k * (1 - j * 0.3), k * (1.15 - j * 0.3), k * (1 - j * 0.3))); tree.setMatrixAt(i * 2 + j, M); tree.setColorAt(i * 2 + j, c); } } this.group.add(tree);
    // Houses and offices: windows keep their size whatever the building's.
    const lit = windows(512, 512, 16, 16, T.id === 'night' ? 0.42 : 0.2, rng, ['#ffdca0', '#ffc777', '#ffeccb', '#cfe2ff'], '#000000'); lit.wrapS = lit.wrapT = THREE.RepeatWrapping; const wall = canvas(512, 512, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#6d7680'; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) g.fillRect((x + 0.14) * 32, (y + 0.2) * 32, 23, 19); }); wall.wrapS = wall.wrapT = THREE.RepeatWrapping;
    const m = new Mesher(), C = new THREE.Color(); for (let i = 0; i < 230; i++) {
      const a = rng.range(0, 6.28), r = r0 + rng.range(70, 330), far = clamp01((r - r0 - 60) / 280), tall = rng.chance(0.16), h = tall ? rng.range(24, 46) : rng.range(7, 15), w = tall ? rng.range(14, 24) : rng.range(14, 34), d = w * rng.range(0.6, 1.1), t = rng.pick([0, 0.35, 0.9, 1.3]), cx = Math.cos(a) * r * 1.1, cz = Math.sin(a) * r, ct = Math.cos(t), sn = Math.sin(t), p = (x, y, z) => [cx + x * ct - z * sn, y, cz + x * sn + z * ct], color = '#' + C.set(rng.pick(['#8f8a82', '#a5a099', '#7b8088', '#9a8478', '#b3aca0'])).lerp(haze, 0.15 + 0.35 * far).getHexString(), u = rng.int(0, 15) / 16, sc = 1 / 56, face = (p0, p1, len) => m.quad(p(p0[0], 0, p0[1]), p(p1[0], 0, p1[1]), p(p1[0], h, p1[1]), p(p0[0], h, p0[1]), color, [u, u, u + len * sc, u, u + len * sc, u + h * sc, u, u + h * sc]);
      face([-w / 2, d / 2], [w / 2, d / 2], w); face([w / 2, d / 2], [w / 2, -d / 2], d); face([w / 2, -d / 2], [-w / 2, -d / 2], w); face([-w / 2, -d / 2], [-w / 2, d / 2], d); m.quad(p(-w / 2, h, d / 2), p(w / 2, h, d / 2), p(w / 2, h, -d / 2), p(-w / 2, h, -d / 2), color, [0, 0, 0.001, 0, 0.001, 0.001, 0, 0.001]);
    }
    this.group.add(m.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, map: wall, emissive: '#ffffff', emissiveMap: lit, emissiveIntensity: T.id === 'night' ? 0.7 : day ? 0 : 0.3 })));
  }

  lights(S, T, shadows, floods) {
    const r = document.createElement('canvas'); r.width = r.height = 128; const g = r.getContext('2d'), rg = g.createRadialGradient(64, 64, 0, 64, 64, 64); for (let i = 0; i <= 16; i++) { const x = i / 16; rg.addColorStop(x, `rgba(${Math.round(255 - 45 * x)},${Math.round(255 - 25 * x)},255,${((1 - x) ** 4 * 0.8 / (1 + 9 * x)).toFixed(4)})`); } g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    const gm = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(r), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: T.flood * 0.75, fog: false }), lamp = new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false }), steel = new THREE.MeshStandardMaterial({ color: '#6c737b', roughness: 0.7 }); lamp.color.set(T.flood > 0.2 ? '#f4f8ff' : '#aab4bd').multiplyScalar(T.flood > 0.2 ? 2 + 7 * T.flood : 0.9);
    const glow = (x, y, z, s) => { if (T.flood < 0.2) return; const k = new THREE.Sprite(gm); k.position.set(x, y, z); k.scale.setScalar(s); this.group.add(k); };
    if (S.lights === 'towers') for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * (A + this.backD * 0.8 + 6), z = sz * (BB + this.backD * 0.8 + 6), H = 44, m = new Mesher(), t = new THREE.Group(), leg = (dx, dz) => { const w = 0.22; m.quad([dx * 2.2 - w, 0, dz * 2.2], [dx * 2.2 + w, 0, dz * 2.2], [dx * 0.8 + w, H, dz * 0.8], [dx * 0.8 - w, H, dz * 0.8], '#8a9199'); m.quad([dx * 2.2, 0, dz * 2.2 - w], [dx * 2.2, 0, dz * 2.2 + w], [dx * 0.8, H, dz * 0.8 + w], [dx * 0.8, H, dz * 0.8 - w], '#8a9199'); };
      for (const a of [-1, 1]) for (const b of [-1, 1]) leg(a, b); for (let i = 0; i < 9; i++) { const y0 = i * H / 9, y1 = (i + 1) * H / 9, w0 = lerp(2.2, 0.8, i / 9), w1 = lerp(2.2, 0.8, (i + 1) / 9), k = 0.1; for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) { m.quad([ax * w0, y0 - k, az * w0], [ax * w0, y0 + k, az * w0], [bx * w1, y1 + k, bz * w1], [bx * w1, y1 - k, bz * w1], '#7d848c'); m.quad([ax * w1, y1 - k, az * w1], [ax * w1, y1 + k, az * w1], [bx * w1, y1 + k, bz * w1], [bx * w1, y1 - k, bz * w1], '#7d848c'); } } t.add(m.mesh(this.wall));
      const head = new THREE.Group(); head.add(new THREE.Mesh(new THREE.BoxGeometry(8.4, 5.8, 0.5), steel)); const L = new Mesher(); for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { const X = -3.4 + i * 1.36, Y = -2 + j * 1.34; L.quad([X - 0.5, Y - 0.5, 0.3], [X + 0.5, Y - 0.5, 0.3], [X + 0.5, Y + 0.5, 0.3], [X - 0.5, Y + 0.5, 0.3], '#fff'); } head.add(L.mesh(lamp));
      head.position.y = H + 2; head.lookAt(new THREE.Vector3(-x, -H * 0.6, -z).normalize().multiplyScalar(100).add(new THREE.Vector3(0, H, 0))); t.add(head); t.position.set(x, 0, z); this.group.add(t); glow(x * 0.985, H + 2, z * 0.985, 34); glow(x * 0.985, H + 2, z * 0.985, 12);
    } else {
      const y = S.roof.h + S.roof.tilt - 0.5, L = new Mesher(), f = S.roof.from - 0.1;
      for (const [x0, z0, x1, z1, n] of [[-46, -BB - f, 46, -BB - f, 12], [-A - f, -28, -A - f, 28, 7], [A + f, -28, A + f, 28, 7]]) for (let i = 0; i < n; i++) { const x = lerp(x0, x1, i / (n - 1)), z = lerp(z0, z1, i / (n - 1)), lx = z0 === z1; for (let k = -2; k <= 2; k++) { const o = k * 0.95; L.box(x + (lx ? o - 0.38 : -0.1), y - 0.3, z + (lx ? -0.1 : o - 0.38), x + (lx ? o + 0.38 : 0.1), y + 0.3, z + (lx ? 0.1 : o + 0.38), '#fff'); } glow(x, y, z + (lx ? 0.6 : 0), 11); } this.group.add(L.mesh(lamp));
    }
    this.hemi = new THREE.HemisphereLight(T.hemi[0], T.hemi[1], T.hemi[2] * (this.env ? 1 : 2.1)); this.group.add(this.hemi);
    const dirs = T.id === 'night' ? [[-0.62, 0.66, 0.46], [0.62, 0.66, 0.46], [0.62, 0.66, -0.46], [-0.62, 0.66, -0.46]] : [T.sun], share = T.id === 'night' ? [0.36, 0.36, 0.24, 0.24] : [1];
    this.dirs = dirs.map(d => new THREE.Vector3(...d).normalize()); this.suns = dirs.map((d, i) => { const l = new THREE.DirectionalLight(T.sunColor, T.sunI * share[i]); l.shadow.bias = -0.0005; l.shadow.normalBias = 0.03; this.group.add(l, l.target); return l; }); this.sun = this.suns[0]; this.setShadows(shadows, floods);
  }
  /** size: shadow map resolution, 0 for none. floods: how many of the four floodlights throw shadows at night. */
  setShadows(size, floods) { this.shadowSize = size; this.suns.forEach((l, i) => { l.castShadow = size > 0 && i < floods; const n = this.suns.length > 1 ? Math.max(1024, size / 2) : size || 512; l.shadow.mapSize.set(n, n); l.shadow.radius = (this.T.soft || 1) * (this.suns.length > 1 ? 1.6 : 1.8); l.shadow.map?.dispose(); l.shadow.map = null; }); this.area = 0; }
  /** Keep the shadow maps centred on the action, snapped to texels so edges do not crawl. half: half the width that needs shadows. */
  focus(x, z, half = 46) {
    if (Math.abs(half - this.area) > 0.5) { this.area = half; for (const l of this.suns) { const c = l.shadow.camera; c.left = -half; c.right = half; c.top = half * 0.76; c.bottom = -half * 0.76; c.near = 10; c.far = 190; c.updateProjectionMatrix(); } }
    const s = half * 2 / this.sun.shadow.mapSize.x * 4, lx = Math.max(0, PITCH.HL + 14 - half), lz = Math.max(0, PITCH.HW + 14 - half * 0.76), fx = Math.round(THREE.MathUtils.clamp(x, -lx, lx) / s) * s, fz = Math.round(THREE.MathUtils.clamp(z, -lz, lz) / s) * s;
    this.suns.forEach((l, i) => { l.target.position.set(fx, 0, fz); l.position.copy(this.dirs[i]).multiplyScalar(95).add(l.target.position); });
  }

  update(dt, camera) {
    this.t += dt; this.crowd.update(this.t, this.excite, this.exciteAway); const f = this.t % 9;
    this.boardTex.offset.x = (Math.floor(this.t / 9) + Math.min(1, Math.max(0, f - 7.8) / 1.2) ** 2 * (3 - 2 * Math.min(1, Math.max(0, f - 7.8) / 1.2))) / SPONSORS.length; this.ribbon.map.offset.x = -this.t * 0.012; this.sky.update(dt, camera);
  }
  dispose() {
    this.scene.remove(this.group); this.scene.environment = null; this.sky.dispose(); this.crowd.dispose();
    this.group.traverse(o => { o.geometry?.dispose(); if (o.material) for (const m of [o.material].flat()) { m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); } }); for (const l of this.suns) l.shadow.map?.dispose();
  }
}
export { TIMES } from './sky.js';
