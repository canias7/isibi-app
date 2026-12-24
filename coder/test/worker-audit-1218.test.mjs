// THE WORKER'S CHECKS OF 2026-12-18: voice counts kept with conditional writes and refused when storage fails, a day's voice
// minutes, dictation counted at least by its bytes, the AI call checked and passed on as its bytes on both model routes (only
// the fields the runner sends), sign-in codes counted per internet address and in all and sent only to CODER_USERS, the
// account's desktop sign-ins listed and ended. Stand-ins for xAI, Supabase and Workers AI: no paid call is made.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as L from "../src/coder-local.mjs";
import * as G from "../src/coder-model-gate.mjs";
import * as R from "../src/coder-routes.mjs";
import { voiceSessionRoute, voiceTtsRoute, voiceSampleRoute, voiceLiveDayKey, VOICE_CONNECTION_SECONDS, VOICE_MINUTES_DAY, VOICE_SESSIONS_DAY } from "../src/coder-voice-live.mjs";
import { transcribeRoute, voiceDayKey, countedSeconds, VOICE_BYTES_PER_SECOND, VOICE_DAY_SECONDS } from "../src/coder-voice.mjs";
import { handleSignin } from "../src/coder-signin.mjs";
import { IP_SEND_TRIES, ALL_SEND_TRIES } from "../src/coder-auth.mjs";
import { SEARCH_MAX_USES, SEARCH_INCLUDE } from "../container/coder-websearch.mjs";

/**
 * A bucket as R2 behaves: each write gives the file a new version, a write `onlyIf` the version read (If-Match) or "not there
 * yet" (If-None-Match: *) is refused with null when that no longer holds. `failGet` / `failPut`: reads or writes that throw.
 */
function r2() {
  const m = new Map();
  let n = 0;
  const b = {
    m, failGet: false, failPut: false, conditional: 0,
    async get(k) {
      if (b.failGet) throw new Error("R2: internal error");
      await new Promise((r) => setImmediate(r)); // (other requests can run between a read and its write)
      const x = m.get(k);
      return x ? { text: async () => (typeof x.v === "string" ? x.v : new TextDecoder().decode(x.v)), json: async () => JSON.parse(x.v), arrayBuffer: async () => (typeof x.v === "string" ? new TextEncoder().encode(x.v) : x.v).buffer, etag: x.etag, httpEtag: '"' + x.etag + '"' } : null;
    },
    async head(k) { return m.has(k) ? { etag: m.get(k).etag } : null; },
    async put(k, v, o = {}) {
      if (b.failPut) throw new Error("R2: internal error");
      const cur = m.get(k);
      if (o.onlyIf) {
        b.conditional++;
        const match = o.onlyIf.get("if-match");
        if (match !== null && !(cur && '"' + cur.etag + '"' === match)) return null;
        if (o.onlyIf.get("if-none-match") === "*" && cur) return null;
      }
      const etag = "e" + ++n;
      m.set(k, { v: v instanceof Uint8Array ? v : String(v), etag });
      return { key: k, etag };
    },
    async delete(k) { m.delete(k); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
    read: (k) => (m.has(k) ? JSON.parse(m.get(k).v) : undefined),
  };
  return b;
}
const NOW = Date.UTC(2026, 11, 18, 10);
const XAI = "test-key-not-real";
const post = (body) => new Request("https://gofarther.dev/api/coder/voice/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) });
const xai = (body) => { const calls = []; const f = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }); }; f.calls = calls; return f; };

// ── Voice mode ──────────────────────────────────────────────────────────────────────────────────────────────────────────

test("WA1 voice connections: each is counted as its longest length, handed out with maxSeconds, and the day's minutes cap them", async () => {
  const b = r2(), x = xai({ value: "eph-1" });
  const r = await voiceSessionRoute(post(), { XAI_API_KEY: XAI, CODER_VOICE_LIMITS: "on" }, b, "u1", NOW, x);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).maxSeconds, VOICE_CONNECTION_SECONDS);
  assert.deepEqual(b.read(voiceLiveDayKey("u1", NOW)), { sessions: 1, seconds: VOICE_CONNECTION_SECONDS });
  assert.ok(b.conditional >= 1, "a conditional write");
  // (The day's minutes used: refused before any paid call, though the connections cap is far off.)
  await b.put(voiceLiveDayKey("u2", NOW), JSON.stringify({ sessions: 3, seconds: VOICE_MINUTES_DAY * 60 - VOICE_CONNECTION_SECONDS + 1 }));
  const n = x.calls.length;
  const over = await voiceSessionRoute(post(), { XAI_API_KEY: XAI, CODER_VOICE_LIMITS: "on" }, b, "u2", NOW, x);
  assert.equal(over.status, 429); assert.equal(x.calls.length, n);
  assert.ok(VOICE_MINUTES_DAY * 60 / VOICE_CONNECTION_SECONDS < VOICE_SESSIONS_DAY, "the minutes are the tighter bound");
});

test("WA2 voice counts at the same moment: never past the cap (conditional writes), each counted once", async () => {
  const b = r2(), x = xai({ value: "eph" });
  const cap = Math.floor((VOICE_MINUTES_DAY * 60) / VOICE_CONNECTION_SECONDS);
  await b.put(voiceLiveDayKey("u1", NOW), JSON.stringify({ sessions: 0, seconds: (cap - 2) * VOICE_CONNECTION_SECONDS }));
  const all = await Promise.all(Array.from({ length: 4 }, () => voiceSessionRoute(post(), { XAI_API_KEY: XAI, CODER_VOICE_LIMITS: "on" }, b, "u1", NOW, x)));
  const codes = all.map((r) => r.status).sort();
  assert.deepEqual(codes.filter((c) => c === 200).length, 2, "two had room: " + codes.join(","));
  assert.equal(x.calls.length, 2, "only two paid calls");
  assert.equal(b.read(voiceLiveDayKey("u1", NOW)).seconds, cap * VOICE_CONNECTION_SECONDS);
});

test("WA3 storage trouble: no voice connection, spoken line, sample or dictation is started for free (503)", async () => {
  for (const which of ["failGet", "failPut"]) {
    const b = r2(), x = xai({ value: "eph", audio: "QUJD" });
    b[which] = true;
    assert.equal((await voiceSessionRoute(post(), { XAI_API_KEY: XAI, CODER_VOICE_LIMITS: "on" }, b, "u1", NOW, x)).status, 503, which);
    assert.equal((await voiceTtsRoute(post({ text: "Done." }), { XAI_API_KEY: XAI, CODER_VOICE_LIMITS: "on" }, b, "u1", NOW, x)).status, 503, which);
    assert.equal((await voiceSampleRoute(post({ voice: "eve" }), { XAI_API_KEY: XAI, CODER_VOICE_LIMITS: "on" }, b, "u1", NOW, x)).status, 503, which);
    assert.equal(x.calls.length, 0, "no paid call: " + which);
    const ai = { calls: 0, async run() { this.calls++; return { text: "hi" }; } };
    const url = new URL("https://gofarther.dev/api/coder/transcribe?s=3&lang=en");
    const r = await transcribeRoute(new Request(url, { method: "POST", headers: { "content-type": "audio/webm" }, body: new Uint8Array(4000).fill(1) }), { AI: ai, CODER_VOICE_LIMITS: "on" }, b, "u1", url, NOW);
    assert.equal(r.status, 503, which); assert.equal(ai.calls, 0);
  }
});

test("WA4 dictation: the seconds counted are at least what the recording's bytes hold at the page's rate", async () => {
  assert.equal(VOICE_BYTES_PER_SECOND, 4000, "the page records at 32 kbit/s (coder-voice.js)");
  assert.equal(countedSeconds(2, 100), 2);
  assert.equal(countedSeconds(1, 400_000), 100);
  const b = r2(), ai = { async run() { return { text: "hi" }; } };
  const url = new URL("https://gofarther.dev/api/coder/transcribe?s=1&lang=en");
  const r = await transcribeRoute(new Request(url, { method: "POST", headers: { "content-type": "audio/webm" }, body: new Uint8Array(400_000).fill(1) }), { AI: ai, CODER_VOICE_LIMITS: "on" }, b, "u1", url, NOW);
  assert.equal(r.status, 200);
  assert.equal(b.read(voiceDayKey("u1", NOW)).seconds, 100, "the bytes, not the 1 second claimed");
  // (Near the cap, the bytes decide: refused.)
  await b.put(voiceDayKey("u2", NOW), JSON.stringify({ seconds: VOICE_DAY_SECONDS - 50 }));
  const r2b = await transcribeRoute(new Request(url, { method: "POST", headers: { "content-type": "audio/webm" }, body: new Uint8Array(400_000).fill(1) }), { AI: ai, CODER_VOICE_LIMITS: "on" }, b, "u2", url, NOW);
  assert.equal(r2b.status, 429);
});

// ── The AI call, on both routes ─────────────────────────────────────────────────────────────────────────────────────────

const enc = new TextEncoder(), dec = new TextDecoder();
const MODELS = new Set(["grok-4.7"]);
const made = (obj) => { const r = G.modelCallBody(typeof obj === "string" ? enc.encode(obj) : enc.encode(JSON.stringify(obj)), { models: MODELS, cacheKey: "coder-k" }); return r.bytes ? JSON.parse(dec.decode(r.bytes)) : r; };

test("WA5 only the fields the runner sends go on; xAI's own paid tools left out; turns and include held to the web search's", async () => {
  assert.equal(G.MODEL_MAX_TURNS, SEARCH_MAX_USES);
  assert.deepEqual([...G.MODEL_INCLUDE], [...SEARCH_INCLUDE]);
  const out = made({
    model: "grok-4.7", instructions: "be brief", input: [{ role: "user", content: "hi" }],
    tools: [{ type: "function", name: "read", description: "d", parameters: { type: "object" }, extra: 1 }, { type: "web_search", filters: { allowed_domains: ["a.com"] }, more: true }, { type: "code_interpreter" }, { type: "x_search" }, { type: "mcp", server_url: "https://x" }, { type: "file_search" }],
    tool_choice: "auto", max_turns: 500, parallel_tool_calls: false, include: ["web_search_call.action.sources", "reasoning.encrypted_content"],
    store: true, reasoning: { effort: "low", summary: "detailed" }, stream: true,
    max_output_tokens: 128000, temperature: 2, prompt_cache_key: "someone-else", previous_response_id: "r1", search_parameters: { mode: "on" }, user: "x",
  });
  assert.deepEqual(out, {
    prompt_cache_key: "coder-k", model: "grok-4.7", instructions: "be brief", input: [{ role: "user", content: "hi" }],
    tools: [{ type: "function", name: "read", description: "d", parameters: { type: "object" } }, { type: "web_search", filters: { allowed_domains: ["a.com"] } }],
    tool_choice: "auto", max_turns: SEARCH_MAX_USES, parallel_tool_calls: false, include: ["web_search_call.action.sources"],
    store: false, reasoning: { effort: "low" }, stream: true,
  });
});

test("WA6 the call's walk: big parts passed on byte for byte, odd calls refused (not JSON, a list, a name twice, another model or effort)", async () => {
  const big = JSON.stringify({ model: "grok-4.7", input: [{ role: "user", content: 'a "quoted" \\ word, {"prompt_cache_key": 1} ] } and ' + "é😀".repeat(1000) }], tools: [] });
  const r = G.modelCallBody(enc.encode(big), { models: MODELS, cacheKey: "coder-k" });
  assert.equal(dec.decode(r.bytes), '{"prompt_cache_key":"coder-k",' + big.slice(1), "as the runner wrote it, the key first");
  // (Spaces between the parts are fine.)
  assert.equal(made(' { "model" : "grok-4.7" , "input" : [ ] } ').model, "grok-4.7");
  for (const [bad, status] of [["{nope", 400], ["[1,2]", 400], ['{"model":"grok-4.7","model":"grok-9"}', 400], ['{"model":"grok-4.7"} x', 400], ['{"model":"grok-4.7","input":[}', 400], ['{"model":"grok-4.7","n":01}', 400], ['{"model":"grok-9","input":[]}', 403], ['{"input":[]}', 403]]) {
    assert.equal(made(bad).status, status, bad);
  }
  assert.equal(made({ model: "grok-4.7", reasoning: { effort: "ultra" } }).status, 400);
  assert.deepEqual(G.topFields(enc.encode("{}")), []);
});

const uid = "user-1234567890abcdef";
const INSTALL = "0123456789abcdef0123456789abcdef";
const me = { id: uid, email: "me@x.y" };
const deps = (user = me) => ({ authUser: async () => user, coderAllowed: R.coderAllowed });
const mkEnv = (bucket, more = {}) => ({ CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: XAI, CODER_BUCKET: bucket, ...more });
async function local() {
  const b = r2(), env = mkEnv(b);
  const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Mac" }) }), env, deps());
  const cred = (await reg.json()).credential;
  await b.put("coder/" + uid + "/local-abc1/meta.json", JSON.stringify(L.localChatMeta("local-abc1", { folder: "/Users/ana/shop", computer: "Mac", computerId: INSTALL })));
  const req = (body, c = cred) => new Request("https://gofarther.dev/api/coder/model", { method: "POST", headers: { authorization: "Bearer t", [L.DESKTOP_HEADER]: c, "x-coder-local-chat": "local-abc1", "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  return { b, env, cred, req };
}

test("WA7 the local chat's route: the same walk (bytes in, bytes out), paid server-side tools left out, a refused call not counted", async () => {
  const { b, env, req } = await local();
  let sent = null;
  const fetchFn = async (_u, init) => { sent = init.body; return new Response("{}", { status: 200, headers: { "content-type": "application/json" } }); };
  const r = await L.handleLocalModel(req({ model: "grok-4.7", input: [], tools: [{ type: "code_interpreter" }, { type: "function", name: "bash", parameters: {} }], max_output_tokens: 999999 }), env, deps(), { fetchFn });
  assert.equal(r.status, 200);
  assert.ok(sent instanceof Uint8Array, "passed on as bytes");
  const s = JSON.parse(dec.decode(sent));
  assert.deepEqual(s.tools, [{ type: "function", name: "bash", parameters: {} }]);
  assert.equal(s.max_output_tokens, undefined);
  assert.match(s.prompt_cache_key, /^coder-[0-9a-f]{32}$/);
  const day = new Date(Date.now()).toISOString().slice(0, 10);
  const counted = () => (b.read("coder/" + uid + "/local-calls/" + day + ".json") || { n: 0 }).n;
  const before = counted();
  assert.equal((await L.handleLocalModel(req("{bad"), env, deps(), { fetchFn })).status, 400);
  assert.equal((await L.handleLocalModel(req({ model: "grok-9" }), env, deps(), { fetchFn })).status, 403);
  assert.equal(counted(), before, "refused calls are not counted");
});

// ── Desktop sign-ins ────────────────────────────────────────────────────────────────────────────────────────────────────

test("WA8 the account's desktop sign-ins: listed, one ended (its credential stops working), only this account's, signed in", async () => {
  const { b, env, cred, req } = await local();
  const go = (method, body, user) => L.handleDesktopInstalls(new Request("https://gofarther.dev" + L.DESKTOP_INSTALLS_PATH, { method, ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) }), env, deps(user));
  assert.equal((await go("GET", null, null)).status, 401);
  assert.equal((await go("GET", null, { id: uid, email: "nope@x.y" })).status, 403);
  const list = await (await go("GET")).json();
  assert.deepEqual(list.installs.map((x) => [x.id, x.computer]), [[INSTALL, "Mac"]]);
  assert.equal((await go("POST", { remove: "nope" })).status, 400);
  assert.ok(await L.desktopOk(env, b, uid, cred));
  const gone = await (await go("POST", { remove: INSTALL })).json();
  assert.equal(gone.removed, true); assert.deepEqual(gone.installs, []);
  assert.equal(await L.desktopOk(env, b, uid, cred), false, "its credential no longer works");
  assert.equal((await L.handleLocalModel(req({ model: "grok-4.7", input: [] }), env, deps(), { fetchFn: async () => new Response("{}") })).status, 403);
  assert.equal((await (await go("POST", { remove: INSTALL })).json()).removed, false, "already gone");
  b.failGet = true;
  assert.equal((await go("GET")).status, 503);
  // (The Worker sends the path there, with the same sign-in checks as its other routes.)
  assert.match(readFileSync(new URL("../worker.js", import.meta.url), "utf8"), /url\.pathname === DESKTOP_INSTALLS_PATH\) \{\n[^\n]*\n\s+res = await handleDesktopInstalls\(request, env, \{ authUser: \(r\) => authUser\(r, env\), coderAllowed \}\);/);
});

// ── Sign-in codes ───────────────────────────────────────────────────────────────────────────────────────────────────────

const signEnv = (b, more = {}) => ({ SUPABASE_URL: "https://sb", SUPABASE_ANON_KEY: "anon", CODER_TOKEN_KEY: "k".repeat(40), CODER_BUCKET: b, CODER_USERS: "me@ex.com", ...more });
const supa = () => { const calls = []; const f = async (url, init) => { calls.push({ url: String(url), body: JSON.parse(init.body || "{}") }); return new Response("{}", { status: url.endsWith("/verify") ? 400 : 200 }); }; f.calls = calls; return f; };
const ask = (env, f, action, body, ip = "") => handleSignin(new Request("https://gofarther.dev/api/auth/" + action, { method: "POST", headers: ip ? { "cf-connecting-ip": ip } : {}, body: JSON.stringify(body) }), env, { fetchFn: f });

test("WA9 sign-in codes: only CODER_USERS' emails are sent one (and get an account); any other is answered the same, nothing sent", async () => {
  const b = r2(), env = signEnv(b), f = supa();
  const other = await ask(env, f, "signin", { email: "stranger@ex.com" }, "1.2.3.4");
  assert.equal(other.status, 200);
  const o = await other.json();
  assert.deepEqual(Object.keys(o).sort(), ["ok", "step", "ticket", "type"]);
  assert.equal(f.calls.length, 0, "Supabase not asked: nothing sent, no account made");
  const v = await ask(env, f, "verify", { email: "stranger@ex.com", code: "123456", type: "email", ticket: o.ticket });
  assert.equal(v.status, 401); assert.equal(f.calls.length, 0);
  const mine = await ask(env, f, "signin", { email: "Me@ex.com" }, "1.2.3.4");
  assert.equal(mine.status, 200);
  assert.deepEqual(f.calls.map((c) => c.url.split("/").pop()), ["otp"]);
});

test("WA9b `everyone` in CODER_USERS (2026-12-24): any email gets a code and may use Coder, and the limits on codes still hold", async () => {
  const { openToEmail } = await import("../src/coder-open.mjs"), { coderAllowed } = await import("../src/coder-routes.mjs");
  const b = r2(), env = signEnv(b, { CODER_USERS: "me@ex.com, Everyone" }), f = supa();
  assert.equal((await ask(env, f, "signin", { email: "stranger@ex.com" }, "1.2.3.4")).status, 200);
  assert.deepEqual(f.calls.map((c) => [c.url.split("/").pop(), c.body.email, c.body.create_user]), [["otp", "stranger@ex.com", true]]);
  assert.equal(coderAllowed(env, { id: "u", email: "stranger@ex.com" }), true);
  for (const bad of [null, {}, { email: "" }, { email: "everyone" }]) assert.equal(coderAllowed(env, bad), false);
  assert.equal(openToEmail({ CODER_USERS: "" }, "me@ex.com"), false, "an empty list is nobody"); assert.equal(openToEmail({ CODER_USERS: "me@ex.com" }, "stranger@ex.com"), false);
  await b.put("coder/signin-all/sends.json", JSON.stringify({ n: ALL_SEND_TRIES, since: Date.now() }));
  assert.equal((await ask(env, f, "signin", { email: "another@ex.com" }, "7.7.7.7")).status, 429); assert.equal(f.calls.length, 1);
});

test("WA10 sign-in codes: counted per internet address and in all, before Supabase is asked", async () => {
  const b = r2(), f = supa();
  const env = signEnv(b, { CODER_USERS: Array.from({ length: 200 }, (_, i) => "p" + i + "@ex.com").join(",") });
  for (let i = 0; i < IP_SEND_TRIES; i++) assert.equal((await ask(env, f, "signin", { email: "p" + i + "@ex.com" }, "9.9.9.9")).status, 200, String(i));
  const n = f.calls.length;
  const over = await ask(env, f, "signin", { email: "p199@ex.com" }, "9.9.9.9");
  assert.equal(over.status, 429); assert.match((await over.json()).error, /this network/);
  assert.equal(f.calls.length, n, "Supabase not asked");
  assert.equal((await ask(env, f, "signin", { email: "p199@ex.com" }, "8.8.8.8")).status, 200, "another address has its own count");
  // (In all: past ALL_SEND_TRIES an hour, refused whatever the address.)
  await b.put("coder/signin-all/sends.json", JSON.stringify({ n: ALL_SEND_TRIES, since: Date.now() }));
  const all = await ask(env, f, "signin", { email: "p150@ex.com" }, "7.7.7.7");
  assert.equal(all.status, 429);
});
