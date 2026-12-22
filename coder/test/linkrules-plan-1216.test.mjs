// LINKED RULES ON THE MEMORY PAGE, AND AUTO'S CHECKER IN PLAN AS A SETTING (2026-12-16).
//   LR  Local chats follow links in ~/.coder/rules and a folder's .coder/rules (subrules-1216), as Claude Code's rules folders
//       "support symlinks", but the Memory page left linked rules out. Now the desktop app's reader (desktop/memory.js
//       instructions) follows them with the chats' rules: linked files and folders, a loop passed by, .md only, no hidden
//       names, 200 files, 10 deep. A rule reached through a link shows, but can't be edited or deleted from the page (the
//       desktop app never writes through a link; Claude Code's Edit and Write "refuse to write through a symlink" and point
//       at the target): "This rule is a link to another place on this computer; change it there." A folder's rule whose
//       link leads out of the folder is marked: chats don't load it (an outside import, which Coder has no approval for).
//   PC  Claude Code's useAutoModeDuringPlan ("Default: true"; "Scope: User, local, or managed. A false in any of these files
//       ... turns it off"; "a false in .claude/settings.json is ignored"; in /config as "Use auto mode during plan"; no
//       environment variable). Coder's internal CODER_USE_AUTO_MODE_DURING_PLAN couldn't be set by a local chat. Now:
//       useAutoModeDuringPlan: false in ~/.coder/settings.json or the folder's .coder/settings.local.json turns it off; the
//       folder's shared .coder/settings.json is ignored for it; and Settings has the switch ("Use Auto's checker in Plan").
// PC runs through the real local runner with a scripted model and checker and a stand-in sandbox (no AI call).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, existsSync, symlinkSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import path from "node:path";
import { createRequire } from "node:module";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import * as P from "../container/coder-perms.mjs";
import { planChecksSetting, planChecksOn } from "../container/coder-plan-file.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import * as R from "../src/coder-routes.mjs";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { makeMemory } = require("../desktop/memory.js");
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const SERVER = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const MEMFN = PAGE.slice(PAGE.indexOf("async function showMemory()"), PAGE.indexOf("// CONNECTORS (MCP), ONE LIST PER PERSON"));
const put = (f, t) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, t); };

// ── LR: LINKED RULES ON THE MEMORY PAGE ────────────────────────────────────────────────────────────────────────────────
function linkedHome() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "lr1216-")));
  const home = join(top, "home"), shared = join(top, "shared"), proj = join(top, "proj"), outside = join(top, "outside");
  const R0 = join(home, ".coder", "rules");
  put(join(R0, "plain.md"), "Plain rule.");
  put(join(shared, "team.md"), "Team rule.");
  put(join(shared, "deep", "api.md"), "---\npaths:\n  - \"src/api/**\"\n---\nReturn JSON errors.");
  put(join(shared, ".hidden.md"), "Hidden.");
  put(join(shared, "notes.txt"), "Not a rule.");
  symlinkSync(shared, join(R0, "shared"));
  symlinkSync(join(shared, "team.md"), join(R0, "one.md"));
  symlinkSync(R0, join(R0, "loop"));
  // (A folder: a rule linked inside it, one linked out of it, one plain, and CODER.md a link to another file in it.)
  put(join(proj, "docs", "style.md"), "Inside rule.");
  put(join(outside, "far.md"), "Outside rule.");
  put(join(proj, ".coder", "rules", "own.md"), "Own rule.");
  symlinkSync(join(proj, "docs", "style.md"), join(proj, ".coder", "rules", "in.md"));
  symlinkSync(join(outside, "far.md"), join(proj, ".coder", "rules", "out.md"));
  put(join(proj, "AGENTS.md"), "Shared instructions.");
  symlinkSync(join(proj, "AGENTS.md"), join(proj, "CODER.md"));
  return { top, home, shared, proj, outside, done: () => rmSync(top, { recursive: true, force: true }) };
}

test("LR1 the page lists the personal rules the chats read: through linked files and folders, a loop passed by, .md only, no hidden names", () => {
  const h = linkedHome();
  try {
    const chat = RUN.userInstructions(h.home);
    const page = makeMemory({ home: h.home, isTrusted: () => false }).instructions("");
    assert.deepEqual(Object.keys(page.rules).sort(), Object.keys(chat.rules).sort(), "the same rules as the chat");
    assert.deepEqual(Object.keys(page.rules).sort(), ["one.md", "plain.md", "shared/deep/api.md", "shared/team.md"]);
    assert.equal(page.rules["shared/team.md"], "Team rule.");
    // (Which ones are links, and where they lead; the plain one is not.)
    assert.deepEqual(Object.keys(page.links.rules).sort(), ["one.md", "shared/deep/api.md", "shared/team.md"]);
    assert.equal(page.links.rules["one.md"].to, join(h.shared, "team.md"));
    assert.equal(page.links.rules["shared/deep/api.md"].to, join(h.shared, "deep", "api.md"));
    assert.equal(page.links.rules["one.md"].out, undefined, "personal rules may lead anywhere");
  } finally { h.done(); }
});

test("LR2 a folder's rules: a link inside the folder is listed; one leading out is listed and marked out (chats don't load it)", async () => {
  const h = linkedHome();
  try {
    const page = makeMemory({ home: h.home, isTrusted: (f) => f === h.proj }).instructions(h.proj);
    assert.deepEqual(Object.keys(page.projectRules).sort(), ["in.md", "out.md", "own.md"]);
    assert.deepEqual(page.links.projectRules["in.md"], { to: join(h.proj, "docs", "style.md") });
    assert.deepEqual(page.links.projectRules["out.md"], { to: join(h.outside, "far.md"), out: true });
    assert.equal(page.links.projectRules["own.md"], undefined);
    assert.equal(page.project["CODER.md"], "Shared instructions.", "a CODER.md that is a link is listed too");
    assert.deepEqual(page.links.project["CODER.md"], { to: join(h.proj, "AGENTS.md") });
    // (The chat's own reader agrees: the inside link loads, the outside one does not.)
    const ins = await S.repoInstructions(h.proj, {});
    const all = JSON.stringify(ins);
    assert.match(all, /Inside rule\./);
    assert.doesNotMatch(all, /Outside rule\./);
  } finally { h.done(); }
});

test("LR3 the page's limits are the chats': 1,000 rule files, 10 folders deep", () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "lr3-")));
  try {
    const R0 = join(top, ".coder", "rules");
    for (let i = 0; i < 1005; i++) put(join(R0, "r" + String(i).padStart(4, "0") + ".md"), "x");
    let d = join(R0, "z"); for (let i = 0; i < 12; i++) { put(join(d, "deep" + i + ".md"), "y"); d = join(d, "z"); }
    const page = makeMemory({ home: top, isTrusted: () => false }).instructions("");
    const chat = RUN.userInstructions(top);
    assert.equal(Object.keys(page.rules).length, 1000);
    assert.deepEqual(Object.keys(page.rules).sort(), Object.keys(chat.rules).sort());
    rmSync(R0, { recursive: true, force: true });
    d = join(R0, "z"); for (let i = 0; i < 12; i++) { put(join(d, "deep" + i + ".md"), "y"); d = join(d, "z"); }
    const p2 = Object.keys(makeMemory({ home: top, isTrusted: () => false }).instructions("").rules), c2 = Object.keys(RUN.userInstructions(top).rules);
    assert.deepEqual(p2.sort(), c2.sort());
    assert.equal(p2.length, 10, "10 folders deep, as the chats");
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test("LR4 the safety stays: the desktop app never writes or deletes through a link, the file's or a folder's on the way", () => {
  const h = linkedHome();
  try {
    const m = makeMemory({ home: h.home, isTrusted: (f) => f === h.proj });
    assert.match(m.write({ where: "rule", name: "one.md", text: "x", base: "Team rule." }).why, /is a link/);
    assert.match(m.write({ where: "rule", name: "shared/team.md", text: "x", base: "Team rule." }).why, /folder on the way is a link/);
    assert.match(m.remove({ where: "rule", name: "one.md" }).why, /is a link/);
    assert.match(m.write({ folder: h.proj, where: "prule", name: "out.md", text: "x", base: "Outside rule." }).why, /is a link/);
    assert.match(m.write({ folder: h.proj, where: "project", name: "CODER.md", text: "x", base: "Shared instructions." }).why, /is a link/);
    assert.equal(readFileSync(join(h.shared, "team.md"), "utf8"), "Team rule.");
    assert.equal(readFileSync(join(h.outside, "far.md"), "utf8"), "Outside rule.");
    // (A plain one is still changed as before.)
    assert.deepEqual(m.write({ where: "rule", name: "plain.md", text: "Changed.", base: "Plain rule." }), { ok: true });
  } finally { h.done(); }
});

test("LR5 the page's code: a linked item is view only with its reason and where it leads; no Edit or Delete for it", () => {
  assert.match(MEMFN, /links: x\.links && typeof x\.links === 'object' \? x\.links : \{\}/);
  assert.match(MEMFN, /This links to a place outside this folder, so chats load it only while \\u201cTrust this folder\\u2019s settings\\u201d is on in Settings, Permissions\. Change it where it is\./);
  assert.match(MEMFN, /' is a link to another place on this computer; change it there\.'/);
  assert.match(MEMFN, /const startEdit = \(o\) => \{ const f = fileOf\(o\); if \(f\.link\) return;/);
  assert.match(MEMFN, /if \(!f\.del \|\| !editApi \|\| f\.raw === null \|\| f\.link\) return;/);
  assert.match(MEMFN, /if \(f\.link\) return '<div class="cd-mem-acts"><span class="cd-mem-bar-why" id="cdMemLinkWhy">'/);
  assert.match(MEMFN, /' · Links to <code>' \+ esc\(f\.link\.to\) \+ '<\/code>'/);
  assert.doesNotMatch(MEMFN, /Claude|Anthropic/);
});

// ── LR6: IN THE BROWSER, THE DESKTOP BRIDGE FAKED ──────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const SHOT = process.env.LINKRULES_SHOTS || "";
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', name: () => 'Ana', provider: () => 'google', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => true, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const SHOP = "/Users/ana/shop";
const INS = {
  ok: true, home: "/Users/ana", personal: "Be brief.",
  rules: { "tone.md": "Plain words.", "team/style.md": "Small buttons.", "team/api.md": "---\npaths:\n  - \"src/api/**\"\n---\nReturn JSON errors." },
  links: { rules: { "team/style.md": { to: "/Users/ana/team-rules/style.md" }, "team/api.md": { to: "/Users/ana/team-rules/api.md" } } },
};
const bridge = () => `(() => {
  window.__writes = [];
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }),
    recent: async () => [{ path: '${SHOP}', label: '${SHOP}', name: 'shop', trusted: true }],
    memory: async (o) => ({ ok: true, folder: o.folder, files: {} }),
    instructions: async (o) => (${JSON.stringify(INS)}),
    memWrite: async (o) => { window.__writes.push(o); return { ok: true }; }, memDelete: async (o) => { window.__writes.push(o); return { ok: true }; },
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }), call: async () => ({ status: 200, body: { ok: true } }) },
    scheduled: { list: async () => [], create: async () => ({ ok: true }), edit: async () => ({ ok: true }), setEnabled: async () => ({ ok: true }), remove: async () => ({ ok: true, chats: [] }), runNow: async () => ({ ok: true }), started: async () => true, failed: async () => true, ended: async () => true, ready: async () => true, onRun: () => () => {} } };
})();`;
async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block", colorScheme: "light" });
  await ctx.addInitScript(bridge());
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const API = { "GET /api/coder/github": { connected: false }, "GET /api/coder/projects": { projects: [] }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] }, "GET /api/coder/push": { configured: true, subs: [] } };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideMemory:not([disabled])", { timeout: 15000 });
  return { p, errors };
}

test("LR6 browser: a linked personal rule is listed, shows where it leads and why it can't be edited here; a plain one still edits", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.click("#cdSideMemory");
    await p.waitForSelector(".cd-memory [data-mem='rule:team/style.md']", { timeout: 15000 });
    assert.deepEqual(await p.$$eval(".cd-memory [data-mem^='rule:']", (xs) => xs.map((x) => x.getAttribute("data-mem"))), ["rule:team/api.md", "rule:team/style.md", "rule:tone.md"]);
    await p.click(".cd-memory [data-mem='rule:team/style.md']");
    await p.waitForSelector("#cdMemLinkWhy");
    assert.equal(await p.textContent("#cdMemLinkWhy"), "This rule is a link to another place on this computer; change it there.");
    assert.match(await p.textContent(".cd-mem-info"), /Saved in ~\/\.coder\/rules\/team\/style\.md on this computer · Links to \/Users\/ana\/team-rules\/style\.md/);
    assert.equal(await p.$eval(".cd-mem-acts .cd-mem-btn", (b) => b.disabled), true, "Edit is greyed out");
    assert.equal(await p.$("#cdMemEditBtn"), null);
    assert.equal(await p.$("#cdMemDel"), null, "no Delete for a link");
    assert.match(await p.textContent("#cdMemText"), /Small buttons\./);
    if (SHOT) await p.screenshot({ path: path.join(SHOT, "linkrules-1216.png") });
    // (A plain rule still has Edit and Delete.)
    await p.click(".cd-memory [data-mem='rule:tone.md']");
    await p.waitForSelector("#cdMemEditBtn");
    assert.ok(await p.$("#cdMemDel"));
    assert.equal(await p.$("#cdMemLinkWhy"), null);
    assert.deepEqual(await p.evaluate(() => window.__writes), []);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// ── PC: AUTO'S CHECKER IN PLAN, AS A SETTING ───────────────────────────────────────────────────────────────────────────
test("PC1 planChecksSetting: false in ~/.coder/settings.json or .coder/settings.local.json turns it off; the shared .coder/settings.json is ignored; true is the same as unset", () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "pc1-")));
  try {
    const home = join(top, "home"), folder = join(top, "proj");
    const at = () => planChecksSetting({ home, folder });
    assert.equal(at(), null, "nothing set: on (Claude Code's default is true)");
    put(join(folder, ".coder", "settings.json"), JSON.stringify({ useAutoModeDuringPlan: false }));
    assert.equal(at(), null, "a false in the folder's shared settings is ignored, as Claude Code's");
    put(join(home, ".coder", "settings.json"), JSON.stringify({ useAutoModeDuringPlan: true }));
    put(join(folder, ".coder", "settings.local.json"), JSON.stringify({ useAutoModeDuringPlan: false }));
    assert.equal(at(), false, "a false in the local file wins over a true in the user's: any false turns it off");
    put(join(folder, ".coder", "settings.local.json"), JSON.stringify({ useAutoModeDuringPlan: true }));
    assert.equal(at(), null);
    put(join(home, ".coder", "settings.json"), JSON.stringify({ useAutoModeDuringPlan: false }));
    assert.equal(at(), false, "the user's false: off, even with the local file's true");
    put(join(home, ".coder", "settings.json"), "{ not json");
    assert.equal(at(), null, "a broken file is skipped");
    put(join(home, ".coder", "settings.json"), JSON.stringify({ useAutoModeDuringPlan: "false" }));
    assert.equal(at(), null, "only a real false counts (the key is a Boolean)");
  } finally { rmSync(top, { recursive: true, force: true }); }
  assert.equal(planChecksOn({}), true);
  assert.equal(planChecksOn({ fileSays: null }), true);
  assert.equal(planChecksOn({ fileSays: false }), false);
  assert.equal(planChecksOn({ prefsOff: true }), false);
  assert.equal(planChecksOn({ varOff: true }), false);
});

test("PC2 the turn reads it: the owner's variable, the Settings switch and the files, in a local chat", () => {
  assert.match(SERVER, /checkerInPlan: planChecksOn\(\{ varOff: varOff\(rawVars\.CODER_USE_AUTO_MODE_DURING_PLAN\), prefsOff: !gloopy && PREFS\.planChecksOff === true, fileSays: LOCAL && !gloopy \? planChecksSetting\(\{ home: LOCAL\.home, folder: LOCAL\.folder \}\) : null \}\)/);
  assert.deepEqual(S.prefsIn({ planChecksOff: true }).planChecksOff, true);
  assert.equal(S.prefsIn({}).planChecksOff, undefined);
  assert.ok(RUN.ACCOUNT_PREFS.includes("planChecksOff"));
  assert.deepEqual(RUN.withAccount({ prefs: { planChecksOff: true } }).prefs, { planChecksOff: true });
});

test("PC3 the Settings switch: on by default (Claude Code's default true), saved as useAutoModeDuringPlan, and only an off reaches the computer", () => {
  assert.equal(R.prefsOf({}).useAutoModeDuringPlan, true);
  assert.equal(R.prefsOf({ useAutoModeDuringPlan: false }).useAutoModeDuringPlan, false);
  assert.equal(R.prefsChange({}, { useAutoModeDuringPlan: false }).prefs.useAutoModeDuringPlan, false);
  assert.match(R.prefsChange({}, { useAutoModeDuringPlan: "no" }).error, /on or off/);
  assert.equal(R.prefsChange({ useAutoModeDuringPlan: false }, { suggestOff: true }).prefs.useAutoModeDuringPlan, false, "kept when something else changes");
  assert.equal(R.machinePrefs({}).planChecksOff, undefined);
  assert.equal(R.machinePrefs({ useAutoModeDuringPlan: false }).planChecksOff, true);
  assert.ok(R.LOCAL_ACCOUNT_PREFS.includes("planChecksOff"));
  // (A sliding switch, never a tick box, with the reference app's /config words in Coder's own; no reference app names.)
  const row = PAGE.split("\n").find((l) => l.includes('id="cdSetPlanChecks"'));
  assert.ok(row);
  assert.match(row, /<input type="checkbox" class="cd-switch" role="switch" id="cdSetPlanChecks"' \+ \(prefs\.useAutoModeDuringPlan === false \? '' : ' checked'\)/);
  assert.match(row, /Use Auto\\u2019s checker in Plan/);
  assert.doesNotMatch(row, /Claude|Anthropic/);
  assert.match(PAGE, /\$\('cdSetPlanChecks'\)\.onchange = \(e\) => save\('useAutoModeDuringPlan', e\.currentTarget\.checked\);/);
});


const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const CHECKER = /safety checker of Coder's auto mode/;
const OUT_WHY = /needs approval\. The path is outside the working directories for this session|resolves through a symlink to/;

/** A stand-in engine that keeps the engine's contract; a command "inside" it runs with BOXED=1 (no real fence). */
function standIn(cfg0, { ok = true, tmp = "" } = {}) {
  const cfg = { enabled: true, failIfUnavailable: false, excludedCommands: [], fsDisabled: false, allowWrite: [], denyWrite: [], denyRead: [], allowRead: [], allowedDomains: [], deniedDomains: [], denyEnv: [], dirs: [], autoAllow: false, allowUnsandboxed: true, strictAllowlist: false, ignoreViolations: null, sources: {}, ignored: [], problems: [], ...cfg0 };
  const why = "bubblewrap (bwrap) is not installed";
  const box = {
    cfg, calls: [], onHost: null,
    status: () => ({ enabled: cfg.enabled, kind: ok ? "bwrap" : null, why: ok ? "" : why, cfg, tmp }),
    check: async () => ({ ok, kind: ok ? "bwrap" : "", why: ok ? "" : why, deps: [] }),
    async wrap(command, o = {}) {
      box.calls.push({ command, o });
      if (!cfg.enabled) return { sandboxed: false, why: "off" };
      if (!ok) return cfg.failIfUnavailable ? { refused: "required" } : { sandboxed: false, why: "unavailable", detail: why };
      if (o.outside === true) return { sandboxed: false, why: "outside" };
      return { sandboxed: true, kind: "bwrap", build: (cmd, e) => ({ file: "/bin/bash", args: ["-c", "export BOXED=1\n" + cmd], env: { ...(e || process.env) } }), after: async () => ({ violations: [] }) };
    },
    async selfTest() {},
    close() {},
  };
  return box;
}

async function computer(cfg, engine = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "pr1216-")));
  const home = join(top, "home"), proj = join(top, "proj"), far = join(top, "far"), tmp = join(top, "sbxtmp"), extra = join(top, "extra");
  for (const d of [join(home, ".coder"), proj, far, tmp, extra]) mkdirSync(d, { recursive: true });
  writeFileSync(join(proj, "a.txt"), "hello\n");
  const box = { queue: [], checker: 0, checkerSaw: [], verdict: '{"decision":"allow"}' };
  const send = async (req) => {
    const all = JSON.stringify(req.messages || []);
    if (CHECKER.test(all)) { box.checker++; box.checkerSaw.push(all); return say(box.verdict); }
    if (!(req.tools || []).length) return say("ok");
    return box.queue.shift() || say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: proj, send, home, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  const eng = standIn(typeof cfg === "function" ? cfg({ far, extra }) : cfg, { tmp, ...engine });
  S.setLocalSandbox(eng);
  let n = 0;
  const turn = async (mode, steps, { page = {}, answer = "no", env = null, extra = {} } = {}) => {
    const project = "local-pr" + (++n);
    box.queue = [...steps, say("Done.")]; box.checker = 0; box.checkerSaw = [];
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode, allowBypass: true, rules: { allow: [], toolsPage: { ...startingChoices(), ...page } }, ...(env ? { env } : {}), ...extra });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null; const answered = new Set();
    for (let k = 0; k < 1200 && !(st && st.result); k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !answered.has(pid)) { answered.add(pid); await r.call("POST", "/answer", { project, choice: answer, pid }); }
      await sleep(15);
    }
    assert.ok(st && st.result, "the turn ended");
    const ev = st.events || [];
    return { cards: ev.filter((e) => e.type === "permission").map((e) => String(e.why || "")), told: ev.filter((e) => e.type === "result").map((e) => String(e.output ?? e.text ?? "")).join("\n"), ran: ev.filter((e) => e.type === "bash" && !e.tool), checker: box.checker, checkerSaw: box.checkerSaw.join("\n") };
  };
  return { top, home, proj, far, tmp, extra, eng, box, turn, done: async () => { S.setLocalSandbox(null); try { await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); } };
}

const OUTSIDE_NOTE = /asks to run OUTSIDE the sandbox/;

test("PC4 runner: useAutoModeDuringPlan false in ~/.coder/settings.json turns Plan's checker off: the retry's card, no checker", async () => {
  const c = await computer({ autoAllow: false });
  try {
    writeFileSync(join(c.home, ".coder", "settings.json"), JSON.stringify({ useAutoModeDuringPlan: false }));
    const p = await c.turn("plan", [callTool("bash", { command: "ls a.txt", dangerouslyDisableSandbox: true })]);
    assert.deepEqual(p.cards, [P.RETRY_OUTSIDE_WHY]);
    assert.equal(p.checker, 0);
    assert.doesNotMatch(p.told, /^a\.txt$/m, "not run after No");
  } finally { await c.done(); }
});

test("PC5 runner: the folder's .coder/settings.local.json false turns it off; its shared .coder/settings.json false is ignored", async () => {
  const c = await computer({ autoAllow: false });
  try {
    mkdirSync(join(c.proj, ".coder"), { recursive: true });
    writeFileSync(join(c.proj, ".coder", "settings.json"), JSON.stringify({ useAutoModeDuringPlan: false }));
    const on = await c.turn("plan", [callTool("bash", { command: "ls a.txt", dangerouslyDisableSandbox: true })]);
    assert.equal(on.cards.length, 0, "shared file ignored: " + JSON.stringify(on.cards));
    assert.ok(on.checker >= 1, "the checker decided");
    writeFileSync(join(c.proj, ".coder", "settings.local.json"), JSON.stringify({ useAutoModeDuringPlan: false }));
    const off = await c.turn("plan", [callTool("bash", { command: "ls a.txt", dangerouslyDisableSandbox: true })]);
    assert.deepEqual(off.cards, [P.RETRY_OUTSIDE_WHY]);
    assert.equal(off.checker, 0);
  } finally { await c.done(); }
});

test("PC6 runner: the Settings switch off (the account's planChecksOff) turns it off; Auto is unchanged", async () => {
  const c = await computer({ autoAllow: false });
  try {
    const off = await c.turn("plan", [callTool("bash", { command: "ls a.txt", dangerouslyDisableSandbox: true })], { extra: { account: { prefs: { planChecksOff: true } } } });
    assert.deepEqual(off.cards, [P.RETRY_OUTSIDE_WHY]);
    assert.equal(off.checker, 0);
    const auto = await c.turn("auto", [callTool("bash", { command: "ls a.txt", dangerouslyDisableSandbox: true })], { extra: { account: { prefs: { planChecksOff: true } } } });
    assert.equal(auto.cards.length, 0, "Auto still has its checker: " + JSON.stringify(auto.cards));
  } finally { await c.done(); }
});
