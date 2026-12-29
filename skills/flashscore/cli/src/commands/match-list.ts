import { z } from "zod";
import { defineCommand } from "../runtime/command";
import listDayMatches from "../operations/listDayMatches";
import { listOut, SPORTS, sportArg, toList } from "../lib/tennis";

export default defineCommand({
  name: "match list",
  summary: "One UTC day's matches (7 days back to 7 ahead): scheduled, live and finished, with tournament, players, sets with tiebreaks, status and the live game",
  args: z.object({
    day: z.number().int().min(-7).max(7).default(0).describe("the UTC day, relative to today: -7 (a week ago) to 7; 0 is today"),
    sport: sportArg,
  }),
  uses: [listDayMatches],
  output: z.object({ sport: z.string().min(1), day: z.number(), date: z.string().min(1), ...listOut }),
  run: async ({ day, sport }, { call }) => {
    const r = await call(listDayMatches, { feed: `f_${SPORTS[sport]}_${day}_0_en_1` });
    const date = new Date(Date.now() + day * 86_400_000).toISOString().slice(0, 10);
    return { sport, day, date, ...toList(r) };
  },
});
