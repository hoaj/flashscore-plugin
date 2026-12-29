// From captures/ranking-list/2.flashscore.ninja-GET-2-x-feed-id.shape.json: a ranking (`ran_<rankingId>_<page>`,
// page 1 ranks 1-100, page 2 the rest). Tags `TS`/`TE` hold `PT`/`PV` pairs: the header `HD` its title (`TE`) and
// date (`DA`), each row `RW` rank (`RA`), previous rank (`RAP`), player (`PI`, `PN`, `PU`), country (`CI`, `CN`),
// points (`PO`) and tournaments played (`TP`). A race ranking early in the season may have no rows yet.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { ranking } from "../lib/feed";
import { empty } from "../lib/contracts";
import { pace } from "../lib/pace";

const opt = z.string().optional();
const digits = z.string().regex(/^\d+$/);

export default defineOperation({
  name: "GET /2/x/feed/ran_{rankingId}_{page}",
  effect: "read",
  rest: { method: "GET", path: "/2/x/feed/:feed", query: () => (pace(), {}) },
  variables: z.object({ feed: z.string().regex(/^ran_[A-Za-z0-9]+_[12]$/) }),
  response: z.preprocess(
    ranking,
    z.discriminatedUnion("empty", [
      empty,
      z.object({
        empty: z.literal(false),
        header: z.object({ TE: z.string().min(1), DA: opt }),
        rows: z.array(z.object({ RA: digits, RAP: opt, PI: z.string().min(1), PN: z.string().min(1), CI: opt, CN: opt, PO: opt, TP: opt, PU: opt })),
      }),
    ]),
  ),
  needs: { feed: { value: "ran_dSJr14Y8_1" } },
});
