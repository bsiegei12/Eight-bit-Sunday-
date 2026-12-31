# Sunday Eleven

A 3D eleven-a-side soccer game that runs in the browser. Everything in it is original: 24 fictional clubs, 576
invented players, kits, crests, stadiums, sponsors, animation and sound. The only third-party code is
[three.js](https://threejs.org) (MIT), kept in `vendor/`.

This is the first playable version. It has one mode, **Kick Off**. Careers and tournaments are not built yet and are not
shown in the menu.

## Run it

It needs no build step and no install, only a web server (browsers do not load ES modules from `file://`).

```
cd soccer
python3 -m http.server 8000
```

Then open <http://localhost:8000>. When the repository is hosted (GitHub Pages, Netlify), the game is at `/soccer/`.

You need a browser with WebGL 2: any current Chrome, Edge, Firefox or Safari.

Tests need Node 20 or newer: `npm test`.

## Controls

| | Keyboard | Xbox | PlayStation |
|---|---|---|---|
| Move | WASD or arrows | Left stick | Left stick |
| Pass / contain | J | A | Cross |
| Shoot / tackle | K | B | Circle |
| Lob, cross / slide | L | X | Square |
| Through ball / keeper rush | I | Y | Triangle |
| Sprint | Shift | RT | R2 |
| Shield, slow dribble / jockey | Space | LT | L2 |
| Finesse / team-mate press | E | RB | R1 |
| Send a runner / switch player | Q | LB | L1 |
| Skill move | F + direction | Right stick | Right stick |
| Camera, pause | C, Esc | View, Menu | Create, Options |

Hold a kick button for power and let go to strike. With a mouse, left click passes, right click shoots and middle click
plays a through ball, all toward the cursor. On a phone or tablet a floating stick and buttons appear. Keys and gamepad
buttons can be changed under **Controls**, which also has a "How to play" page.

## Where things are

```
index.html, css/      page and styles
js/main.js            boot, fixed-step loop, screen flow, and the director (intros, celebrations, replays)
js/core/              maths, seeded random numbers, saved settings
js/data/              clubs, players, names, kits, formations
js/sim/               the match itself. No rendering, runs in Node
  match.js            referee: phases, clock, restarts, offside, fouls, cards, goals, substitutions
  ball.js             flight, spin, bounce, roll, posts, net
  player.js           movement, momentum, stamina, actions
  possession.js       dribbling, first touch, tackles, physical contact, skill moves
  kicks.js            passes, shots, crosses, expected goals
  keeper.js           goalkeeper positioning, saves, claims, distribution
  teamai.js           shape, pressing, marking, runs, match management
  playerai.js         decisions on and off the ball
  controller.js       turns a human's input into play
js/render/            three.js: players and animation, kits, pitch, stadiums, cameras, replays
js/input/ js/audio/ js/ui/   devices and rebinding, synthesised sound, menus and HUD
tests/                automated tests
```

The simulation steps 60 times a second whatever the frame rate, and the same seed always gives the same match. The view
only reads its state and its event list, so rules and AI can be tested without a browser.

## How the match is calibrated

Averages over 48 matches of two four-minute halves, computer against computer at Professional: 10.6 shots, 2.3 goals,
3.6 saves, 221 passes at 75 percent, 1.8 corners and 1.8 fouls. Corners and fouls are lower than in real football, even
allowing for the short match. `passChance` in `playerai.js` is a curve fitted to
measured pass outcomes; refit it if pass speeds or interception reach change.
