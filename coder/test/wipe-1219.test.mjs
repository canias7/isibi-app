// DELETE ALL GO FARTHER DATA ON THIS COMPUTER (owner, 2026-12-19; desktop/wipe.js): Settings, General's last item, in soft
// red, desktop app only. Its box says what goes and what stays; Delete is on only when DELETE is typed; the app is asked with
// the word. On the website it isn't there. Our names only. WIPE_SHOT=<dir> saves the three screenshots (deviceScaleFactor 1).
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
const TEXT = "This deletes Coder’s chats, undo snapshots, memory, activity, saved settings and logs on this computer, and the voice’s saved words and screen-control settings. Your project files and your account are not touched. This can’t be undone.";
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
  await p.goto("https://gofarther.test/settings/general", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSetTop", { timeout: 60000 });
};

test("WU1 code: the item, the box's words, the DELETE check and our names only", () => {
  const js = readFileSync(PUB + "coder.js", "utf8");
  assert.match(js, /rcSettingsHTML\(\) \+ wipeSetHTML\(\) \+ '<\/div>'/, "General's last item");
  assert.match(js, /if \(GLOOPY \|\| !DESKTOP_WIPE\) return '';/, "desktop app only");
  assert.ok(js.includes("const WIPE_TEXT = '" + TEXT + "';"));
  assert.match(js, />Delete all Go Farther data on this computer</);
  assert.match(js, /const ready = \(\) => word\.value === WIPE_WORD;/);
  const block = js.slice(js.indexOf("// DELETE ALL GO FARTHER DATA ON THIS COMPUTER"), js.indexOf("// ── VOICE MODE (owner, 2026-12-17"));
  const shown = [...block.matchAll(/'([^'\n]*)'/g)].map((m) => m[1]).join(" ");
  assert.doesNotMatch(shown, /claude|anthropic|purge/i, "no other product's name or 'purge' in anything shown");
  const css = readFileSync(PUB + "coder.css", "utf8");
  assert.match(css, /:is\(#gfApp, body\) \.cd-set-wipe \{[^}]*color: #c4453c;/, "soft red");
  assert.match(readFileSync(PUB + "coder-dark.css", "utf8"), /cd-set-wipe/, "the dark sheet is made again");
});

test("WU2 browser: the item at the bottom of General; Delete is on only with DELETE typed; the app is asked with the word", { skip: !chromium && "playwright not installed", timeout: 120000 }, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await page(browser);
    await openGeneral(p);
    await p.waitForSelector("#cdSetWipe");
    assert.equal((await p.locator("#cdSetWipe").innerText()).trim(), "Delete all Go Farther data on this computer");
    assert.equal(await p.evaluate(() => { const all = [...document.querySelectorAll(".cd-set-genpart .cd-set-head")]; return all[all.length - 1].id; }), "cdSetWipeHead", "the last section of General");
    const color = await p.locator("#cdSetWipe").evaluate((el) => getComputedStyle(el).color);
    assert.equal(color, "rgb(196, 69, 60)");
    if (SHOT) { mkdirSync(SHOT, { recursive: true }); await p.locator("#cdSetWipe").scrollIntoViewIfNeeded(); await p.waitForTimeout(200); await p.screenshot({ path: join(SHOT, "1-general.png") }); }
    await p.click("#cdSetWipe");
    await p.waitForSelector(".cd-wipe #cdWipeWord");
    assert.equal(await p.locator(".cd-wipe .cd-sure-text").innerText(), TEXT);
    assert.equal(await p.locator(".cd-wipe .cd-wipe-label").innerText(), "Type DELETE to confirm");
    assert.equal(await p.locator("#cdWipeGo").isDisabled(), true, "off while empty");
    if (SHOT) { await p.waitForTimeout(150); await p.screenshot({ path: join(SHOT, "2-confirm-empty.png") }); }
    for (const v of ["delete", "DELET", "DELETE ", " DELETE", "DELETEE"]) { await p.fill("#cdWipeWord", v); assert.equal(await p.locator("#cdWipeGo").isDisabled(), true, JSON.stringify(v)); }
    await p.press("#cdWipeWord", "Enter");
    assert.deepEqual(await p.evaluate(() => window.__wipe), [], "Enter does nothing until DELETE is typed");
    await p.fill("#cdWipeWord", "DELETE");
    assert.equal(await p.locator("#cdWipeGo").isDisabled(), false, "on with DELETE");
    if (SHOT) { await p.waitForTimeout(150); await p.screenshot({ path: join(SHOT, "3-confirm-typed.png") }); }
    // Cancel closes it and asks nothing.
    await p.click("#cdWipeNo");
    assert.equal(await p.locator(".cd-wipe").count(), 0);
    assert.deepEqual(await p.evaluate(() => window.__wipe), []);
    // Again, then Delete: the app gets the word, and the box says the app restarts.
    await p.click("#cdSetWipe"); await p.fill("#cdWipeWord", "DELETE"); await p.click("#cdWipeGo");
    await p.waitForFunction(() => /restarting/.test(document.querySelector(".cd-wipe .cd-sure-text").textContent));
    assert.deepEqual(await p.evaluate(() => window.__wipe), [{ confirm: "DELETE" }]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("WU3 browser: on the website (no desktop bridge) the item isn't shown", { skip: !chromium && "playwright not installed", timeout: 120000 }, async () => {
  const browser = await chromium.launch();
  try {
    const { p } = await page(browser, { desktop: false });
    await p.goto("https://gofarther.test/settings/general", { waitUntil: "domcontentloaded" });
    await p.waitForSelector("#cdSetTop", { timeout: 60000 });
    assert.equal(await p.locator("#cdSetWipe").count(), 0);
    assert.equal(await p.evaluate(() => !!(window.gofartherDesktop && window.gofartherDesktop.wipe)), false);
  } finally { await browser.close(); }
});
