// THE MEMORY SCREEN'S LIMITS (2026-12-22): unsaved changes when you leave, 50 folders, hundreds of memories, odd names and
// texts, files changed, deleted or damaged outside while open, a full disk. The real desktop/memory.js on a temporary disk,
// alone and behind the page in a real browser.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, readdirSync, realpathSync, chmodSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { site } from "./local-safe-1202-page.mjs";

const require = createRequire(import.meta.url);
const { makeMemory, memoryDir, FILE_MAX } = require("../desktop/memory.js");
const WIN = process.platform === "win32";
function disk(n = 1) {
  const d = realpathSync.native(mkdtempSync(path.join(tmpdir(), "meml-"))), home = path.join(d, "home"); mkdirSync(home);
  const folders = Array.from({ length: n }, (_, i) => path.join(d, "shop" + (i || ""))); folders.forEach((f) => mkdirSync(f));
  const mem = memoryDir(home, folders[0]); mkdirSync(mem, { recursive: true });
  writeFileSync(path.join(mem, "MEMORY.md"), "- [Tests](tests.md): npm test\n");
  writeFileSync(path.join(mem, "tests.md"), "---\nname: The tests\ndescription: npm test\ntype: project\n---\nRun npm test.\n");
  return { d, home, folders, shop: folders[0], mem, m: makeMemory({ home, isTrusted: (f) => folders.includes(f), env: {} }), done: () => rmSync(d, { recursive: true, force: true }) };
}

test("ML1 a save leaves one whole file and nothing beside it, and keeps the file's permissions", () => {
  const k = disk(); try {
    const f = path.join(k.shop, "CODER.md"); writeFileSync(f, "old"); if (!WIN) chmodSync(f, 0o640);
    assert.equal(k.m.write({ where: "project", folder: k.shop, name: "CODER.md", text: "new", base: "old" }).ok, true);
    assert.equal(readFileSync(f, "utf8"), "new"); assert.deepEqual(readdirSync(k.shop), ["CODER.md"]);
    if (!WIN) assert.equal(statSync(f).mode & 0o777, 0o640);
  } finally { k.done(); }
});
test("ML2 a full disk leaves the old text and says so", () => {
  const k = disk(), fs = require("node:fs"), was = fs.writeFileSync; try {
    const f = path.join(k.mem, "tests.md"), old = readFileSync(f, "utf8");
    // (As a full disk does it: the file is opened, and so emptied, before the write fails.)
    fs.writeFileSync = (p, t, o) => { was(p, "", o); const e = new Error("ENOSPC: no space left on device, write"); e.code = "ENOSPC"; throw e; };
    const r = k.m.write({ where: "auto", folder: k.shop, name: "tests.md", text: "new", base: old });
    fs.writeFileSync = was;
    assert.deepEqual([r.ok, r.why], [false, "The disk is full, so nothing was saved."]);
    assert.equal(readFileSync(f, "utf8"), old); assert.deepEqual(readdirSync(k.mem).sort(), ["MEMORY.md", "project.json", "tests.md"].filter((n) => existsSync(path.join(k.mem, n))));
  } finally { fs.writeFileSync = was; k.done(); }
});
test("ML3 a memory changed since it was shown is not deleted; unchanged, or with no text given, it is", () => {
  const k = disk(); try {
    const f = path.join(k.mem, "tests.md"), seen = readFileSync(f, "utf8"); writeFileSync(f, "newer");
    const r = k.m.remove({ where: "auto", folder: k.shop, name: "tests.md", base: seen });
    assert.deepEqual([r.ok, r.changed, readFileSync(f, "utf8")], [false, true, "newer"]);
    assert.equal(k.m.remove({ where: "auto", folder: k.shop, name: "tests.md", base: "newer" }).ok, true); assert.equal(existsSync(f), false);
    assert.deepEqual(k.m.remove({ where: "auto", folder: k.shop, name: "tests.md", base: "newer" }), { ok: true, gone: true });
    assert.equal(k.m.remove({ where: "auto", folder: k.shop, name: "MEMORY.md" }).ok, true, "an app's page from before sends none");
  } finally { k.done(); }
});
test("ML4 a file whose name can't be a memory's is said, with why; hidden files and folders aren't", () => {
  const k = disk(); try {
    for (const n of ["my notes.md", "café.md", ".hidden.md", "notes.txt"]) writeFileSync(path.join(k.mem, n), "x");
    mkdirSync(path.join(k.mem, "a folder.md"));
    const r = k.m.list(k.shop);
    assert.deepEqual(Object.keys(r.files), ["MEMORY.md", "tests.md"]);
    assert.deepEqual(r.skipped.map((x) => x.name).sort(), ["café.md", "my notes.md"]);
    assert.ok(r.skipped.every((x) => /Rename it/.test(x.why)));
  } finally { k.done(); }
});

let chromium = null; try { ({ chromium } = require("playwright")); } catch { /* none here */ }
async function withPage(k, f, size) {
  const browser = await chromium.launch(), real = browser.newContext.bind(browser);
  const over = `(() => { const L = window.gofartherDesktop.local, m = (k, o) => window.__mem(k, JSON.stringify(o || {})).then((x) => JSON.parse(x));
    L.recent = async () => ${JSON.stringify(k.folders.map((p) => ({ path: p, label: p, name: path.basename(p), trusted: true })))};
    L.memory = (o) => m('list', o); L.instructions = (o) => m('instructions', o); L.memWrite = (o) => m('write', o); L.memDelete = (o) => m('remove', o); })();`;
  browser.newContext = async (c) => { const ctx = await real(c); await ctx.exposeFunction("__mem", (w, o) => { const a = JSON.parse(o); return JSON.stringify(w === "list" ? k.m.list(a.folder) : w === "instructions" ? k.m.instructions(a.folder) : k.m[w](a)); }); const add = ctx.addInitScript.bind(ctx); ctx.addInitScript = async (s) => { await add(s); await add(over); }; return ctx; };
  try { const { p, errors } = await site(browser, size); await f(p); assert.deepEqual(errors, []); } finally { await browser.close(); k.done(); }
}
const live = (name, k, f, size) => test(name, { timeout: 60000, skip: !chromium && "no browser here" }, () => withPage(k(), f, size));
const openMem = async (p) => { await p.click("#cdSideMemory"); await p.waitForSelector(".cd-memory [data-tab=auto]"); };
const pick = async (p, name) => { await p.click("#cdMemRepo"); await p.locator("[data-folder]", { has: p.locator("b", { hasText: new RegExp("^" + name + "$") }) }).click(); await p.waitForFunction((n) => document.querySelector("#cdMemRepo b").textContent === n, name); };
let K = null; const kd = (n) => () => (K = disk(n));

live("ML5 unsaved changes are kept when you leave Memory (another page, Back to chat, Memory again) and come back with a line saying so; Cancel drops them", kd(), async (p) => {
  await openMem(p); await pick(p, "shop"); await p.click("[data-tab=auto]"); await p.click('[data-mem="mem:tests.md"]'); await p.click("#cdMemEditBtn");
  await p.fill("#cdMemEdit", "half a thought");
  for (const away of [() => p.click("#cdSideSchedule"), () => p.click(".cd-page-back"), async () => {}]) {
    await away(); await openMem(p); await p.waitForSelector("#cdMemEdit");
    assert.equal(await p.inputValue("#cdMemEdit"), "half a thought");
    assert.match(await p.textContent(".cd-mem-warn"), /still here/);
    assert.equal(await p.textContent("#cdMemRepo b"), "shop");
  }
  // (Changed outside meanwhile: the save asks, as ever; deleted outside: the text is still on screen and can be saved again.)
  const f = path.join(K.mem, "tests.md"); writeFileSync(f, "from outside"); await p.click("#cdMemSave"); await p.waitForSelector("#cdMemOver");
  await p.click("#cdSideSchedule"); rmSync(f); await openMem(p); await p.waitForSelector("#cdMemEdit"); await p.click("#cdMemSave"); await p.waitForSelector("#cdMemOver");
  assert.match(await p.textContent(".cd-mem-warn"), /was deleted/); await p.click("#cdMemOver"); await p.waitForSelector(".cd-mem-saved");
  assert.equal(readFileSync(f, "utf8"), "half a thought");
  await p.click("#cdMemEditBtn"); await p.fill("#cdMemEdit", "x"); await p.click("#cdMemCancel"); await p.click(".cd-sure-ask .cd-sure-yes");
  await p.click("#cdSideSchedule"); await openMem(p); assert.equal(await p.locator("#cdMemEdit").count(), 0);
});
live("ML6 a new rule half written comes back too, its name with it", kd(), async (p) => {
  await openMem(p); await p.click('[data-new="rule"]'); await p.fill("#cdMemName", "tone.md"); await p.fill("#cdMemEdit", "Be brief.");
  await p.click("#cdSideSchedule"); await openMem(p); await p.waitForSelector("#cdMemName");
  assert.deepEqual([await p.inputValue("#cdMemName"), await p.inputValue("#cdMemEdit")], ["tone.md", "Be brief."]);
  await p.click("#cdMemSave"); await p.waitForSelector(".cd-mem-saved");
  assert.equal(readFileSync(path.join(K.home, ".coder/rules/tone.md"), "utf8"), "Be brief.");
});
live("ML7 all 50 folders the app keeps are in the folder menu and in All folders", kd(50), async (p) => {
  await openMem(p); await p.click("#cdMemRepo"); await p.waitForFunction(() => document.querySelectorAll("[data-folder]").length > 1);
  assert.equal(await p.locator("[data-folder]").count(), 50);
  await p.locator("[data-folder]").last().click(); await p.click("[data-tab=auto]"); await p.click("#cdMemAll"); await p.waitForSelector(".cd-am-box");
  assert.equal(await p.locator("[data-am]").count(), 50);
  await p.click("#cdAmAll"); assert.equal(await p.locator("[data-am]:checked").count(), 0);
});
live("ML8 a memory changed outside while its Delete is asked is kept, and its new text shown", kd(), async (p) => {
  await openMem(p); await pick(p, "shop"); await p.click("[data-tab=auto]"); await p.click('[data-mem="mem:tests.md"]'); await p.click("#cdMemDel"); await p.waitForSelector(".cd-sure-ask");
  writeFileSync(path.join(K.mem, "tests.md"), "Newer words."); await p.click(".cd-sure-ask .cd-sure-yes"); await p.waitForSelector(".cd-mem-pane .cd-mem-warn");
  assert.match(await p.textContent(".cd-mem-pane"), /was not deleted[\s\S]*Newer words\./);
  await p.click("#cdMemDel"); await p.click(".cd-sure-ask .cd-sure-yes"); await p.waitForFunction(() => !document.querySelector('[data-mem="mem:tests.md"]'));
  assert.equal(existsSync(path.join(K.mem, "tests.md")), false);
});
const ODD = "<img src=x onerror=window.__bad=1> \u202Eabc\u202C 日本語 🧪 \u0007 ${x} </textarea><script>window.__bad=1</script>\n" + "w".repeat(3000) + "\n";
live("ML9 600 memories, one of the longest allowed, one too long, one damaged, one empty and one of HTML and odd letters: listed, searched, shown as text and saved back the same", () => { kd()(); for (let i = 0; i < 600; i++) writeFileSync(path.join(K.mem, "n" + i + ".md"), "note number " + i + "\n"); writeFileSync(path.join(K.mem, "zlong.md"), "y".repeat(FILE_MAX)); writeFileSync(path.join(K.mem, "zover.md"), "y".repeat(FILE_MAX + 1)); writeFileSync(path.join(K.mem, "zbad.md"), Buffer.from([0, 1, 2, 0, 255])); writeFileSync(path.join(K.mem, "zempty.md"), ""); writeFileSync(path.join(K.mem, "zodd.md"), ODD); return K; }, async (p) => {
  await openMem(p); await pick(p, "shop"); await p.click("[data-tab=auto]");
  assert.equal(await p.locator("[data-mem]").count(), 607);
  await p.fill("#cdMemQ", "NUMBER 599"); assert.equal(await p.locator("[data-mem]").count(), 1);
  await p.fill("#cdMemQ", "(.*["); assert.match(await p.textContent(".cd-mem-list"), /No memory matches/);
  await p.fill("#cdMemQ", "");
  await p.click('[data-mem="mem:zover.md"]'); assert.match(await p.textContent(".cd-mem-pane"), /too long to show/); assert.equal(await p.locator("#cdMemEditBtn").count(), 0);
  await p.click('[data-mem="mem:zbad.md"]'); assert.match(await p.textContent(".cd-mem-pane"), /not a text file/);
  await p.click('[data-mem="mem:zempty.md"]'); assert.match(await p.textContent("#cdMemText"), /Empty\./);
  await p.click('[data-mem="mem:zlong.md"]'); assert.equal((await p.textContent("#cdMemText")).length, FILE_MAX);
  await p.click('[data-mem="mem:zodd.md"]'); assert.equal(await p.textContent("#cdMemText"), ODD); assert.equal(await p.evaluate(() => window.__bad), undefined);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "a 3,000 letter word widens nothing");
  await p.click("#cdMemEditBtn"); await p.click("#cdMemSave"); await p.waitForSelector(".cd-mem-saved"); assert.equal(readFileSync(path.join(K.mem, "zodd.md"), "utf8"), ODD);
});
