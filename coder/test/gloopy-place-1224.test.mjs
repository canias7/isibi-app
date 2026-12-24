// THE ASSISTANT'S PLACE OPENS GLOOPY (2026-12-24; public/one-view.js, app.js, coder.js), in a real browser: when Gloopy has a
// computer for the account; and Coming soon, as before, when it has not.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { oneSite } from "./fixtures/one-site.mjs";
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const skip = pw ? false : "no browser here";
let browser = null;
const site = async (o) => { browser = browser || await require(pw).chromium.launch(); return oneSite(browser, o); };
test.after(async () => { if (browser) await browser.close(); });
const sq = (id) => '.gf-place[data-place="' + id + '"]';
const ID = "gloopy-main", note = "Gloopy's computer is off right now. Your message is kept, and goes out by itself when it is back on.";
/** Gloopy's own answers: its chat, `waits` for a computer until `go()`. */
function gloopy({ waits = false } = {}) {
  const g = { sent: 0, waits, looks: 0 };
  const meta = () => ({ id: ID, kind: "gloopy", title: "Gloopy", status: "idle", turn: g.waits ? 1 : 2, at: Date.now() });
  const events = () => [{ type: "user", text: "Find me a dentist near the office." }, { type: "text", text: "I found three. The closest is a 5 minute walk." }, { type: "done", text: "Done." }, ...(waits ? [{ type: "note", text: note }] : []), ...(waits && !g.waits ? [{ type: "user", text: "Book the closest one" }, { type: "done", text: "Booked for Tuesday." }] : [])];
  g.api = { "/gloopy": (m, u) => (u.searchParams.get("brief") === "1" ? { ok: true, gloopy: { id: ID, status: "idle", waiting: null, pending: null } } : { ok: true, gloopy: meta(), chats: [], events: events(), browser: false }), ["/projects/" + ID]: () => ({ project: meta(), events: events(), messages: [], queue: g.waits ? [{ qid: "q1", text: "Book the closest one", at: Date.now() }] : [], running: false }),
    ["/projects/" + ID + "/state"]: () => { g.looks++; return { ok: true, events: [], next: 0, running: false, project: meta() }; } };
  g.go = () => { g.waits = false; };
  return g;
}

test("GP1 the Assistant opens Gloopy's chat when Gloopy has a computer; Coder's page is as it was on the way back; the address does not change", { skip }, async () => {
  for (const dark of [false, true]) {
    const { p, ctx, errors } = await site({ open: "c1", dark, gloopy: gloopy().api });
    await p.fill("#cdIn", "half a mess");
    await p.click(sq("assistant"));
    await p.waitForFunction(() => /5 minute walk/.test(document.getElementById("gfGloopyApp").innerText));
    assert.equal(await p.isVisible("#gfGloopyApp"), true); assert.equal(await p.isVisible("#gfApp"), false); assert.equal(await p.isVisible("#gfSoon"), false);
    assert.equal(await p.getAttribute(sq("assistant"), "aria-current"), "page"); assert.equal(new URL(p.url()).pathname, "/");
    await p.click("#gfGear"); await p.waitForSelector("#gfGloopyApp .cd-gset"); assert.equal(await p.locator(".cd-set-nav").count(), 0, "Gloopy's settings alone, not inside Coder's settings menu"); assert.equal(await p.isVisible("#gfSideWrap"), true); await p.click("#gfGloopyApp .cd-page-back"); await p.waitForSelector("#gfGloopyApp .cd-gset", { state: "detached" });
    // (The box's buttons look as Coder's do: some had no style at all in Gloopy's chat.)
    assert.deepEqual(await p.$$eval("#gfGloopyApp .cd-bglink, #gfGloopyApp #cdMic, #gfGloopyApp #cdVoiceMode, #gfGloopyApp .cd-mdd-btn", (l) => l.filter((e) => e.getClientRects().length && getComputedStyle(e).borderStyle === "outset").map((e) => e.className)), []);
    assert.equal(await p.$eval("#gfGloopyApp .cd-uav", (e) => getComputedStyle(e).position), "absolute");
    assert.equal(await p.isVisible("#gfGloopyApp"), true, "still Gloopy after Settings");
    await p.click(sq("coder")); assert.equal(await p.isVisible("#cdForm"), true); assert.equal(await p.inputValue("#cdIn"), "half a mess"); assert.equal(await p.isVisible("#gfGloopyApp"), false);
    assert.ok(await p.isVisible(".gf-item[data-chat='c1']"), "Coder's chats are back in the sidebar");
    assert.deepEqual(errors, []); await ctx.close();
  }
});
test("GP2 paused, or an error: Coming soon, and Gloopy's chat is never asked for", { skip }, async () => {
  for (const answer of [{ ok: true, paused: true, gloopy: null }, { error: "no" }]) {
    let asked = 0; const { p, ctx, errors } = await site({ gloopy: { "/gloopy": (m, u) => { if (u.searchParams.get("brief") !== "1") asked++; return answer; } } });
    await p.click(sq("assistant")); await p.waitForTimeout(400);
    assert.match(await p.innerText("#gfSoon"), /^Assistant\s+Coming soon$/); assert.equal(await p.isVisible("#gfGloopyApp"), false); assert.equal(asked, 0);
    await p.click(sq("coder")); assert.equal(await p.isVisible("#gfApp"), true); assert.deepEqual(errors, []); await ctx.close();
  }
});
test("GP3 a message that waits for a computer: said in the chat, and its answer shows by itself once it went", { skip }, async () => {
  const g = gloopy({ waits: true }), { p, ctx, errors } = await site({ gloopy: g.api });
  await p.click(sq("assistant")); await p.waitForFunction((n) => document.getElementById("gfGloopyApp").innerText.includes(n), note);
  assert.match(await p.innerText("#gfGloopyApp"), /Book the closest one/);
  g.go(); await p.waitForFunction(() => /Booked for Tuesday/.test(document.getElementById("gfGloopyApp").innerText), null, { timeout: 25_000 });
  const n = g.looks; await p.waitForTimeout(9000); assert.equal(g.looks, n, "nothing waits: no more looks"); assert.deepEqual(errors, []); await ctx.close();
});
