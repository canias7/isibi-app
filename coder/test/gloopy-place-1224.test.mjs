// THE ASSISTANT'S PLACE OPENS GLOOPY (2026-12-24; public/one-view.js, app.js, coder.js), in a real browser: when Gloopy has a
// computer for the account; Coming soon when the server could not say (switched off: gloopy-off-1224.test.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { deflateSync, crc32 } from "node:zlib";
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
const ID = "gloopy-main", note = "Mate's computer is off right now. Your message is kept, and goes out by itself when it is back on.";
/** Gloopy's own answers: its chat, `waits` for a computer until `go()`. */
function gloopy({ waits = false } = {}) {
  const g = { sent: 0, waits, looks: 0 };
  const meta = () => ({ id: ID, kind: "gloopy", title: "Mate", status: "idle", turn: g.waits ? 1 : 2, at: Date.now() });
  const events = () => [{ type: "user", text: "Find me a dentist near the office." }, { type: "text", text: "I found three. The closest is a 5 minute walk." }, { type: "done", text: "Done." }, ...(waits ? [{ type: "note", text: note }] : []), ...(waits && !g.waits ? [{ type: "user", text: "Book the closest one" }, { type: "done", text: "Booked for Tuesday." }] : [])];
  g.api = { "/gloopy": (m, u) => (u.searchParams.get("brief") === "1" ? { ok: true, gloopy: { id: ID, status: "idle", waiting: null, pending: null } } : { ok: true, gloopy: meta(), chats: [], events: events(), browser: false }), ["/projects/" + ID]: () => ({ project: meta(), events: events(), messages: [], queue: g.waits ? [{ qid: "q1", text: "Book the closest one", at: Date.now() }] : [], running: false }),
    ["/projects/" + ID + "/state"]: () => { g.looks++; return { ok: true, events: [], next: 0, running: false, project: meta() }; } };
  g.go = () => { g.waits = false; };
  return g;
}

test("GP1 the Assistant opens Mate's chat when Mate has a computer; Coder's page is as it was on the way back; the address does not change", { skip }, async () => {
  for (const dark of [false, true]) {
    const { p, ctx, errors } = await site({ open: "c1", dark, gloopy: gloopy().api });
    await p.fill("#cdIn", "half a mess");
    await p.click(sq("assistant"));
    await p.waitForFunction(() => /5 minute walk/.test(document.getElementById("gfGloopyApp").innerText));
    assert.equal(await p.isVisible("#gfGloopyApp"), true); assert.equal(await p.isVisible("#gfApp"), false); assert.equal(await p.isVisible("#gfSoon"), false);
    assert.equal(await p.getAttribute(sq("assistant"), "aria-current"), "page"); assert.equal(new URL(p.url()).pathname, "/");
    await p.click("#gfGear"); await p.click('.ac-row[data-ac="mate-settings"]'); await p.waitForSelector("#gfGloopyApp .cd-gset"); assert.equal(new URL(p.url()).pathname, "/gloopy/settings"); assert.equal(await p.locator(".cd-set-nav").count(), 1, "one Settings, with its list"); await p.click(".cd-set-back"); await p.waitForSelector("#gfGloopyApp .cd-gset", { state: "detached" }); assert.equal(new URL(p.url()).pathname, "/");
    // (The box's buttons look as Coder's do: some had no style at all in Gloopy's chat.)
    assert.deepEqual(await p.$$eval("#gfGloopyApp .cd-bglink, #gfGloopyApp #cdMic, #gfGloopyApp #cdVoiceMode, #gfGloopyApp .cd-mdd-btn", (l) => l.filter((e) => e.getClientRects().length && getComputedStyle(e).borderStyle === "outset").map((e) => e.className)), []);
    assert.equal(await p.$eval("#gfGloopyApp .cd-uav", (e) => getComputedStyle(e).position), "absolute");
    assert.equal(await p.isVisible("#gfGloopyApp"), true, "still Mate after Settings");
    await p.click(sq("coder")); assert.equal(await p.isVisible("#cdForm"), true); assert.equal(await p.inputValue("#cdIn"), "half a mess"); assert.equal(await p.isVisible("#gfGloopyApp"), false);
    assert.ok(await p.isVisible(".gf-item[data-chat='c1']"), "Coder's chats are back in the sidebar");
    assert.deepEqual(errors, []); await ctx.close();
  }
});
test("GP1b the page loads again while the app is on Mates: its chat and its sidebar come up, not an empty side", { skip }, async () => {
  const { p, ctx, errors } = await site({ gloopy: gloopy().api, place: "assistant" });
  await p.waitForSelector("#gfGloopyApp .cd-thread, #gfGloopyApp .gls-line", { timeout: 8000 });
  await p.waitForFunction(() => !document.documentElement.classList.contains("gf-one-away") && document.getElementById("gfRecents").innerText.trim(), null, { timeout: 8000 });
  assert.equal(await p.isVisible("#gfSoon"), false); assert.deepEqual(errors, []); await ctx.close();
});
test("GP2 an error, or an answer that says neither: Coming soon, and Mate's chat is never asked for", { skip }, async () => {
  for (const answer of [{}, { error: "no" }]) {
    let asked = 0; const { p, ctx, errors } = await site({ gloopy: { "/gloopy": (m, u) => { if (u.searchParams.get("brief") !== "1") asked++; return answer; } } });
    await p.click(sq("assistant")); await p.waitForTimeout(400);
    assert.match(await p.innerText("#gfSoon"), /^Mates\s+Coming soon$/); assert.equal(await p.isVisible("#gfGloopyApp"), false); assert.equal(asked, 0);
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
// GLOOPY'S COMPUTER ON THE PAGE (2026-12-24): the small icon and its panel, against a stand-in for the computer.
const PIC = (() => { // (a plain 1600 by 1000 picture)
  const part = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b)); return Buffer.concat([n, b, c]); };
  const h = Buffer.alloc(13); h.writeUInt32BE(1600, 0); h.writeUInt32BE(1000, 4); h[8] = 8;
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), part("IHDR", h), part("IDAT", deflateSync(Buffer.alloc(1601 * 1000, 120).map((x, k) => (k % 1601 ? x : 0)))), part("IEND", Buffer.alloc(0))]).toString("base64");
})();
test("GP4 the computer icon: closed until clicked; the whole screen at the right with Live, full screen and Take control; your click, double and right click, drag, keys and wheel land on it; handed back when closed", { skip }, async () => {
  for (const dark of [false, true]) {
    const g = gloopy(), posts = [], looks = []; let control = false;
    g.api["/gloopy"] = ((was) => (m, u) => ({ ...was(m, u), browser: true, screen: true }))(g.api["/gloopy"]);
    const { p, ctx, errors } = await site({ dark, gloopy: g.api });
    await p.route("**/projects/" + ID + "/screen*", async (r) => {
      const q = r.request(), u = new URL(q.url());
      if (q.method() === "GET") { looks.push(u.search); if (u.searchParams.get("since")) await new Promise((ok) => setTimeout(ok, 300)); return r.fulfill({ json: { ok: true, view: "screen", hash: "a1", ...(u.searchParams.get("since") ? { same: true } : { shot: PIC }), w: 1600, h: 1000, control, working: false } }).catch(() => {}); }
      const b = q.postDataJSON(); posts.push(b); if (typeof b.take === "boolean") control = b.take;
      return r.fulfill({ json: { ok: true, view: "screen", control, working: false } });
    });
    await p.click(sq("assistant")); await p.waitForSelector("#cdPc"); await p.waitForTimeout(500);
    assert.equal(await p.locator("#cdScr").count(), 0, "closed by itself"); assert.equal(looks.length, 0, "and nothing is asked of the computer"); assert.equal(await p.locator("#cdWeb").count(), 0, "no round button beside it");
    const icon = await p.locator("#cdPc").boundingBox(); assert.ok(icon.x > 1440 - 70 && icon.y < 50, "at the top right"); assert.equal(icon.width, 42);
    await p.click("#cdPc"); await p.waitForSelector("#cdScr #cdWebImg"); await p.waitForFunction(() => document.getElementById("cdWebImg").naturalWidth === 1600);
    assert.match(looks[0], /view=screen/); assert.match(await p.innerText("#cdScr"), /^Mate’s computer\s+Live[\s\S]*Take control$/);
    const panel = await p.locator("#cdScr").boundingBox(), pic = await p.locator(".cd-scr-pic").boundingBox(), take = await p.locator("#cdWebTake").boundingBox();
    assert.deepEqual([panel.y, panel.height, Math.round(panel.x + panel.width), panel.width], [84, 796, 1420, 420]); assert.ok(Math.abs(pic.width / pic.height - 1.6) < 0.02);
    assert.ok(pic.y - panel.y < 70, "right under its name"); assert.ok(take.y > pic.y + pic.height && Math.abs(take.x + take.width / 2 - (pic.x + pic.width / 2)) < 2, "Take control centred under it");
    const box = await p.locator("#gfGloopyApp #cdForm").boundingBox(); assert.ok(box.x + box.width <= panel.x, "the chat makes room");
    await p.mouse.click(pic.x + 50, pic.y + 50); await p.waitForTimeout(400); assert.deepEqual(posts, [], "watching sends nothing");
    await p.click("#cdWebTake"); await p.waitForSelector("#cdWebGive"); assert.equal(posts[0].take, true); posts.length = 0;
    const at = await p.locator("#cdWebImg").boundingBox(), X = (n) => at.x + (n / 1600) * at.width, Y = (n) => at.y + (n / 1000) * at.height, near = (a, b) => Math.abs(a - b) <= 4;
    const sent = async (n) => { for (let i = 0; i < 60 && posts.length < n; i++) await p.waitForTimeout(50); assert.equal(posts.length, n, JSON.stringify(posts)); return posts[n - 1].input; };
    await p.mouse.click(X(800), Y(500)); let i = await sent(1); assert.ok(i.kind === "click" && i.view === "screen" && !i.double && near(i.x, 800) && near(i.y, 500), JSON.stringify(i));
    await p.mouse.dblclick(X(400), Y(300)); await p.waitForTimeout(400); i = await sent(2); assert.ok(i.double === true && near(i.x, 400));
    await p.mouse.click(X(200), Y(200), { button: "right" }); i = await sent(3); assert.equal(i.button, 3);
    await p.mouse.move(X(100), Y(100)); await p.mouse.down(); await p.mouse.move(X(600), Y(400), { steps: 4 }); await p.mouse.up(); i = await sent(4); assert.ok(i.kind === "drag" && near(i.x, 100) && near(i.x2, 600) && near(i.y2, 400));
    await p.keyboard.type("hi"); i = await sent(5); assert.equal(i.text, "hi"); await p.keyboard.press("Meta+c"); i = await sent(6); assert.equal(i.key, "Control+C");
    await p.mouse.move(X(800), Y(500)); await p.mouse.wheel(0, 300); i = await sent(7); assert.ok(i.kind === "scroll" && i.dy === 300 && near(i.x, 800));
    await p.click("#cdScrFull"); assert.deepEqual(await p.locator("#cdScr").boundingBox(), { x: 0, y: 0, width: 1440, height: 900 }); await p.click("#cdScrFull");
    assert.equal(await p.locator("#cdWebClose").count(), 0, "no ✕: the icon hides it"); await p.click("#cdPc"); assert.equal(await p.locator("#cdScr").count(), 0); await sent(8); assert.equal(posts[7].take, false, "closing hands it back");
    const n = looks.length; await p.waitForTimeout(1500); assert.ok(looks.length <= n + 1, "nothing is asked once closed"); assert.deepEqual(errors, []); await ctx.close();
  }
});
