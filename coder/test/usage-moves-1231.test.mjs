// THE MONTH'S USE MOVES BY ITSELF (2026-12-31): the bar at the top right and a phone's short one stayed as they were until something else was pressed, so after each
// answer they were one answer behind, and in a group of Mates they said 50% beside "You've used all of this month's plan". Now an answer's end asks for
// the number again, in Coder's chat, a Mate's and a group, and so does each minute the page is looked at. The real page and routes, a pretend Stripe. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, world, page, browser, end, wait } from "./money-page-kit.mjs";
import { matePage } from "./fixtures/mate-page.mjs";
import { handlePlan } from "../src/plan-routes.mjs";
import { account } from "../src/plan-ledger.mjs";
import { monthOf } from "../src/plan-config.mjs";
import { planSpace, member, KEYS } from "./plan-fakes.mjs";
import { fakeStripe } from "./plan-stripe-fake.mjs";

const skip = { skip: !chromium && "playwright not installed", timeout: 120000 };
test.after(end);
/** The number that can be seen (a computer's bar, or a phone's), and how long its bar is. */
const seen = (p) => p.evaluate(() => { const b = [...document.querySelectorAll("[data-ut], #acUse")].find((e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden"); if (!b) return ""; const i = b.querySelector("i"); return b.innerText.trim().split(/\s/)[0] + " " + i.style.width; });
const becomes = async (p, n, ms = 6000) => { await p.waitForFunction((w) => [...document.querySelectorAll("[data-ut], #acUse")].some((e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden" && e.innerText.trim().startsWith(w)), n + "%", { timeout: ms }).catch(() => {}); assert.equal(await seen(p), n + "% " + n + "%"); };

for (const where of ["web", "small", "app"]) test("Coder: when an answer ends the bar has it, with nothing pressed: " + where, skip, async () => {
  const k = await world("active"), x = await page(k, { where }), { p } = x, chat = { id: "shop-aaaa1", name: "ana/shop", repo: "ana/shop", title: "Add a gift card page", base: "main", branch: "coder/shop-aaaa1", turn: 2, at: Date.now(), mode: "default" };
  let on = false, asked = 0; const ev = [{ at: 1, type: "user", text: "Add it" }, { at: 2, type: "done", text: "It is in." }], as = () => ({ ...chat, status: on ? "running" : "idle" });
  try {
    await p.route(/\/api\/coder\/(projects|plan(?:\?|$))/, (route) => {
      const q = route.request(), at = new URL(q.url()).pathname, j = (b) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) });
      if (/\/plan$/.test(at)) { asked++; return route.fallback(); }
      if (/\/message$/.test(at)) { on = true; ev.push({ at: 3, type: "user", text: "More" }); }
      return j(/\/projects$/.test(at) ? { ok: true, projects: [as()], cloud: true } : { ok: true, project: as(), events: ev, messages: [], queue: [], running: on, next: ev.length, rules: { allow: [] } });
    });
    await x.chatOpen(); await becomes(p, 30); await x.send("More"); await wait(600); await k.use(0.25); await becomes(p, 30, 1);
    const before = asked; ev.push({ at: 4, type: "done", text: "More is in." }); on = false; await p.waitForFunction(() => /More is in/.test(document.querySelector("#gfApp").innerText)); await becomes(p, 55);
    await wait(2500); assert.equal(asked, before + 1, "asked once for one answer"); assert.deepEqual(x.errors, []);
  } finally { await x.ctx.close(); }
});

test("a page that is only looked at: a minute later it has what was used elsewhere, also Settings > Usage, and a new month starts at 0", skip, async () => {
  const k = await world("active"), x = await page(k, { before: (ctx) => ctx.clock.install() }), { p } = x;
  try {
    await x.ctx.clock.runFor(1000); await p.waitForFunction(() => window.gfPlan.month()); await p.goto("https://gofarther.test/settings/plan"); await x.ctx.clock.runFor(1000); await p.waitForSelector(".ac-use"); assert.match(await x.text(), /This month 30%/);
    await k.use(0.2); await x.ctx.clock.runFor(80_000); await p.waitForFunction(() => /This month 50%/.test(document.querySelector(".pl-page").innerText.replace(/\s+/g, " ")));
    assert.equal(await p.getAttribute(".ac-bar.is-big", "aria-valuenow"), "50"); assert.equal(await p.evaluate(() => document.querySelector(".ac-bar.is-big i").style.width), "50%");
    k.S.renew(); await k.ask("?fresh=1"); await x.ctx.clock.runFor(80_000); await p.waitForFunction(() => /This month 0%/.test(document.querySelector(".pl-page").innerText.replace(/\s+/g, " "))); assert.deepEqual(x.errors, []);
  } finally { await x.ctx.close(); }
});

test("a Mate's chat and a group: the same, also when the last answer is that everything is used", skip, async () => {
  const x = await matePage(await browser()), { p, r } = x, S = fakeStripe(), use = async (n) => { const id = "m" + Math.random(); await account(r.env, "u1", "open", { id, est: 1, who: "mate" }); await account(r.env, "u1", "close", { id, ticks: Math.round(monthOf("pro") * n) }); };
  try {
    Object.assign(r.env, KEYS, { CODER_PLANS: "on", PLAN_ACCOUNT: planSpace(), CODER_USERS: "everyone" }); await member(r.env); await use(0.3);
    await p.route(/\/api\/coder\/plan(?:[/?]|$)/, async (route) => { const q = route.request(), u = new URL(q.url()), a = await handlePlan(new Request("https://gofarther.dev" + u.pathname + u.search, { method: q.method() }), r.env, null, { authUser: async () => ({ id: "u1", email: "ana@x.test" }), coderAllowed: () => true }, { fetchFn: S.fetch }); await route.fulfill({ status: a.status, contentType: "application/json", body: await a.text() }); });
    const ids = []; for (const [name, job] of [["Rosa", "Find flights"], ["Money", "Track spending"]]) ids.push((await r.json("gloopy/chats", { method: "POST", body: { name, job } })).project.id);
    const g = (await r.json("gloopy/groups", { method: "POST", body: { name: "Trip", members: ids } })).group, box = "#gfGloopyApp #cdIn", has = (q, t) => p.waitForFunction(([a, b]) => document.querySelector(a) && document.querySelector(a).innerText.includes(b), [q, t], { timeout: 30000 });
    await p.setViewportSize({ width: 1180, height: 760 }); await p.reload(); await p.waitForFunction(() => window.GloopyView && window.gfPlan.month()); await p.evaluate(() => window.GloopyView.show("gloopy-main")); await p.waitForSelector("#gfGloopyApp.gls #cdForm", { state: "attached" }); await becomes(p, 30);
    r.hold = () => true; await p.fill(box, "Hello"); await p.press(box, "Enter"); await r.gate(1); await use(0.2); r.open(); await has("#gfGloopyApp", "Done."); await becomes(p, 50);
    await p.waitForSelector('[data-gl="' + g.id + '"]'); await p.click('[data-gl="' + g.id + '"]'); await p.waitForSelector(".mg #mgIn"); await use(0.35); await p.fill("#mgIn", "@Rosa hi"); await p.click(".mg-go"); await has(".mg", "Done."); await becomes(p, 85);
    await use(0.2); await p.fill("#mgIn", "@Rosa once more"); await p.click(".mg-go"); await has(".mg", "used all of this month"); await becomes(p, 100);
  } finally { await x.end(); }
});
