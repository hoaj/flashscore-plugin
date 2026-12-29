// From captures/match-show/2.flashscore.ninja-GET-2-x-feed-id.shape.json: a match's core (`dc_1_<id>`): start and
// end, status, sets won, the winner and the sections Flashscore has for it (`DX`: ST statistics, MH point by point,
// HH head-to-head, DR draw …). An unknown id answers 404, so `match show` calls it only once df_sur showed the match.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { single, withId } from "../lib/feed";
import { pace } from "../lib/pace";
import { finishedMatch } from "../lib/picks";
import listDayMatches from "./listDayMatches";

const digits = z.string().regex(/^\d+$/);

export default defineOperation({
  name: "GET /2/x/feed/dc_1_{matchId}",
  effect: "read",
  rest: { method: "GET", path: "/2/x/feed/:feed", query: () => (pace(), {}) },
  variables: z.object({ feed: z.string().regex(/^dc_1_[A-Za-z0-9]+$/) }),
  response: z.preprocess(
    single,
    z.object({
      DA: digits, // status group: 1 scheduled, 2 live, 3 finished
      DB: digits, // status detail, as AC in a list
      DC: digits, // start, unix seconds
      DD: z.string().optional(), // end, unix seconds
      DE: z.string().optional(), // home sets won
      DF: z.string().optional(), // away sets won
      AZ: z.string().optional(), // winner: 1 home, 2 away
      DX: z.string(), // sections, "ST,MH,HH,…" ("" when none)
    }),
  ),
  needs: { feed: { from: listDayMatches.name, pick: (r) => withId("dc_1_", finishedMatch(r)) } },
});
