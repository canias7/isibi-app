// THREE PERMISSION FIXES FROM THE LIVE TEST OF 2026-12-15 (the desktop app, Settings > Permissions and Manual mode).
//  1. "Changing files outside this chat's folders" (Special permissions) is Ask in Manual and in Auto to start, "as it always
//     asked"; Never refuses. In Auto, `touch /tmp/outside-perm.txt` ran with no card: Auto's command check (bashDecision)
//     returned "allow" before its path checks, and the safety checker approved it. Now the outside-folder check runs before
//     any command row's Always allow, the mode and the checker, in every mode but bypass (coder-perms.mjs outsideWriteOf).
//  2. The Write card asked twice ("Make this file in this chat's folder?" over "Do you want to make this edit to …?"). Now one
//     question, the reference app's own: "Do you want to create <name>?" / "Do you want to make this edit to <name>?".
//  3. A waiting card (then a window, .cd-permmodal) covered Settings and blocked every click there. It belongs to its chat: shown only while
//     that chat is on screen; the chat keeps waiting and its sidebar row shows a blue "Waiting for you" dot.
//   PF1-PF6  the real local runner with a scripted model and a scripted checker (no AI call)
//   PF7      outsideWriteOf on its own
//   PF8-PF10 the page in a real browser. PERMFIX_SHOTS=<dir> saves the screenshots (1280x800, scale 1).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, existsSync, statSync, readFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import path from "node:path";
import * as RUN from "../container/coder-local.mjs";
import { outsideWriteOf } from "../container/coder-perms.mjs";
import { startingChoices, changeToolChoice, SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS, CMD_ROWS, FOLDER_ROWS, SPECIAL_ROWS, LISTS, rowChoices, rowDefault } from "../container/coder-toolchoices.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.PERMFIX_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

// ── THE RUNNER ───────────────────────────────────────────────────────────────────────────────────────────────────────
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const CHECKER = /safety checker of Coder's auto mode/;
const OUT_WHY = /needs approval\. The path is outside the working directories for this session|resolves through a symlink to/;
async function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "permfix1215-")));
  const home = join(top, "home"), proj = join(top, "proj"), far = join(top, "far");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(far, { recursive: true });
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
    const project = "local-pf" + (++n);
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
    return { cards: ev.filter((e) => e.type === "permission").map((e) => String(e.why || "")), told: ev.filter((e) => e.type === "result").map((e) => String(e.output ?? e.text ?? "")).join("\n"), checker: box.checker };
  };
  return { top, home, proj, far, box, turn, done: async () => { try { await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); } };
}

test("PF1 Auto, the page's starting lists: a command that changes a file outside asks, however it is written; the checker is not asked", async () => {
  const c = await computer();
  try {
    const cases = [
      ["touch " + c.far + "/t.txt", join(c.far, "t.txt")],
      ["echo hi > " + c.far + "/r.txt", join(c.far, "r.txt")],
      ["echo hi | tee " + c.far + "/tee.txt", join(c.far, "tee.txt")],
      ["cp a.txt " + c.far + "/cp.txt", join(c.far, "cp.txt")],
      ["touch " + c.home + "/h.txt", join(c.home, "h.txt")],
      ["touch ~/tilde.txt", join(c.home, "tilde.txt")],
      ["mkdir " + c.far + "/newdir", join(c.far, "newdir")],
      ["cd " + c.far + " && touch cd.txt", join(c.far, "cd.txt")],
      ["chmod 600 " + c.far, ""],
    ];
    for (const [cmd, made] of cases) {
      const t = await c.turn("auto", [callTool("bash", { command: cmd })]);
      assert.equal(t.cards.length, 1, cmd + ": " + JSON.stringify(t.cards));
      assert.equal(t.checker, 0, cmd + ": the card is the question, not the checker");
      if (made) assert.ok(!existsSync(made), cmd + ": nothing was written after No");
    }
    // (The card names the path, in the same words Manual's card uses.)
    const one = await c.turn("auto", [callTool("bash", { command: "touch " + c.far + "/t.txt" })]);
    assert.match(one.cards[0], OUT_WHY);
    assert.ok(one.cards[0].includes(join(c.far, "t.txt")));
  } finally { await c.done(); }
});

test("PF2 Auto: Yes on the card runs it; inside the folder and in the chat's scratch folder nothing asks", async () => {
  const c = await computer();
  try {
    const yes = await c.turn("auto", [callTool("bash", { command: "touch " + c.far + "/yes.txt" })], { answer: "yes" });
    assert.equal(yes.cards.length, 1);
    assert.ok(existsSync(join(c.far, "yes.txt")), yes.told);
    for (const cmd of ["touch in.txt", "echo hi > in2.txt", "mkdir -p sub && cp a.txt sub/b.txt", "mkdir -p /tmp/coder-scratch && touch /tmp/coder-scratch/pf-ok.txt"]) {
      const t = await c.turn("auto", [callTool("bash", { command: cmd })]);
      assert.equal(t.cards.length, 0, cmd + ": " + JSON.stringify(t.cards));
    }
    assert.ok(existsSync(join(c.proj, "in.txt")) && existsSync(join(c.proj, "in2.txt")) && existsSync(join(c.proj, "sub", "b.txt")));
    // (A command that only reads outside: Auto's own Always allow for reads, no card.)
    const ro = await c.turn("auto", [callTool("bash", { command: "ls " + c.far })]);
    assert.equal(ro.cards.length, 0, JSON.stringify(ro.cards));
  } finally { rmSync("/tmp/coder-scratch/pf-ok.txt", { force: true }); await c.done(); }
});

test("PF3 Never refuses in Auto and in Manual, with no card and nothing written", async () => {
  const c = await computer();
  try {
    for (const [mode, k] of [["auto", "auto:special:outsideWrite"], ["default", "special:outsideWrite"]]) {
      for (const cmd of ["touch " + c.far + "/n.txt", "echo x > " + c.far + "/n.txt"]) {
        const t = await c.turn(mode, [callTool("bash", { command: cmd })], { page: { [k]: "deny" } });
        assert.equal(t.cards.length, 0, mode + " " + cmd + ": " + JSON.stringify(t.cards));
        assert.match(t.told, /Changing files outside this chat's folders is set to Never on the Permissions page/, mode);
        assert.ok(!existsSync(join(c.far, "n.txt")), mode + " " + cmd);
      }
    }
    // (Never on the outside row leaves inside commands alone.)
    const ok = await c.turn("auto", [callTool("bash", { command: "touch fine.txt" })], { page: { "auto:special:outsideWrite": "deny" } });
    assert.equal(ok.cards.length, 0); assert.ok(existsSync(join(c.proj, "fine.txt")));
  } finally { await c.done(); }
});

test("PF4 Manual with every command row on Always allow: outside still asks; Bypass does not", async () => {
  const c = await computer();
  try {
    const all = Object.fromEntries(CMD_ROWS.filter((r) => r.shell === "Bash" && !r.risky && !r.fixed).map((r) => [r.id, "allow"]));
    const m = await c.turn("default", [callTool("bash", { command: "touch " + c.far + "/m.txt" })], { page: all });
    assert.equal(m.cards.length, 1, JSON.stringify(m.cards)); assert.match(m.cards[0], OUT_WHY);
    const a = await c.turn("auto", [callTool("bash", { command: "touch " + c.far + "/m.txt" })], { page: Object.fromEntries(Object.entries(all).map(([k, v]) => ["auto:" + k, v])) });
    assert.equal(a.cards.length, 1, "Auto with the rows on Always allow: " + JSON.stringify(a.cards));
    assert.ok(!existsSync(join(c.far, "m.txt")));
    const b = await c.turn("bypassPermissions", [callTool("bash", { command: "touch " + c.far + "/b.txt" })]);
    assert.equal(b.cards.length, 0); assert.ok(existsSync(join(c.far, "b.txt")));
  } finally { await c.done(); }
});

test("PF5 a link inside the folder that leads out asks in Auto, naming where it lands", async () => {
  const c = await computer();
  try {
    symlinkSync(c.far, join(c.proj, "out"));
    const t = await c.turn("auto", [callTool("bash", { command: "touch out/l.txt" })]);
    assert.equal(t.cards.length, 1, JSON.stringify(t.cards));
    assert.match(t.cards[0], /resolves through a symlink to/);
    assert.ok(!existsSync(join(c.far, "l.txt")));
  } finally { await c.done(); }
});

test("PF6 the Write and Edit tools outside: one card in Auto and Manual; Never refuses", async () => {
  const c = await computer();
  try {
    const at = join(c.far, "w.txt");
    for (const mode of ["auto", "default"]) {
      const t = await c.turn(mode, [callTool("write", { path: at, content: "x" })]);
      assert.equal(t.cards.length, 1, mode + ": " + JSON.stringify(t.cards)); assert.ok(!existsSync(at), mode);
    }
    writeFileSync(at, "old\n");
    const e = await c.turn("auto", [callTool("edit", { path: at, old_string: "old", new_string: "new" })]);
    assert.equal(e.cards.length, 1, JSON.stringify(e.cards)); assert.equal(readFileSync(at, "utf8"), "old\n");
    const n = await c.turn("auto", [callTool("edit", { path: at, old_string: "old", new_string: "new" })], { page: { "auto:special:outsideWrite": "deny" } });
    assert.equal(n.cards.length, 0); assert.match(n.told, /set to Never on the Permissions page/); assert.equal(readFileSync(at, "utf8"), "old\n");
  } finally { await c.done(); }
});

test("PF7 outsideWriteOf: what it finds and what it leaves alone", () => {
  const o = { cwd: "/w/proj", workdirs: ["/w/proj"], home: "/home/ana", scratch: ["/tmp/coder-scratch/c1"] };
  const out = (cmd, extra = {}) => outsideWriteOf(cmd, { ...o, ...extra });
  assert.equal(out("touch /tmp/x").path, "/tmp/x");
  assert.equal(out("echo hi > /root/y").path, "/root/y");
  assert.equal(out("touch ~/z").path, "/home/ana/z");
  assert.equal(out("cp a.txt /etc/q").path, "/etc/q");
  assert.equal(out("touch -- /tmp/dd").path, "/tmp/dd");
  assert.equal(out("cd /tmp && touch c.txt").path, "/tmp");
  assert.match(out("touch /tmp/x").why, /^touch in '\/tmp\/x' needs approval/);
  for (const cmd of ["touch a.txt", "echo hi > b.txt", "ls /etc", "cat /etc/hosts", "touch /tmp/coder-scratch/c1/s.txt", "npm test", "git status"]) assert.equal(out(cmd), null, cmd);
  // (The owner's own Edit rule for the place opens it, as in Manual; the page's rules do not.)
  assert.equal(out("touch /tmp/x", { rules: { allow: ["Edit(//tmp/**)"] } }), null);
  assert.equal(out("touch /tmp/x", { rules: { allow: ["Bash", "Edit"], toolChoices: { ruled: ["Bash", "Edit"] } } }).path, "/tmp/x");
});

// ── THE PAGE ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const forLists = (r) => ({ ...r, offer: Object.fromEntries(LISTS.map((l) => [l, rowChoices(r, l)])), start: Object.fromEntries(LISTS.map((l) => [l, rowDefault(r, l)])) });
async function openChat(browser, card, { width = 1280, height = 800 } = {}) {
  const ORIGIN = "https://gofarther.test", at = Date.now();
  const project = () => ({ id: "c1", title: "Permission test", repo: "ana/notes", base: "main", branch: "fix/notes", status: "running", mode: "default", turn: 1, at });
  const other = { id: "c2", title: "Another chat", repo: "ana/notes", base: "main", branch: "x", status: "idle", at: at - 5000 };
  const store = { choices: {} };
  const api = (m, p, body) => {
    if (p === "/api/coder/projects/c1/state") return [200, { running: true, events: [], next: 1, project: { ...project(), now: Date.now() } }];
    if (p === "/api/coder/tool-choices") {
      if (m === "POST") { const r = changeToolChoice(store.choices, body.id, body.value, body.list || "manual"); if (!r.error) store.choices = r.choices; }
      return [200, { ok: true, rows: SHOWN_TOOL_ROWS.map(forLists), groups: SHOWN_TOOL_GROUPS, commands: CMD_ROWS.map(forLists), folders: FOLDER_ROWS.map(forLists), special: SPECIAL_ROWS.map(forLists), lists: LISTS, choices: store.choices }];
    }
    return [200, {
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects: [project(), other] },
      "GET /api/coder/projects/c1": { project: project(), events: [{ type: "user", text: "Make perm-ask.txt", at }, { ...card, at }], queue: [] },
      "GET /api/coder/settings": { prefs: {} },
      "GET /api/coder/permissions": { rules: { allow: [], ask: [], deny: [], dirs: [] } },
      "GET /api/coder/connectors": { connectors: [] },
    }[m + " " + p] || {}];
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: "block", colorScheme: "light", deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route(ORIGIN + "/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) { let b = {}; try { b = JSON.parse(route.request().postData() || "{}"); } catch { b = {}; } const [status, j] = api(m, u.pathname, b); return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(j) }); }
    const file = path.join(PUB, u.pathname === "/" || /^\/(plugins|settings|schedule)(\/|$)/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('.cd-permin .cd-pl.is-live[data-perm="' + card.pid + '"]', { timeout: 15000 });
  return { page, errors, ctx };
}
const CREATE = { type: "permission", pid: "pw", id: "w1", tool: "write", path: "/Users/ana/notes/perm-ask.txt", change: { kind: "create", lines: ["+ask me"], add: 1, del: 0 }, why: "Do you want to make this edit to perm-ask.txt?" };
const EDIT = { type: "permission", pid: "pe", id: "e1", tool: "edit", path: "/Users/ana/notes/perm-ask.txt", change: { kind: "update", lines: ["@@ -1 +1 @@", "-ask me", "+asked"], add: 1, del: 1 }, why: "Do you want to make this edit to perm-ask.txt?" };
// (Whether the element is behind an open page: what is under its middle belongs to the page, or it has no box at all.)
const underPage = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); if (!r.width || !r.height) return true; const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!(t && t.closest(".cd-page")); }, sel);
const shown = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0; }, sel);

test("PF8 the Write card asks one question: \"Do you want to create perm-ask.txt?\"", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors, ctx } = await openChat(browser, CREATE);
    const l = page.locator('.cd-permin .cd-pl.is-live[data-perm="pw"]');
    assert.match(await l.locator(".cd-pl-t").innerText(), /^Create perm-ask\.txt/);
    assert.equal(await l.locator(".cd-pl-q").innerText(), "Do you want to create perm-ask.txt?");
    const text = await l.innerText();
    assert.equal(text.split("Do you want").length - 1, 1, "one question: " + text);
    assert.ok(!/Make this file|in this chat's folder/.test(text), text);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, "fix2-write-card-one-question.png") });
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});

test("PF9 the Edit card asks one question: \"Do you want to make this edit to perm-ask.txt?\"", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors, ctx } = await openChat(browser, EDIT);
    const l = page.locator('.cd-permin .cd-pl.is-live[data-perm="pe"]');
    assert.equal(await l.locator(".cd-pl-q").innerText(), "Do you want to make this edit to perm-ask.txt?");
    assert.equal((await l.innerText()).split("Do you want").length - 1, 1);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, "fix2-edit-card-one-question.png") });
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});

test("PF10 a waiting card stays with its chat: not over Settings, Permissions (which takes clicks); back in the chat it waits again; the row says Waiting for you", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors, ctx } = await openChat(browser, CREATE);
    // (The chat's sidebar row: the blue "Waiting for you" dot, not the working one.)
    await page.waitForSelector('.gf-item[data-chat="c1"] .gf-dot.is-wait[data-tip="Waiting for you"]', { timeout: 10000 });
    assert.equal(await page.locator('.gf-item[data-chat="c2"] .gf-dot').count(), 0);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, "fix3-chat-waiting.png") });
    // Settings > Permissions.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "permissions" })));
    await page.waitForSelector(".cd-pm .cd-pm-sec");
    // (2026-12-15, inlinecard-1215: the ask is in the chat, under the Settings page, never over it.)
    assert.equal(await underPage(page, ".cd-permin"), true, "the ask is not over Settings");
    assert.equal(await page.locator(".cd-permin").count(), 1, "the chat keeps waiting: its ask is still there");
    // (A click on the page lands on the page: the Special permissions chip scrolls to its section.)
    const chip = page.locator(".cd-pm-chip", { hasText: "Special permissions" });
    const hit = await chip.evaluate((el) => { const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!top && (top === el || el.contains(top)); });
    assert.ok(hit, "the chip is what is under the pointer");
    await chip.click({ timeout: 3000 });
    // (Focus stays on the page: the ask's focus trap gives way while the window is hidden. Permissions is its own page, from
    // the sidebar's More menu, since 2026-12-17.)
    await page.locator('.cd-pm-fold[data-pm-fold="special"] > .cd-pm-fh').focus();
    assert.ok(await page.evaluate(() => !!document.activeElement && !!document.activeElement.closest('.cd-page[data-page="permissions"]')), "focus stays on the Permissions page");
    if (SHOTS) await page.screenshot({ path: join(SHOTS, "fix3-settings-permissions-clickable.png") });
    // Back to the chat: the ask is shown again, still waiting.
    await page.locator(".cd-page-back").click();
    await page.waitForFunction(() => { const e = document.querySelector(".cd-permin"); return !!e && e.getClientRects().length > 0; }, null, { timeout: 10000 });
    assert.equal(await page.locator('.cd-permin .cd-pl.is-live[data-perm="pw"]').count(), 1);
    // (A page beside the sidebar, Schedule: no window over it either; the row shows the chat waits.)
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "schedule" })));
    await page.waitForSelector('.cd-page[data-page="schedule"]', { timeout: 10000 });
    assert.equal(await underPage(page, ".cd-permin"), true, "the ask is not over Schedule");
    assert.equal(await shown(page, '.gf-item[data-chat="c1"] .gf-dot.is-wait'), true, "the row's Waiting for you dot shows");
    if (SHOTS) await page.screenshot({ path: join(SHOTS, "fix3-schedule-row-waiting.png") });
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});
