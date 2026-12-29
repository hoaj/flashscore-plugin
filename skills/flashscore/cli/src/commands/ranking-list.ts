import { z } from "zod";
import { defineCommand } from "../runtime/command";
import listRanking from "../operations/listRanking";
import { RANKINGS, type Ranking } from "../lib/tennis";
import { rankingOut, toRanking } from "../lib/details";

export default defineCommand({
  name: "ranking list",
  summary: "An ATP or WTA ranking (singles, doubles, race): rank, previous rank, player, country, points and tournaments played",
  args: z.object({
    ranking: z.enum(Object.keys(RANKINGS) as [Ranking, ...Ranking[]]).describe("atp, wta, atp-race, wta-race, atp-doubles, wta-doubles, atp-doubles-race or wta-doubles-race"),
    page: z.number().int().min(1).max(2).default(1).describe("1 for ranks 1-100, 2 for 101 and below"),
  }),
  uses: [listRanking],
  output: rankingOut,
  run: async ({ ranking, page }, { call }) => {
    const r = await call(listRanking, { feed: `ran_${RANKINGS[ranking]}_${page}` });
    return toRanking(ranking, page, r);
  },
});
