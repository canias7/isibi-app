// THE HARD STOP OF A PAID TEST RUN (2026-12-22, the gap pass). Shared by the live suites whose own budget was only looked at
// between scenarios (helpers, web, askyou, tasks, chats and files -ai-live.mjs, and the real app's app-ai-live.mjs): looked at
// before EVERY model call, so a run ends midway in a scenario rather than pass its cap. Room is kept for each call already on its
// way and for the next one, at the price of the dearest call so far.
//   the cap: <PREFIX>_MAX_USD, never over $1.20; "usd=0.6" among the scenarios lowers it for one press (never raises it).
//   a call whose price xAI doesn't say is counted high, from its tokens; one that was cut off before its answer came, at the
//   dearest call's price (`unseen`).
const CAP = 1.2;
export function paidStop({ max, only = [], note = () => {} } = {}) {
  const lower = only.map((x) => /^usd=(\d*\.?\d+)$/.exec(x)).filter(Boolean).map((m) => Number(m[1]));
  const limit = Math.min(CAP, Number(max) > 0 ? Number(max) : CAP, ...lower);
  const s = { limit, over: false, spent: 0, unseen: 0, dearest: 0.04, flying: 0 };
  const room = () => (s.flying + 1) * s.dearest * 1.2;
  /** Before a call: null (go, and call after() once it has ended), or the answer to give in its place. */
  s.before = () => {
    if (s.over || s.spent + s.unseen + room() > limit) {
      if (!s.over) note("THE HARD STOP: $" + (s.spent + s.unseen).toFixed(3) + " of $" + limit + " spent, " + s.flying + " calls on their way; no further call is made.");
      s.over = true;
      return new Response(JSON.stringify({ error: { message: "the test's budget is spent" } }), { status: 400, headers: { "content-type": "application/json" } });
    }
    s.flying++;
    return null;
  };
  /** A call ended: its usage as xAI gave it (null: it was cut off). Returns the price in xAI's ticks. */
  s.after = (u) => {
    s.flying = Math.max(0, s.flying - 1);
    if (!u) { s.unseen += s.dearest; return 0; }
    const ticks = Number(u.cost_in_usd_ticks) || ((Number(u.input_tokens) || 0) * 3e-6 + (Number(u.output_tokens) || 0) * 15e-6) * 1e10;
    s.spent += ticks / 1e10;
    s.dearest = Math.max(s.dearest, ticks / 1e10);
    return ticks;
  };
  /** May another scenario start? */
  s.full = () => s.over || s.spent + s.unseen + room() > limit;
  s.line = () => "hard stop $" + limit + (s.over ? " (reached)" : "") + (s.unseen ? " | cut-off calls counted at $" + s.unseen.toFixed(3) + " more, not in xAI's count" : "");
  return s;
}
/** The scenarios asked for, without "all" and "usd=…". */
export const scenariosOf = (only) => only.filter((x) => !/^usd=/.test(x));
/** The scenarios in the order they were asked for (the riskiest first), so what the stop cuts is what was named last. */
export const asAsked = (list, only) => (only.length ? [...list].sort((a, b) => only.indexOf(a.id) - only.indexOf(b.id)) : list);
