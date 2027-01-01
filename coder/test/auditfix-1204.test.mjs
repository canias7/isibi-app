// THE AUDIT OF 2026-12-04 (docs/owner-notes.md): what it found in the local chat, fixed and tried here.
//   AX1-AX3  "Always allow": rules sent at the same moment are all kept by the server; each rule is a step of its own in the
//            turn; the page saves each as it shows, one request after the other, and a stopped turn keeps them.
//   AX4      the runner ends in the middle of a turn: the turn ends with what happened, its steps kept.
//   AX5-AX6  a scheduled run goes in the mode saved with its task; one that waits on a card nobody answers ends as "Needs your
//            answer" and the next task runs.
//   AX7      a worktree chat's memory is its project's, in the real runner.
//   AX8      /permissions opens the Permission rules page, /rename with no name opens the name box, the trust window says
//            what really applies, and the docs name the page where it is.
//   AX9      the deploy runs the browser tests.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";
import * as RUN from "../container/coder-local.mjs";
import { isAppPath } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const uid = "user-1234567890abcdef", INSTALL = "0123456789abcdef0123456789abcdef", me = { id: uid, email: "me@x.y" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── "ALWAYS ALLOW" ────────────────────────────────────────────────────────────────────────────────────────────────────────
// (Like R2: every read and write takes a little time, so two changes at the same moment overlap.)
const slowBucket = () => { const m = new Map(); return { m, async get(k) { await sleep(5); return m.has(k) ? { text: async () => m.get(k), body: m.get(k) } : null; }, async put(k, v) { await sleep(5); m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } }; };
const mkEnv = (bucket) => ({ CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket });
const coder = (env) => async (p, init = {}) => { const r = await R.handleCoder(new Request("https://gofarther.dev/api/coder/" + p, { ...init, headers: { "content-type": "application/json" } }), env, {}, { fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => me, container: () => ({ fetch: async () => { throw new Error("no machine"); } }), cloudPaused: true }); return { status: r.status, data: await r.json().catch(() => null) }; };
const post = (body) => ({ method: "POST", body: JSON.stringify(body) });

test("AX1 the server: rules sent at the same moment are all kept (three at once kept one), each kind, with a trust change and a removal among them", async () => {
  const bucket = slowBucket(), go = coder(mkEnv(bucket));
  await bucket.put("coder/" + uid + "/local-abc1/meta.json", JSON.stringify(L.localChatMeta("local-abc1", { folder: "/Users/ana/shop", computer: "Mac", computerId: INSTALL })));
  const three = ["Bash(npm test *)", "Bash(npm run build *)", "Bash(git status *)"];
  const rs = await Promise.all(three.map((rule) => go("permissions", post({ chat: "local-abc1", kind: "allow", add: rule }))));
  for (const r of rs) assert.equal(r.status, 200);
  // (Sent at the same moment, they reach the server in any order: what matters is that none is lost. The deploy's runner, 2026-12-05.)
  assert.deepEqual([...(await go("permissions?chat=local-abc1")).data.rules.allow].sort(), [...three].sort(), "all three are kept");
  // Every kind at once, with the trust box and a removal.
  await Promise.all([
    go("permissions", post({ chat: "local-abc1", kind: "ask", add: "Bash(git push *)" })),
    go("permissions", post({ chat: "local-abc1", kind: "deny", add: "Bash(rm -rf *)" })),
    go("permissions", post({ chat: "local-abc1", kind: "trust", on: true })),
    go("permissions", post({ chat: "local-abc1", kind: "allow", remove: "Bash(git status *)" })),
    go("permissions", post({ chat: "local-abc1", kind: "allow", add: "Bash(ls *)" })),
    go("permissions", post({ chat: "local-abc1", kind: "dirs", add: "/Users/ana/notes" })),
  ]);
  const got = (await go("permissions?chat=local-abc1")).data.rules;
  // (The order of the allow list follows the order the three first requests reached the server: only what is in it is checked.)
  assert.deepEqual({ ...got, allow: [...got.allow].sort() }, { allow: ["Bash(npm test *)", "Bash(npm run build *)", "Bash(ls *)"].sort(), ask: ["Bash(git push *)"], deny: ["Bash(rm -rf *)"], dirs: ["/Users/ana/notes"], trust: true });
  // Twenty at once.
  const many = Array.from({ length: 20 }, (_, i) => "Bash(tool" + i + " *)");
  await Promise.all(many.map((rule) => R.changeRules(bucket, uid, "ana/shop", "allow", [rule], { add: true })));
  assert.deepEqual([...(await R.rulesOf(bucket, uid, "ana/shop")).allow].sort(), [...many].sort());
  // A change that fails does not hold up the next one.
  const broken = { ...bucket, put: async () => { throw new Error("storage down"); } };
  await assert.rejects(R.changeRules(broken, uid, "ana/shop", "allow", ["Bash(x *)"]));
  await R.changeRules(bucket, uid, "ana/shop", "allow", ["Bash(after *)"]);
  assert.ok((await R.rulesOf(bucket, uid, "ana/shop")).allow.includes("Bash(after *)"));
});

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c" + Math.random().toString(36).slice(2, 9)) => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
function computer({ git = true } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "ax1204-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(home); mkdirSync(proj);
  const g = (...a) => { const r = spawnSync("git", a, { cwd: proj, encoding: "utf8", env: { ...process.env, HOME: home, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } }); assert.equal(r.status, 0, a.join(" ") + ": " + r.stderr); return r.stdout; };
  if (git) { g("init", "-q"); writeFileSync(join(proj, "a.txt"), "a\n"); g("add", "."); g("commit", "-q", "-m", "one"); }
  return { top, home, proj, done: () => rmSync(top, { recursive: true, force: true }) };
}
async function runner(c, steps, more = {}) {
  let i = 0;
  const send = async (req) => { if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) return say('{"decision":"allow"}'); const s = steps[Math.min(i++, steps.length - 1)]; return typeof s === "function" ? s() : s; };
  return RUN.makeLocalRunner({ folder: c.proj, send, home: c.home, login: { PATH: process.env.PATH }, env: { PATH: process.env.PATH, HOME: c.home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux", ...more });
}
const stateOf = async (r, project) => (await r.call("GET", "/state?project=" + project + "&since=0")).body;
async function until(r, project, f, tries = 600) { let st = null; for (let k = 0; k < tries; k++) { st = await stateOf(r, project); if (f(st)) return st; await sleep(25); } return st; }
const openCard = (st, n) => { const done = new Set((st.events || []).filter((e) => e.type === "permanswer").map((e) => e.pid)); const cards = (st.events || []).filter((e) => e.type === "permission" && e.pid); return cards.length > n && !done.has(cards[n].pid) ? cards[n] : null; };

test("AX2 the runner: each \"Always allow\" click is a rule step at once, while the turn still runs; a stopped turn has shown them all", async () => {
  const c = computer();
  try {
    const r = await runner(c, [callTool("bash", { command: "npm run build" }), callTool("bash", { command: "make ship" }), callTool("bash", { command: "python3 deploy.py" }), say("Done.")]);
    const project = "local-ax2";
    assert.equal((await r.call("POST", "/turn", { project, messages: [], rules: { allow: [] }, text: "go", mode: "default" })).status, 200);
    const rules = [];
    for (let n = 0; n < 2; n++) {
      const st = await until(r, project, (s) => s && openCard(s, n));
      const card = openCard(st, n);
      assert.ok(card, "card " + (n + 1) + " shows");
      assert.equal((await r.call("POST", "/answer", { project, pid: card.pid, choice: "always" })).status, 200);
      const after = await until(r, project, (s) => s && (s.events || []).filter((e) => e.type === "rule").length > n);
      rules.push(...after.events.filter((e) => e.type === "rule").slice(n).map((e) => e.rule));
      assert.ok(!after.result, "the turn is still running when rule " + (n + 1) + " shows");
    }
    assert.deepEqual(rules, ["Bash(npm run *)", "Bash(make ship *)"]);
    // The third card is never answered: the turn is stopped. Both rules were already told, each in its own step.
    const st3 = await until(r, project, (s) => s && openCard(s, 2));
    assert.ok(openCard(st3, 2), "the third card waits");
    await r.call("POST", "/stop", { project });
    assert.deepEqual((await stateOf(r, project)).events.filter((e) => e.type === "rule").map((e) => e.rule), rules);
  } finally { c.done(); }
});

// ── A WORKTREE CHAT'S MEMORY ──────────────────────────────────────────────────────────────────────────────────────────────
test("AX7 a chat in its own worktree keeps its memory with the project: the runner's Memory list is the project's, and what it saves is where every other chat looks", async () => {
  const c = computer();
  try {
    const key = RUN.projectKey(c.proj), projMem = join(c.home, ".coder", "projects", key, "memory");
    mkdirSync(projMem, { recursive: true }); writeFileSync(join(projMem, "MEMORY.md"), "- [Tests](tests.md)\n"); writeFileSync(join(projMem, "tests.md"), "Use npm test.\n");
    const r = await runner(c, [say("Hi.")], { worktree: true, chat: "local-ax7wt" });
    assert.ok(r.worktree && r.worktree.path !== c.proj, "it works in its own worktree: " + JSON.stringify(r.worktree));
    assert.equal(RUN.mainCheckout(r.worktree.path), c.proj);
    assert.equal(r.roots.memRoot, join(c.home, ".coder", "projects", key), "the project's lasting folder, not one named after the worktree");
    assert.equal(existsSync(join(c.home, ".coder", "projects", RUN.projectKey(r.worktree.path))), false, "no folder of the worktree's own");
    const list = (await r.call("GET", "/memory")).body;
    const auto = Object.fromEntries(list.files.filter((f) => /^auto:/.test(f.key) && f.exists).map((f) => [f.label, f.text]));
    assert.deepEqual(auto, { "MEMORY.md": "- [Tests](tests.md)\n", "tests.md": "Use npm test.\n" }, "the project's memories show in the worktree chat");
    assert.equal((await r.call("POST", "/memory", { key: "auto:tests.md", text: "Use npm test, with the fake payment key.\n" })).body.ok, true);
    assert.equal(readFileSync(join(projMem, "tests.md"), "utf8"), "Use npm test, with the fake payment key.\n", "saved in the project's memory folder");
    // (What Coder itself writes while it works goes to the same folder: a new topic file there.)
    writeFileSync(join(r.roots.memRoot, "memory", "deploy.md"), "Deploy with make ship.\n");
    // A chat in the project itself, and another worktree chat, see it.
    for (const more of [{}, { worktree: true, chat: "local-ax7w2" }]) {
      const r2 = await runner(c, [say("Hi.")], more);
      const l2 = (await r2.call("GET", "/memory")).body.files.filter((f) => /^auto:/.test(f.key) && f.exists).map((f) => f.label).sort();
      assert.deepEqual(l2, ["MEMORY.md", "deploy.md", "tests.md"], JSON.stringify(more));
    }
    // Coder is told the project's memory in the worktree chat's instructions.
    const sent = [];
    const r3 = await RUN.makeLocalRunner({ folder: c.proj, worktree: true, chat: "local-ax7w3", send: async (req) => { sent.push(JSON.stringify(req)); return say("Okay."); }, home: c.home, login: { PATH: process.env.PATH }, env: { PATH: process.env.PATH, HOME: c.home, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
    await r3.call("POST", "/turn", { project: "local-ax7w3", messages: [], rules: { allow: [] }, text: "hello", mode: "default" });
    await until(r3, "local-ax7w3", (s) => s && s.result);
    assert.match(sent[0], /tests\.md/, "the index of the project's memory is in what Coder is sent");
  } finally { c.done(); }
});

// ── THE PAGE, IN A BROWSER ────────────────────────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 120000 };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = INSTALL, FOLDER = "/Users/ana/shop";
const SHOTS = process.env.AUDITFIX_SHOTS || "";
const shot = async (p, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, "auditfix-" + name + ".png") }); } };
const chatOf = (id, more = {}) => ({ id, name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle", ...more });
/**
 * The desktop app's bridge. `runner`: the body of `async (o, p, W) => { … }` answering a call to the chat's runner (`p` its
 * path, `W` this window's test state: W.turns, the /turn bodies; W.looks, how many /state looks since the last /turn); it
 * returns nothing to get the plain answer. `sched`: extra members of `scheduled`. `grants`: what a folder's settings ask for.
 */
const bridge = ({ runner = "", sched = "", grants = null, tasks = [] } = {}) => `(() => {
  const W = window.__t = { turns: [], looks: 0, calls: [], sched: [], stops: [], starts: [], runFn: null };
  const answer = async (o, p, W) => { ${runner} };
  window.gofartherDesktop = {
    local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }),
      recent: async () => [{ path: '${FOLDER}', label: '~/shop', name: 'shop', trusted: true }, { path: '/Users/ana/blog', label: '~/blog', name: 'blog', trusted: false }],
      choose: async () => (window.__choose ? { path: window.__choose, label: window.__choose, name: window.__choose.split('/').pop(), trusted: false } : null), trust: async () => true, forget: async () => true,
      inspect: async () => ({ problem: '', grants: ${JSON.stringify(grants || { allow: [], dirs: [], mode: "", hooks: [], files: [], bad: [] })} }),
      signin: async () => ({ ok: true, computerId: '${CID}' }),
      start: async (o) => { W.starts.push(o.chat); return { ok: true }; }, stop: async (o) => { W.stops.push(o.chat); return { ok: true, stopped: true }; },
      call: async (o) => { const p = o.path.split('?')[0];
        // (The page's skills list ask, 2026-12-06, is not one of the chat's looks at its turn.)
        if (/[?&]skills=1/.test(o.path)) return { status: 200, body: { ok: true, skills: [] } };
        // (Nor the page's handing of the chat's title and messages to its runner, 2026-12-17, peerMetaGive.)
        if (/[?&]peermeta=1/.test(o.path)) return { status: 200, body: { ok: true, name: '', lines: 0 } };
        W.calls.push([o.method, p, o.chat]);
        if (p === '/turn') { W.turns.push({ chat: o.chat, ...o.body }); W.looks = 0; }
        if (p === '/state') W.looks++;
        const a = await answer(o, p, W);
        if (a) return a;
        if (p === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
        if (p === '/git/prstatus') return { status: 200, body: { ok: true, pr: null } };
        if (p === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
        if (p === '/state') return { status: 200, body: { running: false, events: [{ type: 'user', text: 'x' }, { type: 'done', text: 'All done here.' }], next: 2, result: { status: 'done', messages: [] } } };
        return { status: 200, body: { ok: true } }; } },
    scheduled: { list: async () => JSON.parse(JSON.stringify(${JSON.stringify(tasks)})), create: async () => ({ ok: true }), edit: async () => ({ ok: true }), setEnabled: async () => ({ ok: true }), remove: async () => ({ ok: true, chats: [] }), runNow: async () => ({ ok: true }),
      started: async (o) => { W.sched.push(['started', o]); return true; }, failed: async (o) => { W.sched.push(['failed', o]); return true; }, ended: async (o) => { W.sched.push(['ended', o]); return true; },
      ready: async () => true, onRun: (fn) => { W.runFn = fn; return () => {}; }, ${sched} } };
})();`;

async function site(browser, { bridgeOpts = {}, events = null, storage = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(bridge(bridgeOpts));
  if (storage) await ctx.addInitScript("try { for (const [k, v] of Object.entries(" + JSON.stringify(storage) + ")) localStorage.setItem(k, v); } catch (e) {}");
  const errors = [], asked = [], saved = [];
  // (The folder's rules on Coder's server, each change taking a moment: two at once would overlap.)
  const perms = { now: 0, most: 0, list: [] };
  let made = 0;
  const chats = new Map([["local-shop1", chatOf("local-shop1")]]), kept = new Map();
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      let body = null; try { body = JSON.parse(req.postData() || "null"); } catch { body = null; }
      asked.push([m, u.pathname + u.search, body]);
      const pm = /^\/api\/coder\/projects\/([^/]+)(?:\/(.*))?$/.exec(u.pathname);
      if (m === "POST" && u.pathname === "/api/coder/projects") { const id = "local-run" + (++made); chats.set(id, chatOf(id, { title: "", turn: 0, folder: (body && body.folder) || FOLDER })); return j({ ok: true, project: chats.get(id) }); }
      if (pm && chats.has(pm[1])) {
        const c = chats.get(pm[1]);
        if (pm[2] === "local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
        // (A scheduled run's chat is made and worked in the background since 2026-12-04, livefix-page-1204: what it saved is
        // kept here, so the chat shows it when it is opened from the sidebar.)
        if (pm[2] === "local-save") { saved.push({ chat: pm[1], ...body }); if (pm[1] !== "local-shop1" && body && Array.isArray(body.events)) kept.set(pm[1], (kept.get(pm[1]) || []).concat(body.events)); return j({ ok: true, project: { ...c, turn: c.turn + 1 } }); }
        if (!pm[2] && m === "GET") return j({ project: c, events: pm[1] === "local-shop1" ? events || [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Fixed the cart total." }] : kept.get(pm[1]) || [], messages: [], queue: [] });
        if (!pm[2] && m === "POST") { if (body && body.title) c.title = body.title; return j({ ok: true, project: c }); }
        return j({ ok: true });
      }
      if (u.pathname === "/api/coder/permissions") {
        if (m === "GET") return j({ ok: true, repo: "local-x/y", rules: { allow: perms.list.filter((x) => x[0] === "allow").map((x) => x[1]), ask: [], deny: [], dirs: [] }, notices: {} });
        perms.now++; perms.most = Math.max(perms.most, perms.now);
        await sleep(120);
        perms.list.push([body.kind, body.add, body.chat]); perms.now--;
        return j({ ok: true, repo: "local-x/y", rules: { allow: [], ask: [], deny: [], dirs: [] }, notices: {} });
      }
      const API = {
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { projects: [{ id: "local-shop1", title: "Fix the cart", repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: FOLDER, at: Date.now() }] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
        "GET /api/coder/schedules": { ok: true, triggers: [], trigger_max: 10 },
        "GET /api/coder/pages": { ok: true, pages: [], shared: [], types: [] },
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
  return { ctx, p, errors, asked, saved, perms };
}
const openChat = async (p) => { await p.waitForSelector("text=Fixed the cart total.", { timeout: 15000 }); await p.waitForSelector("#cdIn"); };
const send = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };
const T = (p, f) => p.evaluate(f);
const withBrowser = async (f) => { const browser = await chromium.launch(); try { await f(browser); } finally { await browser.close(); } };

test("AX3 browser: three \"Always allow\" clicks in one turn are saved as they show, one request after the other, before the turn ends; Stop keeps them; none is sent twice", skip, () => withBrowser(async (browser) => {
  // The runner: three rule steps, one more at each look, and the turn never ends by itself.
  const runner = `
    const RULES = ['Bash(npm test *)', 'Bash(npm run build *)', 'Bash(git status *)'];
    if (p === '/state') { const since = Number((o.path.split('since=')[1] || '0')); const all = [{ type: 'user', text: 'go' }, ...RULES.slice(0, Math.min(3, W.looks)).map((rule) => ({ type: 'rule', rule }))];
      if (W.end) return { status: 200, body: { running: false, events: all.slice(since), next: all.length, result: { status: 'done', messages: [], rulesAdded: [...RULES, 'Bash(from a helper *)'], rulesSaved: { ask: ['Bash(git push *)'], deny: [] } } } };
      return { status: 200, body: { running: true, events: all.slice(since), next: all.length } }; }`;
  const { p, errors, perms, saved } = await site(browser, { bridgeOpts: { runner } });
  await openChat(p);
  await send(p, "go");
  // While the turn still runs, all three reach the server.
  const end = Date.now() + 10000;
  while (perms.list.length < 3 && Date.now() < end) await sleep(50);
  assert.deepEqual(perms.list, [["allow", "Bash(npm test *)", "local-shop1"], ["allow", "Bash(npm run build *)", "local-shop1"], ["allow", "Bash(git status *)", "local-shop1"]], "each saved as its step showed, in order");
  assert.equal(perms.most, 1, "never two requests at the same moment");
  // (2026-12-13: a turn's first steps, your message among them, are saved at once, not after 3 seconds; so a turn has saves
  // before its last one. What is checked: the turn's last save, and everything saved for it.)
  assert.equal(saved.filter((s) => !s.partial).length, 0, "the turn has not ended yet");
  assert.ok(await p.$("#cdStop"), "it still runs");
  // Stop: the turn ends, and nothing is lost or sent again.
  await p.click("#cdStop");
  await p.waitForFunction(() => !document.querySelector("#cdStop"), null, { timeout: 10000 });
  await sleep(400);
  assert.equal(perms.list.length, 3, "a stopped turn keeps its rules, and none is sent twice");
  // A turn that ends by itself: its own rules are not sent again; a helper's rule and an Ask rule (no step of their own) are, in turn.
  await T(p, () => { window.__t.end = true; });
  await send(p, "again");
  const end2 = Date.now() + 10000;
  while (perms.list.length < 5 && Date.now() < end2) await sleep(50);
  await sleep(300);
  assert.deepEqual(perms.list.slice(3), [["allow", "Bash(from a helper *)", "local-shop1"], ["ask", "Bash(git push *)", "local-shop1"]]);
  assert.equal(perms.most, 1);
  assert.deepEqual(errors, []);
}));

test("AX4 browser: the runner ends in the middle of a turn: the turn ends, says what happened, keeps and saves the steps so far, and the next message starts it again", skip, () => withBrowser(async (browser) => {
  // Two looks with steps, then the desktop app's answer for a runner that is gone.
  const runner = `
    if (p === '/state' && !W.fixed) {
      if (W.looks === 1) return { status: 200, body: { running: true, events: [{ type: 'user', text: 'build it' }, { type: 'text', text: 'Looking at the cart code first.' }], next: 2 } };
      if (W.looks === 2) return { status: 200, body: { running: true, events: [], next: 2 } };
      return { status: 404, body: { error: 'Coder stopped on this computer (SIGKILL): JavaScript heap out of memory', notRunning: true } }; }`;
  const { p, errors, saved } = await site(browser, { bridgeOpts: { runner } });
  await openChat(p);
  await send(p, "build it");
  await p.waitForSelector(".cd-err", { timeout: 10000 });
  const said = await p.textContent(".cd-err");
  assert.match(said, /Coder stopped on this computer \(SIGKILL\): JavaScript heap out of memory\./, said);
  assert.match(said, /in the middle of this turn: the steps so far are kept\. Send a message to go on\./);
  await p.waitForFunction(() => !document.querySelector("#cdStop"), null, { timeout: 5000 });
  assert.match(await p.textContent("#cdLog"), /Looking at the cart code first\./, "the step it had made is still shown");
  const looks = await T(p, () => window.__t.looks);
  await sleep(1500);
  assert.equal(await T(p, () => window.__t.looks), looks, "the page stopped asking");
  // Saved on the server like any turn's steps.
  // (2026-12-13: a turn's first steps, your message among them, are saved at once, not after 3 seconds; so a turn has saves
  // before its last one. What is checked: the turn's last save, and everything saved for it.)
  assert.equal(saved.filter((s) => !s.partial).length, 1);
  const all4 = saved.flatMap((s) => s.events);
  assert.deepEqual(all4.map((e) => e.type), ["user", "text", "error"]);
  assert.match(all4[2].text, /JavaScript heap out of memory/);
  await shot(p, "runner-died");
  // The next message starts the runner again and goes through.
  await T(p, () => { window.__t.fixed = true; });
  const starts = await T(p, () => window.__t.starts.length);
  await send(p, "build it");
  await p.waitForSelector("text=All done here.", { timeout: 10000 });
  assert.ok(await T(p, () => window.__t.starts.length) > starts);
  assert.deepEqual(errors, []);
}));

test("AX4b browser: a runner with no reason, and Stop: Stop never shows the 'stopped on this computer' message", skip, () => withBrowser(async (browser) => {
  const runner = `
    if (p === '/state') { if (W.stops.length || W.gone) return { status: 404, body: { error: 'not running', notRunning: true } }; return { status: 200, body: { running: true, events: (W.mine = (W.mine || 0) + 1) === 1 ? [{ type: 'user', text: 'go' }] : [], next: 1 } }; }`;
  const { p, errors, saved } = await site(browser, { bridgeOpts: { runner } });
  await openChat(p);
  await send(p, "go");
  await p.waitForSelector("#cdStop");
  await sleep(900);
  await p.click("#cdStop");
  await p.waitForFunction(() => !document.querySelector("#cdStop"), null, { timeout: 10000 });
  await sleep(900);
  assert.equal(await p.$(".cd-err"), null, "Stop is not a crash");
  assert.match(await p.textContent("#cdLog"), /Stopped\./);
  assert.equal(saved.filter((s) => !s.partial).length, 1);
  // Gone with no reason at all.
  await T(p, () => { window.__t.stops.length = 0; });
  await send(p, "go");
  await p.waitForSelector("#cdStop");
  await T(p, () => { window.__t.gone = true; });
  await p.waitForSelector(".cd-err", { timeout: 10000 });
  assert.match(await p.textContent(".cd-err"), /^Coder stopped on this computer\. It was in the middle of this turn/);
  assert.deepEqual(errors, []);
}));

const fire = (p, run) => p.evaluate((r) => window.__t.runFn(r), run);
// (A scheduled run no longer takes the screen, livefix-page-1204: its chat is opened from the sidebar to look at it.)
const openRun = async (p, id, text) => { await p.waitForSelector(`.gf-item[data-chat="${id}"]`, { timeout: 15000 }); await p.click(`.gf-item[data-chat="${id}"]`); await p.waitForFunction(([i, t]) => { const s = window.CoderView._state; return !!(s.project && s.project.id === i && document.querySelector("#cdIn") && (!t || document.body.textContent.includes(t))); }, [id, text || ""], { timeout: 15000 }); };
const RUN1 = { name: "nightly-tests", prompt: "Run npm test and fix what fails.", folder: FOLDER, model: "", catchUp: false, via: "schedule" };

test("AX5 browser: a scheduled run's turn is sent in the mode saved with its task (it went as Manual), the pill names it, and it lasts for the chat's later turns", skip, () => withBrowser(async (browser) => {
  const { p, errors, saved } = await site(browser);
  await openChat(p);
  // (A turn's steps are saved when it ends, and the saved chat comes back to the page: wait for that before the next click.)
  const settled = async (n) => { const end = Date.now() + 10000; while (saved.length < n && Date.now() < end) await sleep(40); await sleep(250); };
  let runs = 0;
  const sentMode = async (mode, id) => {
    const n = await T(p, () => window.__t.turns.length);
    await fire(p, { ...RUN1, id, mode });
    await p.waitForFunction((k) => window.__t.turns.length > k && window.__t.sched.some((x) => x[0] === "ended"), n, { timeout: 15000 });
    await settled(saved.length);
    await openRun(p, "local-run" + (++runs), "All done here.");
    await T(p, () => { window.__t.sched.length = 0; });
    const t = await T(p, () => window.__t.turns.at(-1));
    assert.equal(t.text, RUN1.prompt);
    return t;
  };
  assert.equal((await sentMode("acceptEdits", "r1")).mode, "acceptEdits");
  assert.match(await p.textContent("#cdPlanSw"), /Accept edits/, "the pill names the mode the turn goes in");
  assert.match(await p.getAttribute("#cdPlanSw", "data-tip"), /scheduled task started this chat/);
  await shot(p, "scheduled-chat-mode");
  // A later message in the same chat keeps the task's mode; the Plan switch still works.
  await send(p, "and the lint too");
  await p.waitForFunction(() => window.__t.turns.length === 2);
  assert.equal(await T(p, () => window.__t.turns[1].mode), "acceptEdits");
  await p.waitForFunction(() => !document.querySelector("#cdStop"));
  await settled(saved.length + 1);
  const plan = async (want) => { if ((await p.getAttribute("#cdPlanSw", "data-cur").then((v) => String(v === "plan"))) !== String(want)) await p.evaluate(() => { const b = document.querySelector('#cdPlanSw'); const w = b.dataset.cur === 'plan' ? 'default' : 'plan'; b.click(); const r = document.querySelector('[data-mdd="cdPlanSw"][data-sw="' + w + '"]'); if (r) r.click(); }); await p.waitForFunction((w) => String(document.querySelector("#cdPlanSw").dataset.cur === "plan") === String(w), want); };
  await plan(true);
  await send(p, "plan the next step");
  await p.waitForFunction(() => window.__t.turns.length === 3);
  assert.equal(await T(p, () => window.__t.turns[2].mode), "plan");
  await p.waitForFunction(() => !document.querySelector("#cdStop"));
  await settled(saved.length + 1);
  // (Plan stays on for its chat after the turn, livefix-page-1204. The menu's other row is Manual, and picking Manual ends the
  // task's own mode for this chat: it is Manual, on the pill and in what is sent. Review round 2, RV13, 2026-12-22; before, it
  // went on in the task's mode.)
  await plan(true); await plan(false);
  assert.equal(await p.textContent("#cdPlanSw span"), "Manual", "Manual picked is Manual, not the task's mode");
  await send(p, "go on");
  await p.waitForFunction(() => window.__t.turns.length === 4);
  assert.equal(await T(p, () => window.__t.turns[3].mode), "default");
  await p.waitForFunction(() => !document.querySelector("#cdStop"));
  // Each mode of the task form.
  assert.equal((await sentMode("auto", "r2")).mode, "auto");
  assert.equal((await sentMode("plan", "r3")).mode, "plan");
  assert.equal((await sentMode("default", "r4")).mode, "default");
  // (Manual is back on the pill, the owner 2026-12-15: a Manual task's chat says Manual, not Auto, and stays in it.)
  assert.match(await p.textContent("#cdPlanSw"), /Manual/);
  // A task saved with the bypass mode earlier goes as Manual, and the pill says so (its Settings switch left on 2026-12-05).
  const b = await sentMode("bypassPermissions", "r5");
  assert.equal(b.mode, "default"); assert.equal("allowBypass" in b, false);
  assert.match(await p.textContent("#cdPlanSw"), /Manual/);
  // An ordinary local chat is as before: Manual.
  await p.click("text=Fix the cart"); await openChat(p);
  await send(p, "hello");
  await p.waitForFunction(() => window.__t.turns.at(-1).text === "hello");
  assert.equal(await T(p, () => window.__t.turns.at(-1).mode), "default");
  assert.deepEqual(errors, []);
}));

// (2026-12-05, the owner: the "Allow bypass permissions mode" switch is gone from Settings. This test held that a task ran in
// the bypass mode with the switch on; it now holds that the switch's old saved choice changes nothing.)
test("AX5b browser: a computer that had 'Allow bypass permissions mode' on runs an old bypass task in Manual all the same", skip, () => withBrowser(async (browser) => {
  const { p, errors } = await site(browser, { storage: { "coder.allowBypass": "1" } });
  await openChat(p);
  await fire(p, { ...RUN1, id: "r9", mode: "bypassPermissions" });
  await p.waitForFunction(() => window.__t.turns.length === 1, null, { timeout: 15000 });
  const t = await T(p, () => window.__t.turns[0]);
  assert.equal(t.mode, "default"); assert.equal("allowBypass" in t, false);
  await openRun(p, "local-run1");
  assert.match(await p.textContent("#cdPlanSw"), /Manual/);
  assert.doesNotMatch(await p.textContent("#cdPlanSw"), /Bypass/);
  assert.deepEqual(errors, []);
}));

test("AX5c browser: the Schedule page's own check (local-safe-1202-page.mjs fired an Accept edits run and looked only for the chat): the mode that was sent", skip, () => withBrowser(async (browser) => {
  const { site: schedSite } = await import("./local-safe-1202-page.mjs");
  const { p, errors } = await schedSite(browser);
  await p.evaluate(() => window.__fire({ id: "r1", name: "daily-code-review", prompt: "Only review today's commits.", folder: "/Users/ana/projects/shop", mode: "acceptEdits", model: "", catchUp: true, via: "schedule" }));
  await p.waitForFunction(() => window.__calls.some((c) => c[0] === "call" && c[1] === "/turn") && window.__sched.some((x) => x[0] === "started"), null, { timeout: 15000 });
  const turns = (await p.evaluate(() => window.__calls)).filter((c) => c[0] === "call" && c[1] === "/turn");
  assert.deepEqual(turns, [["call", "/turn", "acceptEdits", "Only review today's commits."]]);
  assert.deepEqual((await p.evaluate(() => window.__sched)).filter((x) => x[0] === "started" || x[0] === "failed").map((x) => x[0]), ["started"]);
  assert.deepEqual(errors, []);
}));

test("AX6 browser: a scheduled run that waits on a card nobody answers ends by itself: the chat says so, the History gets 'Needs your answer', and the next task runs", skip, () => withBrowser(async (browser) => {
  // The first run's chat (local-run1) asks before a command and waits; any other chat's turn ends at once.
  const runner = `
    if (p === '/state' && o.chat === 'local-run1' && !W.stops.includes('local-run1')) return { status: 200, body: { running: true, events: (W.mine = (W.mine || 0) + 1) === 1 ? [{ type: 'user', text: 'x' }, { type: 'bash', id: 's1', command: 'npm test' }, { type: 'permission', id: 's1', pid: 'p1', tool: 'bash', what: 'npm test', command: 'npm test', lines: ['npm test'] }] : [], next: 3 } };`;
  // (The card carries its command lines, as the runner's cards do: since 2026-12-09 a waiting step is shown by its card alone.)
  // (The card waits 6 seconds here, not 1.5: the test has to open the run's chat and see its card before the wait is over,
  // and on a slow machine 1.5 seconds had passed before the chat was on screen.)
  const { p, errors, saved } = await site(browser, { bridgeOpts: { runner, sched: "cardWaitMs: 6000, needs: async (o) => { W.sched.push(['needs', o]); return true; }" } });
  await openChat(p);
  await fire(p, { ...RUN1, id: "r1", mode: "default" });
  // (The run works in the background; its card is seen by opening its chat.)
  await openRun(p, "local-run1");
  await p.waitForFunction(() => /npm test/.test(document.body.textContent) && !!document.querySelector("#cdStop"), null, { timeout: 15000 });
  // The second task comes due while the first waits.
  const t0 = Date.now();
  await fire(p, { ...RUN1, id: "r2", name: "weekly-audit", prompt: "Check for outdated packages.", mode: "default" });
  await p.waitForFunction(() => window.__t.sched.some((x) => x[0] === "needs"), null, { timeout: 30000 });
  const sched = await T(p, () => window.__t.sched);
  const needs = sched.find((x) => x[0] === "needs")[1];
  assert.equal(needs.id, "r1"); assert.match(needs.why, /Bash command: npm test/);
  assert.equal(sched.some((x) => x[0] === "failed"), false);
  assert.deepEqual(await T(p, () => window.__t.stops), ["local-run1"], "the waiting run was stopped");
  // The second task's run starts, well inside its ten minutes.
  await p.waitForFunction(() => window.__t.turns.some((t) => t.text === "Check for outdated packages."), null, { timeout: 30000 });
  assert.ok(Date.now() - t0 < 60000);
  await p.waitForFunction(() => window.__t.sched.some((x) => x[0] === "ended" && x[1].chat === "local-run2"), null, { timeout: 10000 });
  const after = await T(p, () => window.__t.sched);
  assert.ok(after.some((x) => x[0] === "started" && x[1].id === "r2" && x[1].chat === "local-run2"));
  assert.equal(after.some((x) => x[0] === "failed"), false, "nothing failed with 'Another chat was still running'");
  // The first run's chat was saved with its steps and what happened.
  // (Everything saved for it, once its last save has come: its steps are saved as they come, so on a slow machine the first
  // save held only the message, and the test read that one before the save with what happened had arrived.)
  const mine = () => saved.filter((s) => s.chat === "local-run1").flatMap((s) => (Array.isArray(s.events) ? s.events : []));
  for (let i = 0; i < 300 && !mine().some((e) => /This scheduled run stopped/.test(e.text || "")); i++) await sleep(50);
  const s1 = { events: mine() };
  assert.ok(s1.events.length, "saved");
  assert.ok(s1.events.some((e) => e.type === "permission"), "its steps are kept");
  assert.match(s1.events.map((e) => e.text || "").join("\n"), /This scheduled run stopped: it needed your answer \(Bash command: npm test\) and waited 1 minute\. Send a message here to go on\./);
  assert.equal(s1.events.some((e) => e.type === "note" && e.text === "Stopped."), false);
  assert.deepEqual(errors, []);
}));

test("AX6b browser: an app built before 'Needs your answer' still frees the task (as failed, with the reason); a card answered in time is left alone; the History shows a waiting run's row", skip, () => withBrowser(async (browser) => {
  const runner = `
    if (p === '/answer') { W.answered = true; return { status: 200, body: { ok: true } }; }
    if (p === '/state' && o.chat === 'local-run1' && !W.stops.includes('local-run1')) {
      if (W.answered) return { status: 200, body: { running: false, events: [{ type: 'permanswer', pid: 'p1', choice: 'yes' }, { type: 'done', text: 'Tests pass.' }], next: 5, result: { status: 'done', messages: [] } } };
      return { status: 200, body: { running: true, events: (W.mine = (W.mine || 0) + 1) === 1 ? [{ type: 'user', text: 'x' }, { type: 'bash', id: 's1', command: 'npm test' }, { type: 'permission', id: 's1', pid: 'p1', tool: 'bash', what: 'npm test', command: 'npm test', lines: ['npm test'] }] : [], next: 3 } }; }`;
  const hist = [{ name: "nightly-tests", description: "Run the tests", prompt: RUN1.prompt, folder: FOLDER, schedule: { kind: "daily", time: "09:00" }, cron: "0 9 * * *", mode: "acceptEdits", model: "", enabled: true, createdAt: Date.now() - 86400000, nextRunAt: Date.now() + 3600000, running: false, file: "/Users/ana/.coder/scheduled-tasks/nightly-tests/SKILL.md", ended: "",
    history: [{ id: "h1", at: Date.now() - 3600000, status: "needs", why: "Needs your answer: Bash command: npm test", scheduledFor: Date.now() - 3600000, via: "schedule", chat: "local-old1" }, { id: "h0", at: Date.now() - 90000000, status: "started", scheduledFor: Date.now() - 90000000, via: "schedule", chat: "local-old0" }] }];
  // 1. Answered in time: the run goes on to its end.
  // (The card waits 6 seconds, not 2.5, so a slow machine still answers it in time; the look afterwards waits past that.)
  { const { p, errors } = await site(browser, { bridgeOpts: { runner, sched: "cardWaitMs: 6000, needs: async (o) => { W.sched.push(['needs', o]); return true; }", tasks: hist } });
    await openChat(p);
    await fire(p, { ...RUN1, id: "r1", mode: "default" });
    await openRun(p, "local-run1");
    await p.waitForSelector('[data-perm-pid="p1"][data-perm-choice="yes"]', { timeout: 15000 });
    await sleep(600);
    await p.click('[data-perm-pid="p1"][data-perm-choice="yes"]');
    await p.waitForSelector("text=Tests pass.", { timeout: 10000 });
    await sleep(6500);
    assert.equal((await T(p, () => window.__t.sched)).some((x) => x[0] === "needs" || x[0] === "failed"), false, "a card that was answered ends nothing");
    assert.deepEqual(await T(p, () => window.__t.stops), []);
    // The History row of an earlier run that waited.
    await p.click("#cdSideSchedule"); await p.click("#mtsNext"); await p.locator('[data-id="loc:nightly-tests"]').first().click(); await p.waitForSelector(".mts-open .mts-rec");
    const rows = await p.$$eval(".mts-rec > button", (xs) => xs.map((x) => x.textContent));
    assert.match(rows[0], /Bash command: npm test/); assert.match(rows[0], /Needs your answer/);
    assert.equal(await p.$eval(".mts-rec > button", (x) => x.dataset.chat), "local-old1", "it opens the run's chat");
    assert.doesNotMatch(rows[1], /Needs your answer/);
    await shot(p, "schedule-needs-answer");
    assert.deepEqual(errors, []); }
  // 2. An older app, with no `needs`: told through `failed`, so the task is freed there too.
  { const { p, errors } = await site(browser, { bridgeOpts: { runner, sched: "cardWaitMs: 1200" } });
    await openChat(p);
    await fire(p, { ...RUN1, id: "r1", mode: "default" });
    await p.waitForFunction(() => window.__t.sched.some((x) => x[0] === "failed"), null, { timeout: 20000 });
    const f = (await T(p, () => window.__t.sched)).find((x) => x[0] === "failed")[1];
    assert.equal(f.id, "r1"); assert.match(f.why, /^Needs your answer: Bash command: npm test/);
    assert.deepEqual(errors, []); }
}));

test("AX6c browser: a scheduled run that an app asked something, with nobody there, ends by itself too, and the task after it runs", skip, () => withBrowser(async (browser) => {
  const runner = `
    if (p === '/state' && o.chat === 'local-run1' && !W.stops.includes('local-run1')) return { status: 200, body: { running: true, events: (W.mine = (W.mine || 0) + 1) === 1 ? [{ type: 'user', text: 'x' }, { type: 'bash', id: 's1', tool: 'connector', command: 'Linear: Create issue' }, { type: 'elicit', pid: 'p1', connector: 'Linear', tool: 'Linear: Create issue', mode: 'form', message: 'Which project?', requestedSchema: { type: 'object', properties: { key: { type: 'string' } } } }] : [], next: 3 } };`;
  const { p, errors, saved } = await site(browser, { bridgeOpts: { runner, sched: "cardWaitMs: 1500, needs: async (o) => { W.sched.push(['needs', o]); return true; }" } });
  await openChat(p); await fire(p, { ...RUN1, id: "r1", mode: "default" }); await fire(p, { ...RUN1, id: "r2", name: "weekly-audit", prompt: "Check for outdated packages.", mode: "default" });
  await p.waitForFunction(() => window.__t.sched.some((x) => x[0] === "needs"), null, { timeout: 30000 });
  assert.deepEqual((await T(p, () => window.__t.sched)).find((x) => x[0] === "needs")[1], { id: "r1", why: "a question from Linear" });
  await p.waitForFunction(() => window.__t.turns.some((t) => t.text === "Check for outdated packages."), null, { timeout: 30000 });
  const mine = () => saved.filter((s) => s.chat === "local-run1").flatMap((s) => (Array.isArray(s.events) ? s.events : [])).map((e) => e.text || "").join("\n");
  for (let i = 0; i < 300 && !/This scheduled run stopped/.test(mine()); i++) await sleep(50);
  assert.match(mine(), /it needed your answer \(a question from Linear\) and waited 1 minute\. Send a message here to go on\.$/m); assert.deepEqual(errors, []);
}));

test("AX8 browser: /permissions opens the Permission rules page in a local chat (it did nothing); /rename with no name opens the name box, focused, with no error", skip, () => withBrowser(async (browser) => {
  const { p, errors, asked } = await site(browser);
  await openChat(p);
  for (const cmd of ["/permissions", "/allowed-tools"]) {
    await send(p, cmd);
    await p.waitForSelector(".cd-rules .cd-rules-add", { timeout: 5000 });
    assert.match(await p.textContent(".cd-rules"), /Permission rules/);
    assert.match(await p.textContent(".cd-rules"), /For shop on Ana’s MacBook/);
    assert.equal(await p.inputValue("#cdIn").catch(() => ""), "", "the box is emptied");
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => !document.querySelector(".cd-rules"));
  }
  assert.ok(asked.some(([m, u]) => m === "GET" && u === "/api/coder/permissions?chat=local-shop1"));
  assert.equal(await T(p, () => window.__t.turns.length), 0, "nothing was sent to Coder");
  await send(p, "/rename");
  await p.waitForSelector("#cdTitleIn", { timeout: 5000 });
  assert.equal(await p.evaluate(() => document.activeElement && document.activeElement.id), "cdTitleIn", "the name box has the cursor");
  assert.equal(await p.inputValue("#cdTitleIn"), "Fix the cart");
  await p.fill("#cdTitleIn", "Cart totals"); await p.press("#cdTitleIn", "Enter");
  await p.waitForFunction(() => !document.querySelector("#cdTitleIn"));
  assert.ok(asked.some(([m, u, b]) => m === "POST" && u === "/api/coder/projects/local-shop1" && b && b.title === "Cart totals"));
  assert.deepEqual(errors, [], "no \"root is not defined\"");
}));

test("AX8b browser: the 'Trust this folder?' window says what really applies: hooks once trusted, allow rules and extra folders only after the box on the Permission rules page", skip, () => withBrowser(async (browser) => {
  const grants = { allow: ["Bash(npm test *)"], dirs: ["/Users/ana/notes"], mode: "acceptEdits", hooks: ["PreToolUse: ./check.sh"], files: [".coder/settings.json"], bad: [] };
  const { p, errors } = await site(browser, { bridgeOpts: { grants } });
  await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm");
  await p.evaluate(() => { window.__choose = "/Users/ana/blog"; });
  await p.click("#cdNlOpenFolder");
  await p.waitForSelector("#cdTrustWrap .cd-trust-grants", { timeout: 10000 });
  const t = await p.textContent("#cdTrustWrap");
  assert.doesNotMatch(t, /also apply/);
  assert.match(t, /Its commands that start by themselves run once you trust the folder\./);
  assert.match(t, /What it allows without asking, and its extra folders, stay off until you turn on “Trust this folder’s settings” in Permissions\./);
  assert.match(t, /Bash\(npm test \*\)/); assert.match(t, /\/Users\/ana\/notes/); assert.match(t, /PreToolUse: \.\/check\.sh/);
  assert.match(t, /a chat here starts in Manual/);
  await shot(p, "trust-window");
  assert.deepEqual(errors, []);
}));

test("AX8c the words match: the box named in the trust window is the one on the Permission rules page; the runner holds a project's allow rules until it is ticked; the docs say where the page is", async () => {
  assert.ok(PAGE.includes("Trust this folder’s settings"), "the Permission rules page's box");
  assert.ok(PAGE.includes("turn on “Trust this folder’s settings” in Permissions"));
  assert.equal(PAGE.includes("also apply:</p>"), false);
  const docs = readFileSync(new URL("../public/docs.html", import.meta.url), "utf8"), txt = readFileSync(new URL("../container/coder-docs.txt", import.meta.url), "utf8");
  for (const d of [docs, txt]) { assert.equal(/In the mode menu/.test(d), false); assert.match(d, /(<b>)?Permissions(<\/b>)? in Settings \(or type <?(code>)?\/permissions[\s\S]{0,120}lists your rules at the bottom, under (<b>)?Rules/); /* (the Permissions page holds the rules since 2026-12-17) */ assert.match(d, /\/permissions/); }
  assert.equal(/Claude|Anthropic/.test(PAGE), false, "no vendor names on the page");
  // The real runner: a project's own allow rule is held back with the box off, and applies with it on.
  const run = async (trust) => {
    const c = computer();
    try {
      mkdirSync(join(c.proj, ".coder")); writeFileSync(join(c.proj, ".coder", "settings.json"), JSON.stringify({ permissions: { allow: ["Bash(npm run *)"] } }));
      const r = await runner(c, [callTool("bash", { command: "npm run build" }), say("Done.")]);
      const project = "local-ax8" + (trust ? "t" : "n");
      await r.call("POST", "/turn", { project, messages: [], rules: { allow: [], ...(trust ? { trust: true } : {}) }, text: "go", mode: "default" });
      const st = await until(r, project, (s) => s && (s.result || (s.events || []).some((e) => e.type === "permission")));
      const asked = st.events.some((e) => e.type === "permission");
      await r.call("POST", "/stop", { project });
      return { asked, ran: st.events.some((e) => e.type === "result") };
    } finally { c.done(); }
  };
  assert.deepEqual(await run(false), { asked: true, ran: false }, "box off: the project's allow rule does not apply");
  assert.deepEqual(await run(true), { asked: false, ran: true }, "box on: it does");
});

// ── THE DEPLOY RUNS THE BROWSER TESTS ─────────────────────────────────────────────────────────────────────────────────────
test("AX9 the deploy installs a browser and its test step may not skip the browser tests", async () => {
  const wf = readFileSync(new URL("../../.github/workflows/deploy-coder.yml", import.meta.url), "utf8");
  const steps = wf.split(/\n      - /);
  const at = (re) => steps.findIndex((s) => re.test(s.split("\n")[0]));
  const install = at(/browser/i), tests = at(/Run Coder's tests/);
  assert.ok(install > 0 && install < tests, "the browser is installed before the tests run");
  assert.match(steps[install], /npx playwright install --with-deps chromium/);
  assert.match(steps[install], /npm install --no-save[^\n]* playwright@\d+\.\d+\.\d+/, "the package the tests load, at a fixed version");
  assert.equal(/continue-on-error/.test(steps[install]), false, "a deploy without a browser stops");
  assert.match(wf, /uses: actions\/cache@v4[\s\S]{0,300}ms-playwright/, "the browser download is cached");
  assert.match(steps[tests], /CODER_TESTS_NEED_BROWSER=1/);
  // With that variable, a missing browser is a failure, not a quiet skip.
  if (process.env.CODER_TESTS_NEED_BROWSER === "1") {
    assert.ok(chromium, "playwright is not installed: every browser test would be skipped");
    const b = await chromium.launch(); await b.close();
  }
});
