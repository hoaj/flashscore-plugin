// Tennis: the sport id, and the mapping from the feeds' raw keys (lib/contracts.ts) to the commands' output.
// Another sport adds its id to SPORTS and a mapper of its own; the command names stay.
import { z } from "zod";
import type { MatchList, MatchRecord, TournamentHeader } from "./contracts";

export const SPORTS = { tennis: "2" } as const;
export const sportArg = z.enum(["tennis"]).default("tennis").describe("the sport; only tennis so far");

export const WWW = "https://www.flashscore.com";
const IMAGES = "https://static.flashscore.com/res/image/data/";

/** Flashscore's ranking ids (the `ran_<id>_<page>` feed), by the names its ranking pages use. */
export const RANKINGS = {
  atp: "dSJr14Y8",
  wta: "hfDiar3L",
  "atp-race": "4KeVObqb",
  "wta-race": "fgMkMdTG",
  "atp-doubles": "rBfZNIb4",
  "wta-doubles": "GYyb7hdF",
  "atp-doubles-race": "xYgwNxEA",
  "wta-doubles-race": "fPz26CBL",
} as const;
export type Ranking = keyof typeof RANKINGS;

/** An id as the feeds name a match, player, tournament or stage. */
export const feedId = z.string().regex(/^[A-Za-z0-9]+$/, "letters and digits only, as Flashscore's ids are");

const num = (v: string | undefined): number | null => (v !== undefined && /^-?\d+$/.test(v) ? Number(v) : null);
const text = (v: string | undefined): string | null => (v && v.trim() ? v.trim() : null);
const iso = (unix: string | undefined): string | null => {
  const n = num(unix);
  return n && n > 0 ? new Date(n * 1000).toISOString() : null;
};
const side = (v: string | undefined): "home" | "away" | null => (v === "1" ? "home" : v === "2" ? "away" : null);

export { iso as isoFromUnix, num as intOrNull, side as sideOf, text as textOrNull };

// ---------- tournaments ----------

export const TOURS = ["atp", "wta", "challenger", "itf-men", "itf-women", "juniors", "teams", "exhibition", "other"] as const;
export type Tour = (typeof TOURS)[number];
export type MatchType = "singles" | "doubles" | "mixed";
export type Gender = "men" | "women" | "mixed";

const tokens = (slug: string | null) => (slug ?? "").split("-");

/** The tour a category slug (`atp-singles`, `itf-women-doubles`, `boys-singles`) belongs to. */
export function tourOf(slug: string | null): Tour {
  const t = tokens(slug);
  if (t[0] === "atp") return "atp";
  if (t[0] === "wta") return "wta";
  if (t[0] === "challenger") return "challenger";
  if (t[0] === "itf" && t[1] === "men") return "itf-men";
  if (t[0] === "itf" && t[1] === "women") return "itf-women";
  if (t[0] === "boys" || t[0] === "girls") return "juniors";
  if (t[0] === "teams") return "teams";
  if (t[0] === "exhibition") return "exhibition";
  return "other";
}

/** Men, women or mixed, from the slug's words (`atp`, `men`, `boys`; `wta`, `women`, `girls`; `mix`, `mixed`). */
export function genderOf(slug: string | null): Gender | null {
  const t = tokens(slug);
  if (t.includes("mix") || t.includes("mixed")) return "mixed";
  if (t.some((w) => w === "atp" || w === "men" || w === "boys")) return "men";
  if (t.some((w) => w === "wta" || w === "women" || w === "girls")) return "women";
  return null;
}

/** Singles, doubles or mixed when the slug names the kind (`…-singles`, `…-doubles`, `mixed-doubles`); else null. */
export function slugMatchType(slug: string | null): MatchType | null {
  const t = tokens(slug);
  if (t.includes("doubles")) return t.includes("mixed") ? "mixed" : "doubles";
  if (t.includes("singles")) return "singles";
  return null;
}

export type Tournament = {
  id: string | null;
  stageId: string | null;
  name: string;
  title: string;
  category: string | null;
  categorySlug: string | null;
  tour: Tour;
  gender: Gender | null;
  matchType: MatchType | null;
  country: string | null;
  surface: "hard" | "clay" | "grass" | "carpet" | null;
  indoor: boolean;
  path: string | null;
  url: string | null;
};

/** `ATP - SINGLES: Finals - Turin (World), hard (indoor)` → name, country, surface, indoor. */
export function splitTitle(title: string): { name: string; country: string | null; surface: Tournament["surface"]; indoor: boolean } {
  const rest = title.includes(": ") ? title.slice(title.indexOf(": ") + 2) : title;
  const m = /^(.*?)(?: \(([^()]*)\))?(?:, ([^,]*))?$/.exec(rest)!;
  const kind = (m[3] ?? "").toLowerCase();
  const surface = (["hard", "clay", "grass", "carpet"] as const).find((s) => kind.startsWith(s)) ?? null;
  return { name: (m[1] ?? rest).trim() || rest, country: text(m[2]), surface, indoor: /indoor/.test(kind) };
}

/** `ITF Men - Singles` → `itf-men-singles`: the category slug ZL carries, written from the category's name. */
export function slugFromCategory(category: string | undefined): string | null {
  const slug = (category ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || null;
}

export function toTournament(h: TournamentHeader): Tournament {
  // A tournament Flashscore has just added can have no page yet (ZL "//"): its category then comes from ZAF, or
  // from the title before ":" ("ITF MEN - SINGLES: …").
  const segments = h.ZL.split("/").filter(Boolean);
  const path = segments.length >= 2 ? h.ZL : null;
  const slug = segments[1] ?? slugFromCategory(h.ZAF ?? (h.ZA.includes(": ") ? h.ZA.slice(0, h.ZA.indexOf(": ")) : undefined));
  const t = splitTitle(h.ZA);
  return {
    id: h.ZE && h.ZE !== "0" ? h.ZE : null,
    stageId: text(h.ZC),
    name: t.name,
    title: h.ZA,
    category: text(h.ZAF),
    categorySlug: slug,
    tour: tourOf(slug),
    gender: genderOf(slug),
    matchType: slugMatchType(slug),
    country: t.country,
    surface: t.surface,
    indoor: t.indoor,
    path,
    url: path && WWW + path,
  };
}

// ---------- matches ----------

export type Status = "scheduled" | "live" | "finished" | "cancelled" | "postponed" | "interrupted" | "unknown";

/** The status from the group (1, 2, 3) and the detail code; the raw code is printed too (statusCode). */
export function statusOf(group: string | undefined, code: string | undefined): Status {
  const c = num(code);
  if (c === 4) return "postponed";
  if (c === 5 || c === 37) return "cancelled";
  if (c === 36) return "interrupted";
  if (group === "1") return "scheduled";
  if (group === "2") return "live";
  if (group === "3") return "finished";
  return "unknown";
}

/** How a finished match ended: 8 a retirement, 9 a walkover, else normal; null before it ends. */
export function resultTypeOf(status: Status, code: string | undefined): "normal" | "retired" | "walkover" | null {
  if (status !== "finished") return null;
  const c = num(code);
  return c === 8 ? "retired" : c === 9 ? "walkover" : "normal";
}

const SET_KEYS = [["BA", "BB"], ["BC", "BD"], ["BE", "BF"], ["BG", "BH"], ["BI", "BJ"]] as const;
const TIEBREAK_KEYS = [["DA", "DB"], ["DC", "DD"], ["DE", "DF"], ["DG", "DH"], ["DI", "DJ"]] as const;

export type SetScore = { home: number | null; away: number | null; homeTiebreak: number | null; awayTiebreak: number | null };

/** Set games (BA/BB … BI/BJ) and tiebreak points (DA/DB … DI/DJ), sets 1-5, as far as any was played. */
export function setsOf(f: Record<string, string | undefined>): SetScore[] {
  const out: SetScore[] = [];
  SET_KEYS.forEach(([h, a], i) => {
    if (f[h] === undefined && f[a] === undefined) return;
    const [th, ta] = TIEBREAK_KEYS[i]!;
    out.push({ home: num(f[h]), away: num(f[a]), homeTiebreak: num(f[th]), awayTiebreak: num(f[ta]) });
  });
  return out;
}

export type Player = { name: string; country: string | null; countryId: string | null };
export type Side = { name: string; shortName: string | null; id: string | null; playerIds: string[]; players: Player[]; slug: string | null; image: string | null };

function sideOf(m: MatchRecord, which: "home" | "away"): Side {
  const h = which === "home";
  const id = text(h ? m.PX : m.PY);
  const names = [h ? m.FH : m.FK, h ? m.FJ : m.FL];
  const countries = [h ? m.FU : m.FV, h ? m.FW : m.FX];
  const countryIds = [h ? m.CA : m.CB, h ? m.GA : m.GB];
  const players = names.flatMap((name, i) => (text(name) ? [{ name: text(name)!, country: text(countries[i]), countryId: text(countryIds[i]) }] : []));
  const image = (h ? m.OA : m.OB)?.split(";")[0];
  return {
    name: text(h ? m.AE : m.AF) ?? players.map((p) => p.name).join("/"),
    shortName: text(h ? m.WM : m.WN),
    id,
    playerIds: id ? id.split("/") : [],
    players,
    slug: text(h ? m.WU : m.WV),
    image: image && /\.(png|jpe?g|webp)$/i.test(image) ? IMAGES + image : null,
  };
}

export type Match = {
  id: string;
  tournamentIndex: number;
  startUtc: string;
  endUtc: string | null;
  status: Status;
  statusCode: number;
  resultType: "normal" | "retired" | "walkover" | null;
  matchType: MatchType;
  home: Side;
  away: Side;
  homeSets: number | null;
  awaySets: number | null;
  winner: "home" | "away" | null;
  sets: SetScore[];
  live: { set: number; server: "home" | "away" | null; homePoints: string | null; awayPoints: string | null } | null;
};

export function toMatch(m: MatchRecord, tournamentIndex: number, tournament: Tournament): Match {
  const status = statusOf(m.AB, m.AC);
  const sets = setsOf(m);
  const doubles = (m.PX ?? "").includes("/") || (m.PY ?? "").includes("/");
  return {
    id: m.AA,
    tournamentIndex,
    startUtc: iso(m.AD)!,
    endUtc: iso(m.AO),
    status,
    statusCode: Number(m.AC),
    resultType: resultTypeOf(status, m.AC),
    matchType: tournament.matchType ?? (doubles ? "doubles" : "singles"),
    home: sideOf(m, "home"),
    away: sideOf(m, "away"),
    homeSets: num(m.AG),
    awaySets: num(m.AH),
    winner: side(m.AS),
    sets,
    live: status === "live" ? { set: Math.max(sets.length, 1), server: side(m.WC), homePoints: text(m.WA), awayPoints: text(m.WB) } : null,
  };
}

/** A parsed match list as the commands print it: tournaments once each, matches pointing at theirs. */
export function toList(list: MatchList): { tournaments: Tournament[]; matches: Match[] } {
  if (list.empty) return { tournaments: [], matches: [] };
  const tournaments: Tournament[] = [];
  const matches: Match[] = [];
  for (const g of list.groups) {
    const t = toTournament(g.header);
    tournaments.push(t);
    for (const m of g.matches) matches.push(toMatch(m, tournaments.length - 1, t));
  }
  return { tournaments, matches };
}

// ---------- output schemas (the commands' `output`) ----------

const nn = <T extends z.ZodType>(t: T) => t.nullable();
export const tournamentOut = z.object({
  id: nn(z.string().min(1)),
  stageId: nn(z.string()),
  name: z.string().min(1),
  title: z.string().min(1),
  category: nn(z.string()),
  categorySlug: nn(z.string()),
  tour: z.enum(TOURS),
  gender: nn(z.enum(["men", "women", "mixed"])),
  matchType: nn(z.enum(["singles", "doubles", "mixed"])),
  country: nn(z.string()),
  surface: nn(z.enum(["hard", "clay", "grass", "carpet"])),
  indoor: z.boolean(),
  path: nn(z.string().min(1)),
  url: nn(z.string().min(1)),
});
const sideOut = z.object({
  name: z.string(),
  shortName: nn(z.string()),
  id: nn(z.string()),
  playerIds: z.array(z.string()),
  players: z.array(z.object({ name: z.string().min(1), country: nn(z.string()), countryId: nn(z.string()) })),
  slug: nn(z.string()),
  image: nn(z.string()),
});
export const setOut = z.object({ home: nn(z.number()), away: nn(z.number()), homeTiebreak: nn(z.number()), awayTiebreak: nn(z.number()) });
export const statusOut = z.enum(["scheduled", "live", "finished", "cancelled", "postponed", "interrupted", "unknown"]);
export const matchOut = z.object({
  id: z.string().min(1),
  tournamentIndex: z.number(),
  startUtc: z.string().min(1),
  endUtc: nn(z.string()),
  status: statusOut,
  statusCode: z.number(),
  resultType: nn(z.enum(["normal", "retired", "walkover"])),
  matchType: z.enum(["singles", "doubles", "mixed"]),
  home: sideOut,
  away: sideOut,
  homeSets: nn(z.number()),
  awaySets: nn(z.number()),
  winner: nn(z.enum(["home", "away"])),
  sets: z.array(setOut),
  live: nn(z.object({ set: z.number(), server: nn(z.enum(["home", "away"])), homePoints: nn(z.string()), awayPoints: nn(z.string()) })),
});
export const listOut = { tournaments: z.array(tournamentOut), matches: z.array(matchOut) };
