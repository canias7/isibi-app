// LOCAL MODE FIXES (2026-12-03; docs/local-mode-plan.md, "Fixes of 2026-12-03"): what the first try of a local chat in the
// desktop app found. 1 a folder whose parent others can write to (/tmp/x) was refused on the first message; 2 a failed first
// message left an empty chat that was never listed; 3 removing a local chat left its runner going; 4 the page asked the
// server for a Coder machine's data (409s); 5 cloud-only parts shown; 6 the pill said Auto while the turn went in Manual;
// 7 a new local chat not in Recents until a reload; 8 the trust dialog didn't list the folder's .claude settings; 9 slash
// commands went to the AI as plain messages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, readFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import path from "node:path";
import { createRequire } from "node:module";
import * as RUN from "../container/coder-local.mjs";
import { projectDirProblem, localDirProblem } from "../container/server.mjs";
import { slashTurn } from "../src/coder-routes.mjs";
import { isAppPath } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const { makeFolders, folderProblem, folderGrants } = require("../desktop/folders.js");
const ROUTES = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");

// A folder straight in the system's temp folder, which every user may write to (/tmp is 1777): the case that was refused.
const inTmp = () => mkdtempSync(join(tmpdir(), "lf1203-"));
const worldWritable = (d) => (statSync(d).mode & 0o002) !== 0;

test("LF1a the cause: the cloud's check refuses a folder whose parent others can write to, as the runner used to ask it", async () => {
  const d = inTmp();
  try {
    if (!worldWritable(dirname(d))) return; // (only where the temp folder is shared, as /tmp is)
    assert.match(await projectDirProblem(d, dirname(d)), /can be changed by another user/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("LF1b the fix: a local chat's first turn starts in /tmp/<folder>; the folder itself is the root; the cloud check is unchanged", async () => {
  const d = inTmp(), s = (n) => mkdtempSync(join(tmpdir(), "lf1203-" + n + "-"));
  const roots = [s("mem"), s("git"), s("bg")];
  try {
    const send = async () => ({ output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "Hi." }] }] });
    const r = await RUN.makeLocalRunner({ folder: d, send, memRoot: roots[0], gitRoot: roots[1], bgRoot: roots[2], env: { ...process.env, CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
    const t = await r.call("POST", "/turn", { project: "local-lf1b", text: "hi", messages: [], mode: "default", rules: { allow: [] } });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null;
    for (let i = 0; i < 200 && !(st && st.result); i++) { st = (await r.call("GET", "/state?project=local-lf1b&since=0")).body; await new Promise((ok) => setTimeout(ok, 25)); }
    assert.equal(JSON.stringify(st.events).includes("can be changed by another user"), false);
    assert.ok(st.events.some((e) => e.type === "user" && e.text === "hi"), "the turn ran");
    assert.equal(await projectDirProblem(d, dirname(d)), "", "the trusted folder is checked as itself");
    // What stays: a real folder, not a link.
    const link = d + "-link"; symlinkSync(d, link);
    try { assert.match(await localDirProblem(link), /is a link/); } finally { rmSync(link, { force: true }); }
    assert.match(await localDirProblem(join(d, "nope")), /missing/);
    // The cloud's /work check is not touched: another folder in a shared parent is still refused.
    const other = inTmp();
    try { if (worldWritable(dirname(other))) assert.match(await projectDirProblem(other, dirname(other)), /another user/); } finally { rmSync(other, { recursive: true, force: true }); }
  } finally { for (const x of [d, ...roots]) rmSync(x, { recursive: true, force: true }); }
});

test("LF1c + LF8 checked when chosen: the desktop app says why a folder can't be used, and lists what its .coder settings grant", () => {
  const home = mkdtempSync(join(tmpdir(), "lf1203h-")), d = inTmp();
  try {
    const f = makeFolders({ file: join(home, "f.json"), home });
    assert.equal(folderProblem(d, { home }), "", "/tmp/<folder> is fine on this computer");
    assert.equal(f.add(d).path, d);
    assert.equal(f.trust(d), true);
    const link = d + "-l"; symlinkSync(d, link);
    try { assert.match(folderProblem(link, { home }), /link/); } finally { rmSync(link, { force: true }); }
    assert.match(folderProblem(home, { home }), /home folder/);
    assert.match(folderProblem(join(d, "gone"), { home }), /missing/);
    mkdirSync(join(d, ".coder"));
    writeFileSync(join(d, ".coder", "settings.json"), JSON.stringify({ permissions: { allow: ["Bash(npm test)", "Read(./docs/**)"], additionalDirectories: ["../shared"], defaultMode: "acceptEdits" }, hooks: { PostToolUse: [] } }));
    writeFileSync(join(d, ".coder", "settings.local.json"), "{ not json");
    assert.deepEqual(f.grants(d), { allow: ["Bash(npm test)", "Read(./docs/**)"], dirs: ["../shared"], mode: "acceptEdits", hooks: ["PostToolUse"], files: [".coder/settings.json"], bad: [".coder/settings.local.json"] });
    assert.equal(f.grants("/not/on/the/list"), null, "only a folder the person chose");
    assert.deepEqual(folderGrants(home), { allow: [], dirs: [], mode: "", hooks: [], files: [], bad: [] });
    const main = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");
    assert.match(main, /ipcMain\.handle\("local:inspect", allowed\(/, "only for the app's own page");
  } finally { rmSync(home, { recursive: true, force: true }); rmSync(d, { recursive: true, force: true }); }
});

test("LF9a the server makes a local chat's /init or /review into its turn (one copy of the words); /loop too since 2026-12-07 (local-cron-1207)", () => {
  assert.equal(slashTurn("/init").label, "/init");
  assert.match(ROUTES, /action === "local-setup"[\s\S]{0,400}searchParams\.get\("slash"\)[\s\S]{0,200}slashTurn\(typed, \{ local: true \}\)/);
  assert.match(ROUTES, /const turn = typed \? slashTurn\(typed, \{ local: true \}\) : null;/);
  assert.match(slashTurn("/loop 5m x", { local: true }).text, /cron_create/);
});

// ── IN CHROMIUM, the desktop bridge stubbed (as local-mode-1130c) ──────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.LOCAL_FIX_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, "local-fixes-1203-" + name + ".png") }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const SHOP = "/Users/ana/projects/shop", TMPF = "/tmp/localtest";
const BRIDGE = `(() => { const F = [{ path: '${SHOP}', label: '~/projects/shop', name: 'shop', trusted: true }, { path: '${TMPF}', label: '${TMPF}', name: 'localtest', trusted: false }, { path: '/Users/ana/link', label: '~/link', name: 'link', trusted: false }];
  window.__calls = []; let ev = [], polls = 0;
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin' }), recent: async () => F.map((x) => ({ ...x })),
    choose: async () => (window.__choose ? { ...(F.find((x) => x.path === window.__choose) || {}) } : null), trust: async (p) => { window.__calls.push(['trust', p]); return true; }, forget: async () => true,
    inspect: async (p) => { window.__calls.push(['inspect', p]); return p === '/Users/ana/link' ? { problem: 'This is a link to another folder. Choose the folder it leads to.', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } } : { problem: '', grants: p === '${TMPF}' ? { allow: ['Bash(npm test)'], dirs: ['../shared'], mode: '', hooks: ['PostToolUse'], files: ['.coder/settings.json'], bad: [] } : { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }; },
    signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async (o) => { window.__calls.push(['start', o.chat, o.folder]); if (window.__failStart) throw new Error('refused: the folder is missing, so nothing was done'); return { ok: true }; },
    stop: async (o) => { window.__calls.push(['stop', o.chat]); return { ok: true, stopped: true }; },
    call: async (o) => { window.__calls.push(['call', o.method, o.path.split('?')[0], o.body && o.body.mode, o.body && o.body.text, o.body && o.body.shown]);
      if (o.path === '/turn') { ev = [{ type: 'user', text: o.body.shown || o.body.text }]; polls = 0; return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/state')) { polls++; ev.push({ type: 'done', text: 'Done here.' }); return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [{ role: 'user', content: 'x' }] } } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCAL = { id: "local-shop1", name: "shop", repo: "", title: "", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: SHOP, mode: "default", turn: 0, at: Date.now(), status: "idle" };

async function site(browser, { openLocal = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(BRIDGE);
  const errors = [], api = [];
  const st = { made: openLocal, title: openLocal ? "Fix the cart" : "", turn: openLocal ? 1 : 0 };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      api.push([m, u.pathname + u.search, req.postData() || ""]);
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (m === "POST" && u.pathname === "/api/coder/projects") { st.made = true; return j({ ok: true, project: LOCAL }); }
      if (m === "POST" && u.pathname.endsWith("/local-save")) { const b = JSON.parse(req.postData() || "{}"); st.title = st.title || b.title; st.turn++; return j({ ok: true, project: { ...LOCAL, title: st.title, turn: st.turn } }); }
      if (m === "DELETE" && u.pathname === "/api/coder/projects/local-shop1") { st.made = false; return j({ ok: true }); }
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default", ...(u.searchParams.get("slash") ? { turn: slashTurn(u.searchParams.get("slash")) } : {}) });
      if (/^\/api\/coder\/projects\/local-shop1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [{ repo: "ana/shop" }, { repo: "ana/blog" }] },
        "GET /api/coder/projects": { projects: st.made ? [{ id: "local-shop1", title: st.title, repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now(), ...(st.turn ? {} : { empty: true }) }] : [] },
        "GET /api/coder/projects/local-shop1": { project: { ...LOCAL, title: st.title, turn: st.turn }, events: openLocal ? [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Fixed the cart total." }] : [], messages: [], queue: [] },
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
  return { ctx, p, errors, api, st };
}

// THE NEW-CHAT SCREEN (2026-12-03): a folder comes from Open folder… in the folder chip's menu (the stub's dialog gives __choose).
async function openFolder(p, dir) {
  await p.evaluate((d) => { window.__choose = d; }, dir);
  await p.click("#cdNlOpenFolder");
}
const CLOUD_ONLY = /\/(changes|branches|env|background|environment|browser|message|state)(\?|$)/;
const calls = (p) => p.evaluate(() => window.__calls);
const skip = { skip: !chromium && "playwright not installed" };

test("LF8 + LF1 in the page: the trust dialog lists the folder's grants; a folder that can't be used says why there, Trust off", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm");
    await openFolder(p, TMPF);
    await p.waitForSelector(".cd-trust-grants");
    const t = await p.textContent("#cdTrustWrap");
    for (const s of ["Trust this folder?", TMPF, ".coder/settings.json", "Bash(npm test)", "../shared", "PostToolUse"]) assert.ok(t.includes(s), s);
    assert.equal(await p.$eval("#cdTrustYes", (b) => b.disabled), false);
    await shot(p, "1-trust-grants");
    await p.click("#cdTrustNo");
    await openFolder(p, "/Users/ana/link");
    await p.waitForSelector(".cd-trust-problem");
    assert.match(await p.textContent(".cd-trust-problem"), /link to another folder/);
    assert.equal(await p.$eval("#cdTrustYes", (b) => b.disabled), true);
    await shot(p, "2-trust-problem");
    assert.equal((await calls(p)).some((c) => c[0] === "trust"), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LF5 LF6 LF7 LF4 a new local chat: local wording, no cloud-only parts, the pill says Auto and the turn goes in Auto (the default of Manual, Plan and Auto, the owner 2026-12-15), in Recents after its first message, no cloud-only requests", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser);
    await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm");
    await openFolder(p, SHOP);
    await p.waitForFunction(() => ((document.querySelector("#cdNlOpenFolder.is-on") || { dataset: {} }).dataset.tip || "").includes("shop"));
    assert.equal(await p.$(`.gf-item[data-chat="local-shop1"]`), null, "not listed before its first message");
    // (The first message starts the chat now, 2026-12-03: the empty chat after Start is no longer shown.)
    await p.fill("#cdNlIn", "list the files");
    await p.press("#cdNlIn", "Enter");
    await p.waitForSelector("#cdDirChip");
    for (const sel of ["#cdEnv", "#cdChanges", "#cdAddRepo", "#cdEnvSel", ".cd-pick-env", ".cd-bb", ".cd-branch"]) assert.equal(await p.$(sel), null, sel);
    assert.equal(await p.$(".cd-head .cd-repo-bar"), null);
    // (Since 2026-12-03 a local chat has the full mode menu, Manual first: local-like-local-1203.test.mjs.)
    assert.equal(await p.locator("#cdMode").count(), 0, "no four-mode menu (2026-12-04)"); assert.match(await p.textContent("#cdPlanSw span"), /Auto/); // (the "Auto ▾" button: Auto is the default, owner 2026-12-15)
    await shot(p, "3-new-local-chat");
    await p.waitForFunction(() => document.body.textContent.includes("Done here."));
    await p.waitForSelector('.gf-item[data-chat="local-shop1"]', { timeout: 5000 });
    assert.match(await p.textContent('.gf-item[data-chat="local-shop1"]'), /list the files/i);
    assert.deepEqual((await calls(p)).find((c) => c[2] === "/turn").slice(0, 4), ["call", "POST", "/turn", "auto"]);
    await shot(p, "4-in-recents");
    await new Promise((r) => setTimeout(r, 600));
    assert.deepEqual(api.filter((x) => CLOUD_ONLY.test(x[1]) && x[1].includes("local-shop1")), [], "no cloud-only request for a local chat");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// (2026-12-13: it no longer stays in the chat with a red line under it, saved that way. It goes back to the box to send
// again, under a line that says why, and nothing is saved as sent: test/reliab-1213.test.mjs.)
test("LF2 a first message that can't start comes back to the box with its error; it is not shown or saved as sent", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser);
    await p.evaluate(() => { window.__failStart = true; });
    await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm");
    await openFolder(p, SHOP);
    await p.waitForFunction(() => ((document.querySelector("#cdNlOpenFolder.is-on") || { dataset: {} }).dataset.tip || "").includes("shop"));
    await p.fill("#cdNlIn", "make a readme");
    await p.press("#cdNlIn", "Enter");
    await p.waitForSelector(".cd-errbar");
    assert.match(await p.textContent(".cd-errbar"), /folder is missing.*Your message is back in the box\.$/);
    assert.equal(await p.inputValue("#cdIn"), "make a readme", "the message is back in the box");
    assert.equal((await p.textContent(".cd-thread")).includes("make a readme"), false, "not shown as sent");
    await new Promise((r) => setTimeout(r, 600));
    assert.equal(api.some((x) => x[1].endsWith("/local-save")), false, "nothing is saved as sent");
    await shot(p, "5-failed-start");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LF3 + LF5 removing a local chat says local words and stops its runner", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { openLocal: true });
    await p.click('.gf-item[data-chat="local-shop1"]');
    await p.waitForSelector("#cdIn");
    await p.hover('.gf-item[data-chat="local-shop1"]');
    await p.click('.gf-item[data-chat="local-shop1"] [data-rowmenu]', { force: true });
    await p.click('.gf-rowmenu [data-delete]');
    await p.waitForSelector(".cd-sure .cd-sure-yes");
    const text = await p.textContent(".cd-sure-text");
    assert.match(text, /Your files in its folder on Ana’s MacBook stay as they are/);
    assert.equal(/branch|pull request|GitHub/.test(text), false);
    await shot(p, "6-remove-local");
    await p.click(".cd-sure-yes");
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "stop" && c[1] === "local-shop1"), null, { timeout: 5000 });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LF9 slash commands in a local chat: /model on the page, /init as its turn on this computer, cloud-only ones say so", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser, { openLocal: true });
    await p.click('.gf-item[data-chat="local-shop1"]');
    await p.waitForSelector("#cdIn");
    await p.fill("#cdIn", "/autocompact"); await p.press("#cdIn", "Enter");
    // (2026-12-04: /autocompact works in a local chat; alone, it says the chat's window.)
    await p.waitForFunction(() => document.body.textContent.includes("Coder chooses by itself when to sum this chat up"));
    await p.fill("#cdIn", "/model"); await p.press("#cdIn", "Enter");
    await p.waitForFunction(() => /Model|model/.test(document.querySelector(".cd-thread").textContent.split("or /autocompact auto.")[1] || ""));
    assert.equal((await calls(p)).some((c) => c[2] === "/turn"), false, "neither went to the AI");
    await p.fill("#cdIn", "/init"); await p.press("#cdIn", "Enter");
    await p.waitForFunction(() => window.__calls.some((c) => c[2] === "/turn"));
    const turn = (await calls(p)).find((c) => c[2] === "/turn");
    assert.equal(turn[5], "/init", "shown as typed");
    assert.match(turn[4], /Set up this repository's instructions/, "the turn's own words, from the server");
    assert.ok(api.some((x) => /local-setup\?slash=%2Finit/.test(x[1])));
    await shot(p, "7-slash");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
