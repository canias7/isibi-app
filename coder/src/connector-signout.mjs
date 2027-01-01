// A CONNECTOR'S SIGN-IN CANCELLED AT THE SERVICE TOO, WHEN THE LAST SIDE LETS GO OF IT (2026-12-29). Disconnect took the sign-in off
// this site, and the service still listed Go Farther as signed in. Now the service is told (RFC 7009), where its settings say how, as the
// desktop app does for its own (container/local-mcp-oauth.mjs revokeAndClear). It is done after the answer: a service that is slow, down
// or refuses never holds up or fails a disconnect.
import { unseal } from "./coder-github.mjs";
import { cancelSignIn, discover, signInsHeld, whoSigned } from "./coder-mcp.mjs";
import { isPlace, teamOf } from "./team-place.mjs";
import { team } from "./team-ledger.mjs";
import { teamsOn } from "./plan-config.mjs";
import { listOf } from "./team-one.mjs";
import { openSessions } from "./connector-sessions.mjs";

const opened = async (env, x) => { try { return (await unseal(env, x.box)).oauth || null; } catch { return null; } };
const sameApp = (o, x) => !!x && x.endpoint === o.endpoint && ((x.client || {}).id || "") === ((o.client || {}).id || "");
/** Whether two sign-ins are known to be of two people or accounts: by who signed in, or by the address each service said. */
const others = (o, x, a, b) => !!(o.who && x.who ? o.who !== x.who : /@/.test(a.as || "") && /@/.test(b.as || "") && a.as.toLowerCase() !== b.as.toLowerCase());
/**
 * The sign-in that cancelling `o` (of `x`) could end as well, or null: a service such as Google ends all that one person gave one app. Where only
 * who signed in isn't known, the service is asked now, as when a second account is added. What still can't be told is taken for the same.
 */
async function sharer(o, x, kept, { fetchFn }) {
  const near = kept.filter((k) => k.o && sameApp(o, k.o) && !others(o, k.o, x, k.x));
  if (!near.length || near.some((k) => o.who && k.o.who)) return near[0] || null;
  const w = await discover(x.url, "", { fetchFn, signInMs: 3000 }).catch(() => null);
  if (!w || w.token !== o.endpoint || !(w.userinfo || w.me)) return near[0];
  // (Both asked the same way: what was kept may have a workspace in it that is not said again.)
  const who = async (y) => (await whoSigned({ access_token: y.access, scope: y.scopes }, w, y.client || {}, { fetchFn, ask: true }).catch(() => ({}))).who || "", me = await who(o);
  if (!me) return near[0];
  for (const k of near) { const them = await who(k.o); if (!them || them === me) return k; }
  return null;
}

/** What the same person's other places hold (Personal, and theirs in a team): signed in to with the same account there, one of these may be the same sign-in too. 2026-12-30. */
async function heldElsewhere(env, uid) {
  if (!uid || !teamsOn(env)) return [];
  const bucket = env.CODER_BUCKET, me = isPlace(uid) ? ((await team(env, teamOf(uid), "seats", {})).seats.find((p) => p.place === uid) || {}).uid : uid;
  if (!me) return [];
  const all = [me, ...(await Promise.all((await listOf(bucket, me)).teams.map(async (id) => ((await team(env, id, "seats", { uid: me })).seats[0] || {}).place)))].filter((x) => x && x !== uid);
  return (await Promise.all(all.map(async (x) => [...(await signInsHeld(bucket, x)).values()]))).flat();
}

/**
 * The sign-ins of `before` that are in `after` no more (both signInsHeld's), each cancelled at its service. → how many were taken. Never throws.
 * `first`: waited for before anything is cancelled: the chats' sessions with those apps, ended with the sign-in while it is still good.
 * `left(l)`: as soon as it is known, those that are not cancelled because another connector here may be using the same one: [{ name, other }].
 * `uid`: whose they were, so that what they have in their other places goes on (heldElsewhere).
 */
export async function cancelLetGo(env, before, after, { fetchFn = fetch, left = null, first = null, uid = "" } = {}) {
  let n = 0;
  try {
    const gone = [...before].filter(([k]) => !after.has(k)).map(([, x]) => x);
    if (!gone.length) return 0;
    const kept = await Promise.all([...after.values(), ...(await heldElsewhere(env, uid))].map(async (x) => ({ x, o: await opened(env, x) })));
    const all = await Promise.all(gone.map(async (x) => { const o = await opened(env, x); return { x, o, by: o ? await sharer(o, x, kept, { fetchFn }) : null }; }));
    if (left) left(all.filter((g) => g.by).map((g) => ({ name: g.x.name || "", other: g.by.x.name || "" })));
    await first;
    await Promise.all(all.map(async ({ x, o, by }) => {
      if (!o || by) return;
      // (One signed in before its address was kept with it: looked up now, and used only if it is the same sign-in server.)
      if (typeof o.revoke !== "string") { const w = await discover(x.url, "", { fetchFn, signInMs: 5000 }).catch(() => null); o.revoke = w && w.token === o.endpoint ? w.revoke : ""; }
      if (await cancelSignIn(o, { fetchFn })) n++;
    }));
  } catch (e) { console.log("connector sign-out: " + String((e && e.name) || "failed")); }
  return n;
}
/** How long an answer waits to know whether a sign-in stays at its service; the service itself may take longer, behind it. */
const TELL_MS = 4000;
/**
 * `work()`, which may take connectors off a person's lists; then what no side has any more is cancelled, behind the answer (`later`: ctx.waitUntil).
 * `all`: their other places are let go of as well (the account is deleted). `tell(l)`: before it returns, those that stay signed in at their service (cancelLetGo's `left`), for the page to say.
 */
export async function lettingGo(env, bucket, uid, work, { fetchFn = fetch, later = null, tell = null, all = false } = {}) {
  const [before, end] = await Promise.all([signInsHeld(bucket, uid).catch(() => new Map()), openSessions(env, bucket, uid, { fetchFn })]), r = await work(), first = end();
  if (!before.size) { if (later) later(first); return r; }
  let known = () => {}; const said = new Promise((ok) => { known = ok; });
  const p = signInsHeld(bucket, uid).then((after) => cancelLetGo(env, before, after, { fetchFn, left: known, first, uid: all ? "" : uid })).then((n) => first.then(() => n)).catch(() => 0).finally(() => known([]));
  if (later) later(p);
  if (tell) { let t; tell(await Promise.race([said, new Promise((ok) => { t = setTimeout(() => ok([]), TELL_MS); })])); clearTimeout(t); }
  return r;
}
/** The way a request leaves work behind its answer, or null where there is none (a test): it is then left to finish by itself. */
export const behind = (ctx) => (ctx && typeof ctx.waitUntil === "function" ? (p) => ctx.waitUntil(p) : null);
