// GITHUB AND CLOUD LEFTOVERS MADE LOCAL (owner, 2026-12-04: "go look and if there's anything like github or anything left
// that was for cloud, get rid of it and make it work for local"). What was built around a GitHub repository or a cloud machine
// now works for a folder on the person's computer:
//   1. Schedule: the page is the tasks on this computer (a folder, a time, a new local chat); the cloud form and its GitHub
//      Repository picker are gone; old cloud tasks are listed to read and delete; a local chat has no scheduling tools.
//   2. Memory: a folder's memories, read (and edited) on the computer by the desktop app; old repository memories still read.
//   3. Permission rules: a local chat's rules are its folder's; "Always allow" lasts.
//   4. Tools: the cloud-only rows are hidden.
//   5. Pages: a local chat can publish a page (its runner's call was refused), and its card opens.
//   6. A local chat's header shows its folder: no branch, no See changes.
//   7. Share, rename, archive and delete work with GitHub disconnected.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";
import { handleEnvApi, handleLocalEnv, LOCAL_ENV_REFUSED, ENV_PATH } from "../src/coder-envapi.mjs";
import { envCaller } from "../container/coder-servercall.mjs";
import { localVia, projectKey as runnerKey } from "../container/coder-local.mjs";
import { LOCAL_OFF_TOOLS, localSystem, CODER_TOOLS } from "../container/coder-agent.mjs";
import { CRON_TOOL_NAMES } from "../container/coder-schedule.mjs";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS, TOOL_ROWS } from "../container/coder-toolchoices.mjs";
import { isAppPath } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const WORKER = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
const uid = "user-1234567890abcdef";
const INSTALL = "0123456789abcdef0123456789abcdef";
const me = { id: uid, email: "me@x.y" };
const mkBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), body: m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
const mkEnv = (bucket, more = {}) => ({ CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket, ...more });
const deps = (user = me) => ({ authUser: async () => user, coderAllowed: R.coderAllowed });
async function registered(env) {
  const r = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Ana's MacBook" }) }), env, deps());
  return (await r.json()).credential;
}
const localChat = async (bucket, id = "local-abc1", folder = "/Users/ana/shop") => { await bucket.put("coder/" + uid + "/" + id + "/meta.json", JSON.stringify(L.localChatMeta(id, { folder, computer: "Ana's MacBook", computerId: INSTALL }))); return id; };
// The whole route handler, as the Worker calls it: signed in, GitHub NOT connected, cloud chats paused.
const coder = (env) => async (p, init = {}) => { const r = await R.handleCoder(new Request("https://gofarther.dev/api/coder/" + p, { ...init, headers: { "content-type": "application/json" } }), env, {}, { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => me, container: () => ({ fetch: async () => { throw new Error("no machine: Coder is local"); } }), cloudPaused: true }); return { status: r.status, data: await r.json().catch(() => null) }; };
const post = (body) => ({ method: "POST", body: JSON.stringify(body) });

// ── 5. PAGES ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("LE1 pages: a local chat's publish reaches Coder's server with the person's sign-in and the app's credential (it was refused as \"not a job's call\"), and the page is listed on /pages", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket);
  const cred = await registered(env), chat = await localChat(bucket);
  const via = localVia({ url: "https://gofarther.dev/api/coder/model", token: "t", proof: "p", desktop: cred, chat });
  assert.ok(via, "the runner's own way to Coder's server");
  // HOW IT BEHAVED: the same call, answered by the cloud job's handler, was refused.
  const old = envCaller(via, async (url, init) => handleEnvApi(new Request(url, init), env));
  assert.match((await old({ action: "artifact", op: "publish", html: "<title>Hi</title><h1>hi</h1>" })).error, /not a job's call/);
  // NOW: the runner's real caller (container/coder-servercall.mjs envCaller), through the Worker's handler for a local chat.
  let asked = "";
  const ask = envCaller(via, async (url, init) => { asked = new URL(url).pathname; return handleLocalEnv(new Request(url, init), env, deps()); });
  const r = await ask({ action: "artifact", op: "publish", html: "<title>Hi there</title><h1>hi</h1>", title: "Hi there" });
  assert.equal(asked, ENV_PATH);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  assert.ok(r.id, "the page's id");
  // Listed on the Pages page, and opened from there (the route a local chat's card uses).
  const go = coder(env);
  const list = await go("pages");
  assert.equal(list.status, 200);
  assert.deepEqual(list.data.pages.map((x) => x.title), ["Hi there"]);
  const open = await go("pages", post({ open: r.id }));
  assert.equal(open.status, 200); assert.ok(open.data.url, "a signed address to open it");
  // Published again from the same chat: a new version of the same page.
  const again = await ask({ action: "artifact", op: "publish", id: r.id, html: "<title>Hi there</title><h1>hi again</h1>", title: "Hi there" });
  assert.equal(again.ok, true); assert.equal(again.version, 2);
  // The card's Open in chat and Copy link ask for the page's own link on the same route.
  const link = await go("pages", post({ link: r.id }));
  assert.equal(link.status, 200); assert.match(link.data.link, /\/page\/[A-Za-z0-9]{22}$/);
});

test("LE2 pages: the local route is only the desktop app's, for a local chat of this account; GitHub and environment calls stay refused; the Worker routes by the app's header", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket);
  const cred = await registered(env), chat = await localChat(bucket);
  const req = (headers, body = { action: "artifact", op: "list" }) => new Request("https://gofarther.dev" + ENV_PATH, { method: "POST", headers: { authorization: "Bearer t", [L.DESKTOP_HEADER]: cred, "x-coder-local-chat": chat, "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  const st = async (r, user) => (await handleLocalEnv(r, env, deps(user))).status;
  assert.equal(await st(req({})), 200);
  assert.equal(await st(req({}), null), 401, "signed out");
  assert.equal(await st(req({}), { id: uid, email: "nope@x.y" }), 403, "not in CODER_USERS");
  assert.equal(await st(req({ origin: "https://gofarther.dev" })), 403, "a page, never");
  assert.equal(await st(req({ [L.DESKTOP_HEADER]: INSTALL + ".forged-forged-forged-forged" })), 403);
  await bucket.put("coder/" + uid + "/cloud-chat1/meta.json", JSON.stringify({ id: "cloud-chat1", repo: "a/b" }));
  assert.equal(await st(req({ "x-coder-local-chat": "cloud-chat1" })), 403, "a cloud chat");
  for (const action of LOCAL_ENV_REFUSED) assert.equal(await st(req({}, { action })), 400, action);
  for (const a of ["pull_request", "pr_read", "pr_update", "pr_review"]) assert.ok(LOCAL_ENV_REFUSED.includes(a), a);
  // (The cloud environment lookups are gone for every chat, 2026-12-05: refused as any action Coder's server does not have.)
  for (const action of ["get", "list", "check"]) assert.equal(await st(req({}, { action })), 400, action);
  assert.equal(await st(req({}, { action: "made-up" })), 400);
  assert.match(WORKER, /url\.pathname === ENV_PATH[\s\S]{0,400}request\.headers\.get\(DESKTOP_HEADER\) !== null \? await handleLocalEnv\(request, env, \{ authUser: \(r\) => authUser\(r, env\), coderAllowed, cloudPaused: true \}\) : await handleEnvApi\(request, env\)/);
  // The page: a local chat's page card opens from the owner's own pages (its chat route is a cloud chat's).
  assert.match(PAGE, /call\(own \|\| !S\.project \|\| S\.project\.where === 'local' \? '\/pages' : /);
});

// ── 3. PERMISSION RULES ───────────────────────────────────────────────────────────────────────────────────────────────────
test("LE3 permission rules for a local folder: kept by the chat's folder on its computer, shared by its chats, given to each local turn; a repository's rules as before", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket), go = coder(env);
  const a = await localChat(bucket, "local-abc1"), b = await localChat(bucket, "local-abc2"), other = await localChat(bucket, "local-oth1", "/Users/ana/blog");
  // HOW IT BEHAVED: the page sent the chat's empty repository.
  const was = await go("permissions?repo=");
  assert.equal(was.status, 400);
  assert.match(was.data.error, /Open a chat first/);
  // A rule added for the chat's folder.
  const add = await go("permissions", post({ chat: a, kind: "allow", add: "Bash(npm test *)" }));
  assert.equal(add.status, 200, JSON.stringify(add.data));
  assert.deepEqual(add.data.rules.allow, ["Bash(npm test *)"]);
  assert.match(add.data.repo, /^local-0123456789abcdef0123456789abcdef\/[0-9a-f]{32}$/);
  await go("permissions", post({ chat: a, kind: "deny", add: "Bash(rm -rf *)" }));
  // Another chat in the same folder reads them; a chat in another folder does not.
  assert.deepEqual((await go("permissions?chat=" + b)).data.rules.allow, ["Bash(npm test *)"]);
  assert.deepEqual((await go("permissions?chat=" + b)).data.rules.deny, ["Bash(rm -rf *)"]);
  assert.deepEqual((await go("permissions?chat=" + other)).data.rules.allow, []);
  // Each local turn is given them (local-setup), where it got an always-empty set before.
  const setup = await go("projects/" + b + "/local-setup");
  assert.equal(setup.status, 200);
  assert.deepEqual(setup.data.rules.allow, ["Bash(npm test *)"]); assert.deepEqual(setup.data.rules.deny, ["Bash(rm -rf *)"]);
  assert.deepEqual((await go("projects/" + other + "/local-setup")).data.rules.allow, []);
  // A working folder on the person's own computer: a Windows path too (only for a local folder's rules).
  const win = await go("permissions", post({ chat: a, kind: "dirs", add: "C:\\work\\notes" }));
  assert.equal(win.status, 200, JSON.stringify(win.data)); assert.deepEqual(win.data.rules.dirs, ["C:\\work\\notes"]);
  assert.deepEqual((await go("permissions?chat=" + a)).data.rules.dirs, ["C:\\work\\notes"]);
  assert.equal((await go("permissions", post({ chat: a, kind: "dirs", add: "C:\\work\\..\\x" }))).status, 400);
  assert.equal((await go("permissions", post({ repo: "ana/shop", kind: "dirs", add: "C:\\work\\notes" }))).status, 400, "not for a repository's");
  // Remove, trust, and refusals.
  assert.deepEqual((await go("permissions", post({ chat: a, kind: "allow", remove: "Bash(npm test *)" }))).data.rules.allow, []);
  assert.equal((await go("permissions", post({ chat: a, kind: "trust", on: true }))).data.rules.trust, true);
  assert.equal((await go("permissions?chat=local-none9")).status, 400, "no such chat");
  assert.equal((await go("permissions", post({ chat: "local-none9", kind: "allow", add: "Bash(ls)" }))).status, 400);
  // A repository's rules: unchanged.
  const repo = await go("permissions", post({ repo: "ana/shop", kind: "allow", add: "Bash(ls *)" }));
  assert.equal(repo.status, 200); assert.equal(repo.data.repo, "ana/shop");
  assert.deepEqual((await go("permissions?repo=ana%2Fshop")).data.rules.allow, ["Bash(ls *)"]);
  // Whose rules: the repository's, else the local folder's; nothing for a chat with neither.
  assert.equal(await R.rulesScope({ repo: "ana/shop", where: "local", folder: "/x", computerId: INSTALL }), "ana/shop");
  assert.equal(await R.rulesScope({ repo: "" }), "");
  assert.notEqual(await R.rulesScope({ where: "local", folder: "/x", computerId: INSTALL }), await R.rulesScope({ where: "local", folder: "/y", computerId: INSTALL }));
  assert.notEqual(await R.rulesScope({ where: "local", folder: "/x", computerId: INSTALL }), await R.rulesScope({ where: "local", folder: "/x", computerId: "f".repeat(32) }), "another computer's folder of the same path");
});

test("LE4 the page: Permission rules and \"Always allow\" use the local chat's folder", () => {
  assert.match(PAGE, /const who = isLocal \? \{ chat: S\.project\.id \} : \{ repo \};/);
  assert.match(PAGE, /call\('\/permissions\?' \+ \(isLocal \? 'chat=' \+ encodeURIComponent\(who\.chat\) : 'repo=' \+ encodeURIComponent\(repo\)\)\)/);
  // (Each rule is saved when its card is clicked, one request after the other: test/auditfix-1204.test.mjs AX1-AX3 send
  // three in one turn, on the server, in the real runner and in a browser. This test only read the page's text, 2026-12-04.)
  assert.match(PAGE, /if \(e && e\.type === 'rule' && typeof e\.rule === 'string'\) saveRuleOf\(run\.id, e\.rule\);/); // (saveRuleOf, 2026-12-15: sched-1215)
  assert.match(PAGE, /ruleChain = ruleChain\.then\(\(\) => call\('\/permissions', \{ method: 'POST', body: JSON\.stringify\(\{ chat, kind, add: rule \}\) \}\)\)/);
  assert.equal(/slice\(0, 20\)\) call\('\/permissions'/.test(PAGE), false, "no rule is sent beside another any more");
  assert.equal(PAGE.includes("permission rules are kept for each repository"), false);
  assert.equal(PAGE.includes("Your written rules for one repository"), false);
});

// ── 1. SCHEDULE ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test("LE5 schedule: a cloud task cannot start (cloud chats are paused), so the page no longer makes one: no cloud form, no Repository picker; a local chat has no scheduling tools", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket), go = coder(env);
  // HOW A SERVER TASK RUNS: it opens a new cloud chat, which is refused while cloud chats are paused.
  for (const body of [{ repo: "ana/shop" }, { noRepo: true, scheduled: true }]) { const r = await go("projects", post(body)); assert.equal(r.status, 503); assert.equal(r.data.error, R.CLOUD_PAUSED); }
  // The page: the cloud form is gone.
  for (const gone of ["cdScfRepo", "aria-label=\"Repository\"", "data-sc-manual", "data-sc-ask", "data-sc-fgo", "data-sc-run]", "data-sc-dup", "data-sc-edit", "data-sc-tog", "cdScNewMenu", "SC_ASK", "'local-schedule'"]) assert.equal(PAGE.includes(gone), false, gone);
  assert.match(PAGE, /function showSchedule\(\) \{ return DESKTOP_SCHED \? showLocalSchedule\(\) : showOldSchedule\(\); \}/);
  assert.match(PAGE, /They run only while the desktop app is open and your computer is awake/);
  assert.match(PAGE, /Scheduled tasks run on your own computer\. Open the desktop app to make one/);
  // The local form picks a folder on this computer.
  assert.match(PAGE, /<span class="cd-sc-flab">Folder<\/span>/);
  // /scheduled in a local chat opens the page.
  assert.match(PAGE, /if \(\/\^\\\/\(scheduled\|crons\|routines\)\$\/i\.test\(t\)\) \{ boxEmpty\(\); showSchedule\(\); return; \}/);
  // A local chat (since 2026-12-07, local-cron-1207): the session-scoped tools, kept and fired by the open app; never remote_trigger.
  assert.deepEqual([...CRON_TOOL_NAMES].sort(), ["cron_create", "cron_delete", "cron_list", "remote_trigger", "schedule_wakeup"]);
  for (const n of CRON_TOOL_NAMES) { assert.equal(LOCAL_OFF_TOOLS.includes(n), n === "remote_trigger", n); assert.ok(CODER_TOOLS.some((t) => t.function.name === n), "still a cloud chat's: " + n); }
  const sys = localSystem("You are Coder.", { platform: "darwin", folder: "/Users/ana/shop", git: true, shell: "/bin/zsh" });
  assert.match(sys, /SCHEDULING: cron_create, cron_list and cron_delete schedule prompts in THIS chat/);
  assert.match(sys, /only while the desktop app is open/);
  assert.match(sys, /Never say something was scheduled unless a tool said so\./);
});

// ── 4. TOOLS ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("LE6 tools page: the cloud-only rows (RemoteTrigger, Undo) are hidden, not removed; CronCreate, ScheduleWakeup, CronList and CronDelete are shown (local-cron-1207)", () => {
  for (const id of ["remotetrigger", "undo"]) { assert.equal(SHOWN_TOOL_ROWS.some((r) => r.id === id), false, id); assert.ok(TOOL_ROWS.some((r) => r.id === id && r.hidden === true), id); }
  for (const id of ["croncreate", "schedulewakeup"]) assert.ok(SHOWN_TOOL_ROWS.some((r) => r.id === id && r.def === "ask"), id + ": each run is a Grok call");
  for (const id of ["cronlist", "crondelete"]) assert.ok(SHOWN_TOOL_ROWS.some((r) => r.id === id && r.def === "allow"), id);
  assert.equal(SHOWN_TOOL_GROUPS.includes("Scheduling"), true);
  // (Bash is set by its command rows under "Bash commands" since 2026-12-15, so its tool row is not listed among the tools.)
  for (const id of ["read", "write", "artifact", "browser", "enterworktree"]) assert.ok(SHOWN_TOOL_ROWS.some((r) => r.id === id), id);
  // The GitHub card on Connectors (shown only while GitHub is connected) says what it is for now.
  // (The GitHub connector's text, 2026-12-11: "Used in GitHub workspaces.")
  assert.match(PAGE, /Used in GitHub workspaces\./);
});

// ── 7. SHARE, RENAME, ARCHIVE, DELETE ─────────────────────────────────────────────────────────────────────────────────────
test("LE7 with GitHub disconnected: a local chat is made, listed, renamed, shared, archived and deleted", async () => {
  const bucket = mkBucket(), env = mkEnv(bucket), go = coder(env);
  assert.notEqual(((await go("github")).data || {}).connected, true);
  const made = await go("projects", post({ where: "local", folder: "/Users/ana/shop", computer: "Ana's MacBook", computerId: INSTALL }));
  assert.equal(made.status, 200, JSON.stringify(made.data));
  const id = made.data.project.id;
  await go("projects/" + id + "/local-save", post({ events: [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Fixed." }], messages: [], title: "Fix the cart" }));
  assert.ok((await go("projects")).data.projects.some((x) => x.id === id && x.where === "local"));
  const ren = await go("projects/" + id, post({ title: "Cart fixes" }));
  assert.equal(ren.status, 200, JSON.stringify(ren.data)); assert.equal(ren.data.project.title, "Cart fixes");
  const sh = await go("projects/" + id + "/share", post({ visibility: "public" }));
  assert.equal(sh.status, 200, JSON.stringify(sh.data));
  const seen = await go("shared/" + id);
  assert.equal(seen.status, 200, JSON.stringify(seen.data));
  assert.equal(JSON.stringify(seen.data).includes("Fixed."), true, "the shared chat's steps");
  assert.equal((await go("projects/" + id + "/share", post({ visibility: "private" }))).status, 200);
  assert.notEqual((await go("shared/" + id)).status, 200);
  const arch = await go("projects/" + id + "/archive", post({ archived: true }));
  assert.equal(arch.status, 200, JSON.stringify(arch.data));
  assert.equal((await go("projects/" + id + "/archive", post({ archived: false }))).status, 200);
  const del = await go("projects/" + id, { method: "DELETE" });
  assert.equal(del.status, 200, JSON.stringify(del.data));
  assert.equal((await go("projects")).data.projects.some((x) => x.id === id), false);
  assert.equal(bucket.m.has("coder/" + uid + "/" + id + "/meta.json"), false);
});

// ── 2. MEMORY ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("LE8 memory: the desktop app reads and saves a trusted folder's memories on the computer, where a local chat keeps them", () => {
  const { makeMemory, memoryDir, projectKey } = require("../desktop/memory.js");
  const d = realpathSync(mkdtempSync(path.join(tmpdir(), "le8-"))), home = path.join(d, "home"), folder = path.join(d, "shop"), other = path.join(d, "blog");
  try {
    mkdirSync(home); mkdirSync(folder); mkdirSync(other);
    const m = makeMemory({ home, isTrusted: (f) => f === folder });
    // The same place the runner uses (container/coder-local.mjs projectKey, localDataRoots).
    assert.equal(projectKey(folder), runnerKey(folder));
    assert.equal(memoryDir(home, folder), path.join(home, ".coder", "projects", runnerKey(folder), "memory"));
    assert.deepEqual(m.list(folder), { ok: true, folder, dir: memoryDir(home, folder), files: {} });
    // What a local chat wrote there.
    const dir = memoryDir(home, folder); mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "MEMORY.md"), "- [Tests](tests.md) run with npm test\n");
    writeFileSync(path.join(dir, "tests.md"), "---\nname: Tests\ndescription: run with npm test\ntype: project\n---\nUse npm test.\n");
    writeFileSync(path.join(dir, "notes.txt"), "not a memory"); symlinkSync(path.join(d, "outside.md"), path.join(dir, "link.md"));
    const got = m.list(folder);
    assert.deepEqual(Object.keys(got.files), ["MEMORY.md", "tests.md"]);
    assert.match(got.files["tests.md"], /Use npm test\./);
    // Saved (edited on the Memory page).
    assert.deepEqual(m.save(folder, "tests.md", "---\nname: Tests\n---\nUse npm run test:all.\n"), { ok: true });
    assert.match(readFileSync(path.join(dir, "tests.md"), "utf8"), /test:all/);
    assert.deepEqual(m.save(folder, "new-one.md", "hello"), { ok: true });
    // Refused: a folder not trusted, a name outside the memory folder, a link, a file too long.
    assert.equal(m.list(other).ok, false); assert.equal(m.save(other, "a.md", "x").ok, false);
    for (const bad of ["../x.md", "a/b.md", "x.txt", ".hidden.md", ""]) assert.equal(m.save(folder, bad, "x").ok, false, bad);
    assert.equal(m.save(folder, "link.md", "x").ok, false);
    assert.equal(existsSync(path.join(d, "outside.md")), false);
    assert.equal(m.save(folder, "big.md", "x".repeat(200_001)).ok, false);
    assert.equal(m.list("relative/path").ok, false);
  } finally { rmSync(d, { recursive: true, force: true }); }
  // The app's wiring, and the file packed into it.
  const main = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8"), preload = readFileSync(new URL("../desktop/preload.js", import.meta.url), "utf8");
  assert.match(main, /ipcMain\.handle\("local:memory", allowed\(/); assert.match(main, /ipcMain\.handle\("local:memorySave", allowed\(/);
  assert.match(main, /makeMemory\(\{ home: os\.homedir\(\), isTrusted: \(f\) => fold\(\)\.isTrusted\(f\) \}\)/);
  assert.match(preload, /memory: \(o\) => ipcRenderer\.invoke\("local:memory"/); assert.match(preload, /memorySave: \(o\) => ipcRenderer\.invoke\("local:memorySave"/);
  assert.ok(JSON.parse(readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8")).build.files.includes("memory.js"));
});

// ── IN THE BROWSER ────────────────────────────────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = INSTALL, FOLDER = "/Users/ana/shop";
const SHOT = process.env.LOCAL3_SHOTS || "";
const shot = async (p, name) => { if (SHOT) await p.screenshot({ path: path.join(SHOT, "local3-" + name + ".png") }); };
const LOCAL = { id: "local-shop1", name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };
const MEM = { "MEMORY.md": "- [Tests](tests.md): run with npm test\n", "tests.md": "---\nname: How to run the tests\ndescription: npm test from the shop folder\ntype: project\n---\nRun npm test from the shop folder. The cart tests need the fake payment key.\n" };
// The desktop app's bridge, as preload.js gives it. `opts`: { sched: false } an app with no scheduler (never shipped so; a
// plain browser has no bridge at all); { memory: false } an app built before the Memory page's reader.
const bridge = ({ memory = true } = {}) => `(() => {
  window.__calls = []; window.__sched = []; window.__memSaved = [];
  const MEM = ${JSON.stringify(MEM)};
  const T = [{ name: 'daily-code-review', description: 'Review yesterday’s commits', prompt: 'Review yesterday’s commits and list anything risky.', folder: '${FOLDER}', schedule: { kind: 'weekdays', time: '09:00' }, cron: '0 9 * * 1-5', mode: 'default', model: '', enabled: true, createdAt: Date.now() - 86400000, nextRunAt: Date.now() + 3600000, running: false, file: '/Users/ana/.coder/scheduled-tasks/daily-code-review/SKILL.md', history: [] }];
  window.gofartherDesktop = {
    local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }),
      recent: async () => [{ path: '${FOLDER}', label: '~/shop', name: 'shop', trusted: true }, { path: '/Users/ana/blog', label: '~/blog', name: 'blog', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
      signin: async () => ({ ok: true, computerId: '${CID}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
      ${memory ? `memory: async (o) => { window.__calls.push(['memory', o.folder]); return o.folder === '${FOLDER}' ? { ok: true, folder: o.folder, dir: '/Users/ana/.coder/projects/-Users-ana-shop/memory', files: { ...MEM } } : { ok: true, folder: o.folder, dir: '', files: {} }; },
      memorySave: async (o) => { window.__memSaved.push(o); MEM[o.name] = o.text; return { ok: true }; },` : ""}
      call: async (o) => { const p = o.path.split('?')[0]; window.__calls.push(['call', o.method, p, o.body]);
        if (p === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
        if (p === '/git/prstatus') return { status: 200, body: { ok: true, pr: null } };
        if (p === '/memory' && o.method === 'POST') { window.__memSaved.push(o.body); return { status: 200, body: { ok: true } }; }
        if (p === '/memory') return { status: 200, body: { ok: true, files: [{ key: 'user', scope: 'User', label: '~/.coder/CODER.md', path: '/Users/ana/.coder/CODER.md', exists: false, text: '' }, { key: 'auto:MEMORY.md', scope: 'Auto memory', label: 'MEMORY.md', path: 'x', exists: true, text: MEM['MEMORY.md'] }, { key: 'auto:tests.md', scope: 'Auto memory', label: 'tests.md', path: 'x', exists: true, text: MEM['tests.md'] }] } };
        if (p === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
        return { status: 200, body: { ok: true } }; } },
    scheduled: { list: async () => JSON.parse(JSON.stringify(T)),
      create: async (o) => { window.__sched.push(['create', o]); const t = { ...T[0], ...o, history: [], enabled: true }; T.push(t); return { ok: true, task: t }; },
      edit: async () => ({ ok: true, task: T[0] }), setEnabled: async () => ({ ok: true }), remove: async () => ({ ok: true, chats: [] }), runNow: async (n) => { window.__sched.push(['run', n]); return { ok: true }; },
      started: async () => true, failed: async () => true, ended: async () => true, ready: async () => true, onRun: () => () => {} } };
})();`;
const OLD_TASK = { id: "trig_old1", name: "Nightly dependency check", cron_expression: "7 2 * * *", run_once_at: null, timezone: "America/New_York", schedule: "every day at 2:07 AM", has_schedule: true, prompt: "Check for outdated packages and open a pull request.", repo: "ana/shop", enabled: true, ended_reason: null, effort: "low", connectors: null, next_run_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date(Date.now() - 20 * 86400e3).toISOString(), hooks: [], runs: [{ at: Date.now() - 86400e3, result: "failed", via: "schedule" }], run_counts: { total: 1 }, last_run: { status: "FAILED" }, history_warning: "The last run didn't start: Cloud chats are paused." };

async function site(browser, { desk = true, memory = true, oldTasks = [OLD_TASK], events = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  if (desk) await ctx.addInitScript(bridge({ memory }));
  const errors = [], asked = [];
  let tasks = oldTasks.slice(), rules = { allow: ["Bash(npm test *)"], ask: [], deny: [], dirs: [] };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      let body = null; try { body = JSON.parse(req.postData() || "null"); } catch { body = null; }
      asked.push([m, u.pathname + u.search, body]);
      if (u.pathname.startsWith("/api/coder/github/")) return j({ error: "connect GitHub first", connect: true }, 409);
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules, mode: "default" });
      if (/^\/api\/coder\/projects\/local-shop1\/./.test(u.pathname)) return j({ error: "lives on", local: true }, 409);
      if (u.pathname === "/api/coder/schedules" && m === "POST") { if (body && body.remove) tasks = tasks.filter((t) => t.id !== body.trigger); return j({ ok: true, triggers: tasks, trigger_max: 10 }); }
      if (u.pathname === "/api/coder/schedules") return j({ ok: true, triggers: tasks, trigger_max: 10 });
      if (u.pathname === "/api/coder/schedules/all") return j({ ok: true, items: [] });
      if (u.pathname === "/api/coder/permissions") {
        if (m === "GET") return u.searchParams.get("chat") === "local-shop1" ? j({ ok: true, repo: "local-x/y", rules, notices: {} }) : j({ error: "Open a chat first: rules are kept for each folder." }, 400);
        if (!body || body.chat !== "local-shop1") return j({ error: "Open a chat first: rules are kept for each folder." }, 400);
        if (body.add && body.kind !== "trust") rules = { ...rules, [body.kind]: [...rules[body.kind], body.add] };
        return j({ ok: true, repo: "local-x/y", rules, notices: {} });
      }
      if (u.pathname === "/api/coder/memory") {
        if (u.searchParams.get("counts")) return j({ ok: true, counts: { "ana/old-site": 1 } });
        if (u.searchParams.get("repo") === "ana/old-site") return j({ personal: "", personalRules: {}, memoryFiles: { "deploys.md": "---\nname: Deploys\ndescription: how the old site deploys\ntype: project\n---\nDeploy with the button.\n" } });
        return j({ personal: "Use plain English.", personalRules: {}, memoryFiles: {} });
      }
      if (u.pathname === "/api/coder/pages" && m === "POST" && body && body.link) return j({ ok: true, link: "https://gofarther.test/page/abcdefghijklmnopqrstuv", title: "Hi there" });
      if (u.pathname === "/api/coder/pages" && m === "POST" && body && body.open) return j({ ok: true, url: "https://gofarther.test/blank-page", page: { id: body.open, title: "Hi there", version: 1 } });
      const API = {
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { projects: [{ id: "local-shop1", title: "Fix the cart", repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: FOLDER, at: Date.now() }, { id: "old-cloud1", title: "Old site", repo: "ana/old-site", at: Date.now() - 9e8 }] },
        "GET /api/coder/projects/local-shop1": { project: LOCAL, events: events || [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Fixed the cart total." }], messages: [], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
        "GET /api/coder/pages": { ok: true, pages: [], shared: [], types: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    if (u.pathname === "/blank-page" || u.pathname.startsWith("/page/")) return route.fulfill({ contentType: "text/html", body: "<h1>hi</h1>" });
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { ctx, p, errors, asked };
}
const openChat = async (p) => { await p.waitForSelector("text=Fixed the cart total.", { timeout: 15000 }); };

test("LE9 browser, desktop app: Schedule is the tasks on this computer (a folder, no repository), says when it runs, and lists old cloud tasks only to read and delete", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, asked } = await site(browser);
    await openChat(p);
    await p.click("#cdSideSchedule");
    await p.waitForSelector(".cd-lsc-box [data-lsc-pick]", { timeout: 10000 });
    assert.equal(new URL(p.url()).pathname, "/schedule");
    const head = await p.textContent(".cd-lsc-box .cd-sc-head");
    assert.match(head, /^Schedule/);
    assert.match(head, /They run only while the desktop app is open and your computer is awake/);
    assert.match(await p.textContent(".cd-lsc-box"), /daily-code-review/);
    assert.match(await p.textContent(".cd-lsc-box"), /Folder: \/Users\/ana\/shop/);
    await p.waitForSelector("#cdLscOld:not([hidden])", { timeout: 10000 });
    assert.match(await p.textContent("#cdLscOld"), /Old cloud tasks \(1\): they no longer run/);
    await shot(p, "schedule");
    // + New task: the form on this computer, with a Folder and no Repository; no menu offering a cloud task.
    await p.click("#cdLscNew");
    await p.waitForSelector("#cdLscFolder");
    const form = await p.textContent(".cd-sc-form");
    assert.match(form, /Folder/); assert.doesNotMatch(form, /Repository|Webhook|Cloud/); // (the "GitHub event" schedule is back, 2026-12-10)
    assert.equal(await p.inputValue("#cdLscFolder"), FOLDER, "it starts on the open chat's folder");
    assert.deepEqual(await p.$$eval("#cdLscFolder option", (os) => os.map((o) => o.value)), ["", FOLDER, "/Users/ana/blog"]);
    await p.fill("#cdLscName", "weekly-report"); await p.fill("#cdLscDesc", "Write the weekly report"); await p.fill("#cdLscPrompt", "Summarize this week’s commits.");
    await shot(p, "schedule-form");
    await p.click("[data-lsc-fgo]");
    await p.waitForFunction(() => window.__sched.some((x) => x[0] === "create"));
    const made = await p.evaluate(() => window.__sched.find((x) => x[0] === "create")[1]);
    assert.equal(made.folder, FOLDER); assert.equal(made.name, "weekly-report"); assert.equal(made.schedule.kind, "daily");
    assert.equal("repo" in made, false);
    assert.equal(asked.some(([m, u, b]) => m === "POST" && u.startsWith("/api/coder/schedules") && b && b.create), false, "no cloud task is made");
    // The old cloud tasks: read and delete only.
    await p.click("#cdLscOld");
    await p.waitForSelector("[data-sc-task]");
    const old = await p.textContent(".cd-schedule-box");
    assert.match(old, /Old cloud tasks/); assert.match(old, /cloud chats, which are paused, so they no longer run/); assert.match(old, /Nightly dependency check/); assert.match(old, /No longer runs/);
    for (const sel of ["#cdScNew", "[data-sc-run]", "[data-sc-edit]", "[data-sc-dup]", "[data-sc-tog]", "#cdScfRepo"]) assert.equal(await p.$(sel), null, sel);
    await shot(p, "schedule-old");
    await p.click("[data-sc-remove]"); await p.click(".cd-sure-yes, .cd-sure-row button:last-child");
    await p.waitForFunction(() => /No old cloud tasks\./.test(document.querySelector(".cd-schedule-box").textContent));
    assert.ok(asked.some(([m, u, b]) => m === "POST" && u === "/api/coder/schedules" && b && b.remove === true && b.trigger === "trig_old1"));
    // Back to the tasks on this computer; and /scheduled in the local chat opens the same page.
    await p.click("#cdLscOpen"); await p.waitForSelector(".cd-lsc-box [data-lsc-pick]");
    await p.click(".cd-page-back"); await openChat(p);
    await p.fill("#cdIn", "/scheduled"); await p.press("#cdIn", "Enter");
    await p.waitForSelector(".cd-lsc-box [data-lsc-pick]", { timeout: 10000 });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LE10 browser, no desktop app: Schedule says tasks run on your computer in the desktop app; nothing to make here", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { desk: false, oldTasks: [] });
    await p.click("#cdSideSchedule");
    await p.waitForFunction(() => /No old cloud tasks\./.test((document.querySelector(".cd-schedule-box") || {}).textContent || ""), null, { timeout: 10000 });
    const t = await p.textContent(".cd-schedule-box");
    assert.match(t, /Scheduled tasks run on your own computer\. Open the desktop app to make one/);
    assert.match(t, /while the app is open and the computer is awake/);
    for (const sel of ["#cdScNew", "#cdLscNew", ".cd-sc-form", "#cdScfRepo"]) assert.equal(await p.$(sel), null, sel);
    await shot(p, "schedule-browser");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// (2026-12-05, the owner: the Memory page is view only again. The Edit button of 2026-12-04 is gone; a folder's memory is
// changed from a chat, with /memory or by asking Coder. leftovers-1205.test.mjs holds the removal.)
test("LE11 browser: Memory lists and opens the chat folder's memories from the computer, view only; old repository memories still open", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await openChat(p);
    await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "memory" })));
    await p.waitForSelector(".cd-memory [data-tab=auto]");
    await p.click(".cd-memory [data-tab=auto]");
    await p.waitForSelector(".cd-memory [data-mem='mem:tests.md']");
    assert.match(await p.textContent("#cdMemRepo"), /Folder\s*shop/);
    const list = await p.textContent(".cd-mem-list");
    assert.match(list, /How to run the tests/); assert.match(list, /npm test from the shop folder/);
    await p.click(".cd-memory [data-mem='mem:tests.md']");
    assert.match(await p.textContent(".cd-mem-pane"), /How to run the tests[\s\S]*Saved in tests\.md on this computer[\s\S]*The cart tests need the fake payment key\./);
    await shot(p, "memory-folder");
    // View only: no Edit button, nothing to press or type in the open memory, nothing saved.
    assert.equal(await p.$("#cdMemEdit"), null);
    assert.equal(await p.$$eval(".cd-mem-pane button, .cd-mem-pane textarea, .cd-mem-pane input", (xs) => xs.length), 0);
    // The menu: folders on this computer, then what was saved by repository before.
    await p.click("#cdMemRepo");
    await p.waitForFunction(() => /Saved by repository/.test((document.querySelector(".cd-mem-menu") || {}).textContent || ""), null, { timeout: 10000 });
    const menu = await p.textContent(".cd-mem-menu");
    assert.match(menu, /On this computer[\s\S]*shop[\s\S]*2 memories[\s\S]*blog[\s\S]*No memories yet[\s\S]*Saved by repository[\s\S]*ana\/old-site[\s\S]*1 memory/);
    await shot(p, "memory-menu");
    await p.click(".cd-mem-menu [data-repo='ana/old-site']");
    await p.waitForSelector(".cd-memory [data-mem='mem:deploys.md']");
    assert.match(await p.textContent("#cdMemRepo"), /Repository\s*ana\/old-site/);
    await p.click(".cd-memory [data-mem='mem:deploys.md']");
    assert.match(await p.textContent(".cd-mem-pane"), /Deploy with the button\./);
    assert.equal(await p.$("#cdMemEdit"), null, "a repository's saved memories are read-only");
    assert.deepEqual(await p.evaluate(() => window.__memSaved), []);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LE12 browser: an app built before the Memory reader still shows the open chat's folder, through the chat's own runner", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { memory: false });
    await openChat(p);
    await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "memory" })));
    await p.waitForSelector(".cd-memory [data-tab=auto]");
    await p.click(".cd-memory [data-tab=auto]");
    await p.waitForSelector(".cd-memory [data-mem='mem:tests.md']");
    await p.click(".cd-memory [data-mem='mem:tests.md']");
    await p.waitForFunction(() => /The cart tests need the fake payment key\./.test(document.querySelector(".cd-mem-pane").textContent));
    assert.equal(await p.$("#cdMemEdit"), null, "view only (2026-12-05)");
    assert.deepEqual(await p.evaluate(() => window.__memSaved), []);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LE13 browser: Permission rules in a local chat are its folder's; the header shows the folder, with no branch and no See changes; a page card opens", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, asked } = await site(browser, { events: [{ type: "user", text: "Fix the cart" }, { type: "page", id: "pg1", title: "Hi there", version: 1, artifact: true }, { type: "done", text: "Fixed the cart total." }] });
    await openChat(p);
    // 6. The header.
    assert.equal(await p.$(".cd-head .cd-repo-bar"), null, "no folder in the top bar (2026-12-11)");
    assert.match(await p.textContent(".cd-picks #cdDirChip"), /shop/);
    for (const sel of ["#cdChanges", ".cd-head .cd-branch", ".cd-head .cd-pr"]) assert.equal(await p.$(sel), null, sel);
    // 5. The page's card opens (from the owner's pages, not the chat's cloud route).
    assert.match(await p.textContent(".cd-pagecard"), /Hi there/);
    await p.click("[data-page-winid=pg1]");
    await p.waitForFunction(() => !!document.querySelector("iframe[src='https://gofarther.test/page/abcdefghijklmnopqrstuv']"), null, { timeout: 10000 });
    assert.ok(asked.some(([m, u, b]) => m === "POST" && u === "/api/coder/pages" && b && b.link === "pg1"));
    assert.equal(asked.some(([, u]) => u.startsWith("/api/coder/projects/local-shop1/pages")), false);
    await shot(p, "page-card");
    await p.keyboard.press("Escape");
    // 3. Permission rules.
    await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "permissions" })));
    await p.waitForSelector(".cd-rules .cd-rules-add");
    const t = await p.textContent(".cd-rules");
    assert.match(t, /For shop on Ana’s MacBook, in all its chats/); assert.match(t, /Bash\(npm test \*\)/); assert.match(t, /Trust this folder’s settings/);
    assert.doesNotMatch(t, /which repository|repository’s settings/);
    assert.ok(asked.some(([m, u]) => m === "GET" && u === "/api/coder/permissions?chat=local-shop1"));
    await p.fill(".cd-rules-add input", "Bash(git status)"); await p.click(".cd-rules-add button[type=submit]");
    await p.waitForFunction(() => /Bash\(git status\)/.test(document.querySelector(".cd-rules [data-rules-card]") ? document.querySelector(".cd-rules").textContent : ""));
    const sent = asked.find(([m, u, b]) => m === "POST" && u === "/api/coder/permissions" && b && b.add === "Bash(git status)");
    assert.deepEqual(sent[2], { chat: "local-shop1", kind: "allow", add: "Bash(git status)" });
    await shot(p, "rules");
    await p.keyboard.press("Escape");
    // 4. Tools: no Scheduling group.
    await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "tools" })));
    await p.waitForTimeout(600);
    await shot(p, "tools");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
