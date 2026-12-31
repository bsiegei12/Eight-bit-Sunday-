// injuries.js - what can go wrong and for how long. Shared by the match engine, quick simulation and both careers.
// sev: how badly it affects him now (over 0.55 he cannot carry on). days: time out, picked inside the range.
export const INJURIES = [
  { name: 'Knock', days: [1, 5], sev: 0.2, w: 26, contact: 1 },
  { name: 'Dead leg', days: [2, 7], sev: 0.35, w: 14, contact: 1 },
  { name: 'Bruised ankle', days: [4, 12], sev: 0.45, w: 14, contact: 1 },
  { name: 'Sprained ankle', days: [14, 42], sev: 0.75, w: 11, contact: 1 },
  { name: 'Knee ligament sprain', days: [21, 60], sev: 0.85, w: 5, contact: 1 },
  { name: 'Broken toe', days: [28, 50], sev: 0.7, w: 2, contact: 1 },
  { name: 'Concussion', days: [10, 16], sev: 0.8, w: 3, contact: 1 },
  { name: 'Torn cruciate ligament', days: [180, 280], sev: 1, w: 0.7, contact: 1 },
  { name: 'Muscle tightness', days: [2, 6], sev: 0.3, w: 20, contact: 0 },
  { name: 'Hamstring strain', days: [14, 38], sev: 0.75, w: 18, contact: 0 },
  { name: 'Calf strain', days: [10, 28], sev: 0.68, w: 12, contact: 0 },
  { name: 'Groin strain', days: [9, 26], sev: 0.62, w: 12, contact: 0 },
  { name: 'Thigh strain', days: [12, 32], sev: 0.7, w: 11, contact: 0 },
  { name: 'Hamstring tear', days: [45, 95], sev: 0.95, w: 3, contact: 0 },
  { name: 'Achilles tendon injury', days: [90, 200], sev: 1, w: 0.6, contact: 0 },
];
/** Pick one. bad (0..1) leans toward the serious end. */
export function rollInjury(rng, contact, bad = 0.4) {
  const it = rng.weighted(INJURIES.filter(i => !!i.contact === !!contact), i => i.w * (0.4 + (1 - Math.abs(i.sev - bad)) * 1.2));
  return { name: it.name, days: Math.round(it.days[0] + (it.days[1] - it.days[0]) * rng.next() ** 1.4), sev: it.sev };
}
