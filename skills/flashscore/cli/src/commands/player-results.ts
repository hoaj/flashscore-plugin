import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import listPlayerResults from "../operations/listPlayerResults";
import { feedId, listOut, SPORTS, sportArg, toList } from "../lib/tennis";

const KINDS = { all: "", singles: "_s", doubles: "_d", mixed: "_m" } as const;

export default defineCommand({
  name: "player results",
  summary: "A player's matches, newest first, about 40 a page, in the shape of `match list`; pages go back years",
  args: z.object({
    id: feedId.describe("the player id: one of `playerIds` in `match list`, or the last part of a flashscore.com/player/<name>/<id>/ link"),
    page: z.number().int().min(0).max(50).default(0).describe("0 for the newest; each page goes further back (pages overlap a little)"),
    kind: z.enum(["all", "singles", "doubles", "mixed"]).default("all").describe("which matches: all, singles, doubles or mixed"),
    sport: sportArg,
  }),
  uses: [listPlayerResults],
  output: z.object({ sport: z.string().min(1), playerId: z.string().min(1), page: z.number(), ...listOut }),
  run: async ({ id, page, kind, sport }, { call }) => {
    const r = await call(listPlayerResults, { feed: `pr_${SPORTS[sport]}_0_${id}_${page}_0_en_1${KINDS[kind]}` });
    if (r.empty && page === 0 && kind === "all") inputFailure("No player with that --id: take one from `playerIds` in `match list`, or from a flashscore.com/player/ link.");
    return { sport, playerId: id, page, ...toList(r) };
  },
});
