// From captures/match-list/2.flashscore.ninja-GET-2-x-feed-id.shape.json: one UTC day's matches of a sport
// (`f_<sport>_<day>_0_en_1`, day -7..7), grouped under their tournaments. The Capture recorded text, not JSON:
// lib/feed.ts parses it and the schema names the feed's raw keys.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { matchList as parse } from "../lib/feed";
import { matchList } from "../lib/contracts";
import { pace } from "../lib/pace";

export default defineOperation({
  name: "GET /2/x/feed/f_{sport}_{day}_0_en_1",
  effect: "read",
  rest: { method: "GET", path: "/2/x/feed/:feed", query: () => (pace(), {}) },
  variables: z.object({ feed: z.string().regex(/^f_\d+_-?[0-7]_0_en_1$/) }),
  response: z.preprocess(parse, matchList),
  needs: { feed: { value: "f_2_0_0_en_1" } },
});
