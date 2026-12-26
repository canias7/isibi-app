// WHAT A MATE ASKS OF THE PHONE, WITH THE NETWORK GONE FOR A MOMENT (2026-12-26): the request is taken all the same, and done once. The real
// page in a real browser, a stand-in phone and server; then the server's own side of it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { site, chromium, skip as noPw } from "./phone-site.mjs";
import { shell, IOS_UA } from "./fixtures/phone-shell.mjs";
import { phonePlugin, phoneServer, ask } from "./fixtures/phone-tools.mjs";
import { phoneApi } from "./fixtures/phone-list.mjs";
import { bucketOf } from "./fixtures/mate-rig.mjs";
import { phoneJob, phonePage } from "../src/gloopy-phonetools.mjs";

test("MN1 the page asks again when its first word to the server is lost, and does the thing once", { ...noPw, timeout: 60_000 }, async () => {
  const CAL = ask(1, "calendar.add", { title: "Dentist", start: "2026-12-29T09:00" }, "add “Dentist”"), s = phoneServer({ asks: [CAL] }), g = phoneApi({ state: { running: false } }), b = await chromium.launch({ args: ["--no-sandbox"] }); let lost = 0;
  try {
    const x = await site(b, { width: 393, height: 852, start: "/gloopy", ready: false, ua: IOS_UA, init: shell() + phonePlugin({ things: { calendar: "on" } }), api: async (k, body, u) => { if (/phone\/take$/.test(k) && lost++ < 2) return [503, { error: "away" }]; return s.api(k, body) || g.api(k, body, u); } });
    for (let i = 0; i < 150 && !s.of("answer").length; i++) await x.page.waitForTimeout(100);
    assert.equal(s.of("answer").length, 1); assert.equal((await x.page.evaluate(() => window.__native.of("PhoneTools.act"))).length, 1); assert.deepEqual(x.errors.filter((e) => !/503/.test(String(e))), []); await x.ctx.close();
  } finally { await b.close(); }
});

test("MN2 the server tells the phone that took it the same again, and no other phone", async () => {
  const b = bucketOf(), at = 1_800_000_000_000, things = { calendar: "on" }, one = { id: "a".repeat(16), key: "1".repeat(64), platform: "ios", name: "iPhone", things }, two = { ...one, id: "b".repeat(16), key: "2".repeat(64) };
  const page = (path, who, more = {}) => phonePage({ bucket: b, uid: "u1", method: "POST", path: [path], body: { ...who, ...more }, now: () => at });
  await page("beat", one); await page("beat", two);
  const made = await phoneJob({ bucket: b, job: { uid: "u1", chat: "gloopy-main", turn: "1" }, body: { op: "ask", tool: "phone_calendar", act: "calendar.add", args: { title: "Dentist", start: "2026-12-29T09:00" } }, now: () => at }); assert.ok(made.id, JSON.stringify(made));
  const a = [one, two].map((who) => page("beat", who)), who = (await a[0]).body.asks.length ? one : two, other = who === one ? two : one;
  const first = await page("take", who, { ask: made.id }), again = await page("take", who, { ask: made.id, again: true }); assert.equal(first.status, 200); assert.deepEqual(again, first); assert.equal((await page("take", other, { ask: made.id, again: true })).status, 409);
  assert.equal((await page("answer", who, { ask: made.id, result: { id: "E1" } })).status, 200); assert.equal((await page("take", who, { ask: made.id, again: true })).status, 409, "answered: over");
});
