// appearance.js - what every player looks like. A look is a small description (skin tone, face shape, hair, beard, build)
// that render/people.js turns into a body. Players with a hand-written description use it; everyone else gets a generic
// look drawn from a seed, so the same player always looks the same. None of these are scans or licensed likenesses.
import { RNG, hashString, clamp } from '../core/math.js';

export const TONES = ['#efcbb3', '#e6bd9f', '#d8aa88', '#c59472', '#ae7f5f', '#91684c', '#75503a', '#5f402f', '#4b3226', '#3a271e'];
export const HAIR_COLORS = { black: '#120e0c', ink: '#1a1310', darkbrown: '#2a1a12', brown: '#442a1a', chestnut: '#5e3820', lightbrown: '#7a5230', darkblond: '#97713f', blond: '#c39a55', lightblond: '#dcbf80', ginger: '#7d4a2a', auburn: '#55301f', grey: '#77716a', silver: '#a9a6a1', white: '#d8d5cf', platinum: '#e9dcb8' };
export const EYES = { dark: '#24150d', brown: '#4a2c17', hazel: '#6b4d22', green: '#5d7350', blue: '#5a80a4', grey: '#7a8790' };
export const FACES = {
  Average: {}, Lean: { gaunt: 0.55, cheekbone: 0.4, chinSlim: 0.3 }, Broad: { square: 0.5, wideH: 0.25, jaw: 0.45, chinWide: 0.4 }, Long: { rect: 0.45, tallH: 0.35, chinLong: 0.4 }, Round: { round: 0.55, fat: 0.35, chinShort: 0.25 },
  Angular: { diamond: 0.4, cheekbone: 0.6, jaw: 0.35, browOut: 0.3 }, Youthful: { oval: 0.4, jawSoft: 0.45, eyeBig: 0.35, cheekFull: 0.3 }, Rugged: { old: 0.35, jaw: 0.55, browDn: 0.35, bags: 0.4, cleft: 0.4 },
};
const PAIRS = [['rect', 'round', 0.32], ['tallH', 'shortH', 0.16], ['wideH', 'slimH', 0.2], ['foreUp', 'foreDn', 0.2], ['temple', 'templeIn', 0.2], ['browDn', 'browUp', 0.4], ['browAng', 'browSad', 0.35], ['eyeBig', 'eyeSmall', 0.35], ['eyeWide', 'eyeClose', 0.35], ['eyeUp', 'eyeDown', 0.35], ['eyeNarrow', 'eyeOpen', 0.35], ['noseWide', 'noseSlim', 0.35], ['noseLong', 'noseShort', 0.4], ['noseBig', 'noseFlat', 0.35], ['hump', 'concave', 0.4], ['noseUp', 'noseDown', 0.35], ['tipWide', 'tipSlim', 0.4], ['bridge', 'bridgeSlim', 0.35], ['mouthWide', 'mouthSlim', 0.4], ['lipUp', 'lipUpThin', 0.4], ['lipLow', 'lipLowThin', 0.4], ['mouthHigh', 'mouthLow', 0.25], ['chinWide', 'chinSlim', 0.35], ['chinLong', 'chinShort', 0.35], ['chinOut', 'chinIn', 0.35], ['jaw', 'jawSoft', 0.4], ['cheekbone', 'cheekFlat', 0.4], ['cheekFull', 'cheekHollow', 0.35], ['earBig', 'earSmall', 0.4], ['earOut', 'earIn', 0.45], ['neckThick', 'neckSlim', 0.4], ['fat', 'gaunt', 0.3]];
const SINGLES = [['square', 0.4, 0.3], ['oval', 0.4, 0.3], ['invtri', 0.3, 0.2], ['diamond', 0.3, 0.2], ['foreBulge', 0.15, 0.2], ['hood', 0.45, 0.3], ['bags', 0.4, 0.3], ['deepEye', 0.5, 0.3], ['nostril', 0.4, 0.3], ['cleft', 0.6, 0.12], ['prog', 0.2, 0.15]];

/** Random but repeatable face weights. k scales how far faces stray from the average. */
export function faceFrom(rng, k = 1) {
  const f = {}; for (const [a, b, s] of PAIRS) { const v = clamp(rng.gauss(s) * k, -0.85, 0.85); f[v > 0 ? a : b] = Math.abs(v); }
  for (const [a, max, chance] of SINGLES) if (rng.chance(chance)) f[a] = rng.next() * max * k; return f;
}
/** Body weights from height, weight and position. */
export function buildFrom(d, rng) {
  const kg = d.weight || 0, bmi = kg ? kg / (d.height / 100) ** 2 : 23 + (d.build || 0) * 1.5 + (rng ? rng.gauss(0.4) : 0), v = clamp((bmi - 23) / 2.4, -1, 1.3);
  return { muscle: clamp(0.18 + v * 0.45 + (d.attrs?.strength ? (d.attrs.strength - 68) / 70 : 0), 0, 0.95), slim: clamp(0.25 - v * 0.6, 0, 0.8), heavy: clamp(v - 0.85, 0, 0.5) };
}

const STRAIGHT = ['short', 'short', 'crop', 'crop', 'classic', 'quiff', 'pomp', 'slick', 'fade', 'buzz', 'spiky', 'fringe', 'curtains', 'mid', 'tied', 'shaved', 'thinning', 'curls'];
const COILED = ['fade', 'fade', 'waves', 'waves', 'buzz', 'curlTop', 'curlTop', 'flat', 'afro', 'twists', 'dreadsUp', 'dreads', 'rows', 'braids', 'shaved', 'bald', 'topknot'];
const EAST = ['short', 'crop', 'fringe', 'fringe', 'classic', 'curtains', 'quiff', 'fade', 'spiky', 'mid'];
const OLD_HAIR = ['shaved', 'buzz', 'crop', 'quiff', 'tied', 'afro', 'mohawk', 'rows'];
const cache = new WeakMap();

/** The complete look of a player record. d.look can be a full description, or the short form { skin, hair, beard, … } of the original clubs. */
export function lookOf(d) {
  if (cache.has(d)) return cache.get(d); const s = d.look || {}, seed = hashString('look-' + (d.id ?? d.last ?? 'x')), rng = new RNG(seed);
  const tone = s.tone ?? (typeof s.skin === 'number' ? [1, 2, 3, 4, 5, 6, 7, 9][s.skin] : 2), kind = s.kind || (tone >= 6 ? 'coiled' : tone >= 4 && rng.chance(0.55) ? 'mixed' : 'straight');
  const race = s.race || { coiled: [0.05, 0.95, 0], mixed: [0.4, 0.6, 0.1], straight: [0.9, 0.05, 0.1], east: [0.1, 0, 0.9] }[kind], list = kind === 'coiled' ? COILED : kind === 'east' ? EAST : kind === 'mixed' ? COILED.concat(STRAIGHT) : STRAIGHT;
  const hair = typeof s.hair === 'string' ? s.hair : typeof s.hair === 'number' && kind === 'straight' && rng.chance(0.4) ? OLD_HAIR[s.hair] : rng.pick(list), hairColor = s.hairColor || (tone >= 5 || kind === 'east' ? rng.pick([HAIR_COLORS.black, HAIR_COLORS.ink]) : rng.pick(Object.values(HAIR_COLORS).slice(0, 9)));
  const fair = parseInt(hairColor.slice(1, 3), 16) > 0x70, bd = s.beard ?? (rng.chance(0.45) ? rng.int(1, 3) : 0), beard = typeof bd === 'object' ? bd : { dark: [rng.next() * 0.12, 0.34, 0.6, 0.85][bd], area: bd >= 2 && rng.chance(0.3) ? 1 : 0, len: bd === 3 ? 0.005 : 0 };
  const look = {
    seed, race, skin: s.skinColor || TONES[tone], hair, hairColor, tips: s.tips, len: s.len, beard, brow: s.brow ?? (fair ? 0.75 : 0.95), eyes: s.eyes || (tone >= 5 || kind === 'east' ? EYES.dark : rng.pick(fair ? [EYES.blue, EYES.green, EYES.grey, EYES.hazel] : [EYES.brown, EYES.brown, EYES.dark, EYES.hazel, EYES.blue])),
    face: { ...faceFrom(rng, s.face ? 0.35 : 0.85), ...(d.age > 31 ? { old: clamp((d.age - 31) * 0.05, 0, 0.35) } : null), ...s.face }, build: { ...buildFrom(d, rng), ...s.build }, boots: s.boots || rng.pick(['#15171b', '#f2f2ef', '#e8452c', '#22c3b6', '#f0c91c', '#6d3fd6', '#ee5f9d', '#2467e0']), boots2: s.boots2, sleeves: s.sleeves || 'short', band: s.band, authored: !!s.authored,
  };
  if (s.scalp !== undefined) look.scalp = s.scalp; if (s.low !== undefined) look.low = s.low; cache.set(d, look); return look;
}
/** Call after editing a player so the next model is built fresh. */
export const forgetLook = d => cache.delete(d);
