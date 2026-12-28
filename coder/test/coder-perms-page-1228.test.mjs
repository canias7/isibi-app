// CODER'S PERMISSIONS PAGE, THE SCHEDULING ROWS (2026-12-28): two of them are off it, one is on Allow, and what this person set before shows under
// "Set by you earlier" with the way back, one list at a time. The real page over the server's real answers, at a computer's and a phone's width,
// light and dark. No network, no model. Pictures: PERM_SHOTS=<folder>.
import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createRequire } from "node:module";
import { oneSite } from "./fixtures/one-site.mjs";
import { rig } from "./fixtures/mate-rig.mjs";

const pw = [process.env.PLAYWRIGHT_DIR, "/opt/node22/lib/node_modules"].filter(Boolean).map((d) => { try { return createRequire(d + "/")("playwright"); } catch { return null; } }).find(Boolean), skip = pw ? false : "no browser here";
let B = null; const browser = async () => (B = B || await pw.chromium.launch()); test.after(async () => { if (B) await B.close(); });
const PHONE = { width: 390, height: 844, on: false }, SIZES = [["1280", { width: 1280, height: 900 }], ["1280-dark", { width: 1280, height: 900, dark: true }], ["390", PHONE], ["390-dark", { ...PHONE, dark: true }]], PM = '.cd-page[data-page="permissions"] ';
/** The page, open; `was`: choices written where they are kept, as they were set before. */
async function open(o, was, f) {
  const r = await rig(); try {
    await r.go("tool-choices", { method: "POST", body: { id: "webfetch", value: "deny", list: "manual" } }); const key = [...r.bucket.m.keys()].find((k) => k.startsWith("coder/u1/") && r.bucket.m.get(k).text.includes("webfetch")); await r.bucket.put(key, JSON.stringify(was));
    const { p, ctx, errors } = await oneSite(await browser(), { dark: false, scale: process.env.PERM_SHOTS ? 2 : 1, ...o }); try {
      p.setDefaultTimeout(20_000); r.posts = [];
      await ctx.route("https://gofarther.test/api/coder/tool-choices", async (route) => { const q = route.request(), body = q.method() === "POST" ? JSON.parse(q.postData()) : undefined; if (body) r.posts.push(body); if (body && r.fail) return route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"Not now."}' }); const a = await r.go("tool-choices", { method: q.method(), body }); await route.fulfill({ status: a.status, contentType: "application/json", body: await a.text() }); });
      await p.goto("https://gofarther.test/permissions", { waitUntil: "domcontentloaded" }); await p.waitForSelector(PM + ".cd-pm .cd-pm-sec"); await f(p, r, () => r.bucket.read(key)); assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  } finally { r.stop(); }
}
const each = (name, was, f) => test(name, { skip, timeout: 240_000 }, async (t) => { for (const [n, o] of SIZES) await t.test(n, () => open(o, was, (...a) => f(...a, n))); });
const fits = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), shot = async (p, n) => { if (process.env.PERM_SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: join(process.env.PERM_SHOTS, n + ".png") }); } };
const fold = async (p, k) => { const c = p.locator(PM + '.cd-pm-fold[data-pm-fold="' + k + '"]'); await c.waitFor(); return c; }, openFold = async (c) => { const b = c.locator(".gfp-more"); if ((await b.count()) && (await b.getAttribute("aria-expanded")) === "false") await b.click(); };

each("CP1 Create scheduled task and Schedule wakeup are not on the page, in either list; Change scheduled task is, on Allow, and can be set", {}, async (p, r, kept, n) => {
  for (const list of ["manual", "auto"]) {
    if (list === "auto") await p.click(PM + '[data-pm-list="auto"]'); const c = await fold(p, "g:Scheduling"); await openFold(c); const text = await p.locator(PM).innerText();
    assert.doesNotMatch(text, /Create scheduled task|ScheduleWakeup|Schedule wakeup|Set by you earlier/i, list); const row = p.locator(PM + '[data-tool="updatescheduledtask"]'); await row.waitFor(); assert.equal(await row.locator('[aria-checked="true"], input:checked').first().evaluate((e) => (e.value || e.dataset.v || e.textContent || "").trim().toLowerCase()), "allow", list);
  }
  await p.locator(PM + '[data-tool="updatescheduledtask"]').scrollIntoViewIfNeeded(); assert.ok(await fits(p)); await shot(p, "coder-scheduling-" + n);
});

each("CP2 set earlier: only what this list has shows, with the way back; one press puts one back in this list alone; one that isn't kept stays and says why", { createscheduledtask: "deny", schedulewakeup: "ask", "auto:createscheduledtask": "ask", webfetch: "deny" }, async (p, r, kept, n) => {
  const c = await fold(p, "was"); await openFold(c); await c.scrollIntoViewIfNeeded(); assert.match(await c.innerText(), /Set by you earlier/); assert.deepEqual(await c.locator("[data-pm-was]").evaluateAll((l) => l.map((e) => [e.querySelector("b").textContent, e.querySelector("small").textContent])), [["ScheduleWakeup", "On Ask since you set it"], ["Create scheduled task", "On Never since you set it"]]);
  assert.ok(await fits(p)); await shot(p, "coder-set-earlier-" + n);
  // The button can be read in both themes.
  const lum = await c.locator("[data-was]").first().evaluate((e) => { const L = (s) => { const [r, g, u] = s.match(/[\d.]+/g).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * u; }, s = getComputedStyle(e), a = L(s.color), z = L(s.backgroundColor); return (Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05); }); assert.ok(lum > 7, String(lum));
  r.fail = true; await c.locator('[data-was="createscheduledtask"]').click(); await p.getByText("Not now.").first().waitFor(); assert.equal(await c.locator("[data-pm-was]").count(), 2); r.fail = false;
  await c.locator('[data-was="createscheduledtask"]').click(); await p.waitForFunction(() => document.querySelectorAll("[data-pm-was]").length === 1); assert.equal(kept().createscheduledtask, undefined); assert.equal(kept()["auto:createscheduledtask"], "ask"); assert.equal(kept().webfetch, "deny");
  await c.locator('[data-was="schedulewakeup"]').click(); await p.waitForFunction(() => !document.querySelector("[data-pm-was]")); assert.equal(await p.getByText("Set by you earlier").count(), 0);
  await p.click(PM + '[data-pm-list="auto"]'); const a = await fold(p, "was"); await openFold(a); assert.deepEqual(await a.locator("[data-pm-was] b").allTextContents(), ["Create scheduled task"]); await a.locator("[data-was]").click(); await p.waitForFunction(() => !document.querySelector("[data-pm-was]")); assert.equal(kept()["auto:createscheduledtask"], undefined);
});
