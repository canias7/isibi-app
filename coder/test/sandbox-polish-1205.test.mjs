// FIVE THINGS FROM THE LIVE TEST OF THE SANDBOX AND THE "!" COMMANDS (2026-12-05), each with its real cause.
//
// 1. A STALE "Sandboxed" MARK. An older chat on a folder still said "Sandboxed" after the sandbox was turned off for that
//    folder in another chat, at launch and after switching chats. Two causes: what the page knew was kept per chat though
//    the setting is the folder's, and a chat with nothing known read the last `sandbox` step saved in its conversation
//    (how things were at its last message). Now: kept per folder (the folder the runner names in GET /sandbox), the chat's
//    runner is asked when the chat is opened, and a saved step is never read for the mark.
// 2. DENY ON "Run outside the sandbox?" ENDS THE TURN WITH NO WORDS. Not a fault of that card: it is the ordinary Bash card
//    with `outside` on it, and the owner's No without words on any Bash card ends the turn there (the reference's deny is
//    its interrupt; the owner, 2026-11-14: "do what claude code does"). Pinned here: the two endings are the same.
// 3. A DENIED SITE SAID TWICE. The runner keeps the refusal it was given on the card, and the engine reports the same
//    refused connection again in its own words ("Network: connection to … was blocked: …"); both went into the result.
//    Now the engine's line for a site already named is left out (sandboxResultLines), and the page does the same for a
//    result saved before that.
// 4. "Write a command after !" STAYED. It was an ordinary error line, which only the next turn cleared. Now it goes when
//    the box changes or is emptied, when the next message or command is sent, and when anything outside the box is clicked.
// 5. "!echo x" SHOWED AS "! echo x". The page and the runner both rebuilt the bubble as "! " + the command. Now what was
//    typed goes to the runner as `shown` and is what is shown (only when it is that very command).
//
// The runner's side through the real local runner with a made-up model (no paid call); the page in the browser with the
// desktop bridge stubbed. Every browser check waits on the live page (waitForFunction), never a fixed sleep or a handle.
//   POLISH_SHOTS=<folder>  also writes the owner's screenshots there (2x).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, existsSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import * as P from "../container/coder-perms.mjs";
import { shellTyped } from "../container/coder-agent.mjs";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";

const require = createRequire(import.meta.url);
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const DARK = readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");

// ── The words and the wiring ─────────────────────────────────────────────────────────────────────────────────────
test("PO1 each blocked site is said once in a command's result; a \"!\" command is shown as typed, and only when it is that command; the page's wiring; no vendor names", () => {
  // 3. The runner's own line for the site, and the engine's line for the same site: one line.
  const both = S.sandboxResultLines({ blocked: new Map([["example.org:443", "it is not on the allowed sites, and it was not allowed"]]), violations: ["Network: connection to example.org was blocked: it was not allowed when asked."] });
  assert.deepEqual(both, ["[sandbox] The connection to example.org:443 was blocked: it is not on the allowed sites, and it was not allowed."]);
  // Another site, and a file, are still said; the same line twice is said once.
  assert.deepEqual(S.sandboxResultLines({ blocked: new Map([["a.com:443", "no"]]), violations: ["Network: connection to b.com was blocked: it is in the sandbox's denied domains.", "deny file-write /x", "deny file-write /x", "Network: connection to A.com was blocked: it was not allowed when asked."] }),
    ["[sandbox] The connection to a.com:443 was blocked: no.", "[sandbox] Network: connection to b.com was blocked: it is in the sandbox's denied domains.", "[sandbox] deny file-write /x"]);
  assert.deepEqual(S.sandboxResultLines({ violations: ["Network: connection to c.com was blocked: it was not allowed when asked."] }), ["[sandbox] Network: connection to c.com was blocked: it was not allowed when asked."], "the engine's line alone is kept");
  // 5. As typed.
  assert.equal(shellTyped("!echo x", "echo x"), "!echo x");
  assert.equal(shellTyped("!   echo x  ", "echo x"), "!   echo x");
  assert.equal(shellTyped("! echo x", "echo x"), "! echo x");
  assert.equal(shellTyped(undefined, "echo x"), "! echo x", "nothing typed came with it: as before");
  assert.equal(shellTyped("!echo y", "echo x"), "! echo x", "never words that are not the command");
  assert.equal(shellTyped("please run echo x", "echo x"), "! echo x");
  // The page.
  assert.match(PAGE, /const sbxKey = \(chat\) => \{ const f = S\.sbxWhere && S\.sbxWhere\[chat\]; return f \? 'f:' \+ f : 'c:' \+ chat; \};/, "what is known is kept per folder");
  assert.match(PAGE, /return \(S\.sbxSeen && S\.sbxSeen\[sbxKey\(id\)\]\) \|\| null;/);
  const now = /function sbxNow\(\) \{[\s\S]*?\n  \}/.exec(PAGE)[0];
  assert.equal(/S\.events/.test(now), false, "the mark never reads a step saved in the conversation");
  assert.match(PAGE, /if \(!GLOOPY\) sbxOpen\(S\.project, false\)\.catch\(\(\) => \{\}\);/, "asked when a local chat is opened");
  assert.match(PAGE, /await localRunner\(p\);\n        c = await ask\(\);\n[^\n]*\n        sbxOpen\(p, false\)\.catch\(\(\) => \{\}\);/, "and again once the Changes card has started a runner that was not running; the mark starts none itself");
  assert.match(PAGE, /if \(localBang\(t\) === ''\) \{ S\.error = BANG_EMPTY; return draw\(\); \}/);
  assert.match(PAGE, /function boxEmpty\(\) \{[^\n]*bangHintGone\(\); \}/);
  assert.match(PAGE, /S\.draft = input\.value;[^\n]* grow\(input\); voiceOnInput\(\); bangHintGone\(\);/);
  assert.match(PAGE, /if \(bang\) \{ text = String\(text\)\.trim\(\); rememberShell\(bang\); \}/, "kept as typed");
  assert.equal(/(?<!n\.cloud \? )'! ' \+ (?:bang|localBang\(text\))/.test(PAGE), false, "a local \"!\" command is no longer rebuilt with a space");
  for (const [name, text] of [["coder.js", PAGE], ["coder.css", CSS], ["coder-dark.css", DARK]]) assert.equal(/Claude|Anthropic/.test(text), false, "no vendor names in " + name);
});

// ── The real runner, a made-up model ─────────────────────────────────────────────────────────────────────────────
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const ENV = { PATH: process.env.PATH, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" };
function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "po1205-")));
  const home = join(top, "home"), proj = join(top, "proj"), mem = join(top, "mem"), git = join(top, "git"), bg = join(top, "bg");
  for (const d of [join(home, ".coder"), proj, mem, git, bg]) mkdirSync(d, { recursive: true });
  return { top, home, proj, roots: { memRoot: mem, gitRoot: git, bgRoot: bg }, done: () => rmSync(top, { recursive: true, force: true }) };
}
/** A runner whose model gives `answer(req, n)`; with `cfg`, a stand-in sandbox engine that follows the engine's contract. */
async function runner(c, answer, cfg = null, engineSays = []) {
  const sent = [], script = { n: 0 };
  const r = await RUN.makeLocalRunner({ folder: c.proj, send: async (req) => { sent.push(req); return answer(req, ++script.n); }, home: c.home, login: {}, env: ENV, platform: "linux", ...c.roots });
  let box = null;
  if (cfg) {
    const full = { enabled: true, failIfUnavailable: false, excludedCommands: [], fsDisabled: false, allowWrite: [], denyWrite: [], denyRead: [], allowRead: [], allowedDomains: [], deniedDomains: [], denyEnv: [], dirs: [], autoAllow: false, allowUnsandboxed: true, strictAllowlist: false, ignoreViolations: null, sources: {}, ignored: [], problems: [], ...cfg };
    box = { cfg: full, calls: [], onHost: null,
      status: () => ({ enabled: full.enabled, kind: "bwrap", why: "", cfg: full }),
      check: async () => ({ ok: true, kind: "bwrap", why: "", deps: [] }),
      async wrap(command, o = {}) {
        box.calls.push({ command, o });
        if (!full.enabled) return { sandboxed: false, why: "off" };
        if (o.outside === true) return { sandboxed: false, why: "outside" };
        const m = /reach:([a-z0-9.-]+)/.exec(command);
        let asked = Promise.resolve("");
        return { sandboxed: true, kind: "bwrap",
          build: (cmd, e) => { if (m) asked = Promise.resolve().then(() => (typeof box.onHost === "function" ? box.onHost({ host: m[1], port: 443 }) : "deny")).catch(() => "deny"); return { file: "/bin/bash", args: ["-c", cmd], env: { ...(e || process.env), CODER_SANDBOX: "1" } }; },
          // (As the real engine: it reports the connection it refused, in its own words.)
          after: async () => { const a = await asked; return { violations: [...(m && a !== "allow" ? ["Network: connection to " + m[1] + " was blocked: it was not allowed when asked."] : []), ...engineSays] }; } };
      },
      async selfTest() {}, close() {} };
    S.setLocalSandbox(box);
  }
  return { r, sent, box, script };
}
async function turn(x, project, body, { answer = "yes", n = 800 } = {}) {
  x.script.n = 0;
  const t = await x.r.call("POST", "/turn", { project, text: "go", messages: [], mode: "default", rules: { allow: [] }, ...body });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  let st = null;
  const cards = [], seen = new Set();
  for (let k = 0; k < n && !(st && st.result); k++) {
    st = (await x.r.call("GET", "/state?project=" + project + "&since=0")).body;
    for (const e of (st && st.events) || []) if (e.type === "permission" && e.pid && !seen.has(e.pid)) { seen.add(e.pid); cards.push(e); await x.r.call("POST", "/answer", { project, pid: e.pid, choice: answer }); }
    await sleep(20);
  }
  return { st, cards, events: (st && st.events) || [] };
}
const page = (bash) => ({ allow: [], ask: [], deny: [], toolsPage: { bash } });
/** A turn's end as the page and the model see it: the steps after the message, the status, and how many times the model was asked. */
const ending = (a, x) => ({ steps: a.events.slice(a.events.findIndex((e) => e.type === "user") + 1).filter((e) => e.type !== "tokens").map((e) => e.type + (e.type === "result" ? ":" + e.output : e.type === "permanswer" ? ":" + e.choice : "")), status: a.st.result.status, asked: x.sent.length, lastTold: String((a.st.result.messages.filter((m) => m.role === "tool").pop() || {}).content || "").slice(0, 60) });

test("PO2 Deny on \"Run outside the sandbox?\" ends the turn exactly as Deny on an ordinary Bash card does: not run, the AI told, and no further request to the model", async () => {
  const c = computer();
  try {
    const one = (args) => (req, n) => (n === 1 ? callTool("bash", args) : say("Closing words."));
    // An ordinary Bash card (the Tools page on Ask), denied.
    let x = await runner(c, one({ command: "touch plain.txt" }), {});
    let a = await turn(x, "local-po2a", { rules: page("ask") }, { answer: "no" });
    assert.equal(a.cards.length, 1); assert.equal(a.cards[0].outside, undefined);
    const plain = ending(a, x);
    x.r.close();
    // The retry outside the sandbox, denied.
    x = await runner(c, one({ command: "touch plain.txt", dangerouslyDisableSandbox: true }), {});
    a = await turn(x, "local-po2b", { rules: page("ask") }, { answer: "no" });
    assert.equal(a.cards.length, 1); assert.equal(a.cards[0].outside, "retry");
    const retry = ending(a, x);
    x.r.close();
    assert.deepEqual(retry, plain, "the same ending");
    assert.deepEqual(plain.steps, ["bash", "permission", "permanswer:no", "result:Not run: you said no.", "interrupted"]); // ("interrupted" since 2026-12-14, denyrow-1214: the chat's row for a turn a No ended)
    assert.equal(plain.asked, 1, "the owner's No without words ends the turn there, as the reference's deny interrupts its turn: the model is not asked again");
    assert.equal(plain.status, "done");
    assert.match(plain.lastTold, /^The owner doesn't want to proceed with this tool use/, "the refusal is the call's result, kept for the next message");
    assert.equal(existsSync(join(c.proj, "plain.txt")), false);
  } finally { S.setLocalSandbox(null); c.done(); }
});

test("PO3 a site denied on its card is named once in the command's result, for the page and for the AI; what else the engine reports is still there", async () => {
  const c = computer();
  try {
    const x = await runner(c, (req, n) => (n === 1 ? callTool("bash", { command: "echo reach:example.org" }) : say("Done.")), {}, ["file-write denied: /etc/hosts"]);
    const a = await turn(x, "local-po3", { rules: page("allow") }, { answer: "no" });
    assert.equal(a.cards.filter((k) => k.tool === "sandbox_host").length, 1);
    const res = a.events.find((e) => e.type === "result");
    assert.deepEqual(res.violations, ["The connection to example.org:443 was blocked: it is not on the allowed sites, and it was not allowed.", "file-write denied: /etc/hosts"]);
    const told = x.sent[1].messages.filter((m) => m.role === "tool").map((m) => String(m.content)).join("\n");
    assert.equal((told.match(/was blocked/g) || []).length, 1, "the AI reads the refusal once too");
    assert.match(told, /\[sandbox\] The connection to example\.org:443 was blocked/);
    assert.match(told, /\[sandbox\] file-write denied: \/etc\/hosts/);
    x.r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

test("PO4 the runner shows a \"!\" command as it was typed, and answers GET /sandbox with the folder the setting is kept for", async () => {
  const c = computer();
  try {
    const x = await runner(c, () => say("It printed x."), {});
    const shownOf = async (project, body) => { const a = await turn(x, project, { text: "", ...body }); return a.events.filter((e) => e.type === "user").map((e) => [e.text, e.shell]); };
    assert.deepEqual(await shownOf("local-po4a", { shell: "echo x", shown: "!echo x" }), [["!echo x", true]]);
    assert.deepEqual(await shownOf("local-po4b", { shell: "echo x", shown: "! echo x" }), [["! echo x", true]]);
    assert.deepEqual(await shownOf("local-po4c", { shell: "echo x" }), [["! echo x", true]], "an older page sends no `shown`");
    assert.deepEqual(await shownOf("local-po4d", { shell: "echo x", shown: "!echo hello there" }), [["! echo x", true]]);
    const g = await x.r.call("GET", "/sandbox");
    assert.equal(g.status, 200);
    assert.equal(g.body.folder, c.proj, "the page keeps one mark for every chat of this folder by it");
    x.r.close();
  } finally { S.setLocalSandbox(null); c.done(); }
});

// ── In the browser ───────────────────────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.POLISH_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const SHOP = "/home/ana/live/shop4", BLOG = "/home/ana/live/blog";
// Three chats: an older one and a newer one on the same folder, and one on another folder.
const CHATS = {
  "local-old1": { title: "Run this exact command with the bash tool", folder: SHOP, name: "shop4" },
  "local-new1": { title: "Check the cart", folder: SHOP, name: "shop4" },
  "local-blog1": { title: "Write the first post", folder: BLOG, name: "blog" },
};
// (The older chat's saved conversation ends with the runner's `sandbox` step from when the sandbox was ON for the folder.)
const SAVED = {
  "local-old1": [{ at: 1000, type: "user", text: "Run this exact command with the bash tool" }, { at: 1001, type: "sandbox", on: true, kind: "bwrap", mode: "regular", strict: false, available: true, why: "", problems: [] }, { at: 1002, type: "bash", id: "b1", command: "echo hi", sandboxed: true, outside: "" }, { at: 1003, type: "result", id: "b1", code: 0, output: "hi" }, { at: 1004, type: "done", text: "It printed hi." }],
  "local-new1": [{ at: 2000, type: "user", text: "Check the cart" }, { at: 2001, type: "done", text: "The cart adds up." }],
  "local-blog1": [{ at: 3000, type: "user", text: "Write the first post" }, { at: 3001, type: "done", text: "Written." }],
};

/**
 * THE STUB DESKTOP APP. One runner per chat, none running until `start` (a call to one that is not answers notRunning, as
 * the app's). The sandbox setting is the FOLDER's (`window.__cfg[folder]`), read at each call, as the runner reads the
 * folder's settings file. `o.on`: the folders whose sandbox starts switched on. `o.noFolder`: the runners do not name
 * their folder (a runner from before 2026-12-05). `o.cantStart`: the sandbox is on but cannot start.
 * A turn: `shell` (the person's own command), "site" (a sandboxed command whose site is refused: both reports of it in the
 * result, as a result saved before the fix; it stays open until window.__go), anything else is answered at once.
 */
const bridge = (o) => `(() => { window.__calls = []; window.__starts = []; window.__answered = {}; window.__go = false; const O = ${JSON.stringify(o)};
  const FOLDER = ${JSON.stringify(Object.fromEntries(Object.entries(CHATS).map(([k, v]) => [k, v.folder])))};
  const base = () => ({ enabled: false, failIfUnavailable: false, excludedCommands: [], fsDisabled: false, allowWrite: [], denyWrite: [], denyRead: [], allowRead: [], allowedDomains: [], deniedDomains: [], denyEnv: [], dirs: [], autoAllow: false, allowUnsandboxed: true, strictAllowlist: false, ignoreViolations: {}, sources: {}, ignored: [], problems: [] });
  window.__cfg = {}; for (const f of new Set(Object.values(FOLDER))) window.__cfg[f] = Object.assign(base(), (O.on || []).includes(f) ? { enabled: true } : {});
  const check = O.cantStart ? { ok: false, kind: '', why: 'bubblewrap (bwrap) is not installed', deps: [] } : { ok: true, kind: 'bwrap', why: '', deps: [] };
  const running = new Set(), T = {};
  const view = (chat) => { const cfg = window.__cfg[FOLDER[chat]]; return Object.assign({ ok: true, status: { enabled: cfg.enabled, kind: check.kind || null, why: check.why, cfg }, check, cfg, sources: {}, problems: [], protected: [], platform: 'linux' }, O.noFolder ? {} : { folder: FOLDER[chat] }); };
  let n = 0;
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [], choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async (q) => { window.__starts.push(q.chat); running.add(q.chat); return { ok: true }; }, stop: async () => ({ ok: true }),
    call: async (q) => { const path = q.path.split('?')[0], chat = q.chat; window.__calls.push([q.method, path, q.body, chat]);
      if (!running.has(chat)) return { status: 404, body: { error: 'not running', notRunning: true } };
      const t = T[chat] = T[chat] || { ev: [], last: null, done: true, stage: 0 };
      const push = (...xs) => { for (const x of xs) t.ev.push(Object.assign({ at: Date.now() + (n++) }, x)); };
      if (path === '/sandbox' && q.method === 'GET') { setTimeout(() => { window.__answered[chat] = (window.__answered[chat] || 0) + 1; }, 0); return { status: 200, body: view(chat) }; }
      if (path === '/sandbox' && q.method === 'POST') { const cfg = window.__cfg[FOLDER[chat]], b = q.body || {}; for (const k of ['enabled', 'autoAllow', 'allowUnsandboxed']) if (typeof b[k] === 'boolean') cfg[k] = b[k]; return { status: 200, body: view(chat) }; }
      if (path === '/turn') { const cfg = window.__cfg[FOLDER[chat]]; t.last = q.body; t.done = false; t.stage = 0; t.ev = [];
        t.kind = typeof q.body.shell === 'string' && q.body.shell ? 'shell' : String(q.body.text || '').trim();
        push(t.kind === 'shell' ? { type: 'user', text: q.body.shown || '! ' + q.body.shell, shell: true } : { type: 'user', text: q.body.shown || q.body.text });
        if (cfg.enabled) push({ type: 'sandbox', on: true, kind: 'bwrap', mode: cfg.autoAllow ? 'auto' : 'regular', strict: cfg.allowUnsandboxed === false, available: check.ok !== false, why: check.why, problems: [] });
        return { status: 200, body: { ok: true } }; }
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/git/prstatus') return { status: 200, body: { ok: true, pr: null } };
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        if (!t.last) return { status: 200, body: { running: false, events: [], next: 0 } };
        if (!t.done) {
          if (t.kind === 'shell') { const sid = 'own' + n; push({ type: 'bash', id: sid, command: t.last.shell, verb: 'You ran', by: 'owner' }, { type: 'result', id: sid, code: 0, output: 'x' }, { type: 'done', text: 'It printed x.' }); t.done = true; }
          else if (t.kind === 'site') {
            if (t.stage === 0) { push({ type: 'bash', id: 'bs', command: 'curl -sS https://example.org', desc: 'Fetch example.org', sandboxed: true, outside: '' }, { type: 'result', id: 'bs', code: 56, output: 'curl: (56) CONNECT tunnel failed, response 403', violations: ['The connection to example.org:443 was blocked: it is not on the allowed sites, and it was not allowed.', 'Network: connection to example.org was blocked: it was not allowed when asked.', 'file-write denied: /etc/hosts', 'file-write denied: /etc/hosts'] }, { type: 'text', text: 'The site was refused.' }); t.stage = 1; }
            else if (window.__go) { push({ type: 'done', text: 'I did not reach example.org.' }); t.done = true; }
          } else { push({ type: 'done', text: 'Done here.' }); t.done = true; }
        }
        return { status: 200, body: Object.assign({ running: !t.done, started: 1, events: t.ev.slice(since), next: t.ev.length }, t.done ? { result: { status: 'done', messages: [...(t.last.messages || []), { role: 'user', content: t.last.text || '! ' + t.last.shell }, { role: 'assistant', content: 'ok' }] } } : {}) }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;

async function site(browser, o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(bridge(o));
  const errors = [];
  const metaOf = (id) => ({ id, name: CHATS[id].name, repo: "", title: CHATS[id].title, base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: CHATS[id].folder, mode: "default", turn: 2, at: Date.now(), status: "idle" });
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const pm = /^\/api\/coder\/projects\/(local-[a-z0-9]+)(\/.*)?$/.exec(u.pathname);
      if (pm && CHATS[pm[1]]) {
        const id = pm[1], rest = pm[2] || "";
        if (!rest && m === "GET") return j({ project: metaOf(id), events: SAVED[id], messages: [{ role: "user", content: "x" }, { role: "assistant", content: "y" }], queue: [] });
        if (m === "POST" && rest === "/local-save") return j({ ok: true, project: metaOf(id) });
        if (rest === "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
        return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      }
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: Object.keys(CHATS).map((id, i) => ({ id, title: CHATS[id].title, repo: "", where: "local", computer: "vm", computerId: CID, name: CHATS[id].name, at: Date.now() - i * 1000 })) },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  // (The page stands still for a screenshot: no caret, no moving parts; and nothing is waited for.)
  const shot = async (name) => { if (SHOTS) { await p.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }" }); await p.screenshot({ path: join(SHOTS, name + ".png") }); } };
  return { p, errors, shot, close: () => ctx.close() };
}
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 }).then((h) => h.jsonValue());
const send = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };
/**
 * Opens a chat and waits until its runner has answered how the folder's sandbox is set (the answer after this click, not
 * an earlier one) and the page shows that chat. -> whether the "Sandboxed" mark is there, read in the same look.
 */
async function open(p, id) {
  const before = await p.evaluate((c) => window.__answered[c] || 0, id);
  await p.click('.gf-item[data-chat="' + id + '"]');
  const title = CHATS[id].title;
  await p.waitForFunction(([c, n, t]) => (window.__answered[c] || 0) > n && !!document.querySelector("#cdIn") && document.querySelector(".cd-thread").textContent.includes(t), [id, before, title], { timeout: 15000 });
  return markIs(p);
}
const markIs = (p) => p.evaluate(() => { const c = document.querySelector("#cdSbxChip"); return c ? c.textContent : ""; });
/** Waits for the mark to be there (true) or gone (false), on the live page. */
const mark = (p, on) => p.waitForFunction((want) => !!document.querySelector("#cdSbxChip") === want && !!document.querySelector("#cdIn"), on, { timeout: 15000 });
const openPanel = async (p) => { await send(p, "/sandbox"); await p.waitForFunction(() => !!document.querySelector('.cd-sbx input[name="cdSbxMode"]')); };
const pick = async (p, mode, said) => { await p.check('.cd-sbx input[name="cdSbxMode"][value="' + mode + '"]'); await p.waitForFunction((w) => (document.querySelector(".cd-sbx-saved") || {}).textContent === "Saved: " + w, said); };
const closePanel = async (p) => { await p.click(".cd-sbx .cd-mcp-x"); await p.waitForFunction(() => !document.querySelector(".cd-sbx-wrap")); };
const sbxCalls = (p, chat) => p.evaluate((c) => window.__calls.filter((x) => x[1] === "/sandbox" && x[3] === c).map((x) => x[0]), chat);

test("PO5 the Sandboxed mark is the folder's setting as it is now: an older chat whose saved steps say \"on\" shows no mark when the folder is off; a change in one chat shows in every chat of the folder; another folder is untouched", skip, async () => {
  const browser = await chromium.launch();
  try {
    // The folder's sandbox is OFF; the older chat's saved conversation still holds the step from when it was on.
    const { p, errors, shot } = await site(browser);
    assert.equal(await open(p, "local-old1"), "", "no mark from the saved step: the folder is off now");
    assert.deepEqual(await p.evaluate(() => [...new Set(window.__starts)]), ["local-old1"], "its runner was not running: started by its Changes card, then asked");
    assert.equal(await p.evaluate(() => window.__starts.length), 1, "the mark starts no runner of its own");
    assert.deepEqual((await sbxCalls(p, "local-old1")).slice(0, 2), ["GET", "GET"], "asked, started, asked again");
    await shot("01-older-chat-folder-off-no-mark");
    // Turned on in the NEWER chat of the same folder: marked there, and in the older chat when it is opened.
    assert.equal(await open(p, "local-new1"), "");
    await openPanel(p);
    await pick(p, "regular", "on, Coder asks as usual");
    await mark(p, true);
    await closePanel(p);
    await shot("02-newer-chat-turned-on");
    assert.equal(await open(p, "local-old1"), "Sandboxed", "the folder's other chat shows it");
    await shot("03-older-chat-now-marked");
    // The chat on another folder: no mark.
    assert.equal(await open(p, "local-blog1"), "");
    // Turned off from the OLDER chat: gone there, and gone in the newer chat.
    assert.equal(await open(p, "local-old1"), "Sandboxed");
    await openPanel(p);
    await pick(p, "off", "the sandbox is off");
    await mark(p, false);
    await closePanel(p);
    await shot("04-older-chat-turned-off-no-mark");
    assert.equal(await open(p, "local-new1"), "", "and not in the folder's other chat");
    // The settings file changed outside the page (by hand, or by another window): the next open reads it.
    await p.evaluate((f) => { window.__cfg[f].enabled = true; window.__cfg[f].autoAllow = true; }, SHOP);
    assert.equal(await open(p, "local-blog1"), "");
    assert.equal(await open(p, "local-old1"), "Sandboxed");
    assert.match(await p.evaluate(() => document.querySelector("#cdSbxChip").dataset.tip), /run inside the sandbox, without asking/);
    await p.evaluate((f) => { window.__cfg[f].enabled = false; }, SHOP);
    assert.equal(await open(p, "local-new1"), "", "off again by hand: the mark of a moment ago is not kept");
    // A turn in a chat while the folder is off: still no mark; switched on by hand, the turn's own step marks it.
    await send(p, "hello");
    await p.waitForFunction(() => /Done here\./.test(document.querySelector(".cd-thread").textContent) && !document.querySelector("#cdStop"));
    assert.equal(await markIs(p), "");
    await p.evaluate((f) => { window.__cfg[f].enabled = true; }, SHOP);
    await send(p, "hello again");
    await mark(p, true);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PO6 the mark at launch and in the edge cases: on for the folder, an older chat is marked as it opens; a sandbox that cannot start is never marked; a runner that does not name its folder still gets asked at each open", skip, async () => {
  const browser = await chromium.launch();
  try {
    // On for the folder: the first chat opened after launch is marked, with no message sent.
    let s = await site(browser, { on: [SHOP] });
    assert.equal(await open(s.p, "local-new1"), "Sandboxed", "the reverse is true too: never unmarked while its commands would run inside");
    assert.equal(await open(s.p, "local-blog1"), "");
    assert.deepEqual(s.errors, []); await s.close();
    // Switched on, but it cannot start on this computer: commands would run without it, so no mark.
    s = await site(browser, { on: [SHOP], cantStart: true });
    assert.equal(await open(s.p, "local-old1"), "");
    assert.deepEqual(s.errors, []); await s.close();
    // A runner from before today (no `folder` in its answer): each chat is kept by itself, and asked as it opens.
    s = await site(browser, { noFolder: true });
    assert.equal(await open(s.p, "local-old1"), "");
    assert.equal(await open(s.p, "local-new1"), "");
    await openPanel(s.p);
    await pick(s.p, "regular", "on, Coder asks as usual");
    await mark(s.p, true);
    await closePanel(s.p);
    assert.equal(await open(s.p, "local-old1"), "Sandboxed", "read as it opens");
    assert.deepEqual(s.errors, []); await s.close();
  } finally { await browser.close(); }
});

test("PO7 \"Write a command after !\" goes when the box is emptied or changed, when a command opens a panel, when anything outside the box is clicked, and on the next send", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, shot } = await site(browser);
    await open(p, "local-new1");
    const bar = () => p.waitForFunction(() => [...document.querySelectorAll(".cd-errbar")].some((x) => x.textContent === "Write a command after !"));
    const gone = () => p.waitForFunction(() => !/Write a command after !/.test(document.body.textContent));
    const bare = async () => { await send(p, "!"); await bar(); assert.equal(await p.evaluate(() => document.querySelector("#cdIn").value), "!", "the box keeps it"); };
    // Emptied.
    await bare();
    await p.fill("#cdIn", "");
    await gone();
    // Changed: the command is being written.
    await bare();
    await p.type("#cdIn", "ls");
    await gone();
    assert.equal(await p.evaluate(() => document.querySelector("#cdIn").value), "!ls");
    await p.fill("#cdIn", "");
    // A panel opened by its command: nothing of it behind the panel.
    await bare();
    await openPanel(p);
    await gone();
    await shot("05-sandbox-panel-no-red-line-behind");
    await closePanel(p);
    await gone();
    // Something outside the box clicked while the "!" is still in it (a page or a panel being opened).
    await bare();
    await p.click(".cd-thread");
    await gone();
    assert.equal(await p.evaluate(() => document.querySelector("#cdIn").value), "!", "the box is left alone");
    // Asked again, it is said again; a click in the box itself leaves it.
    await p.press("#cdIn", "Enter");
    await bar();
    await p.click("#cdIn");
    await bar();
    // The next send.
    await send(p, "!echo x");
    await p.waitForFunction(() => /It printed x\./.test(document.querySelector(".cd-thread").textContent) && !document.querySelector("#cdStop"));
    await gone();
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PO8 a \"!\" command shows in its bubble as it was typed, sent at once or queued; what was typed goes to the runner beside the command; a result that holds both reports of a refused site shows one", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, shot } = await site(browser);
    await open(p, "local-new1");
    const bubble = () => until(p, () => { const b = [...document.querySelectorAll(".cd-thread .cd-bubble-shell")].pop(); return b && !document.querySelector("#cdStop") ? b.textContent : false; });
    const turns = () => p.evaluate(() => window.__calls.filter((c) => c[1] === "/turn").map((c) => [c[2].text, c[2].shell || "", c[2].shown || ""]));
    await send(p, "!echo x");
    await p.waitForFunction(() => /It printed x\./.test(document.querySelector(".cd-thread").textContent));
    assert.equal(await bubble(), "!echo x", "no space added");
    await shot("06-bang-shown-as-typed");
    await send(p, "! echo y");
    await p.waitForFunction(() => document.querySelector(".cd-thread").textContent.split("It printed x.").length === 3);
    assert.equal(await bubble(), "! echo y", "a space typed is kept");
    assert.deepEqual(await turns(), [["", "echo x", "!echo x"], ["", "echo y", "! echo y"]]);
    // A refused site whose result holds the runner's line and the engine's line for the same site, and a line twice. (Since
    // 2026-12-12 Coder's words close the steps line, so it is read once the turn has ended.)
    await send(p, "site");
    await p.locator(".cd-ai", { hasText: "The site was refused." }).waitFor({ timeout: 15000 });
    // Typed while Coder works: it waits, shown as typed, and runs as typed.
    await send(p, "!echo queued");
    assert.equal(await until(p, () => { const w = document.querySelector("[data-local-bang] .cd-bubble-shell"); return w ? w.textContent : false; }), "!echo queued");
    await p.evaluate(() => { window.__go = true; });
    await p.waitForFunction(() => window.__calls.filter((c) => c[1] === "/turn").length === 4 && document.querySelector(".cd-thread").textContent.split("It printed x.").length === 4 && !document.querySelector("#cdStop"));
    assert.deepEqual((await turns())[3], ["", "echo queued", "!echo queued"]);
    assert.equal(await bubble(), "!echo queued");
    assert.deepEqual(await until(p, () => { const v = document.querySelector(".cd-sbx-viol"); return v ? [...v.children].map((x) => x.textContent) : false; }),
      ["The sandbox blocked: The connection to example.org:443 was blocked: it is not on the allowed sites, and it was not allowed.", "The sandbox blocked: file-write denied: /etc/hosts"]);
    await shot("07-denied-site-said-once");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
