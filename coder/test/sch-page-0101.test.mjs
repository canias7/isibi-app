// THE SCHEDULE PAGES, LOOKED AT AGAIN (2027-01-01): what is typed is what is kept, and what is said is plain. The real pages in a browser, answered
// by the real Worker where the server matters (fixtures/alerts-rig.mjs); GitHub, the connector and the AI are stand-ins. No network, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { open, done } from "./fixtures/mate-skills-open.mjs";
import { alertsRig, LIN } from "./fixtures/alerts-rig.mjs";
test.after(done);
const saved = (p) => p.waitForFunction(() => !document.querySelector(".mts-form")), ready = async (p) => { await p.waitForSelector(".cds .mts-h"); await p.waitForFunction(() => !document.querySelector(".mts-wait")); };
const ask = async (r, k, b, u) => { const [m] = k.split(" "), q = await r.json(u.pathname.slice(11) + u.search, { method: m, ...(m === "POST" ? { body: b } : {}) }); return [q.status, q]; };
async function real(f, o = {}) {
  const r = await alertsRig(o); let x = null;
  try { await r.apps([LIN()]); x = await open({ at: "/schedule", wait: false, answer: (k, b, u) => (/^\/api\/coder\/(schedules|connectors|github)/.test(u.pathname) ? ask(r, k, b, u) : undefined) }); await ready(x.p); await f(r, x.p); assert.deepEqual(x.errors, []); } finally { if (x) await x.end(); r.stop(); }
}
const create = (p) => p.click('.mts-form [type="submit"]'), said = async (p) => { await p.waitForFunction(() => (document.querySelector(".mts-form .gls-err") || {}).textContent); return p.innerText(".mts-form .gls-err"); };

test("SP1 each effort the form offers is the one that is kept and shown, for a cloud task and for an alert", () => real(async (r, p) => {
  await p.click("#mtsNew"); const all = await p.$$eval("#cdsEffort option", (l) => l.map((o) => o.value)); assert.ok(all.includes("xhigh")); await p.click(".mts-form .gls-x");
  for (const at of ["tasks", "alerts"]) for (const e of all) { await p.click('[data-mts-top="' + at + '"]'); await p.click("#mtsNew"); await p.fill("#cdsName", "With " + e); await p.fill("#cdsWords", "When a pull request is opened, read it."); await p.selectOption("#cdsEffort", e); await create(p); await saved(p); }
  const kept = (l) => Object.fromEntries(l.map((t) => [t.name, t.effort])), want = Object.fromEntries(all.map((e) => ["With " + e, e])); assert.deepEqual(kept((await r.sched()).triggers), want); assert.deepEqual(kept(await r.alerts()), want);
  await p.click('li[data-id] [data-open]:has-text("With xhigh")'); assert.match(await p.innerText(".mts-open"), /Extra high effort/); await p.click("[data-edit]"); await p.waitForSelector("#cdsEffort"); assert.equal(await p.inputValue("#cdsEffort"), "xhigh");
}));
