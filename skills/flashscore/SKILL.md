---
name: flashscore
description: "Use when the user asks for tennis scores or stats from Flashscore (flashscore.com): a UTC day's matches from 7 days back to 7 ahead (scheduled, live, finished) with tournament, players and sets with tiebreaks; one match's status, set durations, seeds, venue, statistics and point by point; head-to-head before or after a match; a tournament's draw with rounds and seeds; a player's results going back years; ATP and WTA rankings (singles, doubles, race). Read only."
---
<!-- version: 0.1.1 -->

# flashscore

- `bin/flashscore` (`bin/flashscore.exe` on Windows) in this skill's folder is a CLI for https://global.flashscore.ninja; below, `flashscore` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `flashscore-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `flashscore match h2h` | `--id <id>` the match id, as `match list` or `player results` list it (8 letters and digits) | The two sides' earlier matches against each other (all surfaces) for a match by id, also before it is played, with the wins of each |
| `flashscore match list` | `[--day <n>]` the UTC day, relative to today: -7 (a week ago) to 7; 0 is today<br>`[--sport <tennis>]` the sport; only tennis so far | One UTC day's matches (7 days back to 7 ahead): scheduled, live and finished, with tournament, players, sets with tiebreaks, status and the live game |
| `flashscore match show` | `--id <id>` the match id, as `match list` or `player results` list it (8 letters and digits)<br>`[--stats]` add the statistics (aces, serve, return, points, games) per set and for the match<br>`[--points]` add point by point: every game's server, winner, break and points, and tiebreak points | One match by id: status, sets with tiebreaks and durations, seeds, venue and city, the sections Flashscore has, and with flags its statistics and point by point |
| `flashscore player results` | `--id <id>` the player id: one of `playerIds` in `match list`, or the last part of a flashscore.com/player/<name>/<id>/ link<br>`[--page <n>]` 0 for the newest; each page goes further back (pages overlap a little)<br>`[--kind <all\|singles\|doubles\|mixed>]` which matches: all, singles, doubles or mixed<br>`[--sport <tennis>]` the sport; only tennis so far | A player's matches, newest first, about 40 a page, in the shape of `match list`; pages go back years |
| `flashscore ranking list` | `--ranking <atp\|wta\|atp-race\|wta-race\|atp-doubles\|wta-doubles\|atp-doubles-race\|wta-doubles-race>` atp, wta, atp-race, wta-race, atp-doubles, wta-doubles, atp-doubles-race or wta-doubles-race<br>`[--page <n>]` 1 for ranks 1-100, 2 for 101 and below | An ATP or WTA ranking (singles, doubles, race): rank, previous rank, player, country, points and tournaments played |
| `flashscore tournament draw` | `--tournament-id <tournament-id>` the tournament id: `id` of a tournament in `match list`<br>`--stage-id <stage-id>` the stage id: `stageId` of the same tournament | A tournament's draw: its rounds, and each match's round, slots, players, seeds, sets, winner and status |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor` and `version`. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/flashscore` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `flashscore-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `flashscore help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `flashscore-feedback`, passing the envelope. File only on a yes |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `flashscore-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `flashscore-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `flashscore check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Odds and bookmakers, live rankings, UTR, a player's profile (age, height, plays), and the umpire: the CLI does not read them.
- Days more than 7 back or ahead: use `player results` for older matches, or `tournament draw` for a tournament's whole draw.
- Other sports than tennis (so far).
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Flashscore accounts, favourites and anything sent to the site are the user's own. The CLI never sends `POST /*`; the user does it on the site.
- Flashscore accounts, favourites and anything sent to the site are the user's own. The CLI never sends `PUT /*`; the user does it on the site.
- Flashscore accounts, favourites and anything sent to the site are the user's own. The CLI never sends `PATCH /*`; the user does it on the site.
- Flashscore accounts, favourites and anything sent to the site are the user's own. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
