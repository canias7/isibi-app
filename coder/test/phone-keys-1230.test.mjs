// DRAGGING A CHAT DOWN PUTS THE KEYBOARD AWAY (2026-12-30): coder/public/phone-keys.js, with real touches on the page the phone app serves
// (mobile/trial: its keyboard comes with the cursor, takes its room and goes when the box is let go of). A keyboard's own slide is a real phone's to show.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { serve } from "../mobile/trial/server.mjs";
import { browser } from "../mobile/trial/phones.mjs";
let pw = null; try { pw = createRequire(import.meta.url)("playwright"); } catch { /* skipped */ }
const skip = { skip: !pw && "playwright not installed" };

/** A chat with its keyboard up and words typed. `app`: gfApp (Coder) or gfGloopyApp (a Mate). */
async function typing(t, app, kind = "ios") {
  const x = await serve({ port: 0 }), ph = await browser(pw, { port: x.port, kind }), p = ph.page; t.after(async () => { await ph.close(); x.stop(); }); const mate = app === "gfGloopyApp";
  await p.evaluate((c) => { localStorage.setItem("trial_in", "1"); if (c) localStorage.setItem("gf_last_place", "coder"); }, !mate); await p.goto(x.url + (mate ? "/gloopy" : "/"));
  if (!mate) { await p.waitForSelector('.gf-item[data-chat="c1"]', { state: "attached", timeout: 60000 }); await p.evaluate(() => document.querySelector('.gf-item[data-chat="c1"]').click()); await p.waitForFunction(() => document.querySelector("#gfApp").innerText.includes("no longer moves"), null, { timeout: 60000 }); }
  const c = await p.context().newCDPSession(p), touch = (type, ...pts) => c.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) }), box = "#" + app + " #cdIn";
  const mid = async (s) => { const r = await p.locator(s + " >> visible=true").first().boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const o = { x, p, ph, touch, box, mid, tap: async (s) => ph.tap(...await mid(s)), up: () => p.evaluate(() => document.documentElement.classList.contains("ph-keys")), writes: () => p.evaluate(() => !!document.activeElement && document.activeElement.id === "cdIn"),
    /** What is in the chat, and where: each message's own place on the glass. */
    look: () => p.evaluate((a) => { const l = [...document.querySelectorAll("#" + a + " .cd-log")].find((e) => e.offsetHeight), r = l.getBoundingClientRect(); return { top: Math.round(l.scrollTop), far: Math.round(l.scrollHeight - l.scrollTop - l.clientHeight), h: l.clientHeight, page: scrollY, at: Math.round(l.querySelector(".cd-thread").getBoundingClientRect().top - r.top) }; }, app),
    drag: async (from, to, x0 = 200, x1 = x0) => { await touch("touchStart", [x0, from]); for (let i = 1; i <= 12; i++) { await touch("touchMove", [x0 + (x1 - x0) * i / 12, from + (to - from) * i / 12]); await p.waitForTimeout(12); } },
    /** The finger rests where it is: a browser that scrolls hands the last moves on late, and one that is let go of while they are goes on by itself. */
    rest: async (x, y) => { for (let i = 1; i <= 6; i++) { await touch("touchMove", [x, y + (i % 2) / 2]); await p.waitForTimeout(50); } } };
  await p.waitForSelector(box); await p.waitForTimeout(500); await o.tap(box); await p.waitForFunction(() => document.documentElement.classList.contains("ph-keys"), null, { timeout: 15000 }); await ph.type("half a thought"); return o;
}

for (const [app, kind] of [["gfApp", "ios"], ["gfGloopyApp", "android"]]) test("PD1 " + app + ": a drag down lets go of the box and the keyboard goes; the words stay, the messages stay under the finger, the next tap writes on", skip, async (t) => {
  const o = await typing(t, app, kind), { p } = o; assert.equal(await o.up(), true); const a = await o.look();
  await o.drag(150, 172); assert.equal(await o.writes(), true, "a few points are not a drag"); await o.touch("touchEnd"); await p.waitForTimeout(300); const b = await o.look();
  await o.drag(150, 290); await o.rest(200, 290); assert.equal(await o.writes(), false, "let go of while the finger is still down"); const c = await o.look(); assert.equal(c.page, 0); assert.ok(c.top <= b.top, "it scrolled with the finger"); assert.ok(b.top - c.top <= 145, "and by no more than it went: " + (b.top - c.top));
  await o.ph.keysDown(); await o.touch("touchEnd"); await p.waitForFunction(() => !document.documentElement.classList.contains("ph-keys"), null, { timeout: 5000 }); await p.waitForTimeout(400); const d = await o.look();
  // (The room the keyboard gave back opens under the messages: what is seen stays where it is, but for a chat that has nothing more to show under it.)
  assert.ok(d.h > c.h + 150, "the room is the chat's again"); assert.equal(d.page, 0); assert.ok(d.at === c.at || d.far <= 20, "no jump: " + [c.at, d.at, d.far]); assert.equal(await p.inputValue(o.box), "half a thought");
  await o.tap(o.box); await p.waitForFunction(() => document.documentElement.classList.contains("ph-keys")); await p.keyboard.press("End"); /* (the tap put the cursor where it fell) */ await o.ph.type(", ended"); assert.equal(await p.inputValue(o.box), "half a thought, ended"); assert.deepEqual(o.x.errors, []); assert.ok(a.h > 0);
});

test("PD2 up, sideways, two fingers, a drag on the box itself, and no keyboard: nothing is let go of", skip, async (t) => {
  const o = await typing(t, "gfApp"), { p } = o;
  for (const [why, f] of [["up", () => o.drag(330, 160)], ["sideways", () => o.drag(200, 250, 90, 330)], ["two fingers", async () => { await o.touch("touchStart", [150, 150], [250, 150]); for (let y = 160; y < 300; y += 14) await o.touch("touchMove", [150, y], [250, y]); }], ["the box", async () => { const [x, y] = await o.mid(o.box); await o.drag(y, y + 90, x); }]]) { await f(); assert.equal(await o.writes(), true, why); await o.touch("touchEnd"); await p.waitForTimeout(250); }
  await o.drag(330, 200); await o.rest(200, 290); assert.equal(await o.writes(), false, "up, then down again: from where it turned"); await o.touch("touchEnd"); await o.ph.keysDown(); assert.deepEqual(o.x.errors, []);
});

test("PD3 with the keyboard up, one tap on a button in the chat still does what it says", skip, async (t) => {
  const o = await typing(t, "gfGloopyApp"), { p } = o; await p.fill(o.box, "Please buy a bag of coffee"); await o.tap("#gfGloopyApp .cd-main-send"); await p.waitForSelector("#gfGloopyApp .cd-log [data-gl-ok], #gfGloopyApp .cd-log button:has-text('Allow'), #gfGloopyApp .cd-log button:has-text('Place')", { timeout: 20000 }).catch(() => {});
  await o.tap(o.box); await p.waitForFunction(() => document.documentElement.classList.contains("ph-keys")); await o.ph.type("wait"); await p.waitForTimeout(400);
  const b = await p.evaluate(() => { const l = [...document.querySelectorAll("#gfGloopyApp .cd-log")].find((e) => e.offsetHeight), r = l.getBoundingClientRect(); for (const e of [...l.querySelectorAll("button")].reverse()) { const q = e.getBoundingClientRect(); if (q.width && q.top > r.top && q.bottom < r.bottom && !e.disabled) { e.addEventListener("click", () => { window.__hit = (window.__hit || 0) + 1; }, true); return [q.left + q.width / 2, q.top + q.height / 2, e.textContent.trim()]; } } return null; });
  assert.ok(b, "a button is seen"); await o.touch("touchStart", [b[0], b[1]]); await o.touch("touchMove", [b[0] + 1, b[1] + 3]); await o.touch("touchEnd"); await p.waitForTimeout(300); assert.equal(await p.evaluate(() => window.__hit), 1, b[2]); assert.deepEqual(o.x.errors, []);
});
