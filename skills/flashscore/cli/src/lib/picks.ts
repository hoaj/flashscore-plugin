// Where `check` takes its ids from: the day list `f_2_0_0_en_1` (operations/listDayMatches.ts). On a day with no
// such match the Operation that needs it is "never checkable" in that run, which is expected off-season.
import type { MatchList } from "./contracts";
import { tourOf } from "./tennis";

const groups = (r: MatchList) => (r.empty ? [] : r.groups);
const top = (path: string) => ["atp", "wta"].includes(tourOf(path.split("/").filter(Boolean)[1] ?? null));

/** A finished match, an ATP or WTA one first (those carry statistics and point by point). */
export function finishedMatch(r: MatchList): string | undefined {
  const done = groups(r).flatMap((g) => g.matches.filter((m) => m.AB === "3").map((m) => ({ id: m.AA, top: top(g.header.ZL) })));
  return (done.find((m) => m.top) ?? done[0])?.id;
}

/** A scheduled match (head-to-head is read before a match), else any match. */
export function scheduledMatch(r: MatchList): string | undefined {
  const all = groups(r).flatMap((g) => g.matches);
  return (all.find((m) => m.AB === "1") ?? all[0])?.AA;
}

/** The first tournament with an id, as `<tournamentId>_<stageId>`. */
export function drawOf(r: MatchList): string | undefined {
  const h = groups(r).find((g) => g.header.ZE && g.header.ZE !== "0" && g.header.ZC)?.header;
  return h && `${h.ZE}_${h.ZC}`;
}

/** The first singles player. */
export function singlesPlayer(r: MatchList): string | undefined {
  return groups(r).flatMap((g) => g.matches).find((m) => m.PX && !m.PX.includes("/"))?.PX;
}
