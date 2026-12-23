// THE ACCOUNT'S SKILLS IN A LOCAL CHAT, AND A / LIST THAT IS NOT STALE (live check, 2026-12-06).
// 1. A skill added from the Skills page's Discover tab ("Yours", saved in the Coder account) and the account plugins' skills never
//    reached a local chat: the runner sent only this computer's plugin skills with the turn (`ownerSkills: plugins.ownerSkills`),
//    and only the old cloud route added the account's. `/explain-code index.js` → "Unknown command". Now the runner asks the
//    Worker (/api/coder/mcp { skills: true }) for each turn and for the Skills page's list; an unreachable Worker leaves them out.
// 2. The / list came only from the last turn's skills step: a SKILL.md added during a chat, or a skill added on the Skills page,
//    was "Unknown command" until another turn ran. Now the page asks the chat's runner again (no runner started, no model call).
// 4. A plugin skill's detail showed its frontmatter block.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, statSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import { skillEventList } from "../container/coder-skills.mjs";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";
import * as PL from "../src/coder-plugins.mjs";
import { screensDir } from "./shots.mjs";
const { handleLocalMcp } = L;

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const EXPLAIN = "Explain the code step by step. EXPLAIN-MARK-77.";

function aFolder() {
  const home = mkdtempSync(join(tmpdir(), "skr1206-home-"));
  const folder = join(home, "shop4");
  mkdirSync(join(folder, ".coder", "skills", "deploy"), { recursive: true });
  writeFileSync(join(folder, ".coder", "skills", "deploy", "SKILL.md"), "---\ndescription: How we deploy the shop\n---\nRun npm run build.\n");
  writeFileSync(join(folder, "index.js"), "console.log(1)\n");
  return { home, folder };
}
// A stubbed Worker: `skills` is what /api/coder/mcp { skills: true } gives, or "down" (it can't be reached).
const worker = (skills, asked) => async (url, init) => {
  const body = JSON.parse(String((init && init.body) || "{}"));
  if (String(url).endsWith("/api/coder/mcp") && body.skills === true) {
    asked.push("skills");
    if (skills === "down") throw new TypeError("fetch failed");
    return new Response(JSON.stringify({ ok: true, skills }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (String(url).endsWith("/api/coder/mcp") && body.list === true) { if (skills === "down") throw new TypeError("fetch failed"); return new Response(JSON.stringify({ connectors: [] }), { status: 200 }); }
  throw new TypeError("fetch failed");
};
const SAVED = [
  { name: "explain-code", description: "Explain code clearly", body: EXPLAIN, source: "saved" },
  { name: "hello-plugin:hi", description: "Say hi from the account plugin", body: "---\nname: hi\n---\nACCOUNT-PLUGIN-HI", source: "plugin hello-plugin", plugin: "hello-plugin@m", root: "/opt/coder-plugins/cache/m/hello-plugin/1", dir: "/opt/coder-plugins/cache/m/hello-plugin/1/skills/hi" },
];
async function runner(skills, { home, folder }, asked, sent) {
  process.env.CODER_LOCAL_TEST = "1";
  process.env.CODER_ENABLE_PROMPT_SUGGESTION = "false"; // (Read from the process, not from `env` below: the suggestion was one more model call, counted when it came in time.)
  const roots = [0, 1, 2].map(() => mkdtempSync(join(tmpdir(), "skr1206-r-")));
  const r = await RUN.makeLocalRunner({ folder, home, chat: "local-skr", model: { url: "https://gofarther.test/api/coder/model", token: "t", desktop: "d", chat: "local-skr" },
    send: async (req) => { sent.push(JSON.stringify(req)); return say("Done."); }, fetchFn: worker(skills, asked), memRoot: roots[0], gitRoot: roots[1], bgRoot: roots[2],
    env: { ...process.env, HOME: home, CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
  return { r, roots };
}
async function turn(r, text) {
  const t = await r.call("POST", "/turn", { project: "local-skr", messages: [], mode: "default", rules: { allow: [] }, text });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  let st = null; const evs = [];
  for (let i = 0; i < 2000 && !(st && st.result); i++) { st = (await r.call("GET", "/state?project=local-skr&since=" + evs.length)).body; evs.push(...(st.events || [])); if (!st.result) await new Promise((ok) => setTimeout(ok, 2)); }
  return evs;
}

test("runner: the account's saved and plugin skills are in the skills step and the Skills page's list, a plugin's text without its frontmatter", async () => {
  const f = aFolder(), asked = [], sent = [];
  const { r, roots } = await runner(SAVED, f, asked, sent);
  try {
    const a = await r.call("GET", "/state?skills=1");
    const by = Object.fromEntries(a.body.skills.map((s) => [s.name, s]));
    assert.equal(by["explain-code"].source, "saved");
    assert.equal(by["hello-plugin:hi"].source, "plugin");
    assert.equal(by["hello-plugin:hi"].text, "ACCOUNT-PLUGIN-HI", "no frontmatter in the text");
    assert.equal(by["hello-plugin:hi"].file, undefined, "an account plugin has no folder on this computer");
    assert.equal(by.deploy.source, "folder");
    assert.equal(sent.length, 0, "the list makes no model call");
    const evs = await turn(r, "hi");
    const ev = evs.find((e) => e.type === "skills");
    assert.ok(ev && ev.list.some((s) => s.name === "explain-code") && ev.list.some((s) => s.name === "hello-plugin:hi"), JSON.stringify(ev));
    // (Auto-load: the model is told about them by description.)
    assert.match(sent[0], /Explain code clearly/);
  } finally { await r.close(); for (const x of [...roots, f.home]) rmSync(x, { recursive: true, force: true }); }
});

test("runner: a typed /explain-code runs the account's saved skill", async () => {
  const f = aFolder(), asked = [], sent = [];
  const { r, roots } = await runner(SAVED, f, asked, sent);
  try {
    await turn(r, "/explain-code index.js");
    assert.ok(sent.some((s) => s.includes("EXPLAIN-MARK-77")), "the skill's text went to the model");
    assert.ok(asked.length >= 1);
  } finally { await r.close(); for (const x of [...roots, f.home]) rmSync(x, { recursive: true, force: true }); }
});

test("runner: an unreachable Worker does not break the turn or the list; the folder's skills stay", async () => {
  const f = aFolder(), asked = [], sent = [];
  const { r, roots } = await runner("down", f, asked, sent);
  try {
    const a = await r.call("GET", "/state?skills=1");
    assert.equal(a.status, 200);
    assert.ok(a.body.skills.some((s) => s.name === "deploy"));
    const evs = await turn(r, "hi");
    assert.ok(evs.some((e) => e.type === "done" || e.type === "text") || sent.length === 1, "the turn ran");
    assert.equal(sent.length, 1);
  } finally { await r.close(); for (const x of [...roots, f.home]) rmSync(x, { recursive: true, force: true }); }
});

test("withLocalOwnerSkills: this computer's plugin skill wins a name clash; the account's others follow", () => {
  const out = RUN.withLocalOwnerSkills([{ name: "p:hi", body: "LOCAL" }], [{ name: "P:hi", body: "ACCOUNT" }, { name: "explain-code", body: "E", source: "saved" }]);
  assert.deepEqual(out.map((s) => s.body), ["LOCAL", "E"]);
});

test("Worker: /api/coder/mcp { skills: true } from a local chat's runner gives the account's saved skills", async () => {
  const m = new Map();
  const bucket = { async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list() { return { objects: [], truncated: false }; } };
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket };
  const uid = "user-1234567890abcdef", INSTALL = "0123456789abcdef0123456789abcdef";
  const deps = (user = { id: uid, email: "me@x.y" }) => ({ authUser: async () => user, coderAllowed: R.coderAllowed });
  const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Mac" }) }), env, deps());
  const cred = (await reg.json()).credential;
  await bucket.put("coder/" + uid + "/local-abc1/meta.json", JSON.stringify(L.localChatMeta("local-abc1", { folder: "/Users/a/p", computer: "Mac", computerId: INSTALL })));
  assert.equal((await PL.saveSkill(bucket, uid, { name: "explain-code", description: "Explain code clearly", body: EXPLAIN })).ok, true);
  const req = (body, h = {}) => new Request("https://gofarther.dev/api/coder/mcp", { method: "POST", headers: { authorization: "Bearer t", [L.DESKTOP_HEADER]: cred, "x-coder-local-chat": "local-abc1", "content-type": "application/json", ...h }, body: JSON.stringify(body) });
  assert.equal((await handleLocalMcp(req({ skills: true }, { [L.DESKTOP_HEADER]: "" }), env, deps())).status, 403, "no credential");
  const ok = await handleLocalMcp(req({ skills: true }), env, deps());
  assert.equal(ok.status, 200);
  const j = await ok.json();
  assert.deepEqual(j.skills.map((s) => [s.name, s.source, s.body]), [["explain-code", "saved", EXPLAIN]]);
});

// THE PAGE: a local chat in the desktop app, whose runner's list changes between asks.
const CID = "comp-skr";
const FOLDER = "/home/ana/shop4";
const STEP = [{ name: "deploy", description: "How we deploy the shop", source: "folder" }, { name: "simplify", description: "Review changed code", source: "builtin" }];
const bridge = () => `(() => { window.__calls = []; window.__skills = ${JSON.stringify(STEP.filter((s) => s.source !== "builtin"))};
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'shop4', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
      start: async () => { window.__calls.push(['START']); return { ok: true }; }, stop: async () => ({ ok: true }),
      call: async (q) => { const p = q.path.split('?')[0]; window.__calls.push([q.method, q.path, q.body]);
        if (p === '/state' && /[?&]skills=1/.test(q.path)) return { status: 200, body: { ok: true, skills: window.__skills, ...(window.__issues ? { issues: window.__issues } : {}) } };
        if (p === '/state') return { status: 200, body: { running: false, events: [], next: 0 } };
        if (p === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
        if (p === '/turn') return { status: 200, body: { ok: true } };
        return { status: 200, body: { ok: true } }; } } }; })();`;

async function openChat(browser, { scale = 1 } = {}) {
  const project = () => ({ id: "local-shop4", name: "shop4", repo: "", title: "Shop work", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" });
  const events = [{ type: "user", text: "hi" }, { type: "skills", list: STEP }, { type: "done", text: "Hello." }];
  const state = { saved: [] };
  const api = (m, p, body) => {
    if (p === "/api/coder/owner-skills" && m === "GET") return [200, { ok: true, saved: state.saved, plugin: [], catalog: [{ name: "explain-code", description: "Explain code clearly" }].filter((c) => !state.saved.some((s) => s.name === c.name)) }];
    if (p === "/api/coder/owner-skills" && m === "POST") { const n = JSON.parse(body || "{}").name; state.saved.push({ name: n, description: "Explain code clearly" }); return [200, { ok: true }]; }
    if (p.startsWith("/api/coder/owner-skills/") && m === "DELETE") { const n = decodeURIComponent(p.split("/").pop()); state.saved = state.saved.filter((s) => s.name !== n); return [200, { ok: true }]; }
    return [200, { "GET /api/coder/github": { connected: false }, "GET /api/coder/projects": { projects: [project()] },
      "GET /api/coder/projects/local-shop4": { project: project(), events, queue: [], messages: [] }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [], catalog: [] } }[m + " " + p] || {}];
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", deviceScaleFactor: scale, colorScheme: "light" });
  await ctx.addInitScript(bridge());
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) { const [status, data] = api(route.request().method(), u.pathname, route.request().postData()); return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) }); }
    const file = path.join(PUB, u.pathname === "/" || !path.extname(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#cdIn");
  await page.waitForFunction(() => (window.__calls || []).some((c) => /skills=1/.test(c[1] || "")));
  return { page, errors };
}
const asks = (page) => page.evaluate(() => window.__calls.filter((c) => /skills=1/.test(c[1] || "")).length);
const slashList = (page) => page.$$eval(".cd-mention .cd-mention-i, .cd-slash li, [data-slash]", (r) => r.map((e) => e.textContent));
async function typeSlash(page, rest) {
  await page.fill("#cdIn", "");
  await page.type("#cdIn", "/" + rest);
}

test("page in Chromium: a skill added on the computer mid-chat is in the / list once / is typed; typed /name goes to the runner", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openChat(browser);
    // A SKILL.md is added on the computer after the last turn.
    await page.evaluate(() => { window.__skills = [...window.__skills, { name: "hello-args", description: "Echo the args HELLOARGS", source: "folder" }]; });
    const before = await asks(page);
    await typeSlash(page, "");
    await page.waitForFunction((n) => window.__calls.filter((c) => /skills=1/.test(c[1] || "")).length > n, before);
    await page.type("#cdIn", "hello");
    await page.waitForFunction(() => /HELLOARGS/.test(document.body.textContent || ""));
    assert.ok(!(await page.evaluate(() => window.__calls)).some((c) => c[0] === "START"), "no runner is started");
    // Another one added, typed straight away without opening the list: the runner is asked, and it goes as typed.
    await page.evaluate(() => { window.__skills = [...window.__skills, { name: "late-one", description: "Added just now", source: "folder" }]; });
    await page.fill("#cdIn", "/late-one red");
    await page.press("#cdIn", "Enter");
    await page.waitForFunction(() => window.__calls.some((c) => c[1] === "/turn" && c[2] && /\/late-one red/.test(JSON.stringify(c[2]))));
    assert.doesNotMatch(await page.textContent("body"), /Unknown command: \/late-one/);
    void slashList;
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// (2026-12-09, skills-match-1209 S1: the reference sends a /name that is no command or skill to the model as an ordinary message,
// "with a note that the command didn't run", instead of "Unknown command".)
test("page in Chromium: a name the runner doesn't know either goes to Coder as typed, with a note that nothing ran", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openChat(browser);
    await page.fill("#cdIn", "/nosuchthing x");
    await page.press("#cdIn", "Enter");
    await page.waitForFunction(() => window.__calls.some((c) => c[1] === "/turn" && c[2] && /nosuchthing is not a command or skill in this chat/.test(String(c[2].text || "")) && c[2].shown === "/nosuchthing x"));
    assert.doesNotMatch(await page.textContent("body"), /Unknown command: \/nosuchthing/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("page in Chromium: Add and Remove on the Skills page refresh the chat's / list", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openChat(browser);
    await page.click("#cdSidePlugins");
    await page.click('[data-hub-tab="skills"]');
    await page.click(".sk [data-tab='discover']");
    await page.waitForSelector(".sk [data-sk='add'][data-sk-name='explain-code']");
    // The runner now names it too (the account's skills reach it).
    await page.evaluate(() => { window.__skills = [...window.__skills, { name: "explain-code", description: "Explain code clearly SAVEDMARK", source: "saved" }]; });
    const before = await asks(page);
    await page.click(".sk [data-sk='add'][data-sk-name='explain-code']");
    await page.waitForFunction((n) => window.__calls.filter((c) => /skills=1/.test(c[1] || "")).length > n, before);
    await page.click("[data-hub='close']");
    await page.waitForSelector(".sk", { state: "detached" });
    await typeSlash(page, "expl");
    await page.waitForFunction(() => /SAVEDMARK/.test(document.body.textContent || ""));
    // Removed: gone from the list after the page's refresh.
    await page.fill("#cdIn", "");
    await page.click("#cdSidePlugins");
    await page.click('[data-hub-tab="skills"]');
    await page.waitForSelector(".sk [data-sk-open='explain-code']");
    await page.click(".sk [data-sk-open='explain-code']");
    await page.evaluate(() => { window.__skills = window.__skills.filter((s) => s.name !== "explain-code"); });
    const b2 = await asks(page);
    await page.click(".sk [data-sk='remove']"); await page.click(".cd-sure-yes"); // (Asked first since 2026-12-22.)
    await page.waitForFunction((n) => window.__calls.filter((c) => /skills=1/.test(c[1] || "")).length > n, b2);
    await page.click("[data-hub='close']");
    await page.waitForSelector(".sk", { state: "detached" });
    await page.fill("#cdIn", "/explain-code x");
    await page.press("#cdIn", "Enter");
    await page.waitForFunction(() => window.__calls.some((c) => c[1] === "/turn" && c[2] && /explain-code is not a command or skill in this chat/.test(String(c[2].text || ""))));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("the Skills page's subtitle no longer says plugin skills come only from the Suggested plugins card", () => {
  const src = readFileSync(new URL("../public/coder-plugins.js", import.meta.url), "utf8");
  assert.match(src, /Suggested plugins card, and with the plugins turned on for this computer\./);
});

test("skillEventList: a plugin skill's text has no frontmatter block", () => {
  const l = skillEventList([{ name: "p:hi", user: true, source: "plugin p", plugin: "p@x", body: "---\nname: hi\ndescription: d\n---\n\nHI-BODY\n", dir: "/home/a/.coder/plugins/p/skills/hi" }], "/home/a/shop4", undefined, { home: "/home/a" });
  assert.equal(l[0].text, "HI-BODY\n");
});

// (skills-match-1209 S13 and S1, 2026-12-09: the Skills page lists the skill files that did not load, or loaded with a warning,
// as the runner names them; an unknown /name goes to Coder shown as typed. Light screenshots for the owner.)
test("page in Chromium: the Skills page shows the skill files that did not load; an unknown /name shows as typed", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openChat(browser, { scale: 2 });
    await page.evaluate(() => { window.__issues = ["Skill name refused: \"bad\\u200bname\" (it holds a zero-width, control or direction-changing character) in /home/ana/shop4/.coder/skills/bad\u200bname/SKILL.md", "Two skills are named fmt: /home/ana/shop4/.coder/skills/fmt/SKILL.md and /home/ana/shop4/.coder/commands/fmt.md. The first one is used."]; });
    await page.click("#cdSidePlugins");
    await page.click('[data-hub-tab="skills"]');
    await page.waitForSelector(".sk .sk-issue");
    const notes = await page.$$eval(".sk .sk-issue", (r) => r.map((e) => e.textContent));
    assert.equal(notes.length, 2);
    assert.match(notes[1], /Two skills are named fmt/);
    await page.screenshot({ path: screensDir() + "skills-match-1209-skills-page.png" });
    await page.click("[data-hub='close']");
    await page.waitForSelector(".sk", { state: "detached" });
    await page.fill("#cdIn", "/nosuchthing tidy the readme");
    await page.press("#cdIn", "Enter");
    await page.waitForFunction(() => window.__calls.some((c) => c[1] === "/turn"));
    await page.waitForTimeout(300);
    await page.screenshot({ path: screensDir() + "skills-match-1209-unknown-name.png" });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
