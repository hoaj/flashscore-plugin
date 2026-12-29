import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import getTournamentDraw from "../operations/getTournamentDraw";
import { feedId } from "../lib/tennis";
import { drawOut, toDraw } from "../lib/details";

export default defineCommand({
  name: "tournament draw",
  summary: "A tournament's draw: its rounds, and each match's round, slots, players, seeds, sets, winner and status",
  args: z.object({
    tournamentId: feedId.describe("the tournament id: `id` of a tournament in `match list`"),
    stageId: feedId.describe("the stage id: `stageId` of the same tournament"),
  }),
  uses: [getTournamentDraw],
  output: drawOut,
  run: async ({ tournamentId, stageId }, { call }) => {
    const r = await call(getTournamentDraw, { feed: `dr_${tournamentId}_${stageId}` });
    if (r.empty) inputFailure("No draw for that --tournament-id and --stage-id: take both from a tournament in `match list` (a tournament without an id has no draw).");
    return toDraw(r);
  },
});
