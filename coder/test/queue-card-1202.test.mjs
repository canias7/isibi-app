// A MESSAGE TYPED WHILE A PERMISSION CARD WAITS (live bug, 2026-12-01: "thanks" + Enter in the box answered the card as
// "Denied: thanks"). As Claude Code: "Type a message and press Enter while Claude is working. Claude Code queues the message
// instead of interrupting the turn" (code.claude.com/docs/en/interactive-mode). The message is queued, shown as waiting, and
// the card stays, answerable on the card itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const PUB = new URL("../public/", import.meta.url).pathname;
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const UI = readFileSync(PUB + "coder.js", "utf8");
const at = Date.now();
const BASH = { type: "permission", pid: "pbash", tool: "bash", lines: ["npm install express"], desc: "Install express", why: "Coder wants to run a command.", rules: ["Bash(npm install *)"], at };

test("QC1 the code: a reply denies the card only when Coder's job is not running (a paused job's card)", () => {
  assert.match(UI, /const w = !GLOOPY && !S\.running && text && [^\n]*permWaiting\(\)/);
  assert.match(UI, /permWaiting\(\) && !S\.running \? 'Tell ' \+ whoName\(\) \+ ' what to do instead'/);
  assert.match(UI, /permWaiting\(\) && !S\.running \? '<div class="cd-permhint"/);
});

test("QC2 in the browser (2026-12-15, the ask waits in the chat): Enter in the box with text queues the message; the ask stays and Enter on it allows; then the box works", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const ORIGIN = "https://gofarther.test";
    const st = { answers: [], posts: [], out: [] };
    const project = () => ({ id: "c1", title: "Login fix", repo: "isibi/app", base: "main", branch: "fix/login", status: "running", mode: "default", turn: 1, at });
    const api = (method, p, body) => {
      if (method === "POST" && /\/answer$/.test(p)) { const a = JSON.parse(body || "{}"); st.answers.push(a); st.out.push({ type: "permanswer", pid: a.pid, choice: a.choice, at: Date.now() }); return [200, { ok: true }]; }
      if (method === "POST" && /\/message$/.test(p)) { const m = JSON.parse(body || "{}"); st.posts.push(m); return [200, { queued: true, queue: [{ qid: "q1abcdef", text: m.text }] }]; }
      if (p === "/api/coder/projects/c1/state") { const ev = st.out.splice(0); return [200, { running: true, events: ev, next: 1, queue: st.posts.length ? [{ qid: "q1abcdef", text: st.posts[0].text }] : [], project: { ...project(), now: Date.now() } }]; }
      return [200, {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/projects": { projects: [project()] },
        "GET /api/coder/projects/c1": { project: project(), events: [{ type: "user", text: "Add express.", at }, BASH], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
      }[method + " " + p] || {}];
    };
    const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
    const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 820 }, serviceWorkers: "block" });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route(ORIGIN + "/**", async (route) => {
      const u = new URL(route.request().url());
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) { const [status, j] = api(route.request().method(), u.pathname, route.request().postData()); return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(j) }); }
      const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".gf-askc.is-live", { timeout: 15000 });
    assert.notEqual(await page.getAttribute("#cdIn", "placeholder"), "Tell Coder what to do instead");
    assert.equal(await page.locator(".cd-permhint").count(), 0);
    await page.waitForSelector('.gf-askc.is-live[data-perm="pbash"]', { timeout: 15000 });
    // (2026-12-15, inlinecard-1215: the ask covers nothing; as before 2026-12-12, Enter in the box with
    // text queues the message, the ask stays, and it is answered only on the ask.)
    const covered = await page.evaluate(() => { const r = document.querySelector("#cdIn").getBoundingClientRect(); const el = document.elementFromPoint(r.left + 8, r.top + 8); return !!(el && el.closest(".gf-askc")); });
    assert.ok(!covered, "the box is not covered");
    await page.click("#cdIn");
    await page.keyboard.type("thanks");
    assert.equal(await page.inputValue("#cdIn"), "thanks", "the box takes text while the ask waits");
    await page.keyboard.press("Enter");
    for (let i = 0; i < 60 && !st.posts.length; i++) await page.waitForTimeout(50);
    assert.deepEqual(st.posts.map((m) => m.text), ["thanks"], "queued for Coder");
    assert.deepEqual(st.answers, [], "the ask is not answered by the box's Enter");
    assert.equal(await page.locator('.gf-askc.is-live[data-perm="pbash"]').count(), 1, "the ask still waits");
    await page.waitForTimeout(800); // (An Enter right after the one that sent the message is that one pressed twice, no Yes: queue-cards-1230.)
    await page.locator('.gf-askc.is-live[data-perm="pbash"]').focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => !document.querySelector(".cd-permin, .gf-askc.is-live"), null, { timeout: 15000 });
    assert.deepEqual(st.answers.map((a) => a.choice), ["yes"]);
    await page.fill("#cdIn", "thanks");
    assert.equal(await page.inputValue("#cdIn"), "thanks", "the box works once the ask is answered");
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});
