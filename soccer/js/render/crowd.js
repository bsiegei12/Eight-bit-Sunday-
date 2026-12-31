// crowd.js - supporters, stewards and benches. A few people are posed and drawn once from the real body model into a
// sheet of small pictures; the shader then colours and animates tens of thousands of copies of them.
import * as THREE from '../../vendor/three.module.min.js';
import { Person } from './people.js';
import { makePose, D } from './rig.js';

const R = Math.PI / 180, CW = 112, CH = 168, SPAN = 1.3, BASE = 0.28, TALL = 1.95, KINDS = 5;    // one picture: 1.30 m wide, from 0.28 m to 2.23 m above the step
/** arms: [flex, abduct, twist, elbow] in degrees, right then left. */
const P = ({ sit, armR, armL = armR, lean = 0, head = 0, legs = [0, 6, 0] }) => {
  const p = makePose(), arm = (i, a) => a.forEach((v, k) => { p[i + k] = v * R; }); arm(D.armR, armR); arm(D.armL, armL); p[D.sPitch] = lean * R; p[D.nPitch] = head * R;
  if (sit) { p[D.hy] = -0.47; for (const i of [D.legR, D.legL]) { p[i] = 86 * R; p[i + 1] = 9 * R; p[i + 3] = 84 * R; } } else for (const i of [D.legR, D.legL]) { p[i] = legs[0] * R; p[i + 1] = legs[1] * R; p[i + 3] = legs[2] * R; } return p;
};
export const POSE = { sit: 0, sitClap: 1, sitLean: 2, stand: 3, clapA: 4, clapB: 5, up: 6, scarf: 7, folded: 8, point: 9 };
const POSES = [
  P({ sit: 1, armR: [38, 6, 0, 62], lean: 4 }), P({ sit: 1, armR: [52, -8, -28, 88], lean: 6 }), P({ sit: 1, armR: [66, 2, -14, 70], lean: 22, head: -14 }),
  P({ armR: [2, 9, 0, 14] }), P({ armR: [150, 26, 0, 40], head: -6 }), P({ armR: [156, 4, -10, 44], head: -6 }), P({ armR: [160, 34, 0, 8], head: -12, lean: -4 }), P({ armR: [158, 40, 0, 26], head: -4 }), P({ armR: [58, 0, -52, 104], armL: [50, 0, -52, 108] }), P({ armR: [104, 12, 0, 8], armL: [6, 10, 0, 18] }),
];
const FOLK = [{ hair: 'short', tone: 0, kind: 'straight', build: { heavy: 0.5 }, h: 178 }, { hair: 'long', tone: 0, kind: 'straight', build: { slim: 0.7 }, h: 168 }, { hair: 'buzz', tone: 0, kind: 'mixed', build: { heavy: 0.9 }, h: 182 }, { hair: 'curls', tone: 0, kind: 'mixed', build: { slim: 0.3 }, h: 174 }, { hair: 'mid', tone: 0, kind: 'straight', build: { muscle: 0.2 }, h: 176 }];

let sheet = null;
/** Red = skin, green = hair, blue = clothes, each already shaded. */
function bake(renderer) {
  if (sheet) return sheet; const N = POSES.length, rt = new THREE.WebGLRenderTarget(CW * N, CH * KINDS, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, samples: 4 });
  const s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-SPAN / 2, SPAN / 2, TALL, 0, 0.1, 20), sun = new THREE.DirectionalLight(0xffffff, 1.5), white = new THREE.DataTexture(new Uint8Array([0, 0, 255, 255]), 1, 1); white.needsUpdate = true;
  cam.position.set(0, BASE + 0.35, 6); cam.lookAt(0, BASE, 0); cam.position.y = BASE + 0.35; sun.position.set(1.6, 4, 3); s.add(sun, new THREE.HemisphereLight(0xffffff, 0x555555, 1.35)); const old = renderer.getRenderTarget(), clear = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), sh = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false;
  const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.17, 0.02), new THREE.MeshStandardMaterial({ color: '#0000ff', roughness: 1 })); s.add(scarf);
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear();
  FOLK.forEach((f, k) => {
    const b = new Person(white, { tone: 0, skin: '#ff0000', skinColor: '#ff0000', hair: f.hair, hairColor: '#00ff00', kind: f.kind, race: f.kind === 'mixed' ? [0.5, 0.5, 0] : [1, 0, 0], face: {}, build: f.build, boots: '#0000ff', boots2: '#0000ff', eyes: '#200000', beard: { dark: 0, area: 0 }, brow: 0.9, scalp: 1 }, { height: f.h, long: true, folds: false, colors: null });
    b.setLod(0); const g = b.mesh.geometry, inf = g.attributes.aInfo, pos = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < pos.count; i++) if (Math.round(inf.getX(i)) === 1 && pos.getY(i) < 0.78) { inf.setX(i, 0); uv.setXY(i, 0.3, 0.1); } inf.needsUpdate = uv.needsUpdate = true;       // trousers
    s.add(b.group); POSES.forEach((p, i) => { b.set(0, 0, 0, Math.PI / 2, p); scarf.visible = i === POSE.scarf; scarf.position.set(0, f.h / 180 * 2.06, 0.03); rt.viewport.set(i * CW, k * CH, CW, CH); rt.scissor.set(i * CW, k * CH, CW, CH); rt.scissorTest = true; renderer.setRenderTarget(rt); renderer.render(s, cam); }); s.remove(b.group); b.dispose();
  });
  rt.viewport.set(0, 0, rt.width, rt.height); rt.scissorTest = false; renderer.setRenderTarget(old); renderer.setClearColor(clear, ca); renderer.shadowMap.enabled = sh; scarf.geometry.dispose(); scarf.material.dispose(); white.dispose(); rt.texture.anisotropy = 4;
  return sheet = rt.texture;
}

export const WHO = { home: 0, away: 1, steward: 2, staff: 3, subHome: 4, subAway: 5 };

export class Crowd {
  constructor(renderer, T, colors) {
    this.lists = [[[], []], [[], []]]; const c = v => ({ value: new THREE.Color(v) });
    this.u = { tex: { value: bake(renderer) }, uTime: { value: 0 }, uEx: { value: new THREE.Vector2(0.1, 0.1) }, uHome: c(colors.home), uHome2: c(colors.home2), uAway: c(colors.away), uLight: { value: T.crowd }, uTint: c(T.sunColor), uFog: c(T.fog), uFogK: { value: 1 / T.far }, uCoat: { value: Math.min(1, T.wet + T.snow) } };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.DoubleSide, alphaToCoverage: true,
      vertexShader: `attribute vec3 iPos; attribute vec4 iSeed; uniform float uTime, uFogK; uniform vec2 uEx; varying vec2 vUv; flat varying vec4 vS; flat varying vec2 vCell; varying float vF, vY;
        void main(){ float who = floor(iSeed.z + .1), stand = floor(iSeed.w), ex = who > .5 && who < 1.5 ? uEx.y : uEx.x, ph = iSeed.x * 40.; vS = vec4(iSeed.xyz, fract(iSeed.w));
          float e = who > 1.5 ? 0. : smoothstep(iSeed.y * .8 + .14, iSeed.y * .8 + .30, ex), r = fract(iSeed.x * 17.3 + iSeed.y * 5.1), beat = step(.5, fract(uTime * (1.7 + iSeed.y * .7) + ph)), pose;
          float idle = stand > .5 ? (r < .45 ? 3. : r < .62 ? 8. : r < .80 ? (beat > .5 ? 4. : 5.) : r < .93 ? 7. : 9.) : (r < .52 ? 0. : r < .80 ? 2. : mix(0., 1., step(.55, fract(uTime * .05 + iSeed.x))));
          float hot = ex > .8 && r < .62 ? 6. : r > .94 ? 9. : (beat > .5 ? 4. : 5.); pose = e > .5 ? hot : idle; if (who > 1.5) pose = stand > .5 ? (r < .5 ? 3. : 8.) : (r < .6 ? 0. : 2.);
          float seated = pose < 2.5 ? 1. : 0.; vec2 q = vec2(uv.x, uv.y * (seated > .5 ? .62 : 1.)); vUv = q; vCell = vec2(pose, floor(fract(iSeed.x * 7.7 + iSeed.y * 3.3) * ${KINDS}.));
          vec3 rt = normalize(cross(vec3(0., 1., 0.), cameraPosition - iPos)); if (dot(rt, rt) < .1) rt = vec3(1., 0., 0.); float sz = .93 + iSeed.y * .12, hop = e * abs(sin(uTime * (5.2 + iSeed.y * 2.) + ph)) * .20, sway = sin(uTime * (1. + iSeed.y) + ph) * .03 * (1. + ex * 2.) * q.y;
          vec3 p = iPos + rt * ((uv.x - .5) * ${SPAN.toFixed(2)} * sz + sway) + vec3(0., (q.y * ${TALL.toFixed(2)} + ${BASE.toFixed(2)}) * sz + hop, 0.); vY = q.y * ${TALL.toFixed(2)} + ${BASE.toFixed(2)};
          vec4 mv = viewMatrix * vec4(p, 1.); vF = smoothstep(40., 330., -mv.z * uFogK); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 vUv; flat varying vec4 vS; flat varying vec2 vCell; varying float vF, vY; uniform sampler2D tex; uniform vec3 uHome, uHome2, uAway, uTint, uFog; uniform float uLight, uCoat;
        float hash(float n){ return fract(sin(n * 91.7) * 43758.5); }
        void main(){ vec4 q = texture2D(tex, (vCell + vUv * vec2(1., .994) + vec2(0., .003)) / vec2(${POSES.length}., ${KINDS}.)); float al = clamp((q.a - .5) / max(fwidth(q.a), .001) + .5, 0., 1.); if (al < .04) discard; q.rgb /= max(q.a, .001);
          float a = vS.x, b = vS.y, r = hash(a * 7. + b), who = floor(vS.z + .1); vec3 shirt = who == 1. ? (r < .72 ? uAway : r < .86 ? vec3(.62) : vec3(.06, .07, .09)) : r < .38 ? uHome : r < .47 ? uHome2 * .85 : r < .56 ? vec3(.58, .57, .55) : r < .72 ? vec3(.035, .04, .055) : r < .84 ? vec3(.05, .08, .16) : r < .91 ? vec3(.26, .05, .05) : vec3(.22, .17, .12) * (.4 + b);
          if (vCell.x == 7.) shirt = vY > 1.86 ? (fract(vUv.x * 3.) < .5 ? uHome : uHome2 * .85) : shirt;                 // scarves
          if (who == 0. && r > .47) shirt = mix(shirt, hash(b * 9.) < .5 ? vec3(.05, .06, .08) : vec3(.10, .17, .28), uCoat * .7);
          if (who == 2.) shirt = vec3(.62, .85, .05); else if (who == 3.) shirt = vec3(.03, .035, .05); else if (who == 4.) shirt = uHome2 * .8 + .02; else if (who == 5.) shirt = uAway * .7 + .02;
          shirt *= .74 + .45 * hash(b * 31.); vec3 leg = mix(vec3(.02, .025, .04), vec3(.05, .08, .15), hash(a * 5.)); shirt = mix(leg, shirt, smoothstep(vCell.x < 2.5 ? .60 : .92, vCell.x < 2.5 ? .66 : .98, vY));
          vec3 skin = mix(vec3(.60, .33, .20), vec3(.10, .045, .025), pow(hash(a * 13. + 2.), 2.2)), hair = r < .6 ? vec3(.022, .016, .012) : r < .85 ? vec3(.10, .05, .02) : mix(vec3(.35, .22, .09), vec3(.40, .39, .38), hash(b * 3.));
          vec3 c = q.r * skin * 1.15 + q.g * hair * 1.3 + q.b * shirt * 1.2; c *= mix(.34, 1., smoothstep(.25, 1.15, vY + (vCell.x < 2.5 ? .28 : 0.))) * (1. - vS.w);
          c *= uLight * mix(vec3(1.), uTint, .35) * 1.35; gl_FragColor = vec4(mix(c, uFog, vF * .62), al);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }
  /** covered: how much roof shade (0 to 0.9). stand: in a standing section. near: part of the stand that hides for the main camera. */
  add(x, y, z, r1, r2, who, covered, stand, near) { const [p, s] = this.lists[near ? 1 : 0]; p.push(x, y, z); s.push(r1, r2, who, Math.min(0.9, covered) + (stand ? 1 : 0)); }
  flag(x, y, z, away, a, b) { (this.poles ||= []).push(x, y, z, away, a, b); }
  /** Large flags on poles, waved harder as the noise rises. */
  flags() {
    const F = this.poles; if (!F) return null; const n = F.length / 6, b = new THREE.PlaneGeometry(1, 1, 14, 6), g = new THREE.InstancedBufferGeometry(), P = new Float32Array(n * 4), S = new Float32Array(n * 2); for (let i = 0; i < n; i++) { P.set(F.slice(i * 6, i * 6 + 4), i * 4); S.set(F.slice(i * 6 + 4, i * 6 + 6), i * 2); }
    g.index = b.index; g.setAttribute('position', b.attributes.position); g.setAttribute('uv', b.attributes.uv); g.setAttribute('iP', new THREE.InstancedBufferAttribute(P, 4)); g.setAttribute('iS', new THREE.InstancedBufferAttribute(S, 2)); g.instanceCount = n;
    const m = this.flagMat = new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.DoubleSide, vertexShader: `attribute vec4 iP; attribute vec2 iS; uniform float uTime; uniform vec2 uEx; varying vec2 vUv; varying float vL; flat varying vec2 vA;
        void main(){ float ex = iP.w > .5 ? uEx.y : uEx.x, ph = iS.x * 30., sp = 1.1 + iS.y * .5 + ex * 1.5, a = sin(uTime * sp + ph) * (.35 + .55 * ex); vec2 q = uv; float w = 2.3 + iS.x * .9, h = 1.5 + iS.x * .5, rip = sin(q.x * 7. - uTime * (6. + ex * 4.) + ph) * .16 * q.x, dz = cos(q.x * 7. - uTime * (6. + ex * 4.) + ph) * q.x;
          vec2 pole = vec2(sin(a), cos(a)); vec3 p = vec3(0., 0., 0.); float up = 1.0 + q.y * h; p.y = pole.y * up - pole.x * q.x * w * .9 - q.x * q.x * .25; p.z = pole.x * up + pole.y * q.x * w * (iP.x > 0. ? 1. : -1.); p.x = rip; vUv = uv; vL = .72 + .34 * dz; vA = vec2(iP.w, iS.y); gl_Position = projectionMatrix * viewMatrix * vec4(iP.xyz + p, 1.); }`,
      fragmentShader: `varying vec2 vUv; varying float vL; flat varying vec2 vA; uniform vec3 uHome, uHome2, uAway; uniform float uLight; void main(){ vec3 a = vA.x > .5 ? uAway : uHome, b = vA.x > .5 ? mix(uAway, vec3(1.), .75) : uHome2; float k = vA.y < .35 ? step(.5, fract(vUv.y * 1.5)) : vA.y < .6 ? step(.5, vUv.x) : vA.y < .8 ? step(abs(vUv.x - vUv.y * .8 - .1), .16) : step(length((vUv - .5) * vec2(1.4, 1.)), .24); gl_FragColor = vec4(mix(a, b, k) * vL * uLight * 1.25, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; return o;
  }
  build() {
    this.count = 0; const b = new THREE.PlaneGeometry(1, 1), make = ([P, S]) => { if (!P.length) return null; const g = new THREE.InstancedBufferGeometry(); g.index = b.index; g.setAttribute('position', b.attributes.position); g.setAttribute('uv', b.attributes.uv); g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(P), 3)); g.setAttribute('iSeed', new THREE.InstancedBufferAttribute(new Float32Array(S), 4)); g.instanceCount = P.length / 3; this.count += g.instanceCount; const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; return m; };
    const out = this.lists.map(make); this.lists = null; return out;
  }
  update(t, home, away) { this.u.uTime.value = t; this.u.uEx.value.set(home, away); }
  dispose() { this.mat.dispose(); this.flagMat?.dispose(); }
}
