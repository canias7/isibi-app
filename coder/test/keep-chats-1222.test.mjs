// KEEPING CHATS, ITS EDGES (2026-12-22): a shorter time asks first; the chat on screen and a chat with a timed prompt to come
// are kept; the desktop app's sweep with a wrong clock, a damaged record, a chat newer than the last list, to the millisecond.
// (The basics: retention-1219.test.mjs and desktop/test/chat-retention-1219.test.mjs.)
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, utimesSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { site } from "./local-safe-1202-page.mjs";
import { chatIsOld, chatCutoff, sweepOldChats, KEEP_CHATS } from "../src/coder-retention.mjs";

const require = createRequire(import.meta.url);
const { makeChatRetention } = require("../desktop/chat-retention.js");
const DAY = 86_400_000, NOW = Date.UTC(2026, 11, 22, 12);

function disk() {
  const d = realpathSync(mkdtempSync(path.join(tmpdir(), "kc22-"))), proj = path.join(d, ".coder", "projects", "-shop");
  mkdirSync(path.join(proj, "memory"), { recursive: true }); writeFileSync(path.join(proj, "memory", "MEMORY.md"), "kept"); writeFileSync(path.join(proj, "project.json"), "{}");
  const x = { d, n: NOW, file: path.join(d, "ud", "chat-retention.json"), open: [] };
  x.r = makeChatRetention({ file: x.file, home: d, scratchRoot: "", running: () => x.open, now: () => x.n });
  x.chat = (id, at) => { const f = path.join(proj, id + ".plan.json"); writeFileSync(f, "{}"); utimesSync(f, at / 1000, at / 1000); };
  x.has = (id) => existsSync(path.join(proj, id + ".plan.json"));
  x.safe = () => existsSync(path.join(proj, "memory", "MEMORY.md")) && existsSync(path.join(proj, "project.json"));
  x.done = () => { assert.ok(x.safe(), "memory and the folder's own record stay"); rmSync(d, { recursive: true, force: true }); };
  return x;
}
const on = (name, f) => test(name, () => { const x = disk(); try { return f(x); } finally { x.done(); } });

test("KE1 the edge of each choice, to the millisecond: exactly that long is kept, one more goes; a chat dated in the future or with no date stays", async () => {
  for (const keep of KEEP_CHATS.filter((k) => k !== "forever")) {
    const c = (at) => chatIsOld({ id: "local-a", where: "local", status: "idle", at }, { keep, now: NOW });
    assert.deepEqual([c(NOW - keep * DAY), c(NOW - keep * DAY - 1), c(NOW + 900 * DAY), c(0), c(undefined), c("soon")], [false, true, false, false, false, false], String(keep));
  }
  assert.equal(chatCutoff("forever", NOW), null);
  // (Active again between the list and its turn to go: its record is read again, and it stays.)
  const old = { id: "local-a", where: "local", status: "idle", at: NOW - 60 * DAY }; let dropped = 0;
  await sweepOldChats(null, "u", [old], { saved: { keepChatsAsked: true }, now: NOW, readMeta: async () => ({ ...old, at: NOW }), drop: async () => { dropped++; } });
  assert.equal(dropped, 0);
});
on("KE2 the computer's clock years ahead: no chat still on the account, and none made since the last list, loses its files", (x) => {
  x.r.apply({ keep: 7, asked: true, known: ["local-listed"], pinned: [] });
  x.chat("local-listed", NOW); x.chat("local-since", NOW + 60_000);
  x.n = NOW + 4000 * DAY; assert.deepEqual(x.r.sweep().forgot, []);
  assert.ok(x.has("local-listed") && x.has("local-since"));
  // (The next list, read with the clock right, says which are gone.)
  x.n = NOW + DAY; assert.deepEqual(x.r.apply({ keep: 7, asked: true, known: ["local-listed", "local-since"], pinned: [] }).forgot, []);
});
on("KE3 the clock years behind: nothing goes; right again: only what is off the account and old goes", (x) => {
  x.chat("local-gone", NOW - 8 * DAY); x.chat("local-listed", NOW - 8 * DAY);
  x.n = Date.UTC(2020, 0, 1); assert.deepEqual(x.r.apply({ keep: 7, asked: true, known: ["local-listed"], pinned: [] }).forgot, []);
  x.n = NOW; assert.deepEqual(x.r.apply({ keep: 7, asked: true, known: ["local-listed"], pinned: [] }).forgot, ["local-gone"]);
});
on("KE4 the app's own record damaged or half written: nothing is deleted at the start, and the next list puts it right", (x) => {
  x.chat("local-gone", NOW - 400 * DAY); mkdirSync(path.dirname(x.file), { recursive: true });
  for (const bad of ['{"keep":7,"asked":true,"kno', "", "[]", "null", '{"keep":"7","asked":true,"known":[]}', '{"keep":7,"asked":true,"known":"x"}']) { writeFileSync(x.file, bad); assert.deepEqual(x.r.sweep().forgot, [], bad); }
  x.r.apply({ keep: 7, asked: true, known: [], pinned: [] }); assert.equal(x.has("local-gone"), false);
});
on("KE5 a chat with its program open, or pinned, keeps its files even when the server says it was deleted; later it goes", (x) => {
  x.chat("local-open", NOW - 9 * DAY); x.chat("local-pin", NOW - 9 * DAY); x.open = ["local-open"];
  assert.deepEqual(x.r.apply({ keep: 7, asked: true, known: [], deleted: ["local-open", "local-pin"], pinned: ["local-pin"] }).forgot, []);
  x.open = []; assert.deepEqual(x.r.apply({ keep: 7, asked: true, known: [], pinned: [] }).forgot.sort(), ["local-open", "local-pin"]);
});

let chromium = null; try { ({ chromium } = require("playwright")); } catch { /* none here */ }
const CID = "0123456789abcdef0123456789abcdef", FOLDER = "/Users/ana/projects/shop";
const chat = (id, days) => ({ id, name: "shop", title: "Chat " + id, repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: FOLDER, turn: 1, at: Date.now() - days * DAY, status: "idle" });
async function withPage({ chats, crons = null }, f) {
  const browser = await chromium.launch(), real = browser.newContext.bind(browser);
  if (crons) browser.newContext = async (c) => { const ctx = await real(c), add = ctx.addInitScript.bind(ctx); ctx.addInitScript = async (s) => { await add(s); await add(`window.gofartherDesktop.local.cronsLoad = async () => { await new Promise((ok) => setTimeout(ok, 150)); return ${JSON.stringify(crons)}; }; window.gofartherDesktop.local.cronsSave = async () => true;`); }; return ctx; };
  try {
    const { p, errors } = await site(browser), pins = [], posts = [];
    const j = (r, b) => r.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
    await p.route("**/api/coder/projects", (r) => { pins.push(r.request().headers()["x-coder-pinned"]); return j(r, { projects: chats, retention: { keep: 365, asked: true, pending: 0, deleted: [] } }); });
    await p.route("**/api/coder/projects/local-*", (r) => { const id = new URL(r.request().url()).pathname.split("/").pop(); return j(r, { project: chats.find((c) => c.id === id), events: [{ type: "user", text: "Hi" }, { type: "done", text: "Hello." }], messages: [], queue: [] }); });
    await p.route("**/api/coder/settings", (r) => { if (r.request().method() === "POST") posts.push(JSON.parse(r.request().postData())); return j(r, { prefs: { keepChats: 365, keepChatsAsked: true, ...(posts.at(-1) || {}).prefs } }); });
    pins.length = 0; await p.reload(); await p.waitForSelector("#cdSideNew:not([disabled])");
    await f(p, { pins, posts }); assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
const live = (name, o, f) => test(name, { timeout: 60000, skip: !chromium && "no browser here" }, () => withPage(o, f));
live("KE6 a shorter time asks first and says how many chats here would go; No changes nothing; a longer one and Forever don't ask", { chats: [chat("local-new1", 1), chat("local-mid1", 20), chat("local-old1", 100), chat("local-old2", 200)] }, async (p, { posts }) => {
  await p.goto("https://gofarther.test/settings/general"); await p.waitForSelector("#cdSetKeep");
  await p.selectOption("#cdSetKeep", "30"); await p.waitForSelector(".cd-sure-ask");
  assert.match(await p.textContent(".cd-sure-ask"), /Keep chats for 30 days\?[\s\S]*2 chats on this computer are older than that and will be deleted now[\s\S]*can’t be undone/);
  if (process.env.KEEP_SHOTS) await p.screenshot({ path: path.join(process.env.KEEP_SHOTS, "2026-12-22-keep-chats-shorter-asks.png") });
  await p.click(".cd-sure-ask .cd-sure-no"); assert.equal(await p.inputValue("#cdSetKeep"), "365"); assert.deepEqual(posts, []);
  await p.selectOption("#cdSetKeep", "7"); await p.waitForSelector(".cd-sure-ask"); assert.match(await p.textContent(".cd-sure-ask"), /3 chats/); await p.click(".cd-sure-ask .cd-sure-yes");
  await p.waitForTimeout(300); assert.deepEqual(posts.at(-1), { prefs: { keepChats: 7 } });
  await p.selectOption("#cdSetKeep", "90"); await p.waitForTimeout(300); assert.deepEqual(posts.at(-1), { prefs: { keepChats: 90 } });
  await p.selectOption("#cdSetKeep", "forever"); await p.waitForTimeout(300); assert.deepEqual(posts.at(-1), { prefs: { keepChats: "forever" } });
  assert.equal(await p.locator(".cd-sure-ask").count(), 0);
});
const later = Date.now() + 20 * DAY, d = new Date(later), job = (o) => ({ id: "aaaa1111", cron: d.getMinutes() + " " + d.getHours() + " " + d.getDate() + " " + (d.getMonth() + 1) + " *", prompt: "Check it.", recurring: false, at: Date.now() - 8 * DAY, next: later, ...o });
live("KE7 the list is asked with the chat you have open and the ones with a timed prompt to come, when quiet for days; not the others", { chats: [chat("local-new1", 1), chat("local-old1", 10), chat("local-timer", 10), chat("local-idle", 10)], crons: { "local-timer": [job()], "local-new1": [job({ id: "bbbb2222" })] } }, async (p, { pins }) => {
  const until = async (f) => { for (let i = 0; i < 60 && !f(); i++) await p.waitForTimeout(100); };
  await until(() => pins.length); assert.match(String(pins[0]), /local-timer/, "from the first list on");
  await p.click('.gf-item[data-chat="local-old1"]'); await p.waitForSelector("#cdIn"); await p.fill("#cdIn", "half a message");
  // (Read again while it is on screen: a change of the setting reads the list.)
  const n = pins.length; await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "settings" }))); await p.waitForSelector("#cdSetKeep"); await p.selectOption("#cdSetKeep", "forever");
  await until(() => pins.length > n); assert.equal(pins.at(-1), "local-old1,local-timer");
});
