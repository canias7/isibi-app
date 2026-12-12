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
  assert.match(UI, /permWaiting\(\) && !S\.running \? 'Tell Coder what to do instead'/);
  assert.match(UI, /permWaiting\(\) && !S\.running \? '<div class="cd-permhint"/);
});

test("QC2 in the browser: Enter in the box while a card waits queues the message; the card stays and Enter on it still allows", { skip: "2026-12-12 permmodal-1212: asks are one window at a time over a blocked app, and leave no card once answered" }, async () => {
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
    await page.waitForSelector(".cd-pl.is-live", { timeout: 15000 });
    assert.notEqual(await page.getAttribute("#cdIn", "placeholder"), "Tell Coder what to do instead");
    assert.equal(await page.locator(".cd-permhint").count(), 0);
    await page.click("#cdIn");
    await page.keyboard.type("thanks");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".cd-queued", { timeout: 15000 });
    assert.deepEqual(st.posts.map((m) => m.text), ["thanks"]);
    assert.deepEqual(st.answers, [], "the card is not answered");
    assert.equal(await page.locator('.cd-pl.is-live[data-perm="pbash"]').count(), 1, "the card stays");
    assert.equal(await page.inputValue("#cdIn"), "");
    assert.match(await page.locator(".cd-queued .cd-bubble").innerText(), /^thanks$/);
    // The card is still answered on the card: Enter from the empty box allows it once.
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => !document.querySelector('.cd-pl[data-perm="pbash"]'), null, { timeout: 15000 }); // allowed once: the card goes
    assert.deepEqual(st.answers.map((a) => a.choice), ["yes"]);
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});
