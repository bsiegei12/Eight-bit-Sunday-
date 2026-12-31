// weather.js - playing conditions: what the engine needs to know, and which weather suits a place and a month.
export const CONDITIONS = {
  clear: { name: 'Clear', wet: 0, snow: 0 },
  cloudy: { name: 'Overcast', wet: 0.05, snow: 0 },
  rain: { name: 'Rain', wet: 0.7, snow: 0 },
  storm: { name: 'Heavy rain', wet: 1, snow: 0 },
  mist: { name: 'Mist', wet: 0.25, snow: 0 },
  snow: { name: 'Snow', wet: 0.35, snow: 1 },
};
export const conditionOf = id => CONDITIONS[id] || CONDITIONS.clear;

// Rough chances by climate and season: [clear, cloudy, rain, storm, mist, snow]. Months 0 to 11, northern half of the world.
const NORTH = { winter: [16, 34, 26, 8, 10, 6], spring: [38, 32, 20, 5, 4, 1], summer: [58, 26, 12, 3, 1, 0], autumn: [28, 34, 24, 8, 6, 0] };
const WARM = { winter: [42, 32, 18, 5, 3, 0], spring: [60, 25, 12, 2, 1, 0], summer: [84, 13, 2, 1, 0, 0], autumn: [52, 27, 15, 5, 1, 0] };
const DRY = { winter: [78, 18, 3, 0, 1, 0], spring: [90, 9, 1, 0, 0, 0], summer: [97, 3, 0, 0, 0, 0], autumn: [92, 8, 0, 0, 0, 0] };
const TROPIC = { winter: [58, 26, 12, 4, 0, 0], spring: [54, 26, 14, 6, 0, 0], summer: [44, 28, 18, 10, 0, 0], autumn: [48, 28, 16, 8, 0, 0] };
const CLIMATE = { Spain: WARM, Italy: WARM, Portugal: WARM, 'Saudi Arabia': DRY, Mexico: TROPIC, Brazil: TROPIC, Qatar: DRY };
export function weatherFor(rng, country, month) {
  const south = country === 'Brazil', m = south ? (month + 6) % 12 : month, season = m < 2 || m === 11 ? 'winter' : m < 5 ? 'spring' : m < 8 ? 'summer' : 'autumn', p = (CLIMATE[country] || NORTH)[season], ids = Object.keys(CONDITIONS); let r = rng.next() * p.reduce((a, b) => a + b, 0);
  for (let i = 0; i < p.length; i++) { r -= p[i]; if (r < 0) return ids[i]; } return 'clear';
}
