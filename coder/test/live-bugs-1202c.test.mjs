// FIXES FROM THE LIVE TEST OF 2026-12-02 (c) on gofarther.dev, LT8. Stand-ins only: no paid call is made.
// B1. Ctrl+Enter while a permission card waited stopped the job, but the queued message stayed "Not sent yet" for ever.
// B2. In a chat with background tasks, a message sent while a background wake turn was starting waited behind it; the machine
//     refused the wake ("nothing to tell"), the chat went back to idle, and the message never went out.
// B3. A helper's refused `sleep 45` (Bash's foreground-sleep rule, correct) showed nowhere: now its step says why.
// B4. A helper that finished after Coder's turn ended showed "No prompt" and "Tool calls (0)" in View transcript.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import http from "node:http";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const call = (name, args, id) => ({ id: id || "c" + Math.random().toString(36).slice(2, 8), type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function fakeBucket() {
  const m = new Map();
  return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
}
// (2026-12-15: the chat runs in Manual, and the commands that should ask change a file: echo, sleep and [ only look, and
// Manual lets those run unasked, like Auto. A plain "Any other command" asks in Manual, so the card these tests wait on
// still comes.)
/** Coder's Worker with the real machine service (a chat with no repository) and a stand-in Grok. */
async function rig(opts = {}) {
  const R = await import("../src/coder-routes.mjs");
  const { saveConnection } = await import("../src/coder-github.mjs");
  const { createApp } = await import("../container/server.mjs");
  const roots = { root: await mkdtemp(join(tmpdir(), "lb2c-w-")), gitRoot: await mkdtemp(join(tmpdir(), "lb2c-g-")), memRoot: await mkdtemp(join(tmpdir(), "lb2c-m-")), bgRoot: await mkdtemp(join(tmpdir(), "lb2c-b-")) };
  const r = { seen: [], steps: [], n: 0, toMachine: [] };
  const srv = http.createServer(createApp({ ...roots, ...opts, send: async (req) => { r.seen.push(req); const k = r.n++; const s = r.steps[Math.min(k, r.steps.length - 1)]; return typeof s === "function" ? s(req) : s; } }));
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const base = "http://127.0.0.1:" + srv.address().port;
  const uid = "user-1234567890abcdef", id = "norepo-lb2c";
  r.bucket = fakeBucket();
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", GITHUB_APP_CLIENT_ID: "Iv1.abc", GITHUB_APP_CLIENT_SECRET: "shh", GITHUB_APP_SLUG: "gofarther-coder", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://coder.gofarther.dev", CODER_BUCKET: r.bucket };
  await saveConnection(env, r.bucket, uid, { access: "ghu_user" }, "ana");
  r.key = (f) => "coder/" + uid + "/" + id + "/" + f;
  await r.bucket.put(r.key("meta.json"), JSON.stringify(R.noRepoChatMeta(id, { mode: opts.mode || "default" })));
  const deps = { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => ({ id: uid, email: "me@x.y" }),
    container: () => ({ fetch: async (req) => { const u = new URL(req.url); const body = req.method === "POST" ? await req.clone().text() : undefined; if (req.method === "POST") r.toMachine.push({ p: u.pathname, body: JSON.parse(body || "null") }); if (r.slow && r.slow[u.pathname]) await sleep(r.slow[u.pathname]); return fetch(base + u.pathname + u.search, { method: req.method, headers: req.headers, body }); } }) };
  r.go = async (p, init = {}) => { const res = await R.handleCoder(new Request("https://gofarther.dev/api/coder/projects/" + id + p, { ...init, headers: { "content-type": "application/json" } }), env, {}, deps); return { status: res.status, data: await res.json().catch(() => null) }; };
  r.post = (p, b) => r.go(p, { method: "POST", body: JSON.stringify(b) });
  r.meta = () => JSON.parse(r.bucket.m.get(r.key("meta.json")));
  r.json = (f, d) => (r.bucket.m.has(r.key(f)) ? JSON.parse(r.bucket.m.get(r.key(f))) : d);
  r.until = async (f = (s) => !s.running) => { let st; for (let i = 0; i < 300; i++) { st = await r.go("/state?since=0"); if (st.data && f(st.data)) return st.data; await sleep(40); } return st && st.data; };
  // (The job has paused on its card, asked of the machine itself, so the Worker has not saved it yet. It was a fixed 0.7 s, too
  // short on a busy machine: the message then stopped a running job instead of closing a card. 2026-12-22.)
  r.pausedNow = async () => { for (let i = 0; i < 600; i++) { const st = await fetch(base + "/state?project=" + id + "&since=0").then((x) => x.json()).catch(() => null); if (st && st.running === false && (st.events || []).some((e) => e.type === "permission")) return st; await sleep(40); } throw new Error("the job never paused on its card"); };
  r.close = async () => { await r.post("/background", { id: "job1" }).catch(() => {}); srv.close(); };
  r.R = R; r.id = id;
  return r;
}
const users = (r) => r.json("events.json", []).filter((e) => e.type === "user").map((e) => e.text);
const settle = async (r) => { for (let i = 0; i < 4; i++) { await r.until(); await sleep(80); } };

test("LB2c-B2 a message queued behind a background wake that the machine refuses goes out once the chat is idle again (never stranded)", async () => {
  const r = await rig();
  r.steps = [say("Hi."), say("Hello back.")];
  try {
    await r.post("/message", { text: "hi", mid: "m-aaaaaaaa1" });
    await r.until();
    // (A real machine takes seconds to answer a start: the wake is still starting when the owner's message comes.)
    r.slow = { "/turn": 800, "/queue": 100 };
    const [w, u] = await Promise.all([r.post("/message", { fromBackground: true }), sleep(150).then(() => r.post("/message", { text: "hello", mid: "m-bbbbbbbb2" }))]);
    assert.equal(w.status, 409, "the machine had nothing to tell: no wake turn");
    assert.equal(u.status, 200);
    assert.equal(u.data.queued, true, "it waited behind the wake's start");
    await settle(r);
    assert.deepEqual(r.json("queue.json", []), [], "it left the line");
    assert.deepEqual(users(r), ["hi", "hello"], "it went out as the next message, once");
    assert.ok(r.json("events.json", []).some((e) => e.type === "done" && e.text === "Hello back."), "and Coder answered it");
    assert.equal(r.meta().status, "idle");
    assert.equal(r.meta().turn, 2);
  } finally { await r.close(); }
});

test("LB2c-B2b a message sent while a background wake turn really starts is read by it or goes out right after", async () => {
  const r = await rig();
  // (The background command ends when the test says so, after the turn that started it: it was `sleep 1; echo hi` and a fixed
  // 1.5 second wait. On a slow machine it either had not ended by then, or ended while the turn was still going, and Coder was
  // then told inside the turn, so nothing was left to tell. 2026-12-05.)
  const go = join(await mkdtemp(join(tmpdir(), "lb2c-go-")), "go");
  r.steps = [say("", [call("bash", { command: "until [ -f " + go + " ]; do sleep 0.05; done; touch " + go + "-seen; echo hi", run_in_background: true }, "b1")]), say("Started."), say("It ended."), say("Hello back.")];
  try {
    await r.post("/message", { text: "start it", mid: "m-aaaaaaaa1" });
    const st = await r.until((s) => s.events.some((e) => e.type === "permission"));
    await r.post("/answer", { pid: st.events.find((e) => e.type === "permission").pid, choice: "yes" });
    await r.until();
    await writeFile(go, "");
    for (let i = 0; i < 300 && (await r.go("/background")).data.untold !== 1; i++) await sleep(50);
    assert.equal((await r.go("/background")).data.untold, 1, "the command ended: Coder is to be told");
    r.slow = { "/turn": 800, "/queue": 100 };
    const [w, u] = await Promise.all([r.post("/message", { fromBackground: true }), sleep(150).then(() => r.post("/message", { text: "hello", mid: "m-bbbbbbbb2" }))]);
    assert.deepEqual([w.status, u.status], [200, 200]);
    await settle(r);
    assert.deepEqual(r.json("queue.json", []), []);
    assert.deepEqual(users(r), ["start it", "hello"]);
    assert.equal(r.meta().status, "idle");
  } finally { await r.close(); }
});

test("LB2c-B2c the Worker drains the line after any start that did not happen, but never from a start that was the line's own", () => {
  const src = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.match(src, /const drainAfter = async \(\) => \{\n        if \(body\.fromQueue === true\) return;/);
  assert.match(src, /const unclaimed = async \(res\) => \{ if \(await claim\.release\(\)\) await drainAfter\(\); return res; \};/);
  assert.match(src, /await dropLive\(bucket, uid, id\)\.catch\(\(\) => \{\}\);\n        await drainAfter\(\);/);
});

test("LB2c-B1 Ctrl+Enter (send now) while a permission card waits on the running job: the job stops, the card says so, and the queued message goes out at once", async () => {
  const r = await rig();
  r.steps = [say("", [call("bash", { command: "touch one" }, "b1")]), say("Got your note.")];
  try {
    await r.post("/message", { text: "run it", mid: "m-aaaaaaaa1" });
    await r.until((s) => s.events.some((e) => e.type === "permission"));
    const q = await r.post("/message", { text: "also this", mid: "m-bbbbbbbb2" });
    assert.equal(q.data.queued, true);
    const now = await r.post("/queue", { now: q.data.qid });
    assert.deepEqual([now.status, now.data.ok, now.data.stopped, now.data.reload], [200, true, true, true]);
    assert.deepEqual(now.data.queue, [], "already sent: the page follows the chat");
    await settle(r);
    const evs = r.json("events.json", []);
    assert.ok(evs.some((e) => e.type === "permanswer" && e.choice === "stop"), "the card says Stopped");
    assert.deepEqual(users(r), ["run it", "also this"]);
    assert.deepEqual(r.json("queue.json", []), []);
  } finally { await r.close(); }
});

test("LB2c-B1b Ctrl+Enter after the job paused on its permission card (not saved yet): the message closes the card and goes out once, never held for the card", async () => {
  const r = await rig({ parkMs: 300 });
  r.steps = [say("", [call("bash", { command: "touch one" }, "b1")]), say("Got your note.")];
  try {
    await r.post("/message", { text: "run it", mid: "m-aaaaaaaa1" });
    await sleep(120);
    const q = await r.post("/message", { text: "also this", mid: "m-bbbbbbbb2" });
    assert.equal(q.data.queued, true);
    await r.pausedNow();
    const now = await r.post("/queue", { now: q.data.qid });
    assert.deepEqual([now.status, now.data.ok, now.data.reload], [200, true, true]);
    await settle(r);
    const evs = r.json("events.json", []);
    assert.ok(evs.some((e) => e.type === "permanswer" && e.choice === "closed"), "closed by the message, as Claude Code's new_input");
    assert.deepEqual(users(r), ["run it", "also this"], "sent once, not twice");
    assert.equal(r.meta().parked, null);
    assert.deepEqual(r.json("queue.json", []), []);
    // And with the chat already saved as waiting on the card: Ctrl+Enter sends what waits too.
    r.steps = [say("", [call("bash", { command: "touch two" }, "b2")]), say("ok")];
    r.n = 0;
    await r.post("/message", { text: "run two", mid: "m-cccccccc3" });
    await sleep(120);
    const q2 = await r.post("/message", { text: "and this", mid: "m-dddddddd4" });
    await r.pausedNow();
    await r.until();
    assert.equal(r.meta().parked.kind, "permission", "saved waiting on its card");
    const now2 = await r.post("/queue", { now: q2.data.qid });
    assert.deepEqual([now2.status, now2.data.sent], [200, true]);
    await settle(r);
    assert.deepEqual(users(r).slice(-2), ["run two", "and this"]);
    assert.deepEqual(r.json("queue.json", []), []);
  } finally { await r.close(); }
});

test("LB2c-B1c the page: Ctrl+Enter in the empty box sends what waits while the job runs or waits on a permission card, and follows the chat after", () => {
  const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(page, /if \(!text && opts && opts\.now && S\.project && \(S\.running \|\| \(S\.project\.parked && S\.project\.parked\.kind === 'permission'\)\) && \(queuedNow\(\)\.length \|\| outOf\(S\.project\.id\)\.length\)\) \{[^\n]*return sendQueuedNow/);
  assert.match(page, /if \(r\.status === 200 && r\.data && r\.data\.ok && r\.data\.reload && typeof reloadChat === 'function'\) return reloadChat\(id\);/);
});

test("LB2c-B3/B4 a helper's transcript carries its refused calls' reasons, and is kept by its agent id after it leaves the list", async () => {
  const S = await import("../container/server.mjs");
  const row = { key: "h900", project: "p-lb2c", id: "toolu_x", kind: "agent", b: { entry: { id: "agent-77", prompt: "sleep 45 then echo", steps: [
    { type: "bash", id: "toolu_x-s1", command: "“Sleep then echo” · sleep 45" },
    { type: "result", id: "toolu_x-s1", code: -1, ran: false, output: "Blocked: sleep 45. Run blocking commands in the background with run_in_background: true" },
    { type: "bash", id: "toolu_x-s2", command: "“Sleep then echo” · echo LT8-late-done" },
    { type: "result", id: "toolu_x-s2", code: 0, output: "LT8-late-done" },
  ] } }, end: { at: 1, status: "completed" }, told: true };
  const tr = S.helperTranscript(row);
  assert.equal(tr.prompt, "sleep 45 then echo");
  assert.equal(tr.count, 2);
  assert.match(tr.steps[0].refused, /^Blocked: sleep 45\./, "the refusal is in the helper's step");
  assert.equal(tr.steps[1].refused, undefined);
  // Listed: found by agent id. Gone from the list (finished and told): still found, for this chat only.
  S.HELPERS.set("h900", row);
  assert.equal(S.helperByAgent("p-lb2c", "agent-77").count, 2);
  S.helpersOf("p-lb2c");
  assert.equal(S.HELPERS.has("h900"), false, "it left the list");
  const kept = S.helperByAgent("p-lb2c", "agent-77");
  assert.deepEqual([kept.prompt, kept.count, kept.ended.why], ["sleep 45 then echo", 2, "completed"]);
  assert.equal(S.helperByAgent("other-chat", "agent-77"), null);
  // The Worker passes an agent id's transcript through, with the refusals; the page asks for it when its own is short.
  const src = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.match(src, /if \(!outputIdOk\(want\)\) return json\(\{ error: "no such background command" \}, 400\);/); assert.ok((await import("../src/coder-helperchat.mjs")).outputIdOk("agent-77"));
  assert.match(src, /\.\.\.\(x && x\.refused \? \{ refused: String\(x\.refused\)\.slice\(0, 300\) \} : \{\}\)/);
  const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  // (Always asked of the machine since 2026-12-30, by the id it runs under; a refusal is in the step's output there: helper-transcript-1230.)
  assert.match(page, /'\/background\?output=' \+ encodeURIComponent\(ask\)/);
  assert.match(page, /\(x\.refused \? '<div class="cd-bgp-note cd-bgp-refused">Not run: '/);
});

test("LB2c-B4b the machine answers /bgout by agent id, and says when it is no longer kept", async () => {
  const S = await import("../container/server.mjs");
  const roots = { root: await mkdtemp(join(tmpdir(), "lb2c-w-")), gitRoot: await mkdtemp(join(tmpdir(), "lb2c-g-")), memRoot: await mkdtemp(join(tmpdir(), "lb2c-m-")), bgRoot: await mkdtemp(join(tmpdir(), "lb2c-b-")) };
  const srv = http.createServer(S.createApp({ ...roots, send: async () => say("ok") }));
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const base = "http://127.0.0.1:" + srv.address().port;
  try {
    S.HELPER_DONE.set("agent-88", { project: "p-lb2d", kind: "agent", prompt: "do it", steps: [{ tool: "bash", arg: "sleep 45", refused: "Blocked: sleep 45." }], count: 1 });
    const o = await (await fetch(base + "/bgout?project=p-lb2d&id=agent-88")).json();
    assert.deepEqual([o.ok, o.prompt, o.count, o.steps[0].refused], [true, "do it", 1, "Blocked: sleep 45."]);
    const gone = await (await fetch(base + "/bgout?project=p-lb2d&id=agent-99")).json();
    assert.equal(gone.ok, false);
  } finally { srv.close(); }
});
