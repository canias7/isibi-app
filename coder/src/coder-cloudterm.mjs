// A CLOUD CHAT'S TERMINAL, THE WORKER'S PART (2026-12-25): /projects/<id>/term. The chat is already known to be this account's own
// (coder-routes.mjs reads it from the account's folder); this file only passes on, to that chat's own computer, what its owner's page asks:
//
//   GET  term            the open terminals; never wakes a sleeping computer
//   GET  term/stream     what they print, as it comes
//   POST term/open       a new one (this wakes the computer), with the chat's environment as a message gets it: its variables, its network,
//                        and where saved keys apply, never the keys (those are put in by this Worker: coder-egress.mjs)
//   POST term/input, term/resize, term/close
//
// WHAT IS TYPED IS NOT WRITTEN DOWN here either: not in the chat, not in a record, not in a log.
//
// WHILE A TERMINAL IS OPEN its commands may use the saved keys and `gh` between messages, as a background command's may: a small record,
// coder/<uid>/<chat>/term.json, says until when. Never in a chat whose last job was started from GitHub, whose words strangers can write.
import { egressPass, machineKeyRules, EGRESS_PATH } from "./coder-egress.mjs";
import { readEnvData, envIdOf } from "./coder-environments.mjs";
import { termKey, TERM_KEYS_MS } from "./coder-termkeys.mjs";
import { putJson, getJson } from "./coder-store.mjs";

export const TERM_INPUT_MAX = 64 * 1024;
const NO_ANSWER = "Your cloud computer did not answer. Try again.";
export const NO_FOLDER = "The terminal opens in the chat’s folder, and this chat doesn’t have one yet. Send it a message first.";
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** The chat's environment as its computer needs it for a terminal. */
async function setupFor({ env, bucket, uid, id, meta }) {
  const setup = await readEnvData(env, bucket, uid, await envIdOf(bucket, uid, meta));
  if (meta.jobFromGithub === true) { setup.vars = {}; setup.secrets = []; }
  const turn = Number(meta.turn) || 0, chat = uid + "/" + id;
  return {
    setup: { vars: setup.vars, network: setup.network }, secrets: machineKeyRules(setup.secrets), repo: meta.repo || "", repos: (Array.isArray(meta.repos) ? meta.repos : []).map((r) => r && r.repo).filter(Boolean),
    egress: { url: String(env.CODER_PUBLIC_URL || "https://gofarther.dev").replace(/\/+$/, "") + EGRESS_PATH, chat, turn, pass: await egressPass(env, chat, turn) },
  };
}

export async function cloudTerm({ request, url, env, bucket, uid, id, meta, what = "", call, now = Date.now }) {
  if (meta.where === "local" || meta.kind === "gloopy") return json({ error: "This chat has no cloud terminal." }, 409);
  const ask = async (path, body) => {
    const r = await call(path, body === undefined ? { method: "GET" } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project: id, ...body }) }).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    if (d && d.waiting === true) return { bad: json({ error: d.error || "Your cloud computer could not be started.", waiting: true, why: d.why }, 503) };
    if (!d || !r.ok) return { bad: json({ error: r && r.status === 404 ? "Your cloud computer needs its update for this. It gets it the next time it starts." : NO_ANSWER }, 502) };
    return { d };
  };
  const mayUse = async (first) => {
    if (meta.jobFromGithub === true) return;
    const t = now(); if (!first) { const was = await getJson(bucket, termKey(uid, id), null).catch(() => null); if (was && was.turn === meta.turn && was.until - t > TERM_KEYS_MS / 2) return; }
    await putJson(bucket, termKey(uid, id), { turn: Number(meta.turn) || 0, until: t + TERM_KEYS_MS }).catch(() => {});
  };
  if (request.method === "GET" && !what) { const r = await ask("/term?project=" + id); return r.bad || json(r.d); }
  if (request.method === "GET" && what === "stream") {
    const at = String(url.searchParams.get("at") || "").replace(/[^a-z0-9.,-]/g, "").slice(0, 1500);
    if (at) await mayUse(false);
    const r = await call("/term/stream?project=" + id + "&at=" + at, { method: "GET" }).catch(() => null);
    if (r && r.ok && r.body && /^text\/event-stream/.test(r.headers.get("content-type") || "")) return new Response(r.body, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" } });
    const d = r ? await r.json().catch(() => null) : null;
    return d && d.asleep === true ? json({ ok: true, asleep: true }) : json({ error: (d && d.waiting === true && d.error) || NO_ANSWER }, 502);
  }
  if (request.method !== "POST" || !["open", "input", "resize", "close"].includes(what)) return json({ error: "not found" }, 404);
  let b; try { b = (await request.json()) || {}; } catch { b = {}; }
  const term = String(b.id || ""); if (!/^[a-z0-9-]{6,60}$/.test(term)) return json({ error: "bad request" }, 400);
  if (what === "input") {
    if (typeof b.data !== "string" || b.data.length > TERM_INPUT_MAX) return json({ error: "That is too much to paste at once." }, 413);
    const r = await ask("/term/input", { id: term, from: String(b.from || ""), seq: Number(b.seq) || undefined, data: b.data }); return r.bad || json(r.d);
  }
  if (what !== "open") { const r = await ask("/term/" + what, { id: term, cols: Number(b.cols), rows: Number(b.rows) }); return r.bad || json(r.d); }
  if (meta.archived) return json({ error: "This chat is archived. Unarchive it to open a terminal." }, 409);
  await mayUse(true);
  const r = await ask("/term/open", { id: term, cols: Number(b.cols), rows: Number(b.rows), ...(await setupFor({ env, bucket, uid, id, meta })) });
  if (r.bad) return r.bad;
  if (r.d.ok !== true) return json({ error: r.d.why === "no-folder" ? NO_FOLDER : r.d.full ? r.d.why : "The terminal couldn’t start: " + String(r.d.why || "no reason given").slice(0, 300).replace(/\.$/, "") + "." }, 409);
  return json(r.d);
}
