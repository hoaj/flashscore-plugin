// Flashscore's feeds are no official public API, so calls are paced: each feed request starts at least
// GAP_MS after the previous one started, across commands in one process (an MCP server, `check`).
//
// Every Operation's `rest.query` calls `pace()`. The runtime builds a request (and so calls `query`) right before
// it sends it, and `query` must return at once, so this waits synchronously. A command sends one call at a time,
// so nothing else is held up.

export const GAP_MS = 1000;

/** The clock pace() reads and waits on; tests replace it. */
export const clock = { now: Date.now, sleep: (ms: number) => Bun.sleepSync(ms) };

let last = 0;

/** Waits until GAP_MS have passed since the previous call's start, then marks this one. */
export function pace(): void {
  const wait = last + GAP_MS - clock.now();
  if (wait > 0) clock.sleep(wait);
  last = clock.now();
}
