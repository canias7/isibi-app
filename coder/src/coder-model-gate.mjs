// YOUR GROK KEY NEVER ENTERS CODER'S MACHINE (owner, 2026-11-07, "ok" to the
// plan: 1. the Grok key out of the machine, 2. each machine its own lock key,
// 3. a sealed network room, 4. the master key inside it). Like Claude Code,
// whose credentials stay outside the session's VM: the machine is given only a
// short pass for its chat's job, and sends each AI call here; the Worker checks
// the pass, adds the key and passes the call on to xAI. A command on the
// machine, even one with the master key, could at most make AI calls for its
// own chat's job until the pass ends, never take the key itself.
import { bodyUpTo } from "./host-cloud.mjs";
import { chatShut } from "./team-place.mjs";
import { CODER_ENDPOINT, CODER_MODELS, coderModel } from "../container/coder-model.mjs";
import { metered } from "./plan-meter.mjs";

export const MODEL_PATH = "/api/coder/model";
/**
 * THE PROMPT CACHE'S KEY FOR A CHAT (owner, 2026-11-10: "I want to do something kind of cache [for] the model"). xAI caches
 * the start of a request it has seen; its docs: "For the Responses API, use the `prompt_cache_key` field" (it sends every
 * request with the same key to the same server, where the cache is), "a UUID or your application's session ID works well";
 * without one "requests can land on a cold server" and pay the full input price. Cached input costs a quarter of it
 * ($0.50 for $2.00 a million tokens on grok-4.7). One key per chat, made here from the chat the pass is for, so every call
 * of the chat (Coder's, its checker's, its summaries) carries it, from any machine, and no machine can choose another
 * chat's: a hash, so xAI is never shown the account or the chat's name.
 */
export async function cacheKeyFor(chat) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode("coder-cache-v1|" + chat)));
  return "coder-" + [...d.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** A pass lasts 3 hours: a job works 45 minutes at most, after a setup of up to 5. */
export const MODEL_PASS_MS = 3 * 60 * 60 * 1000;
/** The largest AI call taken (a conversation with pictures). */
export const MODEL_BODY_MAX = 30 * 1024 * 1024;
/**
 * DOES THIS CALL NAME A CACHE KEY OF ITS OWN (`"prompt_cache_key"` as a key: after `{` or `,`, spaces aside)? In a JSON
 * string a quote is always `\"`, so the words inside a message (a file of Coder's own code, read) never count.
 */
export function namesCacheKey(b) {
  const word = enc.encode('"prompt_cache_key"');
  for (let i = b.indexOf(34); i >= 0; i = b.indexOf(34, i + 1)) {
    let k = 0;
    while (k < word.length && b[i + k] === word[k]) k++;
    if (k < word.length) continue;
    let j = i - 1;
    while (j >= 0 && (b[j] === 32 || b[j] === 9 || b[j] === 10 || b[j] === 13)) j--;
    if (j >= 0 && (b[j] === 123 || b[j] === 44)) return true;
  }
  return false;
}

const enc = new TextEncoder();

/**
 * THE AI CALL, CHECKED AND PASSED ON AS ITS BYTES (2026-12-18), for both routes that add the server's Grok key: Coder's
 * machine's (handleModel) and a local chat's runner's (coder-local.mjs handleLocalModel). Shared, so both keep the Worker's
 * memory small (2026-11-14: a call with a chat's pictures is up to 30 MB, and parsing it whole, then writing it out again,
 * held far more than a Worker has) and both send xAI only what Coder's runner itself asks for.
 *
 * The call's top level is walked once, without making the big parts (instructions, input) into strings: each field's name
 * and where its value lies. Only the fields the runner's request has (coderSend in container/coder-model.mjs) are kept, in
 * the order they came; the small ones are read and checked, the big ones passed on as their bytes:
 *   model                 one of Coder's models
 *   instructions, input   as they are (the conversation)
 *   tools                 function tools and xAI's web search only (Coder's WebSearch tool); any other kind of xAI tool,
 *                         which xAI would run and bill on its side, is left out
 *   tool_choice           "auto", "none", "required" or one named function
 *   max_turns             1 to MODEL_MAX_TURNS (the web search's own limit, container/coder-websearch.mjs SEARCH_MAX_USES)
 *   parallel_tool_calls   true or false
 *                         (a call with the web search always has both, as the runner sends them: at most MODEL_MAX_TURNS turns,
 *                         one search a turn, so what one call can cost has an end)
 *   include               only the web search's own MODEL_INCLUDE entries
 *   store                 always false
 *   reasoning             { effort } with one of the model's effort levels
 *   stream                true or false
 * The runner sends no output-token limit, so none is passed on (xAI's own limit for the model holds). Anything else is
 * left out, and the chat's own cache key (prompt_cache_key) is put first, in place of any the call had.
 * → { bytes, searches } to send on (`searches`: the most searches of the web it may make), or { error, status } to answer.
 */
export const MODEL_MAX_TURNS = 8;
export const MODEL_INCLUDE = Object.freeze(["web_search_call.action.sources", "no_inline_citations"]);
const TOOL_CHOICES = new Set(["auto", "none", "required"]);
const SMALL_MAX = 64 * 1024;
const TOOLS_MAX = 8 * 1024 * 1024;
const WS = (c) => c === 32 || c === 9 || c === 10 || c === 13;
const PRIMITIVE = /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)$/;
/** The index just past the string that starts at `i` (a quote), or -1. */
function endOfString(b, i) {
  for (let j = i + 1; ;) {
    const q = b.indexOf(34, j);
    if (q < 0) return -1;
    let n = 0;
    for (let k = q - 1; k > i && b[k] === 92; k--) n++;
    if (n % 2 === 0) return q + 1;
    j = q + 1;
  }
}
/** The index just past the JSON value that starts at `i`, or -1 when it is not one. */
function endOfValue(b, i) {
  const c = b[i];
  if (c === 34) return endOfString(b, i);
  if (c === 123 || c === 91) {
    const open = [c];
    let j = i + 1;
    while (open.length) {
      if (j >= b.length) return -1;
      const x = b[j];
      if (x === 34) { j = endOfString(b, j); if (j < 0) return -1; continue; }
      if (x === 123 || x === 91) open.push(x);
      else if (x === 125 || x === 93) { if (open.pop() !== (x === 125 ? 123 : 91)) return -1; }
      j++;
    }
    return j;
  }
  let j = i;
  while (j < b.length && !WS(b[j]) && b[j] !== 44 && b[j] !== 125 && b[j] !== 93) j++;
  return j > i && PRIMITIVE.test(new TextDecoder().decode(b.subarray(i, j))) ? j : -1;
}
/** The top level of a JSON object as [{ key, start, end }] (where each value lies), or null when it is not one. */
export function topFields(b) {
  let i = 0;
  const ws = () => { while (i < b.length && WS(b[i])) i++; };
  ws();
  if (b[i] !== 123) return null;
  i++;
  const out = [], seen = new Set();
  ws();
  if (b[i] === 125) { i++; ws(); return i === b.length ? out : null; }
  for (;;) {
    ws();
    if (b[i] !== 34) return null;
    const ke = endOfString(b, i);
    if (ke < 0 || ke - i > 200) return null;
    let key;
    try { key = JSON.parse(new TextDecoder().decode(b.subarray(i, ke))); } catch { return null; }
    // (A name twice: parsers differ on which one counts, so such a call is not taken.)
    if (seen.has(key)) return null;
    seen.add(key);
    i = ke; ws();
    if (b[i] !== 58) return null;
    i++; ws();
    const ve = endOfValue(b, i);
    if (ve < 0) return null;
    out.push({ key, start: i, end: ve });
    i = ve; ws();
    if (b[i] === 44) { i++; continue; }
    if (b[i] === 125) { i++; ws(); return i === b.length ? out : null; }
    return null;
  }
}
export function modelCallBody(body, { models, cacheKey, effortsFor = effortsOf }) {
  const bad = { error: "that AI call could not be read", status: 400 };
  const fields = topFields(body);
  if (!fields) return bad;
  const dec = new TextDecoder();
  const small = (f, max = SMALL_MAX) => { if (f.end - f.start > max) return undefined; try { return JSON.parse(dec.decode(body.subarray(f.start, f.end))); } catch { return undefined; } };
  const parts = [];
  const add = (key, bytesOrValue) => parts.push(enc.encode("," + JSON.stringify(key) + ":"), bytesOrValue instanceof Uint8Array ? bytesOrValue : enc.encode(JSON.stringify(bytesOrValue)));
  let model = "", effort = "", web = false, turns = 0, oneByOne;
  for (const f of fields) {
    const raw = body.subarray(f.start, f.end);
    switch (f.key) {
      case "model": { const m = small(f, 200); if (typeof m !== "string") return bad; model = m; add("model", raw); break; }
      case "instructions": case "input": add(f.key, raw); break;
      case "tools": {
        const t = small(f, TOOLS_MAX);
        if (!Array.isArray(t)) return f.end - f.start > TOOLS_MAX ? { error: "that AI call is too large", status: 413 } : bad;
        const kept = [];
        for (const x of t) {
          if (x && x.type === "function" && typeof x.name === "string") kept.push({ type: "function", name: x.name, ...(x.description !== undefined ? { description: x.description } : {}), ...(x.parameters !== undefined ? { parameters: x.parameters } : {}), ...(typeof x.strict === "boolean" ? { strict: x.strict } : {}) });
          else if (x && x.type === "web_search") {
            const fl = x.filters && typeof x.filters === "object" ? x.filters : null;
            const list = (k) => (fl && Array.isArray(fl[k]) ? fl[k].filter((d) => typeof d === "string").slice(0, 5) : []);
            const filters = list("allowed_domains").length ? { allowed_domains: list("allowed_domains") } : list("excluded_domains").length ? { excluded_domains: list("excluded_domains") } : null;
            kept.push({ type: "web_search", ...(filters ? { filters } : {}) }); web = true;
          }
        }
        add("tools", kept);
        break;
      }
      case "tool_choice": {
        const c = small(f);
        if (typeof c === "string" && TOOL_CHOICES.has(c)) add("tool_choice", c);
        else if (c && typeof c === "object" && c.type === "function" && typeof c.name === "string") add("tool_choice", { type: "function", name: c.name });
        break;
      }
      case "max_turns": { const n = small(f); if (Number.isInteger(n) && n > 0) add("max_turns", turns = Math.min(n, MODEL_MAX_TURNS)); break; }
      case "parallel_tool_calls": oneByOne = small(f); break; // (put last, below: what it is depends on the tools)
      case "stream": { const v = small(f); if (typeof v === "boolean") add(f.key, v); break; }
      case "include": { const v = small(f); const ok = Array.isArray(v) ? v.filter((x) => MODEL_INCLUDE.includes(x)) : []; if (ok.length) add("include", ok); break; }
      case "store": add("store", false); break;
      case "reasoning": {
        const r = small(f);
        const e = r && typeof r === "object" && typeof r.effort === "string" ? r.effort : "";
        if (!e) return bad;
        effort = e;
        add("reasoning", { effort: e });
        break;
      }
      default: break; // (prompt_cache_key, put first below, and anything the runner never sends.)
    }
  }
  if (web && !turns) add("max_turns", turns = MODEL_MAX_TURNS);
  if (web || typeof oneByOne === "boolean") add("parallel_tool_calls", web ? false : oneByOne);
  if (!models.has(model)) return { error: "not one of Coder's models", status: 403 };
  if (effort && !effortsFor(model).includes(effort)) return { error: "not one of the model's effort levels", status: 400 };
  const first = enc.encode("{\"prompt_cache_key\":" + JSON.stringify(cacheKey));
  const end = enc.encode("}");
  let n = first.length + end.length;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of [first, ...parts, end]) { out.set(p, at); at += p.length; }
  return { bytes: out, searches: web ? turns : 0 };
}
/** The effort levels a model takes (Coder's list; every listed level for a model set by CODER_MODEL and not on it). */
export const effortsOf = (model) => { const m = CODER_MODELS.find((x) => x.id === model); return m ? m.efforts : [...new Set(CODER_MODELS.flatMap((x) => x.efforts))]; };
const b64url = (buf) => { const b = new Uint8Array(buf); let s = ""; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const same = (a, b) => { a = String(a); b = String(b); if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
const answer = (error, status) => new Response(JSON.stringify({ error: { message: error } }), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...(status === 503 ? { "x-should-retry": "false" } : {}) } });

/** The pass for one chat's AI calls, for one turn, until a time: only the Worker can make it (CODER_TOKEN_KEY). */
export async function modelPass(env, chat, turn, until) {
  const raw = String((env && env.CODER_TOKEN_KEY) || "");
  if (raw.length < 32 || (await chatShut(env, chat))) return "";
  const k = await crypto.subtle.importKey("raw", enc.encode("coder-model-v1|" + raw), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", k, enc.encode("model:" + chat + ":" + turn + ":" + until)));
}

/** WHAT THE MACHINE IS GIVEN for a job's AI calls: this address and the pass. Never the key. */
export async function modelAccess(env, uid, id, turn, now = Date.now()) {
  const until = now + MODEL_PASS_MS, chat = uid + "/" + id;
  const pass = await modelPass(env, chat, turn, until);
  if (!pass) return null;
  const base = String(env.CODER_PUBLIC_URL || "https://coder.gofarther.dev").replace(/\/+$/, "");
  return { url: base + MODEL_PATH, chat, turn, until, pass };
}

/**
 * `POST /api/coder/model` from Coder's machine: one AI call (xAI's Responses
 * shape), with the pass in X-Coder-Chat, -Turn, -Until and -Model. Only the
 * chat's current job, only Coder's own models.
 */
export async function handleModel(request, env, { fetchFn = fetch, now = Date.now(), ctx } = {}) {
  if (request.method !== "POST") return answer("method", 405);
  const bucket = env && env.CODER_BUCKET;
  if (!bucket) return answer("storage is not available", 503);
  const key = String((env && env.XAI_API_KEY) || "");
  if (!key) return answer("no AI key on Coder's server", 503);
  const h = (k) => String(request.headers.get(k) || "");
  const chat = h("x-coder-chat"), turn = h("x-coder-turn"), until = h("x-coder-until");
  const c = /^([\w-]{1,100})\/([a-z0-9][a-z0-9-]{2,40})$/.exec(chat);
  if (!c || !/^\d{1,9}$/.test(turn) || !/^\d{13}$/.test(until)) return answer("not a job's AI call", 403);
  const want = await modelPass(env, chat, turn, until);
  if (!want || !same(want, h("x-coder-model"))) return answer("not this job's pass", 403);
  if (Number(until) <= now) return answer("this pass has ended", 403);
  const [, uid, id] = c;
  let meta = null;
  try { const o = await bucket.get("coder/" + uid + "/" + id + "/meta.json"); meta = o ? JSON.parse(await o.text()) : null; } catch { meta = null; }
  if (!meta || String(meta.turn) !== turn) return answer("that chat has moved on", 403);
  // THE CALL PASSED ON AS ITS BYTES (2026-11-14, the Worker's memory; shared with the local route since 2026-12-18): read
  // once, never made a string nor parsed whole, checked and trimmed to what the runner sends (modelCallBody, above).
  const body = await bodyUpTo(request, MODEL_BODY_MAX);
  if (!body) return answer("that AI call is too large", 413);
  const models = new Set([...CODER_MODELS.map((m) => m.id), coderModel(env)]);
  const made = modelCallBody(body, { models, cacheKey: await cacheKeyFor(chat) });
  if (made.error) return answer(made.error, made.status);
  const sendOn = made.bytes;
  let r;
  // (Counted for the account, and stopped at its plan's limit: plan-meter.mjs.)
  const send = metered(env, uid, { fetchFn, turn: id + "/" + turn, who: meta.kind === "gloopy" || meta.agent === "gloopy" ? "mate" : "coder", ctx, searches: made.searches });
  try { r = await send(CODER_ENDPOINT, { method: "POST", body: sendOn, headers: { authorization: "Bearer " + key, "content-type": "application/json" } }); }
  catch { return answer("xAI could not be reached", 502); }
  // Only xAI's answer and its type come back (nothing of the key).
  // (Its "wait this long" and "don't retry" marks too, so Coder's machine follows them, as Claude Code does.)
  const pass = {};
  for (const k of ["retry-after", "x-should-retry"]) { const v = r.headers.get(k); if (v) pass[k] = v; }
  return new Response(r.body, { status: r.status, headers: { "content-type": r.headers.get("content-type") || "application/json", "cache-control": "no-store", ...pass } });
}
