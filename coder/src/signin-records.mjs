// A SIGN-IN'S TWO SHORT RECORDS (Apple, Google, GitHub: coder-oauth.mjs; through a company: team-sso.mjs), each with its end (`x`), looked at when it is read:
//   coder/oauth/flow/<state>.json   one that was begun: 10 minutes, used once. Sealed as the next (2026-12-29)
//   coder/oauth/done/<id>.json      one that is finished, until its page takes it: 3 minutes, once. Sealed since 2026-12-29 ({ x, box }) with a
//                                   key made from the one the connectors' sign-ins use; one kept by the version before is read as it is, until its end.
// What nobody came back for is taken away by the Worker's timer (worker.js `scheduled`), some at a time.
import { seal, unseal } from "./coder-github.mjs";

export const FLOW_MS = 10 * 60 * 1000, DONE_MS = 3 * 60 * 1000;
export const flowKey = (state) => "coder/oauth/flow/" + state + ".json", doneKey = (id) => "coder/oauth/done/" + id + ".json";
const TYPE = { httpMetadata: { contentType: "application/json" } };

/** Its own key, made from CODER_TOKEN_KEY as the sign-in proof's is (coder-auth.mjs proofKey), so it is there whenever a sign-in can be finished at all. */
async function keyed(env) {
  const secret = String(env.CODER_TOKEN_KEY || ""), enc = new TextEncoder();
  if (secret.length < 32) throw new Error("no key");
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return { CODER_TOKEN_KEY: btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode("coder-signin-done-v1"))))) };
}
/** One that was begun, kept for its way back. False when it can't be sealed: then nothing is kept, and the sign-in does not start. */
export const keepFlow = (env, state, rec, now = Date.now()) => keep(env, flowKey(state), rec, now + FLOW_MS);
/** The one begun with this state, taken away as it is read (used once), or null. */
export async function takeFlow(env, state) {
  const key = flowKey(state), o = await env.CODER_BUCKET.get(key);
  if (!o) return null;
  const raw = await o.text().then(JSON.parse).catch(() => null);
  await env.CODER_BUCKET.delete(key);
  return openDone(env, raw);
}
/** A finished sign-in kept for its page. False when it can't be sealed: then nothing is kept. */
export const keepDone = (env, id, rec, now = Date.now()) => keep(env, doneKey(id), rec, now + DONE_MS);
async function keep(env, key, rec, x) {
  const box = await keyed(env).then((k) => seal(k, { ...rec, x })).catch(() => null);
  if (!box) return false;
  await env.CODER_BUCKET.put(key, JSON.stringify({ x, box }), TYPE);
  return true;
}
/** What either record holds, or null when it can't be opened. */
export async function openDone(env, raw) { return raw && raw.box ? keyed(env).then((k) => unseal(k, raw.box)).catch(() => null) : raw || null; }

/** Every how many minutes the timer looks, how many go at once from each folder, and how many pages of names it reads for them. */
export const SWEEP_EVERY = 10, SWEEP_MAX = 500, SWEEP_PAGES = 4;
/** Takes away the records well past their end (twice their time, by when they were written; none is opened). → how many went. */
export async function sweepSignInRecords(env, now = Date.now()) {
  if (!env || env.CODER_ON !== "on" || !env.CODER_BUCKET || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY || Math.floor(now / 60_000) % SWEEP_EVERY) return 0;
  let gone = 0;
  for (const [prefix, ms] of [["coder/oauth/flow/", FLOW_MS], ["coder/oauth/done/", DONE_MS]]) {
    const old = [];
    for (let cursor, n = 0; n < SWEEP_PAGES && old.length < SWEEP_MAX; n++) {
      const page = await env.CODER_BUCKET.list({ prefix, limit: SWEEP_MAX, ...(cursor ? { cursor } : {}) });
      for (const o of page.objects || []) if (o.uploaded && now - new Date(o.uploaded).getTime() > 2 * ms) old.push(o.key);
      if (!page.truncated || !(cursor = page.cursor)) break;
    }
    if (old.length) { await env.CODER_BUCKET.delete(old.slice(0, SWEEP_MAX)); gone += Math.min(old.length, SWEEP_MAX); }
  }
  return gone;
}
