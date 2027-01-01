// THE MEMORY PAGE EDITS (owner, 2026-12-16: "SURE LET IT EDIT TOO"; it was view only). As the reference app's /memory: any
// instruction file opens to edit, a missing personal or project one is listed and created on Save; rules and auto memory notes
// can be deleted; a file changed on disk since it was opened is not saved over without asking (its desktop file pane). Edit on
// the open item turns it into a text area of the whole file with Save and Cancel; "+ New rule" by Personal and by the folder.
// In the browser below, the desktop app's bridge calls the real desktop/memory.js on a temporary disk.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { userInstructions } from "../container/coder-local.mjs";

const require = createRequire(import.meta.url);
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const DARK = readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");
const LOCAL = readFileSync(new URL("../container/coder-local.mjs", import.meta.url), "utf8");
const { makeMemory, memoryDir } = require("../desktop/memory.js");
const FN = PAGE.slice(PAGE.indexOf("async function showMemory()"), PAGE.indexOf("// CONNECTORS (MCP), ONE LIST PER PERSON"));

test("MEP1 the page's code: writes through the desktop app only; switches, never tick boxes; no reference app's name; styles in both themes", () => {
  assert.ok(FN.length > 5000);
  assert.match(FN, /const editApi = DESKTOP_LOCAL && typeof DESKTOP_LOCAL\.memWrite === 'function' && typeof DESKTOP_LOCAL\.memDelete === 'function' \? DESKTOP_LOCAL : null;/);
  assert.match(FN, /editApi\.memWrite\(\{ folder: folder \|\| '', where: f\.where, name, text: e\.text, base: f\.isNew \? null : e\.base, check: !force \}\)/);
  assert.match(FN, /editApi\.memDelete\(/);
  assert.doesNotMatch(FN, /localCall\('POST'|method: 'POST'|memorySave/);
  for (const x of FN.match(/<input type="checkbox"[^>]*/g) || []) assert.match(x, /class="cd-switch" role="switch"/);
  assert.match(FN, /Open the desktop app to change this\./);
  assert.match(FN, /Update the desktop app to change this\./);
  assert.doesNotMatch(FN, /Claude|Anthropic/);
  assert.doesNotMatch(FN, /[\u{1F300}-\u{1FAFF}]/u, "no emoji");
  for (const c of [".cd-mem-edit", ".cd-mem-btn", ".cd-mem-new", ".cd-mem-warn", ".cd-mem-primary", ".cd-mem-name"]) { assert.ok(CSS.includes(c + " {"), c); assert.ok(DARK.includes(c), c + " dark"); }
});

test("MEP2 a change is used from the next message: the runner reads the person's files again at every turn", () => {
  // (container/coder-local.mjs: the /turn branch calls userInstructions; server.mjs reads the folder's files per job.)
  assert.match(LOCAL, /if \(p === "\/turn" && body && typeof body === "object"\) \{\n(?:\s+if \(Array[^\n]+\n)?\s+const now = userSettings\(realHome\), mine = userInstructions\(realHome\);/);
  const home = mkdtempSync(path.join(tmpdir(), "mep2-"));
  try {
    const m = makeMemory({ home, isTrusted: () => false });
    m.write({ where: "personal", text: "First.", base: null });
    assert.equal(userInstructions(home).personal, "First.");
    m.write({ where: "personal", text: "Second.", base: "First." });
    m.write({ where: "rule", name: "tone.md", text: "Be brief.", base: null });
    assert.deepEqual(userInstructions(home), { personal: "Second.", rules: { "tone.md": "Be brief." } });
  } finally { rmSync(home, { recursive: true, force: true }); }
});

// ── IN THE BROWSER ──────────────────────────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const SHOT = process.env.MEMEDIT_SHOTS || "";
const shot = async (p, name) => { if (SHOT) await p.screenshot({ path: path.join(SHOT, "memedit-1216-" + name + ".png") }); };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', name: () => 'Ana', provider: () => 'google', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => true, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";

function disk() {
  const d = realpathSync.native(mkdtempSync(path.join(tmpdir(), "mep-"))), home = path.join(d, "home"), shop = path.join(d, "shop");
  mkdirSync(home); mkdirSync(shop);
  const m = makeMemory({ home, isTrusted: (f) => f === shop, env: {} });
  const mem = memoryDir(home, shop); mkdirSync(mem, { recursive: true });
  writeFileSync(path.join(mem, "MEMORY.md"), "- [Tests](tests.md): run with npm test\n");
  writeFileSync(path.join(mem, "tests.md"), "---\nname: How to run the tests\ndescription: npm test from the shop folder\ntype: project\n---\nRun npm test from the shop folder.\n");
  return { d, home, shop, mem, m };
}
// (The desktop app's bridge: memory, instructions, memWrite and memDelete answered by the real memory.js in Node.)
const bridge = (shop, { writer = true } = {}) => `(() => {
  window.__calls = [];
  window.__recent = [{ path: ${JSON.stringify(shop)}, label: ${JSON.stringify(shop)}, name: 'shop', trusted: true }];
  const mem = (k, o) => window.__mem(k, JSON.stringify(o || {})).then((x) => JSON.parse(x));
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }),
    recent: async () => window.__recent.slice(),
    memory: (o) => mem('list', o), instructions: (o) => mem('instructions', o),
    ${writer ? "memWrite: (o) => mem('write', o), memDelete: (o) => mem('remove', o)," : ""}
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (o) => { window.__calls.push(['call', o.method, o.path.split('?')[0], o.body]); return { status: 200, body: { ok: true, running: false, events: [], next: 0 } }; } },
    scheduled: { list: async () => [], create: async () => ({ ok: true }), edit: async () => ({ ok: true }), setEnabled: async () => ({ ok: true }), remove: async () => ({ ok: true, chats: [] }), runNow: async () => ({ ok: true }), started: async () => true, failed: async () => true, ended: async () => true, ready: async () => true, onRun: () => () => {} } };
})();`;

async function site(browser, dk, { desk = true, writer = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block", colorScheme: "light" });
  const LOCALP = { id: "local-shop1", name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: dk ? dk.shop : "/x", mode: "default", turn: 2, at: Date.now(), status: "idle" };
  if (desk) {
    await ctx.exposeFunction("__mem", (k, o) => { const a = JSON.parse(o); const r = k === "list" ? dk.m.list(a.folder) : k === "instructions" ? dk.m.instructions(a.folder) : k === "write" ? dk.m.write(a) : dk.m.remove(a); return JSON.stringify(r); });
    await ctx.addInitScript(bridge(dk.shop, { writer }));
  }
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-shop1";
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { projects: desk ? [{ id: "local-shop1", title: "Fix the cart", repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now() }] : [] },
        ["GET " + P]: { project: LOCALP, events: [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Fixed the cart total." }], messages: [], queue: [] },
        "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] }, "GET /api/coder/push": { configured: true, subs: [] },
      };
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
  if (desk) { await p.click('.gf-item[data-chat="local-shop1"]'); await p.waitForSelector("#cdIn"); }
  await p.click("#cdSideMemory");
  await p.waitForSelector(".cd-memory [data-tab=auto]", { timeout: 15000 });
  return { ctx, p, errors };
}
const pane = (p) => p.textContent(".cd-mem-pane");
const type = async (p, sel, text) => { await p.fill(sel, text); };
const sure = async (p, yes) => { await p.waitForSelector(".cd-sure-ask"); const t = await p.textContent(".cd-sure-ask"); await p.click(yes ? ".cd-sure-ask .cd-sure-yes" : ".cd-sure-ask .cd-sure-no"); await p.waitForFunction(() => !document.querySelector(".cd-sure-ask")); return t; };
const read = (f) => readFileSync(f, "utf8");

test("MEP3 browser: personal and project instructions are created and edited; + New rule, personal and the folder's; Delete; Cancel asks", skip, async () => {
  const dk = disk(), browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, dk);
    const personal = path.join(dk.home, ".coder", "CODER.md");
    // Nothing written yet: listed, and Edit creates it (the reference app: "selecting one that doesn't exist yet creates it first").
    assert.match(await p.textContent(".cd-mem-list"), /^Personal\+ New rulePersonal instructionsAlwaysNot written yet/);
    assert.match(await p.textContent(".cd-mem-list"), /shop\+ New ruleProject instructionsAlwaysNot written yet$/);
    assert.match(await pane(p), /Personal instructions[\s\S]*Saved in ~\/\.coder\/CODER\.md on this computer[\s\S]*Not written yet\./);
    assert.deepEqual(await p.$$eval(".cd-mem-acts button", (xs) => xs.map((x) => x.textContent)), ["Edit"]);
    await shot(p, "view");
    await p.click("#cdMemEditBtn");
    assert.equal(await p.$eval("#cdMemEdit", (x) => [x.tagName, x.value, document.activeElement === x].join()), "TEXTAREA,,true");
    await type(p, "#cdMemEdit", "Answer in plain words.\nKeep it short.\n");
    await shot(p, "edit");
    await p.click("#cdMemSave");
    await p.waitForSelector(".cd-mem-saved");
    assert.equal(read(personal), "Answer in plain words.\nKeep it short.\n");
    assert.match(await pane(p), /Personal instructionsSavedEdit[\s\S]*Answer in plain words\.\nKeep it short\./);
    assert.match(await p.textContent(".cd-mem-list"), /Personal instructionsAlwaysAnswer in plain words\./);
    await shot(p, "saved");
    // Edit again; Cancel with changes asks; Escape with none leaves the edit.
    await p.click("#cdMemEditBtn");
    assert.equal(await p.$eval("#cdMemEdit", (x) => x.value), "Answer in plain words.\nKeep it short.\n");
    await type(p, "#cdMemEdit", "Changed my mind.");
    await p.click("#cdMemCancel");
    assert.match(await sure(p, false), /Leave without saving\?Your changes will be lost\.Keep editing/);
    assert.equal(await p.$eval("#cdMemEdit", (x) => x.value), "Changed my mind.", "kept");
    await p.click("[data-mem='proj:CODER.md']");
    assert.match(await sure(p, true), /Leave without saving\?Your changes will be lost\.Keep editing/);
    assert.equal(read(personal), "Answer in plain words.\nKeep it short.\n");
    // The folder's CODER.md: created in the folder.
    assert.match(await pane(p), /Project instructions[\s\S]*Saved in CODER\.md in this folder[\s\S]*Not written yet\./);
    await p.click("#cdMemEditBtn");
    await type(p, "#cdMemEdit", "# Shop\nRun npm test before you finish.\n");
    await p.click("#cdMemSave");
    await p.waitForSelector(".cd-mem-saved");
    assert.equal(read(path.join(dk.shop, "CODER.md")), "# Shop\nRun npm test before you finish.\n");
    // + New rule, personal: a name and its text.
    await p.click("[data-new='rule']");
    assert.match(await pane(p), /New rule[\s\S]*Saved in ~\/\.coder\/rules\/ on this computer/);
    assert.equal(await p.$eval("#cdMemName", (x) => document.activeElement === x), true);
    await p.click("#cdMemSave");
    assert.match(await p.textContent(".cd-mem-warn"), /Give the rule a name/);
    await type(p, "#cdMemName", "../errors");
    await type(p, "#cdMemEdit", "Return JSON errors.\n");
    await p.click("#cdMemSave");
    assert.match(await p.textContent(".cd-mem-warn"), /Give the rule a name/, "no .. in a rule's name");
    await type(p, "#cdMemName", ".hidden/errors");
    await p.click("#cdMemSave");
    assert.match(await p.textContent(".cd-mem-warn"), /Give the rule a name/, "no hidden folder");
    await type(p, "#cdMemName", "Plain words");
    await shot(p, "new-rule");
    await p.click("#cdMemSave");
    await p.waitForSelector(".cd-mem-saved");
    assert.equal(read(path.join(dk.home, ".coder", "rules", "Plain-words.md")), "Return JSON errors.\n");
    assert.equal(await p.$eval(".cd-mem-item.on", (x) => x.getAttribute("data-mem")), "rule:Plain-words.md");
    // + New rule, personal, in a sub folder (2026-12-16: chats read ~/.coder/rules' sub folders too).
    await p.click("[data-new='rule']");
    await type(p, "#cdMemName", "frontend/style");
    await type(p, "#cdMemEdit", "Small buttons.\n");
    await p.click("#cdMemSave");
    await p.waitForSelector(".cd-mem-saved");
    assert.equal(read(path.join(dk.home, ".coder", "rules", "frontend", "style.md")), "Small buttons.\n");
    assert.equal(await p.$eval(".cd-mem-item.on", (x) => x.getAttribute("data-mem")), "rule:frontend/style.md");
    assert.equal(userInstructions(dk.home).rules["frontend/style.md"], "Small buttons.\n", "and the chats read it");
    // + New rule, the folder's, in a sub folder, with paths.
    await p.click("[data-new='prule']");
    await type(p, "#cdMemName", "api/errors.md");
    await type(p, "#cdMemEdit", "---\npaths: src/api/**\n---\nReturn JSON errors.\n");
    await p.click("#cdMemSave");
    await p.waitForSelector(".cd-mem-saved");
    assert.equal(read(path.join(dk.shop, ".coder", "rules", "api", "errors.md")), "---\npaths: src/api/**\n---\nReturn JSON errors.\n");
    assert.match(await pane(p), /Errors[\s\S]*Applies to src\/api\/\*\*[\s\S]*Saved in \.coder\/rules\/api\/errors\.md in this folder/);
    // A new rule whose name is taken is not written over.
    await p.click("[data-new='prule']");
    await type(p, "#cdMemName", "api/errors");
    await type(p, "#cdMemEdit", "Other.");
    await p.click("#cdMemSave");
    assert.match(await p.textContent(".cd-mem-warn"), /A rule named api\/errors\.md is already there/);
    assert.equal(await p.$("#cdMemOver"), null);
    await p.click("#cdMemCancel");
    await sure(p, true);
    // Delete: asks, then the file is gone and the list follows.
    await p.click("[data-mem='prule:api/errors.md']");
    await p.click("#cdMemDel");
    assert.match(await sure(p, false), /Delete this rule\?This deletes \.coder\/rules\/api\/errors\.md in shop on this computer\. This can’t be undone\./);
    assert.equal(existsSync(path.join(dk.shop, ".coder", "rules", "api", "errors.md")), true, "Cancel keeps it");
    await p.click("#cdMemDel");
    await sure(p, true);
    await p.waitForFunction(() => !document.querySelector("[data-mem='prule:api/errors.md']"));
    assert.equal(existsSync(path.join(dk.shop, ".coder", "rules", "api", "errors.md")), false);
    // Instructions are not deleted from here: no Delete on them.
    await p.click("[data-mem='personal']");
    assert.equal(await p.$("#cdMemDel"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); rmSync(dk.d, { recursive: true, force: true }); }
});

test("MEP4 browser: a file changed on disk since it was opened: a warning, Save over it or Discard my changes", skip, async () => {
  const dk = disk(), browser = await chromium.launch();
  try {
    mkdirSync(path.join(dk.home, ".coder"), { recursive: true }); writeFileSync(path.join(dk.home, ".coder", "CODER.md"), "Be brief.\n");
    const { p, errors } = await site(browser, dk);
    const f = path.join(dk.home, ".coder", "CODER.md");
    await p.click("#cdMemEditBtn");
    await type(p, "#cdMemEdit", "Mine.\n");
    writeFileSync(f, "Changed in another editor.\n");
    await p.click("#cdMemSave");
    await p.waitForSelector(".cd-mem-warn");
    assert.match(await p.textContent(".cd-mem-warn"), /This file changed on this computer since you opened it\.Discard my changesSave over it/);
    assert.equal(read(f), "Changed in another editor.\n");
    assert.equal(await p.$eval("#cdMemEdit", (x) => x.value), "Mine.\n", "what was typed stays");
    await shot(p, "changed");
    await p.click("#cdMemOver");
    await p.waitForSelector(".cd-mem-saved");
    assert.equal(read(f), "Mine.\n");
    // Again, and this time Discard: the page shows the file as it is now.
    await p.click("#cdMemEditBtn");
    await type(p, "#cdMemEdit", "Mine again.\n");
    writeFileSync(f, "Theirs.\n");
    await p.click("#cdMemSave");
    await p.waitForSelector("#cdMemDiscard");
    await p.click("#cdMemDiscard");
    await p.waitForFunction(() => !document.querySelector("#cdMemEdit"));
    assert.match(await pane(p), /Theirs\./);
    assert.equal(read(f), "Theirs.\n");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); rmSync(dk.d, { recursive: true, force: true }); }
});

test("MEP5 browser: an auto memory note is edited as its whole file and deleted; the auto memory bar stays as it is", skip, async () => {
  const dk = disk(), browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, dk);
    await p.click(".cd-memory [data-tab=auto]");
    await p.waitForSelector("[data-mem='mem:tests.md']");
    await p.click("[data-mem='mem:tests.md']");
    assert.deepEqual(await p.$$eval(".cd-mem-acts button", (xs) => xs.map((x) => x.textContent)), ["Delete", "Edit"]);
    assert.match(await p.textContent(".cd-mem-bar"), /^Auto memory for shopAll folders…$/);
    await p.click("#cdMemEditBtn");
    assert.equal(await p.$eval("#cdMemEdit", (x) => x.value), read(path.join(dk.mem, "tests.md")), "the front matter too");
    await type(p, "#cdMemEdit", "---\nname: How to run the tests\ndescription: npm test from the shop folder\ntype: project\n---\nRun npm test -- --watch=false from the shop folder.\n");
    await shot(p, "memory-edit");
    await p.click("#cdMemSave");
    await p.waitForSelector(".cd-mem-saved");
    assert.match(read(path.join(dk.mem, "tests.md")), /--watch=false/);
    assert.match(await pane(p), /How to run the tests[\s\S]*Run npm test -- --watch=false/);
    await p.click("#cdMemDel");
    assert.match(await sure(p, true), /Delete this memory\?Coder forgets this about shop: tests\.md is deleted on this computer\./);
    await p.waitForFunction(() => !document.querySelector("[data-mem='mem:tests.md']"));
    assert.equal(existsSync(path.join(dk.mem, "tests.md")), false);
    assert.match(await pane(p), /Open a memory\./);
    // The index can be edited, but there is no New memory: Coder writes those.
    await p.click("[data-mem='mem:MEMORY.md']");
    assert.ok(await p.$("#cdMemEditBtn"));
    assert.equal(await p.$("[data-new]"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); rmSync(dk.d, { recursive: true, force: true }); }
});

test("MEP5b browser: every memory is listed, and one too long to show says so, with no Edit (FC16, 2026-12-22)", skip, async () => {
  const dk = disk(), browser = await chromium.launch();
  try {
    writeFileSync(path.join(dk.mem, "long_notes.md"), "x".repeat(200_001));
    for (let i = 0; i < 110; i++) writeFileSync(path.join(dk.mem, "n" + String(i).padStart(3, "0") + ".md"), "---\nname: Note " + i + "\n---\nn\n");
    const { p, errors } = await site(browser, dk);
    await p.click(".cd-memory [data-tab=auto]");
    await p.waitForSelector("[data-mem='mem:long_notes.md']");
    assert.equal(await p.$$eval("[data-mem^='mem:']", (x) => x.length), 113);
    assert.match(await p.textContent("[data-mem='mem:long_notes.md']"), /Long notes.*too long to show here/);
    await p.click("[data-mem='mem:long_notes.md']");
    assert.match(await pane(p), /It is too long to show here \(over 200,000 characters\)\. Open the file on this computer to see it\./);
    assert.deepEqual(await p.$$eval(".cd-mem-acts button", (xs) => xs.map((x) => x.textContent)), ["Delete"]);
    if (process.env.UNDO_SHOTS) await p.screenshot({ path: path.join(process.env.UNDO_SHOTS, "code-1222-memory-long.png") });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); rmSync(dk.d, { recursive: true, force: true }); }
});

test("MEP6 browser: no desktop app, or one built before the writer: nothing can be changed, and the page says why", skip, async () => {
  const browser = await chromium.launch();
  try {
    { const { p, errors } = await site(browser, null, { desk: false });
      assert.equal(await pane(p), "Open the desktop app to change this.");
      assert.equal(await p.$$eval(".cd-mem-pane button, .cd-memory textarea, .cd-memory [data-new]", (xs) => xs.length), 0);
      await shot(p, "browser");
      assert.deepEqual(errors, []); }
    const dk = disk();
    try {
      const { p, errors } = await site(browser, dk, { writer: false });
      assert.match(await p.textContent(".cd-mem-acts"), /Update the desktop app to change this\.Edit/);
      assert.equal(await p.$eval(".cd-mem-acts button", (x) => x.disabled), true);
      assert.equal(await p.$$eval(".cd-memory [data-new], .cd-memory textarea", (xs) => xs.length), 0);
      assert.deepEqual(errors, []);
    } finally { rmSync(dk.d, { recursive: true, force: true }); }
  } finally { await browser.close(); }
});
