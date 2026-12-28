// FOUND BY THE PHONE APP'S FIRST TRIAL WALK (2026-12-28), on the page it serves (mobile/trial): Send works with the keyboard up, the chat stays at its
// newest words when the keyboard comes, and Mate settings opened first thing stay open.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { serve } from "../mobile/trial/server.mjs";
import { browser } from "../mobile/trial/phones.mjs";
import { open as vaultOpen, done as vaultDone } from "./fixtures/mate-more-open.mjs";
let pw = null; try { pw = createRequire(import.meta.url)("playwright"); } catch { /* skipped */ }
const skip = { skip: !pw && "playwright not installed" };
async function open(t, to, kind = "ios") {
  const x = await serve({ port: 0 }), ph = await browser(pw, { port: x.port, kind }), p = ph.page; t.after(async () => { await ph.close(); x.stop(); }); await p.evaluate((c) => { localStorage.setItem("trial_in", "1"); if (c) localStorage.setItem("gf_last_place", "coder"); }, to === "/"); await p.goto(x.url + to);
  const at = (s) => p.locator(s + " >> visible=true").first(), mid = async (s) => { await at(s).waitFor(); await p.waitForTimeout(400); const r = await at(s).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  return { x, p, ph, tap: async (s) => ph.tap(...await mid(s)), far: () => p.evaluate(() => { const l = [...document.querySelectorAll("#cdLog")].find((e) => e.offsetHeight); return Math.round(l.scrollHeight - l.scrollTop - l.clientHeight); }), end: async () => { assert.deepEqual(x.errors, []); } };
}

test("PK1 a press on Send with the keyboard up sends: the tabs come back a moment later, not under the finger", skip, async (t) => {
  const o = await open(t, "/gloopy"), { p } = o; const keys = () => p.evaluate(() => document.documentElement.classList.contains("ph-keys"));
  await o.tap("#gfGloopyApp #cdIn"); await p.waitForFunction(() => document.documentElement.classList.contains("ph-keys")); await o.ph.type("What is on my calendar tomorrow?"); await o.tap("#gfGloopyApp .cd-main-send");
  await p.waitForFunction(() => document.querySelector("#gfGloopyApp").innerText.includes("Want me to set a reminder")); assert.equal(await p.inputValue("#gfGloopyApp #cdIn"), "");
  assert.equal(await keys(), false); await p.waitForSelector("#gfTabYou >> visible=true"); await o.end();
});

test("PK2 the cursor gone with the keyboard still there (a computer's small window): the tabs come back by themselves", skip, async (t) => {
  const o = await open(t, "/gloopy"), { p } = o; await o.tap("#gfGloopyApp #cdIn"); await p.waitForFunction(() => document.documentElement.classList.contains("ph-keys"));
  await p.evaluate(() => document.activeElement.blur()); await p.waitForTimeout(100); assert.equal(await p.evaluate(() => document.documentElement.classList.contains("ph-keys")), true); await p.waitForFunction(() => !document.documentElement.classList.contains("ph-keys"), null, { timeout: 2000 }); await o.end();
});

test("PK3 a chat at its newest words stays there when the keyboard comes and the box grows; one scrolled up stays where it was", skip, async (t) => {
  const o = await open(t, "/"), { p } = o; await p.waitForSelector('.gf-item[data-chat="c1"]', { state: "attached" }); await p.evaluate(() => document.querySelector('.gf-item[data-chat="c1"]').click()); await p.waitForFunction(() => document.querySelector("#gfApp").innerText.includes("no longer moves")); await p.waitForTimeout(400);
  assert.ok(await o.far() <= 2, "it opens at the end"); await o.tap("#gfApp #cdIn"); await p.waitForTimeout(500); assert.ok(await o.far() <= 2, "with the keyboard up: " + await o.far());
  await p.keyboard.insertText("a long message ".repeat(20)); await p.waitForTimeout(300); assert.ok(await o.far() <= 2, "with a tall box: " + await o.far());
  await p.evaluate(() => { document.activeElement.blur(); }); await o.ph.keysDown(); await p.waitForTimeout(600); await p.evaluate(() => { [...document.querySelectorAll("#gfApp #cdLog")][0].scrollTop = 0; }); await p.waitForTimeout(200);
  await o.tap("#gfApp #cdIn"); await p.waitForTimeout(500); assert.ok(await o.far() > 80, "scrolled up, it is left there"); await o.end();
});

test("PK4 Mate settings, opened before Mates' part had loaded, stay open", skip, async (t) => {
  const o = await open(t, "/"), { p } = o; await p.waitForSelector("#gfApp textarea >> visible=true"); await p.evaluate(() => window.CoderPage.open("general")); await p.click('.ac-row[data-ac="mate-settings"]');
  await p.waitForSelector(".cd-gset"); await p.waitForTimeout(1200); assert.equal(await p.locator(".cd-gset").count(), 1); assert.equal(new URL(p.url()).pathname, "/gloopy/settings"); await p.click(".cd-set-back >> visible=true"); await p.waitForSelector('.ac-row[data-ac="general"], .ac-row[data-ac="mate-settings"]'); await o.end();
});

test("PK5 the Vault's New button ends where the lines under it end (its own page since 2026-12-28)", skip, async () => {
  const x = await vaultOpen({ phone: true, at: "/gloopy/vault" }), { p } = x;
  try { await p.waitForSelector(".mm-vault .mks-row"); const right = (s) => p.locator(s).first().evaluate((e) => Math.round(e.getBoundingClientRect().right)); assert.equal(await right(".mm-vault [data-new]"), await right(".mm-vault .mks-row")); } finally { await x.end(); await vaultDone(); }
});
