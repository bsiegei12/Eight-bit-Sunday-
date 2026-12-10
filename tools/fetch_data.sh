#!/usr/bin/env bash
# Downloads the public nflverse CSVs this game is built from into ./raw (or $1).
set -euo pipefail
DIR="${1:-$(dirname "$0")/../raw}"; mkdir -p "$DIR"; cd "$DIR"
R=https://github.com/nflverse/nflverse-data/releases/download
get(){ echo "fetching $2"; curl -fsSL --retry 3 -o "$2" "$1"; }
get $R/rosters/roster_2026.csv              roster_2026.csv
get $R/stats_player/stats_player_reg_2026.csv stats_player_reg_2026.csv
get $R/stats_player/stats_player_reg_2025.csv stats_player_reg_2025.csv
get $R/snap_counts/snap_counts_2026.csv     snap_counts_2026.csv
get $R/snap_counts/snap_counts_2025.csv     snap_counts_2025.csv
get $R/combine/combine.csv                  combine.csv
get https://raw.githubusercontent.com/nflverse/nflverse-pbp/master/teams_colors_logos.csv teams.csv
get https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv games.csv
