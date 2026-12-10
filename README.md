# 8-Bit Sunday

A retro pixel-art American football game built on real pro football data: 2026 active rosters (1,649 players), real 2026 stats through week 13, 2025 stats, combine measurables and the real 2026 schedule. Every player gets 0-99 ratings derived from that data, and the ratings drive what happens on the field.

Pick any of the 32 teams and play a season: call plays and run the offense yourself, call the defense while the opponent's drive plays out, kick with a timing meter, and chase the playoffs.

## Play

Open the GitHub Pages site for this repository. The game is plain HTML, CSS and JavaScript with no build step.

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
