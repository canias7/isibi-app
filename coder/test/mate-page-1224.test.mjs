// MATE'S PAGE, WALKED AS A PERSON WOULD (2026-12-24): the real page over the real Worker, host and machine service (fixtures/mate-page.mjs),
// with a stand-in model. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { matePage } from "./fixtures/mate-page.mjs";
import { say } from "./fixtures/mate-rig.mjs";
import { addWebhook } from "../src/gloopy-webhooks.mjs";
import { keepPages } from "../src/gloopy-pages.mjs";

const pw = [process.env.PLAYWRIGHT_DIR, "/opt/node22/lib/node_modules"].filter(Boolean).map((d) => { try { return createRequire(d + "/")("playwright"); } catch { return null; } }).find(Boolean);
const HOOK = "h" + "a1b2c3d4e5f6g7h8i9j0";
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const ok = () => say('{"decision":"allow","kind":"none","why":""}');
const walk = (name, o, f) => test(name, { timeout: 120_000 }, async (t) => {
  if (!pw) return t.skip("no browser"); const b = await pw.chromium.launch();
  const x = await matePage(b, o), { p, r } = x;
  x.phone = o.on === false;
  x.side = async () => { if (x.phone) await p.click("#gfGloopyApp #cdMenu"); };
  x.send = async (s) => { await p.fill("#gfGloopyApp #cdIn", s); await p.press("#gfGloopyApp #cdIn", "Enter"); };
  x.see = (s, ms = 15000) => p.waitForFunction((w) => document.querySelector("#gfGloopyApp").innerText.includes(w), s, { timeout: ms });
  // (A reload on the desktop opens the app's own first place: Mate's is one press away, as for a person.)
  x.reload = async () => { await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForFunction(() => window.GloopyView && document.querySelector(".gf-place, .gf-tab")); await p.waitForTimeout(800); if (!(await p.locator("#gfGloopyApp.gls #cdForm").isVisible())) { await p.evaluate(() => window.GloopyView.attention()); await p.evaluate((ph) => document.querySelector(ph ? '.gf-tab[data-agent="gloopy"]' : '.gf-place[data-place="assistant"]').click(), x.phone); } };
  x.steps = (l) => { let i = 0; r.answer = (q) => ((q.tools || []).length ? l[Math.min(i++, l.length - 1)] : ok()); };
  x.make = async (n, job) => { await x.side(); await p.click("#glsNew"); await p.fill("#glsName", n); await p.fill("#glsJob", job); await p.click('.gls-dlg [type="submit"]'); await p.waitForFunction((w) => document.querySelector(".gls-me b")?.textContent === w, n); };
  try { await f(x, t).catch(async (e) => { console.log((await p.innerText("body")).slice(-900).replace(/\n+/g, " | ")); throw e; }); assert.deepEqual(x.errors.filter((e) => !/sandboxed/.test(e)), []); } finally { await x.end(); await b.close(); }
});
const DESK = {}, PHONE = { width: 390, height: 844, on: false };

for (const [where, o] of [["desktop", DESK], ["phone", PHONE]]) walk("WM1 " + where + ": a Mate made, a message, a reload in the middle, an OK asked and kept over a reload, an error, the computer off, the page offline", o, async (x) => {
  const { p, r } = x;
  await x.make("Rosa", "Watch my orders");
  r.hold = (q) => (q.tools || []).length > 0; x.steps([say("It arrives Friday.")]);
  await x.send("Where is it?"); await r.gate(); await x.reload(); await x.see("Working");
  assert.equal(await p.textContent(".gls-me b"), "Rosa", "the same Mate after the reload");
  r.open(); await x.see("It arrives Friday.");
  // Ask, on the Permissions page.
  await x.side(); await p.click("#glsPerm"); await p.click('.gls-perm label:has([name="t_bash"][value="ask"])'); await p.waitForFunction(() => { const i = document.querySelector('[name="t_bash"][value="ask"]'); return i.checked && !i.closest("fieldset").disabled; }); await p.click("#gfGloopyApp .cd-page-back");
  const cmd = { command: "echo hi > made.txt" };
  x.steps([say("", [call("bash", cmd, "b1")]), say("", [call("bash", cmd, "b2")]), say("It is made.")]);
  await x.send("Make it"); await p.waitForSelector('#gfGloopyApp [data-approve="once"]'); await x.reload();
  await p.click('#gfGloopyApp [data-approve="once"]'); await x.see("It is made.");
  // The model fails, then the computer is off, then this page has no connection.
  r.answer = () => { throw new Error("HTTP 503 upstream"); }; await x.send("hello"); await x.see("The AI could not be reached");
  r.up = false; await x.send("are you there?"); await x.see("Your message is kept, and goes out by itself"); r.up = true; x.steps([say("Yes, I am here.")]); await r.settle(); await x.see("Yes, I am here.", 25000);
  r.cut = true; await x.send("one more"); await x.see("Connection lost"); assert.equal(await p.inputValue("#gfGloopyApp #cdIn"), "one more", "what was typed is back in the box"); r.cut = false;
});

walk("WM2: another Mate at work shows it is done soon after, while this one is open", DESK, async (x) => {
  const { p, r } = x; await x.make("Inbox", "Read"); await x.make("Travel", "Fly");
  r.hold = (q) => (q.tools || []).length > 0; x.steps([say("Found one.")]); await x.send("Go"); await r.gate();
  await p.click('.gls-bot:has-text("Inbox")'); await p.waitForFunction(() => /Working/.test([...document.querySelectorAll(".gls-bot")].find((b) => b.textContent.includes("Travel")).textContent));
  r.open(); await r.settle(); await p.waitForFunction(() => /Found one/.test([...document.querySelectorAll(".gls-bot")].find((b) => b.textContent.includes("Travel")).textContent), null, { timeout: 11000 });
});

const settings = async (x, page) => { await x.side(); await x.p.click("#gfGear"); await x.p.click('[data-gs-page="' + page + '"]'); };
walk("WM3: Settings, Computer: how it is, and Update, Restart and Reset, each asked first; off, it says so with no buttons", PHONE, async (x) => {
  const { p, r } = x; await settings(x, "computer"); await p.waitForFunction(() => /Not made yet/.test(document.querySelector(".gls-pcs").innerText)); assert.equal(await p.locator("[data-pc]").count(), 0);
  await p.click('[data-gs="close"]'); x.steps([say("Hello.")]); await x.send("Hi"); await x.see("Hello."); await x.see("Ready"); await r.settle();
  const did = []; const renew = r.pool.renew; r.pool.renew = async (id, how) => { did.push(how); return how === "reset" ? { ok: false, why: "busy" } : renew(id, how); };
  await settings(x, "computer"); await p.click('[data-pc="recover"]'); await p.click(".gls-dlg [data-no]"); assert.deepEqual(did, [], "nothing without a yes");
  for (const [k, said] of [["update", "Done."], ["recover", "Done."], ["reset", "busy"]]) { await p.click('[data-pc="' + k + '"]:not([disabled])'); await p.click(".gls-dlg .is-bad"); await p.waitForFunction((s) => (document.querySelector('.gls-pcs [role="status"]') || {}).textContent?.includes(s), said, { timeout: 20000 }); }
  assert.deepEqual(did, ["update", "recover", "reset"]);
  await p.click('[data-gs="close"]'); r.up = false; await settings(x, "computer"); await p.waitForFunction(() => /Off right now/.test(document.querySelector(".gls-pcs").innerText)); assert.equal(await p.locator("[data-pc]").count(), 0);
  assert.equal(await p.$eval("#gsRoute, .cd-gset", (e) => !!e), true);
});

walk("WM4: the pages it made are listed under Files, to open and delete; its web addresses on Schedule, to copy and stop; its keys in the Vault, to remove", DESK, async (x) => {
  const { p, r } = x, uid = "u1";
  await keepPages(r.bucket, uid, [{ id: "pabcdefghij", title: "Trip plan", html: "<h1>Trip</h1>" }]);
  const pages = (await r.json("projects/gloopy-main/pages")).pages; assert.equal(pages.length, 1, JSON.stringify(pages));
  await addWebhook(r.bucket, uid, "me@x.y", { id: HOOK, name: "New sale", task: "Write it down." });
  assert.equal((await r.json("projects/gloopy-main/secret", { method: "POST", body: { host: "api.shop.example", name: "Shop key", value: "not-a-real-key" } })).ok, true);
  const got = await r.go("projects/gloopy-main/secret"), text = await got.text(); assert.match(text, /Shop key/); assert.doesNotMatch(text, /not-a-real-key/, "never a value");
  await settings(x, "files"); await p.waitForSelector(".gls-set [data-open]"); await p.click(".gls-set [data-open]"); await p.waitForSelector("#cdPageView iframe"); await p.click(".cd-pageview-x");
  await p.click('.gls-set [data-name="Trip plan"]'); await p.click(".gls-dlg .is-bad"); await p.waitForFunction(() => !document.querySelector(".gls-set [data-open]")); assert.equal((await r.json("projects/gloopy-main/pages")).pages.length, 0);
  await p.click('[data-gs-page="vault"]'); await p.click('[data-vault-tab="keys"]'); await p.click("[data-key-remove]"); assert.equal((await r.json("projects/gloopy-main/secret")).secrets.length, 1, "asked once more first");
  await p.click("[data-key-remove]"); await x.p.waitForFunction(() => /No keys yet/.test(document.querySelector(".cd-vault").innerText)); assert.equal((await r.json("projects/gloopy-main/secret")).secrets.length, 0); await p.click('[data-gs="close"]');
  await p.evaluate(() => { window._copied = []; Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window._copied.push(t); } }, configurable: true }); });
  await p.click("#glsSched"); await p.waitForSelector("[data-hook]"); await p.click("[data-hook] [data-copy]"); await p.click("[data-hook] [data-key]"); await p.waitForFunction(() => window._copied.length === 2);
  const c = await p.evaluate(() => window._copied); assert.match(c[0], /^https:\/\//); assert.ok(c[1].length > 20 && c[1] !== c[0]);
  await p.click("[data-hook] [data-del]"); await p.click(".gls-dlg .is-bad"); await p.waitForFunction(() => !document.querySelector("[data-hook]")); assert.equal((await r.json("projects/gloopy-main/webhooks")).webhooks.length, 0);
});

walk("WM5: Mate's switches are black and white", DESK, async (x) => {
  await settings(x, "perms"); assert.equal(await x.p.$eval("#gsMonitor", (e) => { e.style.transition = "none"; return getComputedStyle(e).backgroundColor; }), "rgb(31, 30, 29)");
});
