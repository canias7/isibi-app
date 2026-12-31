// MESSAGES, ITS PAGE (2026-12-31): what a look at every part of it on the website, in the phone app and in the desktop app found broken, each as it
// was found. The real page and room, Mates scripted: no AI call, no network (messages-page-kit.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module"; import { mkdtempSync, rmSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { done } from "./team-page-kit.mjs";
import { run, shop, until, say, log, link, row, rows, hold, go, unread, png, keeps, HOME, ROSA, PIP } from "./messages-page-kit.mjs";
test.after(done);

const words = async (m, c) => (await m.msgs(c)).filter((x) => x.kind !== "note").map((x) => x.text), lined = (x) => until(() => x.net.lines.size > 0, "its line"), rest = (p, ms = 400) => p.waitForTimeout(ms);
const at = (p, m) => p.locator('.ms-log [data-m="' + m.id + '"]'), menu = async (p, m) => { await at(p, m).focus(); await p.keyboard.press("Enter"); await p.waitForSelector(".ms-menu"); }, over = async (p) => (await p.innerText(".ms-over")).replace(/\s+/g, " ").trim(), kept = (p, end) => p.evaluate((e) => Object.keys(localStorage).filter((k) => k.startsWith("gf_msg_") && (e === "_p" ? k.endsWith(e) : k.includes(e))).map((k) => JSON.parse(localStorage[k])), end);

/** Do not disturb and Save a copy: a page of Settings, under General (2026-12-31). */
const settings = async (p) => { await p.evaluate(() => window.CoderPage.open("message-settings")); await p.waitForSelector(".cd-settings [data-on]"); };

run("the desktop app's window not in front: nothing is read, told once by the system, and the server hears that nobody looks", shop, async (s) => {
  const x = await s.page(s.ana, { at: link(s, s.g), app: "desktop" }), { p } = x; await x.see("First one", ".ms-log"); await lined(x); await rest(p);
  await s.m.leo.say(s.g, "In front of you"); await x.see("In front of you", ".ms-log"); await until(async () => (await unread(s.m.ana, s.g)) === 0, "read"); assert.equal(await p.evaluate(() => window.__told.length), 0);
  // Minimized, hidden or behind another program: the page itself never says "hidden" there.
  await p.evaluate(() => window.__front(false)); assert.equal(await p.evaluate(() => document.visibilityState), "visible");
  await s.m.leo.say(s.g, "@Ana are you there?"); await s.m.leo.say(s.dm, "Psst"); await until(() => p.evaluate(() => window.__told.length > 1), "told"); await rest(p, 300);
  assert.deepEqual(await p.evaluate(() => window.__told.map((n) => [n.title, n.body])), [["Leo in Orders", "@Ana are you there?"], ["Leo", "Psst"]]); assert.equal(await p.locator(".ms-toast").count(), 0, "not on the page too");
  assert.equal(await unread(s.m.ana, s.g), 1); assert.match(await row(p, "Orders").innerText(), /\n1$/); await until(() => x.net.sent.some((q) => q.t === "at" && q.vis === false), "the server is told"); assert.equal(x.net.lines.size, 1, "the line stays");
  // Pressed: the app comes to the front, in the chat it was about; and what is in front is read.
  await p.evaluate(() => window.__told[1].onclick()); await x.see("Psst", ".ms-log"); assert.equal(await p.evaluate(() => window.__fronts), 1); await until(async () => (await unread(s.m.ana, s.dm)) === 0, "read"); assert.equal(x.net.sent.at(-1).vis, true); assert.equal(await unread(s.m.ana, s.g), 1);
  // In front: on the page, and not by the system. The app's own switch for its notifications counts for these too.
  await s.m.leo.say(s.g, "@Ana again"); await x.see("@Ana again", ".ms-toast"); assert.equal(await p.evaluate(() => window.__told.length), 2);
  await p.evaluate(() => { localStorage.setItem("gf_local_notify", "0"); window.__front(false); }); await s.m.leo.say(s.dm, "Quiet"); await rest(p, 600); assert.equal(await p.evaluate(() => window.__told.length), 2);
});

run("the website: a page on the screen is looked at, one behind another tab is not", shop, async (s) => {
  const x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x; await x.see("First one", ".ms-log"); await lined(x); await p.evaluate(() => { document.hasFocus = () => false; dispatchEvent(new Event("blur")); }); await s.m.leo.say(s.g, "Beside another window"); await until(async () => (await unread(s.m.ana, s.g)) === 0, "read");
  await p.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange", { bubbles: true })); }); await s.m.leo.say(s.g, "Behind"); await rest(p, 600); assert.equal(await unread(s.m.ana, s.g), 1); assert.equal(x.net.sent.at(-1).vis, false);
});

run("the list of names goes when the message is sent, another chat is opened or something else is pressed", shop, async (s) => {
  const x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x, list = () => p.isVisible(".ms-names"); await x.see("First one", ".ms-log");
  await p.click("#msIn"); await p.keyboard.type("Hi @Mia"); assert.equal(await list(), true); await p.click(".ms-send"); await x.see("Hi @Mia", ".ms-log"); assert.equal(await list(), false);
  await say(p, "The next one"); await until(async () => (await words(s.m.leo, s.g)).at(-1) === "The next one", "sent");
  await p.keyboard.type("@"); assert.equal(await list(), true); await row(p, "Leo").click(); await x.see("Hello Ana", ".ms-log"); await p.fill("#msIn", "To Leo"); await p.press("#msIn", "Enter"); await until(async () => (await words(s.m.leo, s.dm)).at(-1) === "To Leo", "sent, and no name put in");
  // The cursor put somewhere else: the name goes where the list was for, or the list goes.
  await p.fill("#msIn", ""); await p.click("#msIn"); await p.keyboard.type("Ask @Le"); assert.equal(await list(), true); await p.keyboard.press("Home"); await rest(p, 60); assert.equal(await list(), false); await p.keyboard.press("End"); await p.keyboard.type("o"); assert.equal(await list(), true); assert.equal(await p.getAttribute("#msIn", "aria-activedescendant"), "msName0"); await p.click(".ms-log"); assert.equal(await list(), false);
});

run("two Mates of one name: the one picked last is asked, only while its name stands there, and a draft keeps which", async () => { const s = await shop(); await s.w.ai.mate(s.t.place, PIP, "Rosa"); return s; }, async (s) => {
  const x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x, choose = async (i) => { await p.keyboard.type("@Ro"); await p.waitForFunction(() => document.querySelectorAll(".ms-names button").length === 2); const id = await p.evaluate((n) => document.querySelectorAll(".ms-names button")[n].querySelector("b").textContent, i); assert.equal(id, "Rosa"); await p.click('.ms-names [data-name="' + i + '"]'); }, asked = async () => (await s.m.ana.msgs(s.g)).filter((m) => m.ai).map((m) => m.ai.chat);
  await x.see("First one", ".ms-log"); await p.click("#msIn"); await choose(0); for (let i = 0; i < 6; i++) await p.keyboard.press("Backspace"); await choose(1); await p.keyboard.type("look"); await p.keyboard.press("Enter"); await until(async () => (await asked()).length > 0, "asked"); await rest(p, 300); const one = await asked(); assert.equal(one.length, 1);
  // A draft: another chat, back, and the page loaded again.
  await choose(1); await p.keyboard.type("and this"); await row(p, "Leo").click(); await x.see("Hello Ana", ".ms-log"); await row(p, "Orders").click(); await x.see("Rosa will see only this message", ".ms-over"); await p.reload(); await x.see("First one", ".ms-log"); await x.see("Rosa will see only this message", ".ms-over"); await p.press("#msIn", "Enter"); await until(async () => (await asked()).length > 1, "asked again"); assert.deepEqual(await asked(), [one[0], one[0]]);
  // Erased and written by hand: nobody was picked.
  await p.waitForFunction(() => document.querySelector("#msIn").value === ""); await p.click("#msIn"); await choose(0); for (let i = 0; i < 6; i++) await p.keyboard.press("Backspace"); await p.keyboard.type("@Rosa hm"); await rest(p, 80); assert.equal(await over(p), "");
});

run("two pages of one browser, both with no connection: what waits in one is not lost by the other; what was refused waits for its writer", shop, async (s) => {
  const x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x; await x.see("First one", ".ms-log"); await lined(x); let off = true; x.ctl.map = (u) => (u.endsWith("/send") && off ? { status: 503, body: { error: "Later." } } : null);
  await say(p, "One, first page"); const q = await x.ctx.newPage(); await q.goto(HOME + link(s, s.dm)); await q.waitForSelector(".ms-m"); await rest(q); await say(p, "Two, first page"); await say(q, "Three, second page"); await rest(q, 300);
  assert.deepEqual((await kept(q, "_p"))[0].map((m) => m.text), ["One, first page", "Two, first page", "Three, second page"]); await p.close(); await q.close(); off = false;
  const z = await x.ctx.newPage(); await z.goto(HOME + link(s, s.g)); await until(async () => (await words(s.m.leo, s.g)).length === 3 && (await words(s.m.leo, s.dm)).length === 2, "all of it is sent"); assert.deepEqual(await words(s.m.leo, s.g), ["First one", "One, first page", "Two, first page"]); await until(async () => !(await kept(z, "_p")).length, "nothing waits");
  let no = true; x.ctl.map = (u) => (u.endsWith("/send") && no ? { status: 400, body: { error: "Not like this." } } : null); await say(z, "Refused"); await z.waitForSelector(".ms-fail"); no = false; await z.reload(); await z.waitForSelector(".ms-fail"); await rest(z, 500); assert.equal((await words(s.m.leo, s.g)).includes("Refused"), false, "not sent by itself"); await z.click("[data-again]"); await until(async () => (await words(s.m.leo, s.g)).includes("Refused"), "sent when pressed"); await until(async () => !(await kept(z, "_p")).length, "nothing waits");
});

run("a message changed or deleted meanwhile: in the search's list, in its open menu, in the line of a reply and in an edit", shop, async (s) => {
  const say1 = async (t, who = s.m.leo) => (await who.say(s.g, t)).d.m, a = await say1("Plan alpha"), b = await say1("Plan beta"), c = await say1("Plan gamma"), mine = await say1("Plan of mine", s.m.ana), x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x; await x.see("Plan of mine", ".ms-log"); await lined(x); await rest(p);
  await p.fill("#msFind", "plan"); await p.waitForFunction(() => document.querySelectorAll("[data-to]").length === 4); await s.m.leo.post("/delete", { id: a.id }); await s.m.leo.post("/edit", { id: b.id, text: "Plan beta two", ver: b.ver }); await x.see("Plan beta two", ".ms-list"); assert.equal(await p.locator("[data-to]").count(), 3); assert.doesNotMatch(await p.innerText(".ms-list"), /alpha/); await p.fill("#msFind", "");
  // A reply to the words as they are now; none to a message that is gone.
  await menu(p, b); await s.m.leo.post("/edit", { id: b.id, text: "Plan beta three", ver: b.ver + 1 }); await x.see("Plan beta three", ".ms-log"); await p.click('[data-do="reply"]'); assert.equal(await over(p), "Leo Plan beta three"); await s.m.leo.post("/delete", { id: b.id }); await p.waitForFunction(() => !document.querySelector(".ms-over").innerText.trim());
  await menu(p, c); await s.m.leo.post("/delete", { id: c.id }); await p.waitForSelector(".ms-menu", { state: "detached" });
  // An edit of one's own, changed on another device: what was typed stays, and goes over it.
  await menu(p, mine); await p.click('[data-do="edit"]'); await p.fill("#msIn", "Typed here"); await s.m.ana.post("/edit", { id: mine.id, text: "From the phone", ver: mine.ver }); await x.see("From the phone", ".ms-log"); await p.press("#msIn", "Enter"); await x.see("From the phone", ".ms-over"); assert.equal(await p.inputValue("#msIn"), "Typed here"); await p.press("#msIn", "Enter"); await until(async () => (await words(s.m.leo, s.g)).at(-1) === "Typed here", "saved");
  await rest(p); await menu(p, mine); await p.click('[data-do="edit"]'); await s.m.ana.post("/delete", { id: mine.id }); await x.see("That message was deleted.", ".ms-toast"); assert.equal(await over(p), ""); assert.equal(await p.inputValue("#msIn"), "");
});

run("a line that died with nobody told is found out in seconds; a chat that could not be loaded comes by itself", shop, async (s) => {
  const x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x; await x.see("First one", ".ms-log"); await lined(x); await rest(p); x.net.dead = new Set(x.net.lines); await s.m.leo.say(s.g, "While it slept"); const t = Date.now(); await p.evaluate(() => dispatchEvent(new Event("online"))); await x.see("While it slept", ".ms-log"); assert.ok(Date.now() - t < 9000, "after " + (Date.now() - t) + " ms");
  await rest(p); x.net.down = true; x.ctl.down = true; for (const w of [...x.net.lines]) w.drop(); await row(p, "Leo").click(); await p.waitForSelector('.ms-log [data-a="reload"]'); x.net.down = false; x.ctl.down = false; await p.evaluate(() => dispatchEvent(new Event("online"))); await x.see("Hello Ana", ".ms-log");
});

run("a new message leaves the rest as it is: the keyboard's place, words selected, the buttons under the pointer; the chats' list too", shop, async (s) => {
  const x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x, m = (await s.m.leo.msgs(s.g)).at(-1); await x.see("First one", ".ms-log"); await lined(x); await rest(p); await at(p, m).hover(); await p.waitForSelector(".ms-bar"); await at(p, m).focus();
  await p.evaluate(() => { const e = document.querySelector(".ms-log .ms-tx"), r = document.createRange(); r.selectNodeContents(e); getSelection().removeAllRanges(); getSelection().addRange(r); window.__made = 0; new MutationObserver((l) => l.forEach((q) => { window.__made += [...q.addedNodes].filter((n) => n.nodeType === 1).length; })).observe(document.querySelector(".ms-log"), { childList: true, subtree: true }); });
  await s.m.mia.say(s.g, "Another"); await x.see("Another", ".ms-log"); assert.equal(await p.evaluate(() => document.activeElement.dataset.m), m.id); assert.equal(await p.evaluate(() => String(getSelection())), "First one"); assert.equal(await p.locator(".ms-bar").count(), 1); assert.ok((await p.evaluate(() => window.__made)) < 4, "only the new one is made");
  // A reaction of one's own by the keyboard: its button is made anew, and the keyboard is still on it.
  await s.m.leo.post("/react", { id: m.id, emoji: "👍", on: true }); await p.waitForSelector("[data-re]"); await p.focus("[data-re]"); await p.keyboard.press("Enter"); await p.waitForSelector(".ms-re.is-mine"); assert.equal(await p.evaluate(() => document.activeElement.dataset.re), "👍");
  await row(p, "Leo").focus(); await s.m.mia.say(s.g, "One more"); await x.see("One more", ".ms-list"); assert.match(await p.evaluate(() => document.activeElement.innerText), /Leo/);
});

run("a chat of 1,500 messages with a picture: one more is one more, and no picture is in the text that is compared", shop, async (s) => {
  const f = await s.m.leo.file(s.g, "hill.png", png(900, 700), "&w=900&h=700"); for (let i = 0; i < 60; i++) { if (i % 25 === 0) s.w.forward(61000); await s.m.leo.say(s.g, "Line " + i + " for @Mia", i === 59 ? { files: [f.d.file.id] } : {}); }
  const x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x; await p.waitForSelector(".ms-pic img"); await lined(x); const base = (await s.m.leo.msgs(s.g)).at(-2); x.ctl.map = (u) => (u.endsWith("/chat") ? { body: { ok: true, rev: base.rev, more: false, msgs: Array.from({ length: 1500 }, (_, i) => ({ ...base, id: "old" + i, n: i - 5000, text: "Old " + i })) } } : null);
  await p.click('[data-a="older"]').catch(() => {}); await p.waitForFunction(() => document.querySelectorAll(".ms-log [data-m]").length > 1500); await rest(p, 300); x.ctl.map = null;
  await p.evaluate(() => { window.__made = 0; new MutationObserver((l) => l.forEach((q) => { window.__made += [...q.addedNodes].filter((n) => n.nodeType === 1).length; })).observe(document.querySelector(".ms-log"), { childList: true, subtree: true }); }); await s.m.mia.say(s.g, "The newest"); await x.see("The newest", ".ms-log"); assert.ok((await p.evaluate(() => window.__made)) < 5);
  assert.equal(await p.locator(".ms-pic img").count(), 1); await p.setInputFiles("#msFile", { name: "mine.png", mimeType: "image/png", buffer: png(900, 700) }); await p.waitForFunction(() => { const i = document.querySelector(".ms-att img"); return i && i.naturalWidth === 900; }); assert.equal(await p.evaluate(() => /base64/.test(document.querySelector(".ms-over")._h)), false);
});

run("the chat's own window: the keyboard stays in it; it goes when they are out of the group; a shared chat taken back is not read on", shop, async (s) => {
  const g2 = await s.m.leo.group("Second", s.ana), x = await s.page(s.ana, { at: link(s, g2) }), { p } = x, on = () => p.evaluate(() => { const a = document.activeElement; return a.closest(".ms-win") ? Object.keys(a.dataset).join() + (a.dataset.notify || "") : "outside"; }); await p.waitForSelector(".ms-who b"); await lined(x); await rest(p);
  await p.click(".ms-who"); await p.focus(".ms-win [data-notify]"); await p.keyboard.press("Enter"); await p.waitForSelector('.ms-menu [data-do="all"][aria-checked="true"]'); await p.keyboard.press("End"); await p.click('.ms-menu [data-do="off"]'); await p.waitForFunction(() => /Off/.test(document.querySelector(".ms-win [data-notify]").textContent)); assert.equal(await on(), "notify"); await p.focus("[data-adding]"); await p.keyboard.press("Enter"); assert.equal(await on(), "first"); await p.keyboard.press("Space"); await s.m.leo.post("/set", { chat: g2, name: "Renamed", ver: 1 }); await x.see("Renamed", "#gfMsgSide"); assert.equal(await p.isChecked(".ms-win input"), true); assert.equal(await on(), "first"); await p.keyboard.press("Escape"); assert.equal(await on(), "adding", "a step back"); assert.equal(await p.innerText(".ms-win .ms-about h3"), "Renamed");
  await p.keyboard.press("Escape"); await p.fill("#msIn", "Never sent"); await rest(p, 100); await p.click(".ms-who"); await s.m.leo.post("/out", { chat: g2, uid: s.ana.id }); await x.see("You are not in that chat any more.", ".ms-toast"); assert.equal(await p.locator(".ms-win").count(), 0); assert.deepEqual(await kept(p, "_d_" + g2), []);
  await s.w.ai.own(s.t.place, ROSA, "Where are the cups?"); await s.w.ai.turn(s.t.place, ROSA, "done", "They come on Friday."); const sh = await s.m.ana.post("/share", { chat: s.g, what: ROSA, nonce: "nonce-share-1" }); assert.equal(sh.d.ok, true, JSON.stringify(sh.d));
  const y = await s.page(s.leo, { at: link(s, s.g) }); await y.see("A Mate’s chat", ".ms-log"); await lined(y); await rest(y.p); await y.p.click("[data-shared]"); await y.see("They come on Friday.", ".ms-win"); await s.m.ana.post("/unshare", { id: sh.d.m.id }); await y.see("This chat is not shared any more.", ".ms-win"); assert.doesNotMatch(await y.p.innerText(".ms-win"), /Friday/);
});

run("a notice pressed while a chat is open: Back leads to the chat before it", shop, async (s) => {
  const x = await s.page(s.ana, { at: "/messages" }), { p } = x, head = () => p.innerText(".ms-who b"); await p.waitForSelector(".ms-row"); await lined(x); await rest(p); await row(p, "Orders").click(); await x.see("First one", ".ms-log"); await s.m.leo.say(s.dm, "A question"); await p.click(".ms-toast"); await x.see("A question", ".ms-log"); await p.goBack(); await x.see("First one", ".ms-log"); assert.equal(await head(), "Orders"); await p.goForward(); await x.see("A question", ".ms-log");
});

run("signed out: no draft and nothing unsent stays in the browser", shop, async (s) => {
  const x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x; await x.see("First one", ".ms-log"); await p.fill("#msIn", "Only for them"); await rest(p, 100); assert.equal((await kept(p, "_d_")).length, 1); await p.evaluate(() => window.gfSignOut()); await p.waitForURL(HOME + "/"); await rest(p, 300); assert.deepEqual(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("gf_msg"))), []);
});

run("do not disturb: an hour left empty is as it was; files while a message is edited, and one taken off", shop, async (s) => {
  const x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x, quiet = async () => (({ on, from, to }) => [on, from, to].join(" "))((await s.m.ana.start()).quiet || {}); await x.see("First one", ".ms-log"); await settings(p); await p.click("[data-on]"); await p.fill("[data-from]", "22:00"); await p.fill("[data-to]", "07:30"); await until(async () => (await quiet()) === "true 22:00 07:30", "saved");
  await p.fill("[data-from]", ""); await rest(p, 300); assert.equal(await quiet(), "true 22:00 07:30"); await p.focus("[data-to]"); assert.equal(await p.inputValue("[data-from]"), "22:00"); await p.keyboard.press("Escape");
  await say(p, "Mine"); await until(async () => (await words(s.m.leo, s.g)).at(-1) === "Mine", "sent"); await rest(p); const m = (await s.m.ana.msgs(s.g)).at(-1), file = { name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("a") }; await menu(p, m); await p.click('[data-do="edit"]'); await p.setInputFiles("#msFile", file); await x.see("Finish or stop your edit first", ".ms-toast"); await p.press("#msIn", "Escape"); await p.setInputFiles("#msFile", file); await p.click("[data-unfile]"); assert.equal(await p.evaluate(() => document.activeElement.id), "msIn");
});

run("a message's menu gives the keyboard back to the message; a team that can only read attaches nothing", shop, async (s) => {
  const mine = (await s.m.ana.say(s.g, "Mine")).d.m, x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x, on = () => p.evaluate(() => document.activeElement.dataset.m || document.activeElement.id); await x.see("Mine", ".ms-log"); await lined(x); await rest(p);
  await menu(p, mine); await p.keyboard.press("Escape"); assert.equal(await p.locator(".ms-menu").count(), 0); assert.equal(await on(), mine.id); await menu(p, mine); await p.focus('.ms-menu [data-do="copy"]'); await p.keyboard.press("Enter"); await p.waitForSelector(".ms-menu", { state: "detached" }); assert.equal(await on(), mine.id);
  const d = (await s.ana.get("/team")).d; x.ctl.map = (u, m) => (u === "/api/coder/team" && m === "GET" ? { body: { ...d, teams: d.teams.map((t) => ({ ...t, works: false })) } } : null); await p.reload(); await x.see("Mine", ".ms-log"); await p.waitForFunction(() => document.querySelector("#msIn").disabled);
  assert.equal(await p.isDisabled('[data-a="plus"]'), true); await p.evaluate(() => { const t = new DataTransfer(); t.items.add(new File(["abc"], "d.txt")); document.querySelector(".ms-log").dispatchEvent(new DragEvent("drop", { dataTransfer: t, bubbles: true, cancelable: true })); }); await rest(p, 300); assert.equal(await p.locator(".ms-att").count(), 0); assert.equal(x.calls.some(([, u]) => /\/files/.test(u)), false, "nothing is sent");
});

run("a chat to share that is kept on the computer: by its own title in the app there, without what its steps printed; not offered where it can't be read", shop, async (s) => {
  const lib = createRequire(import.meta.url), { makeChatStore } = lib("../desktop/chat-store.js"), { nameOf } = lib("../desktop/account-data.js"), home = mkdtempSync(join(tmpdir(), "msg-kept-")), PC = "pc-aaaaaaaaaaaaaaaa", put = (id, x) => s.w.bucket.put("coder/" + s.t.place + "/" + id + "/meta.json", JSON.stringify(x));
  try {
    const store = makeChatStore({ home, owner: () => nameOf(s.t.place), now: () => Date.now() }), rec = (id, pc, name) => ({ id, where: "local", computer: "Desk", computerId: pc, folder: "/home/ana/" + name, name, kind: "folder", at: Date.now(), status: "idle" });
    for (const [id, title] of [["local-aaaaaaa1", "Holiday prices"], ["local-aaaaaaa2", "Winter labels"]]) { assert.equal((await store.run({ op: "create", id, project: { ...rec(id, PC, "shop"), title, turn: 1 } })).ok, true); assert.equal((await store.run({ op: "save", id, body: { events: [{ at: 1, type: "user", text: "About " + title }, { at: 2, type: "bash", id: "b1", tool: "bash", verb: "Ran", command: "cat prices.txt\nsecond line" }, { at: 3, type: "result", id: "b1", tool: "bash", verb: "Ran", command: "cat prices.txt", out: "PRINTED BY IT" }, { at: 4, type: "done", text: "Done with it" }], messages: [] } })).ok, true); await put(id, { ...rec(id, PC, "shop"), kept: "computer", used: true }); }
    await put("local-bbbbbbb1", { ...rec("local-bbbbbbb1", "pc-bbbbbbbbbbbbbbbb", "away"), kept: "computer", used: true });
    const titles = async (x) => { await x.p.click('[data-a="plus"]'); await x.p.click('.plus-menu [data-k="share"]'); await x.p.waitForSelector(".ms-win [data-s]"); return x.p.$$eval(".ms-win [data-s]", (l) => l.filter((b) => /Coder chat/.test(b.innerText)).map((b) => b.querySelector("b").textContent).sort()); }, NOTE = "A chat kept on your computer is shared from the desktop app there.";
    const y = await s.page(s.ana, { at: link(s, s.g) }); await y.see("First one", ".ms-log"); assert.deepEqual(await titles(y), []); await y.see(NOTE, ".ms-win");
    const x = await s.page(s.ana, { at: link(s, s.g), app: "desktop", before: keeps((o) => store.run(o), PC) }), { p } = x; await x.see("First one", ".ms-log"); assert.deepEqual(await titles(x), ["Holiday prices", "Winter labels"]); const sent = p.waitForRequest((r) => r.url().endsWith("/share")); await p.locator(".ms-win [data-s]", { hasText: "Holiday prices" }).click(); const body = (await sent).postData(); assert.doesNotMatch(body, /PRINTED|second line/); assert.match(body, /About Holiday prices/);
    await x.see("Holiday prices", ".ms-log"); const z = await s.page(s.leo, { at: link(s, s.g) }); await z.see("Holiday prices", ".ms-log"); await z.p.click("[data-shared]"); await z.see("Done with it", ".ms-win"); const t = await z.p.innerText(".ms-win"); assert.match(t, /About Holiday prices/); assert.match(t, /Ran cat prices\.txt/);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

/** Ana's page and Leo's, in the group, their lines open; `ask` a Mate and `end` its turn, as it goes on the server. */
const two = async (s, more = {}) => {
  const x = await s.page(s.ana, { at: link(s, s.g) }), y = await s.page(s.leo, { at: link(s, s.g), ...more }), who = s.t.place; for (const q of [x, y]) { await q.see("First one", ".ms-log"); await lined(q); }
  const look = () => s.w.pass(s.t, 31_000), last = (q) => q.p.evaluate(() => [...document.querySelectorAll(".ms-log .ms-m")].at(-1).innerText.replace(/\s+/g, " ").replace(/ \d+:\d\d [AP]M$/, "").trim());
  return { x, y, who, look, last, ask: async (t) => { const m = (await s.m.ana.say(s.g, t)).d.m; await s.w.pass(s.t, 1000); return m; }, end: async (t, l = [], how = "done") => { await s.w.ai.turn(who, ROSA, how, t, l); await look(); }, hand: (title) => s.w.ai.hand(who, ROSA, { op: "start", title, task: "a site" }), both: async (mine, theirs) => { await x.see(mine, ".ms-log"); await y.see(theirs, ".ms-log"); } };
};
run("an answer whose Mate gave work to Coder: how it goes, that it waits for its person, and what comes later says what it answers", shop, async (s) => {
  const o = await two(s, { app: "ios" }), { x, y } = o, meta = (c, set) => { const k = "coder/" + o.who + "/" + c + "/meta.json"; return s.w.bucket.put(k, JSON.stringify({ ...s.w.bucket.json(k), ...set })); };
  await o.ask("@Rosa build a site"); const c = await o.hand("Bakery"); await o.end("On it."); await o.both("Coder is still working on it.", "Coder is still working on it.");
  await meta(c, { status: "idle", waiting: "permission" }); await o.look(); await o.both("The work waits for you. Open it to answer.", "The work waits for Ana."); assert.equal(await x.p.locator(".ms-log [data-ai]").count(), 1, "its person can open it"); assert.equal(await y.p.locator(".ms-log [data-ai]").count(), 0);
  await meta(c, { status: "running", waiting: "" }); await s.w.ai.turn(o.who, c, "done", "made"); await s.w.ai.minute(); await o.end("Your site is ready."); await o.both("Your site is ready.", "Your site is ready."); for (const q of [x, y]) { const t = await log(q.p); assert.match(t, /@Rosa build a site[^@]*On it\.[^@]*@Rosa build a site Your site is ready\./); assert.doesNotMatch(t, /still working|work waits/); }
  // It went on in their own chats: said, and nothing of it is here.
  await o.ask("@Rosa one more"); const c2 = await o.hand("Two"); await o.end("On that too."); await s.w.ai.own(o.who, ROSA, "and my salary on it"); await s.w.ai.hand(o.who, ROSA, { op: "send", chat: c2, message: "salary" }); await o.end("ok"); await o.both("What came of the work is in your own chats.", "What came of the work is in Ana’s own chats."); assert.doesNotMatch(await log(y.p), /salary/);
  // The Mate itself failed after it gave the work on: that goes on all the same.
  await o.ask("@Rosa three"); await o.hand("Three"); await o.end("It broke off.", [], "error"); for (const q of [x, y]) await until(async () => /Coder is still working on it\./.test(await o.last(q)), "still said"); assert.equal(await x.p.locator(".ms-log .is-bad").count(), 1);
});
run("why an answer did not come, in the server's words, for its person; the others see that it stopped", shop, async (s) => {
  const o = await two(s), { x, y } = o, why = async (t) => { await x.see(t, ".ms-log"); assert.ok((await o.last(x)).includes(t), await o.last(x)); await rest(y.p, 200); assert.match(await o.last(y), /Stopped before it was done/); assert.ok(!(await log(y.p)).includes(t)); };
  await o.ask("@Rosa a"); let c = await o.hand("One"); await o.end("On it."); await s.w.ai.own(o.who, ROSA, "stop it"); await s.w.ai.hand(o.who, ROSA, { op: "stop", chat: c }).catch(() => {}); await o.end("Stopped."); await why("Coder stopped before it was done.");
  await o.ask("@Rosa b"); c = await o.hand("Two"); await o.end("On it."); await s.w.bucket.delete("coder/" + o.who + "/" + c + "/meta.json"); await s.w.ai.minute(); await o.look(); await why("Its chat with Coder was deleted.");
  await o.ask("@Rosa c"); await o.hand("Three"); await o.end("On it."); await s.w.pass(s.t, 86_400_000); await why("Coder is still not done after a day. Open it to see where it stands.");
  s.w.ai.off = true; await o.ask("@Rosa d"); await x.see("Busy with something else, then this", ".ms-log"); await s.w.bucket.put("coder/" + o.who + "/" + ROSA + "/queue.json", "[]"); await s.w.pass(s.t, 6000); await why("It was taken back before it began."); s.w.ai.off = false;
});
run("files a Mate gives with its answer: shown, opened and saved like any other; what did not come along is said", shop, async (s) => {
  const o = await two(s, { app: "ios" }), { x, y } = o, gift = (n, b) => s.w.ai.gift(o.who, ROSA, n, b); await o.ask("@Rosa the menu"); await o.end("Here.", [await gift("menu.png", png(900, 700)), await gift("notes.txt", "Milk"), await gift("film.mp4", new Uint8Array(26 * 1024 * 1024)), await gift("log.txt", new Uint8Array(5 * 1024 * 1024 + 1).fill(97))]);
  for (const q of [x, y]) { await q.see("2 files did not come along (", ".ms-log"); await q.see("notes.txt", ".ms-log"); await q.p.waitForFunction(() => { const i = document.querySelector(".ms-log .ms-pic img"); return i && i.naturalWidth === 900; }); assert.doesNotMatch(await log(q.p), /film|log\.txt/); }
  await x.p.click(".ms-log .ms-pic"); await x.p.waitForFunction(() => { const i = [...document.querySelectorAll('[role="dialog"] img')].find((e) => e.checkVisibility()); return i && i.naturalWidth === 900; }); await x.p.keyboard.press("Escape"); await rest(x.p, 300);
  const down = x.p.waitForEvent("download"); await x.p.locator(".ms-log button, .ms-log a", { hasText: "notes.txt" }).first().click(); assert.equal((await down).suggestedFilename(), "notes.txt"); await y.p.locator(".ms-log button, .ms-log a", { hasText: "notes.txt" }).first().tap(); await until(() => y.p.evaluate(() => window.__calls.some((c) => c[0] === "Share.share")), "saved on the phone");
  await o.ask("@Rosa again"); await o.end("One.", [await gift("big.txt", new Uint8Array(5 * 1024 * 1024 + 1).fill(97))]); await o.both("A file did not come along (", "A file did not come along (");
});

run("on from a hit far back: page after page, nothing skipped or twice, also what comes meanwhile; the place read stays where it is", shop, async (s) => {
  await s.m.leo.say(s.g, "The needle"); for (let i = 0; i < 390; i++) { if (i % 25 === 0) s.w.forward(61000); await s.m.leo.say(s.g, "Line " + i); }
  const x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x, seen = () => p.$$eval(".ms-log [data-m] .ms-tx", (l) => l.map((e) => e.innerText)), down = () => p.evaluate(() => { const l = document.querySelector(".ms-log"); l.scrollTop = l.scrollHeight; }); await x.see("Line 389", ".ms-log"); await lined(x);
  await p.fill("#msFind", "needle"); await p.waitForSelector("[data-to]"); await p.click("[data-to]"); await p.waitForFunction(() => document.querySelectorAll(".ms-log [data-m]").length > 300); await rest(p, 300); assert.equal((await seen()).at(-1), "Line 299"); await until(async () => (await unread(s.m.ana, s.g)) === 0, "what was seen is read"); await s.m.leo.say(s.g, "Line 390"); await rest(p, 200); assert.equal((await seen()).at(-1), "Line 299", "no gap"); assert.equal(await unread(s.m.ana, s.g), 1, "not read yet");
  // The place stays: what was at the bottom is still there, with more under it.
  const place = () => p.evaluate(() => { const l = document.querySelector(".ms-log"), e = [...l.querySelectorAll("[data-m]")].find((q) => /Line 299/.test(q.innerText)); return Math.round(e.getBoundingClientRect().bottom - l.getBoundingClientRect().bottom); }); await down(); const was = await place(); await p.waitForFunction(() => document.querySelectorAll(".ms-log [data-m]").length > 340); assert.ok(Math.abs((await place()) - was) < 60, was + " " + (await place())); assert.equal((await seen()).at(-1), "Line 339"); assert.equal(await p.locator('[data-a="last"]').count(), 1);
  // The last ones, and one that comes while they are on their way.
  await down(); await p.waitForFunction(() => document.querySelectorAll(".ms-log [data-m]").length > 380); await hold(p, "after="); await down(); await rest(p, 200); await s.m.leo.say(s.g, "Line 391"); await rest(p, 200); await go(p, "after="); await x.see("Line 391", ".ms-log"); await until(async () => !(await p.locator('[data-a="last"]').count()), "at the end");
  assert.deepEqual(await seen(), ["First one", "The needle", ...Array.from({ length: 392 }, (_, i) => "Line " + i)]); await down(); await until(async () => (await unread(s.m.ana, s.g)) === 0, "read"); await s.m.leo.say(s.g, "Now live"); await x.see("Now live", ".ms-log");
  // No answer to one of them: what is there stays, and it is asked for again.
  await p.click("[data-to]"); await p.waitForFunction(() => !!document.querySelector('[data-a="last"]')); x.ctl.map = (u) => (u.endsWith("/chat") ? { status: 503, body: { error: "Later." } } : null); await rest(p, 300); await down(); await rest(p, 300); assert.equal((await seen()).at(-1), "Line 299"); x.ctl.map = null; await p.evaluate(() => { document.querySelector(".ms-log").scrollTop -= 60; }); await rest(p, 100); await down(); await p.waitForFunction(() => document.querySelectorAll(".ms-log [data-m]").length > 340);
});

run("a group: once, also when its answer is lost and it is pressed again; with no name it is called by its people, and that is never saved as its name", shop, async (s) => {
  const x = await s.page(s.ana, { at: "/messages" }), y = await s.page(s.leo, { at: "/messages" }), { p } = x, make = async (name, ...who) => { await p.click("#msNew"); await p.click('.mg-new [data-k="group"]'); assert.equal(await p.isDisabled("[data-make]"), true, "somebody has to be in it"); for (const n of who) await p.locator(".ms-win label", { hasText: n }).click(); if (name) await p.fill(".ms-win [data-name]", name); }, groups = async () => (await s.m.ana.start()).chats.filter((c) => c.kind === "group").map((c) => c.name);
  for (const q of [x, y]) { await q.p.waitForSelector(".ms-row"); await lined(q); await rest(q.p); }
  await make("", "Leo", "Mia"); await p.evaluate(() => { window.__lose["/group"] = 1; }); await p.click("[data-make]"); await x.see("could not be reached", ".ms-win"); await p.evaluate(() => { delete window.__lose["/group"]; }); await p.click("[data-make]"); await p.waitForSelector(".ms-win", { state: "detached" }); assert.equal(await p.innerText(".ms-who b"), "Leo and Mia"); assert.deepEqual((await groups()).sort(), ["Leo and Mia", "Orders"]); assert.deepEqual((await rows(p)).filter((n) => n === "Leo and Mia").length, 1); await y.see("Ana and Mia", "#gfMsgSide");
  // Another name or other people: another group, not the one from before.
  await make("Trip", "Leo"); await p.evaluate(() => { window.__lose["/group"] = 1; }); await p.click("[data-make]"); await x.see("could not be reached", ".ms-win"); await p.evaluate(() => { delete window.__lose["/group"]; }); await p.fill(".ms-win [data-name]", "Trip to Rome"); await p.click("[data-make]"); await p.waitForSelector(".ms-win", { state: "detached" }); assert.equal(await p.innerText(".ms-who b"), "Trip to Rome");
  // Looked at, clicked through and left: it still has no name of its own.
  const id = (await s.m.ana.start()).chats.find((c) => c.name === "Leo and Mia").id, mine = async () => { const c = (await s.m.ana.start()).chats.find((q) => q.id === id); return [c.name, !!c.unnamed]; }; await row(p, "Leo and Mia").click(); await rest(p, 200); await p.click(".ms-who"); await p.click("[data-rename]"); assert.deepEqual([await p.inputValue(".ms-win [data-name]"), await p.getAttribute(".ms-win [data-name]", "placeholder")], ["", "Leo and Mia"]); await p.fill(".ms-win [data-name]", "x"); await p.fill(".ms-win [data-name]", ""); await p.press(".ms-win [data-name]", "Tab"); await rest(p, 300); assert.deepEqual(await mine(), ["Leo and Mia", true]);
  // Its people change: so does what it is called. Then it is given a name, which can be changed and not emptied.
  await s.m.ana.post("/out", { chat: id, uid: s.mia.id }); await until(async () => (await p.innerText(".ms-win .ms-about h3")) === "Leo", "called anew"); await p.click("[data-rename]"); await p.fill(".ms-win [data-name]", "Leo"); await p.press(".ms-win [data-name]", "Tab"); await until(async () => !(await mine())[1], "named"); assert.deepEqual(await mine(), ["Leo", false]); await p.click("[data-rename]"); await p.fill(".ms-win [data-name]", ""); await p.press(".ms-win [data-name]", "Tab"); await rest(p, 200); assert.equal(await p.innerText(".ms-win .ms-about h3"), "Leo"); assert.deepEqual(await mine(), ["Leo", false]);
});

run("a chat with nothing in it is not shared, and an hour that is none is refused: both in the server's words", shop, async (s) => {
  const x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x; await x.see("First one", ".ms-log"); await lined(x); await p.click('[data-a="plus"]'); await p.click('.plus-menu [data-k="share"]'); await p.locator(".ms-win [data-s]", { hasText: "Rosa" }).click(); await x.see("There is nothing in that chat yet.", ".ms-win"); assert.deepEqual(await words(s.m.leo, s.g), ["First one"]); await p.keyboard.press("Escape");
  // (The page's own box gives no such hour: here one is put on its way.)
  await settings(p); await p.evaluate(() => { const f = window.fetch; window.fetch = (u, o) => f(u, o && o.body && /"quiet"/.test(o.body) ? { ...o, body: o.body.replace(/"from":"[^"]*"/, '"from":"8pm"') } : o); }); await p.click("[data-on]"); await x.see("That is not an hour. Write it like 20:00.", ".cd-settings");
  // A file whose name can't be used has another, and goes.
  await p.keyboard.press("Escape"); await rest(p, 100); if (await p.locator(".ms-win").count()) await p.keyboard.press("Escape"); await p.setInputFiles("#msFile", { name: "..", mimeType: "text/plain", buffer: Buffer.from("a") }); await until(async () => (await p.locator(".ms-att").count()) === 1, "attached"); await rest(p, 300); await p.click(".ms-send"); await until(async () => ((await s.m.leo.msgs(s.g)).at(-1).files || []).length === 1, "sent"); assert.equal((await s.m.leo.msgs(s.g)).at(-1).files[0].name, "file");
});

run("a phone's bottom bar: the marker stands behind the lit place, also when # comes later or goes; a settings page opened by its address lights the profile", shop, async (s) => {
  const slow = (c) => c.addInitScript(() => { const f = window.fetch; window.fetch = async (...a) => { if (/\/messages\/[^/]+\/start/.test(String((a[0] && a[0].url) || a[0]))) await new Promise((r) => setTimeout(r, 900)); return f(...a); }; });
  const at = (p) => p.evaluate(() => { const c = (e) => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; }, l = [...document.querySelectorAll('.gf-rail .gf-tab[aria-current="page"]')], hi = document.querySelector(".phm-pill.is-on"); return [l.map((e) => e.dataset.agent || "you").join(), !!hi && l.length === 1 && Math.abs(c(hi) - c(l[0])) <= 1.5]; }), is = (p, who) => until(async () => JSON.stringify(await at(p)) === JSON.stringify([who, true]), "the marker at " + who);
  for (const [to, who, before] of [["/settings/general", "you", slow], ["/settings/notifications", "you", null], ["/plugins", "coder", slow], ["/gloopy", "gloopy", slow], ["/messages", "messages", null]]) {
    const { p, ctx } = await s.page(s.ana, { at: to, where: "phone", before }); await p.waitForSelector(".gf-rail #gfPlaceMessages"); await rest(p, 500); await is(p, who);
    // A message comes: what is lit stays. Then # goes, as with the team's Messages turned off, and comes back.
    await s.m.leo.say(s.g, "Hello"); await rest(p, 300); await is(p, who); if (who !== "messages") { await p.evaluate(() => { const e = document.querySelector("#gfPlaceMessages"); window.__next = e.nextSibling; e.remove(); window.__e = e; }); await is(p, who); await p.evaluate(() => window.__next.before(window.__e)); await is(p, who); } await ctx.close();
  }
});
