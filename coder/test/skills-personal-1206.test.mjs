// PERSONAL SKILLS ON THE SKILLS PAGE (live check, 2026-12-06): a skill from the person's own ~/.claude/skills was tagged with
// the chat folder's name ("shop4") and its detail said "In shop4's .claude folder" and "Its text shows here once a chat in this
// folder has started" with no path or text. Causes: the runner did not mark ~/.claude skills (so skillEventList called them
// the folder's, with an absolute path), and the page guessed "folder" for any skill whose source a chat's saved list did not
// give (a chat saved before the list said where each skill comes from). Now: the runner marks them "personal" with their
// path from ~; the page never guesses "folder"; a local chat's running runner is asked for its list again when the page opens.
// SKILLS_FIX_SHOTS=<dir> also writes the owner's screenshots.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, statSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import { skillEventList } from "../container/coder-skills.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.SKILLS_FIX_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name) }); };
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const HOOK = "# Startup hooks\n\nWrite .claude/hooks/start.sh and register it in settings.json.";

function homeWithSkills() {
  const home = mkdtempSync(join(tmpdir(), "skp1206-home-"));
  const sk = join(home, ".claude", "skills", "session-start-hook");
  mkdirSync(sk, { recursive: true });
  writeFileSync(join(sk, "SKILL.md"), "---\nname: startup-hook-skill\ndescription: Creating and developing startup hooks\n---\n" + HOOK + "\n");
  const folder = join(home, "shop4");
  mkdirSync(join(folder, ".claude", "skills", "deploy"), { recursive: true });
  writeFileSync(join(folder, ".claude", "skills", "deploy", "SKILL.md"), "---\ndescription: How we deploy the shop\n---\nRun npm run build.\n");
  return { home, folder };
}

test("skillEventList: a personal skill is 'personal' with its file from ~ and its text; an unmarked one is still the folder's", () => {
  const l = skillEventList([
    { name: "startup-hook-skill", description: "d", user: true, source: "personal", dir: "/home/ana/.claude/skills/session-start-hook", body: HOOK },
    { name: "deploy", description: "d", user: true, dir: "/home/ana/shop4/.claude/skills/deploy", body: "Run it." },
  ], "/home/ana/shop4", undefined, { home: "/home/ana" });
  assert.deepEqual([l[0].source, l[0].file, l[0].text], ["personal", "~/.claude/skills/session-start-hook/SKILL.md", HOOK]);
  assert.deepEqual([l[1].source, l[1].file], ["folder", ".claude/skills/deploy/SKILL.md"]);
});

test("the runner: its turn's skills step and /state?skills=1 mark ~/.claude skills personal, with ~ paths and text; no model call for the list", async () => {
  const { home, folder } = homeWithSkills();
  const roots = [0, 1, 2].map(() => mkdtempSync(join(tmpdir(), "skp1206-r-")));
  let calls = 0;
  const r = await RUN.makeLocalRunner({ folder, home, send: async () => { calls++; return say("Hello."); }, memRoot: roots[0], gitRoot: roots[1], bgRoot: roots[2], env: { ...process.env, HOME: home, CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
  try {
    for (const p of ["/state?skills=1&project=local-sk1"]) {
      const a = await r.call("GET", p);
      assert.equal(a.status, 200);
      const by = Object.fromEntries(a.body.skills.map((s) => [s.name, s]));
      assert.equal(by["startup-hook-skill"].source, "personal");
      assert.equal(by["startup-hook-skill"].file, "~/.claude/skills/session-start-hook/SKILL.md");
      assert.match(by["startup-hook-skill"].text, /register it in settings\.json/);
      assert.equal(by.deploy.source, "folder");
      assert.equal(by.deploy.file, ".claude/skills/deploy/SKILL.md");
    }
    assert.equal(calls, 0, "listing the skills makes no model call");
    // The turn's own skills step says the same.
    const t = await r.call("POST", "/turn", { project: "local-sk1", messages: [], mode: "default", rules: { allow: [] }, text: "hi" });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null; const evs = [];
    for (let i = 0; i < 600 && !(st && st.result); i++) { st = (await r.call("GET", "/state?project=local-sk1&since=" + evs.length)).body; evs.push(...(st.events || [])); if (!st.result) await new Promise((ok) => setImmediate(ok)); }
    const ev = evs.find((e) => e.type === "skills");
    assert.ok(ev, "a skills step");
    const hk = ev.list.find((s) => s.name === "startup-hook-skill");
    assert.deepEqual([hk.source, hk.file], ["personal", "~/.claude/skills/session-start-hook/SKILL.md"]);
  } finally { await r.close(); for (const x of [...roots, home]) rmSync(x, { recursive: true, force: true }); }
});

// THE PAGE, a local chat in the desktop app. `saved`: the chat's saved skills step (OLD: from before the list said where each
// skill comes from, no source, file or text). `running`: whether the chat's runner answers.
const CID = "comp-skp";
const FOLDER = "/home/ana/shop4";
const OLD = [{ name: "startup-hook-skill", description: "Creating and developing startup hooks" }, { name: "deploy", description: "How we deploy the shop" }];
const FRESH = skillEventList([
  { name: "startup-hook-skill", description: "Creating and developing startup hooks", user: true, source: "personal", dir: "/home/ana/.claude/skills/session-start-hook", body: HOOK },
  { name: "deploy", description: "How we deploy the shop", user: true, dir: FOLDER + "/.claude/skills/deploy", body: "Run npm run build." },
], FOLDER, undefined, { home: "/home/ana" });
const bridge = (running) => `(() => { window.__calls = [];
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'shop4', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
      start: async () => { window.__calls.push(['START', String(new Error().stack || '')]); return { ok: true }; }, stop: async () => ({ ok: true }),
      call: async (q) => { const p = q.path.split('?')[0]; window.__calls.push([q.method, q.path]);
        if (!${running}) return { status: 404, body: { error: 'not running', notRunning: true } };
        if (p === '/state' && /[?&]skills=1/.test(q.path)) return { status: 200, body: { ok: true, skills: ${JSON.stringify(FRESH)} } };
        if (p === '/state') return { status: 200, body: { running: false, events: [], next: 0 } };
        if (p === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
        return { status: 200, body: { ok: true } }; } } }; })();`;

async function openPage(browser, { saved, running }) {
  const project = () => ({ id: "local-shop4", name: "shop4", repo: "", title: "Shop work", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" });
  const events = [{ type: "user", text: "hi" }, { type: "skills", list: saved }, { type: "done", text: "Hello." }];
  const api = (m, p) => {
    if (p === "/api/coder/owner-skills") return [200, { ok: true, saved: [{ name: "standup", description: "Write my daily standup." }], plugin: [], catalog: [] }];
    return [200, { "GET /api/coder/github": { connected: false }, "GET /api/coder/projects": { projects: [project()] },
      "GET /api/coder/projects/local-shop4": { project: project(), events, queue: [] }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [], catalog: [] } }[m + " " + p] || {}];
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2, serviceWorkers: "block" });
  await ctx.addInitScript(bridge(running));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) { const [status, data] = api(route.request().method(), u.pathname); return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) }); }
    const file = path.join(PUB, u.pathname === "/" || !path.extname(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#cdSidePlugins:not([disabled])", { timeout: 15000 });
  if (!(await page.$("#cdSideSkills"))) await page.click("#cdSidePlugins");
  await page.click("#cdSideSkills .gf-sname");
  await page.waitForSelector(".sk [data-sk-open='standup']");
  return { page, errors };
}
const rows = (page) => page.$$eval(".sk [data-sk-open]", (r) => r.map((e) => [e.querySelector(".sk-n").textContent, (e.querySelector(".sk-tag") || { textContent: "" }).textContent]));

test("page in Chromium: an old saved list, runner running: asked again; the personal skill is tagged Personal with its ~ path and text", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openPage(browser, { saved: OLD, running: true });
    await page.waitForFunction(() => { const t = document.querySelector(".sk [data-sk-open='startup-hook-skill'] .sk-tag"); return t && t.textContent === "Personal"; });
    assert.deepEqual(await rows(page), [["/deploy", "shop4"], ["/startup-hook-skill", "Personal"], ["/standup", "Yours"]]);
    assert.ok((await page.evaluate(() => window.__calls)).some((c) => c[0] === "GET" && /^\/state\?skills=1/.test(c[1])));
    // (Opening an old local chat starts its runner for the Changes card, lprRefresh, by design and at its own pace; what
    // must never start one is the Skills page's own asking, refreshChatSkills / the page's refresh.)
    assert.ok(!(await page.evaluate(() => window.__calls)).some((c) => c[0] === "START" && !/lprRefresh/.test(c[1] || "")), "the Skills page starts no runner");
    await shot(page, "01-skills-yours-personal.png");
    await page.click(".sk [data-sk-open='startup-hook-skill']");
    await page.waitForSelector(".sk .sk-text");
    assert.match(await page.textContent(".sk .sk-where"), /^~\/\.claude\/skills\/session-start-hook\/SKILL\.md · on this computer/);
    assert.match(await page.textContent(".sk .sk-text"), /register it in settings\.json/);
    assert.equal(await page.textContent(".sk .cx-dhead .sk-tag"), "Personal");
    assert.doesNotMatch(await page.textContent(".sk"), /shop4’s \.claude folder|once a chat in this folder has started/);
    assert.equal(await page.$(".sk textarea, .sk input:not(#skQ)"), null);
    await shot(page, "02-skills-personal-detail.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("page in Chromium: an old saved list, runner not running: no guessed folder tag, and the 'once a chat has started' line only then", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openPage(browser, { saved: OLD, running: false });
    await page.waitForFunction(() => (window.__calls || []).some((c) => /skills=1/.test(c[1] || "")));
    await page.waitForFunction(() => document.querySelectorAll(".sk [data-sk-open]").length === 3);
    const r = await rows(page);
    assert.deepEqual(r.find((x) => x[0] === "/startup-hook-skill"), ["/startup-hook-skill", ""]);
    assert.ok(!r.some((x) => x[1] === "shop4"), "no folder tag is guessed");
    // (Opening an old local chat starts its runner for the Changes card, lprRefresh, by design and at its own pace; what
    // must never start one is the Skills page's own asking, refreshChatSkills / the page's refresh.)
    assert.ok(!(await page.evaluate(() => window.__calls)).some((c) => c[0] === "START" && !/lprRefresh/.test(c[1] || "")), "the Skills page starts no runner");
    await page.click(".sk [data-sk-open='startup-hook-skill']");
    await page.waitForFunction(() => /once a chat in this folder has started/.test(document.querySelector(".sk")?.textContent || ""));
    assert.equal(await page.$(".sk .cx-dhead .sk-tag"), null);
    assert.doesNotMatch(await page.textContent(".sk"), /shop4’s \.claude folder/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("no vendor name is written by the Skills page's code (the .claude/skills path aside)", () => {
  const src = readFileSync(new URL("../public/coder-plugins.js", import.meta.url), "utf8");
  const part = src.slice(src.indexOf("THE SKILLS PAGE (the sidebar"), src.indexOf("window.CoderPluginsUI = {"));
  assert.doesNotMatch(part, /(?<!\.)claude|anthropic/i);
});
