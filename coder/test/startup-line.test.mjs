// CODER'S START-UP LINE LIKE CLAUDE CODE ON THE WEB (2026-11-16): "Setting up a cloud container ›", "Cloning repository Ns ›",
// "Running setup script ›", then a folded "Initialized session ›"; dots and seconds on an awake machine; "Ran a command ›".
// Each step is named only when the server says it is happening (owner, 2026-11-16): never from a timer on the page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { phaseOf, setPhase, startupEvent } from "../container/server.mjs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.CD_SHOTS || "";
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }

test("machine: the phase is said only while a cold job starts, and the start-up step has each part's time", () => {
  const t = { running: true, cold: true, phase: "container", phaseAt: 1 };
  assert.deepEqual(phaseOf(t), { phase: "container", phaseAt: 1 });
  setPhase(t, "clone");
  assert.equal(phaseOf(t).phase, "clone");
  assert.ok(t.phaseAt > 1);
  assert.deepEqual(phaseOf({ ...t, cold: false }), {}, "an awake machine names no step");
  setPhase(t, "ready");
  assert.deepEqual(phaseOf(t), {}, "ready: the startup step takes over");
  const e = startupEvent({ got: 1000, cloneStart: 1500, cloneEnd: 3500, ready: 4000 });
  assert.equal(e.type, "startup");
  assert.deepEqual(e.steps, [{ k: "container", ms: 500 }, { k: "clone", ms: 2000 }]);
  const noSetup = startupEvent({ got: 1000, cloneStart: 1500, cloneEnd: 3500, setupEnd: 3600, ready: 4000 });
  assert.ok(!noSetup.steps.some((x) => x.k === "setup"), "no setup step when no script ran");
});

test("code: while the send is open the page looks at once, then every second; the Worker says the container step while starting or not answering yet", () => {
  const w = read("src/coder-routes.mjs"), js = read("public/coder.js");
  assert.match(js, /const SEND_WATCH_FIRST_MS = 500;/);
  assert.match(js, /const SEND_WATCH_MS = 1000;/);
  assert.match(js, /setTimeout\(\(\) => watchSend\(sent\), SEND_WATCH_FIRST_MS\);/);
  assert.match(w, /if \(Date\.now\(\) - \(meta\.at \|\| 0\) < START_GRACE_MS\) return json\(\{ ok: true, events: \[\], next: since, running: true, project: meta, phase: "container"/);
});

test("SL-LOOK (live, 2026-11-16) in a job's first minute a look at a machine that has not answered within START_LOOK_MS ends there and says the container step, so the page is told while it is real; later looks wait for the machine as before", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  const routes = await import("../src/coder-routes.mjs");
  assert.equal(routes.START_LOOK_MS, 1200);
  assert.match(src, /const young = meta\.status === "running" && since === 0 && Number\(meta\.turn\) <= 1 && Date\.now\(\) - Number\(meta\.at \|\| 0\) < 60_000;/, "only a new chat's first message before any step came back");
  assert.match(src, /s = young \? await Promise\.race\(\[look, new Promise\(\(res\) => setTimeout\(\(\) => res\(null\), START_LOOK_MS\)\)\]\) : await look;/);
  assert.match(src, /if \(Date\.now\(\) - \(meta\.at \|\| 0\) < START_GRACE_MS\) return json\(\{ ok: true, events: \[\], next: since, running: true, project: meta, phase: "container"/);
});

test("SL-SETUP (owner, 2026-11-16) the setup script is not a step in Coder's chat unless it failed; the start-up line says it ran", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  assert.match(js, /if \(e\.tool === 'setup' && !GLOOPY && !\(results\[e\.id\] && Number\(results\[e\.id\]\.code\) !== 0\)\) return;/);
  assert.match(js, /setup: 'Ran setup script'/);
});

async function openPage(browser, events = null) {
  const ORIGIN = "https://gofarther.test";
  const at = Date.now();
  const st = { running: false, state: {}, events: events || [{ type: "user", text: "Hi", at: at - 60000 }], fresh: [] };
  const project = () => ({ id: "c1", title: "New chat", repo: "ana/shop", base: "main", branch: "coder/c1", status: st.running ? "running" : "done", mode: "acceptEdits", turn: 1, at, marks: [] });
  const api = (method, p) => {
    if (method === "POST" && p === "/api/coder/projects/c1/message") { st.running = true; return { project: project() }; }
    if (method === "GET" && p === "/api/coder/projects/c1/state") { const ev = st.fresh; st.fresh = []; return { running: st.running, events: ev, next: 9, project: project(), ...st.state }; }
    return {
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects: [project()] },
      "GET /api/coder/projects/c1": { project: project(), events: st.events, queue: [] },
      "GET /api/coder/projects/c1/env": { envId: "default", name: "Default", isDefault: true, environments: [{ id: "default", name: "Default" }] },
      "GET /api/coder/projects/c1/connectors": { connectors: [] },
      "GET /api/coder/settings": { prefs: {} },
    }[method + " " + p] || {};
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webmanifest": "application/manifest+json" };
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route(ORIGIN + "/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/") && route.request().method() === "POST" && u.pathname.endsWith("/message") && st.hold) await st.hold;
    if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(route.request().method(), u.pathname)) });
    const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#gfApp .cd-user", { timeout: 15000 });
  return { page, st, errors };
}
const shot = async (page, name) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name) }); };

test("in Chromium: with the environment's saved copy, Claude Code's own start-up words (2026-11-18, the owner: \"match claude code pls\"; its start-up log): \"Restored saved setup\" when the chat started from it, \"Saving setup for next time\" when it makes it, named without a time between the machine and the clone; why a copy was not used is never shown", { skip: !chromium && "Playwright is not installed" }, async () => {
  const at = Date.now();
  const events = [
    { type: "user", text: "Hi", at: at - 60000 },
    { type: "startup", at: at - 59000, got: at - 63000, ms: 4000, steps: [{ k: "container", ms: 1000 }, { k: "restored", built: at - 3600e3 }, { k: "clone", ms: 3000 }] },
    { type: "done", text: "Hi.", at: at - 58000 },
    { type: "user", text: "Again", at: at - 30000 },
    { type: "startup", at: at - 29000, got: at - 38000, ms: 9000, steps: [{ k: "container", ms: 1000 }, { k: "saving" }, { k: "clone", ms: 2000 }, { k: "setup", ms: 6000 }], copyWhy: "late: this chat's machine was already started without it" },
    { type: "done", text: "Hi again.", at: at - 28000 },
  ];
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openPage(browser, events);
    await page.waitForSelector("#gfApp .cd-init-head >> nth=1");
    await page.click("#gfApp .cd-init-head >> nth=0");
    await page.waitForSelector("#gfApp .cd-init.is-open");
    await page.click("#gfApp .cd-init:not(.is-open) .cd-init-head");
    await page.waitForFunction(() => document.querySelectorAll("#gfApp .cd-init.is-open").length === 2);
    const opened = await page.$$eval("#gfApp .cd-init.is-open", (ns) => ns.map((n) => [...n.querySelectorAll(".cd-init-list li")].map((l) => [l.querySelector("span").textContent, l.querySelector("b") ? l.querySelector("b").textContent : null])));
    assert.deepEqual(opened[0], [["Set up a cloud container", "1s"], ["Restored saved setup", null], ["Cloned repository", "3s"]], JSON.stringify(opened));
    assert.deepEqual(opened[1], [["Set up a cloud container", "1s"], ["Saving setup for next time", null], ["Cloned repository", "2s"], ["Ran setup script", "6s"]], JSON.stringify(opened));
    assert.ok(!(await page.textContent("#gfApp")).includes("already started without"), "why a copy was not used is never shown");
    assert.equal(await page.locator("#gfApp .cd-note").count(), 0);
    await shot(page, "st-9-saved-setup.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("code: no fetch step and no saved copy (2026-12-03: Fly.io removed): a new clone says clone", () => {
  const m = read("container/server.mjs");
  assert.match(m, /if \(!existsSync\(join\(dir, "\.git"\)\)\) setPhase\(t, "clone"\);\n/);
  assert.doesNotMatch(m, /copied && copied\.repo|takeCopy|copyAtEnd/);
  const r = startupEvent({ got: 1000, cloneStart: 1500, cloneEnd: 3500, ready: 4000 });
  assert.deepEqual(r.steps, [{ k: "container", ms: 500 }, { k: "clone", ms: 2000 }]);
  assert.equal(r.copyWhy, undefined);
});


// (2026-12-03: the live start-up steps of a cloud chat, "Setting up a cloud container" and the rest, were removed from the
// page with the cloud; their tests went with them. An old chat's "Initialized session" list is still drawn.)
