// The site this CLI skill wraps: Flashscore's public feeds (global.flashscore.ninja/2/x/feed/<feed>), which
// www.flashscore.com's pages read. No sign-in; every feed call needs the `x-fsign` header, whose value the site's
// core script names (bootstrap). Never store personal data.
import { defineSite, type Auth } from "./runtime/site";
import { Failure } from "./runtime/envelope";
import { driftFingerprint } from "./runtime/fingerprint";

const WRITES = "Flashscore accounts, favourites and anything sent to the site are the user's own";
// The user-agent says what this is rather than claiming a Chrome it is not.
const UA = "flashscore-plugin (+https://github.com/hoaj/flashscore-plugin)";
const PAGE = "https://www.flashscore.com/tennis/";
const CORE = /\/x\/js\/core_2_\d+\.js/;
const SIGN = /"feed_sign":"([^"]+)"/;

/** A changed page or core script is Drift of bootstrap, not a bug: the Fingerprint names what it looked for. */
const bootstrapDrift = (what: string, why: string) =>
  new Failure("drift", `bootstrap: ${why}.`, {
    fingerprint: driftFingerprint({ plugin: "flashscore", skill: "flashscore" }, "bootstrap", "html", what, "no_match"),
    diff: [{ path: what, code: "no_match" }],
  });

/** The core script's path in the tennis page, and the feed sign in that script (exported for the tests). */
export const findCore = (html: string) => CORE.exec(html)?.[0];
export const findSign = (js: string) => SIGN.exec(js)?.[1];

export default defineSite({
  plugin: "flashscore",
  skill: "flashscore",
  repo: "hoaj/flashscore-plugin",
  version: "0.1.1",
  generatedWith: "0.37.0",
  origin: "https://global.flashscore.ninja",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`. add-skill
  // asks; false keeps the skill out of it (a site that must not see traffic from CI, a short-lived sign-in).
  dailyCheck: true,
  // When the site refuses plain fetch but answers a browser (a 403 or a challenge page where the
  // Capture saw JSON), send every request from a Chrome tab on the site instead. Slower: Chrome
  // starts once per run. browserWindow: true when it also refuses headless Chrome (check --writes's triggers too).
  // transport: "browser",
  headers: { "user-agent": UA },
  // The feeds answer 401 without the right x-fsign. The tennis page names the core script, which holds it as
  // "feed_sign". A rotated sign makes a feed answer 401: the runtime then reruns this and retries once, and a
  // second 401 is auth Drift.
  bootstrap: async (ctx) => {
    const page = await ctx.fetch(PAGE, { headers: { "user-agent": UA } });
    if (!page.ok) throw new Failure("network", `www.flashscore.com isn't responding (HTTP ${page.status}).`);
    const core = findCore(await page.text());
    if (!core) throw bootstrapDrift("core_script", "the tennis page no longer names its core script (/x/js/core_2_<build>.js)");
    const script = await ctx.fetch(`https://static.flashscore.com${core}`, { headers: { "user-agent": UA } });
    if (!script.ok) throw new Failure("network", `static.flashscore.com isn't responding (HTTP ${script.status}).`);
    const sign = findSign(await script.text());
    if (!sign) throw bootstrapDrift("feed_sign", "the core script no longer holds feed_sign");
    return { headers: { "x-fsign": sign } };
  },
  // A public site that shows a busy signed-out visitor its sign-in page instead of the content.
  // Name it, and it exits 5 (blocked "sign-in-wall") instead of Drift:
  // signInWall: { paths: ["/login"], selector: "form#login" },
  // A site that serves an item from one of its own other domains and redirects a read there (an item on
  // its country domain): name those hosts, or such a redirect is Drift. Matched against the whole host
  // name, as if written ^(?:…)$, so it never matches part of one; https and reads only:
  // redirectHosts: /www\.example\.(dk|se)/,
  // Non-GET requests the pages send that change no data (token refresh, post-login), so
  // check --writes lets them through; every other non-GET is aborted while a trigger runs.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says: what the maintainer decided
  // it must never do (place an order, pay, delete the account). { method?, path, why } or
  // { graphql, why }; see the generator's reference/contracts.md.
  never: [
    { method: "POST", path: "/*", why: WRITES },
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
  ],
  accounts: async () => [],
});
