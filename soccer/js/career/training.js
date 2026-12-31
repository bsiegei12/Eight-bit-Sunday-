// training.js - what can be worked on. Shared by both careers.
export const FOCUS = {
  balanced: { name: 'Balanced', desc: 'A bit of everything his position needs.', attrs: [] },
  finishing: { name: 'Finishing', desc: 'Finishing, movement in the box, volleys, composure, penalties.', attrs: ['finishing', 'positioning', 'volleys', 'composure', 'penalties'], for: 'ST LW RW CAM LM RM CM' },
  shooting: { name: 'Long-range shooting', desc: 'Shot power, long shots, curve, free kicks.', attrs: ['shotPower', 'longShots', 'curve', 'freeKicks'], for: 'ST LW RW CAM LM RM CM CDM' },
  passing: { name: 'Passing', desc: 'Short and long passing, vision.', attrs: ['shortPass', 'longPass', 'vision'], for: 'CM CDM CAM LM RM CB LB RB LW RW ST' },
  crossing: { name: 'Crossing', desc: 'Crossing and curve.', attrs: ['crossing', 'curve'], for: 'LB RB LM RM LW RW CAM' },
  dribbling: { name: 'Dribbling', desc: 'Dribbling, control, first touch, agility, balance, skill moves.', attrs: ['dribbling', 'ballControl', 'firstTouch', 'agility', 'balance', 'skill'], for: 'LW RW CAM LM RM ST CM LB RB' },
  pace: { name: 'Pace', desc: 'Acceleration, sprint speed, reactions.', attrs: ['acceleration', 'sprint', 'reactions'], for: 'ST LW RW CAM LM RM CM CDM LB RB CB' },
  defending: { name: 'Defending', desc: 'Tackling, marking, reading the game.', attrs: ['standTackle', 'slideTackle', 'defAwareness', 'marking', 'interceptions'], for: 'CB LB RB CDM CM LM RM' },
  aerial: { name: 'Heading', desc: 'Heading and jumping.', attrs: ['heading', 'jumping'], for: 'CB ST CDM LB RB CM' },
  physical: { name: 'Strength and stamina', desc: 'Strength, stamina, aggression.', attrs: ['strength', 'stamina', 'aggression'], for: 'CB LB RB CDM CM CAM LM RM LW RW ST GK' },
  weakfoot: { name: 'Weak foot', desc: 'Passing and shooting with the other foot.', attrs: ['weakFoot'], for: 'CB LB RB CDM CM CAM LM RM LW RW ST' },
  keeping: { name: 'Shot stopping', desc: 'Diving, reflexes, handling, positioning.', attrs: ['gkDiving', 'gkReflexes', 'gkHandling', 'gkPositioning'], for: 'GK' },
  distribution: { name: 'Distribution', desc: 'Kicking and passing from the back.', attrs: ['gkKicking', 'shortPass', 'longPass'], for: 'GK' },
};
export const focusFor = pos => Object.entries(FOCUS).filter(([, f]) => !f.for || f.for.split(' ').includes(pos)).map(([id, f]) => ({ id, ...f }));
/** Positions a player could learn from the one he has. */
export const LEARN = { GK: [], CB: ['LB', 'RB', 'CDM'], LB: ['CB', 'LM', 'RB'], RB: ['CB', 'RM', 'LB'], CDM: ['CM', 'CB'], CM: ['CDM', 'CAM', 'LM', 'RM'], CAM: ['CM', 'LW', 'RW', 'ST'], LM: ['LW', 'LB', 'RM', 'CM'], RM: ['RW', 'RB', 'LM', 'CM'], LW: ['LM', 'RW', 'ST', 'CAM'], RW: ['RM', 'LW', 'ST', 'CAM'], ST: ['LW', 'RW', 'CAM'] };
