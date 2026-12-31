// A TEAMMATE'S PLACE ON THE PAGE, READ ONLY (2026-12-26; public/seat-view.js), in a real browser on the real Worker.
import { test } from "node:test";
import assert from "node:assert/strict";
import { open, shot, skip, done } from "./team-page-kit.mjs";
import { talk } from "./messages-fakes.mjs";

test.after(done);
async function shop() {
  const w = talk({ mail: true, more: { APP_ORIGIN: "https://gofarther.test" } }), who = {};
  for (const [k, name] of [["ana", "Ana"], ["leo", "Leo"], ["mia", "Mia"]]) { who[k] = w.as(k); await who[k].post("/profile", { name }); }
  const t = await w.team(who.ana), leo = await w.join(t, who.ana, who.leo), mia = await w.join(t, who.ana, who.mia), now = w.clock();
  const put = async (id, title, meta, words) => { const k = "coder/" + leo.place + "/" + id + "/"; await w.bucket.put(k + "meta.json", JSON.stringify({ id, title, at: now, turn: 1, status: "idle", teamRead: 1, ...meta })); await w.bucket.put(k + "events.json", JSON.stringify(words.flatMap(([a, b]) => [{ at: now, type: "user", text: a }, { at: now, type: "text", text: b }]))); };
  await put("gloopy-a", "Van for Friday", { kind: "gloopy", name: "Rosa" }, [["Book a van for Friday", "The van is booked for 9:00 on Friday."]]);
  await put("orders-1", "Orders page", {}, [["Add a page with today’s orders <b>now</b>", "The orders page is in."]]); await put("at-home1", "On his computer", { where: "local" }, [["private", "ok"]]);
  const L = w.at(who.leo, t), M = w.at(who.mia, t), all = await L.all(); await M.say(all, "Morning, team"); await L.say(all, "Morning!"); await L.say(await L.dm(who.mia), "Lunch at one?");
  return { w, ...who, t, at: { leo, mia }, L, M };
}
const run = (name, f) => test(name, skip, async () => { const s = await shop(), pages = []; const page = async (who, o) => { const x = await open(s.w, who, o); pages.push(x); return x; }; try { await f(s, page); for (const x of pages) assert.deepEqual(x.errors, []); } finally { for (const x of pages) await x.ctx.close().catch(() => {}); s.w.end(); } });

for (const [where, dark] of [["web", false], ["web", true], ["phone", false], ["phone", true]]) run("open, look around, home again: " + where + (dark ? "-dark" : ""), async (s, page) => {
  const tag = where + (dark ? "-dark" : ""), x = await page(s.ana, { where, dark, team: s.t }), { p, see } = x, phone = where === "phone"; await p.waitForFunction(() => window.gfSeat && window.gfTeam.here && window.gfTeam.list);
  assert.equal(await p.evaluate(() => window.gfSeat.now()), null); await p.evaluate(() => { window.seen = []; addEventListener("gf:seat", (e) => window.seen.push(e.detail)); }); x.calls.length = 0;
  assert.equal(await p.evaluate((u) => window.gfSeat.open(u), s.leo.id), ""); assert.deepEqual(await p.evaluate(() => window.gfSeat.now()), { uid: s.leo.id, name: "Leo" }); await see("Rosa", "#gfSeat");
  assert.equal(await p.locator("#gfSeat textarea, #gfSeat input, #gfSeat [contenteditable]").count(), 0, "no box"); assert.doesNotMatch(await p.innerText("#gfSeat"), /View only|read only|\+/i); await shot(p, "seat-list-" + tag);
  await p.click('#gfSeat [data-gs="chat:gloopy-a"]'); await see("The van is booked for 9:00", "#gfSeat"); await shot(p, "seat-mate-" + tag); if (phone) await p.click("#gfSeat .gs-back");
  await p.click('#gfSeat [data-gs="tab:coder"]'); await see("Orders page", "#gfSeat"); assert.ok(!(await p.innerText("#gfSeat")).includes("On his computer")); await p.click('#gfSeat [data-gs="chat:orders-1"]'); await see("orders <b>now</b>", "#gfSeat"); if (phone) await p.click("#gfSeat .gs-back");
  await p.click('#gfSeat [data-gs="tab:talk"]'); await see("All of us", "#gfSeat"); await p.click('#gfSeat .gs-row:has-text("Mia")'); await see("Lunch at one?", "#gfSeat"); await shot(p, "seat-talk-" + tag);
  assert.deepEqual(await p.evaluate(() => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll("#gfSeat *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > W + 1); }).map((e) => e.className); }), []);
  const calls = x.calls.filter((c) => /\/(person|read|talks|talk|talkfile)\?uid=/.test(c[1])); assert.ok(calls.length >= 5); assert.ok(calls.every((c) => c[0] === "GET"));
  if (phone) await p.click("#gfSeat .gs-back"); await p.click("#gfSeat .gs-back"); assert.equal(await p.locator("#gfSeat").count(), 0); assert.equal(await p.evaluate(() => window.gfSeat.now()), null); assert.deepEqual(await p.evaluate(() => window.seen.map((d) => d && d.name)), ["Leo", null]);
  assert.equal((await s.M.start()).chats.reduce((a, c) => a + (c.unread || 0), 0), 2, "nothing was marked read for Mia, or anybody");
});
run("who may not is told, and the page stays; removed while open: closed", async (s, page) => {
  const m = await page(s.mia, { team: s.t }); await m.p.waitForFunction(() => window.gfSeat && window.gfTeam.list); const said = await m.p.evaluate((u) => window.gfSeat.open(u), s.leo.id); assert.ok(said.length > 10); assert.equal(await m.p.locator("#gfSeat").count(), 0);
  const x = await page(s.ana, { team: s.t }); await x.p.waitForFunction(() => window.gfSeat && window.gfTeam.list); await x.p.evaluate((u) => window.gfSeat.open(u), s.leo.id); await x.see("Rosa", "#gfSeat"); await s.ana.post("/team/" + s.t.id + "/remove", { uid: s.leo.id });
  await x.p.click('#gfSeat [data-gs="chat:gloopy-a"]'); await x.see("This can’t be opened any more"); assert.equal(await x.p.locator("#gfSeat").count(), 0); assert.ok(!(await x.p.innerText("body")).includes("The van is booked"));
});
