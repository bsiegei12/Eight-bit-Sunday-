# 8-Bit Sunday

A retro pixel-art American football game built on real pro football data: 2026 active rosters (1,649 players), real 2026 stats through week 13, 2025 stats, combine measurables and the real 2026 schedule. Every player gets 0-99 ratings derived from that data, and the ratings drive what happens on the field.

## Modes

- **Season.** Pick any of the 32 teams, call plays and run the offense yourself, play defense on the field (or call the scheme and sim the drive), kick with a timing meter, and chase the playoffs and the Big Game.
- **Career.** Create your own player (position, playstyle, name, number, college), get drafted, and build him from rookie to legend over as many seasons as you like.
- **2 players.** Two people, one device. Whoever has the ball runs the offense; the defense picks its call in secret first.

## Players, X-Factors and abilities

- **Playstyles and perks.** Every player has a playstyle and perks that come from his ratings and stats, such as Track Star and Breakaway for the fastest backs and receivers.
- **X-Factors.** Every player rated 80 or higher has one from his playstyle. After a few big plays he catches fire: a flame over his helmet, +15 to his key ratings and his X-Factor turns on for 6 snaps, or until a bad play cools him off.
- **Upgrades.** Players earn XP and skill points every game; spend them in the Upgrades tab.
- **Trades.** Trade with any team during the regular season.
- **Player editor.** Change any player's ratings, playstyle, perks and X-Factor with the Edit button in Roster or Players.

## Difficulty

New seasons and careers start on **Adaptive**. Settings also has Easy, Normal, Hard and Impossible.

**Impossible:** faster, sharper defenders, near-perfect CPU passing, every CPU X-Factor player permanently on fire, a faster kick meter, and a top gear when you lead. You will almost never win.

**Adaptive:** the opposing coach keeps a scouting report on you and plays between Hard and Impossible.

- **It studies you.** Play calls by down and distance, favourite receivers, throw depth and side, how long you hold the ball, scrambles, jukes, 4th-down and two-point habits, and the defensive calls you like.
- **Its defense counters you.** It calls the coverage that has stopped your likely play, brackets your favourite target, sits deep or squats short to match your throws, creeps into the box when it expects a run, blitzes a QB who holds the ball, spies a scrambler, and stays square against your jukes. The more predictable you are, the more often it reads the play before the snap ("THEY READ IT!").
- **Its offense mirrors you.** When you play defense, it copies your run/pass mix for each situation, your deep-shot rate, and your 4th-down and two-point aggression, and attacks the defensive calls you lean on.
- **Its level mirrors your skill.** It starts at 50%, climbs while you keep moving the chains, scoring and winning, and eases back toward Hard when you struggle. As it climbs, its players, kick meter, trade demands and X-Factor fires move toward Impossible; at 100% it is Impossible. The play-call screens show the current level and what the defense expects from you.

The scouting report carries over from game to game and season to season; "Forget my habits" in Settings wipes it. 2-player games are always on Normal.

## Also in this repo: Avengers Doomsday

[`doomsday/`](doomsday/) holds a separate HD comic-style fan brawler with 41 characters (29 from Marvel, 12 original) in realistic power tiers, glowing effects and cinematic ultimates: Hero Mode, 1 vs 1, Incursion, Doom Mode (lead Doom's Latverian witches and Doombots and become God Emperor Doom), Sandbox and The Hollow Court, an original seven-night survival mode. See [doomsday/README.md](doomsday/README.md).

## Play

Play it in your browser at **https://bsiegei12.github.io/Eight-bit-Sunday-/** (GitHub Pages) or **https://eight-bit-sunday.netlify.app**. The game is plain HTML, CSS and JavaScript with no build step.

To run it from your own computer, serve the folder over HTTP (for example `python3 -m http.server`) and open `http://localhost:8000`. Opening `index.html` straight from disk won't load the player data.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Call a play | 1-0 | Tap the play |
| Snap | Space or Enter | Tap the field |
| Move | Arrow keys or WASD | Drag |
| Throw | 1-5 (numbered receivers) | Tap a receiver, or tap open grass |
| Juke | Space, Shift or J | Double-tap or the juke button |
| Kick | Space or Enter in the green | Tap in the green |
| Defense: switch defender | Q | Tap the defender |
| Defense: dive or shed a block | Space | Double-tap |

In 2-player games, Player 1 uses W A S D, Space and Q and throws with 1-5; Player 2 uses the arrows, Enter and the period key and throws with 6-0.

## Data

Player data comes from the public [nflverse](https://github.com/nflverse) datasets. To refresh it:

```sh
sh tools/fetch_data.sh          # downloads the CSVs into ./raw
python3 tools/build_data.py raw data/league.json
```

The ratings are calculated from stats, combine results and snap share; they are not official ratings.

This is an unofficial fan game. It is not affiliated with or endorsed by the NFL, its teams or its players, and it uses no league or team logos.
