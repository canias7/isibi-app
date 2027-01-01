// A LOCAL CHAT RUNS LIKE THE REFERENCE APP ON YOUR OWN COMPUTER (owner, 2026-12-04). What the local check found (B-19, 20, 21,
// 27, 28; C-5, 6, 9, 10, 12, 21, 23, 29) and what is built here:
//   1. Notifications: "finished", "needs your answer" and Coder's own notify show a desktop notification from a local chat;
//      the notify tool says what is true locally and has no 3-a-job limit there.
//   2. A turn is followed by the app, not by the chat on screen: its steps are saved as they come, leaving the chat or
//      reloading mid-turn loses nothing, and a helper that ends in a chat that is not on screen still wakes Coder.
//   3. The Memory page's personal instructions and rules, the Settings page's hooks and choices go with a local turn and are
//      used with the files on the computer; the trust note says "folder".
//   4. /autocompact works; the cloud's 92% is not applied locally.
//   5. No 60-step stop in a local chat.
//   6. /loop: fixed, self-paced and bare (loop.md or the maintenance prompt), also when the chat is not on screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import path from "node:path";
import { createRequire } from "node:module";
import * as RUN from "../container/coder-local.mjs";
import * as SRV from "../container/server.mjs";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";
import { localLoop, loopNext, LOOP_EXPIRY_MS, MAINTENANCE_PROMPT } from "../container/coder-loop.mjs";
import { compactSettings, compactLimits } from "../container/coder-compact.mjs";
import { isAppPath } from "../src/coder-page.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const tmp = (n) => mkdtempSync(join(tmpdir(), "lr1204-" + n + "-"));
const said = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const QUIET = { ...process.env, CODER_ENABLE_PROMPT_SUGGESTION: "false" };
async function runner(send, { home = "", files = null } = {}) {
  const d = tmp("dir"), roots = [tmp("mem"), tmp("git"), tmp("bg")], h = home || tmp("home");
  if (files) files(d, h);
  const r = await RUN.makeLocalRunner({ folder: d, send, memRoot: roots[0], gitRoot: roots[1], bgRoot: roots[2], home: h, login: {}, env: QUIET });
  return { r, d, h, clean: async () => { await r.close(); for (const x of [d, h, ...roots]) rmSync(x, { recursive: true, force: true }); } };
}
async function turn(r, chat, body) {
  const t = await r.call("POST", "/turn", { project: chat, messages: [], mode: "default", rules: { allow: [] }, ...body });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  let st = null;
  for (let i = 0; i < 1200 && !(st && st.result); i++) { st = (await r.call("GET", "/state?project=" + chat + "&since=0")).body; await new Promise((ok) => setTimeout(ok, 25)); }
  assert.ok(st && st.result, "the turn ended");
  return st;
}
// (Only the chat's own requests are scripted: the ones that carry its tools. Any other call of the runner gets a plain line.)
const scripted = (steps) => { const seen = []; let i = 0; const send = async (req) => { const own = Array.isArray(req && req.tools) && req.tools.some((t) => (t.name || (t.function && t.function.name)) === "notify"); if (!own) return said("ok"); seen.push(req); const s = steps[Math.min(i, steps.length - 1)]; i++; return typeof s === "function" ? s(i) : s; }; return { send, seen }; };

// ── 1 + 5. THE NOTIFY TOOL AND THE STEP LIMIT, in the real runner ─────────────────────────────────────────────────────────
test("LR1 a local chat's notify says what is true here and has no 3-a-job limit; 65 steps in one turn end with the answer, not at 60", async () => {
  const N = 65;
  const s = scripted([(i) => (i <= N ? callTool("notify", { message: "step " + i }, "c" + i) : said("All done."))]);
  const { r, clean } = await runner(s.send);
  try {
    // (Each notify waits for the page's word, 2026-12-09: answered here as the page does, "shown".)
    const acked = new Set();
    let on = true;
    const pager = (async () => { while (on) { const b = (await r.call("GET", "/state?project=local-lr1&since=0")).body || {}; for (const e of b.events || []) if (e.type === "notify" && e.nid && !acked.has(e.nid)) { acked.add(e.nid); await r.call("POST", "/answer", { project: "local-lr1", pid: e.nid, choice: "notified", localSent: true }); } await new Promise((ok) => setTimeout(ok, 10)); } })();
    let st;
    try { st = await turn(r, "local-lr1", { text: "tell me as you go" }); } finally { on = false; await pager; }
    const notes = st.events.filter((e) => e.type === "notify");
    assert.equal(notes.length, N, "every notify of a local chat is shown (the cloud stops at 3 a job)");
    assert.equal(st.events.some((e) => e.type === "error" && /limit of \d+ steps/.test(e.text || "")), false, "no 60-step stop");
    assert.equal(st.result.status, "done");
    assert.equal(st.result.summary, "All done.");
    assert.ok(st.result.rounds > 60, "more than 60 steps ran: " + st.result.rounds);
    const back = JSON.stringify(s.seen[1].messages);
    assert.match(back, /shown as a desktop notification on this computer, and in the chat/);
    assert.doesNotMatch(back, /sent to the owner's devices/);
    // The runner says which turn this is, for a page that opens the chat later.
    assert.ok(Number(st.started) > 0, "/state names the turn's start");
  } finally { await clean(); }
});

// ── 3. THE ACCOUNT'S SETTINGS, with the files on the computer ─────────────────────────────────────────────────────────────
test("LR2 withAccount: (since 2026-12-16) the computer's instructions and rules alone, an old Worker's cloud copy ignored; hooks from both run; disableAllHooks: the computer's file wins; choices pass", () => {
  const page = { personal: "PAGE: answer in French.", personalRules: { "style.md": "page style", "only-page.md": "page only", "../bad.md": "x" }, hooks: { hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "echo page" }] }], Stop: [{ hooks: [{ type: "command", command: "echo stop" }] }] }, disableAllHooks: true }, prefs: { bashEditDiffEnabled: true, instructionFiles: "claude-md", bgMaxMs: 5, diskWarnGib: 1 } };
  const settings = { hooks: { PreToolUse: [{ matcher: "Edit", hooks: [{ type: "command", command: "echo file" }] }] }, disableAllHooks: false };
  const a = RUN.withAccount(page, { settings, mine: { personal: "FILE: use tabs.", rules: { "style.md": "file style" } }, prefs: { autoMemoryOff: true } });
  // (No cloud copy since 2026-12-16, nocloudmem-1216.test.mjs: ~/.coder's files alone.)
  assert.equal(a.personal, "FILE: use tabs.");
  assert.deepEqual(a.personalRules, { "style.md": "file style" });
  assert.deepEqual(a.hooks.hooks.PreToolUse.map((g) => g.matcher), ["Bash", "Edit"], "both run: the page's, then the file's");
  assert.equal(a.hooks.hooks.Stop.length, 1);
  assert.equal(a.hooks.disableAllHooks, false, "one value: the computer's file wins");
  assert.deepEqual(a.prefs, { bashEditDiffEnabled: true, instructionFiles: "claude-md", autoMemoryOff: true }, "the page's choices that apply on a computer; nothing of the cloud machine's");
  // Nothing typed on the pages: as before, the computer's files alone.
  const b = RUN.withAccount(null, { settings, mine: { personal: "FILE", rules: {} } });
  assert.equal(b.personal, "FILE"); assert.deepEqual(b.hooks, { hooks: settings.hooks, disableAllHooks: false }); assert.deepEqual(b.prefs, {});
  // The page turns hooks off and the file says nothing: off.
  assert.equal(RUN.withAccount({ hooks: { disableAllHooks: true } }, {}).hooks.disableAllHooks, true);
});

test("LR3 in the real runner: Coder reads ~/.coder/CODER.md and not an old Worker's cloud instructions (2026-12-16); a page hook and a file hook both run", async () => {
  const s = scripted([callTool("notify", { message: "hi" }), said("Bonjour.")]);
  let out = "";
  const { r, clean } = await runner(s.send, { files: (d, h) => {
    out = join(h, "hooks.log");
    mkdirSync(join(h, ".coder"), { recursive: true });
    writeFileSync(join(h, ".coder", "CODER.md"), "FILE-INSTRUCTION: use tabs.");
    writeFileSync(join(h, ".coder", "settings.json"), JSON.stringify({ hooks: { PostToolUse: [{ matcher: "*", hooks: [{ type: "command", command: "echo file >> " + JSON.stringify(out) }] }] } }));
  } });
  try {
    const account = { personal: "PAGE-INSTRUCTION: answer in French.", personalRules: { "tone.md": "PAGE-RULE: be brief." }, hooks: { hooks: { PostToolUse: [{ matcher: "*", hooks: [{ type: "command", command: "echo page >> " + JSON.stringify(out) }] }] } }, prefs: {} };
    const st = await turn(r, "local-lr3", { text: "hello", account });
    assert.equal(st.result.status, "done");
    const sent = JSON.stringify(s.seen[0].messages);
    assert.ok(sent.indexOf("FILE-INSTRUCTION") > 0, "the computer's own file reaches a local chat");
    assert.equal(sent.includes("PAGE-INSTRUCTION"), false, "the cloud copy does not (2026-12-16)");
    assert.equal(sent.includes("PAGE-RULE"), false, "nor its rules");
    const ran = existsSync(out) ? readFileSync(out, "utf8").trim().split("\n").sort() : [];
    assert.deepEqual(ran, ["file", "page"], "the Settings page's hook and the file's hook both ran");
  } finally { await clean(); }
});

test("LR4 the trust note says folder in a local chat (repository in a cloud one), and the behaviour is kept: the project's allow rules wait for the switch", async () => {
  assert.match(SRV.heldNote({ n: 1, key: "permissions.allow", file: ".coder/settings.json" }, true), /this folder has not been trusted\. Turn on "Trust this folder's settings"/);
  assert.match(SRV.heldNote({ n: 2, key: "permissions.allow", file: ".coder/settings.json" }), /entries from \.coder\/settings\.json: this repository has not been trusted\. Turn on "Trust this repository's settings"/);
  const s = scripted([said("Hi.")]);
  const { r, clean } = await runner(s.send, { files: (d) => { mkdirSync(join(d, ".coder")); writeFileSync(join(d, ".coder", "settings.json"), JSON.stringify({ permissions: { allow: ["Bash(npm test)"] } })); } });
  try {
    const st = await turn(r, "local-lr4", { text: "hi" });
    const note = st.events.find((e) => e.type === "note" && /has not been trusted/.test(e.text || ""));
    assert.ok(note, "still held until trusted");
    assert.match(note.text, /this folder has not been trusted/);
    assert.doesNotMatch(note.text, /repository/);
    // Trusted: used, no note.
    const st2 = await turn(r, "local-lr4", { text: "again", rules: { allow: [], trust: true } });
    assert.equal(st2.events.some((e) => e.type === "note" && /has not been trusted/.test(e.text || "")), false);
  } finally { await clean(); }
});

// ── 4. AUTO-COMPACT ───────────────────────────────────────────────────────────────────────────────────────────────────────
test("LR5 auto-compact locally: no 92% of the cloud's (the model's limit, 467,000 of 500,000); the person's own percentage and the chat's /autocompact window still apply", () => {
  assert.equal(compactSettings(SRV.compactVarsFor({})).pct, 92, "a cloud machine sets 92");
  const loc = compactSettings(SRV.compactVarsLocal({}));
  assert.equal(loc.pct, null);
  assert.equal(compactLimits({ contextWindow: 500_000, pct: loc.pct }).threshold, 467_000);
  assert.equal(compactLimits({ contextWindow: 500_000, pct: 92 }).threshold, 441_600);
  assert.equal(compactSettings(SRV.compactVarsLocal({ CODER_AUTOCOMPACT_PCT_OVERRIDE: "80" })).pct, 80, "their own still applies");
  assert.equal(compactSettings(SRV.compactVarsLocal(SRV.withChatWindow({}, {}, 200_000))).window, 200_000, "/autocompact 200k");
  assert.match(readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8"), /compactVars: compactVarsFor\(rawVars\), \.\.\.\(LOCAL \? \{ compactVars: compactVarsLocal\(rawVars\) \} : \{\}\)/);
});

// ── THE WORKER ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const uid = "user-1234567890abcdef", INSTALL = "0123456789abcdef0123456789abcdef", me = { id: uid, email: "me@x.y" };
const mkBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), body: m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
const mkEnv = (bucket) => ({ CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket });
const localChat = async (bucket, id = "local-abc1") => { await bucket.put("coder/" + uid + "/" + id + "/meta.json", JSON.stringify(L.localChatMeta(id, { folder: "/Users/ana/shop", computer: "Ana's MacBook", computerId: INSTALL }))); return id; };
const coder = (env) => async (p, init = {}) => { const r = await R.handleCoder(new Request("https://gofarther.dev/api/coder/" + p, { ...init, headers: { "content-type": "application/json" } }), env, {}, { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => me, container: () => ({ fetch: async () => { throw new Error("no machine: Coder is local"); } }), cloudPaused: true }); return { status: r.status, data: await r.json().catch(() => null) }; };
const post = (body) => ({ method: "POST", body: JSON.stringify(body) });
const stored = async (bucket, id, f) => JSON.parse(bucket.m.get("coder/" + uid + "/" + id + "/" + f) || "null");

test("LR6 steps saved as the turn goes: a partial save adds the steps only; the end saves the rest, the conversation and which turn it was", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket), id = await localChat(bucket), go = coder(env);
  const a = await go("projects/" + id + "/local-save", post({ partial: true, title: "fix the cart", events: [{ at: 1, type: "user", text: "fix the cart" }, { at: 2, type: "bash", text: "ls" }] }));
  assert.equal(a.status, 200);
  assert.equal(a.data.project.title, "fix the cart", "listed with its title from the first steps");
  assert.equal(a.data.project.turn, 0, "the turn is not over");
  assert.equal(await stored(bucket, id, "messages.json"), null, "the conversation waits for the end");
  assert.equal((await stored(bucket, id, "events.json")).length, 2);
  await go("projects/" + id + "/local-save", post({ partial: true, events: [{ at: 3, type: "bash", text: "npm test" }] }));
  const end = await go("projects/" + id + "/local-save", post({ events: [{ at: 4, type: "done", text: "Fixed." }], messages: [{ role: "user", content: "fix the cart" }, { role: "assistant", content: "Fixed." }], title: "fix the cart", turnAt: 1765000000000 }));
  assert.equal(end.data.project.turn, 1);
  assert.equal(end.data.project.localTurnAt, 1765000000000);
  assert.deepEqual((await stored(bucket, id, "events.json")).map((e) => e.at), [1, 2, 3, 4], "each step once, in order");
  assert.equal((await stored(bucket, id, "messages.json")).length, 2);
  // The chat opened again knows that turn was saved.
  assert.equal((await go("projects/" + id)).data.project.localTurnAt, 1765000000000);
});

test("LR7 /autocompact is kept for a local chat and handed to its turns; local-setup carries the account's instructions, rules, hooks and choices, and /loop's words", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket), id = await localChat(bucket), go = coder(env);
  assert.ok(L.LOCAL_ALLOWED.has("autocompact"));
  const ac = await go("projects/" + id + "/autocompact", post({ value: "200k" }));
  assert.equal(ac.status, 200, JSON.stringify(ac.data));
  assert.equal(ac.data.window, 200000);
  assert.equal(ac.data.project.autoCompactWindow, 200000);
  assert.equal((await go("projects/" + id + "/autocompact", post({ value: "5" }))).status, 400, "a window under 100K is refused, as in a cloud chat");
  // What the person typed on the Settings page: a hook, and two choices.
  const hooks = JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: "echo done" }] }] } });
  const set = await go("settings", post({ prefs: { hooks, bashEditDiffEnabled: true, instructionFiles: "claude-md" } }));
  assert.equal(set.status, 200, JSON.stringify(set.data));
  const s = await go("projects/" + id + "/local-setup");
  assert.equal(s.status, 200);
  assert.equal(s.data.autoCompactWindow, 200000);
  assert.deepEqual(s.data.account.hooks.hooks.Stop[0].hooks[0].command, "echo done");
  assert.equal(s.data.account.prefs.bashEditDiffEnabled, true);
  assert.equal(s.data.account.prefs.instructionFiles, "claude-md");
  assert.equal("bgMaxMs" in s.data.account.prefs, false, "nothing of the cloud machine's");
  assert.equal("personal" in s.data.account, false, "no cloud instructions since 2026-12-16");
  assert.equal(s.data.loop, undefined);
  // /loop's words, one copy.
  const fixed = (await go("projects/" + id + "/local-setup?loop=" + encodeURIComponent("5m check the deploy"))).data.loop;
  assert.deepEqual([fixed.mode, fixed.seconds, fixed.words], ["fixed", 300, "every 5 minutes"]);
  const bare = (await go("projects/" + id + "/local-setup?loop=")).data.loop;
  assert.equal(bare.mode, "dynamic");
  // Other actions that would reach a Coder machine stay refused.
  assert.equal((await go("projects/" + id + "/message", post({ text: "x" }))).status, 409);
});

// ── 6. /loop ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("LR8 /loop's three forms: an interval is a fixed schedule (rounded and said), none is self-paced, no prompt runs loop.md or the maintenance prompt; a round's last line chooses the next wait or ends the loop", () => {
  const f = localLoop("5m check the deploy");
  assert.deepEqual([f.mode, f.seconds, f.rounded], ["fixed", 300, false]);
  assert.match(f.prompt, /check the deploy/); assert.doesNotMatch(f.prompt, /Next check/);
  assert.deepEqual([localLoop("30s ping").seconds, localLoop("7m ping").rounded, localLoop("check CI every 2 hours").seconds], [60, true, 7200], "seconds round up to a minute; 7m is rounded to a clean step");
  const d = localLoop("check whether CI passed");
  assert.equal(d.mode, "dynamic");
  assert.match(d.prompt, /between 1 and 60 minutes/); assert.match(d.prompt, /Next check: <N>m/); assert.match(d.prompt, /Loop done:/);
  assert.doesNotMatch(d.prompt + f.prompt, /cron_create|schedule_wakeup/, "a local chat has no scheduling tools: the app keeps the loop");
  const bare = localLoop("");
  assert.equal(bare.mode, "dynamic");
  assert.match(bare.prompt, /\.coder\/loop\.md/); assert.match(bare.prompt, /~\/\.coder\/loop\.md/); assert.ok(bare.prompt.includes(MAINTENANCE_PROMPT));
  assert.match(bare.prompt, /this chat's folder/); assert.doesNotMatch(bare.prompt, /repository/);
  assert.equal(localLoop("15m").mode, "fixed", "an interval alone: the default prompt on a fixed schedule");
  assert.match(localLoop("15m").prompt, /loop\.md/);
  assert.equal(LOOP_EXPIRY_MS, 30 * 86400000);
  assert.deepEqual(loopNext("CI is still running.\n\nNext check: 3m - the build is finishing"), { minutes: 3 });
  assert.deepEqual(loopNext("Quiet.\n**Next check: 240m - nothing pending**"), { minutes: 60 }, "at most an hour");
  assert.deepEqual(loopNext("Next check: 0m - now"), { minutes: 1 }, "at least a minute");
  assert.deepEqual(loopNext("All merged.\nLoop done: the pull request is merged"), { done: true });
  assert.equal(loopNext("I looked at CI."), null, "neither: the loop stops");
  // (Since 2026-12-07, local-cron-1207: the page's /loop is a turn through the scheduling tools, as the reference's; the
  // page keeps and fires what they schedule.) It no longer sends /autocompact away.
  assert.match(PAGE, /return localSend\(t, \{ slash: true \}\)/);
  assert.doesNotMatch(PAGE, /function loopNextOf\(answer\)/);
  assert.doesNotMatch(PAGE, /LOCAL_CLOUD_CMDS = \/\^\\\/\(autocompact/);
});

// ── IN CHROMIUM, the desktop bridge stubbed: the runner's answers come from this test ──────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const SHOP = "/Users/ana/projects/shop", BLOG = "/Users/ana/projects/blog";
const BRIDGE = `(() => {
  window.__notes = [];
  window.Notification = class { constructor(t, o) { window.__notes.push([t, (o && o.body) || '']); } close() {} static requestPermission() { return Promise.resolve('granted'); } };
  window.Notification.permission = 'granted';
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${INSTALL}', platform: 'darwin', signedIn: true }), recent: async () => [], choose: async () => null, trust: async () => true, forget: async () => true,
    inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }), signin: async () => ({ ok: true, computerId: '${INSTALL}' }),
    start: async (o) => window.__runner({ op: 'start', chat: o.chat }), stop: async (o) => window.__runner({ op: 'stop', chat: o.chat }),
    onWake: (f) => { const was = window.__wake; window.__wake = (m) => { if (was) was(m); f(m); }; },
    call: async (o) => window.__runner({ op: 'call', chat: o.chat, method: o.method, path: o.path, body: o.body }) } }; })();`;
const metaOf = (id, folder, more = {}) => ({ id, name: folder.split("/").pop(), repo: "", title: "", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: INSTALL, folder, mode: "default", turn: 0, at: Date.now(), status: "idle", ...more });

// The world behind the page: Coder's server (two local chats and what was saved for each) and the runners in the desktop app.
async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", userAgent: "Mozilla/5.0 GoFartherDesktop/1.0 Chrome" });
  await ctx.addInitScript(BRIDGE);
  const errors = [], api = [], calls = [];
  const chats = { "local-shop1": { meta: metaOf("local-shop1", SHOP, { title: "Fix the cart", turn: 1 }), events: [{ at: 10, type: "user", text: "Fix the cart" }, { at: 11, type: "done", text: "Fixed the cart total." }], messages: [{ role: "user", content: "Fix the cart" }, { role: "assistant", content: "Fixed the cart total." }] },
    "local-blog1": { meta: metaOf("local-blog1", BLOG, { title: "Write the post", turn: 1 }), events: [{ at: 20, type: "user", text: "Write the post" }, { at: 21, type: "done", text: "Wrote it." }], messages: [{ role: "user", content: "Write the post" }, { role: "assistant", content: "Wrote it." }] } };
  // (The runners: each chat's turn as the real /state gives it. A test adds steps and ends the turn.)
  const runners = {};
  let clock = 1765000000000;
  const world = { chats, runners, calls, api, errors, loop: (a) => localLoop(a), autoWindow: {},
    step(chat, e) { runners[chat].events.push({ at: ++clock, ...e }); },
    finish(chat, text, more = {}) { const t = runners[chat]; t.events.push({ at: ++clock, type: "done", text }); t.running = false; t.result = { status: "done", summary: text, messages: [...t.messages, { role: "user", content: t.text || "(wake)" }, { role: "assistant", content: text }], ...more }; },
    untold: {} };
  await ctx.exposeBinding("__runner", async (_src, o) => {
    if (o.op === "start") { calls.push(["start", o.chat]); runners[o.chat] = runners[o.chat] || { events: [], running: false, result: null, started: 0, up: true }; return { ok: true }; }
    if (o.op === "stop") { calls.push(["stop", o.chat]); delete runners[o.chat]; return { ok: true, stopped: true }; }
    const p = String(o.path || "").split("?")[0], t = runners[o.chat];
    calls.push(["call", o.chat, o.method, p, o.body]);
    if (!t) return { status: 404, body: { error: "not running", notRunning: true } };
    if (p === "/turn") {
      if (t.running) return { status: 409, body: { error: "busy" } };
      if (o.body.wake === true && !world.untold[o.chat]) return { status: 409, body: { error: "nothing to tell" } };
      world.untold[o.chat] = 0;
      Object.assign(t, { running: true, result: null, started: ++clock, text: o.body.text, messages: o.body.messages || [], events: o.body.wake ? [] : [{ at: ++clock, type: "user", text: o.body.shown || o.body.text }] });
      return { status: 200, body: { ok: true } };
    }
    if (p === "/state") { const since = Number(new URL("http://x" + o.path).searchParams.get("since")) || 0; if (!t.started) return { status: 200, body: { status: "idle", events: [], running: false, background: [] } }; return { status: 200, body: { running: t.running, started: t.started, events: t.events.slice(since), next: t.events.length, ...(t.result ? { result: t.result } : {}), background: [] } }; }
    if (p === "/bgstate") return { status: 200, body: { ok: true, background: [], finished: [], late: [], earlier: [], untold: world.untold[o.chat] || 0, hooks: 0, running: t.running } };
    return { status: 200, body: { ok: true } };
  });
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      const mm = /^\/api\/coder\/projects\/(local-[a-z0-9]+)(?:\/([a-z-]+))?$/.exec(u.pathname);
      let body = {}; try { body = JSON.parse(req.postData() || "{}"); } catch { body = {}; }
      api.push([m, u.pathname + u.search, body]);
      if (mm && chats[mm[1]]) {
        const c = chats[mm[1]], act = mm[2] || "";
        if (!act && m === "GET") return j({ ok: true, project: c.meta, events: c.events, messages: c.messages, queue: [] });
        if (act === "local-save" && m === "POST") {
          c.events = body.replace ? body.events : c.events.concat(body.events || []);
          if (body.partial === true) { c.meta = { ...c.meta, at: Date.now() }; return j({ ok: true, project: c.meta }); }
          if (Array.isArray(body.messages)) c.messages = body.messages;
          c.meta = { ...c.meta, turn: c.meta.turn + 1, ...(body.turnAt ? { localTurnAt: body.turnAt } : {}), at: Date.now() };
          return j({ ok: true, project: c.meta });
        }
        if (act === "local-setup") { const tn = u.searchParams.get("slash") ? R.slashTurn(u.searchParams.get("slash"), { local: true }) : null; return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default", account: { personal: "PAGE-INSTRUCTION", personalRules: {}, hooks: null, prefs: { bashEditDiffEnabled: true } }, autoCompactWindow: c.meta.autoCompactWindow || 0, ...(u.searchParams.has("loop") ? { loop: localLoop(u.searchParams.get("loop")) } : {}), ...(tn ? { turn: { label: tn.label, text: tn.text } } : {}) }); }
        if (act === "autocompact" && m === "POST") { const w = /^200k$/i.test(body.value) ? 200000 : 0; c.meta = { ...c.meta, autoCompactWindow: w }; return j({ ok: true, window: w, project: c.meta }); }
        return j({ error: "lives on", local: true }, 409);
      }
      const API = {
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { projects: Object.values(chats).map((c) => ({ id: c.meta.id, title: c.meta.title, repo: "", where: "local", computer: c.meta.computer, computerId: INSTALL, name: c.meta.name, at: c.meta.at })) },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  p.__api = api;
  return { ctx, p, ...world, world };
}
const openChat = async (p, id, text) => { const api = p.__api, n = () => api.filter((x) => x[0] === "GET" && x[1] === "/api/coder/projects/" + id).length, was = n(); await p.click(`.gf-item[data-chat="${id}"]`); const end = Date.now() + 2000; while (n() === was && Date.now() < end) await new Promise((ok) => setTimeout(ok, 30)); await p.waitForFunction((t) => document.body.textContent.includes(t), text); await p.waitForSelector("#cdIn"); await new Promise((ok) => setTimeout(ok, 250)); };
const sendMsg = async (p, text) => { await p.fill("#cdIn", text); await p.press("#cdIn", "Enter"); };
const until = async (f, ms = 8000, why = "") => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return; await new Promise((ok) => setTimeout(ok, 50)); } assert.fail("waited too long" + (why ? ": " + why : "")); };
const saves = (api, id) => api.filter((x) => x[0] === "POST" && x[1] === "/api/coder/projects/" + id + "/local-save").map((x) => x[2]);
const turns = (calls, id) => calls.filter((c) => c[0] === "call" && c[1] === id && c[3] === "/turn").map((c) => c[4]);
const once = (events) => { const k = events.map((e) => JSON.stringify(e)); return new Set(k).size === k.length; };

test("LR9 leaving a chat mid-turn loses nothing: its steps are saved as they come, the turn goes on off screen, the end is saved, and you are told it finished; coming back shows it all once", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, world, chats, calls, api, errors } = await site(browser);
    await openChat(p, "local-shop1", "Fixed the cart total.");
    await sendMsg(p, "add a coupon field");
    await until(() => turns(calls, "local-shop1").length === 1);
    const body = turns(calls, "local-shop1")[0];
    // (3) the account's settings go with the turn.
    assert.equal(body.account.personal, "PAGE-INSTRUCTION");
    assert.equal(body.account.prefs.bashEditDiffEnabled, true);
    world.step("local-shop1", { type: "note", text: "Reading cart.js" });
    await p.waitForFunction(() => document.body.textContent.includes("Reading cart.js"));
    // Saved while it runs (it was only saved at the end).
    await until(() => saves(api, "local-shop1").some((b) => b.partial === true && b.events.some((e) => e.text === "Reading cart.js")), 8000, "a save as it goes");
    assert.equal(chats["local-shop1"].meta.turn, 1, "the turn is not over");
    // Leave for the other chat, mid-turn.
    await openChat(p, "local-blog1", "Wrote it.");
    assert.equal(await p.evaluate(() => document.body.textContent.includes("Reading cart.js")), false);
    world.step("local-shop1", { type: "note", text: "Editing cart.js" });
    // Needs your answer, in the chat you are not looking at: a desktop notification.
    world.step("local-shop1", { type: "permission", id: "p1", tool: "bash", desc: "npm test", lines: ["npm test"] });
    world.step("local-shop1", { type: "notify", text: "Half way there" });
    await until(async () => (await p.evaluate(() => window.__notes.length)) >= 2, 8000, "notifications");
    let notes = await p.evaluate(() => window.__notes);
    assert.ok(notes.some((n) => /Coder needs your approval · Fix the cart/.test(n[0]) && /^Run npm test/.test(n[1])), JSON.stringify(notes));
    assert.ok(notes.some((n) => n[0] === "Coder · Fix the cart" && n[1] === "Half way there"), JSON.stringify(notes));
    world.finish("local-shop1", "Added the coupon field.");
    await until(() => chats["local-shop1"].meta.turn === 2, 8000, "the end saved from off screen");
    const c = chats["local-shop1"];
    assert.deepEqual(c.events.filter((e) => e.at > 100).map((e) => e.text || e.type), ["add a coupon field", "Reading cart.js", "Editing cart.js", "permission", "Half way there", "Added the coupon field."]);
    assert.ok(once(c.events), "each step saved once");
    assert.equal(c.messages.at(-1).content, "Added the coupon field.", "the conversation too");
    assert.ok(c.meta.localTurnAt > 0);
    await until(async () => (await p.evaluate(() => window.__notes)).some((n) => /^Coder finished · Fix the cart/.test(n[0])), 5000, "the finished notification");
    // Back: everything, once, and not working.
    await openChat(p, "local-shop1", "Added the coupon field.");
    assert.equal(await p.evaluate(() => document.body.textContent.split("Editing cart.js").length - 1), 1);
    await new Promise((ok) => setTimeout(ok, 700));
    assert.equal(chats["local-shop1"].meta.turn, 2, "not saved a second time");
    // Looking at the chat with the window in front: no notification for its own steps.
    const before = (await p.evaluate(() => window.__notes)).length;
    await sendMsg(p, "thanks");
    await until(() => turns(calls, "local-shop1").length === 2);
    world.step("local-shop1", { type: "notify", text: "seen on screen" });
    world.finish("local-shop1", "You're welcome.");
    await p.waitForFunction(() => document.body.textContent.includes("You're welcome."));
    await until(() => chats["local-shop1"].meta.turn === 3);
    if (await p.evaluate(() => document.hasFocus())) assert.equal((await p.evaluate(() => window.__notes)).length, before, "none while you look at it");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LR10 coming back to a chat mid-turn, and reloading the page mid-turn: the running turn is taken up where it is, shown once, and saved at its end; a turn that ended while no page watched is saved when the chat opens", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, world, chats, calls, api, errors } = await site(browser);
    await openChat(p, "local-shop1", "Fixed the cart total.");
    await sendMsg(p, "rename the helper");
    await until(() => turns(calls, "local-shop1").length === 1);
    world.step("local-shop1", { type: "note", text: "Step one" });
    await p.waitForFunction(() => document.body.textContent.includes("Step one"));
    // Away and back, in the page: still working, with the step made meanwhile.
    await openChat(p, "local-blog1", "Wrote it.");
    world.step("local-shop1", { type: "note", text: "Step two" });
    await openChat(p, "local-shop1", "Step two");
    await p.waitForSelector("#cdStop", { timeout: 5000 });
    assert.equal(await p.evaluate(() => document.body.textContent.split("Step one").length - 1), 1, "shown once");
    // Wait for a save as it goes, then RELOAD mid-turn (the runner lives in the desktop app, not in the page).
    await until(() => saves(api, "local-shop1").some((b) => b.partial === true), 8000);
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
    await openChat(p, "local-shop1", "Step one");
    world.step("local-shop1", { type: "note", text: "Step three" });
    await p.waitForFunction(() => document.body.textContent.includes("Step three"), null, { timeout: 8000 });
    await p.waitForSelector("#cdStop");
    for (const s of ["Step one", "Step two", "Step three", "rename the helper"]) assert.equal(await p.evaluate((t) => document.querySelectorAll(".cd-chat, body")[0].textContent.split(t).length - 1, s) >= 1, true, s);
    assert.equal(await p.evaluate(() => document.body.textContent.split("Step two").length - 1), 1, "not drawn twice after the reload");
    world.finish("local-shop1", "Renamed it.");
    await p.waitForFunction(() => document.body.textContent.includes("Renamed it."));
    await until(() => chats["local-shop1"].meta.turn === 2, 8000);
    const c = chats["local-shop1"];
    assert.deepEqual(c.events.filter((e) => e.at > 100).map((e) => e.text), ["rename the helper", "Step one", "Step two", "Step three", "Renamed it."]);
    assert.ok(once(c.events));
    assert.equal(c.messages.at(-1).content, "Renamed it.");
    assert.equal(calls.filter((x) => x[0] === "stop").length, 0, "nothing was stopped");
    // A TURN THAT ENDS WHILE NO PAGE WATCHES: started, the page reloads and stays on the other chat, the turn ends; opening
    // the chat saves it then (once).
    await sendMsg(p, "one more thing");
    await until(() => turns(calls, "local-shop1").length === 2);
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
    await openChat(p, "local-blog1", "Wrote it.");
    world.step("local-shop1", { type: "note", text: "Quiet step" });
    world.finish("local-shop1", "Did the last thing.");
    await new Promise((ok) => setTimeout(ok, 600));
    await openChat(p, "local-shop1", "Did the last thing.");
    await until(() => chats["local-shop1"].meta.turn === 3, 8000, "saved when opened");
    assert.equal(chats["local-shop1"].messages.at(-1).content, "Did the last thing.");
    assert.ok(once(chats["local-shop1"].events));
    // Opened again: that turn is known as saved, so nothing more is saved.
    await openChat(p, "local-blog1", "Wrote it.");
    await openChat(p, "local-shop1", "Did the last thing.");
    await new Promise((ok) => setTimeout(ok, 900));
    assert.equal(chats["local-shop1"].meta.turn, 3);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LR11 a helper that ends in a chat that is not on screen still wakes Coder: the wake turn starts there with its saved conversation and is saved", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, world, chats, calls, api, errors } = await site(browser);
    await openChat(p, "local-blog1", "Wrote it.");
    world.untold["local-shop1"] = 1;
    await p.evaluate(() => window.__wake({ chat: "local-shop1" }));
    await until(() => turns(calls, "local-shop1").length === 1, 8000, "the wake turn");
    const b = turns(calls, "local-shop1")[0];
    assert.equal(b.wake, true); assert.equal(b.text, "");
    assert.deepEqual(b.messages.map((m) => m.content), ["Fix the cart", "Fixed the cart total."], "the chat's saved conversation");
    assert.ok(calls.some((c) => c[0] === "start" && c[1] === "local-shop1"), "its runner is started for it");
    world.finish("local-shop1", "The helper finished: all tests pass.");
    await until(() => chats["local-shop1"].meta.turn === 2, 8000);
    assert.equal(chats["local-shop1"].events.at(-1).text, "The helper finished: all tests pass.");
    assert.equal(await p.evaluate(() => document.body.textContent.includes("The helper finished")), false, "the chat on screen is untouched");
    // Nothing to tell: no turn, no error.
    await p.evaluate(() => window.__wake({ chat: "local-shop1" }));
    await new Promise((ok) => setTimeout(ok, 500));
    assert.equal(chats["local-shop1"].meta.turn, 2);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// (Redone 2026-12-07, local-cron-1207: /loop goes through the scheduling tools; the runner's result says what was scheduled
// (cronAdds, wakeup) and the open app fires it between turns, on screen or off.)
test("LR12 /autocompact and /loop in a local chat: the window is kept and goes with the next turn; a self-paced loop wakes when schedule_wakeup said, off screen too, and ends on stop; a fixed loop runs on its cron and /loop off stops it", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, world, chats, calls, api, errors } = await site(browser);
    const shift = (ms) => p.evaluate((d) => { const real = Date.now.bind(Date); Date.now = () => real() + d; }, ms);
    const now = () => p.evaluate(() => Date.now());
    await openChat(p, "local-shop1", "Fixed the cart total.");
    await sendMsg(p, "/autocompact 200k");
    await p.waitForFunction(() => document.body.textContent.includes("Coder now sums this chat up before it is longer than 200,000 pieces of text."));
    assert.equal(await p.evaluate(() => document.body.textContent.includes("isn’t available in a local chat")), false);
    // A self-paced loop, bare: the default prompt, paced with schedule_wakeup.
    await sendMsg(p, "/loop");
    await until(() => turns(calls, "local-shop1").length === 1);
    const t1 = turns(calls, "local-shop1")[0];
    assert.equal(t1.autoCompactWindow, 200000, "the chat's window goes with the turn");
    assert.equal(t1.shown, "/loop");
    assert.match(t1.text, /loop\.md/); assert.match(t1.text, /schedule_wakeup/); assert.match(t1.text, /this chat's folder/);
    assert.deepEqual(t1.schedule.crons, [], "the chat's tasks go with every turn");
    const P = "(Self-paced /loop iteration.) check CI";
    world.finish("local-shop1", "Nothing pending.", { wakeup: { at: (await now()) + 120000, prompt: P, reason: "all quiet", started: await now() } });
    await p.waitForFunction(() => document.body.textContent.includes("Nothing pending."));
    await until(() => chats["local-shop1"].meta.turn === 2);
    await p.waitForFunction(() => /Loop is on · next at/.test(document.body.textContent));
    // Not before its wait is over; then, with the chat off screen, the wake-up runs there.
    await openChat(p, "local-blog1", "Wrote it.");
    await new Promise((ok) => setTimeout(ok, 2500));
    assert.equal(turns(calls, "local-shop1").length, 1, "it waits the 2 minutes Coder chose");
    await shift(3 * 60000);
    await until(() => turns(calls, "local-shop1").length === 2, 9000, "the wake-up off screen");
    const t2 = turns(calls, "local-shop1")[1];
    assert.equal(t2.shown, "Coder resuming /loop wake-up: all quiet");
    assert.equal(t2.text, "(Self-paced /loop wake-up: all quiet)\n\n" + P);
    assert.equal(t2.messages.at(-1).content, "Nothing pending.", "with the conversation so far");
    world.finish("local-shop1", "Everything is merged.", { wakeup: { stop: true } });
    await until(() => chats["local-shop1"].meta.turn === 3, 8000);
    await shift(3 * 3600000);
    await new Promise((ok) => setTimeout(ok, 2500));
    assert.equal(turns(calls, "local-shop1").length, 2, "ended by Coder: no more rounds");
    // A fixed loop in the other chat: cron_create's job fires on its cron; /loop off stops it.
    await sendMsg(p, "/loop 5m check the deploy");
    await until(() => turns(calls, "local-blog1").length === 1);
    assert.equal(turns(calls, "local-blog1")[0].shown, "/loop 5m check the deploy");
    assert.match(turns(calls, "local-blog1")[0].text, /Call cron_create once with cron "\*\/5 \* \* \* \*"/);
    const at = await now();
    world.finish("local-blog1", "Scheduled ab12cd34.", { cronAdds: [{ id: "ab12cd34", cron: "*/5 * * * *", prompt: "check the deploy", recurring: true, durable: false, at, next: at + 300000, expires: at + 30 * 86400000 }] });
    await p.waitForFunction(() => document.body.textContent.includes("Loop is on · every 5 minutes"));
    await until(() => chats["local-blog1"].meta.turn === 2);
    await shift(6 * 60000);
    await until(() => turns(calls, "local-blog1").length === 2, 9000, "the next round on its cron");
    const f2 = turns(calls, "local-blog1")[1];
    assert.equal(f2.text, "(Scheduled task ab12cd34, every 5 minutes.)\n\ncheck the deploy");
    assert.equal(f2.shown, "check the deploy");
    assert.deepEqual(f2.schedule.crons.map((c) => c.id), ["ab12cd34"]);
    world.finish("local-blog1", "Deployed.");
    await p.waitForFunction(() => document.body.textContent.includes("Deployed."));
    await until(() => chats["local-blog1"].meta.turn === 3);
    await sendMsg(p, "/loop off");
    await p.waitForFunction(() => document.body.textContent.includes("Loop stopped."));
    await shift(20 * 60000);
    await new Promise((ok) => setTimeout(ok, 2500));
    assert.equal(turns(calls, "local-blog1").length, 2);
    assert.ok(api.some((x) => x[1].includes("/local-setup?slash=%2Floop")), "the loop's words come from Coder's server");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
