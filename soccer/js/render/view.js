// view.js - draws a Match. Reads the simulation, never changes it. Owns player bodies, ball, stadium, markers,
// particles and the replay recorder.
import * as THREE from '../../vendor/three.module.min.js';
import { NDOF } from './rig.js';
import { Person } from './people.js';
import { Animator, puppet } from './anim.js';
import { paintKit, paintMarks, markColors } from './kits.js';
import { createPitch, Goal, cornerFlags, BallView, ContactShadows } from './pitch.js';
import { Stadium } from './stadium.js';
import { MatchCamera } from './cameras.js';
import { Post } from './post.js';
import { Weather } from './weather.js';
import { PITCH, TICK } from '../sim/constants.js';
import { kitTone, colorDistance } from '../data/teams.js';
import { lookOf } from '../data/appearance.js';
import { clamp, clamp01, lerp, angleDiff, wrapAngle, damp } from '../core/math.js';

const N = 23, SEC = 12, FPS = 60, FRAMES = SEC * FPS;                                     // 22 players and the referee

export const QUALITY = {
  // near: how close (metres, at a normal lens) a player must be to get the detailed model. sheet: size of a kit's texture.
  // floods: how many of the four floodlights throw shadows at night. post: image finishing, see post.js.
  low: { pixel: 1, shadows: 0, floods: 0, density: 0.3, near: 5, sheet: 512, env: false, post: null, name: 'Low' },
  medium: { pixel: 1.25, shadows: 1024, floods: 1, density: 0.65, near: 14, sheet: 1024, env: true, post: { samples: 2, ao: false }, name: 'Medium' },
  high: { pixel: 1.75, shadows: 2048, floods: 4, density: 1, near: 26, sheet: 2048, env: true, post: { samples: 4, ao: true }, name: 'High' },
};

const MOODS = { none: {}, joy: { shout: 0.75, smile: 0.6 }, pain: { strain: 0.95, shout: 0.25 }, effort: { strain: 0.8 }, sprint: { strain: 0.35 } };

export class MatchView {
  constructor(canvas, quality = 'high') {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality === 'low', powerPreference: 'high-performance' });
    this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = new THREE.Scene(); this.camera = new MatchCamera(1); this.post = new Post(this.renderer); this.exposure = 1;
    this.setQuality(quality);
    this.goals = [new Goal(-1), new Goal(1)]; for (const g of this.goals) this.scene.add(g.group);
    this.ball = new BallView(); this.scene.add(this.ball.mesh, this.ball.blob);
    this.blobs = new ContactShadows(N); this.scene.add(this.blobs.mesh);
    this.bodies = new Map(); this.slots = []; this.sheets = new Map();
    this.refP = puppet({ id: 'ref', height: 182, foot: 'R', look: { skin: 2, hair: 2, hairColor: '#2b1c12', beard: 0, boots: '#111111', sleeves: 'short' } });
    this.refA = new Animator(99); this.refP.x = this.refP.z = 6;
    this.buildMarkers(); this.buildParticles();
    this.rec = { t: new Float32Array(FRAMES), pose: new Float32Array(FRAMES * N * NDOF), root: new Float32Array(FRAMES * N * 4), ball: new Float32Array(FRAMES * 7), n: 0, head: 0 };
    this.recEvents = []; this.clock = 0; this.replay = null;
    this.w = { ball: { x: 0, y: 0.11, z: 0, vx: 0, vz: 0 }, at: p => this.where(p), dir: 1, lead: 0 };
    this._v = new THREE.Vector3();
  }

  setQuality(q) {
    this.quality = QUALITY[q] ? q : 'high'; const Q = QUALITY[this.quality];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.pixel));
    this.renderer.shadowMap.enabled = Q.shadows > 0; this.post.configure(Q.post);
    if (this.stadium) { this.stadium.setShadows(Q.shadows, Q.floods); this.scene.traverse(o => { if (o.material) for (const m of [o.material].flat()) m.needsUpdate = true; }); }
  }
  resize(w, h) { this.renderer.setSize(w, h, false); this.camera.cam.aspect = w / h; this.camera.cam.updateProjectionMatrix(); }

  // ------------------------------------------------------------------ loading

  loadStadium(def, time, awayColor, weather = 'clear') {
    this.stadium?.dispose(); this.weather?.dispose();
    if (this.pitch) { this.scene.remove(this.pitch, this.flags); this.pitch.geometry.dispose(); this.pitch.material.dispose(); }
    const Q = QUALITY[this.quality], st = this.stadium = new Stadium(this.scene, this.renderer, def, { time, weather, awayColor, density: Q.density, shadows: Q.shadows, floods: Q.floods, env: Q.env }), G = this.post.grade; this.wet = st.T.wet; G.bloom = st.T.bloom; G.lift.setRGB(st.T.lift * 0.6, st.T.lift * 0.8, st.T.lift * 1.6); G.saturation = time === 'night' ? 1.08 : 1.05;
    this.pitch = createPitch({ mowing: def.mowing, wear: def.capacity < 26000 ? 0.75 : 0.35 }); this.pitch.userData.uniforms.uWet.value = st.T.snow ? 0.12 : st.T.wet; this.pitch.userData.uniforms.uSnow.value = st.T.snow; this.scene.add(this.pitch); this.weather = new Weather(this.scene, st.T, { low: 0.35, medium: 0.65, high: 1 }[this.quality]);
    this.flags = cornerFlags(def.color); this.scene.add(this.flags);
    this.exposure = this.stadium.T.exposure;
    for (const g of this.goals) g.u.uLight.value = this.stadium.T.net;
  }

  /** One texture sheet per strip, shared by everyone who wears it. */
  sheetFor(kit, o) { const k = JSON.stringify([kit, o.gk, o.ref, o.team?.id]); let t = this.sheets.get(k); if (!t) this.sheets.set(k, t = paintKit(kit, { ...o, size: QUALITY[this.quality].sheet })); return t; }
  dress(d, kit, o) {
    const look = lookOf(d), long = look.sleeves === 'long' || o.gk, front = !!o.team?.national && !o.ref;
    const b = new Person(this.sheetFor(kit, o), look, { height: d.height, long, gloves: o.gk, front, folds: this.quality !== 'low', marks: o.ref ? null : paintMarks(d.shirt || d.last, d.number), colors: o.ref ? null : markColors(kit) }); this.scene.add(b.group); return b;
  }
  bodyFor(p) {
    let b = this.bodies.get(p);
    if (!b) { const gk = p.isGK; b = this.dress(p.data, gk ? this.keeperKit(p.team) : p.team.kit, { team: p.team.data, gk }); b.anim = new Animator(p.index + p.team.side * 13); b.who = p; this.bodies.set(p, b); }
    return b;
  }
  /** Keepers must stand out from both teams and from each other. */
  keeperKit(team) {
    return this.gkKits[team.side] ||= (() => {
      const avoid = [team.kit, team.opp.kit].map(kitTone).concat(this.gkKits.filter(Boolean).map(k => k.a));
      const [a, b] = [['#c8e62e', '#1b1d22'], ['#f0762b', '#1b1d22'], ['#8f63ee', '#f5f5f2'], ['#24bfc4', '#10201e'], ['#ee6aa7', '#1b1d22'], ['#3a3e48', '#f5f5f2']].map(c => [c, Math.min(...avoid.map(v => colorDistance(c[0], v)))]).sort((x, y) => y[1] - x[1])[0][0];
      return { pattern: 'plain', a, b, shorts: a, socks: a, num: b };
    })();
  }
  loadMatch(match) {
    this.clearMatch(); this.match = match; this.gkKits = [null, null];
    for (const p of match.players) this.bodyFor(p);
    const kit = { pattern: 'plain', a: '#17181c', b: '#e9e6da', shorts: '#17181c', socks: '#17181c', num: '#e9e6da' };
    const clash = match.teams.some(t => { const n = parseInt(kitTone(t.kit).slice(1), 16); return ((n >> 16) & 255) + ((n >> 8) & 255) + (n & 255) < 190; });
    if (clash) Object.assign(kit, { a: '#f0c419', b: '#17181c' });
    this.refB = this.dress(this.refP.data, kit, { ref: true });
    this.resetRecording();
  }
  clearMatch() {
    for (const b of this.bodies.values()) this.dropBody(b);
    for (const t of this.sheets.values()) t.dispose(); this.sheets.clear();
    this.bodies.clear(); if (this.refB) this.dropBody(this.refB); this.refB = null; this.match = null; this.replay = null;
    this.marker.visible = this.ring.visible = this.target.visible = false;
  }
  dropBody(b) { this.scene.remove(b.group); if (b.u.uMark.value.image?.width > 1) b.u.uMark.value.dispose(); b.dispose(); }

  // ------------------------------------------------------------------ markers and particles

  buildMarkers() {
    const tri = document.createElement('canvas'); tri.width = tri.height = 64; const g = tri.getContext('2d'); g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,.65)'; g.lineWidth = 6; g.lineJoin = 'round'; g.beginPath(); g.moveTo(8, 14); g.lineTo(56, 14); g.lineTo(32, 52); g.closePath(); g.stroke(); g.fill();
    this.marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(tri), depthTest: false, transparent: true, color: '#ffd92e' })); this.marker.scale.setScalar(0.62); this.marker.renderOrder = 20; this.scene.add(this.marker);
    const ring = (r0, r1, color, o) => { const q = new THREE.RingGeometry(r0, r1, 40); q.rotateX(-Math.PI / 2); const m = new THREE.Mesh(q, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: o, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3 })); m.position.y = 0.02; m.renderOrder = 2; this.scene.add(m); return m; };
    this.ring = ring(0.5, 0.6, '#ffd92e', 0.85); this.target = ring(0.5, 0.58, '#ffffff', 0.8);
    this.drop = ring(0.2, 0.28, '#ffffff', 0.6);                                              // where a high ball will land
    const pts = new Float32Array(3 * 22); this.aimGeo = new THREE.BufferGeometry(); this.aimGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    this.aim = new THREE.Points(this.aimGeo, new THREE.PointsMaterial({ color: '#ffd92e', size: 0.2, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false })); this.aim.frustumCulled = false; this.scene.add(this.aim);
    this.marker.visible = this.ring.visible = this.target.visible = this.aim.visible = this.drop.visible = false;
  }
  buildParticles() {
    const n = this.pn = 160; this.pv = new Float32Array(n * 3); this.pl = new Float32Array(n); this.pi = 0;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3).fill(-50), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.parts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.075, vertexColors: true, transparent: true, opacity: 0.95 })); this.parts.frustumCulled = false; this.scene.add(this.parts);
  }
  burst(x, y, z, n, sp, vx = 0, vz = 0, kind = 'turf') {
    const P = this.parts.geometry.attributes.position, C = this.parts.geometry.attributes.color;
    for (let i = 0; i < n; i++) { const k = this.pi = (this.pi + 1) % this.pn, a = Math.random() * 6.28, r = Math.random() * sp; P.setXYZ(k, x + Math.cos(a) * 0.1, y, z + Math.sin(a) * 0.1); this.pv[k * 3] = Math.cos(a) * r + vx * 0.4; this.pv[k * 3 + 1] = 1 + Math.random() * 2.4; this.pv[k * 3 + 2] = Math.sin(a) * r + vz * 0.4; this.pl[k] = 0.5 + Math.random() * 0.4; const s = 0.5 + Math.random() * 0.5; kind === 'turf' ? (Math.random() < 0.7 ? C.setXYZ(k, 0.09 * s, 0.26 * s, 0.05 * s) : C.setXYZ(k, 0.13 * s, 0.09 * s, 0.05 * s)) : C.setXYZ(k, 0.9, 0.95, 1); }
    C.needsUpdate = true;
  }
  stepParticles(dt) {
    const P = this.parts.geometry.attributes.position;
    for (let k = 0; k < this.pn; k++) if (this.pl[k] > 0) { this.pl[k] -= dt; this.pv[k * 3 + 1] -= 9.8 * dt; let y = P.getY(k) + this.pv[k * 3 + 1] * dt; if (y < 0.01) { y = 0.01; this.pv[k * 3] = this.pv[k * 3 + 2] = this.pv[k * 3 + 1] = 0; } P.setXYZ(k, P.getX(k) + this.pv[k * 3] * dt, this.pl[k] <= 0 ? -50 : y, P.getZ(k) + this.pv[k * 3 + 2] * dt); }
    P.needsUpdate = true;
  }

  /** React to simulation events that change the picture. */
  event(e, m) {
    const b = m.ball;
    if (e.type === 'net') { const g = this.goals[b.x > 0 ? 1 : 0], s = e.speed ?? e.sp ?? 12; g.hit(b.x, b.y, b.z, s); this.recEvents.push({ t: this.clock, k: 'net', x: b.x, y: b.y, z: b.z, s }); }
    else if (e.type === 'kick' && e.speed > 15 && b.y < 0.4) { this.burst(e.p.x + e.p.fx * 0.5, 0.05, e.p.z + e.p.fz * 0.5, 7, 1.2, b.vx * 0.1, b.vz * 0.1); }
    else if (e.type === 'tackle' && e.slide) this.burst(e.p.x + e.p.fx * 0.7, 0.05, e.p.z + e.p.fz * 0.7, 16, 1.8, e.p.vx, e.p.vz);
    else if (e.type === 'dive' || e.type === 'contact') this.burst(e.p.x, 0.05, e.p.z, 5, 1);
    if (this.wet > 0.5 && e.type === 'bounce' && e.speed > 2.4) this.burst(e.x, 0.04, e.z, Math.min(14, Math.round(e.speed * 1.6)), 1 + e.speed * 0.14, b.vx * 0.12, b.vz * 0.12, 'spray');
    if (this.wet > 0.5 && (e.type === 'tackle' && e.slide || e.type === 'dive')) this.burst(e.p.x, 0.04, e.p.z, 16, 2, e.p.vx * 0.6, e.p.vz * 0.6, 'spray');
    const feel = (p, what, sec) => this.bodies.get(p)?.anim.react(what, sec);
    if (e.type === 'miss' && (e.near || e.xg > 0.12)) { feel(e.p, 'rue', 2.4); for (const q of e.p.team.active) if (q !== e.p && !q.isGK && Math.hypot(q.x - e.p.x, q.z - e.p.z) < 16) feel(q, (q.index + Math.floor(m.time)) % 2 ? 'applaud' : 'rue', 1.9); }
    else if (e.type === 'foul') { feel(e.p, e.card ? 'argue' : 'hips', e.card ? 2.8 : 1.6); if (e.card) for (const q of e.p.team.active) if (q !== e.p && Math.hypot(q.x - e.p.x, q.z - e.p.z) < 9) feel(q, 'argue', 2); }
    else if (e.type === 'offside') feel(e.p, 'argue', 1.6);
    else if (e.type === 'goal') { const gk = e.team.opp.keeper; if (gk) feel(gk, 'hips', 5); for (const q of e.team.opp.active) if (!q.isGK && q.index % 3 === 0) feel(q, 'hips', 4.5); if (e.assist) feel(e.assist, 'point', 2); }
    else if (e.type === 'save' && e.shooter && e.xg > 0.08) feel(e.shooter, 'rue', 1.8);
    else if (e.type === 'post') this.camera.shake = 0.5;
    else if (e.type === 'cut') { if (!this.camera.shot) this.camera.cutNext = true; for (const q of this.bodies.values()) q.anim.moveW = 0; this.refP.x = b.x - 4; this.refP.z = b.z * 0.6; this.resetRecording(); }
  }

  // ------------------------------------------------------------------ per frame

  where(p) { const b = this.bodies.get(p); return b ? { x: b.group.position.x, y: b.group.position.y, z: b.group.position.z, heading: Math.PI / 2 - b.group.rotation.y } : { x: 0, y: 0, z: 0, heading: 0 }; }

  /** alpha: how far we are between the last two simulation ticks. dt: real seconds since the last frame (0 when paused). */
  update(dt, alpha, ui = {}) {
    const m = this.match;
    if (this.replay) this.playReplay(dt);
    else if (m) this.live(dt, alpha, ui);
    this.camera.update(dt || 1e-4, this.w);
    const cam = this.camera.cam;
    if (this.stadium) { this.stadium.nearGroup.visible = !this.camera.insideNear; this.stadium.update(dt, cam); const C = this.camera, L = C.shot ? C.look : this.w.ball, dist = C.pos.distanceTo(C.look), half = C.shot ? clamp(dist * Math.tan(cam.fov * Math.PI / 360) * cam.aspect * 1.5 + 5, 12, 46) : 46; this.stadium.focus(L.x, L.z, half); this.flags.userData.update(this.stadium.t); this.weather.update(dt, cam, C.look, this.renderer.domElement.height || 720); }
    const F = this.post.focus, want = this.camera.dof || 0; F.on = this.camera.fresh ? want : F.on + (want - F.on) * Math.min(1, dt * 6); F.z = this.camera.pos.distanceTo(this.camera.look); F.range = 0.5 + F.z * 0.12; this.camera.fresh = false;
    for (const g of this.goals) g.update(dt);
    this.stepParticles(dt); this.detail(dt);
    this.markers(ui);
  }

  /** Per frame: choose each player's level of detail, let cloth and hair trail the movement, blink and set the face. */
  detail(dt) {
    const cam = this.camera.cam, near = QUALITY[this.quality].near * Math.tan(13 * Math.PI / 180) / Math.tan(cam.fov * Math.PI / 360), t = this.clock, all = this._all || (this._all = []); all.length = 0; for (const b of this.slots) all.push(b); if (this.refB) all.push(this.refB);
    all.forEach((b, i) => {
      const g = b.group; if (!g.visible) return; const d = g.position.distanceTo(cam.position); b.setLod(d < near * (b.lod ? 0.92 : 1.05) ? 0 : 1);
      const q = b.last || (b.last = { x: g.position.x, y: g.position.y, z: g.position.z, vx: 0, vy: 0, vz: 0, sx: 0, sy: 0, sz: 0 }); if (dt > 0) {
        let vx = (g.position.x - q.x) / dt, vy = (g.position.y - q.y) / dt, vz = (g.position.z - q.z) / dt; if (Math.hypot(vx, vz) > 14) vx = vy = vz = 0; const h = g.rotation.y, c = Math.cos(h), s = Math.sin(h), lx = vx * c - vz * s, lz = vx * s + vz * c;                      // into the player's own frame
        const k = Math.min(1, dt * 9); q.sx += (clamp(-lx * 0.0045, -0.03, 0.03) - q.sx) * k; q.sz += (clamp(-lz * 0.0045, -0.034, 0.02) - q.sz) * k; q.sy += (clamp(-vy * 0.012, -0.02, 0.05) - q.sy) * k; q.x = g.position.x; q.y = g.position.y; q.z = g.position.z;
        b.u.uSway.value.set(q.sx, q.sy, q.sz); b.u.uTime.value = t * (0.35 + Math.min(1.4, Math.hypot(vx, vz) * 0.2)) + i;
      }
      if (b.lod === 0) { const e = b.u.uExpr.value, bl = (t * 0.27 + i * 0.37) % 1, blink = bl > 0.965 ? Math.sin((bl - 0.965) / 0.035 * Math.PI) : 0, m = b.mood || (b.mood = { shout: 0, smile: 0, strain: 0 }), w = this.moodOf(b); for (const n in m) m[n] += ((w[n] || 0) - m[n]) * Math.min(1, dt * 7); e.set(Math.max(blink, 0), m.shout, m.smile, m.strain); }
      b.u.uWet.value = this.wet || 0;
    });
  }
  /** What a face shows: effort in sprints and jumps, joy after goals, a shout when calling. */
  moodOf(b) { const p = b.who; if (!p) return MOODS.none; const a = p.action?.type; return a === 'celebrate' ? MOODS.joy : a === 'fall' || a === 'stumble' ? MOODS.pain : a === 'header' || a === 'slide' || a === 'dive' || a === 'power' || a === 'shot' ? MOODS.effort : Math.hypot(p.vx, p.vz) > 7.4 ? MOODS.sprint : MOODS.none; }

  live(dt, alpha, ui) {
    const m = this.match, b = m.ball, W = this.w.ball;
    this.clock += dt;
    W.x = lerp(b.px, b.x, alpha); W.y = lerp(b.py, b.y, alpha); W.z = lerp(b.pz, b.z, alpha); W.vx = b.held ? b.held.vx : b.vx; W.vz = b.held ? b.held.vz : b.vz;
    if (Math.hypot(b.x - b.px, b.z - b.pz) > 4) { W.x = b.x; W.y = b.y; W.z = b.z; }
    const spin = b.held ? { x: 0, y: 0, z: 0 } : b.y < 0.13 ? { x: b.vz / 0.11, y: b.wy * 0.2, z: -b.vx / 0.11 } : { x: b.wx, y: b.wy, z: b.wz };
    this.ball.set(W.x, W.y, W.z, spin, dt);
    this.w.lead = clamp((b.owner || b.held || m.passTo)?.team?.dir || 0, -1, 1);
    this.w.dir = ui.dir || 1;
    const live = m.phase === 'play', ahead = alpha * TICK, list = m.players; this.slots.length = 0;
    const s = this._s || (this._s = { x: 0, y: 0, z: 0, heading: 0 });
    list.forEach((p, i) => {
      const body = this.bodyFor(p); this.slots.push(body);
      body.group.visible = p.active;
      if (!p.active) { this.blobs.set(i, 0, 0, 0); return; }
      const jump = Math.hypot(p.x - p.px, p.z - p.pz) > 1.2;
      s.x = jump ? p.x : lerp(p.px, p.x, alpha); s.z = jump ? p.z : lerp(p.pz, p.z, alpha); s.y = lerp(p.py, p.y, alpha); s.heading = wrapAngle(p.pheading + angleDiff(p.pheading, p.heading) * alpha);
      const near = Math.hypot(p.x - b.x, p.z - b.z) < 14;
      const holding = b.held === p ? (m.restart?.type === 'throwin' || p.action?.type === 'throwin' ? 'throw' : 'hands') : null;
      if (dt > 0) body.anim.update(p, s, W, { dt: Math.min(dt, 0.05), ahead: ahead - TICK, alert: live && near, ballLive: live, holding });
      body.set(s.x, s.y, s.z, s.heading, body.anim.pose);
      this.blobs.set(i, s.x, s.z, 1.05 / (1 + s.y));
    });
    const grip = b.held && this.bodies.get(b.held)?.anim.ballPos; if (grip) { this.ball.set(grip.x, grip.y, grip.z, { x: 0, y: 0, z: 0 }, dt); W.x = grip.x; W.y = grip.y; W.z = grip.z; }                       // the hands decide where a held ball is seen
    if (dt > 0) this.referee(dt, m, W);
    this.refB.set(this.refP.x, 0, this.refP.z, this.refP.heading || 0, this.refA.pose); this.blobs.set(22, this.refP.x, this.refP.z, 1.05); this.blobs.commit();
    if (dt > 0) this.record();
  }

  /** The referee keeps up with play on a diagonal, out of the passing lanes. */
  referee(dt, m, W) {
    const r = this.refP, d = this.w.lead || 1;
    let tx = clamp(W.x - d * 9, -44, 44), tz = clamp(W.z * 0.55 + (W.x > 0 ? -7 : 7) * (Math.abs(W.z) < 12 ? 1 : 0.3), -26, 26);
    if (m.phase !== 'play' && m.restart?.type === 'penalty') { tx = W.x - Math.sign(W.x) * 3; tz = -9; }
    let dx = tx - r.x, dz = tz - r.z; const D = Math.hypot(dx, dz) || 1, bd = Math.hypot(r.x - W.x, r.z - W.z);
    let v = D < 1.5 ? 0 : clamp(D * 0.75, 1.3, 7);
    if (bd < 4) { dx = r.x - W.x; dz = r.z - W.z; v = 4.5; }
    const l = Math.hypot(dx, dz) || 1, ox = r.vx, oz = r.vz; r.vx = damp(r.vx, dx / l * v, 2.6, dt); r.vz = damp(r.vz, dz / l * v, 2.6, dt);
    r.ax = lerp(r.ax, (r.vx - ox) / dt, 0.2); r.az = lerp(r.az, (r.vz - oz) / dt, 0.2); r.x += r.vx * dt; r.z += r.vz * dt;
    const face = Math.hypot(r.vx, r.vz) > 3.4 ? Math.atan2(r.vz, r.vx) : Math.atan2(W.z - r.z, W.x - r.x); r.heading = wrapAngle((r.heading || 0) + clamp(angleDiff(r.heading || 0, face), -5 * dt, 5 * dt));
    this.refA.update(r, { x: r.x, y: 0, z: r.z, heading: r.heading }, W, { dt: Math.min(dt, 0.05), alert: false });
  }

  markers(ui) {
    const c = ui.controller, show = !!c && !this.replay && !this.camera.shot?.hideMarkers && !ui.hideMarkers, m = this.match;
    const p = show ? c.player : null, on = !!p && p.active && this.bodies.has(p);
    this.marker.visible = this.ring.visible = on;
    if (on) { const q = this.where(p), d = this.camera.cam.position.distanceTo(this._v.set(q.x, 1, q.z)); this.marker.position.set(q.x, q.y + 2.05 * p.data.height / 180 + 0.2, q.z); this.marker.scale.setScalar(clamp(d * this.camera.cam.fov * 0.00052, 0.2, 1.1)); this.ring.position.set(q.x, 0.02, q.z); }
    const t = show ? c.preview : null; this.target.visible = !!t && this.bodies.has(t);
    if (this.target.visible) { const q = this.where(t); this.target.position.set(q.x, 0.02, q.z); }
    // Landing spot of a high ball
    const b = m?.ball; this.drop.visible = false;
    if (b && show && m.phase === 'play' && !b.held && !b.owner && b.y > 1.6) { const path = b.predict(); for (let i = 0; i < path.n; i++) if (path.y[i] < 0.3 && i > 2) { this.drop.visible = Math.abs(path.x[i]) < 53 && Math.abs(path.z[i]) < 35; this.drop.position.set(path.x[i], 0.02, path.z[i]); break; } }
    // Dotted aiming line at set pieces
    const r = m?.restart; this.aim.visible = show && m?.phase === 'ready' && r?.taker?.team === c.team && r.type !== 'penalty' && r.aim !== undefined && !r.taken;
    if (this.aim.visible) { const a = this.aimGeo.attributes.position, L = r.type === 'throwin' ? 12 : 15; for (let i = 0; i < 22; i++) a.setXYZ(i, r.x + Math.cos(r.aim) * (1 + i / 21 * L), 0.06, r.z + Math.sin(r.aim) * (1 + i / 21 * L)); a.needsUpdate = true; }
  }

  // ------------------------------------------------------------------ recording and replays

  resetRecording() { this.rec.n = 0; this.rec.head = 0; this.recEvents.length = 0; }
  record() {
    const R = this.rec, last = (R.head + FRAMES - 1) % FRAMES;
    if (R.n && this.clock - R.t[last] < 1 / FPS - 0.002) return;
    const f = R.head; R.t[f] = this.clock;
    for (let i = 0; i < 22; i++) { const b = this.slots[i]; if (!b) continue; const g = b.group, o = (f * N + i) * 4; R.pose.set(b.anim.pose, (f * N + i) * NDOF); R.root[o] = b.group.visible ? g.position.x : 999; R.root[o + 1] = g.position.y; R.root[o + 2] = g.position.z; R.root[o + 3] = Math.PI / 2 - g.rotation.y; }
    const o = (f * N + 22) * 4; R.pose.set(this.refA.pose, (f * N + 22) * NDOF); R.root[o] = this.refP.x; R.root[o + 1] = 0; R.root[o + 2] = this.refP.z; R.root[o + 3] = this.refP.heading;
    const p = this.ball.mesh, q = f * 7; R.ball[q] = p.position.x; R.ball[q + 1] = p.position.y; R.ball[q + 2] = p.position.z; R.ball[q + 3] = p.quaternion.x; R.ball[q + 4] = p.quaternion.y; R.ball[q + 5] = p.quaternion.z; R.ball[q + 6] = p.quaternion.w;
    R.head = (f + 1) % FRAMES; R.n = Math.min(R.n + 1, FRAMES);
  }
  /** Seconds of footage available. */
  get footage() { const R = this.rec; if (R.n < 2) return 0; return R.t[(R.head + FRAMES - 1) % FRAMES] - R.t[(R.head + FRAMES - R.n) % FRAMES]; }

  /**
   * shots: [{ angle, from, to, speed }] with times in seconds before the end of the recording.
   */
  startReplay(shots, info, onDone) {
    const R = this.rec, end = R.t[(R.head + FRAMES - 1) % FRAMES], begin = R.t[(R.head + FRAMES - R.n) % FRAMES];
    const list = shots.map(s => ({ ...s, a: Math.max(begin, end - s.from), b: Math.max(begin, end - s.to) })).filter(s => s.b - s.a > 0.4);
    if (!list.length) { onDone?.(); return; }
    this.replay = { list, i: 0, t: list[0].a, info, onDone, frame: 0, fired: 0 };
    this.beginShot();
  }
  beginShot() { const r = this.replay, s = r.list[r.i]; r.t = s.a; this.seek(r.t); this.camera.play(s.angle, { ...r.info, hideMarkers: true }); r.fired = this.recEvents.findIndex(e => e.t >= s.a); for (const g of this.goals) g.u.uAmp.value = 0; }
  stopReplay() { const r = this.replay; if (!r) return; this.replay = null; this.camera.stop(); r.onDone?.(); }
  playReplay(dt) {
    const r = this.replay, s = r.list[r.i];
    const k = clamp01((r.t - s.a) / (s.b - s.a)), slow = s.slowFrom !== undefined && k > s.slowFrom ? s.slow : s.speed;
    r.t += dt * slow;
    while (r.fired >= 0 && r.fired < this.recEvents.length && this.recEvents[r.fired].t <= r.t) { const e = this.recEvents[r.fired++]; this.goals[e.x > 0 ? 1 : 0].hit(e.x, e.y, e.z, e.s); }
    if (r.t >= s.b) { r.i++; if (r.i >= r.list.length) { this.stopReplay(); return; } this.beginShot(); return; }
    this.seek(r.t, dt * slow);
  }
  seek(t, dt = 0) {
    const R = this.rec, base = R.head + FRAMES - R.n; let lo = 0, hi = R.n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (R.t[(base + mid) % FRAMES] <= t) lo = mid; else hi = mid; }
    const a = (base + lo) % FRAMES, b = (base + hi) % FRAMES, f = clamp01((t - R.t[a]) / Math.max(1e-4, R.t[b] - R.t[a]));
    const pose = this._rp || (this._rp = new Float32Array(NDOF));
    for (let i = 0; i < N; i++) {
      const body = i < 22 ? this.slots[i] : this.refB; if (!body) continue;
      const oa = (a * N + i) * 4, ob = (b * N + i) * 4, pa = (a * N + i) * NDOF, pb = (b * N + i) * NDOF;
      body.group.visible = R.root[oa] < 900; if (!body.group.visible) { this.blobs.set(i, 0, 0, 0); continue; }
      const jump = Math.hypot(R.root[ob] - R.root[oa], R.root[ob + 2] - R.root[oa + 2]) > 1.2, g = jump ? 0 : f;
      for (let k = 0; k < NDOF; k++) pose[k] = lerp(R.pose[pa + k], R.pose[pb + k], g);
      const x = lerp(R.root[oa], R.root[ob], g), y = lerp(R.root[oa + 1], R.root[ob + 1], g), z = lerp(R.root[oa + 2], R.root[ob + 2], g);
      body.set(x, y, z, R.root[oa + 3] + angleDiff(R.root[oa + 3], R.root[ob + 3]) * g, pose); this.blobs.set(i, x, z, 1.05 / (1 + y));
    }
    this.blobs.commit();
    const A = a * 7, B = b * 7, W = this.w.ball, bx = lerp(R.ball[A], R.ball[B], f), by = lerp(R.ball[A + 1], R.ball[B + 1], f), bz = lerp(R.ball[A + 2], R.ball[B + 2], f);
    W.vx = (R.ball[B] - R.ball[A]) * FPS; W.vz = (R.ball[B + 2] - R.ball[A + 2]) * FPS; W.x = bx; W.y = by; W.z = bz;
    this.ball.set(bx, by, bz, { x: 0, y: 0, z: 0 }, 0); this.ball.mesh.quaternion.set(R.ball[A + 3], R.ball[A + 4], R.ball[A + 5], R.ball[A + 6]);
  }

  render() { this.post.render(this.scene, this.camera.cam, this.exposure); }
  /** Project a pitch point to CSS pixels. */
  project(x, y, z) { const v = this._v.set(x, y, z).project(this.camera.cam), c = this.renderer.domElement; return { x: (v.x + 1) / 2 * c.clientWidth, y: (1 - v.y) / 2 * c.clientHeight, on: v.z < 1 }; }
}
