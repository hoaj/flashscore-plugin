import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import getMatchH2h from "../operations/getMatchH2h";
import { feedId } from "../lib/tennis";
import { h2hOut, toH2h } from "../lib/details";

export default defineCommand({
  name: "match h2h",
  summary: "The two sides' earlier matches against each other (all surfaces) for a match by id, also before it is played, with the wins of each",
  args: z.object({ id: feedId.describe("the match id, as `match list` or `player results` list it (8 letters and digits)") }),
  uses: [getMatchH2h],
  output: h2hOut,
  run: async ({ id }, { call }) => {
    const r = await call(getMatchH2h, { feed: `df_hh_1_${id}` });
    if (r.empty) inputFailure("No match with that --id: take an id from `match list` or `player results`.");
    return toH2h(id, r);
  },
});
