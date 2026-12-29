// From captures/match-show/2.flashscore.ninja-GET-2-x-feed-id.shape.json: a match's summary (`df_sur_1_<id>`):
// per-set games, tiebreaks and durations, the total duration, seeds and match info (venue, city). A scheduled match
// may hold only its TV records; an unknown id answers nothing but `A1`, which is how `match show` tells one.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { summary, withId } from "../lib/feed";
import { empty } from "../lib/contracts";
import { pace } from "../lib/pace";
import { finishedMatch } from "../lib/picks";
import listDayMatches from "./listDayMatches";

const opt = z.string().optional();
const keys = ["AC", "BA", "BB", "BC", "BD", "BE", "BF", "BG", "BH", "BI", "BJ", "DA", "DB", "DC", "DD", "DE", "DF", "DG", "DH", "DI", "DJ", "RB", "RC", "RD", "RE", "RF", "RG", "PSPH", "PSPA"];

export default defineOperation({
  name: "GET /2/x/feed/df_sur_1_{matchId}",
  effect: "read",
  rest: { method: "GET", path: "/2/x/feed/:feed", query: () => (pace(), {}) },
  variables: z.object({ feed: z.string().regex(/^df_sur_1_[A-Za-z0-9]+$/) }),
  response: z.preprocess(
    summary,
    z.discriminatedUnion("empty", [
      empty,
      z.object({
        empty: z.literal(false),
        ...Object.fromEntries(keys.map((k) => [k, opt])),
        info: z.array(z.object({ MIT: z.string().min(1), MIV: opt })),
      }),
    ]),
  ),
  needs: { feed: { from: listDayMatches.name, pick: (r) => withId("df_sur_1_", finishedMatch(r)) } },
});
