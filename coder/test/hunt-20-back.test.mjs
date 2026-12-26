// THE PHONE APP'S BACK BUTTON AND LINKS (2026-12-26): on the sign-in screen, over a card from Mate, and a link the app was opened with.
import { test } from "node:test";
import assert from "node:assert/strict";
import { site, chromium, skip as noPw } from "./phone-site.mjs";
import { shell, ANDROID_UA } from "./fixtures/phone-shell.mjs";
import { phonePlugin, phoneServer, ask } from "./fixtures/phone-tools.mjs";
import { phoneApi } from "./fixtures/phone-list.mjs";

const skip = { ...noPw, timeout: 60000 };
let B = null;
const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const back = (p) => p.evaluate(() => window.gfPhone.back());

test("H20-1 Back on the sign-in screen: from the code to the email, then out of the app; the list is not opened behind it", skip, async () => {
  const s = await site(await browser(), { ua: ANDROID_UA, init: shell(), signedOut: true }), p = s.page;
  await p.fill("#gfMail", "ana@example.com"); await p.click("#gfGo"); await p.waitForSelector("#gfCode:visible");
  await back(p); await p.waitForSelector("#gfMail:visible", { timeout: 3000 }); assert.equal(await p.isVisible("#gfCode"), false); assert.equal(await p.inputValue("#gfMail"), "ana@example.com");
  assert.equal(await p.evaluate(() => window.__native.of("App.minimizeApp").length), 0);
  assert.equal(await back(p), "away"); assert.equal(await p.evaluate(() => window.__native.of("App.minimizeApp").length), 1);
  assert.equal(await p.evaluate(() => document.body.classList.contains("gf-side-open")), false); assert.equal(await p.evaluate(() => (history.state || {}).ph || ""), "");
  assert.deepEqual(s.errors, []); await s.ctx.close();
});
test("H20-2 Back while a card from Mate waits: it does its own job, and the card stays to be answered", skip, async () => {
  const v = phoneServer({ asks: [ask(2, "photo.ask", { why: "the label" }, "get a photo")] }), g = phoneApi({ state: { running: false } });
  const s = await site(await browser(), { ua: ANDROID_UA, start: "/gloopy", ready: false, init: shell() + phonePlugin({}), api: async (k, b, u) => v.api(k, b) || g.api(k, b, u) }), p = s.page;
  await p.waitForSelector(".gf-pt"); const did = []; for (let i = 0; i < 4 && !did.includes("away"); i++) did.push(await back(p));
  assert.ok(did.includes("away"), did.join()); assert.equal(await p.locator(".gf-pt").count(), 1); assert.equal(v.of("answer").length, 0); await s.ctx.close();
});
test("H20-3 a link that opened the app is used once, also after another one came", skip, async () => {
  const s = await site(await browser(), { ua: ANDROID_UA, init: shell({ launch: "gofarther://back?github=finish&code=A&state=a" }) }), p = s.page;
  const done = () => s.posts.filter((x) => /finish/.test(x[0])).map((x) => x[1].code), until = async (n) => { for (let i = 0; i < 60 && done().length < n; i++) await p.waitForTimeout(100); };
  await until(1); await p.waitForFunction(() => window.gfPhone && window.__native); await p.waitForTimeout(500);
  await p.evaluate(() => window.__native.fire("App", "appUrlOpen", { url: "gofarther://back?connector=finish&code=B&state=b" }));
  await until(2); await p.waitForTimeout(1200); assert.deepEqual(done(), ["A", "B"]); await s.ctx.close();
});
