// NO WORKTREE CHOICES ON THE PAGE (the owner, 2026-12-05: "I don't think we should have the worktree at the frontend").
// Gone: the "Worktree" chip in the new-chat row, the "Worktree" box in the New/Edit environment form, and Settings'
// "Worktrees" section (Worktree location, Branch prefix). A new local chat always starts in the chosen folder itself, also
// from an environment that was saved with its Worktree box ticked (the stored flag stays stored and is ignored).
// Kept: the AI's own worktree tools (enter_worktree, exit_worktree, helpers' isolation, /batch), and the top bar's branch +
// "worktree" tag whenever a chat IS in one (the AI entered one, or an older chat was started in one).
// With it: Coder's worktree folders go in the repository's own .git/info/exclude (never the person's .gitignore), so they
// never show as untracked; and the remove window of a chat in a worktree says its copy at <path> on branch <name> stays.
//
//   NOWT_SHOTS=<folder> node --test test/no-worktree-ui-1205.test.mjs   saves the 2x screenshots
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, realpathSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import * as RUN from "../container/coder-local.mjs";
import { enterNewScript, EXCLUDE_WORKTREES } from "../container/coder-worktree.mjs";
import { agentWorktreeScript } from "../container/coder-agents.mjs";
import { CODER_TOOLS } from "../container/coder-agent.mjs";
import { isAppPath } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const { makeEnvs } = require("../desktop/envs.js");
const { makeFolders } = require("../desktop/folders.js");
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8") + readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");
const MAIN = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");
const PRELOAD = readFileSync(new URL("../desktop/preload.js", import.meta.url), "utf8");
const tmp = (n) => realpathSync.native(mkdtempSync(join(tmpdir(), "nowt1205-" + n + "-")));

test("NW1 the page's source: no chip, no box, no Settings rows, no worktree asked for; the indicator and the AI's tools stay", () => {
  for (const gone of ["cdNlWt", "cdEnvWt", "cdSetWtLoc", "cdSetWtPre", "nlWorktree", "cd-nl-wt", "Worktree location", "Branch prefix", "setSettings("]) assert.equal(PAGE.includes(gone), false, gone);
  assert.equal(CSS.includes("cd-nl-wt"), false);
  // A new chat's first start says "no worktree" outright (the installed app would otherwise use the environment's default).
  assert.match(PAGE, /\(S\.localStartHow = S\.localStartHow \|\| new Map\(\)\)\.set\(p\.id, \{ env: n\.env \|\| '', worktree: false \}\);/);
  // Kept: the top bar's tag, a helper's "Worktree · branch · path" line, the keep-or-remove card.
  assert.match(PAGE, /cd-branch cd-branch-wt/);
  assert.match(PAGE, /<div class="cd-wt-line">Worktree · /);
  assert.match(PAGE, /Keep or remove the worktree/);
  // Kept: the AI's own tools.
  const names = CODER_TOOLS.map((t) => t.function.name);
  for (const t of ["enter_worktree", "exit_worktree"]) assert.ok(names.includes(t), t);
  // The bridge calls of the installed app are all still there.
  for (const c of ["local:settings", "local:setSettings", "local:archived", "local:envSave", "local:chatWorktree"]) { assert.ok(MAIN.includes('"' + c + '"'), c); assert.ok(PRELOAD.includes('"' + c + '"'), c); }
});

const git = (cwd, ...a) => spawnSync("git", a, { cwd, encoding: "utf8" });
function repo(n) {
  const d = tmp(n);
  git(d, "init", "-q", "-b", "main"); git(d, "config", "user.email", "a@b.c"); git(d, "config", "user.name", "A");
  writeFileSync(join(d, "a.txt"), "a\n"); git(d, "add", "a.txt"); git(d, "commit", "-qm", "first");
  return d;
}
const sh = (cwd, script) => { const r = spawnSync("bash", ["-c", script], { cwd, encoding: "utf8", env: { ...process.env, HOME: cwd } }); return (r.stdout || "") + (r.stderr || ""); };
const exclude = (d) => { try { return readFileSync(join(d, ".git", "info", "exclude"), "utf8"); } catch { return ""; } };
const count = (text, line) => text.split("\n").filter((l) => l === line).length;

test("NW2 a worktree the AI makes (.coder/worktrees/): its folder goes in .git/info/exclude once, and git status stays clean", () => {
  const d = repo("ai");
  assert.match(sh(d, enterNewScript("one")), /@@CODER-WT OK /);
  assert.equal(existsSync(join(d, ".coder", "worktrees", "one", "a.txt")), true);
  assert.equal(count(exclude(d), "/.coder/worktrees/"), 1);
  assert.equal(git(d, "status", "--porcelain").stdout, "", "nothing untracked in the person's checkout");
  assert.equal(existsSync(join(d, ".gitignore")), false, "the person's .gitignore is not written");
  // A second one, and a helper's: still one line.
  assert.match(sh(d, enterNewScript("two")), /@@CODER-WT OK /);
  assert.match(sh(d, agentWorktreeScript("agent-abc123")), /@@CODER-WT OK /);
  assert.equal(count(exclude(d), "/.coder/worktrees/"), 1);
  assert.equal(git(d, "status", "--porcelain").stdout, "");
  // An exclude file with no newline at its end keeps its last line whole.
  const e = repo("ai2");
  mkdirSync(join(e, ".git", "info"), { recursive: true }); writeFileSync(join(e, ".git", "info", "exclude"), "mine.txt");
  assert.match(sh(e, enterNewScript("one")), /@@CODER-WT OK /);
  assert.deepEqual(exclude(e).split("\n").filter((l) => l && !l.startsWith("#")), ["mine.txt", "/.coder/worktrees/"]);
  // A git folder the shell cannot write: the worktree is still made and nothing is said.
  assert.match(EXCLUDE_WORKTREES, /2>\/dev\/null \|\| true$/);
});

test("NW3 the app's own worktree of an older chat (.coder/worktrees/): excluded the same way, .coder/settings.json still seen", () => {
  const d = repo("old");
  const wt = RUN.localWorktree(d, "loc-old1");
  assert.equal(wt.path, join(d, ".coder", "worktrees", "loc-old1"));
  assert.equal(count(exclude(d), "/.coder/worktrees/"), 1);
  assert.equal(git(d, "status", "--porcelain").stdout, "", ".coder/ does not show as untracked");
  assert.equal(RUN.localWorktree(d, "loc-old1").made, false);
  assert.equal(count(exclude(d), "/.coder/worktrees/"), 1, "once");
  // Only the worktrees folder is hidden: a settings file the person wants to commit still shows.
  writeFileSync(join(d, ".coder", "settings.json"), "{}\n");
  assert.match(git(d, "status", "--porcelain", "--untracked-files=all").stdout, /^\?\? \.coder\/settings\.json$/m);
  assert.equal(existsSync(join(d, ".gitignore")), false);
  // A worktree that was made before this fix: excluded when its chat's runner starts again.
  const e = repo("old2");
  RUN.localWorktree(e, "loc-old2"); writeFileSync(join(e, ".git", "info", "exclude"), "");
  assert.match(git(e, "status", "--porcelain").stdout, /\.coder\//);
  RUN.localWorktree(e, "loc-old2");
  assert.equal(git(e, "status", "--porcelain").stdout, "");
  // Only Coder's two lines can be written.
  assert.equal(RUN.excludeWorktreeDir(d, "*"), false);
  assert.equal(RUN.excludeWorktreeDir(tmp("norepo"), RUN.WORKTREE_EXCLUDES[0]), false, "not a repository: nothing");
});

test("NW4 the desktop app: an environment's stored Worktree flag is kept; a chat's worktree is given for the remove window", () => {
  const d = tmp("d"), home = tmp("home"), p = join(home, "p0"); mkdirSync(p);
  const folders = makeFolders({ file: join(d, "local-folders.json"), home }); folders.add(p); folders.trust(p);
  const envs = makeEnvs({ file: join(d, "local-envs.json"), folders });
  const e = envs.save({ name: "Shop", folders: [p], vars: "", worktree: true });
  assert.equal(envs.get(e.id).worktree, true, "stored data is not deleted");
  assert.equal(envs.worktreeOf("loc-none"), null);
  envs.remember("loc-wt1", { env: "", worktree: true });
  assert.equal(envs.worktreeOf("loc-wt1"), null, "no worktree made yet");
  envs.noteWorktree("loc-wt1", { path: join(p, ".coder", "worktrees", "loc-wt1"), root: p, branch: "worktree-loc-wt1" });
  assert.deepEqual(envs.worktreeOf("loc-wt1"), { path: join(p, ".coder", "worktrees", "loc-wt1"), branch: "worktree-loc-wt1" });
});

// ── IN CHROMIUM, the desktop bridge stubbed ──────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.NOWT_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + ".png") }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const SHOP = "/Users/ana/projects/shop", API = "/Users/ana/projects/api";
const OLD_WT = { path: SHOP + "/.coder/worktrees/local-old1", branch: "worktree-local-old1" };
// (`opt.oldApp`: an installed app from before 2026-12-05, with no chatWorktree call.)
const bridge = (opt = {}) => `(() => { const F = [{ path: '${SHOP}', label: '~/projects/shop', name: 'shop', trusted: true }, { path: '${API}', label: '~/projects/api', name: 'api', trusted: true }];
  let E = [{ id: 'env-aaaaaaaaaaaa', name: 'shop', folders: [{ path: '${SHOP}', label: '~/projects/shop', trusted: true }], vars: '', worktree: false, auto: true },
    { id: 'env-bbbbbbbbbbbb', name: 'Shop + API', folders: [{ path: '${SHOP}', label: '~/projects/shop', trusted: true }, { path: '${API}', label: '~/projects/api', trusted: true }], vars: 'API_URL=http://localhost:3000', worktree: true, auto: false }];
  window.__calls = []; const ev = {};
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', home: '/Users/ana' }), recent: async () => F.map((x) => ({ ...x })),
    envs: async () => JSON.parse(JSON.stringify(E)),
    envSave: async (o) => { window.__calls.push(['envSave', JSON.stringify(o)]); const view = { id: o.id || 'env-cccccccccccc', name: o.name, folders: o.folders.map((p) => ({ path: p, label: p.replace('/Users/ana', '~'), trusted: true })), vars: o.vars, worktree: o.worktree, auto: false }; E = o.id ? E.map((x) => (x.id === o.id ? view : x)) : [...E, view]; return view; },
    settings: async () => ({ worktreeLocation: '/Users/ana/worktrees', branchPrefix: 'ana/' }), setSettings: async (o) => { window.__calls.push(['setSettings', JSON.stringify(o)]); return o; }, archived: async () => ({ kept: false, removed: false }),
    ${opt.oldApp ? "" : `chatWorktree: async (id) => { window.__calls.push(['chatWorktree', id]); return id === 'local-old1' ? ${JSON.stringify(OLD_WT)} : null; },`}
    envDelete: async () => true, choose: async () => null, trust: async () => true, forget: async () => true,
    inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }),
    // (As the desktop app does: a worktree only when asked for one, or, with no word either way, when the chat was started in one.)
    start: async (o) => { window.__calls.push(['start', o.chat, o.folder, o.env || '', String(o.worktree)]); const wt = o.worktree === true || (typeof o.worktree !== 'boolean' && o.chat === 'local-old1'); return { ok: true, ...(wt ? { worktree: ${JSON.stringify(OLD_WT)} } : {}) }; },
    stop: async () => ({ ok: true }),
    call: async (o) => { window.__calls.push(['call', o.chat, o.method, o.path.split('?')[0]]); const l = ev[o.chat] = ev[o.chat] || [];
      if (o.path === '/turn') { l.length = 0; l.push({ type: 'user', text: o.body.text });
        if (o.chat === 'local-ai1') l.push({ type: 'worktree', name: 'fix-nav', branch: 'worktree-fix-nav', path: '${SHOP}/.coder/worktrees/fix-nav', originalCwd: '${SHOP}' });
        return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/state')) { if (!l.some((x) => x.type === 'done')) l.push({ type: 'done', text: 'Done here.' }); return { status: 200, body: { running: false, events: l.slice(0), next: l.length, result: { status: 'done', messages: [] } } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const chat = (id, title, turn = 1) => ({ id, name: "shop", repo: "", title, base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: SHOP, mode: "default", turn, at: Date.now(), status: "idle" });
const CHATS = { "local-new1": chat("local-new1", "", 0), "local-old1": chat("local-old1", "Old chat in a worktree"), "local-ai1": chat("local-ai1", "Fix the nav"), "local-plain1": chat("local-plain1", "Plain chat") };

async function site(browser, opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(bridge(opt));
  const errors = [], api = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      api.push([m, u.pathname, req.postData() || ""]);
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const one = /^\/api\/coder\/projects\/(local-[a-z0-9]+)(\/.*)?$/.exec(u.pathname);
      if (m === "POST" && u.pathname === "/api/coder/projects") return j({ ok: true, project: CHATS["local-new1"] });
      if (one && CHATS[one[1]]) {
        const c = CHATS[one[1]];
        if (m === "DELETE") return route.fulfill({ status: 500, contentType: "application/json", body: "{}" });
        if (m === "POST" && one[2] === "/local-save") return j({ ok: true, project: { ...c, turn: c.turn + 1 } });
        if (one[2] === "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
        if (!one[2]) return j({ project: c, events: [], messages: [], queue: [] });
        return j({});
      }
      const A = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/projects": { projects: ["local-old1", "local-ai1", "local-plain1"].map((id) => ({ id, title: CHATS[id].title, repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now() })) },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
      };
      return j(A[m + " " + u.pathname] || {});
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
  await p.click("#cdSideNew");
  await p.waitForSelector("#cdNlForm");
  await p.waitForSelector(".cd-local-conn:has-text('Connected')");
  return { ctx, p, errors, api };
}
const calls = (p) => p.evaluate(() => window.__calls);
const openChat = async (p, id) => { await p.click(".gf-item[data-chat='" + id + "']"); await p.waitForSelector("#cdIn"); };
const say = async (p, text) => { await p.fill("#cdIn", text); await p.press("#cdIn", "Enter"); await p.waitForSelector("text=Done here."); };

test("NW5 the new chat: no Worktree chip; the environment form: no Worktree box; a chat from an environment saved with Worktree on starts in the folder itself", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    assert.deepEqual(await p.$$eval(".cd-nl-left .cd-nl-chip span", (l) => l.map((x) => x.textContent)), ["This computer"]); // (no folder chip since 2026-12-11: ncnochip-1211)
    assert.equal(await p.$("#cdNlWt"), null);
    assert.equal(/worktree/i.test(await p.textContent(".cd-nl")), false);
    await shot(p, "after-newchat");
    // The environment that was saved with Worktree on: its form has no such box, and saving keeps what was stored.
    await p.click("#cdNlEnv");
    await p.hover("[data-nl-env='env-bbbbbbbbbbbb']");
    await p.click("[data-nl-envgear='env-bbbbbbbbbbbb']");
    await p.waitForSelector("#cdEnvDlg");
    assert.equal(await p.$("#cdEnvWt"), null);
    assert.equal(/worktree/i.test(await p.textContent("#cdEnvDlg")), false);
    await p.click("#cdEnvSave");
    await p.waitForSelector("#cdEnvDlg", { state: "detached" });
    assert.equal(JSON.parse((await calls(p)).find((c) => c[0] === "envSave")[1]).worktree, true, "the stored flag is passed back as it was, not deleted");
    // A new environment's form, for the picture.
    await p.click("#cdNlEnv"); await p.click("#cdNlNewEnv");
    await p.waitForSelector("#cdEnvDlg");
    assert.equal(await p.$("#cdEnvWt"), null);
    await p.fill("#cdEnvName", "Web app");
    await shot(p, "after-envform");
    await p.click("#cdEnvCancel");
    // Send from the environment saved with Worktree on.
    await p.click("#cdNlEnv"); await p.click("[data-nl-env='env-bbbbbbbbbbbb']");
    assert.equal(await p.textContent("#cdNlEnv span"), "Shop + API");
    assert.equal(await p.$("#cdNlWt"), null);
    await p.fill("#cdNlIn", "say hi");
    await p.press("#cdNlIn", "Enter");
    await p.waitForSelector("text=Done here.");
    assert.deepEqual((await calls(p)).find((c) => c[0] === "start"), ["start", "local-new1", SHOP, "env-bbbbbbbbbbbb", "false"], "no worktree asked for, said outright");
    assert.equal(await p.$(".cd-branch-wt"), null, "the chat is in the folder itself");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("NW6 Settings: no Worktrees section, and nothing of it is saved", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "settings" })));
    await p.waitForSelector("#cdSetAdv");
    assert.equal(await p.$("#cdSetWtLoc"), null); assert.equal(await p.$("#cdSetWtPre"), null);
    assert.equal(/Worktree|Branch prefix/.test(await p.textContent(".cd-settings")), false);
    await p.$eval("#cdSetAdv", (x) => x.scrollIntoView({ block: "end" }));
    await shot(p, "after-settings");
    assert.equal((await calls(p)).some((c) => c[0] === "setSettings"), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("NW7 the indicator stays: an older chat started in a worktree, and a chat whose AI entered one, show the branch and the worktree tag", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    // The older chat: the page says nothing about a worktree, the app starts it where it was.
    await openChat(p, "local-old1");
    await say(p, "carry on");
    assert.deepEqual((await calls(p)).find((c) => c[0] === "start"), ["start", "local-old1", SHOP, "", "undefined"]);
    await p.waitForSelector(".cd-branch-wt");
    assert.match(await p.textContent(".cd-branch-wt"), /worktree-local-old1worktree/);
    assert.match(await p.getAttribute(".cd-branch-wt", "data-tip"), /\/Users\/ana\/projects\/shop\/\.coder\/worktrees\/local-old1, on branch worktree-local-old1/);
    // The AI's own: its worktree event.
    await openChat(p, "local-ai1");
    await say(p, "fix the nav in a worktree");
    await p.waitForSelector(".cd-branch-wt");
    assert.match(await p.textContent(".cd-branch-wt"), /worktree-fix-navworktree/);
    assert.match(await p.getAttribute(".cd-branch-wt", "data-tip"), /Worktree fix-nav at \/Users\/ana\/projects\/shop\/\.coder\/worktrees\/fix-nav, on branch worktree-fix-nav/);
    await shot(p, "after-chat-in-worktree");
    // A plain chat: none.
    await openChat(p, "local-plain1");
    await say(p, "hi");
    assert.equal(await p.$(".cd-branch-wt"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("NW8 the remove window of a chat in a worktree says its copy at <path> on branch <name> stays on disk; a plain chat's is as before", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser);
    const ask = async (id) => { await p.hover(".gf-item[data-chat='" + id + "']"); await p.click(".gf-item[data-chat='" + id + "'] [data-rowmenu]"); await p.click(".gf-rowmenu [data-delete]"); await p.waitForSelector(".cd-sure-text"); return p.textContent(".cd-sure-text"); };
    // Not opened here: the desktop app says where its worktree is.
    assert.equal(await ask("local-old1"), "This can't be undone. The chat is removed. Your files in its folder on Ana’s MacBook stay as they are. This chat worked in a worktree: its copy at " + OLD_WT.path + " on branch " + OLD_WT.branch + " stays on disk.");
    await shot(p, "after-remove-window");
    await p.click(".cd-sure-no");
    assert.equal(await ask("local-plain1"), "This can't be undone. The chat is removed. Your files in its folder on Ana’s MacBook stay as they are.");
    await p.click(".cd-sure-no");
    // The open chat whose AI entered a worktree: the top bar's own.
    await openChat(p, "local-ai1");
    await say(p, "fix the nav in a worktree");
    assert.equal(await ask("local-ai1"), "This can't be undone. The chat is removed. Your files in its folder on Ana’s MacBook stay as they are. This chat worked in a worktree: its copy at " + SHOP + "/.coder/worktrees/fix-nav on branch worktree-fix-nav stays on disk.");
    await p.click(".cd-sure-no");
    assert.equal(api.some((c) => c[0] === "DELETE"), false, "Cancel removes nothing");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("NW9 an installed app from before this change (no chatWorktree call): the remove window opens with its old words", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { oldApp: true });
    await p.hover(".gf-item[data-chat='local-old1']"); await p.click(".gf-item[data-chat='local-old1'] [data-rowmenu]"); await p.click(".gf-rowmenu [data-delete]");
    await p.waitForSelector(".cd-sure-text");
    assert.equal(await p.textContent(".cd-sure-text"), "This can't be undone. The chat is removed. Your files in its folder on Ana’s MacBook stay as they are.");
    await p.click(".cd-sure-no");
    // Once its runner has started here, the page knows.
    await openChat(p, "local-old1");
    await say(p, "carry on");
    await p.hover(".gf-item[data-chat='local-old1']"); await p.click(".gf-item[data-chat='local-old1'] [data-rowmenu]"); await p.click(".gf-rowmenu [data-delete]");
    await p.waitForSelector(".cd-sure-text");
    assert.match(await p.textContent(".cd-sure-text"), /its copy at \/Users\/ana\/projects\/shop\/\.coder\/worktrees\/local-old1 on branch worktree-local-old1 stays on disk\.$/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
