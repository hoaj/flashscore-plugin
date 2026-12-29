// Flashscore's feed format, as global.flashscore.ninja/2/x/feed/<feed> answers it (text/plain, not JSON):
// records split by `~`, fields by `¬`, each field `KEY÷value`. A list starts with `SA÷<sport>` and ends with
// `A1÷<hash>`. Each parser below turns an answer into an object with the feed's raw keys, so a Contract's
// Zod schema names the key that changed, and returns null for a body that does not split into records
// (a new separator): Zod then reports Drift at the root.
//
// The runtime hands a body over as the number 0 (the answer `0`), undefined (an empty answer) or the text.
// Those first two, and an answer with nothing but `A1`, are "empty": `{ empty: true }`.

export type Pairs = [string, string][];
export type Fields = Record<string, string>;

const RECORD = "~";
const FIELD = "¬";
const VALUE = "÷";
const KEY = /^[A-Za-z0-9_]+$/;

/** The answer's text, "" for an empty one; null for anything that is no feed text. */
export function feedText(body: unknown): string | null {
  if (body === 0 || body === undefined || body === "" || body === "0") return "";
  return typeof body === "string" ? body : null;
}

/** Records as ordered [key, value] pairs; null when a field has no `÷` or its key is no key. */
export function records(text: string): Pairs[] | null {
  const out: Pairs[] = [];
  for (const rec of text.split(RECORD)) {
    if (!rec.trim()) continue;
    const pairs: Pairs = [];
    for (const field of rec.split(FIELD)) {
      if (!field) continue;
      const at = field.indexOf(VALUE);
      if (at <= 0) return null;
      const key = field.slice(0, at);
      if (!KEY.test(key)) return null;
      pairs.push([key, field.slice(at + VALUE.length)]);
    }
    if (pairs.length) out.push(pairs);
  }
  return out;
}

/** A record's fields by key: a key that repeats keeps its first value. */
export function first(pairs: Pairs): Fields {
  const out: Fields = {};
  for (const [k, v] of pairs) if (!(k in out)) out[k] = v;
  return out;
}

/** Only `A1` (the list's end), or nothing at all. */
const onlyEnd = (recs: Pairs[]) => recs.every((r) => r.every(([k]) => k === "A1"));

type Empty = { empty: true };
const EMPTY: Empty = { empty: true };

/** The records of an answer, or "empty", or null. */
function parse(body: unknown): Pairs[] | Empty | null {
  const text = feedText(body);
  if (text === null) return null;
  if (text === "") return EMPTY;
  const recs = records(text);
  if (recs === null) return null;
  return onlyEnd(recs) ? EMPTY : recs;
}

/**
 * A match record: its fields, first value of each key, except `WN`, which keeps its last. A doubles record lists
 * WM and WN in both sides' blocks; home's block holds the first WM, away's block the last WN (home's own code
 * and away's own code in a singles record too, in either block order).
 */
function matchFields(pairs: Pairs): Fields {
  const out = first(pairs);
  const wn = pairs.filter(([k]) => k === "WN").pop();
  if (wn) out.WN = wn[1];
  return out;
}

/**
 * A list of matches (a day, a player's results): `SA`, then a tournament header (`ZA`) followed by its matches
 * (`AA`). A match before any header gets the header null, which a Contract rejects.
 */
export function matchList(body: unknown): Empty | { empty: false; SA: string | undefined; groups: { header: Fields | null; matches: Fields[] }[] } | null {
  const recs = parse(body);
  if (recs === null || "empty" in recs) return recs;
  let SA: string | undefined;
  const groups: { header: Fields | null; matches: Fields[] }[] = [];
  for (const rec of recs) {
    const f = first(rec);
    if ("SA" in f && SA === undefined) SA = f.SA;
    if ("ZA" in f) groups.push({ header: f, matches: [] });
    else if ("AA" in f) {
      if (!groups.length) groups.push({ header: null, matches: [] });
      groups[groups.length - 1]!.matches.push(matchFields(rec));
    }
  }
  return { empty: false, SA, groups };
}

/**
 * A match summary (df_sur): every record's fields in one object (each set is a record of its own keys), and the
 * match info as ordered `MIT`/`MIV` pairs (venue, city, …). `empty` when it holds nothing but `A1`.
 */
export function summary(body: unknown): Empty | ({ empty: false; info: { MIT: string; MIV: string | undefined }[] } & Record<string, unknown>) | null {
  const recs = parse(body);
  if (recs === null || "empty" in recs) return recs;
  const fields: Fields = {};
  const info: { MIT: string; MIV: string | undefined }[] = [];
  for (const rec of recs) {
    for (const [k, v] of rec) {
      if (k === "MIT") info.push({ MIT: v, MIV: undefined });
      else if (k === "MIV" && info.length && info[info.length - 1]!.MIV === undefined) info[info.length - 1]!.MIV = v;
      else if (!(k in fields)) fields[k] = v;
    }
  }
  return { ...fields, empty: false, info };
}

/** A single-record feed (dc_1): its fields. Empty answers give an empty object, which a Contract rejects. */
export function single(body: unknown): Fields | null {
  const recs = parse(body);
  if (recs === null) return null;
  if ("empty" in recs) return {};
  const out: Fields = {};
  for (const rec of recs) for (const [k, v] of rec) if (!(k in out)) out[k] = v;
  return out;
}

/**
 * Records nested by the keys that open a level, outermost first: `levels` ["SE", "SF"] with rows `SG` turns
 * `SE÷Match¬~SF÷Service¬~SG÷Aces¬…` into `[{ SE: "Match", items: [{ SF: "Service", items: [{ SG: "Aces", … }] }] }]`.
 * One record may open several levels (`HA÷Set 1¬HB÷Point by point - Set 1¬`); its other fields go to its row when
 * it holds the row key, else to the deepest level it opened. A row before its levels opened lands in a level whose
 * key is missing, which a Contract rejects. A record with no level or row key (the list's end) is left out.
 */
function nested(recs: Pairs[], levels: string[], row: string): Record<string, unknown>[] {
  type Node = Record<string, unknown> & { items: unknown[] };
  const root: Node = { items: [] };
  const open: Node[] = [root]; // open[d + 1] is the node at level d
  const child = (depth: number): Node => {
    while (open.length <= depth) {
      const node: Node = { items: [] };
      open[open.length - 1]!.items.push(node);
      open.push(node);
    }
    return open[depth]!;
  };
  for (const rec of recs) {
    const f = first(rec);
    const rest = Object.fromEntries(Object.entries(f).filter(([k]) => !levels.includes(k)));
    let deepest: Node | undefined;
    levels.forEach((key, depth) => {
      if (!(key in f)) return;
      const parent = child(depth);
      open.length = depth + 1;
      deepest = { [key]: f[key], items: [] };
      parent.items.push(deepest);
      open.push(deepest);
    });
    if (row in f) child(levels.length).items.push(rest);
    else if (deepest) Object.assign(deepest, rest);
  }
  return root.items as Record<string, unknown>[];
}

/** Match statistics (df_st): periods `SE`, groups `SF`, rows `SG` with `SH`/`SI`. */
export function statistics(body: unknown): Empty | { empty: false; periods: Record<string, unknown>[] } | null {
  const recs = parse(body);
  if (recs === null || "empty" in recs) return recs;
  return { empty: false, periods: nested(recs, ["SE", "SF"], "SG") };
}

/** Point by point (df_mh): sets `HA`, sections `HB` (the games, a tiebreak), rows `HC`. */
export function points(body: unknown): Empty | { empty: false; sets: Record<string, unknown>[] } | null {
  const recs = parse(body);
  if (recs === null || "empty" in recs) return recs;
  return { empty: false, sets: nested(recs, ["HA", "HB"], "HC") };
}

/** Head-to-head (df_hh): tabs `KA` (surfaces), sections `KB`, rows `KC`. */
export function headToHead(body: unknown): Empty | { empty: false; SA: string | undefined; tabs: Record<string, unknown>[] } | null {
  const recs = parse(body);
  if (recs === null || "empty" in recs) return recs;
  const SA = recs.map(first).find((f) => "SA" in f)?.SA;
  return { empty: false, SA, tabs: nested(recs, ["KA", "KB"], "KC") };
}

/**
 * A tournament draw (dr_): the first record names the slots (`PA`, `PID`, `PIC`, `PS`, `i_value|…`) and rounds
 * (`RN`); then one record per match, where `RI` (the round) starts a round and holds for the records after it.
 */
export function draw(body: unknown): Empty | { empty: false; head: Fields; rows: Fields[] } | null {
  const recs = parse(body);
  if (recs === null || "empty" in recs) return recs;
  const [head, ...rest] = recs.map(first);
  let round: string | undefined;
  const rows = rest
    .filter((f) => !Object.keys(f).every((k) => k === "A1"))
    .map((f) => {
      if (f.RI !== undefined) round = f.RI;
      return round === undefined ? f : { ...f, RI: round };
    });
  return { empty: false, head: head!, rows };
}

/** `0_Name A.|1_Name B.` → `[["0", "Name A."], ["1", "Name B."]]`, in the feed's order: a draw's slot and round lists. */
export function slotList(value: string | undefined): [string, string][] {
  return (value ?? "").split("|").flatMap((part) => {
    const at = part.indexOf("_");
    return at > 0 ? [[part.slice(0, at), part.slice(at + 1)] as [string, string]] : [];
  });
}

/** The same lists by slot. */
export const slots = (value: string | undefined): Record<string, string> => Object.fromEntries(slotList(value));

/**
 * A ranking (ran_): tags opened by `TS` and closed by `TE`, each holding `PT`/`PV` (name, value) pairs. The header
 * tag `HD` names the title (`TE`) and date (`DA`); each `RW` tag is a row, its pairs by name.
 */
export function ranking(body: unknown): Empty | { empty: false; header: Fields; rows: Fields[] } | null {
  const recs = parse(body);
  if (recs === null || "empty" in recs) return recs;
  const header: Fields = {};
  const rows: Fields[] = [];
  const open: string[] = [];
  let pt: string | undefined;
  let row: Fields | undefined;
  for (const [k, v] of recs.flat()) {
    if (k === "TS") {
      open.push(v);
      if (v === "RW") row = {};
    } else if (k === "TE") {
      if (open.pop() === "RW" && row) rows.push(row), (row = undefined);
    } else if (k === "PT") pt = v;
    else if (k === "PV" && pt !== undefined) {
      if (row) row[pt] = v;
      else if (open.includes("HD") && !(pt in header)) header[pt] = v;
      pt = undefined;
    }
  }
  return { empty: false, header, rows };
}

/** `prefix + id`, or undefined without an id (a `needs` pick on a day that has no such match). */
export const withId = (prefix: string, id: string | undefined, suffix = "") => (id ? `${prefix}${id}${suffix}` : undefined);
