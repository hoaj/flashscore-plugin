# flashscore

Read Flashscore's public tennis scores: matches by day (scheduled, live, finished), match details with statistics and point by point, head-to-head, tournament draws, player results and ATP/WTA rankings.

A plugin for coding agents (Claude Code, Cursor, Codex, GitHub Copilot CLI). Each CLI skill in `skills/` wraps one site with a small compiled CLI that your agent runs for you. It notices when the site changes (Drift) and, once you agree, reports it here so it gets fixed.

**Maintainer:** [@hoaj](https://github.com/hoaj). Generated with [site-cli-creator](https://github.com/hoaj/site-cli-creator).

## What it reads

One CLI skill, `flashscore`, for tennis (built so another sport can be added as a `--sport` value later). It reads the feeds Flashscore's own pages read, at `global.flashscore.ninja/2/x/feed/<feed>`, with no sign-in:

| Command | Feed | Gives |
|---|---|---|
| `match list --day <-7..7>` | `f_2_<day>_0_en_1` | a UTC day's matches with their tournaments: status (scheduled, live, finished, cancelled, …) and the raw code, result type (retired, walkover), match type (singles, doubles, mixed), players with countries, sets with tiebreaks, the winner, the live game |
| `match show --id <id> [--stats] [--points]` | `df_sur_1_<id>`, `dc_1_<id>`, then `df_st_1_<id>` and `df_mh_1_<id>` only when asked and listed | one match: status, sets with tiebreaks and durations, total duration, seeds, venue and city, the sections Flashscore has; statistics per set; point by point with break, set and match points, and tiebreak points |
| `match h2h --id <id>` | `df_hh_1_<id>` | the two sides' earlier matches against each other (all surfaces), with each side's wins; also for a scheduled match |
| `tournament draw --tournament-id <id> --stage-id <id>` | `dr_<tournament>_<stage>` | the rounds, and each match's round, slots, players, seeds, sets and winner |
| `player results --id <id> [--page <n>] [--kind all\|singles\|doubles\|mixed]` | `pr_2_0_<id>_<page>_0_en_1[_s\|_d\|_m]` | a player's matches, newest first, about 40 a page, in `match list`'s shape |
| `ranking list --ranking <name> [--page 1\|2]` | `ran_<ranking id>_<page>` | ATP and WTA singles, doubles and race rankings: rank, previous rank, player, country, points, tournaments played |

How it works:

- **The sign.** Every feed call needs the header `x-fsign`. `site.ts`'s `bootstrap` reads it where the site keeps it: the tennis page names its core script (`static.flashscore.com/x/js/core_2_<build>.js`), which holds `"feed_sign"`. A rotated sign makes a feed answer 401: the CLI then runs `bootstrap` again and retries once. A page or script that no longer holds it is Drift of `bootstrap` (`flashscore:flashscore:bootstrap:html:feed_sign:no_match`).
- **The format.** The feeds answer text, not JSON: records split by `~`, fields by `¬`, each field `KEY÷value`. `cli/src/lib/feed.ts` parses each feed into an object with the raw keys, and each Contract (`z.preprocess(parser, schema)`) names the keys the commands read, so a changed key or separator is Drift with a Fingerprint that names it. A body that no longer splits into records is Drift at the root.
- **Ids a user gives.** An unknown id answers 404 on some feeds, which would read as Drift. So `match show` asks the summary first, which answers nothing but `A1` for an unknown id (an input error, exit 2), and `match h2h`, `tournament draw` and `player results` read their feed's own empty answer the same way.
- **Pacing.** The feeds are no official public API: every feed call starts at least 1 s after the previous one, across commands in one process (`cli/src/lib/pace.ts`). `match show` with both flags takes about 4 s.
- **Not covered:** odds (another host, and the bookmakers depend on the caller's country), live rankings and UTR (Flashscore has none), a player's profile (age, height: only the www page has it), past seasons and title holders (ids only the www pages give), the umpire (a person's name we need not carry), and the head-to-head "last matches" sections. Days are 7 back to 7 ahead, as Flashscore serves them.
- **Statistics** come from `df_st_1_<id>`, which answers, but which the current frontend no longer calls (it reads `2.ds.lsapp.eu` instead): when it is retired, `match show --stats` reports Drift, and the fix is a second CLI skill on that host.

### How it was built

From one unattended explore Capture (`captures/explore/`: the tennis page, a finished match with its statistics, point-by-point, head-to-head and draw tabs, a player's results, the ATP ranking and a draw page), split into one Capture per Task. The feeds answered text, so the Captures hold no body shape: the Contracts were written from the feeds' answers. The cards, accepted as designed:

```
Task 1: "a day's matches, scheduled, live and finished"
  command: match list [--day <-7..7>] [--sport tennis]
  output:  sport, day, date
           tournaments: [{id|null, stageId, name, title, category, categorySlug, tour, gender|null, matchType|null, country, surface|null, indoor, path|null, url|null}]
           matches: [{id, tournamentIndex, startUtc, endUtc|null, status, statusCode, resultType|null, matchType,
                      home/away: {name, shortName, id, playerIds[], players: [{name, country, countryId}], slug, image|null},
                      homeSets|null, awaySets|null, winner|null, sets: [{home, away, homeTiebreak|null, awayTiebreak|null}],
                      live: {set, server, homePoints, awayPoints}|null}]
  uses:    listDayMatches
  effect:  read

Task 2: "one match's details, statistics and point by point"
  command: match show --id <id> [--stats] [--points]
  output:  id, startUtc, endUtc|null, status, statusCode, winner|null, homeSets|null, awaySets|null, seeds: {home|null, away|null},
           sets: [{set, home, away, homeTiebreak|null, awayTiebreak|null, durationMinutes|null}], durationMinutes|null,
           venue|null, city|null, sections[],
           statistics: [{period, group, key, name, home, away, homeWon|null, homeTotal|null, awayWon|null, awayTotal|null}]|null (with --stats),
           pointByPoint: [{set, games: [{home, away, server, winner, break, points: [{score, breakPoint, setPoint, matchPoint}]}],
                           tiebreak: [{home, away, server, winner, miniBreak}]|null}]|null (with --points)
  uses:    getMatchSummary → getMatchCore → getMatchStats, getMatchPoints
  effect:  read

Task 3: "head-to-head of a match's two sides"
  command: match h2h --id <id>
  output:  id, homeId|null, awayId|null, homeWins|null, awayWins|null,
           matches: [{id, startUtc, tournament, surface, homeId, awayId, homeName, awayName, winner|null, score}]
  uses:    getMatchH2h
  effect:  read

Task 4: "a tournament's draw"
  command: tournament draw --tournament-id <id> --stage-id <id>
  output:  doubles, rounds: [{id, name}],
           matches: [{id|null, roundId, round|null, startUtc|null, homeSlot, awaySlot, home|null, away|null: {name, id, countries[]},
                      homeSeed|null, awaySeed|null, homeSets|null, awaySets|null, winner|null, statusCode|null}]
  uses:    getTournamentDraw
  effect:  read

Task 5: "a player's results"
  command: player results --id <id> [--page <n>] [--kind all|singles|doubles|mixed] [--sport tennis]
  output:  sport, playerId, page, tournaments: [as Task 1], matches: [as Task 1]
  uses:    listPlayerResults
  effect:  read

Task 6: "an ATP or WTA ranking"
  command: ranking list --ranking <atp|wta|atp-race|wta-race|atp-doubles|wta-doubles|atp-doubles-race|wta-doubles-race> [--page 1|2]
  output:  ranking, page, title|null, date|null,
           rows: [{rank, previousRank|null, playerId, name, countryId|null, country|null, points|null, tournamentsPlayed|null, path|null, url|null}]
  uses:    listRanking
  effect:  read
```

Dropped from the Capture: `mc_1`, `cmc_1`, `r_2_1`, `nl_*` (live-update and menu feeds), the odds and statistics GraphQL on `*.ds.lsapp.eu` (another host), and the WebSockets on `*.fsdatacentre.com` (live pushes; the feeds carry the same data about a minute later).

## Requirements

- `curl`, which macOS, Linux and Git Bash on Windows already have. The CLI binaries download over HTTPS from this repo's public releases, with no GitHub account.
- [GitHub CLI](https://cli.github.com), logged in (`gh auth login`), only to report a problem with the Feedback skill, or to install from [`hoaj/flashscore-plugin`](https://github.com/hoaj/flashscore-plugin) if it is private (then you also need read access).
- [Google Chrome](https://www.google.com/chrome/), for CLI skills that sign in to a site, have write commands, or send requests from or read the site's pages in Chrome. The skill tells you when it needs it.
- macOS (Apple silicon or Intel), Linux (x64 or arm64) or Windows x64. On Windows the install step runs in Git Bash.

## Install

This repo is its own plugin marketplace, named `flashscore`: add the marketplace, then install the plugin from it.

### Claude Code

```
/plugin marketplace add hoaj/flashscore-plugin
/plugin install flashscore@flashscore
```

### Cursor

Settings → Plugins → Add marketplace → `hoaj/flashscore-plugin`, then install **flashscore**.

### Codex

```
codex plugin marketplace add hoaj/flashscore-plugin
codex plugin install flashscore
```

### GitHub Copilot CLI

```
copilot plugin marketplace add hoaj/flashscore-plugin
copilot plugin install flashscore@flashscore
```

There is no setup step. The first time your agent uses a CLI skill, it runs that skill's `install.sh`, which downloads the binary matching the skill's version into the skill's `bin/` folder. Skills that need a login open Chrome once for you to sign in.

### Any MCP client (Claude Desktop, Cursor, …)

Every CLI skill's binary is also an MCP server: `skills/<skill>/bin/<skill> mcp` serves the same Tasks as tools over stdio, with the same login, Drift checks and dry runs for writes. Clone this repo, get the binary once with `bash skills/<skill>/install.sh`, then add it to your client:

```json
{ "mcpServers": { "<skill>": { "command": "/path/to/flashscore/skills/<skill>/bin/<skill>", "args": ["mcp"] } } }
```

Claude Code: `claude mcp add <skill> -- /path/to/flashscore/skills/<skill>/bin/<skill> mcp` (the plugin above is the better fit there: it also brings the skills' guidance). Your session stays on your machine, in the same state dir the CLI uses.

### Remote mode (claude.ai and the phone)

To use a CLI skill from claude.ai or your phone, it has to run on a server you control. Ask your agent to deploy it: the `flashscore-deploy` skill walks through Railway, one server per CLI skill. You choose an Owner password that signs your clients in (the skill can generate one), give the server your Session on its Setup page (`/setup`), and add the server's `/mcp` address as a custom connector. It is for your own account only. A connector added in claude.ai also shows up in Claude Code; if you run the CLI skill's local `mcp` there too, turn the claude.ai one off with `/mcp`, or all claude.ai connectors with `"disableClaudeAiConnectors": true` in `~/.claude/settings.json`.

## Update

Update the plugin in your agent's plugin manager (Claude Code: `/plugin update flashscore`). A new version lands in a new folder, so the agent downloads the matching binary on first use. Right after a release, the binary can take a few minutes to build; `install.sh` says so when it is not there yet.

## Report a problem

Ask your agent to "report this". The `flashscore-feedback` skill drafts a GitHub issue on `hoaj/flashscore-plugin` from the CLI's error output (shapes and type names, never your data), shows it to you, and files it only when you say yes. It also files requests for things the plugin cannot do yet.

To check whether the site changed or the problem is on your side, ask your agent to run the skill's `check` command.

## Maintaining

Changes are made with the site-cli-creator generator (`add-skill`, `add-task`, `fix`). Every change to what is released bumps the version (`bun run bump <patch|minor|major>`); merging it to `main` builds and publishes the release.

### Daily drift check

`.github/workflows/drift-check.yml` runs every CLI skill's read-only `check` against its site each morning (and on demand: `gh workflow run drift-check.yml`), with the released binary. Drift opens an issue titled with its Fingerprint and labelled `drift`, the same issue a user's report would file, for `fix`; a failing check opens a `bug`, and an expired CI session a `ci-session` issue.

Every CLI skill is in it unless its `site.ts` says `dailyCheck: false` (the answer you gave when it was added; change it there and bump to change it). A skill with a login is checked only with a CI session stored as the secret `SESSION_<PLUGIN>_<SKILL>` (upper case, `-` as `_`), which `drift-check.yml` passes to the check by name (`add-skill` writes the line; a login skill without one turns the run red); until then it is skipped with a notice. Make it with a sign-in of its own, never a copy of your own `session.json` (the two would share a refresh token, and whichever renews first spends the other's):

```sh
(cd skills/<skill> && export SITE_CLI_HOME="$(mktemp -d)" && bin/<skill> login && gh secret set SESSION_<PLUGIN>_<SKILL> --repo hoaj/flashscore-plugin < "$SITE_CLI_HOME/session.json"; rm -rf "$SITE_CLI_HOME")
```

A site whose sign-in lasts only hours, or that rotates its refresh token on every renewal, needs this again when the check opens a `ci-session` issue.

A CI login with several accounts is checked for the one in the secret `ACCOUNT_<PLUGIN>_<SKILL>` (an id as `--account` takes it); without it, `check` stops at the account choice and the run opens a `check: … (input)` issue.

A site that shows signed-out visitors its sign-in page now and then (`signInWall` in `site.ts`) is only in the run's summary on such a day; when the check has seen that page on every run for a day, it opens a `check: … (sign-in-wall)` issue: the site may now want a sign-in for that content. A site whose Imunify360 refuses the runner's address is handled the same way, but opens its `check: … (blocked)` issue only after three days.

A run that could not check a skill at all (no released binary to install, a crash) is red, so GitHub tells you. GitHub turns a scheduled workflow off after 60 days with no activity in the repo; turn it back on with `gh workflow enable drift-check.yml --repo hoaj/flashscore-plugin`.
