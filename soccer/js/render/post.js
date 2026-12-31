// post.js - what happens to the picture after the scene is drawn: anti-aliased HDR image, soft contact shading in
// corners, glow around bright lights, shallow focus for close-ups, then exposure, colour and lens finish.
// Low quality skips all of it and draws straight to the screen.
import * as THREE from '../../vendor/three.module.min.js';

const VERT = 'out vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (uniforms, frag, defines = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, defines, vertexShader: VERT, fragmentShader: `precision highp float; in vec2 vUv; out vec4 o;\n${frag}`, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending });
const tex = v => ({ value: v ?? null }), num = v => ({ value: v }), v2 = () => ({ value: new THREE.Vector2() });
const HDR = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false };

const DEPTH = `uniform sampler2D tDepth; uniform vec2 uClip; float viewZ(vec2 uv){ float d = texture(tDepth, uv).r; return uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x)); }`;

export class Post {
  constructor(renderer) {
    this.r = renderer; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.scene = new THREE.Scene(); this.on = false; this.w = this.h = 0;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.quad = new THREE.Mesh(g); this.quad.frustumCulled = false; this.scene.add(this.quad);
    this.grade = { bloom: 0.05, saturation: 1.06, contrast: 1.04, tint: new THREE.Color(1, 1, 1), lift: new THREE.Color(0, 0, 0), vignette: 0.2, ao: 0.9 };
    this.focus = { on: 0, z: 5, range: 3 };                                                 // shallow focus: how much, at what distance, how deep
    this.t = 0;

    this.mAO = pass({ tDepth: tex(), uClip: v2(), uTan: v2(), uPx: v2() }, `${DEPTH} uniform vec2 uTan, uPx;
      vec3 pos(vec2 uv){ float z = viewZ(uv); return vec3((uv * 2. - 1.) * uTan * z, -z); }
      void main(){ float z0 = viewZ(vUv); if (z0 > 170.) { o = vec4(1., z0 / 1000., 0., 1.); return; }
        vec3 p = pos(vUv), dx1 = pos(vUv + vec2(uPx.x, 0.)) - p, dx2 = p - pos(vUv - vec2(uPx.x, 0.)), dy1 = pos(vUv + vec2(0., uPx.y)) - p, dy2 = p - pos(vUv - vec2(0., uPx.y));
        vec3 n = normalize(cross(abs(dx1.z) < abs(dx2.z) ? dx1 : dx2, abs(dy1.z) < abs(dy2.z) ? dy1 : dy2));
        float R = mix(.42, 1.6, smoothstep(12., 90., z0)), rad = clamp(R / (uTan.y * z0) * .5, 3. * uPx.y, .16);
        float a0 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, sum = 0.;
        for (int i = 0; i < SAMPLES; i++) { float f = (float(i) + .5) / float(SAMPLES), a = a0 + f * 6.2832 * 3.; vec2 q = vUv + vec2(cos(a) * uTan.y / uTan.x, sin(a)) * rad * sqrt(f); vec3 v = pos(q) - p; float d2 = dot(v, v); sum += max(0., dot(v, n) - .012 - z0 * .0009) / (d2 + .012) * max(0., 1. - d2 / (R * R)); }
        o = vec4(clamp(1. - sum * R * 1.9 / float(SAMPLES), 0., 1.), z0 / 1000., 0., 1.); }`, { SAMPLES: 12 });
    this.mAOB = pass({ t0: tex(), uPx: v2() }, `uniform sampler2D t0; uniform vec2 uPx; void main(){ vec2 c = texture(t0, vUv).rg; float s = 0., w = 0.; for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) { vec2 q = texture(t0, vUv + (vec2(x, y) + .5) * uPx).rg; float k = 1. / (.0004 + abs(q.g - c.g) * (2. / max(c.g, .003)) * .02); s += q.r * k; w += k; } o = vec4(s / w, c.g, 0., 1.); }`);
    this.mDown = pass({ t0: tex(), uPx: v2(), uFirst: num(0) }, `uniform sampler2D t0; uniform vec2 uPx; uniform float uFirst;
      vec3 s(float x, float y){ vec3 c = texture(t0, vUv + vec2(x, y) * uPx).rgb; return c.r + c.g + c.b < 1e4 ? clamp(c, 0., 40.) : vec3(0.); } float l(vec3 c){ return 1. / (1. + dot(c, vec3(.2126, .7152, .0722)) * uFirst); }
      void main(){ vec3 a = s(-1., 1.), b = s(1., 1.), c = s(-1., -1.), d = s(1., -1.), e = s(0., 0.), f = s(-2., 0.), g = s(2., 0.), h = s(0., 2.), i = s(0., -2.);
        vec4 w = vec4(l(a), l(b), l(c), l(d)); vec3 m = (a * w.x + b * w.y + c * w.z + d * w.w) / dot(w, vec4(1.)); vec3 q = (f + g + h + i) * .25; o = vec4(mix(m, mix(q, e, .5), .45), 1.); }`);
    this.mUp = pass({ t0: tex(), t1: tex(), uPx: v2(), uMix: num(0.7) }, `uniform sampler2D t0, t1; uniform vec2 uPx; uniform float uMix; void main(){ vec3 s = texture(t0, vUv).rgb * 4.; for (int i = 0; i < 4; i++) { vec2 d = vec2(i < 2 ? 1. : -1., i % 2 == 0 ? 1. : -1.); s += texture(t0, vUv + d * uPx).rgb + texture(t0, vUv + vec2(i < 2 ? d.x * 1.4 : 0., i < 2 ? 0. : d.y * 1.4) * uPx).rgb * 2.; } o = vec4(mix(texture(t1, vUv).rgb, s / 16., uMix), 1.); }`);
    // Background blur: gather only what lies behind the subject, so nobody in focus smears into it.
    this.mCoc = pass({ t0: tex(), tDepth: tex(), uClip: v2(), uFocus: { value: new THREE.Vector3() } }, `${DEPTH} uniform sampler2D t0; uniform vec3 uFocus; void main(){ float z = viewZ(vUv), k = clamp((z - uFocus.x - uFocus.y) / (z * .55 + .4), 0., 1.) * uFocus.z; o = vec4(min(texture(t0, vUv).rgb, vec3(14.)) * k, k); }`);
    this.mBlur = pass({ t0: tex(), uPx: v2(), uR: num(1) }, `uniform sampler2D t0; uniform vec2 uPx; uniform float uR; void main(){ vec4 s = texture(t0, vUv); float w = 1.; for (int i = 1; i < 22; i++) { float a = float(i) * 2.39996, r = sqrt(float(i) / 22.) * uR; vec4 q = texture(t0, vUv + vec2(cos(a), sin(a)) * r * uPx); s += q; w += 1.; } o = s / w; }`);
    this.mOut = pass({ t0: tex(), tAO: tex(), tBloom: tex(), tFar: tex(), tDepth: tex(), uClip: v2(), uFocus: { value: new THREE.Vector3() }, uExp: num(1), uBloom: num(0.05), uAO: num(0), uSat: num(1), uCon: num(1), uTint: { value: new THREE.Color(1, 1, 1) }, uLift: { value: new THREE.Color(0, 0, 0) }, uVig: num(0.2), uT: num(0), uAsp: num(1), uDof: num(0) }, `${DEPTH}
      uniform sampler2D t0, tAO, tBloom, tFar; uniform vec3 uTint, uLift, uFocus; uniform float uExp, uBloom, uAO, uSat, uCon, uVig, uT, uAsp, uDof;
      float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      // Filmic curve that keeps saturated shirt colours saturated.
      vec3 film(vec3 x){ const mat3 A = mat3(.80, .05, .05, .15, .88, .13, .05, .07, .82), B = mat3(1.265, -.066, -.057, -.206, 1.157, -.171, -.059, -.091, 1.228); x = A * x; x = (x * (2.35 * x + .05)) / (x * (2.25 * x + .62) + .13); return clamp(B * x, 0., 1.); }
      void main(){ vec3 c = texture(t0, vUv).rgb;
        if (uAO > 0.) { float a = texture(tAO, vUv).r; float l = dot(c, vec3(.3, .6, .1)); c *= mix(1., a, uAO * (1. - .5 * smoothstep(.5, 1.6, l))); }
        if (uDof > 0.) { vec4 f = texture(tFar, vUv); float z = viewZ(vUv), k = clamp((z - uFocus.x - uFocus.y) / (z * .55 + .4), 0., 1.) * uFocus.z; if (f.a > .001) c = mix(c, f.rgb / f.a, smoothstep(.02, .30, k)); }
        c = mix(c, texture(tBloom, vUv).rgb, uBloom); vec2 q = (vUv - .5) * vec2(mix(1., uAsp, .5), 1.); c *= 1. - uVig * smoothstep(.12, .85, dot(q, q) * 1.55);
        c = film(c * uExp * uTint); float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, uSat); c = clamp(c + uLift * (1. - c), 0., 1.); vec3 s = c * c * (3. - 2. * c); c = mix(c, s, uCon - 1.);
        c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c)); o = vec4(c + (hash(gl_FragCoord.xy + fract(uT) * 61.) - .5) * (2.2 / 255.), 1.); }`);
  }

  /** opts: { samples, ao, bloom } or null to switch the whole chain off. */
  configure(opts) { this.free(); this.opts = opts; this.on = !!opts; this.w = 0; }
  size(w, h) {
    if (w === this.w && h === this.h) return; this.free(); this.w = w; this.h = h; const O = this.opts, rt = (W, H, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(W)), Math.max(1, Math.round(H)), { ...HDR, ...o });
    const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.main = rt(w, h, { depthBuffer: true, samples: O.samples, depthTexture });
    if (O.ao) { this.ao = rt(w / 2, h / 2, { type: THREE.HalfFloatType, format: THREE.RGFormat }); this.ao2 = rt(w / 2, h / 2, { type: THREE.HalfFloatType, format: THREE.RGFormat }); }
    this.down = []; this.up = []; for (let i = 0, W = w / 2, H = h / 2; i < 6 && Math.min(W, H) > 6; i++, W /= 2, H /= 2) { this.down.push(rt(W, H)); if (i) this.up.push(rt(W * 2, H * 2)); }
    this.far = rt(w / 2, h / 2); this.far2 = rt(w / 4, h / 4); this.far3 = rt(w / 2, h / 2);
  }
  free() { for (const t of [this.main, this.ao, this.ao2, this.far, this.far2, this.far3, ...(this.down || []), ...(this.up || [])]) { t?.depthTexture?.dispose(); t?.dispose(); } this.main = this.ao = this.ao2 = this.far = this.far2 = this.far3 = null; this.down = this.up = null; this.w = this.h = 0; }
  draw(m, target) { this.quad.material = m; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }

  render(scene, camera, exposure, dt = 0.016) {
    const r = this.r; this.t += dt; if (!this.on) { r.toneMappingExposure = exposure; r.setRenderTarget(null); r.render(scene, camera); return; }
    const s = r.getDrawingBufferSize(this._s || (this._s = new THREE.Vector2())); this.size(s.x, s.y); const G = this.grade, F = this.focus, clip = [camera.near, camera.far];
    r.setRenderTarget(this.main); r.clear(); r.render(scene, camera); const auto = r.autoClear, D = this.main.depthTexture; r.autoClear = false; r.info.autoReset = false;
    if (this.ao) { const u = this.mAO.uniforms, t = Math.tan(camera.fov * Math.PI / 360); u.tDepth.value = D; u.uClip.value.set(...clip); u.uTan.value.set(t * camera.aspect, t); u.uPx.value.set(1 / this.ao.width, 1 / this.ao.height); this.draw(this.mAO, this.ao); this.mAOB.uniforms.t0.value = this.ao.texture; this.mAOB.uniforms.uPx.value.set(1 / this.ao.width, 1 / this.ao.height); this.draw(this.mAOB, this.ao2); }
    let src = this.main; this.down.forEach((d, i) => { const u = this.mDown.uniforms; u.t0.value = src.texture; u.uPx.value.set(1 / src.width, 1 / src.height); u.uFirst.value = i ? 0 : 1; this.draw(this.mDown, d); src = d; });
    for (let i = this.down.length - 1; i > 0; i--) { const u = this.mUp.uniforms, d = this.up[i - 1]; u.t0.value = src.texture; u.t1.value = this.down[i - 1].texture; u.uPx.value.set(1 / src.width, 1 / src.height); u.uMix.value = 0.62; this.draw(this.mUp, d); src = d; }
    if (F.on > 0.01) { const u = this.mCoc.uniforms, b = this.mBlur.uniforms, f = [F.z, F.range, F.on]; u.t0.value = this.main.texture; u.tDepth.value = D; u.uClip.value.set(...clip); u.uFocus.value.set(...f); this.draw(this.mCoc, this.far); b.t0.value = this.far.texture; b.uPx.value.set(1 / this.w * this.h / 540, 1 / 540); b.uR.value = 9 * F.on; this.draw(this.mBlur, this.far2); b.t0.value = this.far2.texture; b.uR.value = 4.5 * F.on; this.draw(this.mBlur, this.far3); this.mOut.uniforms.uFocus.value.set(...f); }
    const u = this.mOut.uniforms; u.t0.value = this.main.texture; u.tDepth.value = D; u.tAO.value = this.ao2?.texture || null; u.tBloom.value = src.texture; u.tFar.value = this.far3.texture; u.uClip.value.set(...clip); u.uExp.value = exposure; u.uBloom.value = G.bloom; u.uAO.value = this.ao ? G.ao : 0; u.uSat.value = G.saturation; u.uCon.value = G.contrast; u.uTint.value.copy(G.tint); u.uLift.value.copy(G.lift); u.uVig.value = G.vignette; u.uT.value = this.t; u.uAsp.value = this.w / this.h; u.uDof.value = F.on > 0.01 ? 1 : 0;
    this.draw(this.mOut, null); r.autoClear = auto; r.info.autoReset = true;
  }
}
