// roles.js - what a player is asked to do in his slot. A role is a set of tendencies the team AI reads:
// fwd: joins attacks (+) or holds back (-)    wide: hugs the line (+) or comes inside (-)    runs: in behind (+) or to feet (-)
// press: hunts the ball (+) or keeps his place (-)    shoot, risk (killer passes), drib: how often he tries those on the ball
const R = (id, name, desc, v = {}) => ({ id, name, desc, fwd: 0, wide: 0, runs: 0, press: 0, shoot: 0, risk: 0, drib: 0, ...v });
export const ROLES = {
  GK: [R('keeper', 'Goalkeeper', 'Stays close to the line.'), R('sweeperk', 'Sweeper Keeper', 'Starts higher and sweeps up behind the defence.', { fwd: 0.6 })],
  CB: [R('defender', 'Defender', 'Marks, tackles, keeps it simple.', { risk: -0.4 }), R('stopper', 'Stopper', 'Steps out to meet the striker.', { press: 0.7 }), R('ballplayer', 'Ball-Playing Defender', 'Looks for longer passes out from the back.', { risk: 0.7, drib: 0.3 })],
  LB: [R('fullback', 'Full-Back', 'Supports when it is safe.'), R('wingback', 'Wing-Back', 'Up and down the line all day.', { fwd: 0.8, wide: 0.4, runs: 0.4 }), R('inverted', 'Inverted Full-Back', 'Tucks into midfield in possession.', { wide: -1, fwd: 0.2 }), R('defensiveback', 'Defensive Full-Back', 'Stays home.', { fwd: -0.9 })],
  CDM: [R('anchor', 'Anchor', 'Sits in front of the defence.', { fwd: -0.7, press: -0.2 }), R('ballwinner', 'Ball Winner', 'Hunts the ball across midfield.', { press: 0.9 }), R('deepplaymaker', 'Deep-Lying Playmaker', 'Sets the tempo from deep.', { fwd: -0.4, risk: 0.7, runs: -0.6 })],
  CM: [R('centralmid', 'Central Midfielder', 'A bit of everything.'), R('boxtobox', 'Box-to-Box', 'Arrives in both penalty areas.', { fwd: 0.7, runs: 0.6, press: 0.4 }), R('playmaker', 'Playmaker', 'Wants the ball to feet and plays the killer pass.', { risk: 0.8, runs: -0.5 }), R('holding', 'Holding Midfielder', 'Covers while others go.', { fwd: -0.7 })],
  CAM: [R('number10', 'Number Ten', 'Finds pockets between the lines.', { runs: -0.4, risk: 0.6 }), R('shadow', 'Shadow Striker', 'Breaks past the striker.', { fwd: 0.8, runs: 0.9, shoot: 0.5 }), R('roamer', 'Roaming Playmaker', 'Drops deep to get on the ball.', { fwd: -0.6, runs: -0.8, risk: 0.8 })],
  LM: [R('widemid', 'Wide Midfielder', 'Holds the width and tracks back.'), R('winger', 'Winger', 'Takes defenders on down the outside.', { wide: 0.7, fwd: 0.5, drib: 0.7 }), R('wideplaymaker', 'Wide Playmaker', 'Comes inside to create.', { wide: -0.7, risk: 0.6 })],
  LW: [R('winger', 'Winger', 'Stays wide, takes defenders on and crosses.', { wide: 0.6, drib: 0.6 }), R('insideforward', 'Inside Forward', 'Cuts in and shoots.', { wide: -0.6, runs: 0.6, shoot: 0.6, drib: 0.4 }), R('wideplaymaker', 'Wide Playmaker', 'Drifts in and looks for the pass.', { wide: -0.6, runs: -0.5, risk: 0.7 })],
  ST: [R('advanced', 'Advanced Forward', 'Runs the channels behind the defence.', { runs: 0.7 }), R('poacher', 'Poacher', 'Lives on the last defender\'s shoulder.', { runs: 0.9, fwd: 0.4, shoot: 0.5, press: -0.5 }), R('target', 'Target Forward', 'Holds the ball up and brings others in.', { runs: -0.5, fwd: 0.2 }), R('false9', 'False Nine', 'Drops into midfield and creates.', { runs: -0.9, fwd: -0.7, risk: 0.6 }), R('pressing', 'Pressing Forward', 'Defends from the front.', { press: 1, runs: 0.3 })],
};
ROLES.RB = ROLES.LB; ROLES.RM = ROLES.LM; ROLES.RW = ROLES.LW;
export const NO_ROLE = R('none', '', '');
export const roleById = (pos, id) => (ROLES[pos] || []).find(r => r.id === id) || ROLES[pos]?.[0] || NO_ROLE;

/** The role that suits a player best, from his attributes. */
export function naturalRole(d, pos = d.pos) {
  const list = ROLES[pos] || [NO_ROLE], g = k => (d[k] ?? 60) - (d.ovr ?? 65);
  const fit = {
    sweeperk: g('gkKicking') + 6 + (d.styles?.includes('sweeper') ? 12 : 0), stopper: g('aggression') + g('standTackle') * 0.3 - 1, ballplayer: g('shortPass') + 11 + g('longPass') * 0.4 + 5,
    wingback: g('stamina') * 0.6 + g('crossing') * 0.8 - 2, inverted: g('shortPass') + g('vision') * 0.5 + 1, defensiveback: g('defAwareness') - g('crossing') * 0.7 - 2,
    ballwinner: g('aggression') * 0.6 + g('standTackle') * 0.6 - 2, deepplaymaker: g('longPass') + g('vision') * 0.6 + 4, boxtobox: g('stamina') * 0.8 + g('positioning') * 0.5 + 1, playmaker: g('vision') + g('shortPass') * 0.4 - 3, holding: g('defAwareness') + g('interceptions') * 0.5 + 9,
    shadow: g('finishing') + g('positioning') * 0.5 + 5, roamer: g('longPass') + 1, winger: g('crossing') * 0.8 + g('sprint') * 0.4 - 1, wideplaymaker: g('vision') + 1, insideforward: g('finishing') + 5 + g('longShots') * 0.3,
    poacher: g('finishing') + g('positioning') * 0.4 - g('shortPass') * 0.4 - 7, target: g('strength') * 0.7 + g('heading') * 0.7 - g('sprint') * 0.3 - 2, false9: g('vision') + g('shortPass') * 0.7 + 8, pressing: g('stamina') + g('aggression') * 0.4 + 7,
  };
  let best = list[0], bs = 1.5;
  for (const r of list) if ((fit[r.id] ?? -99) > bs) { bs = fit[r.id]; best = r; }
  return best;
}
