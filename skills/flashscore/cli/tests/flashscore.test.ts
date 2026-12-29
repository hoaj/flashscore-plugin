// The feed parsers, the tennis mapping and the commands, driven through the real runtime with a fake fetch.
// Every fixture is made up (names like "Player A.", ids like "AAAAAAAA"): no request reaches Flashscore.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import type { CommandCtx } from "../src/runtime/command";
import type { Failure } from "../src/runtime/envelope";
import site, { findCore, findSign } from "../src/site";
import { draw, feedText, matchList, ranking, records, summary } from "../src/lib/feed";
import { clock, GAP_MS, pace } from "../src/lib/pace";
import { genderOf, slugMatchType, splitTitle, statusOf, toList, tourOf, resultTypeOf } from "../src/lib/tennis";
import { minutes, pointsOf, ratio } from "../src/lib/details";
import matchList_ from "../src/commands/match-list";
import matchShow from "../src/commands/match-show";
import matchH2h from "../src/commands/match-h2h";
import tournamentDraw from "../src/commands/tournament-draw";
import playerResults from "../src/commands/player-results";
import rankingList from "../src/commands/ranking-list";
import listDayMatches from "../src/operations/listDayMatches";
import { failure, fakeFetch, makeDeps, tempHome } from "./helpers";

/** `[{ SA: "2" }, { ZA: "…" }]` → `SA÷2¬~ZA÷…¬~`; a field list keeps repeated keys. */
const feed = (...recs: (Record<string, string> | [string, string][])[]) =>
  recs.map((r) => (Array.isArray(r) ? r : Object.entries(r)).map(([k, v]) => `${k}÷${v}¬`).join("") + "~").join("");

const HEADER = { ZA: "ATP - SINGLES: Town A (Country A), hard (indoor)", ZEE: "x", ZC: "SSSSSSSS", ZE: "TTTTTTTT", ZL: "/tennis/atp-singles/town-a/", ZAF: "ATP - Singles" };
const singles = {
  AA: "AAAAAAAA", AD: "1800000000", AB: "3", AC: "3", AO: "1800007200", WM: "PLA", PX: "PPPPPPP1", AE: "Player A.", FH: "Player A.", WU: "player-a",
  CA: "1", FU: "Country A", AG: "2", AH: "1", BA: "6", BC: "3", BE: "7", DE: "7", OA: "img1-x.png", WN: "PLB", PY: "PPPPPPP2", AF: "Player B.",
  FK: "Player B.", WV: "player-b", AS: "1", CB: "2", FV: "Country B", BB: "4", BD: "6", BF: "6", DF: "5", OB: "men",
};
const DAY = feed({ SA: "2" }, HEADER, singles, { A1: "abc" });

// ---- the runtime with a fake Flashscore ----

const PAGE_HTML = `<html><script src="/x/js/core_2_1234567.js"></script></html>`;
const CORE_JS = `var cfg={"a":1,"feed_sign":"SIGN1234","b":2};`;
let home: ReturnType<typeof tempHome>;
beforeEach(() => {
  home = tempHome();
  clock.sleep = () => {};
});
afterEach(() => home.cleanup());

/** A client whose fetch answers the tennis page, the core script and `feeds` by feed name (else 404). */
function flashscore(feeds: Record<string, string | number>, page = PAGE_HTML, core = CORE_JS) {
  const f = fakeFetch((req) => {
    const u = new URL(req.url);
    if (u.host === "www.flashscore.com") return new Response(page, { headers: { "content-type": "text/html" } });
    if (u.host === "static.flashscore.com") return new Response(core, { headers: { "content-type": "application/javascript" } });
    if (req.headers["x-fsign"] !== "SIGN1234") return new Response("<html>401</html>", { status: 401 });
    const name = u.pathname.replace("/2/x/feed/", "");
    return name in feeds ? new Response(String(feeds[name]), { headers: { "content-type": "text/plain" } }) : new Response("not found", { status: 404 });
  });
  const { deps } = makeDeps(f.fetch, home.dir);
  const client = new Client(site, deps, {});
  const ctx: CommandCtx = { call: client.call, session: { ids: {} }, note: () => {} };
  return { ctx, calls: f.calls };
}

describe("feed grammar", () => {
  test("records split on ~, ¬ and ÷, keep repeated keys, and refuse a field without ÷", () => {
    expect(records("SA÷2¬~AA÷x¬WN÷a¬WN÷b¬~")).toEqual([[["SA", "2"]], [["AA", "x"], ["WN", "a"], ["WN", "b"]]]);
    expect(records("AA÷a÷b¬~")).toEqual([[["AA", "a÷b"]]]);
    expect(records("SA:2|AA:x")).toBeNull();
  });
  test("0, undefined, '' and only A1 are empty; a non-string is no feed", () => {
    for (const body of [0, undefined, "", "0", "A1÷¬~", "A1÷abc¬~"]) expect(matchList(body)).toEqual({ empty: true });
    expect(feedText({ a: 1 })).toBeNull();
    expect(matchList({ a: 1 })).toBeNull();
  });
  test("a day list groups matches under their header; WN keeps its last value (away's code in doubles)", () => {
    const doubles: [string, string][] = [["AA", "DDDDDDDD"], ["AD", "1"], ["AB", "1"], ["AC", "1"], ["WN", "HB2"], ["WM", "HA1"], ["PX", "P1/P2"], ["AE", "A./B."], ["WM", "AB2"], ["WN", "AA1"], ["PY", "P3/P4"]];
    const r = matchList(feed({ SA: "2" }, HEADER, singles, doubles, { A1: "x" }));
    expect(r && !("empty" in r && r.empty) && r).toBeTruthy();
    const list = r as Exclude<typeof r, null | { empty: true }>;
    expect(list.SA).toBe("2");
    expect(list.groups).toHaveLength(1);
    expect(list.groups[0]!.matches.map((m) => [m.AA, m.WM, m.WN])).toEqual([["AAAAAAAA", "PLA", "PLB"], ["DDDDDDDD", "HA1", "AA1"]]);
  });
});

describe("tennis mapping", () => {
  test("tour, gender and match type from the category slug", () => {
    const cases: [string, string, string | null, string | null][] = [
      ["atp-singles", "atp", "men", "singles"],
      ["wta-doubles", "wta", "women", "doubles"],
      ["itf-women-doubles", "itf-women", "women", "doubles"],
      ["itf-men-singles", "itf-men", "men", "singles"],
      ["challenger-men-singles", "challenger", "men", "singles"],
      ["mixed-doubles", "other", "mixed", "mixed"],
      ["teams-mix", "teams", "mixed", null],
      ["boys-singles", "juniors", "men", "singles"],
      ["girls-doubles", "juniors", "women", "doubles"],
      ["exhibition-men", "exhibition", "men", null],
      ["wheelchair-quad", "other", null, null],
    ];
    for (const [slug, tour, gender, kind] of cases) expect([slug, tourOf(slug), genderOf(slug), slugMatchType(slug)]).toEqual([slug, tour, gender, kind]);
  });
  test("a match type the slug does not name comes from the ids: a / means doubles", () => {
    const h = { ...HEADER, ZL: "/tennis/exhibition-men/town-a/" };
    const out = toList({ empty: false, SA: "2", groups: [{ header: h, matches: [singles, { ...singles, AA: "BBBBBBBB", PX: "P1/P2", PY: "P3/P4" }] }] } as never);
    expect(out.matches.map((m) => m.matchType)).toEqual(["singles", "doubles"]);
  });
  test("a tournament with no page yet (ZL //) takes its category from ZAF, else from the title, and has no url", () => {
    const list = (h: object) => toList({ empty: false, SA: "2", groups: [{ header: h, matches: [singles] }] } as never).tournaments[0]!;
    const t = list({ ...HEADER, ZA: "ITF MEN - SINGLES: Town A (Country A), clay", ZL: "//", ZAF: "ITF Men - Singles" });
    expect([t.categorySlug, t.tour, t.gender, t.matchType, t.path, t.url]).toEqual(["itf-men-singles", "itf-men", "men", "singles", null, null]);
    const u = list({ ...HEADER, ZA: "WTA - DOUBLES: Town A (Country A), hard", ZL: "//", ZAF: undefined });
    expect([u.categorySlug, u.tour, u.gender, u.matchType, u.url]).toEqual(["wta-doubles", "wta", "women", "doubles", null]);
  });
  test("the title gives name, country, surface and indoor", () => {
    expect(splitTitle("ATP - SINGLES: Finals - Town (World), hard (indoor)")).toEqual({ name: "Finals - Town", country: "World", surface: "hard", indoor: true });
    expect(splitTitle("MIXED DOUBLES: Open A (Country A), clay")).toEqual({ name: "Open A", country: "Country A", surface: "clay", indoor: false });
    expect(splitTitle("TEAMS - MIX: Cup A, Group B (World), grass")).toEqual({ name: "Cup A, Group B", country: "World", surface: "grass", indoor: false });
  });
  test("statuses 1, 5, 8, 9 and 19, and how a match ended", () => {
    expect(statusOf("1", "1")).toBe("scheduled");
    expect(statusOf("3", "5")).toBe("cancelled");
    expect(statusOf("2", "19")).toBe("live");
    expect(statusOf("3", "8")).toBe("finished");
    expect(resultTypeOf("finished", "8")).toBe("retired");
    expect(resultTypeOf("finished", "9")).toBe("walkover");
    expect(resultTypeOf("finished", "3")).toBe("normal");
    expect(resultTypeOf("live", "19")).toBeNull();
    expect(statusOf("4", "99")).toBe("unknown");
  });
  test("a five-setter with tiebreaks, a live match, a doubles side", () => {
    const five = { ...singles, BG: "6", BH: "7", DG: "5", DH: "7", BI: "7", BJ: "5" };
    const live = { ...singles, AB: "2", AC: "19", AS: undefined, WC: "2", WA: "30", WB: "A", PX: "P1/P2", FJ: "Player C.", GA: "3", FW: "Country C" };
    const { tournaments, matches } = toList({ empty: false, SA: "2", groups: [{ header: HEADER, matches: [five, live] }] } as never);
    expect(tournaments[0]).toMatchObject({ id: "TTTTTTTT", stageId: "SSSSSSSS", name: "Town A", tour: "atp", gender: "men", matchType: "singles", surface: "hard", indoor: true, url: "https://www.flashscore.com/tennis/atp-singles/town-a/" });
    expect(matches[0]!.sets).toEqual([
      { home: 6, away: 4, homeTiebreak: null, awayTiebreak: null },
      { home: 3, away: 6, homeTiebreak: null, awayTiebreak: null },
      { home: 7, away: 6, homeTiebreak: 7, awayTiebreak: 5 },
      { home: 6, away: 7, homeTiebreak: 5, awayTiebreak: 7 },
      { home: 7, away: 5, homeTiebreak: null, awayTiebreak: null },
    ]);
    expect(matches[0]).toMatchObject({ status: "finished", resultType: "normal", winner: "home", homeSets: 2, awaySets: 1, startUtc: "2027-01-15T08:00:00.000Z", live: null });
    expect(matches[0]!.home).toMatchObject({ name: "Player A.", shortName: "PLA", id: "PPPPPPP1", playerIds: ["PPPPPPP1"], image: "https://static.flashscore.com/res/image/data/img1-x.png" });
    expect(matches[0]!.away.image).toBeNull();
    expect(matches[1]).toMatchObject({ status: "live", winner: null, live: { set: 3, server: "away", homePoints: "30", awayPoints: "A" } });
    expect(matches[1]!.home.players).toEqual([
      { name: "Player A.", country: "Country A", countryId: "1" },
      { name: "Player C.", country: "Country C", countryId: "3" },
    ]);
    expect(matches[1]!.home.playerIds).toEqual(["P1", "P2"]);
  });
  test("durations, ratios and point markers", () => {
    expect(minutes("1:05")).toBe(65);
    expect(minutes("x")).toBeNull();
    expect(ratio("80% (47/59)")).toEqual({ won: 47, total: 59 });
    expect(ratio("12")).toEqual({ won: null, total: null });
    expect(pointsOf("15:0, 30:40 |B1|, 0:40 |B2|, 40:15 |B1| |B3|")).toEqual([
      { score: "15:0", breakPoint: false, setPoint: false, matchPoint: false },
      { score: "30:40", breakPoint: true, setPoint: false, matchPoint: false },
      { score: "0:40", breakPoint: false, setPoint: true, matchPoint: false },
      { score: "40:15", breakPoint: true, setPoint: false, matchPoint: true },
    ]);
  });
});

describe("other grammars", () => {
  test("df_sur: one object over the set records, MIT/MIV pairs in order", () => {
    const r = summary(feed({ AC: "3", BA: "6", BB: "4", RC: "0:40" }, { BC: "7", DC: "7", BD: "6", DD: "3", RD: "1:01" }, { RB: "1:41" }, [["MIT", "VEN"], ["MIV", "Arena A"], ["MIT", "TWN"], ["MIV", "Town A"], ["PSPH", "1"], ["A1", ""]]));
    expect(r).toMatchObject({ empty: false, AC: "3", BA: "6", DC: "7", RB: "1:41", PSPH: "1", info: [{ MIT: "VEN", MIV: "Arena A" }, { MIT: "TWN", MIV: "Town A" }] });
  });
  test("a draw: slots, rounds, and RI holding for the rows after it", () => {
    const r = draw(feed({ PA: "0_Player A.|1_Player B.|2_Player C.|3_Player D.", PID: "0_P1|1_P2|2_P3|3_P4", PIC: "0_1_Country A|1_2_Country B", RN: "2_Semi-finals|1_Final" }, { RI: "2", HP: "0", HI: "(1)", AP: "1", AA: "M1", WI: "0" }, { HP: "2", AP: "3", AI: "(Q)", AA: "M2", WI: "-1" }, { RI: "1", HP: "0", AP: "3" }));
    expect(r).toMatchObject({ empty: false, rows: [{ RI: "2", AA: "M1" }, { RI: "2", AA: "M2" }, { RI: "1" }] });
  });
  test("a ranking: TS/TE tags with PT/PV pairs", () => {
    const text = feed([["TS", "ME"], ["TS", "TAB"], ["PT", "VA"], ["PV", "A|/x/|1"], ["TE", "TAB"], ["TE", "ME"], ["TS", "HD"], ["PT", "TE"], ["PV", "Ranking A"], ["PT", "DA"], ["PV", "01.02.2027"], ["TE", "HD"]], [["TS", "RW"], ["PT", "RA"], ["PV", "1"], ["PT", "RAP"], ["PV", "2"], ["PT", "PI"], ["PV", "P1"], ["PT", "PN"], ["PV", "Player A"], ["PT", "PO"], ["PV", "1000"], ["TE", "RW"]], { A1: "x" });
    expect(ranking(text)).toEqual({ empty: false, header: { TE: "Ranking A", DA: "01.02.2027" }, rows: [{ RA: "1", RAP: "2", PI: "P1", PN: "Player A", PO: "1000" }] });
  });
});

describe("bootstrap", () => {
  test("finds the core script and the sign", () => {
    expect(findCore(PAGE_HTML)).toBe("/x/js/core_2_1234567.js");
    expect(findSign(CORE_JS)).toBe("SIGN1234");
    expect(findCore("<html></html>")).toBeUndefined();
  });
  test("sends the sign on every feed call, with the plugin's user-agent", async () => {
    const { ctx, calls } = flashscore({ f_2_0_0_en_1: DAY });
    const out: any = await matchList_.run({ day: 0, sport: "tennis" }, ctx);
    expect(out.matches).toHaveLength(1);
    const feedCall = calls.find((c) => c.url.includes("/2/x/feed/"))!;
    expect(feedCall.headers["x-fsign"]).toBe("SIGN1234");
    expect(feedCall.headers["user-agent"]).toContain("flashscore-plugin");
    expect(calls[0]!.headers["user-agent"]).toContain("flashscore-plugin");
  });
  test("a core script without feed_sign is Drift of bootstrap", async () => {
    const { ctx } = flashscore({ f_2_0_0_en_1: DAY }, PAGE_HTML, "var cfg={};");
    const f = await failure(matchList_.run({ day: 0, sport: "tennis" }, ctx));
    expect([f.kind, f.fingerprint]).toEqual(["drift", "flashscore:flashscore:bootstrap:html:feed_sign:no_match"]);
  });
});

describe("Drift", () => {
  test("a changed separator gives one stable Fingerprint", async () => {
    const prints: (string | undefined)[] = [];
    for (const body of [DAY.replaceAll("¬", "|"), "SA÷2|ZA÷other|~AA÷x|~"]) {
      const { ctx } = flashscore({ f_2_0_0_en_1: body });
      prints.push((await failure(ctx.call(listDayMatches, { feed: "f_2_0_0_en_1" }))).fingerprint);
    }
    expect(prints).toEqual(["flashscore:flashscore:GET /2/x/feed/f_{sport}_{day}_0_en_1:zod:SA:invalid_format", "flashscore:flashscore:GET /2/x/feed/f_{sport}_{day}_0_en_1:zod:SA:invalid_format"]);
  });
  test("a body that no longer splits into records is Drift at the root", async () => {
    const { ctx } = flashscore({ f_2_0_0_en_1: "SA=2;ZA=x" });
    const f = await failure(ctx.call(listDayMatches, { feed: "f_2_0_0_en_1" }));
    expect(f.fingerprint).toBe("flashscore:flashscore:GET /2/x/feed/f_{sport}_{day}_0_en_1:zod::invalid_type");
  });
  test("a match without its start is Drift naming the key", async () => {
    const { AD: _, ...noStart } = singles;
    const { ctx } = flashscore({ f_2_0_0_en_1: feed({ SA: "2" }, HEADER, noStart) });
    expect((await failure(ctx.call(listDayMatches, { feed: "f_2_0_0_en_1" }))).fingerprint).toBe("flashscore:flashscore:GET /2/x/feed/f_{sport}_{day}_0_en_1:zod:groups[].matches[].AD:invalid_type");
  });
});

describe("commands", () => {
  const core = feed({ DA: "3", DB: "3", DC: "1800000000", DD: "1800007200", DE: "2", DF: "1", AZ: "1", DX: "ST,MH,HH" });
  const sur = feed({ AC: "3", BA: "6", BB: "4", RC: "0:40" }, [["MIT", "REF"], ["MIV", "Umpire A"], ["MIT", "VEN"], ["MIV", "Arena A"], ["PSPH", "2"], ["A1", ""]]);
  const st = feed({ SE: "Match" }, { SF: "Service" }, { SG: "Aces", SH: "5", SI: "3" }, { SG: "1st serve points won", SH: "70% (35/50)", SI: "60% (30/50)" }, { A1: "x" });
  const mh = feed({ HA: "Set 1", HB: "Point by point - Set 1" }, { HC: "0", HE: "1", HG: "2", HK: "2", HL: "15:0, 15:15" }, { HC: "1", HE: "1", HG: "1", HH: "1", HK: "2", HL: "30:40 |B1|" }, { HB: "Tiebreak - Set 1" }, { HC: "1", HE: "0", HG: "1", HK: "1" }, { A1: "" });

  test("match show: summary, core, statistics and point by point; no umpire", async () => {
    const { ctx, calls } = flashscore({ df_sur_1_AAAAAAAA: sur, dc_1_AAAAAAAA: core, df_st_1_AAAAAAAA: st, df_mh_1_AAAAAAAA: mh });
    const out: any = await matchShow.run({ id: "AAAAAAAA", stats: true, points: true }, ctx);
    expect(out).toMatchObject({ status: "finished", winner: "home", homeSets: 2, awaySets: 1, seeds: { home: "2", away: null }, venue: "Arena A", city: null, durationMinutes: null, sections: ["ST", "MH", "HH"] });
    expect(out.sets).toEqual([{ set: 1, home: 6, away: 4, homeTiebreak: null, awayTiebreak: null, durationMinutes: 40 }]);
    expect(out.statistics?.[1]).toEqual({ period: "Match", group: "Service", key: "1st_serve_points_won", name: "1st serve points won", home: "70% (35/50)", away: "60% (30/50)", homeWon: 35, homeTotal: 50, awayWon: 30, awayTotal: 50 });
    expect(out.pointByPoint?.[0]).toMatchObject({ set: 1, games: [{ server: "away", winner: "away", break: false }, { home: 1, away: 1, server: "home", winner: "away", break: true, points: [{ score: "30:40", breakPoint: true }] }], tiebreak: [{ home: 1, away: 0, server: "home", winner: "home", miniBreak: false }] });
    expect(JSON.stringify(out)).not.toContain("Umpire");
    expect(calls.filter((c) => c.url.includes("/feed/")).map((c) => new URL(c.url).pathname.split("/").pop())).toEqual(["df_sur_1_AAAAAAAA", "dc_1_AAAAAAAA", "df_st_1_AAAAAAAA", "df_mh_1_AAAAAAAA"]);
  });
  test("match show: a finished match whose DD repeats its start has no end time", async () => {
    const sameEnd = feed({ DA: "3", DB: "3", DC: "1800000000", DD: "1800000000", DE: "2", DF: "0", AZ: "1", DX: "HH" });
    const { ctx } = flashscore({ df_sur_1_AAAAAAAA: sur, dc_1_AAAAAAAA: sameEnd });
    const out: any = await matchShow.run({ id: "AAAAAAAA", stats: false, points: false }, ctx);
    expect([out.startUtc, out.endUtc]).toEqual(["2027-01-15T08:00:00.000Z", null]);
    const { ctx: ctx2 } = flashscore({ df_sur_1_AAAAAAAA: sur, dc_1_AAAAAAAA: core });
    expect(((await matchShow.run({ id: "AAAAAAAA", stats: false, points: false }, ctx2)) as any).endUtc).toBe("2027-01-15T10:00:00.000Z");
  });
  test("match show: a scheduled match with TV records only exists; without flags no section is read", async () => {
    const { ctx, calls } = flashscore({ df_sur_1_AAAAAAAA: feed({ TVT: "", TVB: "Bookmaker A" }, {}, { A1: "" }), dc_1_AAAAAAAA: feed({ DA: "1", DB: "1", DC: "1800000000", DX: "HH,TV" }) });
    const out: any = await matchShow.run({ id: "AAAAAAAA", stats: false, points: false }, ctx);
    expect(out).toMatchObject({ status: "scheduled", sets: [], endUtc: null });
    expect("statistics" in out).toBe(false);
    expect(calls.filter((c) => c.url.includes("/feed/"))).toHaveLength(2);
  });
  test("match show: only A1 is an input error, and dc_1 is never asked", async () => {
    const { ctx, calls } = flashscore({ df_sur_1_ZZZZZZZZ: "A1÷¬~" });
    const f = await failure(matchShow.run({ id: "ZZZZZZZZ", stats: true, points: true }, ctx));
    expect(f.kind).toBe("input");
    expect(calls.some((c) => c.url.includes("dc_1_"))).toBe(false);
  });
  test("match show: statistics asked but not in DX is null, not a call", async () => {
    const { ctx, calls } = flashscore({ df_sur_1_AAAAAAAA: sur, dc_1_AAAAAAAA: feed({ DA: "3", DB: "8", DC: "1800000000", DX: "HH" }) });
    const out: any = await matchShow.run({ id: "AAAAAAAA", stats: true, points: true }, ctx);
    expect([out.statistics, out.pointByPoint, out.statusCode]).toEqual([null, null, 8]);
    expect(calls.some((c) => c.url.includes("df_st_"))).toBe(false);
  });
  test("match h2h: the head-to-head section, each side's id and wins; only A1 is an input error", async () => {
    const row = (id: string, home: string, away: string, h: string, a: string) => ({ KC: "1700000000", KP: id, KD: "clay", KF: "Town A", KJ: h, KK: a, UQ: home, UO: away, KL: "2:0" });
    const hh = feed({ SA: "2" }, { KA: "All surfaces", IS: "" }, { KB: "Last matches: Player A." }, row("M1", "P1", "P9", "*Player A.", "Player Z."), row("M2", "P8", "P1", "*Player Y.", "Player A."), { KB: "Last matches: Player B." }, row("M3", "P2", "P7", "Player B.", "*Player X."), row("M3b", "P6", "P2", "Player W.", "*Player B."), { KB: "Head-to-head matches" }, row("M4", "P1", "P2", "*Player A.", "Player B."), row("M5", "P2", "P1", "*Player B.", "Player A."), row("M6", "P1", "P2", "*Player A.", "Player B."), { KA: "Clay", IS: "" }, { KB: "Head-to-head matches" }, row("M7", "P1", "P2", "Player A.", "*Player B."), { A1: "x" });
    const { ctx } = flashscore({ df_hh_1_AAAAAAAA: hh, df_hh_1_ZZZZZZZZ: "A1÷¬~" });
    const out: any = await matchH2h.run({ id: "AAAAAAAA" }, ctx);
    expect(out).toMatchObject({ homeId: "P1", awayId: "P2", homeWins: 2, awayWins: 1 });
    expect(out.matches.map((m: any) => [m.id, m.winner, m.homeName, m.score])).toEqual([["M4", "home", "Player A.", "2-0"], ["M5", "home", "Player B.", "2-0"], ["M6", "home", "Player A.", "2-0"]]);
    expect((await failure(matchH2h.run({ id: "ZZZZZZZZ" }, ctx))).kind).toBe("input");
  });
  test("tournament draw: rounds in the feed's order, seeds without brackets, the winner's side; no draw is an input error", async () => {
    const dr = feed({ PA: "0_Player A.|1_Player B.|2_Player C./Player E.|3_Player D.", PID: "0_P1|1_P2|2_P3/P5|3_P4", PIC: "0_1_Country A|1_2_Country B|2_3_Country C/4_Country E", RN: "2_Semi-finals|1_Final", DID: "1" }, { RI: "2", HP: "0", HI: "(1)", AP: "1", AA: "M1", ES: "1800000000", RE: "2", RT: "0", WI: "0", AC: "3" }, { HP: "2", AP: "3", AI: "(Q)", AA: "M2", WI: "3", AC: "3" }, { RI: "1", HP: "0", AP: "3", WI: "-1", AC: "1" }, { A1: "x" });
    const { ctx } = flashscore({ dr_TTTTTTTT_SSSSSSSS: dr, dr_ZZZZZZZZ_ZZZZZZZZ: 0 });
    const out: any = await tournamentDraw.run({ tournamentId: "TTTTTTTT", stageId: "SSSSSSSS" }, ctx);
    expect(out.doubles).toBe(true);
    expect(out.rounds).toEqual([{ id: "2", name: "Semi-finals" }, { id: "1", name: "Final" }]);
    expect(out.matches[0]).toMatchObject({ id: "M1", round: "Semi-finals", homeSeed: "1", winner: "home", home: { name: "Player A.", id: "P1", countries: ["Country A"] } });
    expect(out.matches[1]).toMatchObject({ round: "Semi-finals", awaySeed: "Q", winner: "away", home: { countries: ["Country C", "Country E"] } });
    expect(out.matches[2]).toMatchObject({ id: null, round: "Final", winner: null, statusCode: 1 });
    expect((await failure(tournamentDraw.run({ tournamentId: "ZZZZZZZZ", stageId: "ZZZZZZZZ" }, ctx))).kind).toBe("input");
  });
  test("player results: the kind's suffix, an empty later page, an unknown player", async () => {
    const { ctx, calls } = flashscore({ pr_2_0_PPPPPPP1_0_0_en_1_m: DAY, pr_2_0_PPPPPPP1_9_0_en_1: 0, pr_2_0_ZZZZZZZZ_0_0_en_1: 0 });
    const out: any = await playerResults.run({ id: "PPPPPPP1", page: 0, kind: "mixed", sport: "tennis" }, ctx);
    expect([out.page, out.matches.length]).toEqual([0, 1]);
    expect(calls.at(-1)!.url).toEndWith("/pr_2_0_PPPPPPP1_0_0_en_1_m");
    expect(((await playerResults.run({ id: "PPPPPPP1", page: 9, kind: "all", sport: "tennis" }, ctx)) as any).matches).toEqual([]);
    expect((await failure(playerResults.run({ id: "ZZZZZZZZ", page: 0, kind: "all", sport: "tennis" }, ctx))).kind).toBe("input");
  });
  test("ranking list: rows, the date as ISO, page 2's feed", async () => {
    const ran = feed([["TS", "HD"], ["PT", "TE"], ["PV", "Ranking A"], ["PT", "DA"], ["PV", "01.02.2027"], ["TE", "HD"]], [["TS", "RW"], ["PT", "RA"], ["PV", "101"], ["PT", "PI"], ["PV", "P1"], ["PT", "PN"], ["PV", "Player A"], ["PT", "CN"], ["PV", "Country A"], ["PT", "PO"], ["PV", "500"], ["PT", "TP"], ["PV", "20"], ["PT", "PU"], ["PV", "/player/player-a/P1"], ["TE", "RW"]]);
    const { ctx } = flashscore({ ran_hfDiar3L_2: ran });
    const out: any = await rankingList.run({ ranking: "wta", page: 2 }, ctx);
    expect(out).toEqual({ ranking: "wta", page: 2, title: "Ranking A", date: "2027-02-01", rows: [{ rank: 101, previousRank: null, playerId: "P1", name: "Player A", countryId: null, country: "Country A", points: 500, tournamentsPlayed: 20, path: "/player/player-a/P1", url: "https://www.flashscore.com/player/player-a/P1/" }] });
  });
});

describe("pace", () => {
  test("each call starts GAP_MS after the previous one", () => {
    let now = Date.now() + 60_000;
    const waits: number[] = [];
    clock.now = () => now;
    clock.sleep = (ms) => {
      waits.push(ms);
      now += ms;
    };
    try {
      pace();
      now += 300;
      pace();
      now += 1500;
      pace();
      expect(waits).toEqual([GAP_MS - 300]);
    } finally {
      clock.now = Date.now;
    }
  });
});
