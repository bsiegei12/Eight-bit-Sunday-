// Regression tests for the overhaul: input layer, difficulty, extra time and shoot-outs, tackling grace, response times.
import test from 'node:test'; import assert from 'node:assert/strict';
import { make, until, solo, HumanController } from './helpers.mjs'; import { PITCH } from '../js/sim/constants.js';
import { LEVELS, SLIDERS, makeProfile, adaptLevel, levelById } from '../js/sim/difficulty.js';
import { deadZone, layoutFor, isSony } from '../js/input/pads.js';
const HL = PITCH.HL, setup = o => { const m = make({ humans: [0], ...o }), c = new HumanController(m.teams[0]); m.controllers.push(c); return { m, c, it: c.intent }; };

test('stick dead zone: centre ignored, edge is full, direction kept, no jump where it starts', () => {
  const o = {}, f = (x, y) => (deadZone(x, y, 0.12, 0.94, o), o); assert.equal(Math.hypot(f(0.08, 0.05).x, o.y), 0); assert.ok(Math.abs(f(0.94, 0).x - 1) < 1e-6); assert.ok(f(0.13, 0).x > 0 && o.x < 0.05);
  f(0.6, 0.6); assert.ok(Math.abs(o.x - o.y) < 1e-9 && Math.hypot(o.x, o.y) <= 1.0001);
});
test('Xbox and PlayStation controllers are told apart', () => {
  assert.equal(isSony('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), true); assert.equal(isSony('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 02ea)'), false);
  assert.ok(layoutFor({ id: 'x', mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array(17).fill({}) }));
});
test('six levels, each harder than the last in how the opposition behaves', () => {
  assert.equal(LEVELS.length, 6); const p = LEVELS.map(l => makeProfile(l.id).cpu ?? makeProfile(l.id)); for (let i = 1; i < 6; i++) for (const [k, dir] of [['press', 1], ['tackle', 1], ['cut', 1], ['passErr', -1], ['tempo', -1], ['lapse', -1], ['react', -1], ['mark', -1]]) assert.ok((p[i][k] - p[i - 1][k]) * dir >= -1e-9, `${k} from ${LEVELS[i - 1].id} to ${LEVELS[i].id}: ${p[i - 1][k]} > ${p[i][k]}`);
  assert.equal(SLIDERS.length, 9); assert.ok(levelById('something old').id);
});
test('adaptive difficulty moves by less than a level and stays in range', () => {
  const win = adaptLevel(1, { gf: 5, ga: 0, xgf: 4, xga: 0.2 }), loss = adaptLevel(1, { gf: 0, ga: 4, xgf: 0.2, xga: 3 }); assert.ok(win > 1 && win <= 2); assert.ok(loss < 1 && loss >= 0);
  assert.equal(adaptLevel(0, { gf: 0, ga: 9, xgf: 0, xga: 6 }), 0); assert.ok(adaptLevel(5, { gf: 9, ga: 0, xgf: 6, xga: 0 }) <= 5);
});
test('a level cup tie goes to extra time and penalties and always has a winner', () => {
  for (const seed of [3, 11]) {
    const m = make({ seed, halfMinutes: 1, rules: { extraTime: true, penalties: true } }), breaks = []; for (const t of m.teams) for (const p of t.active) p.at = { ...p.at, finishing: 1 };
    for (let i = 0; i < 60 * 600 && m.phase !== 'fulltime'; i++) { m.step(); for (const e of m.drain()) if (e.type === 'goal' && m.half < 5 && !m.shootout) m.teams.forEach(t => { t.goals = 0; }); if (m.phase === 'halftime') { breaks.push(m.next); m.startSecondHalf(); } }
    assert.equal(m.phase, 'fulltime'); assert.deepEqual(breaks, [2, 3, 4, 5]); assert.ok(m.pens && m.pens[0] !== m.pens[1]); assert.equal(m.winner, m.pens[0] > m.pens[1] ? 0 : 1);
  }
});
test('a tackle pressed a moment after winning the ball does not shoot it away', () => {
  const { m, c, it } = setup({ difficulty: 'rookie' }), o = m.teams[1].active[9], d = m.teams[0].active[3]; solo(m, o, -30, 0); d.resetTo(-31.2, 0, 0); c.setActive(m, d, true); it.down.pass = true; it.hit.pass = true; const ev = until(m, m => m.ball.owner === d, 6);
  if (m.ball.owner !== d) { m.ball.owner = d; m.possTeam = d.team; m.step(); } it.hit.pass = false; it.down.pass = false; it.hit.shoot = true; it.down.shoot = true; m.step(); ev.push(...m.drain()); it.down.shoot = false; it.rel.shoot = true; m.step(); it.rel.shoot = false; it.hit.shoot = false;
  const after = until(m, () => false, 0.8); assert.ok(!after.some(e => e.type === 'kick' && e.shot && e.p === d), 'no accidental shot');
});
test('the ball leaves the foot quickly after the button is let go, even at a sprint', () => {
  for (const [k, limit] of [['pass', 6], ['shoot', 10], ['lob', 8], ['through', 6]]) for (const sprint of [false, true]) {
    const { m, c, it } = setup(), p = m.teams[0].active[7]; solo(m, p, -10, 0); c.setActive(m, p, true); it.mx = 1; it.mag = 1; it.sprint = it.down.sprint = sprint; for (let i = 0; i < 90; i++) m.step(); m.drain();
    it.hit[k] = it.down[k] = true; for (let i = 0; i < 10; i++) { m.step(); it.hit[k] = false; } it.down[k] = false; it.rel[k] = true; let n = 0, gone = false; while (n < 60 && !gone) { m.step(); it.rel[k] = false; n++; gone = m.drain().some(e => e.type === 'kick' && e.p === p); } assert.ok(gone && n <= limit, `${k}${sprint ? ' at a sprint' : ''}: ${n} ticks`);
  }
});
test('Rookie passes find the onside team-mate when a run was too early', () => {
  let good = 0; for (let k = 0; k < 6; k++) { const { m, c, it } = setup({ difficulty: 'rookie', seed: 40 + k }), T = m.teams[0].active, p = T[7], early = T[9], safe = T[8]; solo(m, p, 5, 0); m.teams[1].active.forEach((d, i) => { if (!d.isGK) d.resetTo(20, i * 5 - 25, Math.PI); }); early.resetTo(22, 3, 0); safe.resetTo(17, 6, 0); c.setActive(m, p, true); it.mx = 0.98; it.mz = 0.22; it.mag = 1; it.hit.pass = it.down.pass = true; for (let i = 0; i < 9; i++) { m.step(); it.hit.pass = false; } it.down.pass = false; it.rel.pass = true; for (let i = 0; i < 8 && !m.passTo; i++) { m.step(); it.rel.pass = false; } if (m.passTo === safe) good++; }
  assert.ok(good >= 5, `${good} of 6 went to the onside player`);
});
test('player positions stay on the pitch and speeds stay human over a whole match', () => {
  const m = make({ halfMinutes: 1 }); let worst = 0; for (let i = 0; i < 60 * 150 && m.phase !== 'fulltime'; i++) { const was = m.players.map(p => [p.x, p.z]); m.step(); const ev = m.drain(); if (m.phase === 'halftime') { m.startSecondHalf(); m.drain(); continue; } if (m.phase === 'play' && !ev.length) m.players.forEach((p, j) => { if (p.active) worst = Math.max(worst, Math.hypot(p.x - was[j][0], p.z - was[j][1]) * 60); }); }
  assert.ok(worst < 11.5, `fastest anybody moved: ${worst.toFixed(1)} m/s`); for (const p of m.players) assert.ok(Math.abs(p.x) < HL + 8 && Math.abs(p.z) < PITCH.HW + 8);
});
