// EVERYTHING TOGETHER, PART TWO (2026-12-25): a pull request from a cloud chat, work that starts by itself (a schedule, Coder's report)
// shown in the chat that is open, Mate's work with Coder in a team and who may read it, and an account and a team deleted to the end.
// The real page and Worker (test/fixtures/joined.mjs), with a pretend AI, payment and GitHub: nothing leaves this computer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { joined, chromium, sleep, use } from "./fixtures/joined.mjs";
import { openFirst } from "./fixtures/mate-first.mjs";
import { talk } from "./messages-fakes.mjs";
import { handedKey } from "../src/gloopy-coder.mjs";

let ok = false; if (chromium) try { const b = await chromium.launch({ args: ["--no-sandbox"] }); await b.close(); ok = true; } catch { /* no browser here */ }
const skip = ok ? false : process.env.CODER_TESTS_NEED_BROWSER === "1" ? false : "no browser here";
/** One world and one browser; no page may have a script error. */
const run = (name, set, f) => test(name, { skip, timeout: 170000 }, async () => {
  const J = await joined(set); J.beat(); const b = await J.browser(), xs = [], open = J.open; J.open = async (...a) => { const x = await open(b, ...a); xs.push(x); return x; };
  try { await f(J); for (const x of xs) assert.deepEqual(x.errors, []); } finally { await b.close(); await J.end(); }
});
const until = async (f, what, n = 300) => { for (let i = 0; i < n; i++) { const v = await f(); if (v) return v; await sleep(100); } throw new Error("never: " + what); };
const m = (n) => n + "@shop.example.com", ON = { plans: true, teams: true, messages: true };
const answered = (a) => /function_call_output/.test(JSON.stringify(a.last));
// (Who joined has said yes with it: messages-fakes.mjs. Asked again only when more people can look.)
const agree = async (p, t) => { const m = (await p.get("/team")).d.teams[0]; if (m.agreed) return; const r = await p.post("/team/" + t.id + "/agree", { ver: m.askVer }); assert.equal(r.status, 200); };
/** The page looks at the open chat again at once, as when its window is come back to (else every 20 seconds). */
const look = async (p, sel) => { for (let i = 0; i < 60; i++) { await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); if (await p.locator(sel).first().isVisible()) return; await sleep(500); } throw new Error("the open chat never showed " + sel); };

test("who reads whose chats, by seat and by the addresses themselves; what Mate gave Coder is read as its question, never a private message", async () => {
  const w = talk({}); try {
    const P = {}, pl = {}; for (const n of ["ana", "tom", "pia", "mia", "leo"]) P[n] = w.as(n); const zoe = w.as("zoe"), t = await w.team(P.ana); pl.ana = t.place; await P.ana.post("/team/" + t.id + "/set", { premiumSees: true });
    for (const [n, kind] of [["tom", "premium"], ["pia", "premium"], ["mia", "standard"], ["leo", "standard"]]) { pl[n] = (await w.join(t, P.ana, P[n], { kind, agree: "" })).place; if (n !== "leo") await agree(P[n], t); }
    const put = (k, v) => w.bucket.put(k, JSON.stringify(v)), ver = async (n) => { const x = (await P[n].get("/team")).d.teams[0]; return x.readable; }, V = await ver("mia"); assert.ok(V > 0);
    const chat = async (place, id, meta, events) => { await put("coder/" + place + "/" + id + "/meta.json", { id, title: "Chat", turn: 1, status: "idle", at: 5, ...meta }); await put("coder/" + place + "/" + id + "/events.json", events); };
    const SECRET = "The offer to Kim is 4,200 a month", talkOf = (n) => [{ type: "user", text: "words of " + n }, { type: "done", text: "Fine." }];
    for (const n of ["ana", "tom", "mia", "leo"]) await chat(pl[n], "chat-" + n, { teamRead: n === "ana" || n === "leo" ? undefined : await ver(n) }, talkOf(n));
    await chat(pl.mia, "chat-old", {}, talkOf("before")); await chat(pl.mia, "chat-here", { where: "local", teamRead: V }, talkOf("local")); await chat(P.mia.id, "chat-own", { teamRead: V }, talkOf("personal"));
    // Mate gave work to Coder; what it was asked had a private chat's lines with it.
    await chat(pl.mia, "gloopy-main", { name: "Mate", teamRead: V }, [{ type: "user", text: "Write the offer\n\n[[team messages abcdefgh1]]\nWhat was written before this\nKim Osei: " + SECRET + "\n[[end of team messages]]" }, { type: "coder", chat: "chat-made", title: "Offer page" }, { type: "note", text: "Coder finished “Offer page”" }, { type: "done", text: "It is ready." }]);
    await put("coder/" + pl.mia + "/gloopy-main/from-messages.json", { private: ["abcdefgh1"] });
    const made = [{ type: "chatmsg", kind: "gloopy", from: "Mate", text: "Make an offer page. " + SECRET + "." }, { type: "chatmsg", kind: "message", from: "Taxes", text: "from a chat of my own" }, { type: "bash", command: "echo hi > offer.html" }, { type: "permission", tool: "bash", pid: "p1", lines: ["echo hi"] }, { type: "result", output: "x" }, { type: "done", text: "Done: " + SECRET }];
    await chat(pl.mia, "chat-made", { title: "Offer page", teamRead: V }, made); await put(handedKey(pl.mia), { items: [{ chat: "chat-made", gloopy: "gloopy-main", title: "Offer page", at: 1 }] });
    const read = async (by, of, id) => { const r = await P[by].get("/team/" + t.id + "/read?uid=" + P[of].id + "&chat=" + id); return r.status === 200 ? r.d.events : r.status; };
    const may = { "ana>tom": 1, "ana>mia": 1, "tom>mia": 1, "pia>mia": 1 };
    for (const by of ["ana", "tom", "pia", "mia", "leo"]) for (const of of ["ana", "tom", "mia", "leo"]) { const r = await read(by, of, "chat-" + of); if (may[by + ">" + of]) assert.deepEqual(r.map((e) => e.text), ["words of " + of, "Fine."], by + " reads " + of); else assert.ok(r === 403 || r === 404, by + " must not read " + of + ": " + JSON.stringify(r)); }
    for (const by of ["ana", "tom"]) { for (const id of ["chat-old", "chat-here", "chat-own", "../" + P.mia.id + "/chat-own"]) assert.ok(typeof (await read(by, "mia", encodeURIComponent(id))) === "number", by + " " + id); for (const team of [pl.mia, P.mia.id]) for (const at of ["/projects/chat-mia", "/projects/chat-mia/state?since=0", "/projects/gloopy-main"]) { const r = await P[by].get(at, { team }); assert.ok(r.status !== 200 && !/words of/.test(JSON.stringify(r.d)), at); } }
    assert.equal((await zoe.get("/team/" + t.id + "/read?uid=" + P.mia.id + "&chat=chat-mia")).status, 403); assert.ok((await zoe.get("/team/" + t.id + "/person?uid=" + P.mia.id)).status >= 400);
    for (const by of ["ana", "tom"]) {
      const e = await read(by, "mia", "chat-made"), all = JSON.stringify([e, await read(by, "mia", "gloopy-main")]);
      assert.deepEqual(e.slice(0, 3).map((x) => [x.type, x.from || ""]), [["user", "Mate"], ["step", ""], ["step", ""]]); assert.match(e[0].text, /^Make an offer page\./); assert.match(e[2].text, /echo hi > offer\.html/); assert.equal(e.length, 4, "a card is no step: " + JSON.stringify(e));
      assert.doesNotMatch(all, /4,200/, "a private chat's line"); assert.doesNotMatch(all, /chat of my own/); assert.match(all, /Gave it to Coder: Offer page/); assert.match(all, /Coder finished “Offer page”/);
    }
    // (That Mate deleted: nobody can tell any more what was private, so its task isn't shown.)
    await w.bucket.delete("coder/" + pl.mia + "/gloopy-main/meta.json"); assert.doesNotMatch(JSON.stringify((await read("ana", "mia", "chat-made"))[0]), /offer page|4,200/i);
  } finally { w.end(); }
});

run("a pull request from a cloud chat in a team: refused and GitHub away said truly, a draft, a normal one, and Auto-fix fixes a failed check", ON, async (J) => {
  const w = J.w, g = J.R.g, ana = J.person(m("ana")); await ana.post("/profile", { name: "Ana Reyes" }); const t = await w.team(ana), T = { team: t.id }; await J.github(ana, t.place);
  let n = 0; J.ai.answer = (a) => (answered(a) ? (/AUTO-FIX/.test(a.all.slice(-4000)) ? "The test passes again." : "The hours are on the page.") : use("bash", { command: "echo 9 to 5 > hours" + ++n + ".txt" }));
  const make = async () => { const c = (await ana.post("/projects", { repo: "ana/shop", base: "main" }, T)).d.project; await ana.post("/projects/" + c.id + "/message", { text: "Add the hours", mode: "auto" }, T); const meta = () => w.bucket.json("coder/" + t.place + "/" + c.id + "/meta.json") || {}; await until(() => meta().turn && meta().status !== "running", "the work"); return { id: c.id, meta }; };
  const c = await make(), x = await J.open({ as: m("ana"), team: t, at: "/?chat=" + c.id }), { p } = x, real = globalThis.fetch; await p.waitForSelector("#cdCprMake:not([disabled])");
  const pulls = (f) => { globalThis.fetch = (u, i) => (/api\.github\.com.*\/pulls$/.test(String((u && u.url) || u)) && i && i.method === "POST" ? f() : real(u, i)); }, err = async (re) => { await p.click("#cdCprMake"); await p.waitForFunction((s) => new RegExp(s).test(document.querySelector(".cd-cpr-err")?.textContent || ""), re); };
  pulls(async () => Response.json({ message: "Validation Failed", errors: [{ message: "No commits between main and this branch" }] }, { status: 422 })); await err("No commits between");
  pulls(async () => { throw new Error("away"); }); await err("GitHub could not be reached"); assert.doesNotMatch(await p.innerText(".cd-cpr-err"), /nothing new/); globalThis.fetch = real;
  await p.click("#cdCprDraft"); await p.click("#cdCprMake"); await x.see("Pull request #6"); assert.equal(await p.locator(".cd-cpr-err").count(), 0); const sent = () => g.posts.filter((q) => /\/pulls$/.test(q.p)).at(-1).b; assert.equal(sent().draft, true); assert.equal(sent().head, c.meta().branch);
  const br = sent().head, sha = g.sha(br); g.pr(6, { draft: true, head: { ref: br, sha, repo: { full_name: "ana/shop" } } }); g.checks = [{ id: 11, name: "tests", status: "completed", conclusion: "failure" }];
  await p.click("#cdCprFix"); await until(() => c.meta().autofix === true, "Auto-fix on"); await p.reload(); await x.see("1 of 1 checks failed"); assert.equal(await p.isChecked("#cdCprFix"), true);
  const repo = { repo: { id: 77 } }; await g.hook("check_run", g.failed({ head_sha: sha, check_suite: { head_branch: br }, pull_requests: [{ number: 6, head: { ref: br, ...repo }, base: { ref: "main", ...repo } }] })); await x.see("The test passes again.", 45000);
  await p.waitForSelector("#cdCprFix:not([disabled])"); await p.click("#cdCprFix"); await until(() => c.meta().autofix === false, "Auto-fix off");
  delete g.prs[6]; const d = await make(); await p.goto("https://gofarther.test/?chat=" + d.id); await p.click("#cdCprMake:not([disabled])"); await x.see("Pull request #6"); assert.ok(!sent().draft); assert.equal(sent().head, d.meta().branch);
});

run("schedules in a team that fire while the page is open: Mate's shows its card and its result there; Coder's waits, says so in the list, and ends", ON, async (J) => {
  const w = J.w, ana = J.person(m("ana")), mia = J.person(m("mia")); await mia.post("/profile", { name: "Mia Torres" }); const t = await w.team(ana), T = { team: t.id }, tm = await w.join(t, ana, mia, {}), pl = tm.place; await agree(mia, t);
  J.ai.answer = (a) => (answered(a) ? "Flour is low: 3 kg left." : /every morning/.test(a.all.slice(-2500)) && !/Look at the stock file/.test(a.all.slice(-2500)) ? use("schedule", { action: "add", name: "Stock check", task: "Look at the stock file", time_zone: "UTC", every: "day", time: "09:00" }) : use("bash", { command: "cat stock.txt > low.txt" }));
  await mia.get("/gloopy", T); await w.bucket.put("coder/" + pl + "/gloopy/permissions.json", JSON.stringify({ t_bash: "ask" })); await mia.post("/projects/gloopy-main/message", { text: "every morning look at the stock" }, T);
  const k = "coder/" + pl + "/gloopy/schedules.json", d = await until(() => { const v = w.bucket.json(k); return v && v.items.length && v; }, "kept"), x = await J.open({ as: m("mia"), team: tm, at: "/gloopy" }), { p } = x; await x.see("Flour is low");
  d.items[0].next = Date.now() - 1000; await w.bucket.put(k, JSON.stringify(d)); await w.bucket.put("coder/gloopy-due/" + pl + ".json", JSON.stringify({ ...w.bucket.json("coder/gloopy-due/" + pl + ".json"), next: 1 }));
  await look(p, '[data-approve="once"]'); const n = (await x.text("#gfGloopyApp")).split("Flour is low").length; await p.click('[data-approve="once"]'); await until(async () => (await x.text("#gfGloopyApp")).split("Flour is low").length > n, "its result");
  // Coder's.
  assert.equal((await mia.post("/schedules", { create: { name: "Daily stock check", prompt: "Look at the stock", cron_expression: "0 9 * * *" } }, T)).status, 200); const tk = "coder/" + pl + "/triggers.json", tr = w.bucket.json(tk), dk = "coder/trigger-due/" + pl + ".json";
  tr.items[0].next = Date.now() - 1000; await w.bucket.put(tk, JSON.stringify(tr)); await w.bucket.put(dk, JSON.stringify({ ...w.bucket.json(dk), next: 1 })); await until(async () => ((await mia.get("/schedules", T)).d.triggers[0].runs[0] || {}).needs === true, "it waits for an OK");
  await p.goto("https://gofarther.test/schedule"); await x.see("Needs your answer"); await p.locator(".cds [data-id]").first().evaluate((e) => (e.querySelector("[data-open]") || e).click()); await p.locator(".mts-open [data-chat]").first().click(); await p.locator("#gfApp button", { hasText: /^Allow$/ }).first().click(); await p.waitForFunction(() => /Flour is low/.test(document.querySelector("#gfApp").innerText));
  await until(async () => !(await mia.get("/schedules", T)).d.triggers[0].runs[0].needs, "it is over"); await p.goto("https://gofarther.test/schedule"); await p.waitForSelector(".cds [data-id]"); assert.equal(await p.locator(".cds .mts-fail").count(), 0); await p.locator(".cds [data-id]").first().evaluate((e) => (e.querySelector("[data-open]") || e).click()); assert.match(await x.text(".mts-open .mts-rec"), /Done/);
});

run("Mate gives work to Coder in a team: its bubble, Coder's card in it, the report in the chat that is open, Open, and a reader sees who asked", ON, async (J) => {
  const w = J.w, ana = J.person(m("ana")), mia = J.person(m("mia")); await mia.post("/profile", { name: "Mia Torres" }); const t = await w.team(ana), tm = await w.join(t, ana, mia, {}); await agree(mia, t);
  J.ai.answer = (a) => (/From Coder/.test(a.all.slice(-2500)) ? "Your bakery page is ready." : /A message from Mate/.test(a.all) ? (answered(a) ? "The page is in index.html." : use("bash", { command: "echo Bakery > index.html" })) : answered(a) ? "I gave it to Coder." : use("coder", { op: "start", title: "Bakery website", task: "Make a one-page website for the bakery." }));
  const x = await J.open({ as: m("mia"), team: tm, at: "/gloopy" }), { p } = x, box = p.locator("#gfGloopyApp #cdIn"); await openFirst(p); await box.fill("Make a website for my bakery"); await box.press("Enter"); await p.waitForSelector(".gls-coder"); await p.locator(".gls-coder button", { hasText: /^Allow$/ }).click();
  await p.waitForFunction(() => /Coder built: Bakery website/.test(document.querySelector(".gls-coder").innerText)); await look(p, "text=Your bakery page is ready."); await p.click("[data-coder-open]"); await p.waitForFunction(() => /The page is in index\.html/.test(document.querySelector("#gfApp").innerText));
  const y = await J.open({ as: m("ana"), team: t, at: "/team/person?who=" + mia.id }); await y.p.click('button[aria-label="Read Bakery website"]'); await y.p.waitForSelector(".tm-chat"); assert.match(await y.text(".tm-chat .tm-ask"), /^From Mate Make a one-page website for the bakery\.$/);
});

run("an account deleted, and a team: whoever is signed in goes on or is told, it can be brought back, then all of it is gone, and the same address begins with nothing", ON, async (J) => {
  const w = J.w, [ana, tom, rosa] = ["ana", "tom", "rosa"].map((n) => J.person(m(n))); w.env.SUPABASE_SERVICE_KEY = "made-up"; w.env.CODER_FREE_USERS = m("rosa"); await rosa.post("/profile", { name: "Rosa Park" }); const t = await w.team(ana), T = { team: t.id }; J.rooms.push(t); const pl = {}; for (const [n, p] of [["tom", tom], ["rosa", rosa]]) { pl[n] = await w.join(t, ana, p, {}); await agree(p, t); }
  const chat = async (p, o, text) => { const c = (await p.post("/projects", { scratch: true }, o)).d.project; assert.equal((await p.post("/projects/" + c.id + "/message", { text }, o)).status, 200); }; await chat(rosa, {}, "Rosa and the bakery"); await rosa.post("/gloopy/chats", { name: "Travel", job: "Flights" }); const all = await w.at(rosa, t).all(); await w.at(rosa, t).say(all, "Hello from Rosa");
  const x = await J.open({ as: m("tom"), team: pl.tom, at: "/messages" }); await x.p.waitForSelector("#msIn"); await x.p.fill("#msIn", "half a line"); const y = await J.open({ as: m("rosa"), at: "/settings/delete-account" }), p = y.p;
  await p.click("#cdSetDelOpen"); await y.see("so do your chats in a team"); await p.fill("#cdSetDelIn", "DELETE"); await p.click("#cdSetDelGo"); await y.see("Your account was deleted."); assert.doesNotMatch(await p.evaluate(() => JSON.stringify({ ...localStorage, t_in: "" })), /Rosa|rosa@/);
  // (The order to erase their computer goes when it is done.)
  await until(() => !w.bucket.keys("coder/gloopy-erase/").some((k) => k.includes(rosa.id)), "their computer erased"); assert.deepEqual(w.bucket.keys("").filter((k) => k.includes(rosa.id)), ["coder/deleted/" + rosa.id + ".json"]); assert.ok((await rosa.get("/profile")).status >= 400);
  await x.see("Former member"); assert.equal(await x.p.inputValue("#msIn"), "half a line"); await x.p.press("#msIn", "Enter"); await until(async () => (await w.at(tom, t).msgs(all)).some((q) => q.text === "half a line"), "Tom goes on");
  await y.signIn(m("rosa")); await sleep(1500); let s = await y.text(); await p.goto("https://gofarther.test/gloopy"); await p.waitForSelector("#gfGloopyApp .gls-start"); await sleep(1000); s += await y.text(); assert.doesNotMatch(s, /bakery|Travel|Rosa Park|Sunny Shop/); assert.notEqual(J.person(m("rosa")).id, rosa.id);
  // The team, with Tom in it.
  const del = () => ana.post("/team/" + t.id + "/delete", { confirm: "Sunny Shop" }); assert.equal((await del()).status, 200); await x.see("You’re not in this team any more"); assert.equal(await x.p.locator("#msIn").count(), 0); assert.ok((await tom.get("/profile", T)).status >= 400);
  const z = await J.open({ as: m("ana"), at: "/" }); await z.p.click("#gfEmail"); await z.p.click('#acCard [data-tab="team"]'); await z.p.getByText(/Bring back Sunny Shop/).click(); await z.p.waitForFunction(() => { const e = document.getElementById("tmMe"); return e && e.textContent.trim() === "Sunny Shop"; }); await x.p.goto("https://gofarther.test/messages"); await x.see("Hello from Rosa");
  await z.p.context().close(); await x.p.context().close(); assert.equal((await del()).status, 200); w.forward(15 * 864e5); for (let i = 0; i < 6; i++) await ana.get("/team"); assert.equal((await ana.post("/team/" + t.id + "/undo")).status, 404);
  assert.deepEqual(w.bucket.keys("coder/").filter((k) => [t.place, pl.tom.place, pl.rosa.place].some((q) => k.startsWith("coder/" + q + "/")) && !/\/team-shut\.json$/.test(k)), []); assert.ok(w.stripe.subs.every((q) => q.status === "canceled")); assert.doesNotMatch(JSON.stringify((await tom.get("/team")).d.teams), /Sunny/);
});

run("the keyboard, with everything on: a page over the chat keeps the chat's buttons out of the way, a new task's window closes with Esc, and at 320 wide nothing is cut", ON, async (J) => {
  const w = J.w, ana = J.person(m("ana")); await ana.post("/profile", { name: "Ana Reyes" }); const t = await w.team(ana), T = { team: t.id }; await J.github(ana, t.place); J.ai.answer = () => "The hours are on the page.";
  const c = (await ana.post("/projects", { repo: "ana/shop", base: "main" }, T)).d.project; await ana.post("/projects/" + c.id + "/message", { text: "Add the hours" }, T); await ana.post("/schedules", { create: { name: "Daily stock check", prompt: "Look at the stock", cron_expression: "0 9 * * *" } }, T);
  const x = await J.open({ as: m("ana"), team: t, at: "/?chat=" + c.id }), { p } = x, spot = () => p.evaluate(() => { const e = document.activeElement; return { in: !!e.closest(".cd-page"), chat: !!e.closest(".gf-app") && !e.closest(".cd-page"), body: e === document.body, id: e.id }; }); await x.see("The hours are on the page.");
  for (const at of ["/schedule", "/team/people", "/plans", "/settings/general"]) { await p.goto("https://gofarther.test" + at); await p.waitForSelector(".cd-page"); await sleep(800); let inside = 0; for (let i = 0; i < 40; i++) { await p.keyboard.press("Tab"); const s = await spot(); assert.ok(!s.chat, at + ": the keyboard went to the chat under the page, " + s.id); inside += s.in; if (s.body && i > 5) break; } assert.ok(inside > 0, at); }
  // The page closed: the chat can be used again.
  await p.goto("https://gofarther.test/schedule"); await p.click(".cd-page-back"); await p.fill("#cdIn, #cdNlIn", "Hello"); assert.equal(await p.locator("#gfApp [inert]").count(), 0);
  await p.goto("https://gofarther.test/schedule"); await p.click("#mtsNext"); await p.waitForSelector(".cds [data-id]"); await p.focus("#mtsNew"); await p.keyboard.press("Enter"); await p.waitForFunction(() => document.activeElement.id === "cdsName"); await sleep(200); await p.keyboard.press("Escape"); await p.waitForSelector(".gls-dlg", { state: "detached" }); await p.waitForFunction(() => document.activeElement.id === "mtsNew"); assert.equal(await p.locator(".cd-page").count(), 1);
  await p.keyboard.press("Enter"); await p.waitForFunction(() => document.activeElement.id === "cdsName"); await sleep(200); await p.keyboard.type("Prices"); await p.keyboard.press("Tab"); await p.keyboard.press("Escape"); await sleep(500); assert.equal(await p.inputValue("#cdsName"), "Prices", "what was written stays");
  const y = await J.open({ as: m("ana"), team: t, at: "/schedule", size: [320, 640], phone: true, dark: true }), q = y.p, box = (s) => q.locator(s).first().boundingBox(); await q.waitForSelector(".cds .mts-h"); await sleep(500); const a = await box(".cds .mts-h h2"), b = await box("#mtsNew"); assert.ok(Math.abs(a.y + a.height / 2 - b.y - b.height / 2) < 8, "the week and New are on one line"); assert.equal(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await q.goto("https://gofarther.test/team/you"); await y.see("Save a copy of your chats"); assert.deepEqual(await q.evaluate(() => [...document.querySelectorAll(".tm-two b")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent)), []);
  await q.goto("https://gofarther.test/plugins"); await q.waitForSelector(".cx-seg"); assert.equal(await q.evaluate(() => { const e = document.querySelector(".cx-seg"), r = e.getBoundingClientRect(); return r.right <= e.parentElement.getBoundingClientRect().right + 1; }), true);
});
