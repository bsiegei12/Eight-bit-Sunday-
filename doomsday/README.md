# Avengers Doomsday (8-bit fan game)

A retro pixel-art brawler. Team up with the Avengers, fight anyone against anyone, stop an incursion bomb on your own, or play as Doctor Doom and climb to godhood. Everything is drawn and composed in code: original pixel sprites for 26 characters, seven arenas, chiptune music and sound effects. It is plain HTML, CSS and JavaScript with no build step and no downloads.

## Modes

- **Hero Mode.** Six chapters of story. Pick a hero, fight waves of Doombots and Ultron Sentries with two AI Avengers at your side, then beat the chapter boss: Ultron, Magneto, Hela, Kang, Thanos and finally Doctor Doom, who has a second form. Clearing a chapter opens the next.
- **1 vs 1.** Anyone against anyone: every hero, villain and robot, plus God Emperor Doom once unlocked. Fight the CPU (easy, normal, hard or legend) or a friend on one keyboard or two gamepads. Best of 1, 3 or 5 rounds on any stage.
- **Incursion.** One hero against a cabal of villains. Another Earth is falling into ours: stand at the bomb and hold down to disable its three locks before the timer runs out. Villains standing on the bomb make it tick faster, every lock you disable sends out a shockwave and heals you, and once the bomb is safe you still have to finish the villains.
- **Doom Mode.** Play as Doctor Doom. Defeat Earth's heroes across four stages; every hero you beat fills your Godhood bar. Fill it, seize the power of the Beyonders and become **God Emperor Doom**, then crush the heroes' last stand on Battleworld. Winning unlocks God Emperor Doom in 1 vs 1 and Sandbox.
- **Sandbox.** Play as anyone on any stage and open the tools (Tab, or the pause menu) to spawn any character as an ally or enemy, set CPU levels or training dummies, swap who you play, turn on infinite health or power, change gravity and game speed, freeze the CPU, show hitboxes, switch stages or add a second player.

Leave the title screen alone for a while and a CPU vs CPU demo starts.

## Controls

| Action | One player | P1 (two players) | P2 (two players) | Gamepad |
| --- | --- | --- | --- | --- |
| Move | Arrows or A D | A D | Left, Right | Stick or D-pad |
| Jump (again in the air) | Up, W or Space | W | Up | A |
| Guard (hold) | Down or S | S | Down | LB or LT |
| Attack (tap for a combo) | J or Z | F | J or Numpad 1 | X |
| Special | K or X | G | K or Numpad 2 | Y |
| Power | L or C | H | L or Numpad 3 | B |
| Ultimate (full power bar) | I or V | R or T | I or Numpad 0 | RB or RT |
| Pause | Esc or P | Esc | Esc | Start |

Guard plus left or right rolls; down plus jump drops through a platform; flyers hold jump in the air to fly. The power bar fills as you deal and take damage. M turns the sound on and off.

On a phone or tablet, tap the screen once: a stick and buttons appear during fights, and the II button pauses.

## Play

Serve this folder over HTTP and open `index.html`, for example `python3 -m http.server` from the `doomsday` folder and then `http://localhost:8000`. Opening the file straight from disk also works. Once this folder is on the main branch it is also at `/doomsday/` on the same sites as 8-Bit Sunday.

Progress (chapters cleared, Doom Mode stages, the God Emperor unlock, best Incursion time) and settings are kept in the browser's local storage.

## Code

| File | What it does |
| --- | --- |
| `js/util.js` | Constants, helpers, saved data, the bitmap fonts |
| `js/audio.js` | Synthesized sound effects and the chiptune sequencer |
| `js/input.js` | Keyboard, gamepads, mouse and touch, as virtual pads |
| `js/sprites.js` | The procedural pixel-art character renderer and poses |
| `js/roster.js` | All 26 characters: stats, looks and moves |
| `js/stages.js` | The seven arenas and their platforms |
| `js/fx.js` | Particles, sparks, numbers and projectile drawing |
| `js/fighter.js` | Movement, physics, guarding, damage and knockouts |
| `js/moves.js` | Every kind of special, power and ultimate move |
| `js/ai.js` | CPU fighters, from training dummy to legend |
| `js/battle.js` | One fight: fighters, attacks, effects and banners |
| `js/hud.js` | Health and power bars, panels, boss bar |
| `js/modes.js` | The rules of each mode, the story chapters and Doom's conquest |
| `js/ui.js`, `js/scenes.js` | Menus, character and stage select, dialogue, pause, results, endings |
| `js/main.js` | Boot, the 60 Hz loop and crisp pixel scaling |

This is an unofficial fan game. It is not affiliated with or endorsed by Marvel or Disney. It uses no official logos, artwork, music or film dialogue; the characters belong to their owners.
