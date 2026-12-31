// THE METER (2026-12-25): every AI call Coder's server makes for someone, counted once for their account at its real cost.
//
// One line hooks a path in: give it `metered(env, uid, …)` where it had `fetch`. Calls to the AI's address are counted, and
// refused with a plain message once a limit is reached; every other address goes straight through. The cost is the one the AI
// itself reports with the answer (usage.cost_in_usd_ticks: tokens, the higher price of long calls, searches, all of it); a call
// cut off before that is counted from what was sent and what came. While plans are off, `metered` IS the fetch it was given.
//
// test/plan-paths.test.mjs reads src/ and fails when a file reaches the AI without this.
import { freeHere } from "./team-place.mjs";
import { plansMode, tokensCost, SPOKEN_CHAR, PICTURE, VIDEO_SECOND, VIDEO_LITE_SECOND, ANSWER_MOST, REFUSED_FEE, SEARCH_TICKS } from "./plan-config.mjs";
import { usage } from "./plan-ledger.mjs";

const AI = /^https:\/\/api\.x\.ai\/v1\//;
const enc = new TextEncoder();
const sizeOf = (b) => (b instanceof Uint8Array || b instanceof ArrayBuffer ? b.byteLength : typeof b === "string" ? enc.encode(b).length : 0);
/** How many bytes from the start and the end of a call are looked at for its model. */
const LOOK = 4096;
/** A picture in a call, as its text, counts as this many tokens instead of its letters. */
const PIC_TOKENS = 1800;
const PIC = enc.encode(";base64,");

/** The tokens a call's body holds, near enough: its letters by four, each picture as one. */
export function bodyTokens(body) {
  const b = body instanceof Uint8Array ? body : body instanceof ArrayBuffer ? new Uint8Array(body) : enc.encode(typeof body === "string" ? body : "");
  let letters = b.length, pics = 0;
  for (let i = b.indexOf(59); i >= 0; i = b.indexOf(59, i + 1)) {
    let k = 0;
    while (k < PIC.length && b[i + k] === PIC[k]) k++;
    if (k < PIC.length) continue;
    const end = b.indexOf(34, i);
    if (end < 0) break;
    pics++; letters -= end - i; i = end;
  }
  return Math.ceil(letters / 4) + pics * PIC_TOKENS;
}
function modelIn(body) {
  const dec = new TextDecoder();
  if (typeof body === "string") return (/"model":\s*"([\w.-]{1,60})"/.exec(body.slice(0, LOOK)) || /"model":\s*"([\w.-]{1,60})"/.exec(body.slice(-LOOK)) || [])[1] || "";
  if (!(body instanceof Uint8Array)) return "";
  return (/"model":\s*"([\w.-]{1,60})"/.exec(dec.decode(body.subarray(0, LOOK))) || /"model":\s*"([\w.-]{1,60})"/.exec(dec.decode(body.subarray(-LOOK))) || [])[1] || "";
}
/** The most tokens this answer is written in: what one of the server's own questions asks for (they are text here; a chat's call is bytes, and has no such limit). */
const longest = (body) => Math.min(ANSWER_MOST, (typeof body === "string" && Number((/"max_output_tokens":\s*(\d{1,9})/.exec(body.slice(0, LOOK)) || /"max_output_tokens":\s*(\d{1,9})/.exec(body.slice(-LOOK)) || [])[1])) || ANSWER_MOST);
const jsonOf = (b) => { try { return JSON.parse(typeof b === "string" ? b : new TextDecoder().decode(b)); } catch { return {}; } };

/**
 * What a call to the AI is, and a guess of its cost before it goes (`most`: what an answer may cost at its longest). `kind`: "words" (an answer), "speech", "picture", "video",
 * "look" (asking whether a video is ready: its cost comes with the look that finds it done), or "" (free: a key, a list).
 */
export function callKind(url, init = {}) {
  const path = new URL(url).pathname, post = String(init.method || "GET").toUpperCase() === "POST";
  if (path === "/v1/responses" && post) {
    const model = modelIn(init.body), input = bodyTokens(init.body);
    return { kind: "words", model, input, est: tokensCost(model, { input, cached: input >> 1, output: 1500 }), most: tokensCost(model, { input, output: longest(init.body) }) };
  }
  if (path === "/v1/tts" && post) return { kind: "speech", est: Math.round(String(jsonOf(init.body).text || "").length * SPOKEN_CHAR) };
  if (/^\/v1\/images\/(generations|edits)$/.test(path) && post) {
    // (A picture changed is charged with the pictures it is made from.)
    const b = jsonOf(init.body), from = Array.isArray(b.images) ? b.images.length : b.image ? 1 : 0;
    return { kind: "picture", est: PICTURE * (Math.min(10, Math.max(1, Number(b.n) || 1)) + Math.min(10, from)) };
  }
  if (/^\/v1\/videos\/(generations|edits|extensions)$/.test(path) && post) return { kind: "video", est: (/-lite$/.test(modelIn(init.body)) ? VIDEO_LITE_SECOND : VIDEO_SECOND) * Math.min(30, Math.max(1, Number(jsonOf(init.body).duration) || 8)) };
  const look = /^\/v1\/videos\/([\w-]{1,100})$/.exec(path);
  if (look && !post) return { kind: "look", video: look[1], est: 0 };
  return { kind: "", est: 0 };
}

const costIn = (u) => (u && Number.isFinite(Number(u.cost_in_usd_ticks)) && u.cost_in_usd_ticks !== null && Number(u.cost_in_usd_ticks) >= 0 ? Number(u.cost_in_usd_ticks) : null);
/** The cost of an answer from its own usage: the cost it states, else its tokens at the list price; null when it says neither. */
export function usageCost(u, model) {
  const c = costIn(u);
  if (c !== null) return c;
  if (!u || !Number(u.input_tokens)) return null;
  const t = u.server_side_tool_usage_details || {};
  // (A search of X is charged by what it brings: each post as much as a search of the web, each person's page as two.)
  return tokensCost(model, { input: Number(u.input_tokens) || 0, cached: Number(u.input_tokens_details && u.input_tokens_details.cached_tokens) || 0, output: Number(u.output_tokens) || 0, searches: (Number(t.web_search_calls) || 0) + (Number(t.x_posts_fetched) || 0) + 2 * (Number(t.x_users_fetched) || 0) });
}

/** The letters of one text in a line as it came, from `at` to its closing mark (a mark inside it has a stroke before it). */
function lettersAt(l, at) {
  let i = at;
  while (i < l.length && l[i] !== '"') i += l[i] === "\\" ? 2 : 1;
  return Math.min(i, l.length) - at;
}
/** The letters a whole piece of an answer stands for: its words, a tool's call, its thinking (sent locked: four letters for three). */
function itemLetters(x) {
  if (!x || typeof x !== "object") return 0;
  const len = (v) => (typeof v === "string" ? v.length : 0), texts = (l) => (Array.isArray(l) ? l.reduce((a, c) => a + len(c && c.text), 0) : 0);
  return Math.max(texts(x.summary), Math.round(len(x.encrypted_content) * 0.75)) + texts(x.content) + len(x.name) + len(x.arguments) + len(x.input);
}
/** The least an AI thinks in a second, in tokens: thinking that is cut off before its end is never sent, and is charged all the same. */
const THINK_SECOND = 50;
/** Reads a streamed answer's lines as they pass: its last word on the cost, and how much came before a cut (its searches of the web too: each is charged, and what was sent is read once more after it). */
export function streamReader(model, input, now = Date.now) {
  const dec = new TextDecoder(), parts = new Map();
  let rest = "", cost = null, failed = false, first = 0, searched = 0;
  const began = now();
  // (Each piece of the answer once: by its small bits as they come, or whole when it is done.)
  const came = (k, n, whole) => { first ||= now(); parts.set(k, whole ? Math.max(parts.get(k) || 0, n) : (parts.get(k) || 0) + n); };
  const line = (l) => {
    if (!l.startsWith("data:")) return;
    const type = (/"type":\s*"([\w.]{1,80})"/.exec(l.slice(0, 200)) || [])[1] || "", at = () => (/"output_index":\s*(\d{1,6})/.exec(l) || [])[1] || "";
    if (/\.delta$/.test(type)) {
      const d = /"delta":\s*"/.exec(l);
      if (d) came(at(), Math.max(1, lettersAt(l, d.index + d[0].length)));
      return;
    }
    if (type === "error") { failed = true; return; }
    if (type !== "response.output_item.done" && !/^response\.(completed|incomplete|failed)$/.test(type) && !l.includes('"usage":{')) return;
    let j; try { j = JSON.parse(l.slice(5)); } catch { return; }
    if (type === "response.output_item.done") { if (j.item && j.item.type === "web_search_call") searched++; came(String(j.output_index ?? ""), itemLetters(j.item), true); return; }
    const r = j.response || j, c = usageCost(r.usage, r.model || model);
    if (c !== null) cost = c;
    if (j.type === "response.failed") failed = true;
  };
  return {
    take(chunk) {
      rest += dec.decode(chunk, { stream: true });
      let i, at = 0;
      while ((i = rest.indexOf("\n", at)) >= 0) { line(rest.slice(at, i).replace(/\r$/, "")); at = i + 1; }
      rest = rest.slice(at);
    },
    /** Has it said what it cost, or that it failed? */
    told: () => cost !== null || failed,
    /** The call's cost: what it said, else what was sent and what came (nothing for one that failed before a word came). */
    cost() {
      if (rest) { line(rest); rest = ""; }
      const letters = [...parts.values()].reduce((a, b) => a + b, 0), quiet = Math.min(600, Math.max(0, (first || now()) - began) / 1000);
      return cost !== null ? cost : failed && !letters ? 0 : tokensCost(model, { input, cached: input >> 1, output: Math.max(Math.ceil(letters / 4), Math.floor(quiet * THINK_SECOND)), searches: searched }) + searched * tokensCost(model, { input, cached: input });
    },
  };
}

const plain = (obj, status) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store", "x-should-retry": "false" } });
/** The words for a limit, the same everywhere: in the chat, from the server, in a schedule's note. (No price and no "buy": the phone apps show it too, and their rules allow neither. The page adds its own button where it may.) */
export function stopWords(stop) {
  const s = stop || {};
  if (s.which === "soon") return "The payment for the new month is on its way. Once it has gone through, usually within an hour, you can go on.";
  if (s.short) return "This needs more than what is left of " + (s.which === "month" ? "this month's plan." : "your plan.");
  if (s.due) return "Your last payment didn't go through. You've used all your plan has until it's paid.";
  if (s.which === "month") return "You've used all of this month's plan.";
  if (s.which === "past_due") return "Your last payment didn't go through, so your plan is paused. Your chats and files are all still here.";
  if (s.which === "stopped") return "Your plan is paused while a payment is being looked into with your bank.";
  if (s.which === "ended") return "Your plan has ended. Your chats and files are all still here to read.";
  return "This account has no plan yet, so nothing can be started. Everything already here can still be read.";
}
export const stopBody = (stop) => ({ error: stopWords(stop), plan: { ...(stop || {}) } });
/** (As the AI's own errors read, so the agent's loop shows the words; "don't try again" goes with it.) */
export const stopAnswer = (stop) => plain({ error: { message: stopWords(stop), code: "plan_limit" }, plan: { ...(stop || {}) } }, 402);
const DOWN = "Your plan could not be checked just now. Try again in a moment.";
const downAnswer = () => new Response(JSON.stringify({ error: { message: DOWN } }), { status: 503, headers: { "content-type": "application/json", "cache-control": "no-store", "retry-after": "2" } });

/** Too many at once for what is left: said as the AI says it is busy, so whoever asked waits a little (not all of them equally long) and asks again. */
export const WAIT = "Many things are running at once, and together they may need more than what is left of this month's plan. This goes on when one of them is done.";
const waitAnswer = () => new Response(JSON.stringify({ error: { message: WAIT, code: "plan_wait" } }), { status: 429, headers: { "content-type": "application/json", "cache-control": "no-store", "retry-after": String(8 + Math.floor(Math.random() * 13)) } });

const later = (ctx, p) => { const q = Promise.resolve(p).catch((e) => console.log("plan meter: " + String((e && e.message) || e).slice(0, 200))); try { if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(q); } catch { /* the request is over */ } return q; };

/** Keeps what one call will cost, before a path that doesn't go through `metered`: → { stop }, { wait } (too many at once: again in a moment) or { close(ticks) }. */
export async function hold(env, uid, { est, most = 0, turn = "", who = "coder", side = "", email, ctx, now, whole = false } = {}) {
  const mode = plansMode(env);
  if (mode === "off" || !uid) return { close: async () => {} };
  const id = crypto.randomUUID();
  let r;
  try { r = await usage(env, uid, "open", { id, est, ...(most ? { most } : {}), turn, who, ...(side ? { side } : {}), ...(whole ? { whole } : {}), quiet: mode !== "on", ...(email !== undefined ? { free: freeHere(env, uid, email) } : {}) }, now); }
  catch (e) { if (mode === "on") return { down: true, stop: null, close: async () => {} }; return { close: async () => {} }; }
  if (!r.ok) return { ...(r.wait ? { wait: true } : { stop: r.stop }), close: async () => {} };
  let done = false;
  const once = (op, args) => { if (done) return Promise.resolve(); done = true; return later(ctx, usage(env, uid, op, { id, ...args })); };
  return { close: (ticks) => once("close", { ticks }), keepAs: (to) => once("rename", { to }) };
}

/**
 * `fetch`, counted for `uid`. `turn`: the piece of work the calls belong to (so it may finish when a limit is reached); `who`:
 * "coder", "mate", "voice" or "media"; `side`: whose use it is ("mates" or "coder") when that doesn't tell: a picture or a video asked for with
 * `who` "coder" is Coder's by itself; `email` when it is known (the free list); `ctx`: the request's, so a count is kept when
 * the caller has gone; `searches`: the most searches of the web an answer may make on the AI's side, each charged on top of its words.
 */
export function metered(env, uid, { fetchFn = fetch, turn = "", who = "coder", side = "", email, ctx, searches = 0 } = {}) {
  if (plansMode(env) === "off" || !uid) return fetchFn;
  return async (url, init = {}) => {
    const to = String((url && url.url) || url);
    if (!AI.test(to)) return fetchFn(url, init);
    const c = callKind(to, init);
    if (!c.kind) return fetchFn(url, init);
    if (c.kind === "look") return lookAt(env, uid, c.video, await fetchFn(url, init), ctx);
    // (A picture or a video starts only when what it will cost is left.)
    const dear = c.kind === "picture" || c.kind === "video";
    if (c.kind === "words" && searches > 0) { c.est += searches * SEARCH_TICKS; c.most += searches * SEARCH_TICKS; }
    const h = await hold(env, uid, { est: c.est, most: c.most, turn, who: c.kind === "speech" ? "voice" : dear ? "media" : who, side: side || (dear && who === "coder" ? "coder" : ""), email, ctx, whole: dear });
    if (h.down) return downAnswer();
    if (h.wait) return waitAnswer();
    if (h.stop) return stopAnswer(h.stop);
    const answered = async () => {
      let r;
      // (An answer that never came: the AI may or may not have worked on it, so it is counted as what was sent, not as nothing.)
      try { r = await fetchFn(url, init); }
      catch (e) {
        const left = e && (e.name === "AbortError" || e.name === "TimeoutError");
        await h.close(!left ? 0 : c.kind === "words" ? tokensCost(c.model, { input: c.input, cached: c.input >> 1 }) : c.kind === "picture" ? c.est : 0);
        throw e;
      }
      if (!r.ok) {
        if (r.status !== 400 && r.status !== 403) { await h.close(0); return r; }
        const t = await r.text().catch(() => "");
        await h.close(/usage guidelines/i.test(t) ? REFUSED_FEE : 0);
        return again(t, r);
      }
      if (c.kind === "speech") { await h.close(c.est); return r; }
      if (c.kind === "words" && /event-stream/.test(r.headers.get("content-type") || "") && r.body) return passOn(r, streamReader(c.model, c.input), h, ctx);
      // (An answer in one piece: read here, sent on as it was.)
      let text;
      try { text = await r.text(); } catch (e) { await h.close(null); throw e; }
      const j = jsonOf(text), cost = usageCost(j.usage, j.model || c.model);
      // (A video is asked for now and its cost comes later, with the look that finds it done: its guess holds its place until then.)
      if (c.kind === "video" && cost === null && j.request_id) await h.keepAs("v-" + String(j.request_id).slice(0, 100));
      else await h.close(cost);
      return again(text, r);
    };
    // (Whoever asked may be gone before an answer in one piece is here: it is still read, and counted at its real cost.)
    const sent = answered(); later(ctx, sent.catch(() => {}));
    return sent;
  };
}

/** An answer whose reader has gone is listened to for this long more: its last line, which says what it cost, is often on its way already. */
const LAST_LINE_MS = 1500;

/** The stream handed on piece by piece, unchanged; the call is closed at its end, at an error, or when the reader goes away. */
function passOn(r, meter, h, ctx) {
  const from = r.body.getReader();
  let finish; later(ctx, new Promise((ok) => { finish = ok; }));
  const end = () => h.close(meter.cost()).then(finish, finish);
  const body = new ReadableStream({
    async pull(c) {
      let x;
      try { x = await from.read(); } catch (e) { await end(); c.error(e); return; }
      if (x.done) { await end(); c.close(); return; }
      try { meter.take(x.value); } catch { /* counting never breaks the answer */ }
      c.enqueue(x.value);
    },
    async cancel(why) {
      let t; const late = new Promise((ok) => { t = setTimeout(ok, LAST_LINE_MS); });
      try { while (!meter.told()) { const x = await Promise.race([from.read(), late]); if (!x || x.done) break; meter.take(x.value); } } catch { /* counted from what came */ }
      clearTimeout(t); await end(); await from.cancel(why).catch(() => {});
    },
  }, { highWaterMark: 0 });
  return again(body, r);
}
/** An answer read here, as a new one (without the marks of how its bytes were packed on the way in). */
function again(body, r) { const headers = new Headers(r.headers); for (const k of ["content-encoding", "content-length", "transfer-encoding"]) headers.delete(k); return new Response(body, { status: r.status, headers }); }
/** A look at a video: the one that finds it done carries its cost, one that finds it failed ends it at nothing. Looks after that count nothing. */
async function lookAt(env, uid, video, r, ctx) {
  if (!r.ok) return r;
  const text = await r.text(), j = jsonOf(text), cost = costIn(j.usage), st = String(j.status || "");
  if (st === "done" || st === "failed" || st === "expired" || cost !== null) await later(ctx, usage(env, uid, "close", { id: "v-" + video, ticks: cost !== null ? cost : st === "done" ? null : 0 }));
  return again(text, r);
}

/** The requests that start new work with the AI: a message, a local chat's turn (its set-up is asked for before each one), a talk. */
export function startsWork(method, parts) {
  if (parts[0] === "projects" && parts.length === 3) return (parts[2] === "message" && method === "POST") || (parts[2] === "local-setup" && method === "GET") || (parts[2] === "btw" && method === "POST");
  return parts[0] === "voice" && parts.length === 2 && (parts[1] === "session" || parts[1] === "tts") && method === "POST" ? true : parts[0] === "transcribe" && parts.length === 1;
}
/** Asks an account's plan whether new work may start: { ok: true }, { stop } or { down: true }. */
export async function askMay(env, uid, email, { mate = "" } = {}) {
  let r;
  try { r = await usage(env, uid, "may", { ...(email === undefined ? {} : { free: freeHere(env, uid, email) }), ...(mate ? { mate } : {}) }); }
  catch { return { down: true }; }
  return r.ok ? { ok: true } : { stop: r.stop };
}
export const stopResponse = (stop) => plain(stopBody(stop), 402);
export const downResponse = () => plain({ error: DOWN, retry: true }, 503);
/** May new work start for this person now? null: yes; else the answer to give (402 at a limit, 503 when it can't be told). */
export async function gate(env, uid, email, how = {}) {
  if (plansMode(env) !== "on") return null;
  const r = await askMay(env, uid, email, how);
  return r.ok ? null : r.down ? downResponse() : stopResponse(r.stop);
}
