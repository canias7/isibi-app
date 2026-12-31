// PLUGINS WITHOUT A PLAN (2026-12-31): looking at one's plugins is looking around. The whole Worker and the real page (fixtures/no-plan-world.mjs), no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { filled, end, chromium, WHO, sleep } from "./fixtures/no-plan-world.mjs";

test("From GitHub opened with a plugin installed: no card comes up by itself, and it can be switched off", { skip: !chromium && "playwright not installed", timeout: 120000 }, async () => {
  const J = await filled(), key = "coder/" + J.ana.id + "/plugins.json"; let B = null; try {
    await J.w.bucket.put(key, JSON.stringify([{ name: "kit", marketplace: "acme", version: "1.0.0", description: "Notes", skills: [{ name: "one", description: "d", body: "b" }], commands: [], agents: [], connectors: [], at: 1, enabled: true, source: { source: "github", repo: "acme/kit" } }]));
    await end(J); B = await J.browser(); const x = await J.open(B, { as: WHO, at: "/plugins/skills" }), { p } = x, card = () => p.locator(".gf-lock-card").count(), from = J.asked.length;
    await p.waitForFunction(() => window.gfPlan && window.gfPlan.locked()); await p.click('.mks-top button:has-text("From GitHub")'); await p.waitForSelector('.fg-row:has(b:text-is("kit"))'); await sleep(900); assert.equal(await card(), 0);
    assert.deepEqual(J.asked.slice(from).filter((q) => q.m !== "GET").map((q) => q.m + " " + q.at), []);
    const sw = p.locator('.fg-row:has(b:text-is("kit")) .mks-sw'); await sw.click(); await p.waitForFunction(() => document.querySelector(".fg-row .mks-sw").getAttribute("aria-checked") === "false"); await sleep(500); assert.equal(await card(), 0); assert.equal((await J.ana.get("/plugins/from-github")).d.installed[0].enabled, false);
    await sw.click(); await p.waitForSelector(".gf-lock-card"); assert.equal((await J.ana.get("/plugins/from-github")).d.installed[0].enabled, false); assert.deepEqual(x.errors, []); await x.ctx.close();
  } finally { if (B) await B.close(); await J.end(); }
});
