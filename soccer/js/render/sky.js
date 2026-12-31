// sky.js - time of day, weather, the sky dome and the light that comes from it.
import * as THREE from '../../vendor/three.module.min.js';
import { lerp } from '../core/math.js';
import { CONDITIONS } from '../data/weather.js';

export const TIMES = {
  day: { name: 'Afternoon', sun: [0.42, 0.78, 0.46], sunColor: '#fff0d4', sunI: 4.3, hemi: ['#cfe4ff', '#5d6f4a', 0.62], sky: ['#2466b8', '#6fa8dc', '#c3dbee'], light: 1.25, cloud: 0.42, fog: '#b9d2e6', flood: 0, exposure: 0.92, crowd: 0.95, net: 1, env: 0.72, bloom: 0.045, lift: 0 },
  dusk: { name: 'Evening', sun: [-0.72, 0.40, 0.34], sunColor: '#ffc083', sunI: 4.0, hemi: ['#c3c8ea', '#66705a', 0.85], sky: ['#1f3d78', '#b98a86', '#ffc794'], light: 1.0, cloud: 0.5, fog: '#bfa39b', flood: 0.7, exposure: 1.0, crowd: 0.72, net: 0.95, env: 0.75, bloom: 0.07, lift: 0.004 },
  night: { name: 'Night', sun: [-0.34, 0.9, 0.42], sunColor: '#f1f5ff', sunI: 4.2, hemi: ['#a3b6dc', '#56634f', 0.55], sky: ['#02050d', '#071126', '#152341'], light: 1.0, cloud: 0.25, fog: '#0d1526', flood: 1, exposure: 0.98, crowd: 0.62, net: 0.95, env: 0.55, bloom: 0.10, lift: 0.002 },
};
/** How each condition changes the light. How wet it is comes from data/weather.js, which the match engine shares. */
const LOOKS = {
  clear: { sun: 1, amb: 1, grey: 0, cloud: 0, rain: 0, far: 1 },
  cloudy: { sun: 0.34, amb: 1.5, grey: 0.62, cloud: 0.5, rain: 0, far: 0.85 },
  rain: { sun: 0.24, amb: 1.4, grey: 0.8, cloud: 0.7, rain: 0.55, far: 0.6 },
  storm: { sun: 0.16, amb: 1.25, grey: 0.92, cloud: 0.9, rain: 1, far: 0.42 },
  mist: { sun: 0.4, amb: 1.45, grey: 0.75, cloud: 0.4, rain: 0, far: 0.24 },
  snow: { sun: 0.3, amb: 1.7, grey: 0.8, cloud: 0.8, rain: 0, far: 0.5 },
};
const col = c => new THREE.Color(c), hex = c => '#' + c.getHexString();

/** The light for a time of day in a kind of weather. */
export function airOf(time = 'day', weather = 'clear') {
  const T = TIMES[time] || TIMES.day, C = CONDITIONS[weather] || CONDITIONS.clear, W = LOOKS[weather] || LOOKS.clear, night = time === 'night', g = W.grey, grey = time === 'day' ? ['#7d8792', '#98a1aa', '#b4bbc1'] : time === 'dusk' ? ['#4a4c5e', '#75727f', '#a08f8b'] : ['#05080f', '#0b111d', '#182033'];
  const sky = T.sky.map((c, i) => hex(col(c).lerp(col(grey[i]), g))), flood = night ? 1 : Math.max(T.flood, g * 0.55), k = night ? lerp(1, W.sun, 0.12) : W.sun;
  return { ...T, id: time, weather, sky, flood, sunI: T.sunI * k, soft: night ? 1 : lerp(1, 3.2, g), sunDisc: 1 - g, hemi: [hex(col(T.hemi[0]).lerp(col('#cfd6dc'), g * 0.7)), T.hemi[1], T.hemi[2] * (night ? 1 : W.amb)], cloud: Math.min(1, T.cloud * (1 - g) + W.cloud), fog: hex(col(T.fog).lerp(col(grey[2]), g)), far: W.far, crowd: T.crowd * lerp(1, night ? 1 : 0.86, g), env: T.env * (night ? 1 : lerp(1, 1.25, g)), exposure: T.exposure * lerp(1, night ? 1 : 1.14, g), wet: C.wet, rain: W.rain, snow: C.snow };
}

const NOISE = `float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
  float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= .5; } return s; }`;

export class Sky {
  constructor(T) {
    const d = new THREE.Vector3(...T.sun).normalize(), night = T.id === 'night'; this.T = T;
    this.u = { a: { value: col(T.sky[0]) }, b: { value: col(T.sky[1]) }, c: { value: col(T.sky[2]) }, k: { value: T.cloud }, t: { value: 0 }, uS: { value: d }, uSC: { value: col(T.sunColor) }, uSun: { value: night ? 0 : T.sunDisc }, uDisc: { value: 1 }, uStar: { value: night ? 1 - Math.min(1, T.cloud * 1.1) : 0 }, uL: { value: T.light }, uGlow: { value: night ? 1 : 0 } };
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.u, vertexShader: 'varying vec3 v; void main(){ v = position; vec4 q = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = q.xyww; }',
      fragmentShader: `varying vec3 v; uniform vec3 a, b, c, uS, uSC; uniform float k, t, uSun, uDisc, uStar, uL, uGlow; ${NOISE}
        void main(){ vec3 d = normalize(v); float y = d.y, up = max(y, 0.), sd = max(dot(d, uS), 0.);
          vec3 s = mix(mix(c, b, smoothstep(0., .26, up)), a, smoothstep(.12, .85, up)) * uL;
          vec3 glow = uSC * (pow(sd, 6.) * .16 + pow(sd, 48.) * .40) * uSun; s += glow; s += uSC * uSun * uDisc * smoothstep(.99955, .9998, sd) * 45.;
          if (uStar > 0.) { vec3 q = d * 210.; vec2 g = floor(q.xz / (abs(d.y) + .25) * .9 + 400.); float r = h(g); s += vec3(.8, .88, 1.) * step(.992, r) * (r - .992) * 60. * uStar * smoothstep(.12, .45, up); }
          s += vec3(.34, .20, .10) * uGlow * exp(-up * 9.) * .22;                             // town lights on the haze
          vec2 p = d.xz / (up + .17) * 1.05 + t * vec2(.0045, .002); float w = fbm(p * .6 + 3.7), f = fbm(p * 1.2 + w * 1.1), f2 = fbm(p * 1.2 + w * 1.1 + uS.xz * .25), cov = mix(.66, .20, k), den = smoothstep(cov, cov + .26, f);
          float lit = clamp(.62 + (f - f2) * 2.6 - den * .22, 0., 1.25); vec3 hi = mix(vec3(dot(c, vec3(.33))), vec3(1.), .55) * uL * mix(1.15, .42, uGlow * .92) * mix(vec3(1.), uSC, .35), lo = mix(a, c, .45) * uL * .72;
          s = mix(s, mix(lo, hi, lit) * mix(1., .16, uGlow) + glow * 1.2, den * smoothstep(.01, .15, up) * .95);
          s = mix(s, c * uL * .55, smoothstep(0., -.12, y)); gl_FragColor = vec4(s, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 20), m); this.mesh.renderOrder = -10; this.mesh.frustumCulled = false;
  }
  update(dt, camera) { this.u.t.value += dt; this.mesh.position.copy(camera.position); }

  /** Reflections and soft light from the surroundings: sky, stands, grass and, at night, the floodlights. */
  environment(renderer, standColor) {
    const T = this.T, s = new THREE.Scene(), dome = new THREE.Mesh(new THREE.SphereGeometry(80, 32, 20), this.mesh.material), amb = T.id === 'night' ? 0.16 : 0.42 * T.hemi[2] + 0.12, basic = (c, k, side = THREE.FrontSide) => { const m = new THREE.MeshBasicMaterial({ side }); m.color.copy(c).multiplyScalar(k); return m; }, own = [];
    const add = (g, m, f) => { const o = new THREE.Mesh(g, m); f?.(o); s.add(o); own.push(g, m); return o; }; s.add(dome); this.u.uDisc.value = 0;
    add(new THREE.CircleGeometry(60, 40), basic(new THREE.Color(0.10, 0.22, 0.06), amb * 3.4 + T.sunI * 0.12), o => { o.rotation.x = -Math.PI / 2; o.position.y = -1.7; });
    add(new THREE.CylinderGeometry(34, 30, 15, 40, 1, true), basic(new THREE.Color(standColor).lerp(col('#50555c'), 0.6), amb * 1.6, THREE.BackSide), o => { o.position.y = 5.6; });
    if (T.flood > 0.3) for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add(new THREE.PlaneGeometry(7, 4.6), basic(col('#f2f6ff'), 26 * T.flood), o => { o.position.set(x * 22, 17, z * 17); o.lookAt(0, 0, 0); });
    const p = new THREE.PMREMGenerator(renderer), rt = p.fromScene(s, 0.035, 0.1, 200); p.dispose(); own.forEach(o => o.dispose()); dome.geometry.dispose(); this.u.uDisc.value = 1; this.env = rt; return rt.texture;
  }
  dispose() { this.env?.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
