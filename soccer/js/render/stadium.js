// stadium.js - stands, roofs, crowd, floodlights, advertising boards, sky and light for each ground.
import * as THREE from '../../vendor/three.module.min.js';
import { PITCH } from '../sim/constants.js';
import { RNG, clamp01, lerp, hashString } from '../core/math.js';
import { FONT } from './kits.js';

export const TIMES = {
  day: { name: 'Afternoon', sun: [0.42, 0.78, 0.46], sunColor: '#fff1d6', sunI: 3.3, hemi: ['#cfe4ff', '#5d6f4a', 1.25], sky: ['#3f86d6', '#a9d0f2', '#dbeaf5'], cloud: 0.75, fog: '#bfd8ea', flood: 0, exposure: 0.95, crowd: 0.95, net: 1 },
  dusk: { name: 'Evening', sun: [-0.72, 0.42, 0.34], sunColor: '#ffcf9e', sunI: 3.3, hemi: ['#c3c8ea', '#66705a', 1.7], sky: ['#26406f', '#d98a6a', '#f6c48a'], cloud: 0.55, fog: '#c99a86', flood: 0.75, exposure: 1.02, crowd: 0.72, net: 0.95 },
  night: { name: 'Night', sun: [-0.34, 0.9, 0.42], sunColor: '#eef4ff', sunI: 3.1, hemi: ['#a3b6dc', '#56634f', 1.5], sky: ['#050914', '#0d1830', '#1b2a49'], cloud: 0.12, fog: '#10192c', flood: 1, exposure: 1.05, crowd: 0.6, net: 0.95 },
};

// Four families of ground. Every club's stadium picks one plus its own colours and mowing pattern.
const STYLES = {
  bowl: { tiers: [{ d: 0, y: 1.3, rows: 20, run: 0.84, rise: 0.42 }, { d: 18.4, y: 14.2, rows: 17, run: 0.82, rise: 0.56 }], roof: { from: 7, h: 29, tilt: 2.2 }, corners: true, lights: 'roof' },
  classic: { tiers: [{ d: 0, y: 1.2, rows: 17, run: 0.84, rise: 0.42 }, { d: 14.8, y: 11.4, rows: 11, run: 0.82, rise: 0.52 }], roof: { from: 5, h: 21, tilt: 1.2, posts: true }, corners: false, lights: 'towers' },
  amphitheatre: { tiers: [{ d: 0, y: 1.4, rows: 34, run: 0.86, rise: 0.45 }], roof: null, corners: true, lights: 'towers' },
  compact: { tiers: [{ d: 0, y: 1.0, rows: 14, run: 0.84, rise: 0.42 }], roof: { from: 2.5, h: 11.5, tilt: 0.8, posts: true }, corners: false, lights: 'towers' },
};
export function stadiumFor(team) {
  const h = hashString(team.stadium);
  const style = team.capacity > 52000 ? 'bowl' : team.capacity > 36000 ? (h % 2 ? 'classic' : 'amphitheatre') : team.capacity > 24000 ? 'classic' : 'compact';
  return { id: team.id, name: team.stadium, capacity: team.capacity, style, mowing: h % 4, color: team.kits[0].a, accent: team.kits[0].b };
}

const A = 61.5, BB = 42.5, CR = 9;                                                       // inner edge of the stands
/** Walk round the inside of the bowl. Each point has a position and an outward normal, so it can be offset. */
function ring(corners) {
  const parts = { far: [], near: [], left: [], right: [], c: [] }, step = 6;
  const line = (list, x0, z0, x1, z1, nx, nz) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / step); for (let i = 0; i <= n; i++) list.push({ x: lerp(x0, x1, i / n), z: lerp(z0, z1, i / n), nx, nz }); };
  const ex = corners ? A - CR : A - 5, ez = corners ? BB - CR : BB - 4;
  line(parts.far, -ex, -BB, ex, -BB, 0, -1); line(parts.right, A, -ez, A, ez, 1, 0); line(parts.near, ex, BB, -ex, BB, 0, 1); line(parts.left, -A, ez, -A, -ez, -1, 0);
  if (corners) for (const [cx, cz, a0] of [[ex, -ez, -Math.PI / 2], [ex, ez, 0], [-ex, ez, Math.PI / 2], [-ex, -ez, Math.PI]]) { const l = []; for (let i = 0; i <= 6; i++) { const a = a0 + i / 6 * Math.PI / 2, nx = Math.cos(a), nz = Math.sin(a); l.push({ x: cx + nx * CR, z: cz + nz * CR, nx, nz }); } l.near = cz > 0; parts.c.push(l); }
  return parts;
}

class Mesher {
  constructor() { this.p = []; this.c = []; this.i = []; this.col = new THREE.Color(); }
  quad(a, b, c, d, color) { const n = this.p.length / 3; this.p.push(...a, ...b, ...c, ...d); this.col.set(color); for (let k = 0; k < 4; k++) this.c.push(this.col.r, this.col.g, this.col.b); this.i.push(n, n + 1, n + 2, n, n + 2, n + 3); }
  /** Sweep a profile segment (d0,y0)-(d1,y1) along the ring points. */
  sweep(pts, d0, y0, d1, y1, color) { for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], at = (q, d, y) => [q.x + q.nx * d, y, q.z + q.nz * d]; this.quad(at(a, d0, y0), at(b, d0, y0), at(b, d1, y1), at(a, d1, y1), color); } }
  mesh(mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeVertexNormals(); return new THREE.Mesh(g, mat); }
}

const SPONSORS = [['KORVO TYRES', '#ffcf33', '#17181c'], ['BRIGHTFERN TEA', '#0f5b43', '#f5efdc'], ['EIGHT-BIT SUNDAY', '#ff4b2b', '#fff6e4'], ['OAKHOLLOW BANK', '#1d2f6f', '#ffffff'], ['ZIPPLE', '#f4f1e8', '#e2356b'], ['NIMBUS & SON', '#23262e', '#8fe3ff'], ['PADDLEWICK TOOLS', '#d9e021', '#1b1d22'], ['MOONCRATE', '#5a2ec4', '#ffe9a8']];
function boardTexture() {
  const c = document.createElement('canvas'); c.width = 4096; c.height = 64; const g = c.getContext('2d'), w = 4096 / SPONSORS.length;
  SPONSORS.forEach(([t, bg, fg], i) => { g.fillStyle = bg; g.fillRect(i * w, 0, w + 1, 64); g.fillStyle = fg; g.font = `800 condensed 50px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, (i + 0.5) * w, 34, w - 40); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

export class Stadium {
  constructor(scene, def, time, { density = 1, awayColor = '#ffffff' } = {}) {
    this.group = new THREE.Group(); scene.add(this.group); this.scene = scene; this.def = def; this.disposables = [];
    this.nearGroup = new THREE.Group(); this.group.add(this.nearGroup);                      // hidden while the main camera sits inside it
    this.t = 0; this.excite = 0.12; this.exciteAway = 0.1;
    const S = STYLES[def.style], T = this.T = TIMES[time], parts = ring(S.corners);
    this.buildStands(S, parts, def, T);
    this.buildCrowd(S, parts, def, T, density, awayColor);
    this.buildBoards(T); this.buildExtras(def);
    this.buildLights(S, T);
    this.buildSky(T);
  }

  buildStands(S, parts, def, T) {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const seat = new THREE.Color(def.color).lerp(new THREE.Color('#2b2f38'), 0.25), concrete = '#8b8f94', dark = '#4a4e55';
    const seatHex = '#' + seat.getHexString();
    const main = new Mesher(), near = new Mesher();
    const sections = [[parts.far, 0], [parts.left, 0], [parts.right, 0], [parts.near, 1], ...parts.c.map(l => [l, l.near ? 1 : 0])];
    const top = S.tiers[S.tiers.length - 1], backD = top.d + top.rows * top.run, backY = top.y + top.rows * top.rise;
    this.roofGroup = near;
    for (const [pts, isNear] of sections) {
      S.tiers.forEach((t, ti) => {
        const m = isNear && ti > 0 ? near : main;
        m.sweep(pts, t.d, ti ? t.y - 2.1 : 0, t.d, t.y, ti ? '#22262e' : dark);                          // front wall or balcony
        for (let r = 0; r < t.rows; r++) { const d = t.d + r * t.run, y = t.y + r * t.rise; m.sweep(pts, d, y, d, y + t.rise, r % 9 === 8 ? concrete : seatHex); m.sweep(pts, d, y + t.rise, d + t.run, y + t.rise, concrete); }
        if (ti === 0 && S.tiers[1]) { const e = t.d + t.rows * t.run, y = t.y + t.rows * t.rise; m.sweep(pts, e, y, e, S.tiers[1].y - 2.1, '#2a2e36'); m.sweep(pts, t.d + t.rows * t.run, S.tiers[1].y - 2.1, S.tiers[1].d, S.tiers[1].y - 2.1, '#2a2e36'); }
      });
      const m = isNear ? near : main;
      if (S.roof) {
        const R = S.roof, y0 = R.h + R.tilt, y1 = R.h;
        m.sweep(pts, backD, backY, backD, y1, '#5b6068');
        m.sweep(pts, R.from, y0, backD + 1.5, y1, '#3b4049'); m.sweep(pts, R.from, y0 + 0.9, backD + 1.5, y1 + 0.9, '#c7ccd2'); m.sweep(pts, R.from, y0, R.from, y0 + 0.9, def.color);
        if (R.posts) for (let i = 1; i < pts.length - 1; i += 2) { const p = pts[i], q = backD * 0.72, x = p.x + p.nx * q, z = p.z + p.nz * q; m.quad([x - 0.16, 0, z], [x + 0.16, 0, z], [x + 0.16, y1 + 0.4, z], [x - 0.16, y1 + 0.4, z], '#d8dbe0'); }
      } else m.sweep(pts, backD, backY, backD, backY + 1.4, dark);
      if (!S.corners) for (const e of [pts[0], pts[pts.length - 1]]) {                                   // end walls of separate stands
        for (const t of S.tiers) { const at = (d, y) => [e.x + e.nx * d, y, e.z + e.nz * d]; m.quad(at(t.d, 0), at(t.d + t.rows * t.run, 0), at(t.d + t.rows * t.run, t.y + t.rows * t.rise), at(t.d, t.y), '#777d85'); }
      }
    }
    // Ground outside the turf
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(420, 380), new THREE.MeshLambertMaterial({ color: '#4a4f52' })); apron.rotation.x = -Math.PI / 2; apron.position.y = -0.06; this.group.add(apron);
    this.group.add(main.mesh(mat)); this.nearGroup.add(near.mesh(mat));
    this.backD = backD; this.backY = backY; this.S = S;
    if (!S.corners) this.trees();
  }

  trees() {
    const rng = new RNG(hashString(this.def.name)), geo = new THREE.IcosahedronGeometry(1, 1), mat = new THREE.MeshLambertMaterial({ color: '#3e5f3a' }), n = 90, m = new THREE.InstancedMesh(geo, mat, n), M = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let i = 0; i < n; i++) { const a = rng.range(0, 6.28), r = rng.range(92, 130), s = rng.range(4, 8); M.compose(new THREE.Vector3(Math.cos(a) * r * 1.15, s * 0.9, Math.sin(a) * r), q, new THREE.Vector3(s, s * 1.25, s)); m.setMatrixAt(i, M); }
    this.group.add(m);
  }

  buildCrowd(S, parts, def, T, density, awayColor) {
    const rng = new RNG(hashString(def.name) + 5), pos = [], seed = [], nearPos = [], nearSeed = [];
    const gap = 0.74 / Math.sqrt(density), fill = 0.93;
    const addTier = (pts, t, isNear, ti) => {
      const segs = []; let L = 0; for (let i = 0; i + 1 < pts.length; i++) segs.push([pts[i], pts[i + 1]]);
      for (let r = 0; r < t.rows; r++) {
        if (density < 0.5 && r % 2) continue;
        const d = t.d + (r + 0.55) * t.run, y = t.y + (r + 1) * t.rise;
        for (const [a, b] of segs) {
          const x0 = a.x + a.nx * d, z0 = a.z + a.nz * d, x1 = b.x + b.nx * d, z1 = b.z + b.nz * d, len = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(len / gap);
          for (let k = 0; k < n; k++) {
            if (!rng.chance(fill)) continue;
            const f = (k + 0.5 + rng.range(-0.2, 0.2)) / n, x = lerp(x0, x1, f), z = lerp(z0, z1, f);
            const away = x > 40 && z < -18 && ti === 0 ? 1 : 0;                                     // the visiting corner
            const covered = S.roof ? clamp01((d - S.roof.from) / 14) * 0.45 : 0;
            (isNear && ti > 0 ? nearPos : pos).push(x, y, z); (isNear && ti > 0 ? nearSeed : seed).push(rng.next(), rng.next(), away, covered);
          }
        }
      }
    };
    for (const [pts, isNear] of [[parts.far, 0], [parts.left, 0], [parts.right, 0], [parts.near, 1], ...parts.c.map(l => [l, l.near ? 1 : 0])]) S.tiers.forEach((t, ti) => addTier(pts, t, isNear, ti));
    this.cu = { uTime: { value: 0 }, uEx: { value: new THREE.Vector2(0.1, 0.1) }, uHome: { value: new THREE.Color(def.color) }, uHome2: { value: new THREE.Color(def.accent) }, uAway: { value: new THREE.Color(awayColor) }, uLight: { value: T.crowd }, uTint: { value: new THREE.Color(T.sunColor) }, uFog: { value: new THREE.Color(T.fog) } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.cu, side: THREE.DoubleSide,
      vertexShader: `attribute vec3 iPos; attribute vec4 iSeed; uniform float uTime; uniform vec2 uEx; varying vec2 vUv; flat varying vec4 vS; varying float vE, vF;
        void main(){ vUv = uv; vS = iSeed; float ex = iSeed.z > .5 ? uEx.y : uEx.x; float ph = iSeed.x * 40.;
          vE = smoothstep(iSeed.y * .8 + .12, iSeed.y * .8 + .3, ex);
          vec3 r = normalize(cross(vec3(0., 1., 0.), cameraPosition - iPos)); if (dot(r, r) < .1) r = vec3(1., 0., 0.);
          float hop = vE * abs(sin(uTime * (5.5 + iSeed.y * 2.) + ph)) * .26, sway = sin(uTime * (1.1 + iSeed.y) + ph) * .035 * (1. + ex * 2.);
          vec3 p = iPos + r * ((uv.x - .5) * .92 + sway * uv.y) + vec3(0., uv.y * 1.24 - .1 + hop + vE * .12, 0.);
          vec4 mv = viewMatrix * vec4(p, 1.); vF = smoothstep(60., 260., -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 vUv; flat varying vec4 vS; varying float vE, vF; uniform vec3 uHome, uHome2, uAway, uTint, uFog; uniform float uLight, uTime;
        float hash(float n){ return fract(sin(n * 91.7) * 43758.5); }
        void main(){ vec2 p = (vUv - vec2(.5, 0.)) * vec2(.92, 1.24); float a = vS.x, b = vS.y;
          float head = length((p - vec2(0., .80)) * vec2(1.12, .92)) - .098;
          vec2 q = abs(p - vec2(0., .36)) - vec2(.17 - p.y * .03, .30); float body = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .05;
          float armA = mix(.1, 1.25, vE); vec2 s = vec2(abs(p.x) - .19, p.y - .60); float ang = vE * 2.6 - .1 + .3 * sin(uTime * 7. + a * 30.) * vE; vec2 dir = vec2(sin(ang) * .5 + .1, -cos(ang)); float t = clamp(dot(s, dir), 0., .40); float arm = length(s - dir * t) - .048;
          float d = min(min(head, body), arm); if (d > 0.) discard;
          float r = hash(a * 7. + b); vec3 shirt = vS.z > .5 ? (r < .75 ? uAway : vec3(.85)) : r < .34 ? uHome : r < .42 ? uHome2 * .85 : r < .50 ? vec3(.62, .62, .60) : r < .68 ? vec3(.05, .055, .07) : r < .80 ? vec3(.07, .10, .19) : r < .88 ? vec3(.30, .05, .05) : vec3(.24, .19, .14) * (.4 + b);
          shirt = mix(shirt, vec3(dot(shirt, vec3(.3, .6, .1))), .18);
          shirt *= .72 + .4 * hash(b * 31.);
          vec3 skin = mix(vec3(.62, .36, .22), vec3(.16, .08, .05), hash(a * 13. + 2.) * hash(b * 5. + 1.));
          vec3 hair = mix(vec3(.03, .02, .02), vec3(.20, .11, .05), hash(a * 3.));
          vec3 c = head < 0. ? (p.y > .83 ? hair : skin) : (arm < 0. && body > 0. ? (t > .16 ? skin : shirt) : shirt);
          if (body < 0. && head > 0. && p.y > .50 && p.y < .60 && hash(a * 17.) < .3) c = vS.z > .5 ? uAway : uHome;                 // scarves
          c *= (.62 + .5 * p.y) * (1. - vS.w) * (body < 0. && head > 0. ? 1. - .35 * smoothstep(.05, .2, abs(p.x)) : 1.);
          c *= uLight * mix(vec3(1.), uTint, .4) * 1.25; gl_FragColor = vec4(mix(c, uFog, vF * .28), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const make = (P, Q) => { const g = new THREE.InstancedBufferGeometry(); const b = new THREE.PlaneGeometry(1, 1); g.index = b.index; g.setAttribute('position', b.attributes.position); g.setAttribute('uv', b.attributes.uv); g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(P), 3)); g.setAttribute('iSeed', new THREE.InstancedBufferAttribute(new Float32Array(Q), 4)); g.instanceCount = P.length / 3; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m; };
    this.group.add(make(pos, seed)); if (nearPos.length) this.nearGroup.add(make(nearPos, nearSeed));
    this.crowdCount = (pos.length + nearPos.length) / 3;
  }

  buildBoards(T) {
    const tex = this.boardTex = boardTexture(), m = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: new THREE.Color().setScalar(T.flood ? 0.82 : 0.92) }), back = new THREE.MeshLambertMaterial({ color: '#23262d' });
    const X = PITCH.HL + 5, Z = PITCH.HW + 4.3, H = 0.92;
    const side = (len, x, z, ry, u0) => {
      const g = new THREE.PlaneGeometry(len, H); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * len / 58);
      const f = new THREE.Mesh(g, m); f.position.set(x, H / 2, z); f.rotation.y = ry; this.group.add(f);
      const b = new THREE.Mesh(new THREE.BoxGeometry(len, H, 0.12), back); b.position.set(x - Math.sin(ry) * 0.08, H / 2, z - Math.cos(ry) * 0.08); b.rotation.y = ry; b.castShadow = true; this.group.add(b);
    };
    side(X * 2 - 2, 0, -Z, 0, 0); side(X * 2 - 2, 0, Z, Math.PI, 0.3);
    for (const s of [-1, 1]) for (const k of [-1, 1]) side(Z - 6.5, s * X, k * (Z + 5.5) / 2, s < 0 ? Math.PI / 2 : -Math.PI / 2, 0.5 + k * 0.2);
    for (const s of [-1, 1]) side(10.5, s * (X + 0.6), 0, s < 0 ? Math.PI / 2 : -Math.PI / 2, 0.1);
  }

  buildExtras(def) {
    const glass = new THREE.MeshStandardMaterial({ color: '#b9d3df', transparent: true, opacity: 0.35, roughness: 0.2, side: THREE.DoubleSide, depthWrite: false }), dark = new THREE.MeshLambertMaterial({ color: '#2b3038' }), seat = new THREE.MeshLambertMaterial({ color: def.color });
    for (const s of [-1, 1]) {                                                                         // team benches, far side
      const g = new THREE.Group(), roof = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 9, 14, 1, true, Math.PI * 0.98, Math.PI * 0.55), glass); roof.rotation.z = Math.PI / 2; roof.position.y = 0.45; g.add(roof);
      const base = new THREE.Mesh(new THREE.BoxGeometry(9, 0.4, 1.3), dark); base.position.set(0, 0.2, -0.6); g.add(base);
      for (let i = 0; i < 9; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.95, 0.5), seat); c.position.set(-4 + i, 0.82, -0.75); g.add(c); }
      g.position.set(s * 14, 0, -40.4); this.group.add(g);
    }
  }

  buildLights(S, T) {
    this.glows = [];
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.12, 'rgba(235,243,255,.75)'); r.addColorStop(0.4, 'rgba(200,220,255,.16)'); r.addColorStop(1, 'rgba(200,220,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    const gm = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: T.flood * 0.8 });
    const lamp = new THREE.MeshBasicMaterial({ color: T.flood ? '#ffffff' : '#c9d2da' }), steel = new THREE.MeshLambertMaterial({ color: '#7b828b' });
    const glow = (x, y, z, s) => { if (!T.flood) return; const k = new THREE.Sprite(gm); k.position.set(x, y, z); k.scale.setScalar(s); this.group.add(k); };
    if (S.lights === 'towers') {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const x = sx * (A + this.backD * 0.8 + 6), z = sz * (BB + this.backD * 0.8 + 6), H = 42, t = new THREE.Group();
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.1, H, 8), steel); pole.position.y = H / 2; t.add(pole);
        const head = new THREE.Group(); const plate = new THREE.Mesh(new THREE.BoxGeometry(8, 5.4, 0.5), steel); head.add(plate);
        for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.5, 10), lamp); l.position.set(-3 + i * 1.5, -1.8 + j * 1.2, 0.3); head.add(l); }
        head.position.y = H; head.lookAt(new THREE.Vector3(-x, -H * 0.6, -z).normalize().multiplyScalar(100).add(new THREE.Vector3(0, H, 0))); t.add(head);
        t.position.set(x, 0, z); this.group.add(t); glow(x * 0.985, H, z * 0.985, 30); glow(x * 0.985, H, z * 0.985, 11);
      }
    } else {
      const y = S.roof.h + S.roof.tilt + 0.3;
      for (const [x0, z0, x1, z1, n, near] of [[-46, -BB - S.roof.from + 0.4, 46, -BB - S.roof.from + 0.4, 9, 0], [-A - S.roof.from + 0.4, -28, -A - S.roof.from + 0.4, 28, 5, 0], [A + S.roof.from - 0.4, -28, A + S.roof.from - 0.4, 28, 5, 0]])
        for (let i = 0; i < n; i++) { const x = lerp(x0, x1, i / (n - 1)), z = lerp(z0, z1, i / (n - 1)), b = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x1 - x0) > 1 ? 4.6 : 0.4, 0.55, Math.abs(x1 - x0) > 1 ? 0.4 : 4.6), lamp); b.position.set(x, y, z); this.group.add(b); glow(x, y, z + (Math.abs(x1 - x0) > 1 ? 0.6 : 0), 11); }
    }
    this.hemi = new THREE.HemisphereLight(T.hemi[0], T.hemi[1], T.hemi[2]); this.group.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(T.sunColor, T.sunI); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -46; sc.right = 46; sc.top = 34; sc.bottom = -34; sc.near = 10; sc.far = 190; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 2.2;
    this.group.add(sun, sun.target);
  }
  /** Keep the shadow map centred on the action, snapped to texels so edges do not crawl. */
  focus(x, z) {
    const s = 46 * 2 / 2048 * 4, fx = Math.round(THREE.MathUtils.clamp(x, -34, 34) / s) * s, fz = Math.round(THREE.MathUtils.clamp(z, -14, 14) / s) * s, d = this.T.sun, l = Math.hypot(...d);
    this.sun.target.position.set(fx, 0, fz); this.sun.position.set(fx + d[0] / l * 95, d[1] / l * 95, fz + d[2] / l * 95);
  }

  buildSky(T) {
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: new THREE.Color(T.sky[0]) }, b: { value: new THREE.Color(T.sky[1]) }, c: { value: new THREE.Color(T.sky[2]) }, k: { value: T.cloud }, t: { value: 0 } },
      vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 v; uniform vec3 a, b, c; uniform float k, t;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
        void main(){ vec3 d = normalize(v); float y = max(d.y, 0.); vec3 s = mix(mix(c, b, smoothstep(0., .22, y)), a, smoothstep(.14, .75, y));
          vec2 p = d.xz / (y + .12) * 1.3 + t * .004; float f = n(p) * .5 + n(p * 2.1) * .28 + n(p * 4.3) * .15 + n(p * 9.) * .07;
          s = mix(s, mix(c, vec3(1.), .55), smoothstep(.5, .78, f) * k * smoothstep(.02, .2, y)); gl_FragColor = vec4(s, 1.);
          #include <colorspace_fragment>
        }`,
    });
    const s = this.sky = new THREE.Mesh(new THREE.SphereGeometry(420, 24, 16), m); s.renderOrder = -10; this.group.add(s);
    this.scene.fog = new THREE.Fog(T.fog, 130, 620); this.scene.background = null;
  }

  update(dt, camera) {
    this.t += dt; this.cu.uTime.value = this.t; this.cu.uEx.value.set(this.excite, this.exciteAway);
    this.boardTex.offset.x = (Math.floor(this.t / 9) + Math.min(1, Math.max(0, (this.t % 9) - 7.8) / 1.2) ** 2 * (3 - 2 * Math.min(1, Math.max(0, (this.t % 9) - 7.8) / 1.2))) / SPONSORS.length;
    this.sky.material.uniforms.t.value = this.t; this.sky.position.copy(camera.position).setY(0);
  }
  dispose() {
    this.scene.remove(this.group);
    this.group.traverse(o => { o.geometry?.dispose(); if (o.material) for (const m of [o.material].flat()) { m.map?.dispose(); m.dispose(); } });
    this.sun.shadow.map?.dispose();
  }
}
