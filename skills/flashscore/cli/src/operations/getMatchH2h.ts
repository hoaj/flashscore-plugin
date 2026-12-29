// From captures/match-h2h/2.flashscore.ninja-GET-2-x-feed-id.shape.json: head-to-head (`df_hh_1_<id>`): tabs per
// surface (`KA`), each with sections (`KB`: each side's last matches, then their matches against each other) and
// rows (`KC` start, `KP` match id, `KD` surface, `KF` tournament, `KJ`/`KK` names with `*` on the winner, `UQ`/`UO`
// their ids, `KL` sets). Also for a scheduled match; an unknown id answers nothing but `A1`.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { headToHead, withId } from "../lib/feed";
import { empty } from "../lib/contracts";
import { pace } from "../lib/pace";
import { scheduledMatch } from "../lib/picks";
import listDayMatches from "./listDayMatches";

const opt = z.string().optional();
const row = z.object({ KC: z.string().regex(/^\d+$/), KP: z.string().min(1), KD: opt, KF: opt, KJ: z.string(), KK: z.string(), UQ: opt, UO: opt, KL: opt });

export default defineOperation({
  name: "GET /2/x/feed/df_hh_1_{matchId}",
  effect: "read",
  rest: { method: "GET", path: "/2/x/feed/:feed", query: () => (pace(), {}) },
  variables: z.object({ feed: z.string().regex(/^df_hh_1_[A-Za-z0-9]+$/) }),
  response: z.preprocess(
    headToHead,
    z.discriminatedUnion("empty", [
      empty,
      z.object({
        empty: z.literal(false),
        SA: z.string().regex(/^\d+$/),
        tabs: z.array(z.object({ KA: z.string().min(1), items: z.array(z.object({ KB: z.string().min(1), items: z.array(row) })) })).min(1),
      }),
    ]),
  ),
  needs: { feed: { from: listDayMatches.name, pick: (r) => withId("df_hh_1_", scheduledMatch(r)) } },
});
