// The detail commands' output (match show, match h2h, tournament draw, ranking list), mapped from the feeds' raw
// keys, with their output schemas.
import { z } from "zod";
import type getMatchSummary from "../operations/getMatchSummary";
import type getMatchCore from "../operations/getMatchCore";
import type getMatchStats from "../operations/getMatchStats";
import type getMatchPoints from "../operations/getMatchPoints";
import type getMatchH2h from "../operations/getMatchH2h";
import type getTournamentDraw from "../operations/getTournamentDraw";
import type listRanking from "../operations/listRanking";
import { slotList, slots } from "./feed";
import { intOrNull as num, isoFromUnix as iso, setsOf, sideOf as side, statusOf, statusOut, textOrNull as text, WWW, type Ranking } from "./tennis";

type Out<T extends { response: z.ZodType }> = z.output<T["response"]>;
type Full<T> = Exclude<T, { empty: true }>;
const nn = <T extends z.ZodType>(t: T) => t.nullable();

/** "1:05" → 65; null for anything else. */
export function minutes(v: string | undefined): number | null {
  const m = /^(\d+):(\d{2})$/.exec(v ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** "80% (47/59)" or "2/3" → won and total; "12" → nulls. */
export function ratio(v: string | undefined): { won: number | null; total: number | null } {
  const m = /(\d+)\/(\d+)/.exec(v ?? "");
  return m ? { won: Number(m[1]), total: Number(m[2]) } : { won: null, total: null };
}

/** "1st serve points won" → "1st_serve_points_won". */
export const statKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

// ---------- match show ----------

const statisticOut = z.object({
  period: z.string().min(1),
  group: z.string().min(1),
  key: z.string().min(1),
  name: z.string().min(1),
  home: nn(z.string()),
  away: nn(z.string()),
  homeWon: nn(z.number()),
  homeTotal: nn(z.number()),
  awayWon: nn(z.number()),
  awayTotal: nn(z.number()),
});
const pointOut = z.object({ score: z.string().min(1), breakPoint: z.boolean(), setPoint: z.boolean(), matchPoint: z.boolean() });
const gameOut = z.object({ home: z.number(), away: z.number(), server: nn(z.enum(["home", "away"])), winner: nn(z.enum(["home", "away"])), break: z.boolean(), points: z.array(pointOut) });
const tiebreakPointOut = z.object({ home: z.number(), away: z.number(), server: nn(z.enum(["home", "away"])), winner: nn(z.enum(["home", "away"])), miniBreak: z.boolean() });
const pbpSetOut = z.object({ set: z.number(), games: z.array(gameOut), tiebreak: nn(z.array(tiebreakPointOut)) });

export const matchShowOut = z.object({
  id: z.string().min(1),
  startUtc: z.string().min(1),
  endUtc: nn(z.string()),
  status: statusOut,
  statusCode: z.number(),
  winner: nn(z.enum(["home", "away"])),
  homeSets: nn(z.number()),
  awaySets: nn(z.number()),
  seeds: z.object({ home: nn(z.string()), away: nn(z.string()) }),
  sets: z.array(z.object({ set: z.number(), home: nn(z.number()), away: nn(z.number()), homeTiebreak: nn(z.number()), awayTiebreak: nn(z.number()), durationMinutes: nn(z.number()) })),
  durationMinutes: nn(z.number()),
  venue: nn(z.string()),
  city: nn(z.string()),
  sections: z.array(z.string()),
  statistics: nn(z.array(statisticOut)).optional(),
  pointByPoint: nn(z.array(pbpSetOut)).optional(),
});
export type MatchShow = z.output<typeof matchShowOut>;

const DURATIONS = ["RC", "RD", "RE", "RF", "RG"] as const;
const POINT_MARK = /\|B(\d)\|/g;

export function toStatistics(r: Out<typeof getMatchStats>): z.output<typeof statisticOut>[] | null {
  if (r.empty) return null;
  return r.periods.flatMap((p) =>
    p.items.flatMap((g) =>
      g.items.map((s) => {
        const h = ratio(s.SH);
        const a = ratio(s.SI);
        return { period: p.SE, group: g.SF, key: statKey(s.SG), name: s.SG, home: text(s.SH), away: text(s.SI), homeWon: h.won, homeTotal: h.total, awayWon: a.won, awayTotal: a.total };
      }),
    ),
  );
}

/** A game's points: "15:0, 30:40 |B1|" → scores, with |B1| a break point, |B2| a set point, |B3| a match point. */
export function pointsOf(hl: string | undefined): z.output<typeof pointOut>[] {
  return (hl ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const marks = [...p.matchAll(POINT_MARK)].map((m) => m[1]);
      return { score: p.replace(POINT_MARK, "").trim(), breakPoint: marks.includes("1"), setPoint: marks.includes("2"), matchPoint: marks.includes("3") };
    });
}

export function toPointByPoint(r: Out<typeof getMatchPoints>): z.output<typeof pbpSetOut>[] | null {
  if (r.empty) return null;
  return r.sets.map((s, i) => {
    const [games, ...tiebreaks] = s.items;
    const tb = tiebreaks.flatMap((t) => t.items);
    return {
      set: num(/\d+/.exec(s.HA)?.[0]) ?? i + 1,
      games: (games?.items ?? []).map((g) => ({ home: Number(g.HC), away: Number(g.HE), server: side(g.HG), winner: side(g.HK), break: g.HH !== undefined, points: pointsOf(g.HL) })),
      tiebreak: tiebreaks.length ? tb.map((p) => ({ home: Number(p.HC), away: Number(p.HE), server: side(p.HG), winner: side(p.HK), miniBreak: p.HH !== undefined })) : null,
    };
  });
}

export function toMatchShow(
  id: string,
  summary: Full<Out<typeof getMatchSummary>>,
  core: Out<typeof getMatchCore>,
  sections: string[],
  stats: Out<typeof getMatchStats> | null | undefined,
  points: Out<typeof getMatchPoints> | null | undefined,
): MatchShow {
  const s = summary as unknown as Record<string, string | undefined>;
  const info = (type: string) => text(summary.info.find((i) => i.MIT === type)?.MIV);
  return {
    id,
    startUtc: iso(core.DC)!,
    // A match Flashscore has no end time for (most ITF matches) carries its start in DD.
    endUtc: core.DA === "3" && Number(core.DD) > Number(core.DC) ? iso(core.DD) : null,
    status: statusOf(core.DA, core.DB),
    statusCode: Number(core.DB),
    winner: side(core.AZ),
    homeSets: num(core.DE),
    awaySets: num(core.DF),
    seeds: { home: text(s.PSPH), away: text(s.PSPA) },
    sets: setsOf(s).map((set, i) => ({ set: i + 1, ...set, durationMinutes: minutes(s[DURATIONS[i]!]) })),
    durationMinutes: minutes(s.RB),
    venue: info("VEN"),
    city: info("TWN"),
    sections,
    ...(stats !== undefined && { statistics: stats && toStatistics(stats) }),
    ...(points !== undefined && { pointByPoint: points && toPointByPoint(points) }),
  };
}

// ---------- match h2h ----------

const h2hMatchOut = z.object({
  id: z.string().min(1),
  startUtc: nn(z.string()),
  tournament: nn(z.string()),
  surface: nn(z.string()),
  homeId: nn(z.string()),
  awayId: nn(z.string()),
  homeName: z.string(),
  awayName: z.string(),
  winner: nn(z.enum(["home", "away"])),
  score: nn(z.string()),
});
export const h2hOut = z.object({ id: z.string().min(1), homeId: nn(z.string()), awayId: nn(z.string()), homeWins: nn(z.number()), awayWins: nn(z.number()), matches: z.array(h2hMatchOut) });

type H2hRow = Full<Out<typeof getMatchH2h>>["tabs"][number]["items"][number]["items"][number];

/** The id every row of a "Last matches" section shares: that side's own. */
function sideId(rows: H2hRow[] | undefined): string | null {
  if (!rows?.length) return null;
  const common = rows.map((r) => [r.UQ, r.UO]).reduce((acc, ids) => acc.filter((id) => ids.includes(id)));
  return common.length === 1 ? (common[0] ?? null) : null;
}

/** The head-to-head section of the first tab (all surfaces); each side's id from its own "Last matches" section. */
export function toH2h(id: string, r: Full<Out<typeof getMatchH2h>>): z.output<typeof h2hOut> {
  const sections = r.tabs[0]!.items;
  const [homeLast, awayLast] = sections.filter((s) => s.KB.startsWith("Last matches"));
  const h2h = sections.find((s) => s.KB.startsWith("Head-to-head"))?.items ?? [];
  const homeId = sideId(homeLast?.items);
  const awayId = sideId(awayLast?.items);
  const matches = h2h.map((m) => {
    const winner = m.KJ.startsWith("*") ? "home" : m.KK.startsWith("*") ? "away" : null;
    return {
      id: m.KP,
      startUtc: iso(m.KC),
      tournament: text(m.KF),
      surface: text(m.KD),
      homeId: text(m.UQ),
      awayId: text(m.UO),
      homeName: m.KJ.replace(/^\*/, ""),
      awayName: m.KK.replace(/^\*/, ""),
      winner: winner as "home" | "away" | null,
      score: text(m.KL)?.replace(":", "-") ?? null,
    };
  });
  const winsOf = (who: string | null) => (who === null ? null : matches.filter((m) => (m.winner === "home" ? m.homeId : m.winner === "away" ? m.awayId : null) === who).length);
  const known = homeId !== null && awayId !== null;
  return { id, homeId, awayId, homeWins: known ? winsOf(homeId) : null, awayWins: known ? winsOf(awayId) : null, matches };
}

// ---------- tournament draw ----------

const entrantOut = z.object({ name: z.string().min(1), id: nn(z.string()), countries: z.array(z.string()) });
export const drawOut = z.object({
  doubles: z.boolean(),
  rounds: z.array(z.object({ id: z.string().min(1), name: z.string().min(1) })).min(1),
  matches: z.array(
    z.object({
      id: nn(z.string()),
      roundId: z.string().min(1),
      round: nn(z.string()),
      startUtc: nn(z.string()),
      homeSlot: nn(z.number()),
      awaySlot: nn(z.number()),
      home: nn(entrantOut),
      away: nn(entrantOut),
      homeSeed: nn(z.string()),
      awaySeed: nn(z.string()),
      homeSets: nn(z.number()),
      awaySets: nn(z.number()),
      winner: nn(z.enum(["home", "away"])),
      statusCode: nn(z.number()),
    }),
  ),
});

const seed = (v: string | undefined) => text(v?.replace(/[()]/g, ""));

export function toDraw(r: Full<Out<typeof getTournamentDraw>>): z.output<typeof drawOut> {
  const names = slots(r.head.PA);
  const ids = slots(r.head.PID);
  const countries = slots(r.head.PIC);
  const rounds = slotList(r.head.RN).map(([id, name]) => ({ id, name }));
  const entrant = (slot: string | undefined) => {
    const name = slot !== undefined ? text(names[slot]) : null;
    if (!name) return null;
    // "96_Ireland/18_Algeria": a country id and name per player
    const c = (countries[slot!] ?? "").split("/").map((x) => x.replace(/^\d+_/, "")).filter(Boolean);
    return { name, id: text(ids[slot!]), countries: c };
  };
  return {
    doubles: r.head.DID === "1" || Object.values(names).some((n) => n.includes("/")),
    rounds,
    matches: r.rows.map((m) => ({
      id: text(m.AA),
      roundId: m.RI,
      round: rounds.find((x) => x.id === m.RI)?.name ?? null,
      startUtc: iso(m.ES),
      homeSlot: num(m.HP),
      awaySlot: num(m.AP),
      home: entrant(m.HP),
      away: entrant(m.AP),
      homeSeed: seed(m.HI),
      awaySeed: seed(m.AI),
      homeSets: num(m.RE),
      awaySets: num(m.RT),
      winner: m.WI !== undefined && m.WI !== "-1" ? (m.WI === m.HP ? "home" : m.WI === m.AP ? "away" : null) : null,
      statusCode: num(m.AC),
    })),
  };
}

// ---------- ranking list ----------

export const rankingOut = z.object({
  ranking: z.string().min(1),
  page: z.number(),
  title: nn(z.string()),
  date: nn(z.string()),
  rows: z.array(
    z.object({
      rank: z.number().positive(),
      previousRank: nn(z.number()),
      playerId: z.string().min(1),
      name: z.string().min(1),
      countryId: nn(z.string()),
      country: nn(z.string()),
      points: nn(z.number()),
      tournamentsPlayed: nn(z.number()),
      path: nn(z.string()),
      url: nn(z.string()),
    }),
  ),
});

/** "28.12.2026" → "2026-12-28". */
export const isoDate = (v: string | undefined) => {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(v ?? "");
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};

export function toRanking(ranking: Ranking, page: number, r: Out<typeof listRanking>): z.output<typeof rankingOut> {
  if (r.empty) return { ranking, page, title: null, date: null, rows: [] };
  return {
    ranking,
    page,
    title: r.header.TE,
    date: isoDate(r.header.DA),
    rows: r.rows.map((x) => ({
      rank: Number(x.RA),
      previousRank: num(x.RAP),
      playerId: x.PI,
      name: x.PN,
      countryId: text(x.CI),
      country: text(x.CN),
      points: num(x.PO),
      tournamentsPlayed: num(x.TP),
      path: text(x.PU),
      url: text(x.PU) ? `${WWW}${x.PU}/` : null,
    })),
  };
}
