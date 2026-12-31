import test from 'node:test'; import assert from 'node:assert/strict';
import { make, TEAMS } from './helpers.mjs';

function play(o) {
  const m = make(o); let steps = 0; const ev = {};
  while (m.phase !== 'fulltime' && steps++ < 60 * 60 * 14) {
    m.step(); if (m.phase === 'halftime') m.startSecondHalf(); for (const e of m.drain()) ev[e.type] = (ev[e.type] || 0) + 1;
    if (steps % 30 === 0) { const b = m.ball; assert.ok(Number.isFinite(b.x + b.y + b.z + b.vx + b.vy + b.vz), 'ball is finite'); assert.ok(b.y > 0 && b.speed < 60); for (const p of m.players) if (p.active) { assert.ok(Number.isFinite(p.x + p.z + p.heading), p.name); assert.ok(Math.abs(p.x) < 62 && Math.abs(p.z) < 44, `${p.name} left the ground: ${p.x}, ${p.z}`); assert.ok(p.speed < 13, `${p.name} at ${p.speed}`); } }
  }
  assert.equal(m.phase, 'fulltime'); return { m, ev };
}
for (const [i, difficulty] of ['rookie', 'amateur', 'pro', 'elite', 'icon'].entries()) test(`a full ${difficulty} match reaches full time with sane numbers`, () => {
  const { m, ev } = play({ home: TEAMS[i * 4], away: TEAMS[i * 4 + 3], seed: 70 + i, difficulty }); assert.ok(m.clock >= 90); assert.ok(ev.kick > 40, 'the ball gets played');
  for (const t of m.teams) { const s = t.stats; assert.equal(t.goals, m.log.filter(e => e.type === 'goal' && e.side === t.side).length); assert.ok(s.passesOk <= s.passes); assert.ok(s.onTarget <= s.shots); assert.ok(t.players.reduce((a, p) => a + p.stats.goals, 0) <= t.goals); assert.ok(t.active.every(p => p.fitness > 0.2 && p.fitness <= 1)); }
});
test('the same seed replays the same match', () => { const f = () => { const { m } = play({ seed: 9 }); return JSON.stringify([m.teams.map(t => [t.goals, t.stats]), m.ball.x]); }; assert.equal(f(), f()); });
test('every club has a full squad, three kits and original details', () => { const names = new Set(); for (const t of TEAMS) { assert.ok(!names.has(t.name)); names.add(t.name); assert.equal(t.kits.length, 3); assert.ok(t.players.length >= 18, t.name); assert.ok(t.players.filter(p => p.pos === 'GK').length >= 2, t.name); assert.equal(new Set(t.players.map(p => p.number)).size, t.players.length, `${t.name} shirt numbers`); for (const p of t.players) { assert.ok(p.ovr >= 40 && p.ovr <= 99); assert.ok(p.age >= 16 && p.age <= 40); } } assert.equal(TEAMS.length, 24); });
