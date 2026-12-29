// From captures/player-results/2.flashscore.ninja-GET-2-x-feed-id.shape.json: a player's results, newest first,
// about 40 a page (`pr_<sport>_0_<playerId>_<page>_0_en_1`, then `_s` singles, `_d` doubles, `_m` mixed, or nothing
// for all), in the day list's grammar. An unknown player, or a page past the end, answers `0`.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { matchList as parse, withId } from "../lib/feed";
import { matchList } from "../lib/contracts";
import { pace } from "../lib/pace";
import { singlesPlayer } from "../lib/picks";
import listDayMatches from "./listDayMatches";

export default defineOperation({
  name: "GET /2/x/feed/pr_{sport}_0_{playerId}_{page}_0_en_1{kind}",
  effect: "read",
  rest: { method: "GET", path: "/2/x/feed/:feed", query: () => (pace(), {}) },
  variables: z.object({ feed: z.string().regex(/^pr_\d+_0_[A-Za-z0-9]+_\d+_0_en_1(_[sdm])?$/) }),
  response: z.preprocess(parse, matchList),
  needs: { feed: { from: listDayMatches.name, pick: (r) => withId("pr_2_0_", singlesPlayer(r), "_0_0_en_1") } },
});
