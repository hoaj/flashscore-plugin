// From captures/tournament-draw/2.flashscore.ninja-GET-2-x-feed-id.shape.json: a tournament stage's draw
// (`dr_<tournamentId>_<stageId>`, the ZE and ZC of a list's header). The first record names the slots (`PA` names,
// `PID` ids, `PIC` countries, `i_value|…`) and the rounds (`RN`, `id_name|…`); then a record per match: `RI` round
// (holds for the records after it), `HP`/`AP` slots, `HI`/`AI` seeds, `AA` match id, `ES` start, `RE`/`RT` sets,
// `WI` the winner's slot, `AC` status. No draw answers `0` or only `A1`.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { draw, withId } from "../lib/feed";
import { empty } from "../lib/contracts";
import { pace } from "../lib/pace";
import { drawOf } from "../lib/picks";
import listDayMatches from "./listDayMatches";

const opt = z.string().optional();

export default defineOperation({
  name: "GET /2/x/feed/dr_{tournamentId}_{stageId}",
  effect: "read",
  rest: { method: "GET", path: "/2/x/feed/:feed", query: () => (pace(), {}) },
  variables: z.object({ feed: z.string().regex(/^dr_[A-Za-z0-9]+_[A-Za-z0-9]+$/) }),
  response: z.preprocess(
    draw,
    z.discriminatedUnion("empty", [
      empty,
      z.object({
        empty: z.literal(false),
        head: z.object({ PA: z.string(), PID: opt, PIC: opt, RN: z.string().min(1), DID: opt }),
        rows: z.array(z.object({ RI: z.string().min(1), HP: opt, AP: opt, HI: opt, AI: opt, AA: opt, ES: opt, RE: opt, RT: opt, WI: opt, AC: opt })),
      }),
    ]),
  ),
  needs: { feed: { from: listDayMatches.name, pick: (r) => withId("dr_", drawOf(r)) } },
});
