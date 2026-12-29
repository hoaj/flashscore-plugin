import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import getMatchSummary from "../operations/getMatchSummary";
import getMatchCore from "../operations/getMatchCore";
import getMatchStats from "../operations/getMatchStats";
import getMatchPoints from "../operations/getMatchPoints";
import { feedId } from "../lib/tennis";
import { matchShowOut, toMatchShow } from "../lib/details";

export default defineCommand({
  name: "match show",
  summary: "One match by id: status, sets with tiebreaks and durations, seeds, venue and city, the sections Flashscore has, and with flags its statistics and point by point",
  args: z.object({
    id: feedId.describe("the match id, as `match list` or `player results` list it (8 letters and digits)"),
    stats: z.boolean().default(false).describe("add the statistics (aces, serve, return, points, games) per set and for the match"),
    points: z.boolean().default(false).describe("add point by point: every game's server, winner, break and points, and tiebreak points"),
  }),
  uses: [getMatchSummary, getMatchCore, getMatchStats, getMatchPoints],
  output: matchShowOut,
  run: async ({ id, stats, points }, { call }) => {
    const summary = await call(getMatchSummary, { feed: `df_sur_1_${id}` });
    if (summary.empty) inputFailure("No match with that --id, or a scheduled match Flashscore has nothing for yet: take an id from `match list` or `player results`.");
    const core = await call(getMatchCore, { feed: `dc_1_${id}` });
    const sections = core.DX.split(",").filter(Boolean);
    const st = stats && sections.includes("ST") ? await call(getMatchStats, { feed: `df_st_1_${id}` }) : undefined;
    const mh = points && sections.includes("MH") ? await call(getMatchPoints, { feed: `df_mh_1_${id}` }) : undefined;
    return toMatchShow(id, summary, core, sections, stats ? st ?? null : undefined, points ? mh ?? null : undefined);
  },
});
