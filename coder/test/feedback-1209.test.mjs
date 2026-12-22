// FEEDBACK, THE OWNER'S LIST (2026-12-09): Send from the card never adds the conversation (only Review can); Review edits
// the title, area and details; /feedback lists every draft from all chats (dismissed too) with Send and Discard; /feedback
// <text>, /bug and /share open a form to write a report; the conversation from this chat, or this project's chats of the last
// 24 hours or 7 days; a Settings switch "AI-drafted feedback" whose Off removes send_feedback from the chat's tools (and from
// tool_search's list); a report too big is sent without the conversation; a failed send says why, what to do and that the
// draft is kept; the conversation from before a compaction goes too; send_feedback's description asks for fewer drafts for
// costless slips. Stubbed API and scripted model (no model calls); the page in real Chromium.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import * as PL from "../src/coder-plugins.mjs";
import { runCoder } from "../container/coder-agent.mjs";
import { SEND_FEEDBACK_DESCRIPTION } from "../container/coder-worktree.mjs";

const memBucket = () => {
  const m = new Map();
  return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), json: async () => JSON.parse(m.get(k)) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
};
const put = (b, k, v) => b.put(k, JSON.stringify(v));
const req = (method, body) => new Request("https://x.test/", { method, ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) });
const inbox = (b) => [...b.m.keys()].filter((k) => k.startsWith("coder-feedback/")).map((k) => JSON.parse(b.m.get(k)));

test("F1 send: no conversation unless asked; Review's edits are what is sent; the draft leaves the queue", async () => {
  const b = memBucket();
  const q = await PL.queueFeedback(b, "u1", { title: "Grep slow", area: "grep", details: "61 s" }, "coder/ch1");
  await put(b, "coder/u1/ch1/events.json", [{ type: "user", text: "hi" }, { type: "done", text: "ok" }]);
  let r = await PL.handlePluginRoutes(req("POST", { project: "ch1", transcript: false }), b, "u1", ["feedback", q.id, "send"]);
  const j = await r.json();
  assert.equal(j.ok, true); assert.equal(j.transcript, false);
  assert.equal(inbox(b)[0].transcript, undefined);
  assert.deepEqual(await PL.readFeedback(b, "u1"), []);
  const q2 = await PL.queueFeedback(b, "u1", { title: "Old", area: "old", details: "old details" }, "coder/ch1");
  const s = await PL.sendFeedback(b, "u1", q2.id, { edit: { title: "New title", area: "", details: "New details" } });
  assert.equal(s.ok, true);
  const rec = inbox(b).find((x) => x.receipt === s.receipt);
  assert.equal(rec.title, "New title"); assert.equal(rec.details, "New details"); assert.equal(rec.area, undefined);
});

test("F2 history scope: this chat, or this project's chats of the last 24 hours / 7 days; before-compaction messages kept", async () => {
  const b = memBucket(), now = Date.now(), H = 60 * 60 * 1000;
  const chat = (id, repo, at, words) => Promise.all([put(b, "coder/u1/" + id + "/meta.json", { id, repo, at }), put(b, "coder/u1/" + id + "/events.json", [{ type: "user", text: words }, { type: "note", text: "Conversation compacted" }, { type: "done", text: words + " after" }])]);
  await chat("ch1", "ana/shop", now, "here");
  await chat("ch2", "ana/shop", now - 5 * H, "five hours");
  await chat("ch3", "ana/shop", now - 3 * 24 * H, "three days");
  await chat("ch4", "ana/other", now, "other project");
  const ids = async (scope) => (await PL.chatsForScope(b, "u1", "ch1", scope, now)).map((c) => c.id).sort();
  assert.deepEqual(await ids("chat"), ["ch1"]);
  assert.deepEqual(await ids("day"), ["ch1", "ch2"]);
  assert.deepEqual(await ids("week"), ["ch1", "ch2", "ch3"]);
  const q = await PL.queueFeedback(b, "u1", { title: "T", details: "D" }, "x");
  const r = await (await PL.handlePluginRoutes(req("POST", { project: "ch1", transcript: true, scope: "day" }), b, "u1", ["feedback", q.id, "send"])).json();
  assert.equal(r.transcript, true);
  const rec = inbox(b)[0];
  assert.equal(rec.scope, "day");
  const texts = rec.transcript.map((t) => t.chat + ":" + t.text);
  for (const w of ["ch1:here", "ch1:here after", "ch2:five hours", "ch2:five hours after"]) assert.ok(texts.includes(w), w + " in " + texts);
  assert.ok(!texts.some((t) => /three days|other project|compacted/.test(t)));
});

test("F3 a report too big goes without the conversation, not refused", async () => {
  const b = memBucket();
  const q = await PL.queueFeedback(b, "u1", { title: "T", details: "D" }, "x");
  const big = Array.from({ length: 50 }, (_, i) => ({ type: "user", text: "x".repeat(3000) + i }));
  const r = await PL.sendFeedback(b, "u1", q.id, { transcript: true, events: big, maxBytes: 20_000 });
  assert.equal(r.ok, true); assert.equal(r.transcript, false); assert.equal(r.transcriptDropped, true);
  const rec = inbox(b)[0];
  assert.equal(rec.transcript, undefined); assert.equal(rec.transcriptDropped, true); assert.equal(rec.title, "T");
  assert.ok(PL.FEEDBACK_MAX_BYTES > 100_000);
});

test("F4 writing your own report: POST /feedback/write sends it (with this chat when asked); a missing title is refused", async () => {
  const b = memBucket();
  await put(b, "coder/u1/ch1/meta.json", { id: "ch1", repo: "ana/shop", at: Date.now() });
  await put(b, "coder/u1/ch1/events.json", [{ type: "user", text: "the box froze" }]);
  const r = await (await PL.handlePluginRoutes(req("POST", { title: "Box froze", area: "the page", details: "Typing stopped.", transcript: true, project: "ch1" }), b, "u1", ["feedback", "write"])).json();
  assert.equal(r.ok, true); assert.match(r.receipt, /^fbr_/);
  assert.deepEqual(inbox(b)[0].transcript.map((t) => t.text), ["the box froze"]);
  const bad = await PL.handlePluginRoutes(req("POST", { title: " ", details: "x" }), b, "u1", ["feedback", "write"]);
  assert.equal(bad.status, 400);
  // (Discard, and the card's discarded state kept with the chat.)
  const q = await PL.queueFeedback(b, "u1", { title: "T", details: "D" }, "x");
  assert.equal((await PL.handlePluginRoutes(req("DELETE"), b, "u1", ["feedback", q.id])).status, 200);
  await PL.handlePluginRoutes(req("POST", { project: "ch1", discarded: true }), b, "u1", ["feedback", q.id, "state"]);
  assert.equal((await PL.readCardStates(b, "u1", "ch1"))[q.id].discarded, true);
});

const call = (name, args, id = name + Math.random().toString(36).slice(2, 7)) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const names = (req) => (req.tools || []).map((t) => t.function && t.function.name);

test("F5 the switch Off: send_feedback is not among the chat's tools, nor in tool_search's list; On: it is offered", async () => {
  const run = async (feedbackOff) => {
    const seen = [];
    await runCoder({ send: async (r) => { seen.push(r); return seen.length === 1 ? say("", [call("tool_search", { query: "select:send_feedback" })]) : say("Done."); }, exec: async () => ({ code: 0, output: "" }), emit: () => {} }, { text: "hi", feedbackOff });
    return seen;
  };
  const on = await run(false), off = await run(true);
  const all = (seen) => JSON.stringify(seen.map((r) => [names(r), r.messages]));
  assert.ok(/send_feedback/.test(all(on)), "offered when on");
  const last = off.at(-1);
  assert.ok(!names(last).includes("send_feedback"));
  const toolText = JSON.stringify(last.messages.filter((m) => m.role === "tool" || m.role === "system"));
  assert.ok(!/send_feedback/.test(toolText), "tool_search does not list or load it: " + toolText.slice(0, 400));
  assert.ok(!/send_feedback/.test(JSON.stringify(off.map((r) => r.tools))));
});

test("F6 send_feedback's description: fewer drafts for slips that cost the owner nothing; no maker names", () => {
  assert.match(SEND_FEEDBACK_DESCRIPTION, /Draft less often for a small slip that cost the owner nothing/);
  const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const mine = page.slice(page.indexOf("REVIEW, THE OWNER'S WAY"), page.indexOf("// (The keys act on the newest draft card"));
  const mine2 = page.slice(page.indexOf("  function fbDialog("), page.indexOf("  async function localSlash(text, o) {"));
  for (const t of [mine, mine2]) { assert.ok(t.length > 500); assert.ok(!/Claude|Anthropic|\.claude/.test(t)); }
});

// ── IN CHROMIUM (stubbed API) ──────────────────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.FB_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

async function openApp(browser, { scheme = "light", off = false, sendFail = null } = {}) {
  const at = Date.now();
  const proj = { id: "a", title: "Chat a", repo: "ana/a", base: "main", branch: "coder/a", status: "idle", mode: "default", turn: 1, at };
  const events = [{ type: "user", text: "Grep was slow", at }, { type: "feedback", draftId: "fb0011223344", title: "Grep takes a minute on big repos", area: "grep", details: "grep over 40,000 files took 61 s.\nExpected: under 5 s.", at }];
  let drafts = [{ id: "fb0011223344", title: "Grep takes a minute on big repos", area: "grep", details: "grep over 40,000 files took 61 s.", chat: "coder/a", at }, { id: "fb5566778899", title: "Edit lost a line", area: "edit", details: "The last line went missing.", chat: "coder/b", at }];
  const posts = [], dels = [];
  let isOff = off;
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), onChange: () => {}, init: async () => {} };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 860 }, serviceWorkers: "block", colorScheme: scheme, deviceScaleFactor: 1 });
  if (scheme === "dark") await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      let body = {}, status = 200;
      const p = u.pathname.replace("/api/coder", "");
      if (m === "POST" && /^\/feedback\//.test(p)) posts.push({ path: p, body: JSON.parse(route.request().postData() || "{}") });
      if (/^\/feedback\/fb[0-9a-f]+\/send$/.test(p) && m === "POST") { if (sendFail) { status = sendFail.status; body = sendFail.body; if (sendFail.abort) return route.abort(); } else { drafts = drafts.filter((d) => !p.includes(d.id)); body = { ok: true, receipt: "fbr_0123456789abcdef", sent: true }; } }
      else if (p === "/feedback/write") body = { ok: true, receipt: "fbr_aaaabbbbccccdddd", sent: true };
      else if (p === "/feedback/settings") { isOff = JSON.parse(route.request().postData() || "{}").off === true; body = { ok: true, off: isOff }; }
      else if (p === "/feedback" && m === "GET") body = { ok: true, drafts, off: isOff };
      else if (/^\/feedback\/fb[0-9a-f]+$/.test(p) && m === "DELETE") { dels.push(p); drafts = drafts.filter((d) => !p.includes(d.id)); body = { ok: true }; }
      else if (p === "/github") body = { connected: true, login: "ana" };
      else if (p === "/projects") body = { projects: [proj] };
      else if (p === "/projects/a" && m === "GET") body = { project: proj, events, queue: [] };
      else if (p === "/settings") body = { prefs: {} };
      else body = { ok: true };
      return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    }
    const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#cdIn", { timeout: 15000 });
  await page.click('.gf-item[data-chat="a"]');
  await page.waitForSelector(".cd-fbcard-keys", { timeout: 10000 });
  return { page, ctx, errors, posts, dels, drafts: () => drafts };
}
const slash = async (page, text) => { await page.fill("#cdIn", text); await page.keyboard.press("Enter"); };

test("F7 in Chromium: Review edits and adds history; card Send sends no conversation; a failed send says why and keeps the draft", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    for (const scheme of ["light", "dark"]) {
      const a = await openApp(browser, { scheme });
      await a.page.click("[data-fb-review]");
      await a.page.waitForSelector(".cd-fbcard-form");
      assert.equal(await a.page.isChecked("[data-fb-tr]"), false, "the conversation is not added by default");
      assert.equal(await a.page.isDisabled("[data-fb-scope]"), true);
      await a.page.fill('[data-fb-f$=":title"]', "Grep is slow on big repos");
      await a.page.fill('[data-fb-f$=":area"]', "grep tool");
      await a.page.check("[data-fb-tr]");
      await a.page.selectOption("[data-fb-scope]", "week");
      const opts = await a.page.locator("[data-fb-scope] option").allTextContents();
      assert.deepEqual(opts, ["This chat only", "This project’s chats from the last 24 hours", "This project’s chats from the last 7 days"]);
      if (SHOTS) await a.page.locator(".cd-fbcard").screenshot({ path: path.join(SHOTS, "feedback-1209-review-" + scheme + ".png") });
      await a.page.click("[data-fb-send]"); await a.page.click("[data-fb-send]");
      await a.page.waitForFunction(() => document.querySelector(".cd-fbcard-h span").textContent.includes("✓ Sent"));
      const sent = a.posts.find((x) => /\/send$/.test(x.path)).body;
      assert.equal(sent.transcript, true); assert.equal(sent.scope, "week");
      assert.equal(sent.edit.title, "Grep is slow on big repos"); assert.equal(sent.edit.area, "grep tool");
      assert.match(sent.edit.details, /61 s/);
      assert.deepEqual(a.errors, []);
      await a.ctx.close();
    }
    // Straight from the card (no Review): never the conversation, even after Review was opened and closed with it ticked.
    let a = await openApp(browser);
    await a.page.click("[data-fb-review]"); await a.page.check("[data-fb-tr]"); await a.page.click("[data-fb-review]");
    await a.page.click("[data-fb-send]"); await a.page.click("[data-fb-send]");
    await a.page.waitForFunction(() => document.querySelector(".cd-fbcard-h span").textContent.includes("✓ Sent"));
    assert.equal(a.posts.find((x) => /\/send$/.test(x.path)).body.transcript, false);
    await a.ctx.close();
    // Failed sends: refused, not signed in is handled by sign-in; can't reach.
    a = await openApp(browser, { sendFail: { status: 500, body: { error: "storage is not available" } } });
    await a.page.click("[data-fb-send]"); await a.page.click("[data-fb-send]");
    await a.page.waitForSelector(".cd-fbcard-err");
    let t = await a.page.locator(".cd-fbcard-err").innerText();
    assert.match(t, /The feedback was not sent\. Coder’s server refused it \(storage is not available\)\. Try again in a few minutes\. Your draft is still saved: send it again here or from \/feedback\./);
    assert.match(await a.page.locator(".cd-fbcard-h span").innerText(), /Not sent yet/);
    assert.equal(await a.page.locator("[data-fb-send]").count(), 1, "Send is still there");
    if (SHOTS) await a.page.locator(".cd-fbcard").screenshot({ path: path.join(SHOTS, "feedback-1209-failed.png") });
    await a.ctx.close();
    a = await openApp(browser, { sendFail: { abort: true } });
    await a.page.click("[data-fb-send]"); await a.page.click("[data-fb-send]");
    await a.page.waitForSelector(".cd-fbcard-err");
    t = await a.page.locator(".cd-fbcard-err").innerText();
    assert.match(t, /couldn’t be reached\. Check your connection, then send it again\. Your draft is still saved/);
    await a.ctx.close();
  } finally { await browser.close(); }
});

test("F8 in Chromium: /feedback lists all drafts with Send and Discard; /bug and /feedback <text> open the form; the Settings switch; Off explained", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    for (const scheme of ["light", "dark"]) {
      const a = await openApp(browser, { scheme });
      await a.page.click("[data-fb-dismiss]");
      await slash(a.page, "/feedback");
      await a.page.waitForSelector(".cd-fbq-list");
      const rows = await a.page.locator(".cd-fbq-list li").count();
      assert.equal(rows, 2, "both drafts, the dismissed one and the other chat's");
      assert.equal(await a.page.locator("[data-fbq-send]").count(), 2);
      assert.equal(await a.page.locator("[data-fbq-discard]").count(), 2);
      if (SHOTS) await a.page.locator(".cd-fbq").screenshot({ path: path.join(SHOTS, "feedback-1209-queue-" + scheme + ".png") });
      await a.page.click('[data-fbq-discard="fb5566778899"]');
      await a.page.waitForFunction(() => document.querySelectorAll(".cd-fbq-list li").length === 1);
      assert.deepEqual(a.dels, ["/feedback/fb5566778899"]);
      await a.page.click('[data-fbq-send="fb0011223344"]');
      await a.page.waitForSelector(".cd-fbq-none");
      assert.equal(a.posts.find((x) => /\/send$/.test(x.path)).body.transcript, false);
      await a.page.click("[data-fbq-close]");
      assert.match(await a.page.locator(".cd-fbcard-h span").innerText(), /✓ Sent/);
      // /bug opens the form; so do /share and /feedback <text>.
      await slash(a.page, "/bug The box froze");
      await a.page.waitForSelector('[data-fb-f="w:title"]');
      assert.equal(await a.page.inputValue('[data-fb-f="w:title"]'), "The box froze");
      await a.page.fill('[data-fb-f="w:details"]', "Typing stopped after a paste.");
      await a.page.check('[data-fb-tr="w"]');
      await a.page.selectOption('[data-fb-scope="w"]', "day");
      if (SHOTS) await a.page.locator(".cd-fbq").screenshot({ path: path.join(SHOTS, "feedback-1209-write-" + scheme + ".png") });
      await a.page.click("[data-fbw-send]");
      await a.page.waitForFunction(() => !document.querySelector("[data-fbw-send]"));
      const w = a.posts.find((x) => x.path === "/feedback/write").body;
      assert.deepEqual([w.title, w.details, w.transcript, w.scope, w.project], ["The box froze", "Typing stopped after a paste.", true, "day", "a"]);
      await slash(a.page, "/share");
      await a.page.waitForSelector("[data-fbw-cancel]"); await a.page.click("[data-fbw-cancel]");
      await slash(a.page, "/feedback the menu flickers");
      await a.page.waitForSelector('[data-fb-f="w:title"]');
      assert.equal(await a.page.inputValue('[data-fb-f="w:details"]'), "the menu flickers");
      await a.page.click("[data-fbw-cancel]");
      assert.deepEqual(a.errors, []);
      await a.ctx.close();
    }
    // The / menu lists /feedback and /bug (alias share).
    let a = await openApp(browser);
    await a.page.fill("#cdIn", "/bu");
    await a.page.waitForFunction(() => /\/bug/.test(document.body.innerText));
    await a.page.fill("#cdIn", "/feedb");
    await a.page.waitForFunction(() => /every feedback draft/.test(document.body.innerText));
    await a.page.fill("#cdIn", "");
    // Settings: the switch, then Off, and /feedback explains it.
    await a.page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "settings" })));
    await a.page.waitForSelector("#cdSetFbDraft");
    assert.equal(await a.page.isChecked("#cdSetFbDraft"), true);
    await a.page.uncheck("#cdSetFbDraft");
    await a.page.waitForFunction(() => /New messages have no feedback drafting/.test(document.body.innerText) && !document.querySelector("#cdSetFbDraft").checked);
    assert.deepEqual(a.posts.filter((x) => x.path === "/feedback/settings").map((x) => x.body), [{ off: true }]);
    if (SHOTS) await a.page.locator("#cdSetFbDraft").locator("xpath=..").screenshot({ path: path.join(SHOTS, "feedback-1209-setting.png") });
    await a.page.keyboard.press("Escape");
    await slash(a.page, "/feedback");
    await a.page.waitForSelector(".cd-fbq-off");
    assert.match(await a.page.locator(".cd-fbq-off").innerText(), /AI-drafted feedback is off.*Settings, then Feedback, then switch on “AI-drafted feedback”/);
    if (SHOTS) await a.page.locator(".cd-fbq").screenshot({ path: path.join(SHOTS, "feedback-1209-off.png") });
    assert.deepEqual(a.errors, []);
    await a.ctx.close();
  } finally { await browser.close(); }
});
