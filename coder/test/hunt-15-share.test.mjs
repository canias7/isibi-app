// A SHARED MATE ADDED, AND WHAT COULD NOT COME ALONG (2026-12-26): each thing is told as what it is. A real browser, made-up answers.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys } from "./fixtures/gloopys-site.mjs";
const pw = [process.env.PLAYWRIGHT_DIR, "/opt/node22/lib/node_modules"].filter(Boolean).map((d) => { try { return createRequire(d + "/")("playwright"); } catch { return null; } }).find(Boolean), skip = pw ? false : "no browser here";
let browser = null; test.after(async () => { if (browser) await browser.close(); });
const mate = { name: "Rosa", look: { shape: "cat" }, job: "Find flights", skills: ["minutes", "recipes"].map((name) => ({ name, description: "", body: "x" })), schedules: [] };
const HERE = "window.gfLocalGloopys = { may: () => true, list: () => window.__l || [], create: async (o) => { window.__l = [{ id: 'local-a1', name: o.name, title: o.name, look: o.look, job: o.job, where: 'local', at: Date.now(), last: 'Hi', status: 'idle' }]; return { id: 'local-a1' }; } }; ";
async function added(answer, init) {
  browser = browser || await pw.chromium.launch(); const g = gloopys(), x = await oneSite(browser, { dark: false, gloopy: {}, ...(init ? { init } : {}) }), { p } = x; p.setDefaultTimeout(10_000); g.link = { mate };
  g.answer = (m, path) => (/\/share\/[^/]+\/add$/.test(path) ? answer(g) : null);
  await g.route(p); await p.evaluate(() => sessionStorage.setItem("gf_mate_link", "mate-" + "a".repeat(22))); if (init) await p.evaluate(() => { window.gfRunsOn = { ...(window.gfRunsOn || {}), now: () => "local" }; }); await p.evaluate(() => window.GloopyView.attention()); await p.click('.gf-place[data-place="assistant"]');
  await p.click('.msh-dlg [type="submit"]:has-text("Add")'); await p.waitForSelector(".gls-dlg.is-small"); const t = await p.innerText(".gls-dlg.is-small"); await x.ctx.close(); return t;
}
test("HS1: a skill with no room for it is not told as one the person already has", { skip }, async () => {
  const t = await added((g) => ({ status: 200, body: { ok: true, project: g.chats[1], kept: ["minutes"], full: ["recipes"], late: 0 } }));
  assert.match(t, /You already have minutes as your own skill/); assert.match(t, /recipes could not be added: you may have the most skills there can be/);
});
test("HS2: a Mate added on this computer whose skills could not be fetched: that is said", { skip }, async () => assert.match(await added(() => ({ status: 503, body: { error: "Busy." } }), HERE), /Rosa is added[\s\S]*minutes, recipes could not be added\. You can make them yourself in Plugins\./));
