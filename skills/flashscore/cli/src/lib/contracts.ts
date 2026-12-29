// Zod schemas shared by the Contracts in operations/: what a feed parser (lib/feed.ts) gives, with the feed's raw
// keys, so a Drift path names the key that changed. Only the keys the commands read; required where a command
// cannot do without it, optional where another match may lack it.
import { z } from "zod";

const digits = z.string().regex(/^\d+$/);
const opt = z.string().optional();

/** A feed that answered `0`, nothing, or only its end (`A1`). */
export const empty = z.object({ empty: z.literal(true) });

/** One match in a list (a day, a player's results). */
export const matchRecord = z.object({
  AA: z.string().min(1), // id
  AD: digits, // start, unix seconds
  AB: digits, // status group: 1 scheduled, 2 live, 3 finished
  AC: digits, // status detail
  AO: opt, // end, unix seconds
  AE: opt, // home name
  AF: opt, // away name
  FH: opt, // home player 1
  FJ: opt, // home player 2 (doubles)
  FK: opt, // away player 1
  FL: opt, // away player 2 (doubles)
  PX: opt, // home participant id(s), "a/b" for doubles
  PY: opt, // away participant id(s)
  WU: opt, // home slug
  WV: opt, // away slug
  WM: opt, // home short name
  WN: opt, // away short name
  CA: opt, // home country id
  CB: opt, // away country id
  FU: opt, // home country
  FV: opt, // away country
  GA: opt, // home partner country id
  GB: opt, // away partner country id
  FW: opt, // home partner country
  FX: opt, // away partner country
  OA: opt, // home image(s)
  OB: opt, // away image(s)
  AG: opt, // home sets won
  AH: opt, // away sets won
  AS: opt, // winner: 1 home, 2 away
  ...Object.fromEntries(["BA", "BB", "BC", "BD", "BE", "BF", "BG", "BH", "BI", "BJ"].map((k) => [k, opt])), // set games
  ...Object.fromEntries(["DA", "DB", "DC", "DD", "DE", "DF", "DG", "DH", "DI", "DJ"].map((k) => [k, opt])), // tiebreaks
  WC: opt, // live: server, 1 home, 2 away
  WA: opt, // live: home game points
  WB: opt, // live: away game points
});

/** A tournament header in a list. */
export const tournamentHeader = z.object({
  ZA: z.string().min(1), // "ATP - SINGLES: Name (Country), surface"
  ZL: z.string().min(1), // "/tennis/<category>/<tournament>/"
  ZAF: opt, // category, "ATP - Singles"
  ZE: opt, // tournament id, "0" when none
  ZC: opt, // stage id
});

/** A list of matches grouped under their tournaments. */
export const matchList = z.discriminatedUnion("empty", [
  empty,
  z.object({
    empty: z.literal(false),
    SA: digits, // the sport
    groups: z.array(z.object({ header: tournamentHeader, matches: z.array(matchRecord) })),
  }),
]);
export type MatchList = z.output<typeof matchList>;
export type MatchRecord = z.output<typeof matchRecord>;
export type TournamentHeader = z.output<typeof tournamentHeader>;
