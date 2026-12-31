import test from 'node:test'; import assert from 'node:assert/strict';
import { make, until, solo, same } from './helpers.mjs'; import { beginKick } from '../js/sim/possession.js'; import { PITCH } from '../js/sim/constants.js';
const HL = PITCH.HL, HW = PITCH.HW;
const free = m => { for (const p of m.players) p.touchCd = 2; m.ball.owner = null; m.lastShot = null; };

test('a match kicks off with eleven a side in their own halves', () => { const m = make(); until(m, m => m.phase === 'ready', 10); assert.equal(m.phase, 'ready'); for (const t of m.teams) { assert.equal(t.active.length, 11); assert.equal(t.active.filter(p => p.isGK).length, 1); for (const p of t.active) assert.ok(p.x * t.dir < 0.8, `${p.name} at ${p.x}`); } });
test('ball over the touchline is a throw-in to the other side', () => { const m = make(); const p = m.teams[0].active[6]; solo(m, p, 0, HW - 3); free(m); m.lastTouch = p; m.ball.setVel(0, 0, 14); const ev = until(m, m => m.phase !== 'play', 3); assert.ok(ev.some(e => e.type === 'dead' && e.kind === 'throwin' && e.team === m.teams[1])); });
test('off a defender over his own goal line is a corner, off an attacker a goal kick', () => {
  for (const [side, kind] of [[1, 'corner'], [0, 'goalkick']]) { const m = make(); const p = m.teams[side].active[6]; solo(m, p, HL - 3, 14); free(m); m.lastTouch = p; m.ball.setVel(15, 0, 0); const ev = until(m, m => m.phase !== 'play', 3), d = ev.find(e => e.type === 'dead'); assert.equal(d?.kind, kind); same(d.team, kind === 'corner' ? m.teams[0] : m.teams[1]); }
});
test('the whole ball over the line is a goal, then the other side kicks off', () => {
  const m = make(), p = m.teams[0].active[9]; solo(m, p, HL - 6, 0); for (const k of m.teams) k.keeper.resetTo(0, 30, 0); free(m); m.lastTouch = p; m.ball.setVel(22, 1, 0); const ev = until(m, m => m.phase === 'goal', 3); assert.equal(m.teams[0].goals, 1); same(ev.find(e => e.type === 'goal').scorer, p); assert.equal(p.stats.goals, 1); assert.equal(m.log[0].name, p.name);
  until(m, m => m.phase === 'ready', 14); assert.equal(m.restart.type, 'kickoff'); same(m.restart.team, m.teams[1]);
});
test('a shot that goes in off the goalkeeper belongs to the shooter', () => { const m = make(), p = m.teams[0].active[9], k = m.teams[1].keeper; solo(m, p, HL - 12, 0); m.ball.owner = null; m.lastTouch = k; m.lastShot = null; m.savedShot = { p, xg: 0.2, dist: 12, kind: 'shot', at: m.time }; m.goal(m.teams[0].dir); assert.equal(m.log[0].own, false); same(m.log[0].player, p); });
test('offside is given when a man beyond the last line receives', () => {
  const m = make(), p = m.teams[0].active[7], q = m.teams[0].active[9]; solo(m, p, 5, 0); q.resetTo(33, 2, 0); m.teams[1].active.filter(o => !o.isGK).forEach((o, i) => o.resetTo(20, 26 - i, 0)); m.step();
  const d = Math.hypot(q.x - p.x, q.z - p.z); beginKick(m, p, { kind: 'short', ax: (q.x - p.x) / d, az: (q.z - p.z) / d, power: 0.6, target: q });
  const ev = until(m, m => m.phase !== 'play', 5); assert.ok(ev.some(e => e.type === 'offside' && e.p === q), ev.map(e => e.type).join(' '));
});
test('fouls: free kick outside the box, penalty inside, two yellows are a red', () => {
  const m = make(), v = m.teams[0].active[9], d = m.teams[1].active[3]; solo(m, v, 10, 5); m.foul(d, v, 0.2); assert.equal(m.restart.type, 'freekick'); same(m.restart.team, m.teams[0]);
  m.phase = 'play'; v.resetTo(HL - 9, 3, 0); m.foul(d, v, 0.7); assert.equal(m.restart.type, 'penalty'); assert.equal(d.yellow, 1); m.phase = 'play'; v.resetTo(0, 3, 0); m.foul(d, v, 0.7); assert.equal(m.teams[1].stats.red, 1); until(m, m => m.phase === 'ready', 14); assert.equal(m.teams[1].active.length, 10); assert.ok(!m.teams[1].active.includes(d));
});
test('substitutions: applied at a stoppage, limited, no way back on', () => {
  const m = make(), t = m.teams[0], off = t.active[8], on = t.bench.find(b => b.pos !== 'GK'); until(m, m => m.phase === 'play', 12); assert.ok(m.queueSub(t, off.id, on.id)); assert.ok(t.active.includes(off)); m.deadBall('throwin', t, 0, HW); until(m, m => m.phase === 'ready', 14); assert.ok(!t.active.includes(off)); assert.ok(t.active.some(p => p.data.id === on.id)); assert.equal(t.active.length, 11); assert.equal(t.subsLeft, 4); assert.ok(!t.bench.some(b => b.id === off.data.id));
});
test('formations can change mid-match and always keep one goalkeeper', () => { const m = make(), t = m.teams[0]; until(m, m => m.phase === 'play', 12); for (const f of ['4-4-2', '3-5-2', '4-1-2-1-2', '4-2-3-1', '4-3-3']) { m.reshape(t, f); assert.equal(t.formation, f); assert.equal(new Set(t.active.map(p => p.slot)).size, 11); assert.equal(t.active.filter(p => p.isGK).length, 1); for (let i = 0; i < 60; i++) m.step(); } });
