/* roster.js — every character: power tier, stats, how they look (read by sprites.js) and their three moves
   (special, power, ultimate). Move kinds are carried out by moves.js. Speeds are world units per second.
   Power scaling follows the comics: a street-level spy is no match for a cosmic powerhouse unless the fight is
   set to EVEN FIGHT, which puts everyone on the same footing. */
'use strict';

const TIERS = {
  1: { name: 'STREET LEVEL', hp: 85, dmg: 0.75, def: 1.15, col: '#9fb2c8' },
  2: { name: 'ENHANCED', hp: 105, dmg: 0.9, def: 1.0, col: '#5fd0ff' },
  3: { name: 'POWERHOUSE', hp: 125, dmg: 1.05, def: 0.9, col: '#6aff8a' },
  4: { name: 'GODLIKE', hp: 150, dmg: 1.25, def: 0.8, col: '#ffd23a' },
  5: { name: 'COSMIC', hp: 180, dmg: 1.5, def: 0.7, col: '#ff8a3a' },
  6: { name: 'BEYOND', hp: 320, dmg: 2.3, def: 0.45, col: '#ff4af0' },
};

const ROSTER = [
  /* ---------------- heroes ---------------- */
  { id: 'cap', name: 'CAPTAIN AMERICA', short: 'CAP', side: 'hero', role: 'SUPER-SOLDIER', tier: 2, hpK: 1.05, blurb: 'Peak human, a born leader and a shield that ricochets from foe to foe.',
    build: 'normal', spd: 122, jump: 335, airJumps: 1, melee: 'fist',
    look: { head: 'mask', mask: '#2c4fc4', lowerFace: true, eyeHole: true, skin: '#f0c39d', letter: '#ffffff', wing: '#ffffff', torso: '#2c4fc4', torso2: '#c8202a', stripe: '#f2f2f2', pattern: 'stripes',
      emblem: 'star', emblemC: '#ffffff', ua: '#2c4fc4', fa: '#2c4fc4', glove: '#a8322a', cuff: 0.5, belt: '#6b4a2b', buckle: '#c9ced6', thigh: '#2c4fc4', shin: '#2c4fc4', boot: '#8a2a1e', bootH: 0.3, weapon: 'shield' },
    spc: { name: 'SHIELD THROW', kind: 'shot', anim: 'throw', pk: 'shield', spd: 330, dmg: 8, kb: [150, -80], stun: 18, life: 1.5, w: 11, h: 11, ret: true, bounce: 2, cd: 1.1, bare: true, sfx: 'shield' },
    pow: { name: 'SHIELD CHARGE', kind: 'dash', spd: 330, time: 0.28, dmg: 9, kb: [230, -130], stun: 22, cd: 2.4, armor: true, trail: '#9fb4ff' },
    ult: { name: 'AVENGERS ASSEMBLE!', kind: 'summon', who: 'heroes', n: 2, life: 10, hpMul: 0.7 },
    quote: 'WE HOLD THE LINE. TOGETHER.' },

  { id: 'ironman', name: 'IRON MAN', short: 'STARK', side: 'hero', role: 'ARMORED AVENGER', tier: 3, blurb: 'Flying nanotech armour: repulsors, micro-missiles and the chest unibeam.',
    build: 'normal', spd: 118, jump: 330, airJumps: 2, fly: true, melee: 'fist',
    look: { head: 'helm', mask: '#b3121d', plate: '#e8b22c', eyes: '#e9fdff', glowEyes: '#9ff7ff', torso: '#b3121d', torso2: '#b3121d', pattern: 'armor', emblem: 'arc', emblemC: '#7ff2ff',
      ua: '#e8b22c', fa: '#b3121d', glove: '#b3121d', handGlow: '#9ff7ff', belt: '#8a0f17', thigh: '#e8b22c', shin: '#b3121d', boot: '#b3121d' },
    spc: { name: 'REPULSOR BLAST', kind: 'shot', anim: 'cast', pk: 'repulsor', spd: 400, dmg: 7, kb: [140, -60], stun: 16, life: 1.0, cd: 0.6, sfx: 'shoot' },
    pow: { name: 'MICRO-MISSILES', kind: 'shot', anim: 'power', pk: 'missile', n: 3, spread: 30, homing: 4, spd: 210, dmg: 5, kb: [110, -90], stun: 16, life: 2.2, cd: 3.2, y: -24, sfx: 'shoot' },
    ult: { name: 'UNIBEAM', kind: 'beam', src: 'chest', dur: 1.6, dmg: 3, tick: 5, h: 15, color: '#9ff7ff', kb: [90, -30] },
    quote: 'SUIT HELD UP. YOU DID NOT.' },

  { id: 'thor', name: 'THOR', short: 'THOR', side: 'hero', role: 'WIELDER OF THE ODINFORCE', tier: 4, hpK: 1.29, dmgK: 1.18, blurb: 'The God of Thunder holding the Odinforce: Mjolnir returns to his hand and the storm answers his call.',
    build: 'normal', spd: 116, jump: 340, airJumps: 2, fly: true, melee: 'fist',
    look: { head: 'face', skin: '#f0c39a', hair: '#f2c84b', hairStyle: 'long', beard: '#dcae3c', torso: '#3a3f4e', torso2: '#2a2e38', pattern: 'armor', emblem: 'discs', emblemC: '#d9dee6',
      ua: '#f0c39a', fa: '#9aa3b0', glove: '#f0c39a', cuff: 0.62, belt: '#2a2e38', thigh: '#2a2e38', shin: '#2a2e38', boot: '#5a4630', cape: '#b3121d', capeLen: 2, weapon: 'hammer' },
    spc: { name: 'MJOLNIR THROW', kind: 'shot', anim: 'throw', pk: 'hammer', spd: 340, dmg: 9, kb: [170, -110], stun: 20, life: 1.4, ret: true, pierce: true, cd: 1.3, bare: true, sfx: 'whiff' },
    pow: { name: 'LIGHTNING STRIKE', kind: 'strike', anim: 'power', style: 'lightning', target: 'nearest', dmg: 12, delay: 0.45, w: 18, kb: [60, -230], stun: 26, cd: 2.8, sfx: 'thunder' },
    ult: { name: 'ODINFORCE', kind: 'storm', style: 'odin', n: 13, every: 0.11, dmg: 9, kb: [60, -230], buff: { status: 'odin', time: 6 } },
    quote: 'BRING ME A WORTHIER FOE!' },

  { id: 'hulk', name: 'HULK', short: 'HULK', side: 'hero', role: 'STRONGEST THERE IS', tier: 4, hpK: 1.15, defK: 0.95, passive: 'rage', blurb: 'Limitless strength that keeps climbing: the madder he gets, the harder he hits.',
    build: 'big', spd: 110, jump: 350, airJumps: 1, melee: 'heavy', weight: 1.5,
    look: { head: 'hulk', skin: '#5aa83f', hair: '#141418', torso: '#5aa83f', torso2: '#5aa83f', pattern: 'muscle', ua: '#5aa83f', fa: '#5aa83f', glove: '#5aa83f',
      belt: '#4b2b6b', thigh: '#5a2f86', shin: '#5aa83f', boot: '#5aa83f', torn: '#5a2f86' },
    spc: { name: 'THUNDERCLAP', kind: 'area', anim: 'beam', x: 30, w: 58, h: 42, dmg: 11, kb: [330, -130], stun: 24, cd: 2.0, sfx: 'boom', style: 'clap' },
    pow: { name: 'HULK SMASH', kind: 'slam', vy: -380, vx: 120, dmg: 12, r: 46, wave: { spd: 230, dmg: 7, life: 0.7 }, kb: [200, -240], cd: 3.0 },
    ult: { name: 'WORLD BREAKER', kind: 'quake', n: 3, every: 0.55, dmg: 12, kb: [140, -300] },
    quote: 'HULK STRONGEST THERE IS!' },

  { id: 'widow', name: 'BLACK WIDOW', short: 'WIDOW', side: 'hero', role: 'MASTER SPY', tier: 1, blurb: 'No powers, only Red Room training: electric Widow\'s Bites and leg-lock takedowns.',
    build: 'slim', spd: 140, jump: 350, airJumps: 1, melee: 'fast',
    look: { head: 'face', skin: '#f1c7a6', hair: '#c2311f', hairStyle: 'mid', torso: '#1b1d24', torso2: '#1b1d24', pattern: 'zip', belt: '#2c2f38', buckle: '#d81f2a', hourglass: true,
      ua: '#1b1d24', fa: '#1b1d24', glove: '#2c2f38', handGlow: '#5fc8ff', thigh: '#1b1d24', shin: '#1b1d24', boot: '#2c2f38' },
    spc: { name: 'WIDOW\'S BITE', kind: 'shot', anim: 'cast', pk: 'bite', spd: 430, dmg: 5, kb: [40, -20], stun: 12, life: 0.8, status: { shock: 0.9 }, cd: 1.5, sfx: 'web' },
    pow: { name: 'LEG-LOCK TAKEDOWN', kind: 'rush', toss: true, hits: 1, dmg: 3, fin: 9, range: 120, cd: 2.4 },
    ult: { name: 'RED ROOM TAKEDOWN', kind: 'rush', hits: 8, dmg: 3, fin: 12, range: 160 },
    quote: 'YOU NEVER SAW ME COMING.' },

  { id: 'spidey', name: 'SPIDER-MAN', short: 'SPIDEY', side: 'hero', role: 'WALL-CRAWLER', tier: 2, passive: 'sense', blurb: 'Spider-strength, webs that stop you cold, and a spider-sense that dodges for him.',
    build: 'slim', spd: 144, jump: 368, airJumps: 2, melee: 'fast',
    look: { head: 'mask', mask: '#c8202a', eyes: '#ffffff', bigEyes: true, webs: true, torso: '#c8202a', torso2: '#c8202a', sides: '#2448b8', pattern: 'web', emblem: 'spider', emblemC: '#1a1422',
      ua: '#2448b8', fa: '#c8202a', glove: '#c8202a', belt: '#c8202a', thigh: '#2448b8', shin: '#c8202a', boot: '#c8202a' },
    spc: { name: 'WEB SHOT', kind: 'shot', anim: 'cast', pk: 'web', spd: 380, dmg: 3, kb: [20, 0], stun: 8, life: 0.9, status: { web: 1.3 }, cd: 1.4, sfx: 'web' },
    pow: { name: 'WEB YANK', kind: 'shot', anim: 'cast', pk: 'webline', spd: 470, dmg: 4, kb: [0, 0], stun: 18, life: 0.5, status: { pull: 1 }, cd: 2.0, sfx: 'web' },
    ult: { name: 'MAXIMUM SPIDER', kind: 'freeze', style: 'web', time: 2.4, dmg: 12 },
    quote: 'THAT WAS AMAZING. I MEAN, I WAS.' },

  { id: 'panther', name: 'BLACK PANTHER', short: 'PANTHER', side: 'hero', role: 'KING OF WAKANDA', tier: 2, passive: 'kinetic', blurb: 'A vibranium suit that soaks up every hit and releases it as a kinetic blast.',
    build: 'normal', spd: 138, jump: 358, airJumps: 1, melee: 'fast',
    look: { head: 'mask', mask: '#1b1b24', eyes: '#d6dcff', glowEyes: '#dfe6ff', ears: true, trimLine: '#a9b0d6', torso: '#1b1b24', torso2: '#24242f', pattern: 'armor', collar: '#c9d3ff', emblem: 'v', emblemC: '#c9d3ff',
      ua: '#1b1b24', fa: '#24242f', glove: '#1b1b24', belt: '#24242f', thigh: '#1b1b24', shin: '#24242f', boot: '#1b1b24', weapon: 'claws', clawLen: 2.2, kinetic: '#a77bff' },
    spc: { name: 'PANTHER POUNCE', kind: 'dash', spd: 380, time: 0.25, dmg: 8, kb: [200, -150], stun: 20, cd: 1.2, trail: '#a77bff' },
    pow: { name: 'KINETIC COUNTER', kind: 'counter', time: 0.6, r: 58, dmg: 13, kb: [280, -180], cd: 2.6, color: '#a77bff' },
    ult: { name: 'KINETIC BURST', kind: 'burst', r: 96, dmg: 20, kb: [330, -210], stun: 30, color: '#a77bff', kinetic: true },
    quote: 'WAKANDA STANDS. ALWAYS.' },

  { id: 'strange', name: 'DOCTOR STRANGE', short: 'STRANGE', side: 'hero', role: 'SORCERER SUPREME', tier: 4, hpK: 0.85, caster: true, blurb: 'Bolts that hunt you down, the Crimson Bands, and the Eye that stops time itself.',
    build: 'normal', spd: 114, jump: 330, airJumps: 2, fly: true, melee: 'fist',
    look: { head: 'face', skin: '#efc29a', hair: '#2a2220', hairStyle: 'temples', goatee: '#2a2220', torso: '#21376b', torso2: '#21376b', pattern: 'strap', trim: '#7a5232', emblem: 'amulet', emblemC: '#d8b23a',
      ua: '#21376b', fa: '#6a4a30', glove: '#8a6a40', cuff: 0.5, belt: '#7a5232', thigh: '#2a2a3a', shin: '#2a2a3a', boot: '#3a2a22', cape: '#b3121d', capeLen: 3, collarUp: '#b3121d', handGlow: '#ff9b2f' },
    spc: { name: 'MYSTIC BOLTS', kind: 'shot', anim: 'cast', pk: 'mystic', n: 2, spread: 14, spd: 290, homing: 2.4, dmg: 5, kb: [120, -70], stun: 15, life: 1.6, cd: 0.9, sfx: 'magic' },
    pow: { name: 'CRIMSON BANDS', kind: 'shot', anim: 'cast', pk: 'bands', spd: 300, homing: 1.6, dmg: 6, kb: [0, 0], stun: 10, life: 1.2, w: 12, h: 14, status: { bind: 1.8 }, cd: 3.2, sfx: 'magic' },
    ult: { name: 'EYE OF AGAMOTTO', kind: 'freeze', style: 'time', time: 3.6, dmg: 13 },
    quote: 'I HAVE SEEN THIS ENDING. YOU LOSE.' },

  { id: 'marvel', name: 'CAPTAIN MARVEL', short: 'MARVEL', side: 'hero', role: 'COSMIC AVENGER', tier: 5, blurb: 'Absorbs and fires cosmic energy, and goes Binary to burn like a star.',
    build: 'normal', spd: 128, jump: 345, airJumps: 2, fly: true, melee: 'fist',
    look: { head: 'face', skin: '#f1c7a6', hair: '#f0cf6a', hairStyle: 'mid', torso: '#c41f2a', torso2: '#1f2f6b', sides: '#1f2f6b', emblem: 'burst', emblemC: '#e8b22c',
      ua: '#c41f2a', fa: '#1f2f6b', glove: '#1f2f6b', belt: '#e8b22c', thigh: '#1f2f6b', shin: '#c41f2a', boot: '#c41f2a', handGlow: '#ffd76a' },
    spc: { name: 'PHOTON BLAST', kind: 'shot', anim: 'cast', pk: 'photon', spd: 440, dmg: 8, kb: [170, -60], stun: 16, life: 1.0, cd: 0.75, sfx: 'shoot' },
    pow: { name: 'PHOTON DASH', kind: 'dash', spd: 440, time: 0.24, dmg: 10, kb: [270, -140], stun: 22, cd: 2.0, trail: '#ffd76a', armor: true },
    ult: { name: 'BINARY FORM', kind: 'buff', status: 'binary', time: 8, burst: { r: 74, dmg: 14, color: '#ffd76a' } },
    quote: 'HIGHER. FURTHER. FASTER.' },

  { id: 'witch', name: 'SCARLET WITCH', short: 'WANDA', side: 'hero', role: 'CHAOS MAGIC', tier: 5, hpK: 0.85, caster: true, blurb: 'Telekinesis, hexes and chaos magic strong enough to rewrite reality.',
    build: 'slim', spd: 118, jump: 330, airJumps: 2, fly: true, melee: 'fast',
    look: { head: 'tiara', skin: '#f1c7a6', hair: '#8a2a24', crown: '#c8182a', torso: '#8e0f24', torso2: '#1b1d24', pattern: 'trim', trim: '#5a0a18', belt: '#1b1d24', ua: '#a5122a', fa: '#1b1d24', glove: '#1b1d24',
      thigh: '#1b1d24', shin: '#1b1d24', boot: '#5a0a18', cape: '#a5122a', capeW: 5, capeLen: 3, handGlow: '#ff2a4a' },
    spc: { name: 'HEX BOLT', kind: 'shot', anim: 'cast', pk: 'hex', spd: 270, homing: 3.5, dmg: 7, kb: [120, -80], stun: 16, life: 1.8, cd: 1.0, sfx: 'magic' },
    pow: { name: 'TELEKINESIS', kind: 'area', anim: 'power', x: 36, w: 48, h: 48, dmg: 8, kb: [30, -390], stun: 30, cd: 2.3, sfx: 'dark', style: 'hex' },
    ult: { name: 'REALITY WARP', kind: 'freeze', style: 'lift', time: 2.2, dmg: 22 },
    quote: 'NO MORE OF THIS.' },

  { id: 'antman', name: 'ANT-MAN', short: 'ANT-MAN', side: 'hero', role: 'SIZE SHIFTER', tier: 2, blurb: 'Pym Particles: shrinks to slip every hit, shrinks you, then goes Giant-Man.',
    build: 'normal', spd: 126, jump: 340, airJumps: 1, melee: 'fist',
    look: { head: 'mask', mask: '#9aa3b0', eyes: '#e0303a', glowEyes: '#ff3a3a', antenna: '#9aa3b0', mouthGrill: '#5a606a', torso: '#b3121d', torso2: '#1b1d24', emblem: 'core', emblemC: '#9aa3b0',
      ua: '#b3121d', fa: '#1b1d24', glove: '#1b1d24', belt: '#9aa3b0', thigh: '#b3121d', shin: '#1b1d24', boot: '#1b1d24' },
    spc: { name: 'SHRINK STRIKE', kind: 'dash', spd: 360, time: 0.32, dmg: 9, kb: [120, -300], stun: 24, cd: 1.6, tiny: true, trail: '#ff6a6a' },
    pow: { name: 'PYM DISC', kind: 'shot', anim: 'throw', pk: 'disc', spd: 340, dmg: 4, kb: [60, -40], stun: 12, life: 1.0, status: { shrink: 5 }, cd: 3.0, sfx: 'whiff' },
    ult: { name: 'GIANT-MAN', kind: 'buff', status: 'giant', time: 10 },
    quote: 'BIG WIN FOR THE LITTLE GUY.' },

  { id: 'thing', name: 'THE THING', short: 'THING', side: 'hero', role: 'ROCK-SKINNED BRAWLER', tier: 3, hpK: 1.15, defK: 0.85, blurb: 'Living rock: shrugs off blows that would flatten a tank and hits back harder.',
    build: 'big', spd: 104, jump: 325, airJumps: 1, melee: 'heavy', weight: 1.5,
    look: { head: 'rock', skin: '#e07b28', eye: '#3a7bd5', torso: '#e07b28', torso2: '#d0701f', pattern: 'rock', ua: '#e07b28', fa: '#e07b28', glove: '#e07b28', rock: true,
      belt: '#1b1d24', thigh: '#e07b28', shin: '#e07b28', boot: '#c66a20', briefs: '#2a5bd7' },
    spc: { name: 'BOULDER TOSS', kind: 'shot', anim: 'throw', pk: 'rock', spd: 230, vy: -230, grav: 650, dmg: 11, kb: [200, -150], stun: 22, life: 2.0, w: 11, h: 11, boom: 28, cd: 1.8, sfx: 'whiff' },
    pow: { name: 'CLOBBER CHARGE', kind: 'dash', spd: 280, time: 0.36, dmg: 12, kb: [300, -180], stun: 24, cd: 2.4, armor: true, trail: '#ffb36a' },
    ult: { name: 'IT\'S CLOBBERIN\' TIME!', kind: 'rush', hits: 6, dmg: 4, fin: 17, range: 140 },
    quote: 'NOBODY OUT-SLUGS THE ROCK.' },

  { id: 'torch', name: 'HUMAN TORCH', short: 'TORCH', side: 'hero', role: 'LIVING FLAME', tier: 3, hpK: 0.9, blurb: 'Plasma fireballs, flame dashes and a supernova hot enough to melt steel.',
    build: 'slim', spd: 130, jump: 345, airJumps: 3, fly: true, melee: 'fast',
    look: { head: 'flame', skin: '#ff9b2f', torso: '#ff8a1f', torso2: '#ff6a1f', pattern: 'flame', ua: '#ff8a1f', fa: '#ffb03a', glove: '#ffe066', belt: '#ff6a1f', thigh: '#ff7a1f', shin: '#ff9b2f', boot: '#ffcf3a', aura: 'flame', handGlow: '#ffb03a' },
    spc: { name: 'FIREBALL', kind: 'shot', anim: 'cast', pk: 'fire', spd: 350, dmg: 6, kb: [120, -60], stun: 14, life: 1.0, status: { burn: 2 }, cd: 0.7, sfx: 'fire' },
    pow: { name: 'FLAME DASH', kind: 'dash', spd: 400, time: 0.3, dmg: 8, kb: [220, -130], stun: 20, cd: 2.0, status: { burn: 2 }, trail: '#ff8a1f' },
    ult: { name: 'SUPERNOVA', kind: 'burst', r: 116, dmg: 22, kb: [300, -230], stun: 30, color: '#ffb03a', status: { burn: 3 } },
    quote: 'FLAME ON, LIGHTS OUT.' },

  { id: 'reed', name: 'MISTER FANTASTIC', short: 'REED', side: 'hero', role: 'ELASTIC GENIUS', tier: 2, hpK: 1.05, blurb: 'Stretches across the screen to land a punch, then makes a fist the size of a truck.',
    build: 'slim', spd: 118, jump: 340, airJumps: 1, melee: 'stretch',
    look: { head: 'face', skin: '#efc29a', hair: '#5a3a24', hairStyle: 'temples', torso: '#2a5bd7', torso2: '#2a5bd7', emblem: 'four', emblemC: '#2a5bd7', ua: '#2a5bd7', fa: '#2a5bd7', glove: '#1b1d24', belt: '#1b1d24', thigh: '#2a5bd7', shin: '#2a5bd7', boot: '#1b1d24' },
    spc: { name: 'STRETCH PUNCH', kind: 'shot', anim: 'cast', pk: 'fist', spd: 520, dmg: 8, kb: [220, -70], stun: 18, life: 0.2, ret: true, pierce: true, cd: 0.9, sfx: 'whiff' },
    pow: { name: 'SLINGSHOT', kind: 'dash', spd: 430, time: 0.3, dmg: 9, kb: [240, -160], stun: 22, cd: 1.9, trail: '#7aa0ff' },
    ult: { name: 'GIANT FIST', kind: 'strike', style: 'fist', target: 'all', dmg: 22, delay: 0.55, w: 34, kb: [120, -260], stun: 30 },
    quote: 'I RAN THE NUMBERS. YOU NEVER HAD A CHANCE.' },

  { id: 'sue', name: 'INVISIBLE WOMAN', short: 'SUE', side: 'hero', role: 'FORCE FIELDS', tier: 3, hpK: 0.95, blurb: 'Invisible force blasts, true invisibility and a prison no one breaks out of.',
    build: 'slim', spd: 120, jump: 340, airJumps: 1, melee: 'fast',
    look: { head: 'face', skin: '#f1c7a6', hair: '#f0d27a', hairStyle: 'long', torso: '#2a5bd7', torso2: '#2a5bd7', emblem: 'four', emblemC: '#2a5bd7', ua: '#2a5bd7', fa: '#2a5bd7', glove: '#1b1d24', belt: '#1b1d24', thigh: '#2a5bd7', shin: '#2a5bd7', boot: '#1b1d24', handGlow: '#9fe8ff' },
    spc: { name: 'FORCE BLAST', kind: 'shot', anim: 'cast', pk: 'force', spd: 350, dmg: 7, kb: [240, -90], stun: 18, life: 1.0, cd: 0.9, sfx: 'shoot' },
    pow: { name: 'VANISH', kind: 'buff', status: 'invis', time: 4, cd: 7 },
    ult: { name: 'FORCE PRISON', kind: 'freeze', style: 'bubble', time: 2.6, dmg: 20 },
    quote: 'YOU NEVER SAW THE WALL.' },

  { id: 'wolverine', name: 'WOLVERINE', short: 'LOGAN', side: 'hero', role: 'BERSERKER', tier: 2, hpK: 1.05, passive: 'regen', blurb: 'Adamantium claws and a healing factor that knits him back together mid-fight.',
    build: 'normal', spd: 134, jump: 345, airJumps: 1, melee: 'fast',
    look: { head: 'mask', mask: '#e8c22c', lowerFace: true, skin: '#efc29a', sideburns: '#2a2220', eyes: '#ffffff', fins: '#1b1d24', torso: '#e8c22c', torso2: '#e8c22c', sides: '#2448b8',
      ua: '#2448b8', fa: '#e8c22c', glove: '#2448b8', belt: '#c8202a', thigh: '#e8c22c', shin: '#e8c22c', boot: '#2448b8', weapon: 'claws', clawLen: 4.8 },
    spc: { name: 'BERSERKER LUNGE', kind: 'dash', spd: 390, time: 0.22, dmg: 9, kb: [200, -140], stun: 20, cd: 1.2, trail: '#e3e8ef' },
    pow: { name: 'TORNADO CLAW', kind: 'rise', vx: 60, vy: -340, dmg: 4, hits: 3, kb: [60, -260], stun: 18, cd: 1.6 },
    ult: { name: 'BERSERKER BARRAGE', kind: 'rush', hits: 10, dmg: 3, fin: 12, range: 170 },
    quote: 'I\'M THE BEST THERE IS. NEXT.' },

  { id: 'loki', name: 'LOKI', short: 'LOKI', side: 'hero', role: 'GOD OF MISCHIEF', tier: 3, hpK: 0.95, blurb: 'Daggers, illusions, and a lot more Lokis than you would like.',
    build: 'slim', spd: 124, jump: 335, airJumps: 1, melee: 'fast',
    look: { head: 'horns', skin: '#f1d0b6', hair: '#14141a', helmet: '#d8b23a', torso: '#1f6b3a', torso2: '#14141a', pattern: 'trim', trim: '#d8b23a', ua: '#1f6b3a', fa: '#14141a', glove: '#14141a',
      belt: '#d8b23a', thigh: '#14141a', shin: '#14141a', boot: '#1f4a2a', cape: '#1f6b3a', capeLen: 2, weapon: 'staff' },
    spc: { name: 'DAGGER FAN', kind: 'shot', anim: 'throw', pk: 'dagger', n: 3, spread: 12, spd: 400, dmg: 4, kb: [90, -40], stun: 12, life: 0.9, cd: 1.0, sfx: 'whiff' },
    pow: { name: 'ILLUSION', kind: 'summon', who: 'self', n: 1, life: 6, hpMul: 0.3, cd: 6, decoy: true },
    ult: { name: 'GOD OF MISCHIEF', kind: 'summon', who: 'self', n: 3, life: 9, hpMul: 0.4, decoy: true },
    quote: 'KNEEL. NO? WORTH A TRY.' },

  { id: 'shangchi', name: 'SHANG-CHI', short: 'SHANG', side: 'hero', role: 'MASTER OF KUNG FU', tier: 2, dmgK: 1.1, blurb: 'Flawless kung fu, and the Ten Rings humming around his arms.',
    build: 'normal', spd: 136, jump: 352, airJumps: 1, melee: 'fast',
    look: { head: 'face', skin: '#e8b98f', hair: '#16161c', hairStyle: 'short', torso: '#9a1c22', torso2: '#9a1c22', pattern: 'trim', trim: '#d8b23a', ua: '#9a1c22', fa: '#9a1c22', glove: '#e8b98f',
      belt: '#d8b23a', thigh: '#1b1d24', shin: '#1b1d24', boot: '#1b1d24', rings: '#d8b23a' },
    spc: { name: 'RING TOSS', kind: 'shot', anim: 'cast', pk: 'ring', n: 2, spread: 10, spd: 360, dmg: 5, kb: [110, -60], stun: 14, life: 1.0, cd: 0.85, sfx: 'magic' },
    pow: { name: 'RISING DRAGON', kind: 'rise', vx: 40, vy: -370, dmg: 10, kb: [80, -320], stun: 24, cd: 1.5 },
    ult: { name: 'TEN RINGS STORM', kind: 'storm', style: 'rings', n: 10, every: 0.1, dmg: 6, kb: [120, -120] },
    quote: 'BALANCE. THEN THE RINGS.' },

  { id: 'sentry', name: 'SENTRY', short: 'SENTRY', side: 'hero', role: 'THE GOLDEN GUARDIAN', tier: 5, hpK: 1.05, blurb: 'The power of a million exploding suns, and a darkness inside called the Void.',
    build: 'normal', spd: 132, jump: 350, airJumps: 2, fly: true, melee: 'heavy', weight: 1.2,
    look: { head: 'face', skin: '#f1c7a6', hair: '#f2d26a', hairStyle: 'swept', torso: '#e8b22c', torso2: '#e8b22c', yoke: '#1c2a5e', emblem: 'sun', emblemC: '#ffd84a',
      ua: '#e8b22c', fa: '#e8b22c', glove: '#1c2a5e', cuff: 0.42, belt: '#1c2a5e', thigh: '#e8b22c', shin: '#e8b22c', boot: '#1c2a5e', bootH: 0.36, cape: '#1c2a5e', capeLen: 3, capeIn: '#2e3f86', aura: 'sun', handGlow: '#ffe27a' },
    voidLook: { head: 'face', skin: '#2a2433', hair: '#07070c', hairStyle: 'swept', eye: '#ff2050', brow: '#000000', torso: '#121018', torso2: '#121018', yoke: '#050408',
      ua: '#121018', fa: '#121018', glove: '#050408', belt: '#050408', thigh: '#121018', shin: '#121018', boot: '#050408', cape: '#08070c', capeLen: 5, capeW: 9, glowEyes: '#ff2050', aura: 'void', handGlow: '#ff2050' },
    spc: { name: 'SOLAR BLAST', kind: 'shot', anim: 'cast', pk: 'solar', spd: 390, dmg: 9, kb: [200, -90], stun: 18, life: 1.1, w: 12, h: 12, cd: 0.8, sfx: 'shoot' },
    pow: { name: 'SUN DIVE', kind: 'dash', spd: 480, time: 0.28, dmg: 11, kb: [300, -160], stun: 24, cd: 2.2, armor: true, trail: '#ffd76a' },
    ult: { name: 'THE VOID', kind: 'freeze', style: 'void', time: 1.7, dmg: 28 },
    quote: 'THE SUN DOES NOT ASK PERMISSION.' },

  /* ---------------- villains ---------------- */
  { id: 'doom', name: 'DOCTOR DOOM', short: 'DOOM', side: 'villain', role: 'MONARCH OF LATVERIA', tier: 4, passive: 'field', blurb: 'Science and sorcery in equal measure, behind a force field and an army of Doombots.',
    build: 'normal', spd: 112, jump: 330, airJumps: 2, fly: true, melee: 'fist', weight: 1.2,
    look: { head: 'doom', hood: '#1f6b2f', mask: '#a8b0bb', eyes: '#14101c', glowEyes: '#5dff9a', torso: '#1f6b2f', torso2: '#1f6b2f', belt: '#6b4a2b', buckle: '#d8b23a', ua: '#8d949e', fa: '#a8b0bb', glove: '#a8b0bb',
      thigh: '#8d949e', shin: '#a8b0bb', boot: '#8d949e', cape: '#1a5a28', capeLen: 3, skirt: '#1f6b2f', skirtLen: 5, handGlow: '#3aff7a' },
    spc: { name: 'MYSTIC BLAST', kind: 'shot', anim: 'cast', pk: 'doombolt', spd: 330, dmg: 9, kb: [180, -80], stun: 18, life: 1.2, cd: 0.85, sfx: 'dark' },
    pow: { name: 'DOOMBOT DOUBLE', kind: 'summon', who: 'doombot', n: 1, life: 8, hpMul: 0.6, atkMul: 0.45, cd: 10 },
    ult: { name: 'WRATH OF DOOM', kind: 'storm', style: 'doom', n: 12, every: 0.1, dmg: 8, kb: [80, -220] },
    quote: 'DOOM DOES NOT LOSE. DOOM POSTPONES VICTORY.' },

  { id: 'thanos', name: 'THANOS', short: 'THANOS', side: 'villain', role: 'THE MAD TITAN', tier: 5, hpK: 1.1, blurb: 'Titan strength and the Infinity Gauntlet: Power, Space, and one terrible snap.',
    build: 'big', spd: 102, jump: 325, airJumps: 1, melee: 'heavy', weight: 1.6,
    look: { head: 'titan', skin: '#8a5ab8', torso: '#d8a53a', torso2: '#2a3260', pattern: 'armor', ua: '#2a3260', fa: '#d8a53a', glove: '#d8a53a', belt: '#2a3260', thigh: '#2a3260', shin: '#d8a53a', boot: '#b8892a', weapon: 'gauntlet' },
    spc: { name: 'POWER STONE', kind: 'shot', anim: 'cast', pk: 'power', spd: 310, dmg: 12, kb: [240, -120], stun: 22, life: 1.3, w: 11, h: 11, cd: 1.4, sfx: 'dark' },
    pow: { name: 'SPACE STONE', kind: 'teleport', color: '#4a8cff', dmg: 13, kb: [280, -180], stun: 24, cd: 2.6 },
    ult: { name: 'THE SNAP', kind: 'snap', pct: 0.45, dmg: 10 },
    quote: 'BALANCE, AS ALWAYS, IS MINE.' },

  { id: 'ultron', name: 'ULTRON', short: 'ULTRON', side: 'villain', role: 'ROGUE A.I.', tier: 3, hpK: 1.05, blurb: 'A vibranium killer robot with a drone swarm and a disintegrating death ray.',
    build: 'normal', spd: 115, jump: 330, airJumps: 2, fly: true, melee: 'fist',
    look: { head: 'robot', mask: '#b9c0cb', eyes: '#ff3030', glowEyes: '#ff3030', torso: '#b9c0cb', torso2: '#8d949e', pattern: 'armor', emblem: 'core', emblemC: '#ff3030', glowCore: true,
      ua: '#8d949e', fa: '#b9c0cb', glove: '#8d949e', belt: '#6b7280', thigh: '#8d949e', shin: '#b9c0cb', boot: '#8d949e', handGlow: '#ff4040' },
    spc: { name: 'ENCEPHALO RAY', kind: 'beam', anim: 'cast', dur: 0.45, dmg: 3, tick: 4, h: 6, len: 150, color: '#ff5a5a', kb: [70, -20], cd: 1.6 },
    pow: { name: 'DRONE SWARM', kind: 'summon', who: 'drone', n: 3, life: 12, hpMul: 1, cd: 9 },
    ult: { name: 'EXTINCTION PROTOCOL', kind: 'beam', dur: 1.8, dmg: 3, tick: 4, h: 18, color: '#ff3030', kb: [90, -30] },
    quote: 'THERE ARE NO STRINGS ON THIS ENDING.' },

  { id: 'magneto', name: 'MAGNETO', short: 'MAGNETO', side: 'villain', role: 'MASTER OF MAGNETISM', tier: 4, hpK: 0.95, blurb: 'Every gram of metal obeys him: shrapnel, girders, and the cars on the street.',
    build: 'normal', spd: 110, jump: 330, airJumps: 2, fly: true, melee: 'fist',
    look: { head: 'magneto', skin: '#efc8a8', helmet: '#b3121d', helmet2: '#6b2a8a', torso: '#b3121d', torso2: '#b3121d', ua: '#b3121d', fa: '#b3121d', glove: '#6b2a8a', belt: '#6b2a8a',
      thigh: '#b3121d', shin: '#b3121d', boot: '#6b2a8a', cape: '#6b2a8a', capeLen: 3, handGlow: '#c07bff' },
    spc: { name: 'METAL SHARDS', kind: 'shot', anim: 'cast', pk: 'shard', n: 3, spread: 14, spd: 360, dmg: 4, kb: [100, -40], stun: 12, life: 1.0, cd: 1.0, sfx: 'shoot' },
    pow: { name: 'MAGNETIC PULL', kind: 'pullall', r: 170, dmg: 5, cd: 3.0 },
    ult: { name: 'MAGNETIC STORM', kind: 'storm', style: 'debris', n: 16, every: 0.09, dmg: 8, kb: [100, -200] },
    quote: 'YOUR METAL ANSWERS TO ME.' },

  { id: 'kang', name: 'KANG', short: 'KANG', side: 'villain', role: 'THE CONQUEROR', tier: 3, dmgK: 1.05, blurb: 'Future tech that slows time, skips through it and calls in his variants.',
    build: 'normal', spd: 116, jump: 330, airJumps: 1, melee: 'fist',
    look: { head: 'kang', mask: '#3a6fd8', helmet: '#5a2a8a', fins: '#3fae5a', eyes: '#ffffff', torso: '#3fae5a', torso2: '#5a2a8a', yoke: '#5a2a8a', emblem: 'ring', emblemC: '#e8e8f0', ua: '#3fae5a', fa: '#3fae5a', glove: '#5a2a8a',
      belt: '#5a2a8a', thigh: '#3fae5a', shin: '#3fae5a', boot: '#5a2a8a', cape: '#2f8a48', capeLen: 2, handGlow: '#7aa0ff' },
    spc: { name: 'CHRONO BLAST', kind: 'shot', anim: 'cast', pk: 'chrono', spd: 340, dmg: 7, kb: [120, -60], stun: 16, life: 1.2, status: { slow: 2.5 }, cd: 1.0, sfx: 'magic' },
    pow: { name: 'TIME SKIP', kind: 'teleport', color: '#7aa0ff', dmg: 9, kb: [200, -150], stun: 22, cd: 2.4 },
    ult: { name: 'KANG DYNASTY', kind: 'summon', who: 'self', n: 2, life: 10, hpMul: 0.45 },
    quote: 'I HAVE WON THIS FIGHT A THOUSAND TIMES.' },

  { id: 'hela', name: 'HELA', short: 'HELA', side: 'villain', role: 'GODDESS OF DEATH', tier: 4, blurb: 'Asgard\'s firstborn: endless necroswords and the grasp of Hel itself.',
    build: 'slim', spd: 126, jump: 340, airJumps: 1, melee: 'fast',
    look: { head: 'hela', skin: '#d8d0c8', hair: '#121214', crown: '#1c2a20', torso: '#121214', torso2: '#1c2a20', pattern: 'trim', trim: '#3fbf6a', ua: '#121214', fa: '#1c2a20', glove: '#121214',
      belt: '#3fbf6a', thigh: '#121214', shin: '#121214', boot: '#1c2a20', cape: '#121214', capeLen: 4, weapon: 'sword' },
    spc: { name: 'NECROSWORD VOLLEY', kind: 'shot', anim: 'throw', pk: 'necro', n: 3, spread: 10, spd: 380, dmg: 5, kb: [100, -40], stun: 12, life: 1.0, cd: 1.1, sfx: 'whiff' },
    pow: { name: 'GRASP OF HEL', kind: 'strike', anim: 'power', style: 'spikes', target: 'nearest', dmg: 11, delay: 0.4, w: 24, kb: [60, -300], stun: 26, cd: 2.6, sfx: 'dark' },
    ult: { name: 'GODDESS OF DEATH', kind: 'storm', style: 'necro', n: 18, every: 0.07, dmg: 6, kb: [80, -120] },
    quote: 'ON YOUR KNEES. ALL OF YOU.' },

  /* ---------------- unlockable ---------------- */
  { id: 'ged', name: 'GOD EMPEROR DOOM', short: 'GOD DOOM', side: 'villain', role: 'LORD OF BATTLEWORLD', tier: 6, hpK: 1.15, blurb: 'Doom, wielding the stolen power of the Beyonders. Nothing in the multiverse is above him.', unlock: 'ged',
    build: 'big', spd: 118, jump: 335, airJumps: 3, fly: true, melee: 'heavy', weight: 1.8, passive: 'field',
    look: { head: 'doom', hood: '#ebe4cf', mask: '#e8c24a', eyes: '#9ff7ff', glowEyes: '#9ff7ff', crown: '#ffe27a', torso: '#ebe4cf', torso2: '#d3c9a9', pattern: 'robe', trim: '#e8c24a', belt: '#e8c24a',
      ua: '#ebe4cf', fa: '#d3c9a9', glove: '#e8c24a', thigh: '#d3c9a9', shin: '#d3c9a9', boot: '#e8c24a', cape: '#e2d9bd', capeLen: 4, capeW: 10, capeIn: '#b8862a', skirt: '#ebe4cf', skirtLen: 8, aura: 'gold', handGlow: '#9ff7ff' },
    spc: { name: 'BEYONDER BOLT', kind: 'shot', anim: 'cast', pk: 'cosmic', n: 5, spread: 9, spd: 390, dmg: 10, kb: [210, -100], stun: 20, life: 1.4, cd: 0.8, sfx: 'dark', homing: 1.2 },
    pow: { name: 'RESHAPE REALITY', kind: 'strike', anim: 'power', style: 'pillar', target: 'all', dmg: 14, delay: 0.45, w: 28, kb: [60, -300], stun: 28, cd: 2.6, sfx: 'thunder' },
    ult: { name: 'I AM GOD', kind: 'nova', dmg: 40 },
    quote: 'KNEEL BEFORE YOUR GOD.' },

  /* ---------------- minions ---------------- */
  { id: 'doombot', name: 'DOOMBOT', short: 'BOT', side: 'minion', role: 'ROBOT DOUBLE', tier: 2, hpK: 0.95, dmgK: 1.05, blurb: 'One of Doom\'s countless robot doubles, armed with his weapons and his arrogance.',
    build: 'normal', spd: 98, jump: 320, airJumps: 1, melee: 'fist',
    look: { head: 'doom', hood: '#2a4a32', mask: '#7d8794', eyes: '#ff3a3a', glowEyes: '#ff3a3a', torso: '#2a4a32', torso2: '#2a4a32', belt: '#4a3a2b', ua: '#6b7480', fa: '#7d8794', glove: '#7d8794', thigh: '#6b7480', shin: '#7d8794', boot: '#6b7480', skirt: '#2a4a32', skirtLen: 4 },
    spc: { name: 'EYE LASER', kind: 'shot', anim: 'cast', pk: 'laser', spd: 360, dmg: 6, kb: [90, -30], stun: 14, life: 1.0, cd: 1.7, sfx: 'shoot' },
    pow: { name: 'ROCKET BOOTS', kind: 'dash', spd: 330, time: 0.26, dmg: 9, kb: [220, -130], stun: 20, cd: 2.2, trail: '#ff8a3a', armor: true },
    ult: { name: 'SELF-DESTRUCT', kind: 'burst', r: 84, dmg: 24, kb: [320, -220], stun: 30, color: '#ff6a2a' },
    quote: 'DOOM... COMMANDS... IT.' },

  { id: 'drone', name: 'ULTRON DRONE', short: 'DRONE', side: 'minion', role: 'ROBOT', tier: 1, hpK: 0.45, dmgK: 0.8, blurb: 'A flying drone built in Ultron\'s image.',
    build: 'slim', spd: 104, jump: 330, airJumps: 2, fly: true, melee: 'fist',
    look: { head: 'robot', mask: '#8d949e', eyes: '#ff3030', glowEyes: '#ff3030', torso: '#8d949e', torso2: '#6b7280', pattern: 'armor', emblem: 'core', emblemC: '#ff3030', glowCore: true, ua: '#6b7280', fa: '#8d949e', glove: '#6b7280', belt: '#6b7280', thigh: '#6b7280', shin: '#8d949e', boot: '#6b7280' },
    spc: { name: 'LASER', kind: 'shot', anim: 'cast', pk: 'laser', spd: 320, dmg: 4, kb: [80, -30], stun: 12, life: 1.0, cd: 2.4, sfx: 'shoot' },
    pow: { name: 'AFTERBURNER', kind: 'dash', spd: 340, time: 0.24, dmg: 5, kb: [180, -140], stun: 16, cd: 2.2, trail: '#ff3030' },
    ult: { name: 'DRONE SWARM', kind: 'summon', who: 'drone', n: 3, life: 9, hpMul: 0.6 },
    quote: 'TARGET... NEUTRALIZED.' },

  { id: 'lwitch', name: 'LATVERIAN WITCH', short: 'COVEN', side: 'minion', role: 'DOOM\'S COVEN', tier: 2, hpK: 0.7, dmgK: 1.05, caster: true, blurb: 'A sorceress sworn to Doom: hurls witchfire and mends his legion.',
    build: 'slim', spd: 106, jump: 325, airJumps: 1, fly: true, melee: 'fast',
    look: { head: 'hood', hood: '#1d4a2a', skin: '#dcd6c8', eye: '#3aff7a', glowEyes: '#3aff7a', trim: '#d8b23a', torso: '#1d4a2a', torso2: '#163a20', pattern: 'robe', ua: '#1d4a2a', fa: '#163a20', glove: '#dcd6c8',
      belt: '#d8b23a', thigh: '#122e1a', shin: '#122e1a', boot: '#0e1a12', skirt: '#1d4a2a', skirtLen: 9, cape: '#123a1c', capeLen: 2, handGlow: '#3aff7a' },
    spc: { name: 'WITCHFIRE', kind: 'shot', anim: 'cast', pk: 'witchfire', n: 2, spread: 12, spd: 290, homing: 3, dmg: 7, kb: [120, -60], stun: 16, life: 1.7, cd: 1.4, sfx: 'magic' },
    pow: { name: 'DARK MENDING', kind: 'heal', r: 150, amt: 24, cd: 6.5 },
    ult: { name: 'COVEN CURSE', kind: 'strike', anim: 'power', style: 'curse', target: 'all', dmg: 14, delay: 0.65, w: 22, kb: [60, -270], stun: 26 },
    quote: 'BY DOOM\'S WILL.' },
];

const CHAR = {}, HEROES = [], VILLAINS = [];
/* work out a character's fighting numbers and add them to the lists (cast.js uses this too) */
function enlist(c) {
  const T = TIERS[c.tier];
  c.hpK = c.hpK || 1; c.dmgK = c.dmgK || 1; c.defK = c.defK || 1; c.weight = c.weight || 1;
  c.hp = Math.round(T.hp * c.hpK); c.dmg = T.dmg * c.dmgK; c.def = T.def * c.defK;
  for (const m of [c.spc, c.pow, c.ult]) if (m && m.stun !== undefined && m.st === undefined) m.st = m.stun;
  CHAR[c.id] = c;
  if (c.side === 'hero') HEROES.push(c.id); else if (c.side === 'villain' && !c.unlock) VILLAINS.push(c.id);
}
ROSTER.forEach(enlist);
/* stats for a fight: realistic (the character's own tier) or even (everyone on the powerhouse tier) */
function statsOf(def, even) {
  if (!even || def.side === 'minion') return { hp: def.hp, dmg: def.dmg, def: def.def };
  const T = TIERS[3];
  return { hp: Math.round(T.hp * (def.hpK > 1 ? 1.05 : def.hpK < 1 ? 0.95 : 1)), dmg: T.dmg, def: T.def };
}
const unlocked = id => !CHAR[id].unlock || !!(Store.get('unlocks', {})[CHAR[id].unlock]);
