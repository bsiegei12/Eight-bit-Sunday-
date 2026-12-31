// pitch.js - the playing surface, goals with moving nets, corner flags and the ball.
import * as THREE from '../../vendor/three.module.min.js';
import { PITCH, GOAL, BALL_R } from '../sim/constants.js';
import { RNG } from '../core/math.js';

/** Tileable value noise used by the turf shader. */
function noiseTexture() {
  const n = 256, rng = new RNG(11), d = new Uint8Array(n * n * 4), lat = [8, 32, 128].map(s => ({ s, v: Float32Array.from({ length: s * s }, () => rng.next()) }));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const ch = lat.map(({ s, v }) => { const fx = x / n * s, fy = y / n * s, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, w = fy - j, g = (a, b) => v[(b % s) * s + (a % s)], e = u * u * (3 - 2 * u), f = w * w * (3 - 2 * w); return (g(i, j) * (1 - e) + g(i + 1, j) * e) * (1 - f) + (g(i, j + 1) * (1 - e) + g(i + 1, j + 1) * e) * f; });
    const k = (y * n + x) * 4; d[k] = ch[0] * 255; d[k + 1] = ch[1] * 255; d[k + 2] = ch[2] * 255; d[k + 3] = rng.next() * 255;
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

export const MOWING = ['bands', 'checks', 'diagonal', 'rings'];

export function createPitch({ mowing = 0, wear = 0.4 } = {}) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0 });
  const uniforms = { uNoise: { value: noiseTexture() }, uMow: { value: mowing }, uWear: { value: wear }, uWet: { value: 0 } };
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; uniform sampler2D uNoise; uniform int uMow; uniform float uWear;
      float seg(vec2 p, vec2 a, vec2 b){ vec2 q = clamp(p, a, b); return length(p - q); }
      float lines(vec2 P){
        vec2 q = abs(P); float d = 1e3;
        d = min(d, seg(q, vec2(0., 34.), vec2(52.5, 34.)));
        d = min(d, seg(q, vec2(52.5, 0.), vec2(52.5, 34.)));
        d = min(d, seg(q, vec2(0.), vec2(0., 34.)));
        d = min(d, abs(length(P) - 9.15));
        d = min(d, max(0., length(P) - .09));
        d = min(d, seg(q, vec2(36., 0.), vec2(36., 20.16)));
        d = min(d, seg(q, vec2(36., 20.16), vec2(52.5, 20.16)));
        d = min(d, seg(q, vec2(47., 0.), vec2(47., 9.16)));
        d = min(d, seg(q, vec2(47., 9.16), vec2(52.5, 9.16)));
        d = min(d, max(0., length(q - vec2(41.5, 0.)) - .07));
        if (q.x < 36.) d = min(d, abs(length(q - vec2(41.5, 0.)) - 9.15));
        if (q.x < 52.5 && q.y < 34.) d = min(d, abs(length(q - vec2(52.5, 34.)) - 1.));
        return d;
      }`).replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec2 P = vW.xz, q = abs(P);
        vec3 n1 = texture2D(uNoise, P * .011).rgb, n2 = texture2D(uNoise, P * .083 + .3).rgb, n3 = texture2D(uNoise, P * .9).rgb, n4 = texture2D(uNoise, P * vec2(3.1, 2.3)).rgb;
        float px = max(fwidth(P.x), fwidth(P.y)), w = px * .6 + .06;
        float s;
        #define BAND(c, k) (smoothstep(-w, w, sin((c) * 3.14159265 / k) * k / 3.14159265))
        if (uMow == 1) { float a = BAND(P.x + 52.5, 5.8333), b = BAND(P.y + 34., 5.6667); s = a * .5 + b * .5; }
        else if (uMow == 2) s = BAND(P.x * .8 + P.y * .6, 5.);
        else if (uMow == 3) s = BAND(length(P) - 9.15, 4.575);
        else s = BAND(P.x + 52.5, 5.8333);
        if (q.x > 54. || q.y > 35.5) s = .35;
        vec3 dark = vec3(.052, .165, .040), light = vec3(.088, .235, .056);
        vec3 c = mix(dark, light, s);
        c *= .80 + .28 * n1.r + .16 * n2.g;
        c *= .74 + .34 * n3.b + .22 * n4.b;
        c = mix(c, c * vec3(1.18, 1.05, .70), smoothstep(.45, .9, n1.g) * .35);
        // Tired turf: goalmouths, the centre spot, the strip the assistants run.
        float gm = exp(-dot((q - vec2(50.6, 0.)) * vec2(.36, .24), (q - vec2(50.6, 0.)) * vec2(.36, .24))) + .5 * exp(-dot(P, P) * .06) + .35 * exp(-pow((q.y - 35.2) * 1.6, 2.));
        c = mix(c, vec3(.155, .125, .062) * (.7 + .6 * n3.g), clamp(gm * uWear * smoothstep(.25, .75, n2.r * .6 + n3.g * .5) * 1.25, 0., .8));
        float d = lines(P), a = clamp((.06 + px * .5 - d) / max(px, .004), 0., 1.) * min(1., .13 / max(px, .02) + .25);
        c = mix(c, vec3(.80, .83, .78) * (.86 + .2 * n3.b), a * (.86 + .14 * n4.r));
        diffuseColor.rgb = c;
      }`);
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.L + 24, PITCH.W + 24), mat);
  mesh.rotation.x = -Math.PI / 2; mesh.receiveShadow = true; mesh.userData.uniforms = uniforms;
  return mesh;
}

// ---------------------------------------------------------------- goals

function netGeometry() {
  // Panels as grids so the net can ripple: roof, back and two sides. uv is in metres.
  const pos = [], uv = [], nor = [], idx = [], W = GOAL.HW, H = GOAL.H, d1 = GOAL.TOP_DEPTH, d2 = GOAL.DEPTH;
  const panel = (f, n, nu, nv, su, sv) => {
    const base = pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pos.push(...f(i / nu, j / nv)); nor.push(...n); uv.push(i / nu * su, j / nv * sv); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i; idx.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1); }
  };
  const L = Math.hypot(H, d2 - d1);
  panel((u, v) => [v * d1, H, (u * 2 - 1) * W], [0, 1, 0], 26, 4, W * 2, d1);
  panel((u, v) => [d1 + (d2 - d1) * v, H * (1 - v), (u * 2 - 1) * W], [0.92, 0.38, 0], 30, 12, W * 2, L);
  for (const s of [-1, 1]) panel((u, v) => [u * (d1 + (d2 - d1) * v), H * (1 - v), s * W], [0, 0, s], 8, 10, (d1 + d2) / 2, H);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}

export class Goal {
  constructor(side) {
    this.side = side; this.group = new THREE.Group(); this.group.position.x = side * PITCH.HL; this.group.scale.x = side;
    const white = new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.35, side: THREE.DoubleSide }), grey = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.6, side: THREE.DoubleSide });
    const bar = (x0, y0, z0, x1, y1, z1, r, m) => { const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1), c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 12), m); c.position.copy(a).lerp(b, 0.5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); c.castShadow = true; this.group.add(c); };
    const W = GOAL.HW + GOAL.POST_R, H = GOAL.H + GOAL.POST_R, r = GOAL.POST_R;
    bar(0, 0, -W, 0, H + r, -W, r, white); bar(0, 0, W, 0, H + r, W, r, white); bar(0, H, -W, 0, H, W, r, white);
    for (const s of [-1, 1]) { bar(0, H, s * W, GOAL.TOP_DEPTH, H, s * W, 0.022, grey); bar(GOAL.TOP_DEPTH, H, s * W, GOAL.DEPTH, 0, s * W, 0.022, grey); bar(0, 0.02, s * W, GOAL.DEPTH, 0.02, s * W, 0.025, grey); }
    bar(GOAL.DEPTH, 0.02, -W, GOAL.DEPTH, 0.02, W, 0.025, grey);
    this.u = { uHit: { value: new THREE.Vector4(0, 0, 0, 99) }, uAmp: { value: 0 }, uTime: { value: 0 }, uLight: { value: 1 } };
    const net = new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide, depthWrite: false, uniforms: this.u,
      vertexShader: `varying vec2 vUv; varying float vD; uniform vec4 uHit; uniform float uAmp, uTime;
        void main(){ vUv = uv; vec3 p = position; float d = distance(p, uHit.xyz), t = uHit.w;
          float edge = smoothstep(0., .35, p.x) ;
          float k = exp(-d * d * 1.1) * uAmp * (exp(-t * 2.2) * cos(t * 11.) + .35 * exp(-t * 1.1));
          k += .05 * uAmp * exp(-t * 1.6) * sin(d * 7. - t * 20.) * exp(-d * .5);
          p += normal * k * edge; p.y -= .02 * sin(p.z * 3.) * edge; p += normal * .012 * sin(uTime * 1.3 + p.z * 2. + p.y * 3.) * edge;
          vec4 mv = modelViewMatrix * vec4(p, 1.); vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 vUv; varying float vD; uniform float uLight;
        void main(){ vec2 c = vUv / .115; vec2 f = abs(fract(c) - .5), w = fwidth(c); float t = .045;
          vec2 l = clamp((t + w * .5 - (.5 - f)) / max(w, vec2(1e-4)), 0., 1.) * min(vec2(1.), (2. * t) / max(w, vec2(2. * t)));
          float a = max(l.x, l.y); if (a < .02) discard; gl_FragColor = vec4(vec3(.92, .94, .96) * uLight, a * .85); }`,
    });
    const m = new THREE.Mesh(netGeometry(), net); m.renderOrder = 3; this.group.add(m);
  }
  hit(x, y, z, speed) { this.u.uHit.value.set((x - this.side * PITCH.HL) * this.side, y, z, 0); this.u.uAmp.value = Math.min(0.75, 0.12 + speed * 0.024); }
  update(dt) { this.u.uHit.value.w += dt; this.u.uTime.value += dt; }
}

export function cornerFlags(color) {
  const g = new THREE.Group(), pole = new THREE.CylinderGeometry(0.018, 0.018, 1.5, 6), pm = new THREE.MeshStandardMaterial({ color: 0xf2efe4, roughness: 0.6 }), fm = new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.8 });
  const fg = new THREE.PlaneGeometry(0.42, 0.3, 5, 1); fg.translate(0.21, 0, 0);
  g.userData.flags = [];
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const p = new THREE.Mesh(pole, pm); p.position.set(x * PITCH.HL, 0.75, z * PITCH.HW); p.castShadow = true; g.add(p);
    const f = new THREE.Mesh(fg.clone(), fm); f.position.set(x * PITCH.HL, 1.34, z * PITCH.HW); f.rotation.y = 0.5; g.add(f); g.userData.flags.push(f);
  }
  g.userData.update = t => { for (const f of g.userData.flags) { const a = f.geometry.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i); a.setZ(i, Math.sin(x * 11 - t * 7 + f.position.x) * 0.07 * x * 2.4); } a.needsUpdate = true; } };
  return g;
}

// ---------------------------------------------------------------- the ball

export class BallView {
  constructor() {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42 });
    mat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vO;
        void ball(vec3 n, out float pent, out float seam){
          float g = 1.61803399, best = -1., second = -1.; pent = 0.;
          #define TRY(v, b, k) { float d = dot(n, normalize(v)) + b; if (d > best) { second = best; best = d; pent = k; } else if (d > second) second = d; }
          for (int i = 0; i < 4; i++) { float a = i < 2 ? 1. : -1., c = (i == 0 || i == 2) ? 1. : -1.;
            TRY(vec3(0., a, c * g), 0., 1.) TRY(vec3(a, c * g, 0.), 0., 1.) TRY(vec3(c * g, 0., a), 0., 1.)
            TRY(vec3(0., a / g, c * g), .0, 0.) TRY(vec3(a / g, c * g, 0.), .0, 0.) TRY(vec3(c * g, 0., a / g), .0, 0.) }
          for (int i = 0; i < 8; i++) { vec3 v = vec3(i < 4 ? 1. : -1., (i / 2) * 2 == i ? 1. : -1., (i == 0 || i == 1 || i == 4 || i == 5) ? 1. : -1.); TRY(v, .0, 0.) }
          seam = best - second;
        }`).replace('#include <color_fragment>', `#include <color_fragment>
          { float pent, seam; ball(normalize(vO), pent, seam); float w = fwidth(seam) + .004;
            vec3 c = mix(vec3(.90, .90, .87), vec3(.045, .055, .075), pent);
            c = mix(vec3(.25, .26, .28), c, smoothstep(.006, .006 + w * 1.5, seam)); diffuseColor.rgb = c; }`);
    };
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 28, 20), mat); this.mesh.castShadow = true;
    // A slightly enlarged soft shadow keeps the ball readable from the main camera, and shows where it will drop.
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), s = g.createRadialGradient(32, 32, 2, 32, 32, 31); s.addColorStop(0, 'rgba(0,0,0,.75)'); s.addColorStop(0.5, 'rgba(0,0,0,.35)'); s.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = s; g.fillRect(0, 0, 64, 64);
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.blob.rotation.x = -Math.PI / 2; this.blob.renderOrder = 1;
    this.q = new THREE.Quaternion(); this.axis = new THREE.Vector3(); this.scale = 1;
  }
  set(x, y, z, w, dt) {
    this.mesh.position.set(x, y * 1 + (this.scale - 1) * BALL_R, z); this.mesh.scale.setScalar(this.scale);
    const sp = Math.hypot(w.x, w.y, w.z);
    if (sp > 0.01 && dt > 0) { this.axis.set(w.x / sp, w.y / sp, w.z / sp); this.q.setFromAxisAngle(this.axis, Math.min(sp, 60) * dt); this.mesh.quaternion.premultiply(this.q); }
    const h = Math.max(0, y - BALL_R), s = 0.42 + h * 0.05;
    this.blob.position.set(x, 0.012, z); this.blob.scale.set(s, s, 1); this.blob.material.opacity = 0.85 / (1 + h * 0.16);
  }
}

/** Soft contact shadows under every player, drawn as one instanced quad set. */
export class ContactShadows {
  constructor(n) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), s = g.createRadialGradient(32, 32, 2, 32, 32, 31); s.addColorStop(0, 'rgba(0,0,0,.6)'); s.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = s; g.fillRect(0, 0, 64, 64);
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -1 }), n);
    this.mesh.frustumCulled = false; this.m = new THREE.Matrix4();
  }
  set(i, x, z, r) { this.m.makeScale(r, 1, r).setPosition(x, 0.01, z); this.mesh.setMatrixAt(i, this.m); }
  commit() { this.mesh.instanceMatrix.needsUpdate = true; }
}
