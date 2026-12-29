// From captures/match-show/2.flashscore.ninja-GET-2-x-feed-id.shape.json: a match's point by point
// (`df_mh_1_<id>`): sets (`HA`), sections (`HB`: the games, then a tiebreak) and rows (`HC`/`HE` the score after the
// game or tiebreak point, `HG` server, `HH` lost serve, `HK` winner, `HL` the game's points). A match without it
// answers nothing.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { points, withId } from "../lib/feed";
import { empty } from "../lib/contracts";
import { pace } from "../lib/pace";
import { finishedMatch } from "../lib/picks";
import listDayMatches from "./listDayMatches";

const opt = z.string().optional();
const row = z.object({ HC: z.string().regex(/^\d+$/), HE: z.string().regex(/^\d+$/), HD: opt, HF: opt, HG: opt, HH: opt, HK: opt, HL: opt });

export default defineOperation({
  name: "GET /2/x/feed/df_mh_1_{matchId}",
  effect: "read",
  rest: { method: "GET", path: "/2/x/feed/:feed", query: () => (pace(), {}) },
  variables: z.object({ feed: z.string().regex(/^df_mh_1_[A-Za-z0-9]+$/) }),
  response: z.preprocess(
    points,
    z.discriminatedUnion("empty", [
      empty,
      z.object({
        empty: z.literal(false),
        sets: z.array(z.object({ HA: z.string().min(1), items: z.array(z.object({ HB: z.string().min(1), items: z.array(row) })).min(1) })).min(1),
      }),
    ]),
  ),
  needs: { feed: { from: listDayMatches.name, pick: (r) => withId("df_mh_1_", finishedMatch(r)) } },
});
