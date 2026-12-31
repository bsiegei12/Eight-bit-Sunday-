// weather.js - rain, splashes and snow. Every drop lives in a box that travels with the camera, moved in the shader.
import * as THREE from '../../vendor/three.module.min.js';
import { RNG } from '../core/math.js';

const quads = (n, seed) => { const b = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(), r = new RNG(seed), a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = r.next(); g.index = b.index; g.setAttribute('position', b.attributes.position); g.setAttribute('uv', b.attributes.uv); g.setAttribute('s', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n; return g; };
const TAIL = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

export class Weather {
  /** T: the air (see sky.js). amount: 0 to 1, how many drops this quality level can afford. */
  constructor(scene, T, amount = 1) {
    this.scene = scene; this.list = []; this.t = 0; this.wind = new THREE.Vector3(1.3 + T.rain * 1.6, 0, 0.7); const lit = new THREE.Color(T.sky[2]).multiplyScalar(T.id === 'night' ? 1 : 1.05).add(new THREE.Color('#e8efff').multiplyScalar(T.flood * 0.55));
    const add = (g, uniforms, vertexShader, fragmentShader) => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, uC: { value: lit }, uW: { value: this.wind }, uPx: { value: 0.001 }, uAt: { value: new THREE.Vector3() }, ...uniforms }, vertexShader, fragmentShader: fragmentShader.replace('@', TAIL) })); m.frustumCulled = false; m.renderOrder = 6; scene.add(m); this.list.push(m); return m; };
    if (T.rain) {
      add(quads(Math.round(5200 * T.rain * amount), 3), { uA: { value: 0.20 + 0.10 * T.rain } }, `attribute vec4 s; uniform float t, uPx, uA; uniform vec3 uW, uAt; varying vec2 vUv; varying float vA;
        void main(){ vec3 B = vec3(44., 22., 44.), v = vec3(uW.x, -(10.5 + s.w * 3.), uW.z), o = uAt - B * .5; vec3 p = o + mod(s.xyz * B + v * t - o, B); vec3 d = normalize(v), c = cameraPosition - p; float z = length(c); vec3 r = normalize(cross(d, c)); float w = max(.0035, uPx * z * .85);
          p += d * (uv.y - .5) * (.24 + .16 * s.w) + r * (uv.x - .5) * w; vUv = uv; vA = uA * (.0035 / w * .6 + .4) * smoothstep(.6, 2.5, z) * step(0., p.y); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
        'varying vec2 vUv; varying float vA; uniform vec3 uC; void main(){ float a = vA * smoothstep(0., .5, vUv.y) * smoothstep(1., .85, vUv.y); gl_FragColor = vec4(uC, a); @ }');
      add(quads(Math.round(1500 * T.rain * amount), 9), {}, `attribute vec4 s; uniform float t, uPx; uniform vec3 uAt; varying vec2 vUv; varying float vA, vK;
        void main(){ float k = fract(t * (3.2 + s.w) + s.z), n = floor(t * (3.2 + s.w) + s.z); vec2 q = fract(s.xy + n * vec2(.618, .414)); vec2 B = vec2(52., 40.), o = uAt.xz - B * .5; vec2 p = o + mod(q * B - o, B); vec3 P = vec3(p.x, .012, p.y), c = cameraPosition - P; float z = length(c); vec3 r = normalize(cross(vec3(0., 1., 0.), c)); float w = max(.05 + .09 * k, uPx * z * 1.5);
          P += r * (uv.x - .5) * w + vec3(0., uv.y * w * .8 * (1. - k * .5), 0.); vUv = uv; vK = k; vA = (1. - k) * .55; gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.); }`,
        'varying vec2 vUv; varying float vA, vK; uniform vec3 uC; void main(){ vec2 q = vec2(vUv.x * 2. - 1., vUv.y); float a = vA * (smoothstep(.30, .0, abs(length(q) - (.35 + .55 * vK))) * .8 + smoothstep(.35, 0., length(q)) * (1. - vK)); if (a < .01) discard; gl_FragColor = vec4(uC, a); @ }');
    }
    if (T.snow) add(quads(Math.round(4200 * amount), 5), {}, `attribute vec4 s; uniform float t, uPx; uniform vec3 uW, uAt; varying vec2 vUv; varying float vA;
        void main(){ vec3 B = vec3(40., 20., 40.), v = vec3(uW.x * .55, -(1.05 + s.w * .7), uW.z * .55), o = uAt - B * .5; vec3 p = o + mod(s.xyz * B + v * t + vec3(sin(t * 1.3 + s.x * 40.), 0., cos(t * 1.1 + s.z * 40.)) * .35 - o, B); vec3 c = cameraPosition - p; float z = length(c); vec3 r = normalize(cross(vec3(0., 1., 0.), c)), u = normalize(cross(c, r)); float w = max(.013 + .014 * s.w, uPx * z * 1.5);
          p += r * (uv.x - .5) * w + u * (uv.y - .5) * w; vUv = uv; vA = min(1., (.013 + .014 * s.w) / w * .9 + .25) * smoothstep(.5, 2., z) * step(0., p.y); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
        'varying vec2 vUv; varying float vA; uniform vec3 uC; void main(){ float a = vA * smoothstep(.5, .15, length(vUv - .5)); gl_FragColor = vec4(uC * 1.15 + .1, a); @ }');
  }
  /** at: where the camera is looking, so distant cameras still see drops in front of the players. */
  update(dt, camera, at, height) {
    this.t = (this.t + dt) % 1000; const px = 2 * Math.tan(camera.fov * Math.PI / 360) / height, dir = this._d ||= new THREE.Vector3(); dir.copy(at).sub(camera.position); const far = Math.min(dir.length(), 26); dir.normalize().multiplyScalar(Math.max(9, far * 0.6)).add(camera.position);
    this.list.forEach((m, i) => { const u = m.material.uniforms; u.t.value = this.t; u.uPx.value = px; u.uAt.value.copy(i === 1 && m.geometry.instanceCount ? at : dir); });
  }
  dispose() { for (const m of this.list) { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); } this.list = []; }
}
