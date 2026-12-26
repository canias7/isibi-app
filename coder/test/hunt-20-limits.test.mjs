// THE PHONE APP AT ITS LIMITS (2026-12-26): a file's long name, a share that is too much, a card that gives way to another, and an
// answer that never arrives. The real page in a real browser; the phone and the server are stand-ins.
import { test } from "node:test";
import assert from "node:assert/strict";
import { site, chromium, skip as noPw } from "./phone-site.mjs";
import { shell, IOS_UA, ANDROID_UA } from "./fixtures/phone-shell.mjs";
import { phonePlugin, phoneServer, ask } from "./fixtures/phone-tools.mjs";
import { phoneApi } from "./fixtures/phone-list.mjs";

const skip = { ...noPw, timeout: 90000 };
let B = null;
const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
async function app({ ua = IOS_UA, plugin = {}, server = {}, api = null } = {}) {
  const v = phoneServer(server), g = phoneApi({ state: { running: false } });
  const x = await site(await browser(), { ua, width: 360, height: 740, start: "/gloopy", ready: false, init: shell() + phonePlugin(plugin), api: async (k, b, u) => (api && api(k, b)) || v.api(k, b) || g.api(k, b, u) }), p = x.page; p.setDefaultTimeout(15000);
  const toast = (re) => p.waitForFunction((s) => new RegExp(s).test((document.querySelector(".gf-ph-toast") || {}).textContent || ""), re.source, { timeout: 25000 });
  return { ...x, p, v, toast };
}
const bytes = (s) => Buffer.byteLength(s, "utf8");

test("H20-13 a saved file's name fits what a phone's storage takes, keeps its ending, and is never half a letter", skip, async () => {
  const s = await site(await browser(), { ua: IOS_UA, init: shell() }), p = s.page;
  const name = async (n) => { await p.evaluate((x) => window.gfPhone.save(x, "data:text/plain,hi"), n); return (await p.evaluate(() => window.__native.of("Filesystem.writeFile").at(-1).path)).replace(/^shared\//, ""); };
  assert.equal(await name("a".repeat(116) + ".pdf"), "a".repeat(116) + ".pdf"); assert.equal((await name("a".repeat(117) + ".pdf")).length, 120);
  for (const c of ["報", "é", "😀"]) { const n = await name(c.repeat(150) + ".pdf"); assert.ok(bytes(n) <= 240 && n.endsWith(c + ".pdf") && n.isWellFormed(), n + " is " + bytes(n)); }
  for (const [n, want] of [["", "file"], ["...", "file"], ["../../x.txt", "-..-x.txt"], ["a/b:c?.txt", "a-b-c-.txt"]]) assert.equal(await name(n), want); await s.ctx.close();
});
test("H20-14 shared from another app: ten files come, an eleventh is said for what it is; a long name keeps its ending; a text that was cut is said", skip, async () => {
  const f = (n) => ({ name: n, type: "text/plain", data: Buffer.from("hi").toString("base64") });
  const a = await app({ plugin: { intake: [{ kind: "share", text: "", files: Array.from({ length: 10 }, (_, i) => f(i ? "n" + i + ".txt" : "x".repeat(200) + ".txt")), left: 1, mate: "gloopy-main" }] } });
  await a.p.evaluate(() => { const G = window.GloopyView; window.__given = []; G.give = async (id, o) => { window.__given.push([o.files.map((x) => x.name), o.text.length]); return true; }; });
  await a.toast(/10 files/); assert.doesNotMatch(await a.p.textContent(".gf-ph-toast"), /too large/); const [names] = (await a.p.evaluate(() => window.__given))[0]; assert.equal(names.length, 10); assert.equal(names[0].length, 120); assert.match(names[0], /x\.txt$/);
  await a.p.evaluate(() => window.__phone.give([{ kind: "share", text: "", files: [{ name: "a.txt", type: "text/plain", data: "aGk=" }], left: 2, mate: "gloopy-main" }])); await a.toast(/2 files were too large/);
  for (const [n, cut] of [[19999, false], [20000, true]]) { await a.p.evaluate((k) => { document.querySelector(".gf-ph-toast")?.remove(); window.__phone.give([{ kind: "share", text: "w".repeat(k), files: [], mate: "gloopy-main" }]); }, n); await a.p.waitForFunction((k) => window.__given.at(-1)[1] === k, n); if (cut) await a.toast(/20,000/); else { await a.p.waitForTimeout(300); assert.equal(await a.p.locator(".gf-ph-toast").count(), 0); } }
  await a.ctx.close();
});
test("H20-15 what waited while the phone was away is still offered after a photo's card took its place", skip, async () => {
  const LATER = ask(1, "calendar.add", { title: "Dentist", start: "2026-12-29T09:00" }, "add “Dentist” to your calendar"), PH = ask(2, "photo.ask", { why: "the label" }, "get a photo");
  const a = await app({ server: { later: [LATER] } }); await a.p.waitForSelector(".gf-pt >> text=Dentist"); a.v.asks.push(PH);
  await a.p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await a.p.waitForSelector(".gf-pt >> text=Mate asks for a photo"); await a.p.click('.gf-pt [data-k="no"]');
  await a.p.waitForSelector(".gf-pt >> text=Dentist"); assert.equal(a.v.of("decline").length, 0); await a.ctx.close();
});
test("H20-16 done from its card, and Mate can't be told: said so, not “Mate will go on”", skip, async () => {
  const LATER = ask(1, "calendar.add", { title: "Dentist", start: "2026-12-29T09:00" }, "add “Dentist” to your calendar"); let n = 0;
  const a = await app({ plugin: { things: { calendar: "on" } }, server: { later: [LATER] }, api: (k) => (/phone\/answer$/.test(k) ? (n++, [409, { error: "that request is over" }]) : undefined) });
  await a.p.click('.gf-pt [data-k="yes"]'); await a.toast(/did not hear/); assert.equal(n, 1); await a.ctx.close();
});
