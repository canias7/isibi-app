// MATE'S PAGE, WALKED AS A PERSON WOULD (2026-12-24): the real page over the real Worker, host and machine service (fixtures/mate-page.mjs),
// with a stand-in model. No network, no AI call.
import { assert, say, addWebhook, keepPages, HOOK, call, ok, walk, DESK, PHONE } from "./fixtures/mate-page-walk.mjs";

for (const [where, o] of [["desktop", DESK], ["phone", PHONE]]) walk("WM1 " + where + ": a Mate made, a message, a reload in the middle, an OK asked and kept over a reload, an error, the computer off, the page offline", o, async (x) => {
  const { p, r } = x;
  await x.make("Rosa", "Watch my orders");
  r.hold = (q) => (q.tools || []).length > 0; x.steps([say("It arrives Friday.")]);
  await x.send("Where is it?"); await r.gate(); await x.reload(); await x.see("Working");
  assert.equal(await p.textContent(".gls-me b, .gls-head .ph-who b"), "Rosa", "the same Mate after the reload");
  r.open(); await x.see("It arrives Friday.");
  // Ask, on the Permissions page.
  await x.side("=permissions"); await p.click('.gls-perm label:has([name="t_find"][value="ask"])'); await p.waitForFunction(() => { const i = document.querySelector('[name="t_find"][value="ask"]'); return i.checked && !i.closest("fieldset").disabled; }); await p.click("#gfGloopyApp .cd-page-back"); await x.chat();
  const cmd = { pattern: "*.txt" };
  x.steps([say("", [call("glob", cmd, "b1")]), say("", [call("glob", cmd, "b2")]), say("It is made.")]);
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

walk("WM2b: with a question of its own open, a Mate waits for you: its bar said Ready", DESK, async (x) => {
  const { p } = x; await x.make("Juno", "Plan"); x.steps([say("", [call("ask_user", { questions: [{ question: "How many people?", header: "Guests", options: [{ label: "2" }, { label: "4" }] }, { question: "What food?", header: "Food", options: [{ label: "Pasta" }, { label: "Curry" }] }] }, "q1")]), say("For four, then.")]);
  await x.send("Plan a dinner"); await x.see("How many people?"); await p.waitForFunction(() => document.querySelector(".gls-head small").textContent === "Waiting for you");
  assert.match(await p.innerText('.gls-bot:has-text("Juno")'), /Has a question for you/);
  await p.locator("#gfGloopyApp .cd-ask-row", { hasText: "4" }).first().click(); await p.locator("#gfGloopyApp .cd-ask-row", { hasText: "Curry" }).click(); await p.click("#gfGloopyApp [data-ask-go]"); await x.see("For four, then.");
  assert.deepEqual(await p.$$eval("#gfGloopyApp .cd-qline-a", (l) => l.map((e) => e.textContent)), ["4", "Curry"], "each question has its own answer"); await p.waitForFunction(() => document.querySelector(".gls-head small").textContent === "Ready");
});

walk("WM2c: while a card for a key is open, a Mate waits for you too, and the list says it asked you (live test, 2026-12-28)", DESK, async (x) => {
  const { p } = x; await x.make("Juno", "Plan"); x.steps([say("", [call("request_secret", { host: "api.sunny.example", display_name: "Sunny", reason: "For the forecast" }, "k1")]), say("Not saved, then.")]);
  await x.send("Ask me for the key"); await x.see("Paste your Sunny key"); await p.waitForFunction(() => document.querySelector(".gls-head small").textContent === "Waiting for you");
  await p.waitForFunction(() => /Asked for a key/.test([...document.querySelectorAll(".gls-bot")].find((b) => b.textContent.includes("Juno")).textContent));
});

const settings = async (x, page) => { await x.side("="); await x.p.click('[data-gs-page="' + page + '"]'); };
walk("WM3: Settings, Computer: how it is, and Update, Restart and Reset, each asked first; off, it says so with no buttons", PHONE, async (x) => {
  const { p, r } = x; await settings(x, "computer"); await p.waitForFunction(() => /Not made yet/.test(document.querySelector(".gls-pcs").innerText)); assert.equal(await p.locator("[data-pc]").count(), 0);
  await x.chat(); x.steps([say("Hello.")]); await x.send("Hi"); await x.see("Hello."); await x.see("Ready"); await r.settle();
  const did = []; const renew = r.pool.renew; r.pool.renew = async (id, how) => { did.push(how); return how === "reset" ? { ok: false, why: "busy" } : renew(id, how); };
  await settings(x, "computer"); await p.click('[data-pc="recover"]'); await p.click(".gls-dlg [data-no]"); assert.deepEqual(did, [], "nothing without a yes");
  for (const [k, said] of [["update", "Done."], ["recover", "Done."], ["reset", "busy"]]) { await p.click('[data-pc="' + k + '"]:not([disabled])'); await p.click(".gls-dlg [type=\"submit\"]"); await p.waitForFunction((s) => (document.querySelector('.gls-pcs [role="status"]') || {}).textContent?.includes(s), said, { timeout: 40000 }); }
  assert.deepEqual(did, ["update", "recover", "reset"]);
  await x.chat(); r.up = false; await settings(x, "computer"); await p.waitForFunction(() => /Off right now/.test(document.querySelector(".gls-pcs").innerText)); assert.equal(await p.locator("[data-pc]").count(), 0);
  assert.equal(await p.$eval("#gsRoute, .cd-gset", (e) => !!e), true);
});

walk("WM4: the pages it made are listed under Files, to open and delete; its web addresses stay kept and in use, and are not on Schedule (asked for in the chat); its keys in the Vault, to remove", DESK, async (x) => {
  const { p, r } = x, uid = "u1";
  await keepPages(r.bucket, uid, [{ id: "pabcdefghij", title: "Trip plan", html: "<h1>Trip</h1>" }]);
  const pages = (await r.json("projects/gloopy-main/pages")).pages; assert.equal(pages.length, 1, JSON.stringify(pages));
  await addWebhook(r.bucket, uid, "me@x.y", { id: HOOK, name: "New sale", task: "Write it down." });
  assert.equal((await r.json("projects/gloopy-main/secret", { method: "POST", body: { host: "api.shop.example", name: "Shop key", value: "not-a-real-key" } })).ok, true);
  const got = await r.go("projects/gloopy-main/secret"), text = await got.text(); assert.match(text, /Shop key/); assert.doesNotMatch(text, /not-a-real-key/, "never a value");
  await settings(x, "files"); await p.waitForSelector(".gls-set [data-open]"); await p.click(".gls-set [data-open]"); await p.waitForSelector("#cdPageWin .cd-pwin-frame"); await p.click("#cdPageWin [data-pwin-x]");
  await p.click('.gls-set [data-name="Trip plan"]'); await p.click(".gls-dlg .is-bad"); await p.waitForFunction(() => !document.querySelector(".gls-set [data-open]")); assert.equal((await r.json("projects/gloopy-main/pages")).pages.length, 0);
  await p.click(".cd-set-back"); await p.click("#glsMore"); await p.click('[data-gls-more="vault"]'); await p.click('.mks-body [data-tab="keys"]'); await p.click(".mks-row .is-bin"); await p.waitForSelector(".mks-box"); assert.equal((await r.json("projects/gloopy-main/secret")).secrets.length, 1, "asked once more first");
  await p.locator('.mks-box button:has-text("Delete")').click(); await p.waitForFunction(() => /No keys yet/.test(document.querySelector(".mks-body").innerText)); assert.equal((await r.json("projects/gloopy-main/secret")).secrets.length, 0);
  await p.click("#glsSched"); await p.waitForSelector(".mts-week:not(:has(.mts-wait))"); assert.doesNotMatch(await p.innerText(".gls-page"), /New sale|web address/i); await p.click('[data-mts-top="alerts"]'); await p.waitForSelector(".mts-none"); assert.doesNotMatch(await p.innerText(".gls-page"), /New sale|web address/i);
  assert.deepEqual((await r.json("projects/gloopy-main/webhooks")).webhooks.map((h) => h.name), ["New sale"], "kept");
});

walk("WM5: Mate's switches are black and white", DESK, async (x) => {
  await x.side("=permissions"); await x.p.waitForSelector("#gsMonitor"); assert.equal(await x.p.$eval("#gsMonitor", (e) => { e.style.transition = "none"; return getComputedStyle(e).backgroundColor; }), "rgb(30, 30, 30)");
});
