# 8-Bit Sunday

A retro pixel-art American football game built on real pro football data: 2026 active rosters (1,649 players), real 2026 stats through week 13, 2025 stats, combine measurables and the real 2026 schedule. Every player gets 0-99 ratings derived from that data, and the ratings drive what happens on the field.

Pick any of the 32 teams and play a season: call plays and run the offense yourself, call the defense while the opponent's drive plays out, kick with a timing meter, and chase the playoffs.

## Adaptive difficulty

New seasons start on **Adaptive** (switch to Easy, Normal or Hard in Settings). The opposing coach keeps a scouting report on you and plays somewhere between Hard and Impossible:

- **It studies you.** Play calls by down and distance, favourite receivers, throw depth and side, how long you hold the ball, scrambles, jukes, 4th-down and two-point habits.
- **Its defense counters you.** It calls the coverage that has stopped your likely play, brackets your favourite target, sits deep or squats short to match your throws, creeps into the box when it expects a run, blitzes a QB who holds the ball, spies a scrambler, and stays square against your jukes. The more predictable you are, the more often it reads the play before the snap ("THEY READ IT!").
- **Its offense mirrors you.** It copies your run/pass mix for each situation, your deep-shot rate, and your 4th-down and two-point aggression, and leans against the defensive calls you like.
- **Its level mirrors your skill.** It starts at 50% (halfway from Hard to Impossible), climbs while you keep moving the chains, scoring and winning, and eases back toward Hard when you struggle. The play-call screen shows the current level and what the defense expects from you.

The scouting report is saved with your season. "Forget my habits" in Settings wipes it.

## Play

Play it in your browser at **https://bsiegei12.github.io/Eight-bit-Sunday-/** (GitHub Pages) or **https://eight-bit-sunday.netlify.app**. The game is plain HTML, CSS and JavaScript with no build step.

To run it from your own computer, serve the folder over HTTP (for example `python3 -m http.server`) and open `http://localhost:8000`. Opening `index.html` straight from disk won't load the player data.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Snap | Space or Enter | Tap the field |
| Move | Arrow keys or WASD | Drag |
| Throw | 1-5 (numbered receivers) | Drag to aim |
| Juke | Space, Shift or J | Double-tap or the juke button |
| Kick | Space or Enter in the green | Tap in the green |

## Data

Player data comes from the public [nflverse](https://github.com/nflverse) datasets. To refresh it:

```sh
sh tools/fetch_data.sh          # downloads the CSVs into ./raw
python3 tools/build_data.py raw data/league.json
```

The ratings are calculated from stats, combine results and snap share; they are not official ratings.

This is an unofficial fan game. It is not affiliated with or endorsed by the NFL, its teams or its players, and it uses no league or team logos.
