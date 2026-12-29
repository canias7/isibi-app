// A CONNECTOR'S SIGN-IN CANCELLED AT THE SERVICE TOO, WHEN THE LAST SIDE LETS GO OF IT (2026-12-29). Disconnect took the sign-in off
// this site, and the service still listed Go Farther as signed in. Now the service is told (RFC 7009), where its settings say how, as the
// desktop app does for its own (container/local-mcp-oauth.mjs revokeAndClear). It is done after the answer: a service that is slow, down
// or refuses never holds up or fails a disconnect.
import { unseal } from "./coder-github.mjs";
import { cancelSignIn, discover, signInsHeld } from "./coder-mcp.mjs";

const opened = async (env, x) => { try { return (await unseal(env, x.box)).oauth || null; } catch { return null; } };
/** Whether cancelling `o` could end `x` as well: a service such as Google ends all one person gave one app. */
const together = (o, x) => !!x && x.endpoint === o.endpoint && ((x.client || {}).id || "") === ((o.client || {}).id || "") && !(x.who && o.who && x.who !== o.who);

/** The sign-ins of `before` that are in `after` no more (both signInsHeld's), each cancelled at its service. → how many were taken. Never throws. */
export async function cancelLetGo(env, before, after, { fetchFn = fetch } = {}) {
  let n = 0;
  try {
    const gone = [...before].filter(([k]) => !after.has(k)).map(([, x]) => x);
    if (!gone.length) return 0;
    const kept = (await Promise.all([...after.values()].map((x) => opened(env, x))));
    await Promise.all(gone.map(async (x) => {
      const o = await opened(env, x);
      if (!o || kept.some((k) => together(o, k))) return;
      // (One signed in before its address was kept with it: looked up now, and used only if it is the same sign-in server.)
      if (typeof o.revoke !== "string") { const w = await discover(x.url, "", { fetchFn, signInMs: 5000 }).catch(() => null); o.revoke = w && w.token === o.endpoint ? w.revoke : ""; }
      if (await cancelSignIn(o, { fetchFn })) n++;
    }));
  } catch (e) { console.log("connector sign-out: " + String((e && e.name) || "failed")); }
  return n;
}
/** `work()`, which may take connectors off a person's lists; then what no side has any more is cancelled, behind the answer (`later`: ctx.waitUntil). */
export async function lettingGo(env, bucket, uid, work, { fetchFn = fetch, later = null } = {}) {
  const before = await signInsHeld(bucket, uid).catch(() => new Map()), r = await work();
  if (before.size) { const p = signInsHeld(bucket, uid).then((after) => cancelLetGo(env, before, after, { fetchFn })).catch(() => 0); if (later) later(p); }
  return r;
}
/** The way a request leaves work behind its answer, or null where there is none (a test): it is then left to finish by itself. */
export const behind = (ctx) => (ctx && typeof ctx.waitUntil === "function" ? (p) => ctx.waitUntil(p) : null);
