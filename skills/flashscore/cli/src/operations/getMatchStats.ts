// A match's statistics (`df_st_1_<id>`): periods (`SE`: Match, Set 1 …), groups (`SF`: Service, Return …) and rows
// (`SG` name, `SH` home, `SI` away). The current frontend reads statistics from another host (2.ds.lsapp.eu), so the
// Capture holds no answer of this feed: this Contract was written from answers fetched by hand (see the README).
// A match with no statistics answers nothing.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { statistics, withId } from "../lib/feed";
import { empty } from "../lib/contracts";
import { pace } from "../lib/pace";
import { finishedMatch } from "../lib/picks";
import listDayMatches from "./listDayMatches";

const row = z.object({ SG: z.string().min(1), SH: z.string().optional(), SI: z.string().optional() });

export default defineOperation({
  name: "GET /2/x/feed/df_st_1_{matchId}",
  effect: "read",
  rest: { method: "GET", path: "/2/x/feed/:feed", query: () => (pace(), {}) },
  variables: z.object({ feed: z.string().regex(/^df_st_1_[A-Za-z0-9]+$/) }),
  response: z.preprocess(
    statistics,
    z.discriminatedUnion("empty", [
      empty,
      z.object({
        empty: z.literal(false),
        periods: z.array(z.object({ SE: z.string().min(1), items: z.array(z.object({ SF: z.string().min(1), items: z.array(row).min(1) })) })).min(1),
      }),
    ]),
  ),
  needs: { feed: { from: listDayMatches.name, pick: (r) => withId("df_st_1_", finishedMatch(r)) } },
});
