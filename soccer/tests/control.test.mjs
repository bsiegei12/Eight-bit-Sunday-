import test from 'node:test'; import assert from 'node:assert/strict';
import { make, until, solo, same, HumanController } from './helpers.mjs'; import { PITCH } from '../js/sim/constants.js';
const HL = PITCH.HL;
const setup = (o) => { const m = make({ humans: [0], ...o }), c = new HumanController(m.teams[0]); m.controllers.push(c); return { m, c, it: c.intent }; };
/** Hold a button for some seconds while pointing the stick, then let go. */
function press(m, it, k, sec, x = 0, z = 0) { const ev = []; it.mx = x; it.mz = z; it.mag = x || z ? 1 : 0; it.down[k] = true; it.hit[k] = true; for (let i = 0; i < sec * 60; i++) { m.step(); ev.push(...m.drain()); } it.down[k] = false; it.rel[k] = true; return ev; }

test('the stick moves the active player, sprint is faster', () => {
  const dist = sprint => { const { m, c, it } = setup(), p = m.teams[0].active[7]; solo(m, p, -20, 0); c.setActive(m, p, true); it.mx = 1; it.mz = 0; it.mag = 1; it.sprint = it.down.sprint = sprint; for (let i = 0; i < 180; i++) m.step(); same(c.player, p); return p.x + 20; };
  const jog = dist(false), run = dist(true); assert.ok(jog > 9, `jog ${jog}`); assert.ok(run > jog * 1.3, `sprint ${run} v ${jog}`);
});
test('a tapped pass finds the team-mate being aimed at', () => { const { m, c, it } = setup(), p = m.teams[0].active[6], q = m.teams[0].active[7]; solo(m, p, 0, 0); q.resetTo(12, 3, 0); c.setActive(m, p, true); const ev = press(m, it, 'pass', 0.1, 0.97, 0.24); it.mag = 0; ev.push(...until(m, m => m.ball.owner === q, 4)); assert.ok(ev.some(e => e.type === 'kick' && e.p === p && e.kind === 'short')); same(m.ball.owner, q); same(c.player, q); });
test('holding shoot longer hits it harder', () => { const speed = sec => { const { m, c, it } = setup(), p = m.teams[0].active[9]; solo(m, p, HL - 20, 0); c.setActive(m, p, true); const ev = press(m, it, 'shoot', sec, 1, 0); ev.push(...until(m, () => ev.some(e => e.type === 'kick') , 1.2)); const all = [...ev, ...until(m, m => m.phase !== 'play', 0.5)], k = all.find(e => e.type === 'kick' && e.shot); assert.ok(k, 'no shot'); return k.speed; }; const a = speed(0.1), b = speed(0.6); assert.ok(b > a + 3, `${a.toFixed(1)} v ${b.toFixed(1)}`); });
test('lob, through ball and finesse produce their own kinds of kick', () => {
  for (const [k, mod, kind] of [['lob', null, 'lob'], ['through', null, 'through'], ['shoot', 'mod', 'finesse'], ['shoot', 'shield', 'power']]) { const { m, c, it } = setup(), p = m.teams[0].active[6], q = m.teams[0].active[9]; solo(m, p, k === 'shoot' ? HL - 21 : 0, 0); q.resetTo(k === 'shoot' ? 20 : 20, 8, 0); c.setActive(m, p, true); if (mod) it.down[mod] = true; const ev = press(m, it, k, 0.3, 0.93, 0.37); ev.push(...until(m, () => false, 0.9)); assert.ok(ev.some(e => e.type === 'kick' && e.p === p && e.kind === kind), `${k}+${mod}: ${ev.filter(e => e.type === 'kick').map(e => e.kind)}`); }
});
test('switching gives a different defender, tackle and slide are performed', () => {
  const { m, c, it } = setup(), o = m.teams[1].active[9]; solo(m, o, 0, 0); m.teams[0].active[3].resetTo(-6, 2, 0); m.teams[0].active[5].resetTo(-7, -3, 0); c.setActive(m, m.teams[0].active[3], true); const was = c.player; press(m, it, 'switch', 0.05); until(m, () => false, 0.05); assert.ok(c.player !== was);
  for (const [k, a] of [['shoot', 'tackle'], ['lob', 'slide']]) { const { m, c, it } = setup(), o = m.teams[1].active[9], d = m.teams[0].active[3]; solo(m, o, 0, 0); d.resetTo(-1.6, 0, 0); c.setActive(m, d, true); let seen = false; it.hit[k] = it.down[k] = true; for (let i = 0; i < 20; i++) { m.step(); if (d.action?.type === a) seen = true; } assert.ok(seen, a); }
});
test('the player takes their own set pieces', () => { const { m, c, it } = setup(); until(m, m => m.phase === 'ready', 10); same(m.restart.team, m.teams[0]); for (let i = 0; i < 60; i++) m.step(); assert.equal(m.phase, 'ready', 'waits for the human'); const ev = press(m, it, 'pass', 0.1); ev.push(...until(m, m => m.phase === 'play', 3)); assert.equal(m.phase, 'play'); assert.ok(c.player); });
test('penalties: a well-struck corner beats most dives and some are saved', () => {
  let goals = 0, n = 30; for (let s = 0; s < n; s++) { const { m, it } = setup({ seed: 50 + s }), v = m.teams[0].active[9]; solo(m, v, HL - 8, 0); m.foul(m.teams[1].active[3], v, 0.2); until(m, m => m.phase === 'ready', 14); press(m, it, 'shoot', 0.3, 0.3, s % 2 ? 0.9 : -0.9); until(m, m => m.teams[0].goals > 0 || m.time > 0 && m.phase !== 'ready' && m.phaseT > 4, 6); goals += m.teams[0].goals; } assert.ok(goals >= n * 0.5 && goals < n, `${goals}/${n}`);
});
