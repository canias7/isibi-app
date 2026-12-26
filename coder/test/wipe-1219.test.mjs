// DELETE ALL GO FARTHER DATA ON THIS COMPUTER (owner, 2026-12-19; desktop/wipe.js) was Settings, General's last item in the
// desktop app. MOVED TO THE VOICE VIEW (owner, 2026-12-20): it is the Profile panel's "Delete data on this computer" now
// (desktop/test/wipe-voice-1220.test.mjs), and Coder's General no longer has a "Data on this computer" section, in the desktop
// app (even with the old bridge there) or on the website. WIPE_SHOT=<dir> saves General's bottom (deviceScaleFactor 1).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOT = process.env.WIPE_SHOT || "";
const TEXT_GONE = "This deletes Coder’s chats, undo snapshots, memory, activity, saved settings and logs on this computer, and the voice’s saved words and screen-control settings. Your project files and your account are not touched. This can’t be undone.";
const WIPE_BRIDGE = `(() => { window.__wipe = []; if (window.gofartherDesktop) window.gofartherDesktop.wipe = { run: async (o) => { window.__wipe.push(o); return o && o.confirm === 'DELETE' ? { ok: true } : { ok: false, error: 'Type DELETE to confirm.' }; } }; })();`;

async function page(browser, { desktop = true } = {}) {
  const { site } = await import("./local-safe-1202-page.mjs");
  const realNew = browser.newContext.bind(browser);
  browser.newContext = async (o) => {
    const ctx = await realNew({ ...o, deviceScaleFactor: 1 });
    const add = ctx.addInitScript.bind(ctx);
    ctx.addInitScript = async (s) => { if (desktop) { await add(s); await add(WIPE_BRIDGE); } else await add("window.__wipe = [];"); };
    return ctx;
  };
  try { return await site(browser); } finally { browser.newContext = realNew; }
}
const openGeneral = async (p) => {
  await p.goto("https://gofarther.test/settings/coder", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSetTop", { timeout: 60000 });
};

test("WU1 code: General's wipe item, its box and its styles are gone from Coder's page", () => {
  const js = readFileSync(PUB + "coder.js", "utf8");
  assert.match(js, /deskAppSetHTML\(\) \+ rcSettingsHTML\(\) \+ '<div class="cd-set-head">History/, "Coder settings end with Remote Control and Activity");
  for (const gone of ["wipeSetHTML", "wipeSetWire", "wipeAsk", "DESKTOP_WIPE", "cdSetWipe", "Data on this computer", "Delete all Go Farther data on this computer", TEXT_GONE]) assert.ok(!js.includes(gone), gone);
  for (const f of ["coder.css", "coder-dark.css"]) assert.doesNotMatch(readFileSync(PUB + f, "utf8"), /cd-set-wipe|cd-wipe/, f);
});

const noWipe = async (p) => {
  await p.waitForSelector(".cd-set-genpart .cd-set-head", { timeout: 60000 });
  assert.equal(await p.locator("#cdSetWipe, #cdSetWipeHead").count(), 0);
  const text = await p.locator("#cdSetTop").evaluate((el) => (el.closest(".cd-set") || document.body).innerText);
  assert.doesNotMatch(text, /Data on this computer|Delete all Go Farther data/);
};

test("WU2 browser, desktop app: General has no 'Data on this computer' section, even with the old bridge", { skip: !chromium && "playwright not installed", timeout: 120000 }, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await page(browser);
    await openGeneral(p);
    await noWipe(p);
    if (SHOT) {
      mkdirSync(SHOT, { recursive: true });
      await p.evaluate(() => { const els = [...document.querySelectorAll("*")].filter((e) => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)); for (const e of els) e.scrollTop = e.scrollHeight; window.scrollTo(0, document.body.scrollHeight); });
      await p.waitForTimeout(250);
      await p.screenshot({ path: join(SHOT, "4-general-bottom.png") });
    }
    assert.deepEqual(await p.evaluate(() => window.__wipe), []);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("WU3 browser: on the website (no desktop bridge) it isn't shown either", { skip: !chromium && "playwright not installed", timeout: 120000 }, async () => {
  const browser = await chromium.launch();
  try {
    const { p } = await page(browser, { desktop: false });
    await p.goto("https://gofarther.test/settings/coder", { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdSetTop", { timeout: 60000 });
    await noWipe(p);
  } finally { await browser.close(); }
});
