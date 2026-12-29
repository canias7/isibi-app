// EVERYTHING TOGETHER (2026-12-25): what only shows once the features built apart run in one app. Words for a failure, one order of
// buttons, names of styles that must not meet, the places at the top, a Mate's OK given while a team chat waits for it, a part of the
// team switched off while somebody uses it, and an account that sees nothing of the one before it. The real page and Worker
// (test/fixtures/joined.mjs), with a pretend AI, payment and GitHub: nothing leaves this computer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { joined, chromium, sleep, use } from "./fixtures/joined.mjs";
import { plainErrorText, retryLine, CUT_OFF_ERROR } from "../container/coder-model.mjs";
import { lastLine } from "../container/gloopy-chats.mjs";
import { talk } from "./messages-fakes.mjs";

let ok = false; if (chromium) try { const b = await chromium.launch({ args: ["--no-sandbox"] }); await b.close(); ok = true; } catch { /* no browser here */ }
const skip = ok ? false : process.env.CODER_TESTS_NEED_BROWSER === "1" ? false : "no browser here";
/** One world and one browser; no page may have a script error. */
const run = (name, set, f) => test(name, { skip, timeout: 170000 }, async () => {
  const J = await joined(set); J.beat(); const b = await J.browser(), xs = [], open = J.open; J.open = async (...a) => { const x = await open(b, ...a); xs.push(x); return x; };
  try { await f(J); for (const x of xs) assert.deepEqual(x.errors, []); } finally { await b.close(); await J.end(); }
});
const until = async (f, what) => { for (let i = 0; i < 150; i++) { if (await f()) return; await sleep(100); } throw new Error("never: " + what); };
const RAW = /HTTP|\b[45]\d\d\b|API Error|upstream|[{}<>]|attempt \d/i;

test("a failure is said in plain words, never the server's code or its own text", () => {
  for (const e of [Object.assign(new Error("AI call failed: 503 upstream"), { status: 503 }), Object.assign(new Error('AI call failed: 500 {"error":"boom"}'), { status: 500 }), Object.assign(new Error("AI call failed: 429 slow"), { status: 429 }), { noResponse: true, message: "no response" }, { streamIdle: true, message: "idle" }, new Error("fetch failed")]) {
    const t = plainErrorText(e); assert.doesNotMatch(t, RAW, t); assert.match(t, /[.”]$/);
  }
  const no = plainErrorText(Object.assign(new Error('AI call failed: 400 {"error":{"message":"The picture is too big"}}'), { status: 400 })); assert.match(no, /The picture is too big/); assert.doesNotMatch(no, RAW);
  for (const t of [retryLine("AI call failed: 503 upstream", 3, 10, 4000), retryLine("AI call failed: 429 x", 1, 10, 1000), CUT_OFF_ERROR]) assert.doesNotMatch(t, RAW, t);
});

test("a Mate's last words in the list: a table without its lines, a file's name whole; times are written one way in every feature", () => {
  assert.equal(lastLine("I looked.\n\n| Airline | Price |\n|---|:--|\n| TAP | $412 |"), "I looked. Airline Price TAP $412"); assert.equal(lastLine("I ran **sort_mail.py**, _all_ of it"), "I ran sort_mail.py, all of it");
  for (const f of ["coder.js", "gloopy-here.js", "gloopy-shop.js", "messages.js", "mate-groups.js", "team.js", "team-pages.js"]) assert.doesNotMatch(readFileSync(new URL("../public/" + f, import.meta.url), "utf8"), /toLocale\w+\('en-GB'/, f);
});

test("back from paying: the payment is looked for again every few seconds, not after fifteen", () => {
  const js = readFileSync(new URL("../public/plans.js", import.meta.url), "utf8"), wait = /st\.timer = setTimeout\(check, (.+?)\); else/.exec(js)[1], ms = (paid, until) => new Function("st", "return " + wait)({ paid, until });
  assert.equal(ms("back-plan", Date.now() + 90000), 4000); assert.equal(ms("wait-plan", Date.now() + 30 * 60000), 4000); assert.equal(ms("wait-plan", Date.now() + 20 * 60000), 15000);
});

test("no feature's styles reach into Messages: its class names are its own", () => {
  const dir = new URL("../public/", import.meta.url).pathname, bad = [];
  for (const f of readdirSync(dir).filter((x) => /\.(css|js)$/.test(x) && !/^messages\./.test(x) && x !== "phone-view.css")) {
    const t = readFileSync(dir + f, "utf8"); if (f.endsWith(".css") ? /(^|[\s,}])\.ms(-[a-z]+)?(?=[\s.,:{>])[^{}]*\{/m.test(t.replace(/#gfM\w+[^,{]*/g, "")) : /class(Name)?="?ms[ "-]|className = 'ms[ '-]/.test(t)) bad.push(f);
  }
  assert.deepEqual(bad, []);
});

test("Messages switched off by the Owner: every way in says so, other parts go on, and switched on again nothing was lost", async () => {
  const w = talk({}); try {
    const ana = w.as("ana"), mia = w.as("mia"), t = await w.team(ana); await w.join(t, ana, mia); const A = w.at(ana, t), M = w.at(mia, t), all = await A.all(); await A.say(all, "Good morning");
    const line = (await M.post("/ticket", {})).d.ticket; assert.ok(line);
    const set = (on) => ana.post("/team/" + t.id + "/part", { key: "messages", on }); await set(false);
    for (const p of [ana, mia]) { const r = await p.get("/messages/" + t.id + "/start"); assert.match(JSON.stringify(r), /Turned off by your team/); assert.equal((await p.get("/team")).d.teams[0].noMessages, true); }
    assert.match(JSON.stringify(await M.post("/send", { chat: all, text: "still here?", nonce: "n-1" })), /Turned off by your team/);
    assert.match(JSON.stringify(await M.post("/ticket", {})), /Turned off by your team/);
    await set(true); assert.equal((await mia.get("/team")).d.teams[0].noMessages, undefined); assert.deepEqual((await M.msgs(all)).filter((m) => m.kind !== "note").map((m) => m.text), ["Good morning"]);
  } finally { w.end(); }
});

run("as it is live (no plans, teams or Messages): nothing of them shows; a failure and a lost connection are said plainly, and the next person sees nothing of the first", {}, async (J) => {
  const rosa = J.person("rosa.park@example.com"); await rosa.post("/profile", { name: "Rosa Park" }); const x = await J.open({ as: "rosa.park@example.com" }), { p } = x;
  await p.waitForSelector("#gfGloopyApp .gls-start"); assert.deepEqual(await p.$$eval(".gf-rail .gf-tab, #gfPlaceMessages", (l) => l.filter((e) => e.checkVisibility()).map((e) => [e.dataset.agent || e.id, e.getAttribute("aria-disabled") || ""])), [["gloopy", ""], ["gfTabScreen", "true"], ["coder", ""]], "Mates, Screen control greyed out, and Coder, nothing else"); await p.click('.gf-tab[data-agent="coder"]'); await p.waitForSelector("#cdNlIn");
  J.ai.answer = () => "The bakery page is ready."; await p.fill("#cdNlIn", "Make a bakery page"); await p.press("#cdNlIn", "Enter"); await x.see("The bakery page is ready.");
  const box = p.locator("#gfApp #cdIn"); J.ai.status = 503; await box.fill("Add the prices"); await box.press("Enter"); await x.see("The AI could not be reached. Try again in a few minutes."); assert.doesNotMatch(await x.text("#gfApp"), /HTTP|503|upstream/); J.ai.status = 0;
  J.trouble = () => "cut"; await box.fill("Are you there?"); await box.press("Enter"); await x.see("Connection lost: check your internet"); J.trouble = null;
  await p.waitForFunction(() => !document.body.innerText.includes("Connection lost"), null, { timeout: 40000 }); assert.equal(await box.inputValue(), "Are you there?", "what was typed is still there"); await box.fill("");
  await p.click('.gf-tab[data-agent="gloopy"]'); await p.click("#glsNew"); await p.click('[data-new="mate"]'); await p.fill("#glsName", "Travel"); await p.fill("#glsJob", "Find good flights"); await p.click('.gls-dlg [type="submit"]'); await p.waitForFunction(() => document.querySelector(".gls-me b")?.textContent === "Travel");
  await p.goto("https://gofarther.test/team/new"); await p.waitForFunction(() => location.pathname === "/" && !document.body.innerText.includes("Create a team"));
  await p.goto("https://gofarther.test/settings/general"); await x.see("Terms of Service"); assert.doesNotMatch(await x.text(), /\bBilling\b|\bUsage\b|\bteams?\b|Messages/i);
  await p.click("#cdSetOut"); await p.waitForSelector("#gfMail, #lpSignin", { state: "visible" }); if (await p.locator("#lpSignin").isVisible()) await p.click("#lpSignin"); await p.waitForSelector("#gfMail", { state: "visible" }); await x.signIn("tom.reed@example.com");
  await p.waitForSelector("#gfGloopyApp .gls-start"); await p.click('.gf-tab[data-agent="coder"]'); await p.waitForSelector("#cdNlIn"); let t = await x.text(); await p.click('.gf-tab[data-agent="gloopy"]'); await p.waitForSelector("#gfGloopyApp .gls-start"); await sleep(1000); t += await x.text(); assert.doesNotMatch(t, /Rosa|bakery|Travel|Are you there/);
  assert.doesNotMatch(await p.evaluate(() => JSON.stringify({ ...localStorage, t_in: "" }) + JSON.stringify(sessionStorage)), /bakery|Are you there|Travel/);
  for (const at of ["/plan", "/team", "/messages"]) { const n = J.asked.length; await p.reload(); await p.waitForSelector("#cdNlIn, #gfGloopyApp :is(#cdIn, .gls-start)", { state: "attached" }); await sleep(1500); assert.ok(J.asked.slice(n).filter((a) => a.at.replace("/api/coder", "").startsWith(at)).length <= 1, at + ": one line for a feature that is off"); }
});

run("Mate settings open from Settings also before the first Mate is made", {}, async (J) => {
  const x = await J.open({ as: "rosa.park@example.com" }), { p } = x; await p.waitForSelector("#gfGloopyApp .gls-start"); await p.click("#gfGear"); await p.click('.ac-row[data-ac="mate-settings"]'); await p.waitForSelector(".cd-gset .cd-gset-card"); assert.doesNotMatch(await p.innerText(".cd-set-page"), /Loading/);
  await p.click(".cd-set-up"); await p.waitForSelector('.ac-row[data-ac="mate-settings"]');
});

run("everything on: @ one's Mate in the team chat, its card allowed in its own chat, and the answer comes back; the Owner switches Messages off while it is used", { plans: true, teams: true, messages: true }, async (J) => {
  const w = J.w, m = (n) => n + "@shop.example.com", ana = J.person(m("ana")), mia = J.person(m("mia")); for (const [p, n] of [[ana, "Ana Reyes"], [mia, "Mia Torres"]]) await p.post("/profile", { name: n });
  const t = await w.team(ana), tm = await w.join(t, ana, mia, {}), v = (await mia.get("/team")).d.teams[0].askVer; await mia.post("/team/" + t.id + "/agree", { ver: v }); J.rooms.push(t); const T = { team: t.id };
  await ana.post("/gloopy/chats", { name: "Rosa", job: "Orders" }, T); await ana.get("/gloopy", T); await w.bucket.put("coder/" + t.place + "/gloopy/permissions.json", JSON.stringify({ t_bash: "ask" })); // (off the page now: as it was set before)
  const A = w.at(ana, t), all = await A.all(); J.ai.answer = (a) => (/function_call_output/.test(JSON.stringify(a.last)) ? "Order 1042 arrives Friday." : use("bash", { command: "echo hi > o.txt" }));
  await A.say(all, "@Rosa where is order 1042?"); const ai = async () => (await A.msgs(all)).filter((q) => q.kind === "ai").at(-1); await until(async () => { const q = await ai(); return q && q.ai.state === "needs"; }, "the team chat says that it needs an OK");
  const x = await J.open({ as: m("ana"), team: t, at: "/gloopy" }), { p } = x; await p.locator(".gls-bot", { hasText: "Rosa" }).click(); await p.click('[data-approve="once"]');
  await until(async () => /arrives Friday/.test((await ai()).text), "the answer in the team chat"); assert.doesNotMatch((await ai()).text, /own chat/);
  // (The places keep their order from Personal to a team; the profile names the seat; every window has its main button last, at the right.)
  const order = () => p.$$eval(".gf-rail .gf-place, .gf-rail .gf-tab, #gfPlaceMessages", (l) => [...new Set(l)].filter((e) => e.checkVisibility()).sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x).map((e) => (e.id === "gfTabScreen" ? "screen" : e.dataset.agent || "messages"))); await p.waitForSelector("#gfPlaceMessages"); assert.deepEqual(await order(), ["gloopy", "screen", "coder", "messages"]);
  await p.goto("https://gofarther.test/settings/profile"); await x.see("seat"); await p.waitForFunction(() => / seat$/.test(document.querySelector("#cdSetPlan")?.textContent || ""));
  await p.goto("https://gofarther.test/team/permissions"); await x.see("What the team can use"); await p.goto("https://gofarther.test/settings/team"); await p.locator('.cd-set-page button:has-text("Delete team")').first().click(); await p.waitForSelector(".tm-win .tm-btns"); assert.deepEqual(await p.$$eval(".tm-win .tm-btns button", (l) => l.map((b) => /is-(main|bad)/.test(b.className))), [false, true]); await p.keyboard.press("Escape"); await p.waitForSelector(".tm-win", { state: "detached" });
  const y = await J.open({ as: m("mia"), team: tm, at: "/messages" }), Y = y.p; await Y.waitForSelector("#msIn"); await Y.fill("#msIn", "half a message");
  await p.goto("https://gofarther.test/team/permissions"); const sw = p.locator('[role="switch"][aria-label="Messages"]'); await sw.click(); await y.see("Turned off by your team’s admin."); assert.equal(await Y.locator("#msIn").count(), 0); assert.equal(await Y.locator(".ms-find").isVisible(), false); await p.waitForFunction(() => { const e = document.querySelector("#gfPlaceMessages"); return !e || !e.checkVisibility(); });
  await sw.click(); await p.waitForTimeout(600); await p.click(".cd-set-back"); // (out of Settings, a page of its own since 2026-12-26)
  await p.waitForFunction(() => { const e = document.querySelector("#gfPlaceMessages"); return e && e.checkVisibility(); }); assert.ok(!(await A.msgs(all)).some((q) => /half a message/.test(q.text)));
});
