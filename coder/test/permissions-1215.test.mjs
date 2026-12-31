// SETTINGS > PERMISSIONS AND MANUAL MODE (the owner, 2026-12-15; docs/future-changes.md "Manual mode back, and Auto that
// doesn't ask"). The Tools page became the Permissions page: a Manual | Auto switch that only picks the list being edited,
// section chips, then Tools, Bash commands, PowerShell commands, Connectors (one choice per tool, every mode), Folders,
// Sandbox and Special permissions. The chat's mode menu is Manual / Plan / Auto again.
//   PM1-PM4  the lists (container/coder-toolchoices.mjs): defaults, what each list offers, the rules each list makes
//   PM5-PM9  the real local runner with a scripted model and a scripted checker (no AI call): the guard in Manual on Always
//            allow rows and its switch, risky rows in Auto, Any other command on Never, password and key folders
//   PM10     connectors: a tool its maker marks always-ask can't be Always allow (src/coder-mcp.mjs)
//   PM11-PM14 the page in a real browser: sections and chips, the two lists, connectors, special rows, the mode menu
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, existsSync, statSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import path from "node:path";
import * as RUN from "../container/coder-local.mjs";
import { bashDecision } from "../container/coder-perms.mjs";
import { CMD_ROWS, SPECIAL_ROWS, FOLDER_ROWS, OUTSIDE_READ, withOutsideReadsPref, LISTS, SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS, startingChoices, changeToolChoice, cleanToolChoices, applyToolChoices, rowChoices, rowDefault, keyFolderOf, keyFolderInCommand } from "../container/coder-toolchoices.mjs";
import { setPerms } from "../src/coder-mcp.mjs";
import { pmOpenAll, pmOpenKeys, pmPick } from "./pm-open-all.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.CODER_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");

const row = (id) => CMD_ROWS.find((r) => r.id === id);

// ── THE LISTS ────────────────────────────────────────────────────────────────────────────────────────────────────────
test("PM1 the rows and their starting values: ordinary commands Ask / Always allow, risky ones Ask / Never, special Ask / Never", () => {
  assert.deepEqual([...LISTS], ["manual", "auto"]);
  for (const shell of ["Bash", "PowerShell"]) {
    const ls = CMD_ROWS.filter((r) => r.shell === shell);
    assert.ok(ls.some((r) => r.other), shell + " has Any other command");
    assert.ok(!ls.some((r) => /\bgh\b/.test(r.name)), "no gh row (the owner)");
    assert.equal(ls.filter((r) => r.risky).length, 9, shell + ": nine risky rows");
    for (const r of ls) {
      if (r.fixed) { assert.equal(rowDefault(r, "manual"), "allow"); continue; }
      if (r.risky) { assert.deepEqual(rowChoices(r, "manual"), ["ask", "deny"]); assert.deepEqual(rowChoices(r, "auto"), ["ask", "deny"]); assert.equal(rowDefault(r, "manual"), "ask"); assert.equal(rowDefault(r, "auto"), "deny"); continue; }
      // (git push starts on Ask in Auto too, and offers it there: the owner's "B", 2026-12-21, push-row-1221.test.mjs.)
      if (r.id.endsWith(":git-push")) { assert.equal(rowDefault(r, "auto"), "ask", r.id); assert.deepEqual(rowChoices(r, "auto"), ["allow", "ask", "deny"]); assert.equal(rowDefault(r, "manual"), "ask"); continue; }
      assert.equal(rowDefault(r, "manual"), "ask", r.id); assert.equal(rowDefault(r, "auto"), "allow", r.id);
      assert.ok(!rowChoices(r, "auto").includes("ask"), "the Auto list is Always allow or Never: " + r.id);
    }
  }
  assert.deepEqual(SPECIAL_ROWS.map((r) => r.id), ["special:checker", "special:keys", "special:outsideWrite", "special:hookScripts", "special:rm"]);
  // (Changing files outside, and editing safety hook scripts, start on Ask in Auto too. PM15, safety-1215.test.mjs F1b.)
  for (const r of SPECIAL_ROWS) { assert.deepEqual(rowChoices(r, "manual"), ["ask", "deny"]); assert.equal(rowDefault(r, "auto"), ["special:outsideWrite", "special:hookScripts"].includes(r.id) ? "ask" : "deny"); }
  // (Gone from the page: ask_user, plan approval and the Glob and Grep switch.)
  const ids = SHOWN_TOOL_ROWS.map((r) => r.id);
  for (const gone of ["ask_user", "plan-mode", "grep", "glob", "bash", "powershell"]) assert.ok(!ids.includes(gone), gone + " is not shown");
});

test("PM2 a risky row or a special permission refuses Always allow in both lists; the Auto list refuses Ask; locked rows stay", () => {
  const c0 = startingChoices();
  for (const list of ["manual", "auto"]) {
    assert.match(changeToolChoice(c0, "cmd:bash:sudo", "allow", list).error, /can only be Ask or Never/);
    assert.match(changeToolChoice(c0, "special:keys", "allow", list).error, /can only be Ask or Never/);
    assert.match(changeToolChoice(c0, "cmd:bash:look", "deny", list).error, /always allowed/);
  }
  assert.match(changeToolChoice(c0, "cmd:bash:npm", "ask", "auto").error, /Auto list is Always allow or Never/);
  assert.match(changeToolChoice(c0, "search", "on").error, /no switch/);
  const a = changeToolChoice(c0, "cmd:bash:sudo", "ask", "auto");
  assert.equal(a.choices["auto:cmd:bash:sudo"], "ask");
  assert.equal(a.choices["cmd:bash:sudo"], "ask", "the Manual list is its own");
  assert.equal(changeToolChoice(c0, "guardAll", "off").choices.guardAll, "off");
});

test("PM3 old Tools page choices: the Manual list keeps them unchanged; the Auto list follows (Never stays Never, the rest Always allow)", () => {
  const c = cleanToolChoices({ bash: "allow", write: "ask", webfetch: "deny", search: "on" });
  assert.equal(c.v, 2);
  assert.equal(c.write, "ask"); assert.equal(c["auto:write"], "allow");
  assert.equal(c.webfetch, "deny"); assert.equal(c["auto:webfetch"], "deny");
  assert.equal(c["cmd:bash:npm"], "allow", "Bash on Always allow: the ordinary rows too");
  assert.equal(c["cmd:bash:other"], "allow");
  assert.notEqual(c["cmd:bash:sudo"], "allow", "never a risky row");
  assert.ok(!("search" in c));
});

test("PM4 each list makes its own rules: sudo asks in Manual, is refused in Auto; npm runs in Auto; Any other command", () => {
  const r = applyToolChoices({ allow: [], ask: [], deny: [] }, startingChoices());
  const man = { allow: r.allow, ask: r.ask, deny: r.deny }, aut = { allow: r.forAuto.allow, ask: r.forAuto.ask, deny: r.forAuto.deny };
  assert.equal(bashDecision("sudo ls", { rules: man, mode: "default" }).verdict, "ask");
  assert.equal(bashDecision("sudo ls", { rules: aut, mode: "auto" }).verdict, "deny");
  assert.equal(bashDecision("npm test", { rules: aut, mode: "auto" }).verdict, "allow");
  assert.equal(bashDecision("git push --force origin main", { rules: aut, mode: "auto" }).verdict, "deny");
  assert.equal(bashDecision("npm install left-pad", { rules: aut, mode: "auto" }).verdict, "deny", "installing packages: Never in Auto");
  assert.deepEqual(r.toolChoices.special, { checker: "ask", keys: "ask", outsideWrite: "ask", hookScripts: "ask", rm: "ask" });
  assert.deepEqual(r.forAuto.toolChoices.special, { checker: "deny", keys: "deny", outsideWrite: "ask", hookScripts: "ask", rm: "deny" });
  assert.equal(r.toolChoices.guardAll, true);
  const n = applyToolChoices({}, { ...startingChoices(), "cmd:bash:other": "deny" });
  assert.deepEqual(n.toolChoices.otherDeny, ["Bash"]);
  // (Key folders: by path and in a command.)
  assert.equal(keyFolderOf("/home/ana/.ssh/id_rsa", "/home/ana"), "~/.ssh");
  assert.equal(keyFolderOf("/home/ana/src/.ssh", "/home/ana"), "");
  assert.equal(keyFolderInCommand("cat ~/.aws/credentials", "/home/ana"), "~/.aws");
  assert.equal(keyFolderInCommand("ls ~/.sshx", "/home/ana"), "");
});

// ── THE RUNNER ───────────────────────────────────────────────────────────────────────────────────────────────────────
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const CHECKER = /safety checker of Coder's auto mode/;
async function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "perms1215-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(join(home, ".ssh"), { recursive: true });
  writeFileSync(join(home, ".ssh", "id_test"), "secret-ish\n");
  mkdirSync(proj, { recursive: true }); writeFileSync(join(proj, "a.txt"), "hello\n");
  const box = { queue: [], checker: 0, verdict: '{"decision":"allow"}' };
  const send = async (req) => {
    const all = JSON.stringify(req.messages || []);
    if (CHECKER.test(all)) { box.checker++; return say(box.verdict); }
    if (!(req.tools || []).length) return say("ok");
    return box.queue.shift() || say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: proj, send, home, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  let n = 0;
  const turn = async (mode, steps, { page = {}, answer = "no" } = {}) => {
    const project = "local-p" + (++n);
    box.queue = [...steps, say("Done.")]; box.checker = 0;
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode, allowBypass: true, rules: { allow: [], toolsPage: { ...startingChoices(), ...page } } });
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
    return { cards: ev.filter((e) => e.type === "permission").map((e) => String(e.why || "")), told: ev.filter((e) => e.type === "result").map((e) => String(e.output ?? e.text ?? "")).join("\n"), ran: ev.filter((e) => e.type === "result" && e.ran !== false).length, checker: box.checker };
  };
  return { home, proj, box, turn, done: async () => { try { await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); } };
}

test("PM5 the guard in Manual: a command row on Always allow goes to the safety checker; flagged, its Ask shows the reason", async () => {
  const c = await computer();
  try {
    c.box.verdict = '{"decision":"block","reason":"it changes the history"}';
    const t = await c.turn("default", [callTool("bash", { command: "git commit --allow-empty -m x" })], { page: { "cmd:bash:git-commit": "allow" } });
    assert.equal(t.checker, 1, "the checker looked");
    assert.ok(t.cards.some((w) => /^The safety checker thinks this is risky: it changes the history/.test(w)), JSON.stringify(t.cards));
    // (Its Never: refused, no card.)
    const n = await c.turn("default", [callTool("bash", { command: "git commit --allow-empty -m x" })], { page: { "cmd:bash:git-commit": "allow", "special:checker": "deny" } });
    assert.equal(n.cards.length, 0);
    assert.equal(n.checker, 1);
  } finally { await c.done(); }
});

test("PM6 the switch Check every Always allow command: off, a named row on Always allow skips the checker", async () => {
  const c = await computer();
  try {
    c.box.verdict = '{"decision":"block","reason":"nope"}';
    const t = await c.turn("default", [callTool("bash", { command: "mkdir made" })], { page: { "cmd:bash:files": "allow", guardAll: "off" } });
    assert.equal(t.checker, 0);
    assert.equal(t.cards.length, 0);
    assert.ok(existsSync(join(c.proj, "made")), "it ran");
    // (A read-only command never goes to it.)
    const ro = await c.turn("default", [callTool("bash", { command: "ls" })]);
    assert.equal(ro.checker, 0);
  } finally { await c.done(); }
});

test("PM7 risky rows: sudo is refused in Auto by default, asks in Manual, and its Ask asks in Auto too", async () => {
  const c = await computer();
  try {
    const a = await c.turn("auto", [callTool("bash", { command: "sudo true" })]);
    assert.equal(a.cards.length, 0); assert.match(a.told, /denied|not allowed|Never|refused|Not run/i);
    const m = await c.turn("default", [callTool("bash", { command: "sudo true" })]);
    assert.equal(m.cards.length, 1);
    const aa = await c.turn("auto", [callTool("bash", { command: "sudo true" })], { page: { "auto:cmd:bash:sudo": "ask" } });
    assert.equal(aa.cards.length, 1, "Ask in Auto waits for a person");
  } finally { await c.done(); }
});

test("PM8 Any other command on Never: a command no row names is refused; a row on Always allow still runs", async () => {
  const c = await computer();
  try {
    const t = await c.turn("default", [callTool("bash", { command: "touch other.txt" })], { page: { "cmd:bash:other": "deny" } });
    assert.match(t.told, /Any other command/);
    assert.ok(!existsSync(join(c.proj, "other.txt")));
    const ok = await c.turn("default", [callTool("bash", { command: "mkdir kept" })], { page: { "cmd:bash:other": "deny", "cmd:bash:files": "allow", guardAll: "off" } });
    assert.ok(existsSync(join(c.proj, "kept")), ok.told);
  } finally { await c.done(); }
});

test("PM9 password and key folders: Never refuses a command or a read there; Ask shows a card", async () => {
  const c = await computer();
  try {
    const cmd = await c.turn("auto", [callTool("bash", { command: "cat ~/.ssh/id_test" })]);
    assert.match(cmd.told, /password and key folders/);
    const rd = await c.turn("auto", [callTool("read", { path: join(c.home, ".ssh", "id_test") })]);
    assert.match(rd.told, /password and key folders/);
    assert.ok(!/secret-ish/.test(rd.told));
    const ask = await c.turn("default", [callTool("bash", { command: "cat ~/.ssh/id_test" })]);
    assert.ok(ask.cards.some((w) => /password and key folders/.test(w)), JSON.stringify(ask.cards));
  } finally { await c.done(); }
});

test("PM10 connectors: one choice per tool; a tool its maker marks always-ask can't be Always allow", async () => {
  const kv = new Map();
  const bucket = { get: async (k) => (kv.has(k) ? { text: async () => kv.get(k) } : null), put: async (k, v) => { kv.set(k, String(v)); } };
  const { changeConnectors } = await import("../src/coder-mcp.mjs");
  await changeConnectors(bucket, "u1", () => [{ id: "k1", name: "Broker", url: "https://broker.test/mcp", tools: [{ name: "quote", readOnly: true }, { name: "trade", always: true }], perms: {} }]);
  assert.equal(await setPerms(bucket, "u1", "k1", { tool: "trade", perm: "allow" }), null);
  const all = await setPerms(bucket, "u1", "k1", { group: "all", perm: "allow" });
  assert.equal(all.perms.quote, "allow");
  assert.notEqual(all.perms.trade, "allow");
  assert.equal((await setPerms(bucket, "u1", "k1", { tool: "trade", perm: "block" })).perms.trade, "block");
  assert.match(JS, /asks to always confirm this/);
});

// ── THE PAGE ─────────────────────────────────────────────────────────────────────────────────────────────────────────
test("PM15 reading outside is a Folders row (Manual Ask, Auto Always allow, Ask offered in both); changing outside a special permission (Ask in both)", () => {
  const rd = FOLDER_ROWS.find((r) => r.id === OUTSIDE_READ);
  assert.equal(rd.name, "Reading files outside this chat's folders");
  assert.deepEqual([rowDefault(rd, "manual"), rowDefault(rd, "auto")], ["ask", "allow"]);
  assert.deepEqual(rowChoices(rd, "manual").sort(), ["allow", "ask", "deny"]);
  // (Auto offers Ask too since 2026-12-21, the owner: "yes add ask to auto too"; still Always allow to start.)
  assert.deepEqual(rowChoices(rd, "auto").sort(), ["allow", "ask", "deny"]);
  assert.ok(!changeToolChoice({}, OUTSIDE_READ, "ask", "auto").error);
  const wr = SPECIAL_ROWS.find((r) => r.id === "special:outsideWrite");
  assert.equal(wr.name, "Changing files outside this chat's folders");
  assert.deepEqual([rowDefault(wr, "manual"), rowDefault(wr, "auto")], ["ask", "ask"]);
  assert.match(changeToolChoice({}, "special:outsideWrite", "allow", "manual").error, /only be Ask or Never/);
  // (Each list carries its value to the machine.)
  const a = applyToolChoices({ allow: [] }, {}, { starting: true });
  assert.deepEqual([a.toolChoices.outsideRead, a.forAuto.toolChoices.outsideRead], ["ask", "allow"]);
  assert.deepEqual([a.toolChoices.special.outsideWrite, a.forAuto.toolChoices.special.outsideWrite], ["ask", "ask"]);
  const b = applyToolChoices({ allow: [] }, { [OUTSIDE_READ]: "deny", ["auto:" + OUTSIDE_READ]: "deny", "auto:special:outsideWrite": "deny" }, { starting: true });
  assert.deepEqual([b.toolChoices.outsideRead, b.forAuto.toolChoices.outsideRead, b.forAuto.toolChoices.special.outsideWrite], ["deny", "deny", "deny"]);
});

test("PM16 General's switch moves over: turned off, the Manual row becomes Always allow once and the switch's answer is dropped", async () => {
  assert.deepEqual(withOutsideReadsPref({}, false), { [OUTSIDE_READ]: "allow" });
  assert.deepEqual(withOutsideReadsPref({ [OUTSIDE_READ]: "deny" }, false), { [OUTSIDE_READ]: "deny" }, "a chosen row stays");
  assert.deepEqual(withOutsideReadsPref({}, true), {});
  const { toolChoicesOf } = await import("../src/coder-routes.mjs");
  const files = new Map([["coder/u1/settings.json", JSON.stringify({ outsideReadsAsk: false, netReads: "allow" })]]);
  const bucket = { get: async (k) => (files.has(k) ? { text: async () => files.get(k), json: async () => JSON.parse(files.get(k)) } : null), put: async (k, v) => { files.set(k, typeof v === "string" ? v : String(v)); }, head: async (k) => (files.has(k) ? {} : null) };
  const c = await toolChoicesOf(bucket, "u1");
  assert.equal(c[OUTSIDE_READ], "allow");
  assert.equal(JSON.parse(files.get("coder/u1/tools.json"))[OUTSIDE_READ], "allow");
  assert.deepEqual(JSON.parse(files.get("coder/u1/settings.json")), { netReads: "allow" }, "the switch's answer is dropped, the rest kept");
  // (Reset to default afterwards is the row's Ask: the old switch does not come back.)
  const r = changeToolChoice(c, OUTSIDE_READ, "default", "manual");
  files.set("coder/u1/tools.json", JSON.stringify(r.choices));
  assert.equal((await toolChoicesOf(bucket, "u1"))[OUTSIDE_READ], undefined);
});

test("PM17 reading outside on the real runner: Manual asks; Always allow reads; Never refuses; Auto reads, or refuses on Never", async () => {
  const c = await computer();
  try {
    const far = join(c.home, "far.txt"); writeFileSync(far, "far away\n");
    const m = await c.turn("default", [callTool("read", { path: far })]);
    assert.equal(m.cards.length, 1, JSON.stringify(m.cards)); assert.match(m.cards[0], /outside the working folders/);
    const ok = await c.turn("default", [callTool("read", { path: far })], { page: { [OUTSIDE_READ]: "allow" } });
    assert.equal(ok.cards.length, 0); assert.match(ok.told, /far away/);
    const no = await c.turn("default", [callTool("read", { path: far })], { page: { [OUTSIDE_READ]: "deny" } });
    assert.equal(no.cards.length, 0); assert.match(no.told, /Reading files outside this chat's folders is set to Never on the Permissions page/); assert.ok(!/far away/.test(no.told));
    const a = await c.turn("auto", [callTool("read", { path: far })]);
    assert.equal(a.cards.length, 0); assert.match(a.told, /far away/);
    const an = await c.turn("auto", [callTool("read", { path: far })], { page: { ["auto:" + OUTSIDE_READ]: "deny" } });
    assert.equal(an.cards.length, 0); assert.match(an.told, /set to Never/); assert.ok(!/far away/.test(an.told));
  } finally { await c.done(); }
});

test("PM18 changing outside on the real runner: Ask shows the card in Manual and in Auto; Never refuses with no card", async () => {
  const c = await computer();
  try {
    const at = join(c.home, "made.txt");
    const m = await c.turn("default", [callTool("write", { path: at, content: "x" })]);
    assert.equal(m.cards.length, 1, JSON.stringify(m.cards)); assert.ok(!existsSync(at));
    const a = await c.turn("auto", [callTool("write", { path: at, content: "x" })]);
    assert.equal(a.cards.length, 1, "Ask in Auto too: " + JSON.stringify(a.cards)); assert.ok(!existsSync(at));
    const yes = await c.turn("auto", [callTool("write", { path: at, content: "x" })], { answer: "yes" });
    assert.ok(existsSync(at), yes.told); rmSync(at);
    for (const [mode, k] of [["default", "special:outsideWrite"], ["auto", "auto:special:outsideWrite"]]) {
      const n = await c.turn(mode, [callTool("write", { path: at, content: "x" })], { page: { [k]: "deny" } });
      assert.equal(n.cards.length, 0, mode); assert.match(n.told, /Changing files outside this chat's folders is set to Never on the Permissions page/, mode); assert.ok(!existsSync(at), mode);
    }
  } finally { await c.done(); }
});
const forLists = (r) => ({ ...r, offer: Object.fromEntries(LISTS.map((l) => [l, rowChoices(r, l)])), start: Object.fromEntries(LISTS.map((l) => [l, rowDefault(r, l)])) });
async function open(browser, store, { width = 1400, height = 1000, scale = 1, local = false } = {}) {
  const projects = [{ id: local ? "local-c1" : "c1", title: "Fix the cart total", ...(local ? { where: "local", folder: "/Users/ana/shop", computer: "Mac" } : { repo: "ana/shop", branch: "coder/c1", base: "main" }), at: Date.now() }];
  const api = (m, p, body) => {
    if (p === "/api/coder/tool-choices") {
      if (m === "POST") { const r = changeToolChoice(store.choices, body.id, body.value, body.list || "manual"); if (r.error) return [400, { error: r.error }]; store.choices = r.choices; store.posts.push(body); }
      return [200, { ok: true, rows: SHOWN_TOOL_ROWS.map(forLists), groups: SHOWN_TOOL_GROUPS, commands: CMD_ROWS.map(forLists), folders: FOLDER_ROWS.map(forLists), special: SPECIAL_ROWS.map(forLists), lists: LISTS, choices: store.choices }];
    }
    if (p === "/api/coder/connectors") return [200, { connectors: store.conns }];
    if (/^\/api\/coder\/connectors\/k1\/perms$/.test(p)) { store.connPosts.push(body); const c = store.conns[0]; c.tools = c.tools.map((t) => (t.name === body.tool ? { ...t, perm: body.perm } : t)); return [200, { connector: c }]; }
    if (p === "/api/coder/settings") { if (m === "POST") store.prefs = { ...store.prefs, ...(body.prefs || {}) }; return [200, { prefs: store.prefs }]; }
    return [200, ({
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects },
      ["GET /api/coder/projects/" + projects[0].id]: { project: projects[0], events: [{ type: "user", text: "Fix the cart total" }, { type: "answer", text: "Done." }], queue: [] },
      "GET /api/coder/permissions": { rules: { allow: [], ask: [], deny: [], dirs: [] } },
    })[m + " " + p] || {}];
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block", colorScheme: "light", deviceScaleFactor: scale });
  // (Every group of the Permissions page open, as a person who opened them all sees it: the page starts folded since 2026-12-17.)
  await ctx.addInitScript(pmOpenAll, pmOpenKeys(["k1"]));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) { let b = {}; try { b = JSON.parse(route.request().postData() || "{}"); } catch { b = {}; } const [st, out] = api(m, u.pathname, b); return route.fulfill({ status: st, contentType: "application/json", body: JSON.stringify(out) }); }
    const file = path.join(PUB, u.pathname === "/" || /^\/(plugins|settings|permissions)(\/|$)/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#cdSidePlugins:not([disabled])", { timeout: 15000, state: "attached" });
  return { page, errors };
}
const newStore = () => ({ choices: {}, posts: [], connPosts: [], prefs: {}, conns: [{ id: "k1", name: "Broker", status: "ok", tools: [{ name: "get_quote", title: "Get a quote", description: "Look up a price", readOnly: true, perm: "allow" }, { name: "place_trade", title: "Place a trade", description: "Buy or sell", perm: "ask", always: true }] }] });
const openPerms = async (page) => {
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "permissions" })));
  await page.waitForSelector(".cd-pm .cd-pm-sec");
  await page.waitForSelector('.cd-pm-ctool[data-ctool="place_trade"]');
};
const shot = async (page, name, sel) => { if (!SHOTS) return; if (sel) await page.evaluate((s) => { const e = document.querySelector(s); if (e) e.scrollIntoView({ block: "start" }); }, sel); await page.waitForTimeout(150); await page.screenshot({ path: join(SHOTS, name) }); };

test("PM11 the page: the Manual | Auto switch, a card for each subject (by subject since 2026-12-17, test/perm-sidebar-1217.test.mjs); no tick boxes", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const store = newStore();
    const { page, errors } = await open(browser, store, { scale: SHOTS ? 2 : 1 });
    await openPerms(page);
    assert.equal(await page.textContent(".cd-pm-top > .cd-sure-title"), "Permissions");
    const heads = await page.$$eval(".cd-pm-fold > .cd-pm-h", (h) => h.map((x) => x.textContent.trim()));
    for (const t of ["Files", "Folders", "Bash commands", "Risky Bash commands", "PowerShell commands", "Risky PowerShell commands", "Sandbox", "Connectors", "Broker"]) assert.ok(heads.includes(t), t + ": " + heads);
    assert.equal(heads.at(-1), "Special permissions");
    assert.equal(await page.textContent(".cd-pm-hint"), "What Coder may do on its own in chats on Manual.");
    assert.equal(await page.getAttribute('[data-pm-list="manual"]', "aria-checked"), "true");
    // (Gone: ask_user, plan approval, the Glob and Grep switch.)
    for (const id of ["ask_user", "plan-mode", "grep", "glob", "search"]) assert.equal(await page.$('.cd-pm [data-tool="' + id + '"]'), null, id);
    assert.equal(await page.$("[data-search-sw]"), null);
    // (Every on/off is a switch.)
    assert.equal(await page.$$eval('.cd-pm input[type="checkbox"]:not([role="switch"])', (x) => x.length), 0);
    await shot(page, "1-manual-top.png");
    await shot(page, "3-bash-manual.png", "#cdPm-bash");
    await shot(page, "4-powershell.png", "#cdPm-ps");
    await shot(page, "6-special-manual.png", "#cdPm-special");
    await shot(page, "10-folders-manual.png", "#cdPm-folders");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PM12 the two lists: a choice is saved in the list being edited; a risky row offers Ask and Never only; Auto offers no Ask", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const store = newStore();
    const { page, errors } = await open(browser, store, { scale: SHOTS ? 2 : 1 });
    await openPerms(page);
    const opts = (id) => page.$$eval('.cd-tl-row[data-tool="' + id + '"] input[type=radio]:not([disabled])', (o) => o.map((x) => x.value));
    assert.deepEqual(await opts("cmd:bash:sudo"), ["ask", "deny"]);
    assert.deepEqual((await opts("cmd:bash:npm")).sort(), ["allow", "ask", "deny"]);
    assert.equal(await page.$eval('.cd-tl-row[data-tool="cmd:bash:npm"] input:checked', (s) => s.value), "ask");
    await pmPick(page, '.cd-tl-row[data-tool="cmd:bash:npm"]', "allow");
    await page.waitForFunction(() => /npm, pnpm, yarn, Always allow \(Manual\)/.test(document.querySelector(".cd-tl-saved").textContent));
    assert.deepEqual(store.posts.at(-1), { id: "cmd:bash:npm", value: "allow", list: "manual" });
    await page.click('[data-pm-list="auto"]');
    assert.equal(await page.getAttribute('[data-pm-list="auto"]', "aria-checked"), "true");
    assert.deepEqual((await opts("cmd:bash:npm")).sort(), ["allow", "deny"]);
    assert.deepEqual(await opts("cmd:bash:sudo"), ["ask", "deny"]);
    assert.equal(await page.$eval('.cd-tl-row[data-tool="cmd:bash:sudo"] input:checked', (s) => s.value), "deny");
    await pmPick(page, '.cd-tl-row[data-tool="cmd:bash:sudo"]', "ask");
    await page.waitForFunction(() => /sudo, Ask \(Auto\)/.test(document.querySelector(".cd-tl-saved").textContent));
    assert.equal(store.choices["auto:cmd:bash:sudo"], "ask");
    await pmPick(page, '.cd-tl-row[data-tool="cmd:bash:sudo"]', "deny");
    await page.waitForFunction(() => /sudo, Never/.test(document.querySelector(".cd-tl-saved").textContent));
    assert.equal(await page.$eval('.cd-tl-row[data-tool="special:checker"] input:checked', (s) => s.value), "deny", "Auto: the checker refuses");
    await shot(page, "2-auto-top.png");
    await shot(page, "7-special-auto.png", "#cdPm-special");
    await shot(page, "11-folders-auto.png", "#cdPm-folders");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PM13 connectors, folders and special rows: a maker-flagged tool's Always allow is greyed with its note; the guard switch; reading and changing outside; editing hook scripts", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const store = newStore();
    const { page, errors } = await open(browser, store, { scale: SHOTS ? 2 : 1 });
    await openPerms(page);
    const trade = '.cd-pm-ctool[data-ctool="place_trade"]';
    assert.match(await page.textContent(trade), /Broker asks to always confirm this/);
    assert.equal(await page.$eval(trade + ' input[value="allow"]', (o) => o.disabled), true);
    await pmPick(page, trade, "deny");
    await page.waitForFunction(() => /^Saved: Place a trade, Never$/.test(document.querySelector(".cd-tl-saved").textContent));
    assert.deepEqual(store.connPosts.at(-1), { tool: "place_trade", perm: "block" });
    // (Plain words here as in its row, never a tool's own name; nor a plugin's in front of its connector's.)
    store.conns[0].name = "plugin:pack:broker"; await page.reload(); await openPerms(page); assert.match(await page.textContent(trade), /broker asks to always confirm this/); assert.doesNotMatch(await page.innerText("#cdPm-conn"), /plugin:|place_trade/);
    // (Connectors are the same in both lists.)
    await page.click('[data-pm-list="auto"]');
    assert.equal(await page.$eval(trade + " input:checked", (s) => s.value), "deny");
    await page.click('[data-pm-list="manual"]');
    await shot(page, "5-connectors.png", "#cdPm-conn");
    // (The guard's switch, on by default.)
    assert.equal(await page.$eval("#cdPmGuardAll", (x) => x.checked && x.getAttribute("role")), "switch");
    await page.click("label:has(> #cdPmGuardAll)");
    await page.waitForFunction(() => /Check every Always allow command, Off/.test(document.querySelector(".cd-tl-saved").textContent));
    assert.equal(store.choices.guardAll, "off");
    // (Reading outside is a Folders row now, per list; changing outside and editing safety hook scripts are special
    // permissions.)
    assert.equal(await page.$('[data-pm-row="outsideReads"]'), null, "the old special row is gone");
    assert.equal(await page.$('select[data-pref="outsideReadsAsk"]'), null);
    const rd = '#cdPm-folders .cd-tl-row[data-tool="folder:outsideRead"]';
    assert.match(await page.textContent(rd), /Reading files outside this chat's folders/);
    assert.deepEqual(await page.$$eval(rd + " input[type=radio]", (o) => o.map((x) => x.value).sort()), ["allow", "ask", "deny"]);
    assert.equal(await page.$eval(rd + " input:checked", (x) => x.value), "ask");
    await pmPick(page, rd, "allow");
    await page.waitForFunction(() => /Reading files outside this chat's folders, Always allow \(Manual\)/.test(document.querySelector(".cd-tl-saved").textContent));
    assert.equal(store.choices[OUTSIDE_READ], "allow");
    await page.click('[data-pm-list="auto"]');
    // (Auto offers Ask too since 2026-12-21, the owner: "yes add ask to auto too"; it starts on Always allow and Ask is saved
    // in the Auto list.)
    assert.deepEqual(await page.$$eval(rd + " input[type=radio]", (o) => o.map((x) => x.value).sort()), ["allow", "ask", "deny"]);
    assert.equal(await page.$eval(rd + " input:checked", (x) => x.value), "allow");
    await pmPick(page, rd, "ask");
    await page.waitForFunction(() => /Reading files outside this chat's folders, Ask \(Auto\)/.test(document.querySelector(".cd-tl-saved").textContent));
    assert.equal(store.choices["auto:" + OUTSIDE_READ], "ask");
    if (process.env.PM_SHOT) await page.locator(rd).screenshot({ path: process.env.PM_SHOT });
    await pmPick(page, rd, "allow");
    await page.waitForFunction(() => /Reading files outside this chat's folders, Always allow \(Auto\)/.test(document.querySelector(".cd-tl-saved").textContent));
    const wr = '#cdPm-special .cd-tl-row[data-tool="special:outsideWrite"]';
    assert.deepEqual(await page.$$eval(wr + " input[type=radio]", (o) => o.map((x) => x.value).sort()), ["ask", "deny"]);
    assert.equal(await page.$eval(wr + " input:checked", (x) => x.value), "ask", "Ask in Auto to start");
    await pmPick(page, wr, "deny");
    await page.waitForFunction(() => /Changing files outside this chat's folders, Never \(Auto\)/.test(document.querySelector(".cd-tl-saved").textContent));
    assert.equal(store.choices["auto:special:outsideWrite"], "deny");
    await page.click('[data-pm-list="manual"]');
    assert.equal(await page.$eval(wr + " input:checked", (x) => x.value), "ask");
    // (Editing safety hook scripts: a special permission, Ask or Never, Ask in both lists; its old switch is gone.)
    assert.equal(await page.$("#cdTlHookCheck"), null);
    const hk = '#cdPm-special .cd-tl-row[data-tool="special:hookScripts"]';
    assert.deepEqual(await page.$$eval(hk + " input[type=radio]", (o) => o.map((x) => x.value).sort()), ["ask", "deny"]);
    assert.equal(await page.$eval(hk + " input:checked", (x) => x.value), "ask");
    await pmPick(page, hk, "deny");
    await page.waitForFunction(() => /Editing safety hook scripts, Never \(Manual\)/.test(document.querySelector(".cd-tl-saved").textContent));
    assert.equal(store.choices["special:hookScripts"], "deny");
    await page.click('[data-pm-list="auto"]');
    assert.equal(await page.$eval(hk + " input:checked", (x) => x.value), "ask", "Ask in Auto to start");
    await page.click('[data-pm-list="manual"]');
    await pmPick(page, '[data-pm-row="netReads"]', "allow");
    await page.waitForFunction(() => /network drives, Always allow/.test(document.querySelector(".cd-tl-saved").textContent));
    assert.equal(store.prefs.netReads, "allow");
    // (General: no Refuse instead of asking, and the rows that moved are gone from it.)
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "settings" })));
    await page.waitForSelector(".cd-set-page .cd-settings");
    for (const id of ["cdSetDeny", "cdSetOutsideReads", "cdSetNetReads"]) assert.equal(await page.$("#" + id), null, id);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PM14 the mode menu: Manual, Plan and Auto; Auto for a new chat; the phone width", { skip: !chromium && "playwright not installed" }, async () => {
  assert.match(JS, /LOCAL_MODE_ITEMS = \[\['default', 'Manual'/);
  assert.match(JS, /\['auto', 'Auto', /);
  assert.match(JS, /const LSC_FORM_MODES = \[\['default', 'Manual'\], \['plan', 'Plan'\], \['auto', 'Auto'\]\]/);
  assert.match(JS, /'Yes, and use Manual'/);
  const browser = await chromium.launch();
  try {
    const store = newStore();
    const { page, errors } = await open(browser, store, { scale: SHOTS ? 2 : 1 });
    await openPerms(page);
    const phone = await open(browser, newStore(), { width: 390, height: 844, scale: SHOTS ? 2 : 1 });
    await openPerms(phone.page);
    const over = await phone.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(over <= 1, "no sideways scroll at phone width: " + over);
    await shot(phone.page, "9-phone.png", ".cd-pm-top > .cd-sure-title");
    assert.deepEqual([...errors, ...phone.errors], []);
  } finally { await browser.close(); }
});
