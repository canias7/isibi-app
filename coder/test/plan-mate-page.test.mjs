// THE PLAN'S NOTICES INSIDE MATE (2026-12-25; public/plans.js over Mate's real page and server side): used up is said above Mate's box with when it
// starts again, the words stay in the box, and nothing is asked of the AI. A pretend payment service; no network, no AI call.
//
//   PLAN_SHOTS=<folder> node --test test/plan-mate-page.test.mjs    also saves pictures
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { matePage } from "./fixtures/mate-page.mjs";
import { handlePlan } from "../src/plan-routes.mjs";
import { account } from "../src/plan-ledger.mjs";
import { monthOf } from "../src/plan-config.mjs";
import { planSpace, member, KEYS } from "./plan-fakes.mjs";

let chromium = null;
for (const from of [import.meta.url, "/home/user/isibi-app/coder/desktop/package.json"]) if (!chromium) try { chromium = createRequire(from)("playwright").chromium; } catch { chromium = null; }
const SHOTS = process.env.PLAN_SHOTS || ""; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let B = null; test.after(async () => { if (B) await B.close(); });

for (const [tag, o] of [["web", {}], ["web-dark", { dark: true }], ["phone", { width: 390, height: 844 }]]) test("used up, in Mate: " + tag, { skip: !chromium && "playwright not installed", timeout: 180000 }, async () => {
  B = B || await chromium.launch({ executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--no-sandbox"] });
  const x = await matePage(B, { dark: !!o.dark }), { p, r } = x;
  try {
    Object.assign(r.env, KEYS, { CODER_PLANS: "on", PLAN_ACCOUNT: planSpace(), CODER_USERS: "everyone" }); await member(r.env);
    await account(r.env, "u1", "open", { id: "all", est: 1, who: "mate" }); await account(r.env, "u1", "close", { id: "all", ticks: monthOf("pro") * 0.45 });
    if (o.width) await p.setViewportSize({ width: o.width, height: o.height });
    await p.route(/\/api\/coder\/plan(?:[/?]|$)/, async (route) => { const q = route.request(), u = new URL(q.url()), a = await handlePlan(new Request("https://gofarther.dev" + u.pathname + u.search, { method: q.method(), ...(q.method() === "POST" ? { body: q.postData() || "{}" } : {}) }), r.env, null, { authUser: async () => ({ id: "u1", email: "ana@x.test" }), coderAllowed: () => true }, {}); await route.fulfill({ status: a.status, contentType: "application/json", body: await a.text() }); });
    const asked = r.asks ? r.asks.length : 0, box = "#gfGloopyApp #cdIn";
    await p.fill(box, "Find me a table for two"); await p.press(box, "Enter");
    await p.waitForFunction(() => [...document.querySelectorAll(".pl-strip")].some((e) => /You've used this week's part of your plan\. It starts again on/.test(e.textContent)), null, { timeout: 30000 });
    await p.waitForTimeout(400); assert.equal(await p.inputValue(box), "Find me a table for two"); assert.equal(r.asks ? r.asks.length : 0, asked); assert.equal(await p.locator(".pl-page").count(), 0);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, "mate-limit-week-" + tag + ".png") });
  } finally { await x.end(); }
});
