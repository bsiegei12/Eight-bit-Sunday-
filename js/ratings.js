/* ratings.js — full attribute sheets, overall formulas, playstyles, perks and X-Factors.
   Everything here is 8-Bit Sunday's own system. Ratings are estimates built from each
   player's real stats, snap counts and combine numbers; names and effects are original. */
'use strict';

const R = (() => {
  /* ------------------------------------------------------------ attribute names */
  const NAME = {
    SPD: 'Speed', ACL: 'Acceleration', AGI: 'Agility', STR: 'Strength', JMP: 'Jumping', STA: 'Stamina', TGH: 'Toughness', AWR: 'Awareness',
    ARM: 'Arm strength', SAC: 'Short accuracy', MAC: 'Mid accuracy', DAC: 'Deep accuracy', TOR: 'Throw on the run', TUP: 'Throw under pressure',
    PAC: 'Play-action', VIS: 'Decisions', MOB: 'Scrambling', CAR: 'Ball security', BCV: 'Run vision', BTK: 'Break tackle', ELU: 'Elusiveness',
    TRK: 'Trucking', HND: 'Catching', CIT: 'Contested catch', SPC: 'Highlight catch', RLS: 'Release', SRR: 'Short routes', MRR: 'Mid routes',
    DRR: 'Deep routes', PBK: 'Pass blocking', RBK: 'Run blocking', LBK: 'Lead blocking', PRS: 'Pass rush', PWM: 'Power moves', FNM: 'Finesse moves',
    BSH: 'Block shedding', TKL: 'Tackling', HIT: 'Hit power', PUR: 'Pursuit', PRC: 'Play recognition', MCV: 'Man coverage', ZCV: 'Zone coverage',
    PRE: 'Press', KPW: 'Kick power', KAC: 'Kick accuracy', ACC: 'Accuracy', BLK: 'Blocking', COV: 'Coverage', PRD: 'Production', RTE: 'Route running',
  };
  const PHYS = ['SPD', 'ACL', 'AGI', 'STR', 'JMP', 'STA', 'TGH', 'AWR'];
  const GROUPS = {
    QB: [['Passing', ['ARM', 'SAC', 'MAC', 'DAC', 'TOR', 'TUP', 'PAC', 'VIS']], ['Running', ['MOB', 'CAR']], ['Physical', PHYS]],
    RB: [['Ball carrier', ['BCV', 'BTK', 'ELU', 'TRK', 'CAR']], ['Receiving and blocking', ['HND', 'SRR', 'PBK']], ['Physical', PHYS]],
    WR: [['Receiving', ['HND', 'CIT', 'SPC', 'RLS', 'SRR', 'MRR', 'DRR']], ['After the catch', ['ELU', 'BTK', 'CAR']], ['Physical', PHYS]],
    TE: [['Receiving', ['HND', 'CIT', 'SPC', 'SRR', 'MRR', 'DRR']], ['Blocking', ['RBK', 'PBK']], ['After the catch', ['TRK', 'CAR']], ['Physical', PHYS]],
    OL: [['Blocking', ['PBK', 'RBK', 'LBK']], ['Physical', PHYS]],
    EDGE: [['Pass rush', ['PRS', 'PWM', 'FNM']], ['Run defense', ['BSH', 'TKL', 'HIT', 'PUR', 'PRC']], ['Physical', PHYS]],
    DT: [['Pass rush', ['PRS', 'PWM', 'FNM']], ['Run defense', ['BSH', 'TKL', 'HIT', 'PUR', 'PRC']], ['Physical', PHYS]],
    LB: [['Run defense', ['TKL', 'HIT', 'PUR', 'BSH', 'PRC']], ['Coverage', ['ZCV', 'MCV']], ['Blitz', ['PRS']], ['Physical', PHYS]],
    CB: [['Coverage', ['MCV', 'ZCV', 'PRE', 'PRC']], ['Tackling', ['TKL', 'HIT', 'PUR']], ['Physical', PHYS]],
    S: [['Coverage', ['ZCV', 'MCV', 'PRE', 'PRC']], ['Tackling', ['TKL', 'HIT', 'PUR', 'BSH']], ['Physical', PHYS]],
    K: [['Kicking', ['KPW', 'KAC']], ['Mental', ['AWR']]],
    P: [['Kicking', ['KPW', 'KAC']], ['Mental', ['AWR']]],
  };
  const KEY = {
    QB: ['ARM', 'SAC', 'MAC', 'DAC', 'TUP', 'MOB'], RB: ['SPD', 'BCV', 'BTK', 'ELU', 'TRK', 'CAR'], WR: ['SPD', 'HND', 'SRR', 'DRR', 'CIT', 'RLS'],
    TE: ['HND', 'RBK', 'PBK', 'MRR', 'CIT', 'SPD'], OL: ['PBK', 'RBK', 'STR', 'AWR', 'LBK', 'AGI'], EDGE: ['PWM', 'FNM', 'BSH', 'SPD', 'TKL', 'PUR'],
    DT: ['PWM', 'FNM', 'BSH', 'STR', 'TKL', 'PRC'], LB: ['TKL', 'PUR', 'PRC', 'ZCV', 'HIT', 'SPD'], CB: ['MCV', 'ZCV', 'PRE', 'SPD', 'AGI', 'PRC'],
    S: ['ZCV', 'MCV', 'PRC', 'TKL', 'HIT', 'SPD'], K: ['KPW', 'KAC'], P: ['KPW', 'KAC'],
  };

  /* ------------------------------------------------------------ overall formulas (weights add to 1) */
  const W = {
    QB: { MAC: .14, SAC: .12, DAC: .12, VIS: .16, ARM: .14, TUP: .10, TOR: .06, PAC: .04, AWR: .08, MOB: .04 },
    RB: { BCV: .12, BTK: .14, ELU: .12, SPD: .16, ACL: .10, AGI: .08, TRK: .08, CAR: .08, HND: .06, SRR: .03, AWR: .03 },
    WR: { SPD: .14, HND: .14, MRR: .14, SRR: .08, DRR: .10, RLS: .06, CIT: .08, SPC: .04, ACL: .06, AGI: .06, AWR: .06 },
    TE: { HND: .16, RBK: .14, PBK: .10, MRR: .10, SRR: .08, CIT: .10, SPD: .10, STR: .06, AWR: .08, DRR: .04, TRK: .04 },
    OL: { PBK: .30, RBK: .30, STR: .14, AWR: .10, AGI: .06, LBK: .05, ACL: .05 },
    EDGE: { FNM: .18, PWM: .18, BSH: .14, TKL: .10, PUR: .12, SPD: .10, ACL: .06, PRC: .06, HIT: .06 },
    DT: { PWM: .20, BSH: .20, FNM: .10, STR: .14, TKL: .12, PRC: .08, PUR: .08, HIT: .08 },
    LB: { TKL: .16, PUR: .14, PRC: .14, ZCV: .12, MCV: .06, BSH: .10, HIT: .08, SPD: .10, AWR: .06, PRS: .04 },
    CB: { MCV: .20, ZCV: .18, SPD: .16, PRE: .08, ACL: .08, AGI: .08, PRC: .08, AWR: .06, TKL: .04, JMP: .04 },
    S: { ZCV: .18, MCV: .10, PRC: .12, TKL: .12, HIT: .08, PUR: .12, SPD: .12, AWR: .08, ACL: .04, JMP: .04 },
    K: { KPW: .5, KAC: .5 }, P: { KPW: .5, KAC: .5 },
  };

  /* ------------------------------------------------------------ playstyles: each one carries its own X-Factor */
  const STYLES = {
    QB: [
      { id: 'surgeon', name: 'Surgeon', desc: 'Picks defenses apart with timing and touch.', k: ['SAC', 'MAC', 'VIS', 'TUP'], power: 'laser', perks: ['quick', 'poise'] },
      { id: 'cannon', name: 'Cannon', desc: 'Rifles the ball into tight windows and pushes it deep.', k: ['ARM', 'ARM', 'DAC'], power: 'moon', perks: ['dime'] },
      { id: 'dual', name: 'Dual Threat', desc: 'Extends plays with his legs and throws on the move.', k: ['MOB', 'SPD', 'TOR'], power: 'smoke', perks: ['runngun'] },
    ],
    RB: [
      { id: 'dozer', name: 'Bulldozer', desc: 'Runs through contact and finishes forward.', k: ['TRK', 'BTK', 'STR'], power: 'ram', perks: ['stiff'] },
      { id: 'shifty', name: 'Shifty', desc: 'Makes tacklers miss in a phone booth.', k: ['ELU', 'AGI', 'ACL'], power: 'phantom', perks: ['ankle'] },
      { id: 'swiss', name: 'Swiss Army', desc: 'Catches, blocks and runs. Never has to come off the field.', k: ['HND', 'SRR', 'PBK'], power: 'mismatch', perks: ['glue'] },
    ],
    WR: [
      { id: 'burner', name: 'Burner', desc: 'Pure speed that stretches the field.', k: ['SPD', 'DRR', 'ACL'], power: 'nitro', perks: ['second'] },
      { id: 'tech', name: 'Technician', desc: 'Wins with crisp routes and soft hands.', k: ['SRR', 'MRR', 'RLS', 'HND'], power: 'shake', perks: ['sharp'] },
      { id: 'bigbody', name: 'Big Body', desc: 'Boxes out defenders and wins 50-50 balls.', k: ['CIT', 'SPC', 'STR', 'JMP'], power: 'sky', perks: ['highpt'] },
    ],
    TE: [
      { id: 'seam', name: 'Seam Stretcher', desc: 'A receiver in a tight end body.', k: ['SPD', 'DRR', 'MRR'], power: 'seam', perks: ['second'] },
      { id: 'sixth', name: 'Sixth Lineman', desc: 'Moves people in the run game.', k: ['RBK', 'PBK', 'STR'], power: 'sledge', perks: ['grader'] },
      { id: 'utility', name: 'Utility', desc: 'Reliable hands on third down.', k: ['HND', 'SRR', 'CIT'], power: 'mitts', perks: ['glue'] },
    ],
    OL: [
      { id: 'wall', name: 'Pass Wall', desc: 'Nobody gets around him on passing downs.', k: ['PBK', 'AWR'], power: 'brick', perks: ['anchor'] },
      { id: 'mauler', name: 'Mauler', desc: 'Drives defenders off the ball.', k: ['RBK', 'STR'], power: 'pancake', perks: ['grader'] },
      { id: 'mover', name: 'Mover', desc: 'Pulls, climbs and blocks in space.', k: ['LBK', 'AGI', 'ACL'], power: 'convoy', perks: ['pull'] },
    ],
    EDGE: [
      { id: 'bender', name: 'Speed Bender', desc: 'Dips and bends around the edge.', k: ['FNM', 'SPD', 'ACL'], power: 'blur', perks: ['swim'] },
      { id: 'bull', name: 'Bull Rusher', desc: 'Walks tackles back into the quarterback.', k: ['PWM', 'STR'], power: 'wreck', perks: ['bull'] },
      { id: 'setter', name: 'Edge Setter', desc: 'Seals the edge and punches the ball out.', k: ['BSH', 'TKL', 'PUR'], power: 'pocket', perks: ['shed'] },
    ],
    DT: [
      { id: 'shooter', name: 'Gap Shooter', desc: 'Knifes into the backfield before the snap settles.', k: ['FNM', 'ACL', 'PRS'], power: 'rocket', perks: ['swim'] },
      { id: 'anchor', name: 'Anchor', desc: 'Eats double teams and clogs the middle.', k: ['BSH', 'STR', 'PWM'], power: 'avalanche', perks: ['shed'] },
    ],
    LB: [
      { id: 'thumper', name: 'Thumper', desc: 'Downhill hitter who fills gaps.', k: ['HIT', 'TKL', 'BSH'], power: 'lights', perks: ['wrap'] },
      { id: 'coverlb', name: 'Cover Backer', desc: 'Runs with backs and tight ends.', k: ['ZCV', 'MCV', 'SPD'], power: 'eraser', perks: ['film'] },
      { id: 'heat', name: 'Heat Seeker', desc: 'Lives in the backfield on blitzes.', k: ['PRS', 'PUR', 'ACL'], power: 'blitzer', perks: ['swim'] },
    ],
    CB: [
      { id: 'shadow', name: 'Shadow', desc: 'Follows the top receiver everywhere.', k: ['MCV', 'PRE', 'SPD'], power: 'lock', perks: ['blanket'] },
      { id: 'thief', name: 'Zone Thief', desc: 'Baits throws and jumps routes.', k: ['ZCV', 'PRC', 'AWR'], power: 'nofly', perks: ['magnet'] },
      { id: 'brawler', name: 'Nickel Brawler', desc: 'Tough slot corner who tackles like a safety.', k: ['TKL', 'HIT', 'AGI'], power: 'hardhat', perks: ['wrap'] },
    ],
    S: [
      { id: 'center', name: 'Center Fielder', desc: 'Erases the deep middle.', k: ['ZCV', 'SPD', 'PRC'], power: 'patrol', perks: ['magnet'] },
      { id: 'enforcer', name: 'Enforcer', desc: 'Punishes anything over the middle.', k: ['HIT', 'TKL', 'BSH'], power: 'crusher', perks: ['punch'] },
      { id: 'rover', name: 'Rover', desc: 'Covers the slot one snap, blitzes the next.', k: ['MCV', 'PUR', 'AGI'], power: 'chameleon', perks: ['film'] },
    ],
    K: [
      { id: 'leg', name: 'Big Leg', desc: 'Range from almost anywhere past midfield.', k: ['KPW'], power: 'cannonleg', perks: ['longleg'] },
      { id: 'metro', name: 'Metronome', desc: 'Same swing, same result, every time.', k: ['KAC'], power: 'ice', perks: ['steady'] },
    ],
    P: [
      { id: 'leg', name: 'Big Leg', desc: 'Flips the field.', k: ['KPW'], power: 'boomer', perks: ['longleg'] },
      { id: 'metro', name: 'Metronome', desc: 'Pins it inside the 20.', k: ['KAC'], power: 'coffin', perks: ['steady'] },
    ],
  };

  /* ------------------------------------------------------------ perks: always on */
  const PERKS = {
    quick: { name: 'Quick Trigger', pos: ['QB'], k: ['TUP'], desc: 'Pressure hurts his accuracy about half as much.' },
    dime: { name: 'Dime Dropper', pos: ['QB'], k: ['DAC'], desc: 'Throws over 20 yards land closer to the target.' },
    runngun: { name: 'Run and Gun', pos: ['QB'], k: ['TOR'], desc: 'No accuracy penalty when throwing on the move.' },
    poise: { name: 'Pocket Poise', pos: ['QB'], k: ['AWR', 'VIS'], desc: 'Feels the rush: his blockers hold up longer.' },
    stiff: { name: 'Stiff Arm', pos: ['RB', 'TE'], k: ['TRK', 'BTK'], desc: 'Breaks more tackles.' },
    ankle: { name: 'Ankle Breaker', pos: ['RB', 'WR'], k: ['ELU'], desc: 'Jukes last longer and fool tacklers more often.' },
    secure: { name: 'Two Hands', pos: ['RB', 'WR', 'TE', 'QB'], k: ['CAR'], desc: 'Fumbles about a third as often.' },
    second: { name: 'Second Gear', pos: ['RB', 'WR', 'TE'], k: ['SPD', 'ACL'], desc: 'Extra burst once he is past the line.' },
    glue: { name: 'Glue Hands', pos: ['RB', 'WR', 'TE'], k: ['HND'], desc: 'Drops are rare.' },
    highpt: { name: 'High Point', pos: ['WR', 'TE'], k: ['CIT', 'SPC'], desc: 'Bigger catch radius; wins more contested balls.' },
    sharp: { name: 'Sharp Cuts', pos: ['WR', 'TE'], k: ['SRR', 'MRR'], desc: 'Man defenders lose a step at his breaks.' },
    yac: { name: 'YAC Attack', pos: ['RB', 'WR', 'TE'], k: ['ELU', 'BTK'], desc: 'No slowdown after the catch, and harder to bring down.' },
    anchor: { name: 'Anchor Down', pos: ['OL', 'TE'], k: ['PBK'], desc: 'Holds pass rushers about 20% longer.' },
    grader: { name: 'Road Grader', pos: ['OL', 'TE'], k: ['RBK'], desc: 'Drives defenders back on runs.' },
    pull: { name: 'Pull Lead', pos: ['OL'], k: ['LBK'], desc: 'Climbs to the second level and holds his block longer.' },
    swim: { name: 'Swim Club', pos: ['EDGE', 'DT', 'LB'], k: ['FNM'], desc: 'Gets off pass blocks faster.' },
    bull: { name: 'Bull Charge', pos: ['EDGE', 'DT'], k: ['PWM'], desc: 'Pushes his blocker back into the pocket.' },
    shed: { name: 'Shed and Stuff', pos: ['EDGE', 'DT', 'LB'], k: ['BSH'], desc: 'Gets off run blocks quickly.' },
    punch: { name: 'Ball Punch', pos: ['EDGE', 'DT', 'LB', 'S', 'CB'], k: ['HIT'], desc: 'His tackles force about twice as many fumbles.' },
    wrap: { name: 'Wrap Up', pos: ['LB', 'S', 'CB', 'EDGE', 'DT'], k: ['TKL'], desc: 'Rarely misses a tackle.' },
    film: { name: 'Film Junkie', pos: ['LB', 'S', 'CB'], k: ['PRC'], desc: 'Reacts to the play faster.' },
    blanket: { name: 'Blanket', pos: ['CB', 'S'], k: ['MCV', 'PRE'], desc: 'Sticks to receivers in man coverage and jams them at the line.' },
    magnet: { name: 'Pick Magnet', pos: ['CB', 'S', 'LB'], k: ['ZCV', 'PRC'], desc: 'Turns more breakups into interceptions.' },
    steady: { name: 'Steady Boot', pos: ['K', 'P'], k: ['KAC'], desc: 'Wider green zone on the kick meter.' },
    longleg: { name: 'Long Leg', pos: ['K', 'P'], k: ['KPW'], desc: 'Five more yards of range.' },
    // speed abilities: every true speedster gets these on top of his normal perks, whatever his overall
    track: { name: 'Track Star', pos: [], k: ['SPD'], speed: true, desc: '+3% top speed and 15% quicker acceleration, all the time.' },
    breakaway: { name: 'Breakaway', pos: [], k: ['SPD'], speed: true, desc: 'Once he is in open grass (no defender within 4 yards) he gets another 5% of speed.' },
  };

  /* ------------------------------------------------------------ X-Factors.
     Every player rated 80+ has the X-Factor of his playstyle (true speedsters get Afterburner).
     It sleeps until he catches fire in a game, then stays on until a cool-off play.
     While it is on he gets +15 to the ratings listed in `boost` (up to 110). */
  const BOOST = 15;
  const FIRE = {
    qb: ['About four 15+ yard completions. Deep shots and touchdown passes count extra; short ones count half.', 'An interception, a sack, or 6 snaps after he lights up.'],
    run: ['About four 10+ yard runs. 20+ yard runs and touchdowns count extra.', 'A fumble, a run for a loss, or 6 snaps after he lights up.'],
    rec: ['About four 10+ yard catches. 25+ yard catches and touchdowns count extra.', 'A drop, a pick thrown his way, a fumble, or 6 snaps after he lights up.'],
    speed: ['A 20+ yard play plus one more 10+ yard play (a touchdown counts extra).', 'A drop, a fumble, a run for a loss, or 6 snaps after he lights up.'],
    block: ['About a dozen good snaps (completions and 6+ yard runs) without giving up a sack.', 'Giving up a sack, or 6 snaps after he lights up.'],
    front: ['Two sacks, or a sack plus stops: tackles for no gain, pressures and forced fumbles count too.', 'His defense giving up a touchdown, or 6 snaps after he lights up.'],
    cover: ['Pass breakups and stops. An interception lights him up instantly.', 'Giving up a 25+ yard play or a touchdown, or 6 snaps after he lights up.'],
    kick: ['Two made field goals.', 'A missed field goal.'],
    punt: ['Two punts of 45+ yards.', 'A punt under 38 yards.'],
  };
  const POWERS = {
    laser: { name: 'Laser Show', g: 'qb', fx: { acc: 1 }, boost: ['SAC', 'MAC', 'DAC'], desc: 'Every throw is a dart: 60% less accuracy error and the ball gets there 12% faster.' },
    moon: { name: 'Moonshot', g: 'qb', fx: { deep: 1 }, boost: ['ARM', 'DAC'], desc: '+12 yards of range, and deep balls land on a dime.' },
    smoke: { name: 'Smoke Bomb', g: 'qb', fx: { escape: 1 }, boost: ['TOR', 'MOB', 'SPD'], desc: 'Slips the first sack attempt of every play and throws on the run with no penalty.' },
    ram: { name: 'Battering Ram', g: 'run', fx: { ram: 1 }, boost: ['TRK', 'BTK', 'STR'], desc: 'Tacklers bounce off him. Almost nobody brings him down alone.' },
    phantom: { name: 'Phantom', g: 'run', fx: { juke: 1 }, boost: ['ELU', 'AGI', 'ACL'], desc: 'Jukes recharge twice as fast and leave tacklers grabbing air.' },
    mismatch: { name: 'Mismatch', g: 'run', fx: { hands: 0.8, sep: 0.6 }, boost: ['HND', 'SRR', 'ELU'], desc: 'Linebackers can’t stay with him, and he catches everything near him.' },
    burner: { name: 'Afterburner', g: 'speed', fx: { speed: 1.15, accel: 1.8, chase: 1 }, boost: ['SPD', 'ACL'], desc: '+15% top speed and instant acceleration. Nobody catches him from behind.' },
    nitro: { name: 'Nitro', g: 'rec', fx: { speed: 1.1 }, boost: ['SPD', 'ACL', 'DRR'], desc: '+10% top speed. Every catch turns into a race he wins.' },
    shake: { name: 'Shake Loose', g: 'rec', fx: { sep: 1 }, boost: ['SRR', 'MRR', 'RLS'], desc: 'Man defenders lose him completely at the break.' },
    sky: { name: 'Skyhook', g: 'rec', fx: { hands: 1.2, jump: 1 }, boost: ['CIT', 'SPC', 'JMP'], desc: 'Wins every jump ball he can reach, with a huge catch radius.' },
    seam: { name: 'Seam Buster', g: 'rec', fx: { speed: 1.08, sep: 0.6 }, boost: ['SPD', 'DRR', 'MRR'], desc: 'Outruns linebackers and safeties down the middle.' },
    sledge: { name: 'Sledgehammer', g: 'block', fx: { drive: 1, wall: 0.6 }, boost: ['RBK', 'PBK', 'STR'], desc: 'Flattens whoever he blocks. Runs behind him pick up extra yards.' },
    mitts: { name: 'Magnet Mitts', g: 'rec', fx: { hands: 1 }, boost: ['HND', 'CIT', 'SRR'], desc: 'Huge catch radius, and he almost never drops one, even in traffic.' },
    brick: { name: 'Brick Wall', g: 'block', fx: { wall: 1 }, boost: ['PBK', 'STR', 'AWR'], desc: 'His man is locked up 2.5 times longer. Sacks nearly disappear.' },
    pancake: { name: 'Pancake', g: 'block', fx: { drive: 1 }, boost: ['RBK', 'STR'], desc: 'Drives defenders into the dirt on runs and knocks them out of the play.' },
    convoy: { name: 'Convoy', g: 'block', fx: { convoy: 1, drive: 0.5 }, boost: ['LBK', 'RBK', 'AGI'], desc: 'Gets to the second level and erases linebackers. Huge lanes on runs.' },
    blur: { name: 'Edge Blur', g: 'front', fx: { wreck: 1, speed: 1.06 }, boost: ['FNM', 'SPD', 'ACL'], desc: 'Gone around the edge before the tackle sets. Blocks on him last a third as long.' },
    wreck: { name: 'Wrecking Ball', g: 'front', fx: { wreck: 1, push: 1 }, boost: ['PWM', 'STR', 'BSH'], desc: 'Walks blockers straight back into the quarterback.' },
    pocket: { name: 'Pickpocket', g: 'front', fx: { strip: 1 }, boost: ['BSH', 'TKL', 'HIT'], desc: 'A quarter of his tackles and many of his sacks knock the ball loose.' },
    rocket: { name: 'Rocket Get-Off', g: 'front', fx: { wreck: 1.2 }, boost: ['FNM', 'ACL', 'PRS'], desc: 'Through the gap at the snap. Interior blocks barely slow him.' },
    avalanche: { name: 'Avalanche', g: 'front', fx: { shed: 1, strip: 0.5 }, boost: ['BSH', 'STR', 'PWM'], desc: 'Sheds run blocks instantly. Runs at him go nowhere.' },
    lights: { name: 'Lights Out', g: 'front', fx: { hit: 1 }, boost: ['TKL', 'HIT', 'PUR'], desc: 'Never misses a tackle, and big hits jar the ball loose.' },
    eraser: { name: 'Eraser', g: 'cover', fx: { zone: 0.8, lock: 0.5 }, boost: ['ZCV', 'MCV', 'PRC'], desc: 'Takes away the middle of the field in man or zone.' },
    blitzer: { name: 'Blitz Bomb', g: 'front', fx: { wreck: 1, speed: 1.06 }, boost: ['PRS', 'PUR', 'ACL'], desc: 'When he blitzes, blockers barely touch him.' },
    lock: { name: 'Lockdown', g: 'cover', fx: { lock: 1 }, boost: ['MCV', 'PRE', 'SPD'], desc: 'Mirrors his man step for step. Throws his way get picked.' },
    nofly: { name: 'No-Fly Zone', g: 'cover', fx: { zone: 1 }, boost: ['ZCV', 'PRC', 'AWR'], desc: 'His zone gets 40% wider and he breaks on the ball instantly.' },
    hardhat: { name: 'Hard Hat', g: 'cover', fx: { hit: 0.8, lock: 0.5 }, boost: ['TKL', 'HIT', 'AGI'], desc: 'Owns the slot: sticky coverage and sure tackles.' },
    patrol: { name: 'Sky Patrol', g: 'cover', fx: { zone: 1.2 }, boost: ['ZCV', 'SPD', 'PRC'], desc: 'Covers sideline to sideline. Deep balls turn into interceptions.' },
    crusher: { name: 'Bone Crusher', g: 'cover', fx: { hit: 1, strip: 0.6 }, boost: ['HIT', 'TKL', 'BSH'], desc: 'Every hit is a highlight. Catches over the middle come loose.' },
    chameleon: { name: 'Chameleon', g: 'cover', fx: { lock: 0.7, hit: 0.5 }, boost: ['MCV', 'PUR', 'AGI'], desc: 'Sticks in man coverage and arrives with bad intentions.' },
    ice: { name: 'Ice Veins', g: 'kick', fx: { kick: 1 }, boost: ['KAC'], desc: 'Green zone 60% wider and 6 more yards of range.' },
    cannonleg: { name: 'Cannon Leg', g: 'kick', fx: { kick: 0.6, range: 1 }, boost: ['KPW'], desc: '+12 yards of range and a wider green zone.' },
    boomer: { name: 'Boomer', g: 'punt', fx: { punt: 1 }, boost: ['KPW'], desc: 'Punts travel 10 yards farther.' },
    coffin: { name: 'Coffin Corner', g: 'punt', fx: { punt: 0.6, pin: 1 }, boost: ['KAC'], desc: 'Punts die deep in enemy territory and never get returned.' },
  };
  for (const pw of Object.values(POWERS)) { pw.fire = FIRE[pw.g][0]; pw.cool = FIRE[pw.g][1]; }
  const NEED = { speed: 3, kick: 2, punt: 2 };   // heat needed to catch fire; everyone else 4 (GUESS)
  const DUR = 6;                                  // snaps an X-Factor stays lit before it wears off (GUESS)
  const XF_MIN = 80;      // overall needed for an X-Factor
  const SPEED_MIN = 95;   // speed needed to count as a true speedster
  /* Game-speed reputations where the 40-yard time is missing or undersells the player. GUESS: tune freely. */
  const SPEED_OVERRIDE = { 'Jameson Williams': 97, 'Jahmyr Gibbs': 97, 'Xavier Worthy': 99, 'Rashid Shaheed': 96, 'Jaylen Waddle': 96 };
  const SPEED_POS = ['QB', 'RB', 'WR', 'TE', 'CB', 'S', 'LB'];
  const isSpeedster = p => SPEED_POS.includes(p.pos) && (p.a.SPD || 0) >= SPEED_MIN;
  const isSpeedRec = p => ['RB', 'WR', 'TE'].includes(p.pos) && (p.a.SPD || 0) >= SPEED_MIN;

  /* ------------------------------------------------------------ helpers */
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10000) / 10000; }
  const noise = (id, k) => hash(id + ':' + k) * 2 - 1;

  function derive(p, avgWt) {
    const a = p.a, c = p.cmb || {}, pos = p.pos, s25 = p.s25 || {};
    const n = (k, amp = 3) => noise(p.id, k) * amp;
    const cl = v => Math.round(clamp(v, 25, 99));
    const g = (k, d = 60) => a[k] ?? d;
    const set = (k, v) => { a[k] = cl(v); };
    const wtS = clamp(55 + ((p.wt || avgWt[pos] || 220) - (avgWt[pos] || 220)) * 1.1, 30, 95);
    const htS = clamp(50 + ((p.ht || 72) - (pos === 'CB' || pos === 'S' ? 71 : 73)) * 6, 25, 95);
    const ovr0 = p.ovr;
    // physical + mental, everyone
    const SPD = g('SPD'), AGI = g('AGI'), STR = g('STR');
    let acl = SPD * 0.55 + AGI * 0.45;
    if (c.shuttle) acl = acl * 0.6 + clamp(95 - (c.shuttle - 3.95) * 55, 40, 99) * 0.4;
    set('ACL', acl + n('ACL'));
    const big = ['OL', 'DT', 'K', 'P'].includes(pos);
    set('JMP', c.vertical ? 45 + (c.vertical - 25) * 3.1 + n('JMP', 2) : (SPD + AGI) / 2 + (big ? -12 : 2) + n('JMP', 6));
    set('STA', 62 + (p.snp || 0) * 32 - Math.max(0, (p.age || 26) - 29) * 1.5 + n('STA', 4));
    set('TGH', 56 + Math.min(17, s25.g || 0) * 1.7 - Math.max(0, (p.age || 26) - 31) * 1.5 + n('TGH', 5));
    set('AWR', ovr0 * 0.72 + Math.min(p.exp || 0, 12) * 1.6 + 6 + n('AWR'));
    const AWR = a.AWR, ACL = a.ACL, JMP = a.JMP;
    const fum = s25.fum || 0;
    if (pos === 'QB') {
      const ACC = g('ACC'), ARM = g('ARM'), VIS = g('VIS'), MOB = g('MOB');
      const att = s25.att || 0, sk = s25.sk || 0, sr = att > 50 ? sk / (att + sk) : 0.07;
      set('SAC', ACC * 0.85 + VIS * 0.15 + 1 + n('SAC'));
      set('MAC', ACC + n('MAC'));
      set('DAC', ACC * 0.55 + ARM * 0.45 - 4 + n('DAC'));
      set('TOR', ACC * 0.45 + MOB * 0.35 + AGI * 0.2 + n('TOR'));
      set('TUP', VIS * 0.55 + ACC * 0.3 + AWR * 0.15 - clamp((sr - 0.065) * 160, -6, 10) + n('TUP'));
      set('PAC', VIS * 0.5 + AWR * 0.5 + n('PAC'));
      set('CAR', 84 - fum * 2.5 + n('CAR', 4));
    } else if (pos === 'RB') {
      const BTK = g('BTK'), HND = g('HND'), PRD = g('PRD');
      set('BCV', PRD * 0.55 + AWR * 0.45 + n('BCV'));
      set('ELU', AGI * 0.55 + ACL * 0.3 + SPD * 0.15 + n('ELU'));
      set('TRK', STR * 0.45 + wtS * 0.25 + BTK * 0.3 + n('TRK'));
      set('CAR', 90 - fum * 5 + n('CAR', 4));
      set('SRR', HND * 0.5 + AGI * 0.5 - 6 + n('SRR'));
      set('PBK', STR * 0.55 + AWR * 0.35 + n('PBK', 5));
      if (a.RTE == null) a.RTE = a.SRR;
    } else if (pos === 'WR' || pos === 'TE') {
      const HND = g('HND'), RTE = g('RTE');
      set('CIT', HND * 0.4 + JMP * 0.25 + STR * 0.15 + htS * 0.2 + n('CIT'));
      set('SPC', HND * 0.45 + JMP * 0.35 + AGI * 0.2 + n('SPC'));
      set('SRR', RTE * 0.65 + AGI * 0.35 + n('SRR'));
      set('MRR', RTE + n('MRR'));
      set('DRR', RTE * 0.5 + SPD * 0.5 - (pos === 'TE' ? 3 : 0) + n('DRR'));
      set('CAR', 88 - fum * 5 + n('CAR', 4));
      if (pos === 'WR') {
        set('RLS', RTE * 0.5 + STR * 0.25 + AGI * 0.25 + n('RLS'));
        set('ELU', AGI * 0.6 + ACL * 0.4 - 3 + n('ELU'));
        set('BTK', STR * 0.45 + AGI * 0.3 + 14 + n('BTK', 5));
      } else {
        const BLK = g('BLK');
        set('RBK', BLK * 0.7 + STR * 0.3 + n('RBK'));
        set('PBK', BLK * 0.75 + AWR * 0.25 + n('PBK'));
        set('TRK', STR * 0.6 + wtS * 0.4 + n('TRK'));
        set('BTK', a.TRK * 0.7 + AGI * 0.3 + n('BTK'));
        set('ELU', AGI * 0.6 + ACL * 0.4 - 8 + n('ELU'));
      }
    } else if (pos === 'OL') {
      const BLK = g('BLK');
      set('PBK', BLK * 0.7 + AGI * 0.15 + AWR * 0.15 + n('PBK'));
      set('RBK', BLK * 0.65 + STR * 0.35 + n('RBK'));
      set('LBK', BLK * 0.5 + SPD * 0.25 + AGI * 0.25 + n('LBK'));
    } else if (['EDGE', 'DT', 'LB', 'CB', 'S'].includes(pos)) {
      const PRS = g('PRS', 50), TKL = g('TKL'), COV = g('COV', 50);
      set('BSH', STR * 0.45 + TKL * 0.35 + PRS * 0.2 + n('BSH'));
      set('HIT', STR * 0.45 + TKL * 0.35 + wtS * 0.2 + n('HIT'));
      set('PUR', SPD * 0.5 + TKL * 0.3 + AWR * 0.2 + n('PUR'));
      set('PRC', AWR * 0.6 + (pos === 'CB' || pos === 'S' ? COV : TKL) * 0.4 + n('PRC'));
      if (pos === 'EDGE' || pos === 'DT' || pos === 'LB') {
        set('PWM', PRS * 0.6 + STR * 0.4 + n('PWM'));
        set('FNM', PRS * 0.6 + AGI * 0.2 + SPD * 0.2 + n('FNM'));
      }
      if (pos === 'LB' || pos === 'CB' || pos === 'S') {
        set('MCV', COV * 0.72 + SPD * 0.28 - (pos === 'LB' ? 4 : 0) + n('MCV'));
        set('ZCV', COV * 0.68 + AWR * 0.32 + n('ZCV'));
      }
      if (pos === 'CB' || pos === 'S') set('PRE', COV * 0.45 + STR * 0.35 + htS * 0.2 + n('PRE'));
    }
  }

  function stats(list, k) {
    const v = list.map(p => p.a[k]).filter(x => x != null);
    const m = v.reduce((s, x) => s + x, 0) / Math.max(1, v.length);
    const sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, v.length)) || 1;
    return [m, sd];
  }

  /* per-position calibration, kept so the overall can be recomputed after upgrades */
  const CAL = {}, BY_ID = {};
  const rawOf = p => Object.entries(W[p.pos] || {}).reduce((s, [k, x]) => s + (p.a[k] ?? 50) * x, 0);
  function ovrOf(p) {
    const c = CAL[p.pos]; if (!c) return p.ovr;
    const zb = 0.55 * (p.ovr0 - c.mo) / c.so + 0.45 * (rawOf(p) - c.mr) / c.sr;
    return Math.round(clamp(c.mo + c.so * (zb - c.mz) / c.sz, 35, 99));
  }
  const z = (p, k) => { const s = CAL[p.pos] && CAL[p.pos].st[k]; return !s || p.a[k] == null ? 0 : (p.a[k] - s[0]) / s[1]; };
  const zk = (p, ks) => ks.reduce((s, k) => s + z(p, k), 0) / ks.length;
  const styleOf = p => (STYLES[p.pos] || []).find(s => s.id === p.style) || null;
  const xfFor = p => (isSpeedRec(p) ? 'burner' : styleOf(p)?.power || null);
  const perkSlots = o => (o >= 92 ? 3 : o >= 85 ? 2 : o >= 78 ? 1 : 0); // GUESS thresholds

  /* hand out perks, speed abilities and the X-Factor the player has earned (never takes one away) */
  function grant(p) {
    p.perks = p.perks || [];
    // lockPk / lockXf: picked by hand in the player editor, so they stay exactly as picked
    if (!p.lockPk) {
      const own = p.perks.filter(id => !PERKS[id].speed);
      const n = perkSlots(p.ovr);
      if (own.length < n) {
        const sty = styleOf(p);
        const cands = Object.entries(PERKS).filter(([id, pk]) => pk.pos.includes(p.pos) && !p.perks.includes(id))
          .map(([id, pk]) => [id, zk(p, pk.k) + (sty && sty.perks.includes(id) ? 0.6 : 0)]).sort((x, y) => y[1] - x[1]);
        for (const [id] of cands.slice(0, n - own.length)) p.perks.push(id);
      }
      if (isSpeedster(p) && !p.perks.includes('track')) p.perks.push('track');
      if (isSpeedRec(p) && !p.perks.includes('breakaway')) p.perks.push('breakaway');
    }
    if (!p.lockXf && p.ovr >= XF_MIN) { const want = xfFor(p); if (!p.power || (want === 'burner' && p.power !== 'burner')) p.power = want; }
  }
  /* the engine still reads a few summary ratings from the original data (COV, RTE, BLK).
     They follow the detailed ratings they sum up, so upgrades and edits to those count on the field. */
  const LINK = { COV: ['MCV', 'ZCV'], RTE: ['SRR', 'MRR', 'DRR'], BLK: ['PBK', 'RBK'] };
  const avgOf = (a, ks) => { const v = ks.map(k => a[k]).filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  function linkInit(p) { p.lnk = {}; for (const [k, ks] of Object.entries(LINK)) { const m = avgOf(p.a, ks); if (p.a[k] != null && m != null) p.lnk[k] = p.a[k] - m; } }
  function sync(p) {
    if (p.pos === 'QB' && p.a.SAC != null) p.a.ACC = Math.round((p.a.SAC + p.a.MAC + p.a.DAC) / 3);
    if (p.lnk) for (const [k, off] of Object.entries(p.lnk)) { const m = avgOf(p.a, LINK[k]); if (m != null) p.a[k] = Math.round(clamp(m + off, 0, 99)); }
  }
  function recalc(p) {
    sync(p);
    if (p.created) syncCreated(p);
    p.ovr = ovrOf(p);
    grant(p);
  }

  function build(players) {
    const byPos = {};
    for (const p of players) { BY_ID[p.id] = p; (byPos[p.pos] = byPos[p.pos] || []).push(p); }
    const avgWt = {};
    for (const [pos, l] of Object.entries(byPos)) avgWt[pos] = l.reduce((s, p) => s + (p.wt || 0), 0) / l.length;
    for (const p of players) {
      p.ovr0 = p.ovr;
      // true speed: elite 40 times and known burners get top-end speed ratings
      if (SPEED_POS.includes(p.pos)) {
        const f = p.cmb && p.cmb.forty;
        if (f && f <= 4.4) p.a.SPD = Math.max(p.a.SPD || 0, Math.round(99 - (f - 4.21) * 25));
        if (SPEED_OVERRIDE[p.n]) p.a.SPD = Math.max(p.a.SPD || 0, SPEED_OVERRIDE[p.n]);
      }
      derive(p, avgWt);
      if (p.pos === 'QB') p.a.ACC = Math.round((p.a.SAC + p.a.MAC + p.a.DAC) / 3);
      linkInit(p);
    }
    for (const [pos, list] of Object.entries(byPos)) {
      if (!W[pos]) continue;
      // overall: the position formula blended with the production-based rating, keeping the old spread
      const raw = list.map(rawOf);
      const mean = arr => arr.reduce((s, x) => s + x, 0) / arr.length;
      const sdv = (arr, m) => Math.sqrt(mean(arr.map(x => (x - m) ** 2))) || 1;
      const o0 = list.map(p => p.ovr0), mo = mean(o0), so = sdv(o0, mo), mr = mean(raw), sr = sdv(raw, mr);
      const zb = list.map((p, i) => 0.55 * (o0[i] - mo) / so + 0.45 * (raw[i] - mr) / sr);
      const mz = mean(zb), sz = sdv(zb, mz);
      const st = {};
      for (const k of Object.keys(NAME)) st[k] = stats(list, k);
      CAL[pos] = { mo, so, mr, sr, mz, sz, st };
      for (const p of list) {
        p.ovr = ovrOf(p);
        let best = null, bs = -1e9;
        for (const sty of STYLES[pos] || []) { const v = zk(p, sty.k); if (v > bs) { bs = v; best = sty; } }
        p.style = best ? best.id : null;
        p.perks = []; p.power = null;
        grant(p);
      }
    }
  }

  /* ------------------------------------------------------------ created players (career mode) */
  /* a created player has no real production, so his overall comes from his ratings alone */
  function syncCreated(p) { const c = CAL[p.pos]; if (c) p.ovr0 = c.mo + c.so * (rawOf(p) - c.mr) / c.sr; }
  /* a fresh attribute sheet for a created player: league average at the position, shifted by level (z-score),
     with the playstyle's key ratings and the chosen build raised. GUESS: tune the shifts with play. */
  function createAttrs(pos, styleId, level = -0.45, seed = 'x') {
    const c = CAL[pos], sty = (STYLES[pos] || []).find(x => x.id === styleId), a = {};
    if (!c) return a;
    const keys = new Set([...Object.keys(W[pos] || {}), ...(GROUPS[pos] || []).flatMap(([, ks]) => ks), ...(KEY[pos] || [])]);
    for (const k of Object.keys(NAME)) if (c.st[k] && c.st[k][0] > 0) keys.add(k);
    for (const k of keys) {
      const s = c.st[k]; if (!s || !(s[0] > 0)) continue;
      const boost = sty && sty.k.includes(k) ? 1.1 : 0;
      a[k] = Math.round(clamp(s[0] + s[1] * (level + boost + noise(seed, k) * 0.3), 35, 92));
    }
    if (pos === 'QB') a.ACC = Math.round((a.SAC + a.MAC + a.DAC) / 3);
    return a;
  }
  function adopt(p, styleId) {
    BY_ID[p.id] = p; p.created = true; p.style = styleId; p.perks = []; p.power = null;
    linkInit(p); sync(p); syncCreated(p); p.ovr = ovrOf(p); grant(p);
  }

  /* ------------------------------------------------------------ in-game heat */
  let heat = {};
  const st = p => heat[p.id] = heat[p.id] || { h: 0, on: false, boost: null };
  function unboost(p, s) { if (s.boost) { for (const [k, v] of Object.entries(s.boost)) p.a[k] -= v; s.boost = null; } }
  /* clears every fire and takes back every in-game rating boost */
  function reset() { for (const [id, s] of Object.entries(heat)) if (BY_ID[id]) unboost(BY_ID[id], s); heat = {}; }
  const isOn = p => !!(p && p.power && heat[p.id] && heat[p.id].on);
  const fx = (p, k) => (isOn(p) ? POWERS[p.power].fx[k] || 0 : 0);
  const has = (p, id) => !!(p && p.perks && p.perks.includes(id));
  const need = p => NEED[POWERS[p.power].g] || 4;
  function credit(p, n, out) {
    if (!p || !p.power || n <= 0) return;
    const s = st(p); if (s.on) return;
    s.h += n;
    if (s.h >= need(p)) {
      s.on = true; s.h = 0; s.left = DUR; s.boost = {};
      for (const k of POWERS[p.power].boost) { if (p.a[k] == null) continue; const add = Math.max(0, Math.min(BOOST, 110 - p.a[k])); p.a[k] += add; s.boost[k] = add; }
      out.push({ p, on: true, text: `${U.initial(p)} is ON FIRE: ${POWERS[p.power].name}` });
    }
  }
  /* Impossible difficulty: the CPU's X-Factor players are on fire from the first snap and never cool off (R.reset ends it) */
  function ignite(p) {
    if (!p || !p.power) return;
    const s = st(p); s.perm = true; if (s.on) return;
    s.on = true; s.h = 0; s.left = Infinity; s.boost = {};
    for (const k of POWERS[p.power].boost) { if (p.a[k] == null) continue; const add = Math.max(0, Math.min(BOOST, 110 - p.a[k])); p.a[k] += add; s.boost[k] = add; }
  }
  /* Adaptive difficulty: put out a fire that ignite() lit, when the AI level drops */
  function douse(p) {
    const s = p && heat[p.id]; if (!s || !s.perm) return;
    s.perm = false; unboost(p, s); s.on = false; s.h = 0;
  }
  const permOn = p => !!(p && heat[p.id] && heat[p.id].perm);
  function knock(p, out, worn) {
    if (!p || !p.power) return;
    const s = st(p);
    if (s.perm) return;
    if (s.on) out.push({ p, on: false, text: worn ? `${U.initial(p)}'s ${POWERS[p.power].name} wore off` : `${U.initial(p)} cooled off (${POWERS[p.power].name})` });
    unboost(p, s); s.on = false; s.h = 0;
  }
  /* ev: {kind: pass|inc|int|run|sack|fumble, yards, td, qb, tgt, carrier, def, drop, pd, pres: [rushers who got pressure]}
     O, D: starters objects for offense / defense. Returns ignite / cool-off messages. */
  function afterPlay(ev, O, D) {
    const out = [];
    const y = ev.yards || 0;
    const defs = D ? [...D.EDGE, ...D.DT, ...D.LB, ...D.CB, ...D.S].filter(Boolean) : [];
    const dbs = D ? [...D.CB, ...D.S].filter(Boolean) : [];
    const ol = O ? [...O.OL, ...O.TE].filter(Boolean) : [];
    const lit = [...(O ? [...O.QB, ...O.RB, ...O.WR, ...O.TE, ...O.OL] : []), ...defs].filter(p => p && isOn(p));
    for (const p of ev.pres || []) credit(p, 0.5, out);
    switch (ev.kind) {
      case 'pass':
        credit(ev.qb, (y >= 15 ? 1 : 0.5) + (y >= 30 ? 1 : 0) + (ev.td ? 1 : 0), out);
        credit(ev.tgt, (y >= 10 ? 1 : 0) + (y >= 25 ? 1 : 0) + (ev.td ? 1 : 0), out);
        if (ev.def && y <= 3) credit(ev.def, 1, out);
        ol.forEach(p => credit(p, 0.34, out));
        if (y >= 25) dbs.forEach(p => knock(p, out));
        break;
      case 'inc':
        if (ev.drop) knock(ev.tgt, out);
        if (ev.pd && ev.def) credit(ev.def, 1, out);
        break;
      case 'int':
        knock(ev.qb, out); knock(ev.tgt, out);
        if (ev.def) credit(ev.def, 4, out);
        break;
      case 'sack':
        knock(ev.qb, out); ol.forEach(p => knock(p, out));
        if (ev.def) credit(ev.def, 2, out);
        break;
      case 'fumble':
        knock(ev.carrier, out);
        if (ev.def) credit(ev.def, 2, out);
        break;
      case 'run': {
        const c = ev.carrier;
        if (y < 0) knock(c, out);
        else credit(c, (y >= 10 ? 1 : 0) + (y >= 20 ? 1 : 0) + (ev.td ? 1 : 0), out);
        if (ev.def && y <= 0) credit(ev.def, 1, out);
        if (y >= 6) ol.forEach(p => credit(p, 0.34, out));
        if (y >= 25) dbs.forEach(p => knock(p, out));
        break;
      }
    }
    if (ev.td && ev.kind !== 'int') defs.forEach(p => knock(p, out));
    // an X-Factor lasts a few snaps, then wears off
    for (const p of lit) { const s = heat[p.id]; if (s && s.on && --s.left <= 0) knock(p, out, true); }
    return out;
  }
  function kick(k, good) { const out = []; if (good) credit(k, 1, out); else knock(k, out); return out; }
  function punt(p, dist) { const out = []; if (dist >= 45) credit(p, 1, out); else if (dist < 38) knock(p, out); return out; }
  function stars(S, side) {
    const keys = side === 'O' ? ['QB', 'RB', 'WR', 'TE', 'OL'] : ['EDGE', 'DT', 'LB', 'CB', 'S'];
    return keys.flatMap(k => S[k] || []).filter(p => p && p.power).length;
  }
  /* chance a starter gets hurt in a game, from Toughness */
  const injuryRisk = p => 0.014 * (1.6 - (p.a.TGH || 75) / 100);

  /* ------------------------------------------------------------ trades */
  const POSV = { QB: 1.6, EDGE: 1.15, WR: 1.1, CB: 1.05, OL: 0.95, DT: 1.0, TE: 0.9, LB: 0.85, S: 0.85, RB: 0.85, K: 0.3, P: 0.25 };
  function value(p) {
    const age = p.age || 26;
    const am = age <= 23 ? 1.25 : age <= 26 ? 1.1 : age <= 29 ? 1 : age <= 31 ? 0.8 : age <= 33 ? 0.6 : 0.4;
    return Math.max(1, Math.round(Math.pow(Math.max(0, p.ovr - 52), 2) / 10 * (POSV[p.pos] || 1) * am * (p.power ? 1.15 : 1)));
  }

  /* ------------------------------------------------------------ upgrades */
  const upCost = v => (v < 70 ? 1 : v < 85 ? 2 : v < 92 ? 3 : 4); // skill points for +1
  const upKeys = p => (GROUPS[p.pos] || []).flatMap(([, ks]) => ks).filter((k, i, a) => a.indexOf(k) === i && p.a[k] != null);
  /* the best-value attribute to raise next: overall weight per skill point */
  function bestUp(p, sp) {
    const w = W[p.pos] || {};
    let best = null, bv = -1;
    for (const k of upKeys(p)) { const v = p.a[k]; if (v >= 99 || upCost(v) > sp) continue; const s = (w[k] || 0.01) / upCost(v); if (s > bv) { bv = s; best = k; } }
    return best;
  }

  return {
    NAME, GROUPS, KEY, W, STYLES, PERKS, POWERS, FIRE, BOOST, XF_MIN, SPEED_MIN, build, recalc, reset, ignite, douse, permOn, isOn, fx, has, afterPlay, kick, punt, stars, styleOf,
    injuryRisk, value, upCost, createAttrs, adopt, upKeys, bestUp, isSpeedster, xfFor, ovrOf, sync, grant, heatOf: p => (p && heat[p.id]) || { h: 0, on: false },
    onFire: () => Object.entries(heat).filter(([, s]) => s.on).map(([id]) => BY_ID[id]).filter(Boolean),
  };
})();
