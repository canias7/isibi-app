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
const walk = (name, o, f) => test(name, { timeout: 300_000 }, async (t) => {
  if (!pw) return t.skip("no browser"); const b = await pw.chromium.launch();
  const x = await matePage(b, o), { p, r } = x;
  x.phone = o.on === false;
  // (On a phone, 2026-12-25: the list, whose menu and + have what the sidebar has; and from the list back into the open chat.)
  x.listed = () => p.evaluate(() => !!window.gfPhoneUI && window.gfPhoneUI.listOpen());
  x.side = async (go) => { if (!x.phone) return go && p.click({ permissions: "#glsPerm", "": "#gfGear" }[go.slice(1)]); if (!(await x.listed())) await p.click("#gfGloopyApp #cdMenu"); if (go) { await p.click("#phMenu"); await p.click('.ph-draw [data-go="' + go.slice(1) + '"]:not(.ph-who)'); } };
  x.chat = async () => { if (x.phone && (await x.listed())) await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:side", { detail: false }))); };
  x.send = async (s) => { await p.fill("#gfGloopyApp #cdIn", s); await p.press("#gfGloopyApp #cdIn", "Enter"); };
  x.see = (s, ms = 60000) => p.waitForFunction((w) => document.querySelector("#gfGloopyApp").innerText.includes(w), s, { timeout: ms });
  // (Each wait ends as soon as the page is there: the long limits are for a machine busy with other tests, where the browser can stand still
  // for over ten seconds. 2026-12-25.)
  // (A reload on the desktop opens the app's own first place: Mate's is one press away, as for a person.)
  x.reload = async () => { await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForFunction(() => window.GloopyView && document.querySelector(".gf-place, .gf-tab")); await p.waitForTimeout(800); if (!(await p.locator("#gfGloopyApp.gls #cdForm").isVisible())) { await p.evaluate(() => window.GloopyView.attention()); await p.evaluate((ph) => document.querySelector(ph ? '.gf-tab[data-agent="gloopy"]' : '.gf-place[data-place="assistant"]').click(), x.phone); } };
  x.steps = (l) => { let i = 0; r.answer = (q) => ((q.tools || []).length ? l[Math.min(i++, l.length - 1)] : ok()); };
  x.make = async (n, job) => { await x.side(); await p.click(x.phone ? "#phAdd" : "#glsNew"); await p.click(x.phone ? '.ph-sheet button:has-text("New Mate")' : '[data-new="mate"]'); await p.fill("#glsName", n); await p.fill("#glsJob", job); await p.click('.gls-dlg [type="submit"]'); await p.waitForFunction((w) => document.querySelector(".gls-me b, .gls-head .ph-who b")?.textContent === w, n); };
  try { await f(x, t).catch(async (e) => { console.log((await p.innerText("body").catch(() => "(the page did not answer)")).slice(-900).replace(/\n+/g, " | ")); throw e; }); assert.deepEqual(x.errors.filter((e) => !/sandboxed/.test(e)), []); } finally { await x.end(); await b.close(); }
});
const DESK = {}, PHONE = { width: 390, height: 844, on: false };

for (const [where, o] of [["desktop", DESK], ["phone", PHONE]]) walk("WM1 " + where + ": a Mate made, a message, a reload in the middle, an OK asked and kept over a reload, an error, the computer off, the page offline", o, async (x) => {
  const { p, r } = x;
  await x.make("Rosa", "Watch my orders");
  r.hold = (q) => (q.tools || []).length > 0; x.steps([say("It arrives Friday.")]);
  await x.send("Where is it?"); await r.gate(); await x.reload(); await x.see("Working");
  assert.equal(await p.textContent(".gls-me b, .gls-head .ph-who b"), "Rosa", "the same Mate after the reload");
  r.open(); await x.see("It arrives Friday.");
  // Ask, on the Permissions page.
  await x.side("=permissions"); await p.click('.gls-perm label:has([name="t_bash"][value="ask"])'); await p.waitForFunction(() => { const i = document.querySelector('[name="t_bash"][value="ask"]'); return i.checked && !i.closest("fieldset").disabled; }); await p.click("#gfGloopyApp .cd-page-back"); await x.chat();
  const cmd = { command: "echo hi > made.txt" };
  x.steps([say("", [call("bash", cmd, "b1")]), say("", [call("bash", cmd, "b2")]), say("It is made.")]);
  await x.send("Make it"); await p.waitForSelector('#gfGloopyApp [data-approve="once"]'); await x.reload();
  await p.click('#gfGloopyApp [data-approve="once"]'); await x.see("It is made.");
  // The model fails, then the computer is off, then this page has no connection.
  r.answer = () => { throw new Error("HTTP 503 upstream"); }; await x.send("hello"); await x.see("The AI could not be reached"); await r.settle(); // (That turn over first: a message sent before its end joins it.)
  r.up = false; await x.send("are you there?"); await x.see("Your message goes out by itself when it is back"); r.up = true; x.steps([say("Yes, I am here.")]); await r.settle(); await x.see("Yes, I am here.", 25000);
  r.cut = true; await x.send("one more"); await x.see("Connection lost"); assert.equal(await p.inputValue("#gfGloopyApp #cdIn"), "one more", "what was typed is back in the box"); r.cut = false;
});

walk("WM2: another Mate at work shows it is done soon after, while this one is open", DESK, async (x) => {
  const { p, r } = x; await x.make("Inbox", "Read"); await x.make("Travel", "Fly");
  // (Every 5 seconds while another one works, every 20 when none does: under 20 shows it is the first.)
  r.hold = (q) => (q.tools || []).length > 0; x.steps([say("Found one.")]); await x.send("Go"); await r.gate();
  await p.click('.gls-bot:has-text("Inbox")'); await p.waitForFunction(() => /Working/.test([...document.querySelectorAll(".gls-bot")].find((b) => b.textContent.includes("Travel")).textContent));
  r.open(); await r.settle(); await p.waitForFunction(() => /Found one/.test([...document.querySelectorAll(".gls-bot")].find((b) => b.textContent.includes("Travel")).textContent), null, { timeout: 18000 });
});

const settings = async (x, page) => { await x.side("="); await x.p.click('[data-gs-page="' + page + '"]'); };
walk("WM3: Settings, Computer: how it is, and Update, Restart and Reset, each asked first; off, it says so with no buttons", PHONE, async (x) => {
  const { p, r } = x; await settings(x, "computer"); await p.waitForFunction(() => /Not made yet/.test(document.querySelector(".gls-pcs").innerText)); assert.equal(await p.locator("[data-pc]").count(), 0);
  await p.click("#gfGloopyApp .cd-page-back"); await x.chat(); x.steps([say("Hello.")]); await x.send("Hi"); await x.see("Hello."); await x.see("Ready"); await r.settle();
  const did = []; const renew = r.pool.renew; r.pool.renew = async (id, how) => { did.push(how); return how === "reset" ? { ok: false, why: "busy" } : renew(id, how); };
  await settings(x, "computer"); await p.click('[data-pc="recover"]'); await p.click(".gls-dlg [data-no]"); assert.deepEqual(did, [], "nothing without a yes");
  for (const [k, said] of [["update", "Done."], ["recover", "Done."], ["reset", "busy"]]) { await p.click('[data-pc="' + k + '"]:not([disabled])'); await p.click(".gls-dlg .is-bad"); await p.waitForFunction((s) => (document.querySelector('.gls-pcs [role="status"]') || {}).textContent?.includes(s), said, { timeout: 40000 }); }
  assert.deepEqual(did, ["update", "recover", "reset"]);
  await p.click("#gfGloopyApp .cd-page-back"); r.up = false; await settings(x, "computer"); await p.waitForFunction(() => /Off right now/.test(document.querySelector(".gls-pcs").innerText)); assert.equal(await p.locator("[data-pc]").count(), 0);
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

for (const [where, o] of [["desktop", DESK], ["phone", PHONE]]) walk("WM6 " + where + ": its computer stops in the middle: the message stays, also after a reload, the page says so, Try again and Resume work, and so does a new message", o, async (x) => {
  const { p, r } = x, mine = (s) => p.locator('#gfGloopyApp .cd-user:has-text("' + s + '")').count(); await x.make("Rosa", "Watch my orders");
  r.hold = (q) => (q.tools || []).length > 0; x.steps([say("It arrives Friday.")]); await x.send("Where is it?"); await r.gate(); await x.reload(); await x.see("Where is it?"); assert.equal(await mine("Where is it?"), 1);
  await r.crash({ whole: true }); await x.see("Mate's computer stopped while it was working"); assert.equal(await mine("Where is it?"), 1); await x.reload(); await x.see("Try again"); assert.equal(await mine("Where is it?"), 1);
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/" + (x.phone ? "phone" : "desk") + "-50-stopped.png" });
  x.steps([say("", [call("bash", { command: "echo one" }, "c1")]), say("Halfway.")]); await p.click('#gfGloopyApp [data-resume="again"]'); await x.see("Halfway."); await r.settle(); assert.equal(await mine("Where is it?"), 2);
  await x.send("And the other one?"); await x.see("Halfway."); await r.settle(); await p.waitForFunction(() => !document.querySelector("#gfGloopyApp [data-resume]"));
  // Something was done already before it stopped: Resume, which goes on from there.
  const key = [...r.bucket.m.keys()].find((k) => /gloopy-chat-[^/]+\/events\.json$/.test(k)), at = Date.now();
  await r.bucket.put(key, JSON.stringify([{ at, type: "user", text: "Sort them" }, { at: at + 1, type: "bash", id: "z1", command: "ls" }, { at: at + 2, type: "result", id: "z1", code: 0, output: "a" }, { at: at + 3, type: "error", lost: true, text: "Mate's computer stopped while it was working." }]));
  await x.reload(); await x.see("Resume"); x.steps([say("Going on.")]); await p.click('#gfGloopyApp [data-resume="lost"]'); await x.see("Going on."); assert.equal(await mine("Your computer stopped. Carry on"), 1);
});

walk("WM7: a slow start says it is working at once, a second message waits its turn, and a reload in the middle loses neither", DESK, async (x) => {
  const { p, r } = x, real = r.deps.fetchFn; let slow = true, go; await x.make("Rosa", "Watch my orders"); const held = new Promise((ok) => { go = ok; });
  r.deps.fetchFn = async (u, o) => { const res = await real(u, o); if (slow && /\/turn$/.test(String(u))) { slow = false; await held; } return res; };
  r.hold = (q) => (q.tools || []).length > 0; x.steps([say("It arrives Friday."), say("Both are done.")]); await x.send("Where is it?"); await x.see("Thinking", 4000); await p.waitForSelector("#gfGloopyApp #cdStop", { state: "attached" });
  await r.gate(); await x.send("And the other one?"); await x.see("And the other one?"); await x.reload(); await x.see("Where is it?"); await x.see("And the other one?"); go(); r.open(); await x.see("done.", 25000); await r.settle();
  assert.equal(await p.locator("#gfGloopyApp .cd-user").count(), 2); assert.equal(await p.locator("#gfGloopyApp .cd-err").count(), 0);
});

const PIC = "data:image/jpeg;base64,/9j/" + "A".repeat(200), WHY = "the safe space its commands run in could not start on this computer, so nothing was run, and nothing outside it may be. It is tried again with your next message, and your files are as they were before this step.";
for (const [where, o] of [["desktop", DESK], ["phone", PHONE]]) walk("WM8 " + where + ": an account from before the new name reads Mate; a step that did not run keeps its title and says the whole reason below; one picture of the page, not two; a line about its computer is said once; nothing refused is asked for", o, async (x) => {
  const { p, r } = x, at = Date.now() - 60000, key = "coder/u1/gloopy-main/"; let n = 0; const e = (o) => ({ at: at + ++n * 1000, ...o });
  await r.go("gloopy"); const m = r.bucket.read(key + "meta.json"), box = { type: "error", once: true, text: "Mate's computer can't run commands right now." };
  await r.bucket.put(key + "meta.json", JSON.stringify({ ...m, name: "Gloopy", title: "Gloopy", turn: 2, saved: 2 }));
  await r.bucket.put(key + "events.json", JSON.stringify([e({ type: "user", text: "Look at example.com" }), e(box), e({ type: "bash", id: "b1", tool: "browser", verb: "Opened", command: "https://example.com" }), e({ type: "result", id: "b1", code: 0, output: "ok", thumbs: [PIC] }), e({ type: "done", text: "Here it is.", shots: [PIC] }),
    e({ type: "user", text: "List my files" }), e(box), e({ type: "bash", id: "b2", command: "ls -la", desc: "List files in my work folder" }), e({ type: "result", id: "b2", code: -1, ran: false, output: WHY }), e({ type: "done", text: "I could not." })]));
  r.pageAsks.length = 0; await x.reload(); await x.see("I could not.");
  const text = await p.innerText("#gfGloopyApp"); assert.doesNotMatch(text, /Gloopy/); assert.equal(await p.textContent(".gls-me b, .gls-head .ph-who b"), "Mate"); assert.equal(await p.getAttribute("#gfGloopyApp #cdIn", "placeholder"), "Message Mate");
  for (const b of await p.locator("#gfGloopyApp [data-grp], #gfGloopyApp .cd-steps-row, #gfGloopyApp [data-group]").all()) await b.click().catch(() => {});
  assert.equal(await p.locator('#gfGloopyApp .cd-err').count(), 1); const [u, err] = await p.evaluate(() => [document.querySelector("#gfGloopyApp .cd-user"), document.querySelector("#gfGloopyApp .cd-err")].map((q) => q.getBoundingClientRect().top)); assert.ok(u < err, "after the message");
  assert.equal(await p.locator('#gfGloopyApp img[src^="data:image/jpeg"]').count(), 1);
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/" + (x.phone ? "phone" : "desk") + "-51-notrun.png" });
  assert.ok((await p.innerText("#gfGloopyApp")).includes(WHY), "the whole reason"); assert.equal(await p.$eval('#gfGloopyApp .cd-cmd-desc:text("List files")'.replace(':text("List files")', ""), (q) => q.scrollWidth <= q.clientWidth + 1), true, "the title is whole");
  assert.deepEqual(r.pageAsks.filter((a) => /background/.test(a)), []);
});

walk("WM9: a plugin's tool nobody chose for shows Always allow on Mate's Plugins page and Needs approval on Coder's; a choice made there is the same on both", DESK, async (x) => {
  const { p, r } = x; await r.bucket.put("connectors/u1.json", JSON.stringify([{ id: "cgmail0001", name: "Gmail", url: "https://gmail.example/mcp", status: "ok", at: Date.now(), perms: { drop: "ask" }, tools: [{ name: "find", title: "Find emails", readOnly: true }, { name: "send", title: "Send an email" }, { name: "drop", title: "Delete an email" }, { name: "pay", title: "Pay", always: true }] }]));
  const on = (at) => p.$$eval(at + " .cx-tool", (l) => l.map((e) => [e.querySelector(".cx-tname").firstChild.textContent, e.querySelector('[aria-pressed="true"]').dataset.perm]));
  const see = async (at) => { await p.click(at + ' [data-act="open"][data-id="cgmail0001"]'); await p.waitForSelector(at + " .cx-tool"); return on(at); };
  const M = "#gfGloopyApp"; await p.click("#glsPlug"); await p.click(M + ' .pgx-tabs :text("Connectors")'); assert.deepEqual(await see(M), [["Find emails", "allow"], ["Send an email", "allow"], ["Delete an email", "ask"], ["Pay", "ask"]]);
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/desk-63-plugin-tools.png" });
  await p.click(M + ' .cx-perms [data-perm="block"][data-tool="send"]'); await p.waitForSelector(M + ' [data-perm="block"][data-tool="send"][aria-pressed="true"]');
  await r.bucket.put("connectors/u1.json", JSON.stringify(r.bucket.read("connectors/u1.json").map((c) => ({ ...c, perms: { drop: "ask" } }))));
  await p.click('.gf-place[data-place="coder"]'); await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.getClientRects().length && /^Plugins$/.test(b.textContent.trim())).click()); const C = "#gfApp"; await p.click(C + ' .pgx-tabs :text("Connectors")'); assert.deepEqual(await see(C), [["Find emails", "allow"], ["Send an email", "ask"], ["Delete an email", "ask"], ["Pay", "ask"]]);
});
