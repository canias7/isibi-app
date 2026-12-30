// THE QUEUE AS CLAUDE CODE'S (the owner's option 3, 2026-12-02; code.claude.com/docs/en/interactive-mode "Queue messages
// while Claude works", and the web's "Take back a queued message"): a message sent while Coder works stays in the chat in grey,
// labelled "Queued", with ✕ to take it back into the box; one button, Stop while the box is empty and Send once there is text;
// Ctrl+Enter sends what is queued right away. No "Waiting for Coder", no "Send now".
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

test("QU1 the code: 'Queued' with ✕ only, one button picked by has-text, a short placeholder, Mate's own queue", () => {
  assert.match(UI, /: 'Queued'\) : 'Not sent yet'/);
  assert.doesNotMatch(UI, /data-sendnow|'Waiting for Coder'|'Queued for later'|Ctrl\+Enter to queue for later/);
  assert.match(UI, /'Mate is working… you can close this tab' : 'Ask Coder'\)/);
  assert.match(UI, /form\.classList\.toggle\('has-text', !!input\.value\.trim\(\)\)/);
  // (Gloopy's queue is kept on the Worker, as Coder's, since 2026-12-01: test/gloopy-queue-1202.test.mjs.)
  assert.doesNotMatch(UI, /gloopyQueueNext/);
  assert.match(UI, /if \(GLOOPY && S\.running && !r\.data\.running\) S\.sched = null;/);
  const css = readFileSync(PUB + "coder.css", "utf8");
  assert.match(css, /\.cd-compose:not\(\.has-text\) \.cd-queue-send, \.cd-compose\.has-text \.cd-stop \{ display: none; \}/);
});

test("QU2 in the browser: Stop then Send as you type; Enter queues in grey with 'Queued' and ✕; ✕ takes it back; Ctrl+Enter sends it now", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const ORIGIN = "https://gofarther.test";
    const st = { posts: [], queueCalls: [], queue: [] };
    const project = () => ({ id: "c1", title: "Sleep", repo: "isibi/app", base: "main", branch: "fix/a", status: "running", mode: "default", turn: 1, at });
    const api = (method, p, body) => {
      if (method === "POST" && /\/message$/.test(p)) { const m = JSON.parse(body || "{}"); st.posts.push(m); st.queue = [...st.queue, { qid: "q" + st.posts.length + "abcdef", text: m.text }]; return [200, { queued: true, queue: st.queue }]; }
      if (method === "POST" && /\/queue$/.test(p)) {
        const b = JSON.parse(body || "{}"); st.queueCalls.push(b);
        if (b.remove) { const it = st.queue.find((q) => q.qid === b.remove); st.queue = st.queue.filter((q) => q.qid !== b.remove); return [200, { ok: true, queue: st.queue, text: it ? it.text : "" }]; }
        st.queue = []; return [200, { ok: true, queue: [] }];
      }
      if (p === "/api/coder/projects/c1/state") return [200, { running: true, events: [], next: 2, queue: st.queue, project: { ...project(), now: Date.now() } }];
      return [200, {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/projects": { projects: [project()] },
        "GET /api/coder/projects/c1": { project: project(), events: [{ type: "user", text: "Sleep 25 seconds.", at }, { type: "bash", id: "b1", command: "sleep 25", desc: "Sleep", at }], queue: [] },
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
    await page.waitForSelector("#cdStop", { timeout: 15000 });
    assert.equal(await page.getAttribute("#cdIn", "placeholder"), "Ask Coder");
    assert.ok(await page.isVisible("#cdStop"), "Stop shows with an empty box");
    assert.ok(!(await page.isVisible(".cd-queue-send")), "Send hides with an empty box");
    await page.click("#cdIn");
    await page.keyboard.type("thanks");
    assert.ok(await page.isVisible(".cd-queue-send"), "Send shows once there is text");
    assert.ok(!(await page.isVisible("#cdStop")), "Stop hides once there is text");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".cd-queued:not(.is-going)", { timeout: 15000 });
    assert.deepEqual(st.posts.map((m) => m.text), ["thanks"]);
    assert.match(await page.locator(".cd-queued-label").innerText(), /^Queued\s*✕$/);
    assert.equal(await page.locator(".cd-queued-now, [data-sendnow]").count(), 0);
    assert.equal(await page.getByText("Waiting for Coder").count(), 0);
    assert.equal(await page.inputValue("#cdIn"), "");
    assert.ok(await page.isVisible("#cdStop"));
    // ✕ takes it back: into the box, out of the queue.
    await page.click(".cd-queued-x");
    await page.waitForFunction(() => !document.querySelector(".cd-queued"));
    assert.equal(await page.inputValue("#cdIn"), "thanks");
    assert.deepEqual(st.queueCalls.at(-1), { remove: "q1abcdef" });
    assert.ok(await page.isVisible(".cd-queue-send"));
    // Ctrl+Enter: queued, then sent right away.
    await page.focus("#cdIn");
    await page.keyboard.press("Control+Enter");
    await page.waitForFunction(() => !document.querySelector(".cd-queued") && document.querySelector("#cdIn").value === "", null, { timeout: 15000 });
    assert.equal(st.posts.length, 2);
    assert.deepEqual(st.queueCalls.at(-1), { now: "q2abcdef" });
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});
