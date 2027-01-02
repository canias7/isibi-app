// A MATE'S HELPERS ON THE PAGE (2027-01-02): "N running tasks" over its message box while they work, the window with a card for each, one opened to read, write to
// and stop, and its chat after they are done, where the Mate asks for the step a helper left. The same window, link and rows as Coder's; an older chat's helpers
// draw as they did. The website and a phone; the steps come from the real loop (fixtures/mate-helpers-story.mjs). No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./phone-site.mjs";
import { cloudChat, machine, wait } from "./fixtures/bg-page.mjs";
import { story, ASK } from "./fixtures/mate-helpers-story.mjs";

if (!chromium && process.env.CODER_TESTS_NEED_BROWSER) throw new Error("playwright is needed for these tests");
const skip = { skip: !chromium && "playwright not installed", timeout: 120_000 };
const SIZES = [{ width: 1280, height: 860 }, { width: 390, height: 844 }], one = (t) => String(t).replace(/\s+/g, " ").trim();
const INNER = /general-purpose|web-fetch|\bCoder\b|\bsubagent/i;

test("MHP1 while three helpers work: the link, the window with one card each, one opened to read along, written to and stopped; its words are a Mate's", skip, async () => {
  const s = await story(), b = await chromium.launch();
  try {
    for (const o of SIZES) {
      const m = machine({ background: [...s.rows], outs: s.outs() }), x = await cloudChat(b, m, { ...o, mate: true, ask: ASK, events: s.during.slice(1) });
      m.on = (method, p, q, body) => (p === "/wfctl" && typeof body.helper === "string" && body.helper ? [200, { ok: true }] : null);
      assert.ok(await x.until(async () => (await x.link()) === "3 running tasks"), await x.link());
      assert.match(one(await x.p.innerText(x.A + ".cd-thread")), /3 helpers .*You can keep writing to me/);
      assert.equal(await x.p.locator(x.A + ".cd-compose textarea").isEnabled(), true, "the person goes on chatting");
      await x.openBg(); assert.equal(await x.p.getAttribute(x.A + '[data-bg-kind="helpers"]', "aria-pressed"), "true", "it opens on Helpers");
      const cards = await x.cards(); assert.equal(cards.length, 3); for (const [i, n] of ["Hotel", "Flights", "Places to eat"].entries()) assert.match(cards[i], new RegExp("^" + n + " Helper \\d+m? ?\\d*s? ?View transcript$"));
      assert.doesNotMatch(await x.p.innerText(x.A + ".cd-bgw-win"), INNER);
      // One opened: what it was asked, what it wrote and did; no order of the engine's among it.
      await x.p.click(x.A + '[data-bg-tr="h1"]'); await x.p.waitForSelector(x.A + ".hc-win"); const read = async () => one(await x.p.innerText(x.A + ".hc-win"));
      assert.ok(await x.until(async () => /Casa do Fado looks best/.test(await read())), await read()); assert.match(await read(), /^Hotel Running · .*Find a hotel near Alfama in Lisbon for 2 adults/); assert.doesNotMatch(await read(), INNER);
      // Written to: it goes to that helper, by this chat.
      await x.p.fill("#hcIn", "Breakfast must be included."); await x.p.keyboard.press("Enter"); assert.ok(await x.until(async () => m.posts.some(([p, v]) => p === "/wfctl" && v.helper === "h1" && v.message === "Breakfast must be included.")), JSON.stringify(m.posts));
      // Stopped from there, and the rest together from the window.
      await x.p.click(x.A + ".hc-win [data-bg-stop]"); assert.ok(await x.until(async () => (await x.link()) === "2 running tasks"), await x.link()); assert.ok(m.posts.some(([p, v]) => p === "/bgstop" && v.id === "h1"));
      if (await x.p.locator(x.A + ".hc-win").count()) await x.p.click(x.A + ".hc-win [data-bg-back]").catch(() => {});
      await x.p.waitForSelector(x.A + "[data-bg-stopall]"); await x.p.click(x.A + "[data-bg-stopall]"); assert.ok(await x.until(async () => (await x.link()) === null), await x.link()); assert.equal(m.posts.filter(([p]) => p === "/bgstop").length, 3);
      await x.end();
    }
  } finally { await b.close(); await s.finish(); }
});

test("MHP2 after: its chat says each is done, the Mate goes on by itself and its own card asks for the step a helper left; nothing runs on", skip, async () => {
  const s = await story(), { after, result } = await s.finish(), b = await chromium.launch();
  try {
    assert.equal(result.status, "done"); assert.equal(after.filter((e) => e.type === "approval").length, 1, "one card, the Mate's");
    for (const o of SIZES) {
      const x = await cloudChat(b, machine(), { ...o, mate: true, ask: ASK, events: [...s.during.slice(1), ...after.slice(s.during.length)], mine: () => ({ pending: result.approvalRequest, waiting: "approval" }) }); await wait(600); const t = one(await x.p.innerText(x.A + ".cd-thread"));
      assert.equal(await x.link(), null); assert.match(t, /All three are back\. The hotel form is filled in up to its last step/); assert.match(t, /Book now/); assert.doesNotMatch(t, INNER);
      assert.equal(await x.p.locator(x.A + ".gf-askc").count(), 1); assert.match(one(await x.p.innerText(x.A + ".gf-askc")), /Book now/); assert.equal(await x.p.locator(x.A + '.gf-askc [data-approve="once"]').isEnabled(), true);
      await x.end();
    }
  } finally { await b.close(); }
});

test("MHP3 a chat from before still draws its helpers' step: who they were, what each was asked and answered", skip, async () => {
  const out = "HELPER “Prices” (finished):\n**Corner Coffee** is the cheapest.\n\nHELPER “Hours” (ran out of time):\nNothing yet.", b = await chromium.launch();
  const events = [{ type: "bash", id: "a8", tool: "helpers", verb: "Started helpers", command: "Prices, Hours", tasks: [{ name: "Prices", task: "Compare the prices" }, { name: "Hours", task: "Find the opening hours" }] }, { type: "result", id: "a8", code: 0, output: out, label: "2 helpers finished" }, { type: "text", text: "Corner Coffee it is." }, { type: "done" }];
  try {
    for (const o of SIZES) {
      const m = machine(), x = await cloudChat(b, m, { ...o, mate: true, events }); await wait(500); assert.equal(await x.link(), null);
      const line = x.p.locator(x.A + ".cd-thread button, " + x.A + ".cd-thread summary").filter({ hasText: /2 helpers/ }).first(); await line.click(); await wait(500);
      const t = one(await x.p.evaluate(() => document.body.innerText)); assert.match(t, /Prices/); assert.match(t, /Hours/); assert.match(t, /Corner Coffee it is\./); await x.end();
    }
  } finally { await b.close(); }
});
