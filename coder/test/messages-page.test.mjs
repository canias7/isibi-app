// MESSAGES ON THE PAGE (2026-12-25; public/messages.js): its button at the top, the list, the chat, writing, live, one's Mates, a lost
// connection, the phone, light and dark. The real page, sign-in script, Worker and room; the Mates are scripted: no AI call.
//
//   TEAM_SHOTS=<folder> node --test test/messages-page.test.mjs    also saves pictures, two pixels to the point
import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync, crc32 } from "node:zlib";
import { open, shot, skip, done } from "./team-page-kit.mjs";
import { talk } from "./messages-fakes.mjs";

test.after(done);
const HOME = "https://gofarther.test", ROSA = "gloopy-chat-aaaaaaaaaaa1", INBOX = "gloopy-chat-aaaaaaaaaaa2", MAX = "gloopy-chat-bbbbbbbbbbb1", HOUR = 3600e3;
/** A picture of one colour with a lighter hill. */
function png(w, h, a, b) {
  const rows = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = y > h * 0.55 + Math.sin(x / w * 7) * h * 0.12 ? b : a; rows.set(c, y * (w * 3 + 1) + 1 + x * 3); }
  const part = (t, d) => { const o = Buffer.alloc(d.length + 12); o.writeUInt32BE(d.length); o.write(t, 4, "latin1"); d.copy(o, 8); o.writeUInt32BE(crc32(o.subarray(4, d.length + 8)) >>> 0, d.length + 8); return o; }, head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", head), part("IDAT", deflateSync(rows)), part("IEND", Buffer.alloc(0))]);
}
/** Sunny Shop: Ana the Owner, with the Mates Rosa and Inbox; Leo Premium, with the Mate Max; Mia, Tom and Kim. */
async function shop(o = {}) {
  const w = talk({ mail: true, ...o, more: { APP_ORIGIN: HOME, ...(o.more || {}) } }), who = {}, at = {};
  for (const [k, name] of [["ana", "Ana"], ["leo", "Leo"], ["mia", "Mia"], ["tom", "Tom"], ["kim", "Kim"]]) { who[k] = w.as(k); await who[k].post("/profile", { name }); }
  const t = await w.team(who.ana); at.ana = t; for (const k of ["leo", "mia", "tom", "kim"]) at[k] = await w.join(t, who.ana, who[k], k === "leo" ? { kind: "premium" } : {});
  for (const k of ["leo", "mia", "tom", "kim"]) { const v = (await who[k].get("/team")).d.teams[0].askVer; if (v) await who[k].post("/team/" + t.id + "/agree", { ver: v }); }
  await who.mia.post("/profile", { name: "Mia", does: "Customer support" }, { team: t.id });
  await w.ai.mate(at.ana.place, ROSA, "Rosa", { look: { shape: "cat" } }); await w.ai.mate(at.ana.place, INBOX, "Inbox", { look: { shape: "ghost" } }); await w.ai.mate(at.leo.place, MAX, "Max");
  const m = Object.fromEntries(Object.keys(who).map((k) => [k, w.at(who[k], t)]));
  return { w, t, at, who, m, ...who };
}
/** As in the drawing: an order looked up by Rosa, a chat with Mia, and a few more. */
async function busy(o) {
  const s = await shop(o), { w, t, m, who, at } = s, day = 24 * HOUR;
  const kim = await m.kim.dm(who.ana); await m.kim.say(kim, "The photos are ready"); w.forward(day);
  const tom = await m.ana.dm(who.tom); await m.ana.say(tom, "thanks!"); w.forward(day);
  const leo = await m.leo.dm(who.ana); await m.leo.say(leo, "See you tomorrow"); await m.ana.post("/read", { chat: leo, n: 99 }); await m.ana.post("/read", { chat: kim, n: 99 }); w.forward(day);
  const g = await m.ana.group("Orders", who.mia, who.leo, who.tom, who.kim); w.forward(HOUR * 2);
  await m.mia.say(g, "A customer asks where order 1042 is"); w.forward(60e3);
  await m.ana.say(g, "@Rosa can you check?", { reply: (await m.ana.msgs(g)).at(-1).id }); await w.pass(t, 1000); await w.ai.turn(at.ana.place, ROSA, "done", "It’s in Dallas and arrives Friday. I can write to the customer if you want."); await w.pass(t, 6000); w.forward(60e3);
  const l = (await m.leo.say(g, "Perfect, tell them Friday 👍")).d.m; await m.mia.post("/react", { id: l.id, emoji: "❤️", on: true });
  const mia = await m.mia.dm(who.ana); await m.mia.say(mia, "Did you see the photos for the new page?"); await m.ana.say(mia, "Yes, they look great"); w.forward(120e3); await m.mia.say(mia, "Sending the last one"); await m.mia.say(mia, "Done, sending it now.");
  const all = await m.ana.all(); await m.tom.say(all, "lunch at 1?"); await m.ana.post("/read", { chat: g, n: 99 });
  return { ...s, g, dm: mia, all, kimChat: kim };
}
/** The page's WebSocket, to the room of this little world (a page here has no network). `net.down`: no line, and none can be made. */
const wire = (s, net) => async (ctx) => {
  const socks = new Map(); let n = 0;
  await ctx.exposeBinding("__line", async ({ page }, what, id, x) => {
    if (what === "open") {
      if (net.down) return null; const [, team, ticket] = x, r = await s.w.fetch(new Request("https://coder.test/api/coder/messages/" + team + "/live", { headers: { upgrade: "websocket", "sec-websocket-protocol": "gf-messages, " + ticket } }));
      if (r.status !== 101) return null; const ws = r.webSocket, k = ++n, room = s.w.room({ id: team }); socks.set(k, { ws, room }); net.lines.add(ws);
      ws.onmessage = (d) => { page.evaluate(([i, y]) => window.__lines[i] && window.__lines[i].in(y), [k, d]).catch(() => {}); };
      const gone = ws.gone; ws.gone = (y) => { gone(y); net.lines.delete(ws); page.evaluate(([i, c]) => window.__lines[i] && window.__lines[i].end(c), [k, ws.code || 1006]).catch(() => {}); }; ws.drop = () => { ws.open = false; room.it.webSocketClose(ws, 1006); ws.gone(ws); }; return k;
    }
    const l = socks.get(id); if (!l || !l.ws.open) return null; if (what === "send") { if (x === "ping") return void page.evaluate((i) => window.__lines[i].in("pong"), id).catch(() => {}); await l.room.it.webSocketMessage(l.ws, x); } else l.ws.drop(); return null;
  });
  await ctx.addInitScript(() => {
    window.__lines = {}; window.WebSocket = class { constructor(u, p) { this.readyState = 0; window.__line("open", 0, [u, /messages\/([^/]+)\/live/.exec(u)[1], p[1]]).then((k) => { if (!k) { this.readyState = 3; this.onclose && this.onclose({ code: 1006 }); return; } this.k = k; window.__lines[k] = { in: (d) => this.onmessage && this.onmessage({ data: d }), end: (c) => { this.readyState = 3; this.onclose && this.onclose({ code: c }); } }; this.readyState = 1; this.onopen && this.onopen(); }); } send(d) { window.__line("send", this.k, d); } close() { this.readyState = 3; if (this.k) window.__line("close", this.k); } };
  });
};
const run = (name, make, f) => test(name, skip, async () => {
  const s = await make(), pages = [];
  s.page = async (who, o = {}) => { const net = { lines: new Set(), down: false }, x = await open(s.w, who, { team: s.at[Object.keys(s.who).find((k) => s.who[k] === who)], at: "/messages", ...o, before: async (c) => { await wire(s, net)(c); if (o.before) await o.before(c); } }); x.net = net; x.$ = (q) => x.p.locator(q); pages.push(x); return x; };
  try { await f(s); for (const x of pages) assert.deepEqual(x.errors, []); } finally { for (const x of pages) await x.ctx.close().catch(() => {}); s.w.end(); }
});
const wide = async (p) => { let l = []; for (let i = 0; i < 30; i++) { l = await wideNow(p); if (!l.length) break; await p.waitForTimeout(100); } return l; }; // (what is still there once the list has finished sliding)
const wideNow = (p) => p.evaluate(() => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll("#gfMessages *, #gfMsgSide *, #gfMsgTop *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && getComputedStyle(e).opacity !== "0" && getComputedStyle(e).visibility !== "hidden" && (r.left < -1 || r.right > W + 1); }).map((e) => e.className + ":" + e.textContent.slice(0, 30)); });
const rows = (p) => p.$$eval("#gfMsgSide .ms-row .ms-rt b", (l) => l.map((x) => x.textContent)), log = async (p) => (await p.innerText(".ms-log")).replace(/\s+/g, " ").trim(), until = async (f, what) => { for (let i = 0; i < 100; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error("never: " + what); };
const say = async (p, t) => { await p.fill("#msIn", t); await p.press("#msIn", "Enter"); };

for (const [where, dark] of [["web", false], ["web", true], ["phone", false], ["phone", true]]) {
  const tag = where + (dark ? "-dark" : ""), phone = where === "phone";
  run("the list, a group and a person: " + tag, busy, async (s) => {
    const x = await s.page(s.ana, { where, dark }), { p } = x; await p.waitForSelector("#gfMsgSide .ms-row");
    assert.deepEqual(await rows(p), ["Everyone", "Mia", "Orders", "Leo", "Tom", "Kim"], "newest first, groups and people together");
    assert.ok(!(await p.innerText("#gfMsgSide")).includes("#")); assert.deepEqual(await wide(p), []); await p.waitForTimeout(300); if (phone) await shot(p, "list-" + tag);
    await p.click('.ms-row:has-text("Orders")'); await x.see("arrives Friday", ".ms-log"); const t = await log(p);
    assert.match(t, /This group can read this|This group and your team’s admin can read this/); assert.match(t, /Rosa · Your Mate A?.*It’s in Dallas/); assert.match(t, /Leo Perfect, tell them Friday/); assert.match(t, /Today|Yesterday/); assert.match(await p.innerText(".ms-who"), /Orders\s+You, Kim, Leo, Mia, Tom/);
    assert.equal(await p.getAttribute("#msIn", "placeholder"), "Message, or @ one of your Mates"); await shot(p, "group-" + tag); assert.deepEqual(await wide(p), []);
    if (phone) { await p.click(".ms-tolist"); await p.waitForSelector(".ms-list .ms-row"); }
    await p.click('.ms-row:has-text("Mia")'); await x.see("Done, sending it now.", ".ms-log"); assert.match(await log(p), /You two can read this/); await until(async () => (await s.m.mia.start()).chats.find((c) => c.id === s.dm).seen[s.ana.id] > 0, "read");
    await s.m.leo.line({ vis: true }); await say(p, "Got it, thank you!"); if (phone) await p.click(".ms-send"); await until(async () => (await s.m.mia.msgs(s.dm)).at(-1).text === "Got it, thank you!", "sent"); await s.m.mia.post("/read", { chat: s.dm, n: 999 }); await x.see("Read", ".ms-log .ms-seen"); await shot(p, "person-" + tag);
    const l = await s.m.mia.line({ chat: s.dm }); await l.tell({ t: "typing", chat: s.dm }); await x.see("Mia is typing", ".ms-typing"); await until(() => p.$(".ms-top .ms-here"), "the green dot"); await shot(p, "typing-" + tag);
    // Its windows.
    await p.click(".ms-who"); await p.waitForSelector(".ms-seg"); await shot(p, "about-person-" + tag); assert.deepEqual(await wide(p), []); await p.click('.ms-seg [data-notify="off"]'); await until(async () => (await s.m.ana.start()).chats.find((c) => c.id === s.dm).notify === "off", "off"); await p.click("[data-all]"); await p.waitForSelector(".ms-hours"); await shot(p, "settings-" + tag); await p.click("[data-shut]");
    if (phone) await p.click(".ms-tolist"); await p.click(phone ? "#phAdd" : '.ms-find [data-a="new"]'); await p.waitForSelector("[data-u]"); await shot(p, "new-chat-" + tag); await p.click("[data-group]"); await p.fill("[data-name]", "Website"); await p.click('.ms-win [data-u]:has-text("Leo")'); await p.click('.ms-win [data-u]:has-text("Kim")'); await shot(p, "new-group-" + tag); await p.click("[data-make]"); await x.see("Website", ".ms-who"); await x.see("No messages yet", ".ms-log"); await shot(p, "empty-chat-" + tag);
    await p.click(".ms-who"); await p.waitForSelector("[data-leave]"); await shot(p, "about-group-" + tag); assert.deepEqual(await wide(p), []); await p.click("[data-shut]");
    if (phone) { await p.click(".ms-tolist"); } await p.fill("#msFind", "photos"); await x.see("The photos are ready", ".ms-list"); await shot(p, "search-" + tag); await p.click('.ms-list [data-to]:has-text("Kim")'); await x.see("The photos are ready", ".ms-log");
  });
}

run("its button: only in the team and with the switch on, after Mates and Coder; leaving, coming back, reload, and Settings", busy, async (s) => {
  const off = await s.page(s.ana, { team: null, at: "/" }); await off.p.waitForSelector("#tmMe:not([hidden])"); await off.p.waitForTimeout(600); assert.equal(await off.p.locator("#gfPlaceMessages").count(), 0, "not in Personal"); await off.ctx.close();
  const x = await s.page(s.ana, { at: "/" }), { p } = x, b = "#gfPlaceMessages"; await p.waitForSelector(b); await until(() => p.$(b + " .ms-dot"), "a count");
  const tabs = await p.$$eval(".gf-rail .gf-tab:not(#gfTabYou)", (l) => l.map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.tip.split(" ")[0], r.width, r.height, r.top]; })); assert.deepEqual(tabs.map((x) => x[0]), ["Mates", "Coder", "Messages"]); assert.equal(new Set(tabs.map((x) => x.slice(1).join())).size, 1, "the same size, in one row"); assert.equal(await p.innerText(b + " .ms-dot"), "3"); assert.equal(await p.getAttribute(b, "aria-label"), "Messages, 3 unread");
  await p.click(b); await p.waitForSelector(".ms-log"); assert.match(p.url(), /\/messages\?team=.+&c=/); assert.equal(await p.$eval(b, (e) => e.classList.contains("on")), true); assert.equal(await p.$eval('.gf-tab[data-agent="coder"]', (e) => e.classList.contains("on")), false); assert.equal(await p.isVisible("#gfColTools"), false); assert.equal(await p.isVisible("#gfEmail"), true); assert.ok(!/Back to chats/.test(await p.innerText("body")));
  await p.click('.gf-tab[data-agent="coder"]'); await p.waitForFunction(() => document.getElementById("gfMessages").hidden); assert.equal(await p.isVisible("#gfColTools"), true); assert.equal(await p.$eval('.gf-tab[data-agent="coder"]', (e) => e.classList.contains("on")), true); assert.equal(new URL(p.url()).pathname, "/");
  await p.goBack(); await p.waitForFunction(() => !document.getElementById("gfMessages").hidden); await p.reload(); await p.waitForSelector(".ms-log");
  // Settings opens over it and gives it back.
  await p.click("#gfGear"); await p.waitForSelector("body.cd-set-open"); assert.equal(await p.isVisible("#gfMessages"), false); await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.body.classList.contains("cd-set-open")); await p.waitForSelector(".ms-log"); assert.equal(new URL(p.url()).pathname, "/messages");
  // The last place is remembered.
  await p.goto(HOME + "/"); await p.waitForSelector(".ms-log"); await p.click('.gf-tab[data-agent="coder"]'); await p.goto(HOME + "/"); await p.waitForSelector(b); await p.waitForTimeout(400); assert.equal(await p.locator(".ms-log").count(), 0);
  // The team's own page, in Settings.
  await p.click(b); await p.waitForSelector(".ms-log"); await p.evaluate(() => window.CoderPage.open("team-you")); await p.waitForSelector(".tm-page"); assert.equal(await p.isVisible(".tm-page"), true); assert.equal(await p.isVisible("#gfMessages"), false);
});

run("switched off: nothing of it, and nothing is asked but the first line", () => shop({ messages: "off" }), async (s) => {
  const x = await s.page(s.ana, { at: "/messages" }); await x.p.waitForSelector("#tmMe:not([hidden])"); await x.p.waitForTimeout(800);
  assert.equal(await x.p.locator("#gfPlaceMessages").count(), 0); assert.equal(await x.p.locator("#gfMessages").count(), 0); assert.equal(new URL(x.p.url()).pathname, "/"); assert.deepEqual([...new Set(x.calls.map((c) => c[1]).filter((u) => u.includes("/messages")))], ["/api/coder/messages"]); await shot(x.p, "off");
});

run("writing: live to the others, once, with what they typed only ever text; edit, react, reply, delete; a draft is kept", busy, async (s) => {
  const x = await s.page(s.ana, { at: "/messages?team=" + s.t.id + "&c=" + s.g }), y = await s.page(s.mia, { at: "/messages?team=" + s.t.id + "&c=" + s.g }), { p } = x; await x.see("arrives Friday", ".ms-log"); await y.see("arrives Friday", ".ms-log"); await y.see("Rosa · Ana’s Mate", ".ms-log"); assert.equal(await y.p.locator(".ms-open").count(), 0, "Open is for its person only");
  await say(p, "<img src=x onerror=window.__bad=1> **no** `code` https://shop.test/a?b=1.\nline two"); await y.see("onerror", ".ms-log"); assert.equal(await y.p.evaluate(() => window.__bad), undefined); assert.equal(await y.p.locator(".ms-log img[src='x']").count(), 0); assert.equal(await y.p.$eval(".ms-tx a", (a) => a.getAttribute("href") + a.rel), "https://shop.test/a?b=1noopener noreferrer nofollow"); assert.equal(await y.p.$eval(".ms-tx code", (c) => c.textContent), "code");
  const mine = p.locator(".ms-m.is-me").last(); await mine.hover(); await shot(p, "hover-web"); await p.click('.ms-bar [data-b="more"]'); await shot(p, "menu-web"); await p.click('[data-do="edit"]'); assert.match(await p.inputValue("#msIn"), /onerror/); await say(p, "Friday it is"); await y.see("Friday it is edited", ".ms-log");
  await y.p.locator('.ms-m:has-text("Friday it is")').last().hover(); await y.p.click('.ms-bar [data-b="react"]'); await y.p.click('.ms-emo [data-emo="🎉"]'); await x.see("🎉", ".ms-log"); await y.p.locator('.ms-m:has-text("Friday it is")').last().hover(); await y.p.click('.ms-bar [data-b="reply"]'); await y.p.fill("#msIn", "And the refund?"); await y.p.reload(); await y.see("And the refund?", ".ms-rep, .ms-foot").catch(() => {}); await until(async () => (await y.p.inputValue("#msIn")) === "And the refund?", "the draft"); await y.p.evaluate(() => window.gfMessages.show()); assert.equal(await y.p.inputValue("#msIn"), "And the refund?", "asked for again: what is written stays"); await y.p.press("#msIn", "Enter"); await x.see("And the refund?", ".ms-log"); assert.match(await p.locator('.ms-m:has-text("And the refund?")').last().innerText(), /You\s+Friday it is/);
  await p.locator(".ms-m.is-me").last().hover(); await p.click('.ms-bar [data-b="more"]'); await p.click('[data-do="del"]'); await x.see("Delete for everybody?", ".ms-menu"); await p.click('[data-do="del"]'); await y.see("Deleted", ".ms-log"); assert.match(await y.p.locator('.ms-m:has-text("And the refund?")').last().innerText(), /A deleted message/);
  // A picture and a file.
  await p.setInputFiles("#msFile", [{ name: "beach.png", mimeType: "image/png", buffer: png(600, 400, [168, 200, 224], [214, 188, 140]) }, { name: "<b>prices</b>.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2") }]); await p.waitForFunction(() => document.querySelectorAll(".ms-att span").length === 2 && !document.querySelector(".ms-att .is-busy")); await shot(p, "files-ready-web"); await p.fill("#msIn", "For the summer page"); await p.click(".ms-send"); await y.p.waitForSelector(".ms-pic img"); await y.see("For the summer page", ".ms-log"); assert.equal(await y.p.locator(".ms-file b b").count(), 0); let pb = null; await until(async () => !!(pb = await y.p.locator(".ms-pic").boundingBox()), "the picture's box"); assert.ok(Math.abs(pb.width / pb.height - 1.5) < 0.05, "its own shape: " + await y.p.$eval(".ms-pic", (e) => e.getAttribute("style") + getComputedStyle(e).height + getComputedStyle(e).display)); await shot(y.p, "files-web"); await y.p.click(".ms-pic"); await y.p.waitForSelector(".ms-see img"); await y.p.keyboard.press("Escape"); assert.equal(await y.p.locator(".ms-pop").count(), 0);
  const ids = await p.$$eval("[data-m]", (l) => l.map((e) => e.dataset.m)); assert.equal(new Set(ids).size, ids.length);
});

run("@: the chat's people, then one's own Mates; a Mate's answer comes back with its figure and whose it is; never @Coder", busy, async (s) => {
  const x = await s.page(s.ana, { at: "/messages?team=" + s.t.id + "&c=" + s.g }), y = await s.page(s.leo, { at: "/messages?team=" + s.t.id + "&c=" + s.g }), { p } = x; await x.see("arrives Friday", ".ms-log"); await p.click("#msIn"); await p.keyboard.type("@"); await p.waitForSelector('.ms-names:not([hidden]) :text("Your Mates")'); const l = await p.innerText(".ms-names"); for (const n of ["Mia", "Leo", "Tom", "Kim", "everyone", "Rosa", "Inbox", "Your Mate"]) assert.ok(l.includes(n), n + " in " + l); assert.ok(!/Coder|Max/.test(l)); await shot(p, "names-web"); await p.focus("#msIn");
  await p.keyboard.type("Ro"); await p.keyboard.press("Enter"); assert.equal(await p.inputValue("#msIn"), "@Rosa "); await p.keyboard.type("write to the customer"); await x.see("Rosa will see only this message.", ".ms-hint"); await p.keyboard.press("Enter"); await y.see("Working on it", ".ms-log"); await x.see("Working on it", ".ms-log"); await shot(p, "working-web");
  await s.w.pass(s.t, 1000); s.w.ai.asking = ROSA; await s.w.pass(s.t, 6000); await x.see("Waits for you", ".ms-log"); assert.match(await y.p.innerText(".ms-log"), /Working on it/); s.w.ai.asking = ""; await shot(p, "needs-web"); await s.w.ai.turn(s.at.ana.place, ROSA, "done", "**Sent.** They get it before noon."); await s.w.pass(s.t, 6000); await y.see("They get it before noon.", ".ms-log"); assert.equal(await y.p.$eval(".ms-m:last-of-type .ms-mate svg, .ms-mate svg", (e) => e.dataset.shape), "cat");
  // Somebody else's Mate: one quiet line, to the writer alone.
  await say(y.p, "@Rosa and the refund?"); await y.see("Rosa is Ana’s Mate. Only Ana can ask it.", ".ms-quiet"); await x.see("and the refund?", ".ms-log"); assert.equal(await p.locator(".ms-quiet").count(), 0); await shot(y.p, "not-yours-web");
  await say(p, "@Coder fix the page"); await x.see("@Coder fix the page", ".ms-log"); assert.equal(await p.locator('.ms-tx:has-text("@Coder") .ms-at').count(), 0);
  await p.locator(".ms-open").last().click(); await p.waitForFunction(() => document.getElementById("gfMessages").hidden); await p.waitForFunction(() => !document.getElementById("gfGloopyApp").hidden); await x.see("They get it before noon.", "#gfGloopyApp");
});

run("a lost connection: what is written waits, goes once, in order; what the others wrote comes; out of the team, all of it goes", busy, async (s) => {
  // (The list comes late: a link still opens its own chat, not the newest.)
  const before = (c) => c.addInitScript(() => { const f = window.fetch; window.fetch = async (...a) => { if (/\/messages\/[^/]+\/start/.test(String((a[0] && a[0].url) || a[0]))) await new Promise((r) => setTimeout(r, 1500)); return f(...a); }; });
  const x = await s.page(s.ana, { at: "/messages?team=" + s.t.id + "&c=" + s.g, before }), { p } = x; await x.see("arrives Friday", ".ms-log"); await until(() => x.net.lines.size === 1, "the line");
  x.net.down = true; x.ctl.down = true; for (const l of [...x.net.lines]) l.drop(); await say(p, "first"); await say(p, "second"); await x.see("Not sent yet", ".ms-log"); await s.m.leo.say(s.g, "while you were away"); await x.see("Connecting", ".ms-state"); await shot(p, "offline-web");
  // Closed and opened again meanwhile: they are still there.
  x.net.down = false; x.ctl.down = false; await p.reload(); await until(async () => (await s.m.leo.msgs(s.g)).filter((m) => ["first", "second"].includes(m.text)).length === 2, "sent"); await x.see("while you were away", ".ms-log"); await p.waitForFunction(() => !document.querySelector(".is-pend")); assert.deepEqual((await s.m.leo.msgs(s.g)).slice(-3).map((m) => m.text), ["while you were away", "first", "second"]); assert.equal((await log(p)).split("second").length, 2); await until(() => x.net.lines.size === 1, "the line again");
  const y = await s.page(s.mia, { at: "/messages?team=" + s.t.id + "&c=" + s.g }); await y.see("second", ".ms-log"); await s.ana.post("/team/" + s.t.id + "/remove", { uid: s.mia.id }); await y.see("not in this team any more", "body"); await until(async () => !(await y.p.$(".ms-log, #gfMsgSide .ms-row")), "gone"); await shot(y.p, "removed-web");
});

run("loading, an error and an empty team; the phone's hold menu and swipe", shop, async (s) => {
  const slow = await s.page(s.ana, { before: (c) => c.route("**/messages/*/start", async (r) => { await new Promise((k) => setTimeout(k, 2500)); await r.fallback(); }) }); await slow.p.waitForSelector(".ms-sk"); await shot(slow.p, "loading-web"); await slow.ctx.close();
  const bad = await s.page(s.ana, { before: (c) => c.route("**/messages/*/*", (r) => r.fulfill({ status: 500, contentType: "application/json", body: '{"error":"Messages could not be reached. Try again."}' })) }); await bad.see("could not be reached", ".ms-list"); await shot(bad.p, "error-web"); await bad.ctx.close();
  const x = await s.page(s.ana, { where: "phone" }), { p } = x; await p.waitForSelector(".ms-row"); assert.deepEqual(await rows(p), ["Everyone"]); await shot(p, "first-day-phone"); await p.click(".ms-row"); await say(p, "Welcome, everybody"); await p.click(".ms-send"); await x.see("Welcome, everybody", ".ms-log"); await s.m.mia.say(await s.m.mia.all(), "Hi!"); await x.see("Hi!", ".ms-log");
  const b = await p.locator('.ms-m:has-text("Hi!")').last().boundingBox(), touch = (type, dx = 0) => p.locator('.ms-m:has-text("Hi!")').last().dispatchEvent(type, { pointerType: "touch", clientX: b.x + 60 + dx, clientY: b.y + 20, bubbles: true, isPrimary: true });
  await touch("pointerdown"); await p.waitForSelector(".ms-menu"); await shot(p, "hold-phone"); await touch("pointerup"); await p.click('[data-do="reply"]'); await x.see("Hi!", ".ms-rep"); await p.click('[data-a="unreply"]'); await touch("pointerdown"); await touch("pointermove", 70); await touch("pointerup", 70); await x.see("Hi!", ".ms-rep"); assert.deepEqual(await wide(p), []);
  await p.goBack(); await p.waitForSelector(".ms-row:visible"); await p.waitForTimeout(300); assert.equal(await p.innerText("#phTitle"), "Messages", "back at the list, opened at its own address: still its own name at the top");
});

for (const dark of [false, true]) run("the app's new layout: one more square after Coder, the same size; its list under the squares; the app's own word of the place does not close it: " + (dark ? "dark" : "light"), busy, async (s) => {
  const before = (c) => c.addInitScript(() => { const ok = async () => ({}); window.__went = []; window.gofartherDesktop = { platform: "darwin", one: { voice: async () => ({ on: false }), onVoice() {}, place: async () => ({ place: "assistant" }), go: async (to) => { window.__went.push(to); setTimeout(() => (window.__place || []).forEach((f) => f(to)), 30); return { place: to }; }, onPlace: (f) => { (window.__place = window.__place || []).push(f); }, onQuiet() {}, squares: ok, setLook: ok, twoFactor: async () => ({ on: false }) } }; });
  const x = await s.page(s.ana, { at: "/", before, dark }), { p } = x, b = "#gfPlaceMessages"; await p.waitForSelector(b); await until(() => p.$(b + " .ms-dot"), "a count");
  const sq = await p.$$eval("#gfPlaces .gf-place", (l) => l.map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.tip, r.width, r.height, r.top, r.left]; })); assert.deepEqual(sq.map((r) => r[0]), ["Mates", "Coder", "Messages"]); for (const r of sq) assert.deepEqual(r.slice(1, 4).map(Math.round), [63, 44, 16]); assert.equal(Math.round(sq[2][4] - sq[1][4] - sq[1][1]), 0, "one bar, no gap"); assert.ok(Math.abs(sq[2][4] + sq[2][1] - 204) <= 0.5);
  await p.click(b); await p.waitForSelector(".ms-log"); await p.waitForTimeout(300); assert.deepEqual(await p.$$eval("#gfPlaces [aria-current]", (l) => l.map((e) => e.dataset.place)), ["messages"]); assert.deepEqual(await p.evaluate(() => window.__went), ["coder"]); assert.equal(await p.isVisible(".ms-row"), true); assert.ok((await p.locator("#gfMsgSide").boundingBox()).y >= 62); await p.click('.ms-row:has-text("Orders")'); await x.see("arrives Friday", ".ms-log"); await shot(p, "new-layout" + (dark ? "-dark" : "")); assert.deepEqual(await wide(p), []);
  await p.click('.gf-place[data-place="coder"]'); await p.waitForFunction(() => document.getElementById("gfMessages").hidden); assert.deepEqual(await p.$$eval("#gfPlaces [aria-current]", (l) => l.map((e) => e.dataset.place)), ["coder"]);
  await p.click(b); await p.waitForSelector(".ms-log"); await p.click('.gf-place[data-place="assistant"]'); await p.waitForFunction(() => document.getElementById("gfMessages").hidden); assert.deepEqual(await p.$$eval("#gfPlaces [aria-current]", (l) => l.map((e) => e.dataset.place)), ["assistant"]);
});

run("sharing a chat: picked from one's own, a copy to read only for the others, taken back", busy, async (s) => {
  const at = "/messages?team=" + s.t.id + "&c=" + s.g, x = await s.page(s.ana, { at }), y = await s.page(s.leo, { at }), z = await s.page(s.leo, { at, where: "phone", dark: true }), { p } = x; for (const o of [x, y, z]) await o.see("arrives Friday", ".ms-log");
  await p.click('.ms-box button[data-a="plus"], .ms-box .ms-plus, .ms-box > button'); await p.click('.ms-menu [data-k="share"]'); await p.waitForSelector("[data-s]"); await shot(p, "share-pick-web"); await p.click('[data-s]:has-text("Rosa")');
  await y.see("Mate chat", ".ms-log"); await shot(y.p, "shared-web"); await y.p.click(".ms-share ~ * button, .ms-b:has(.ms-share) button"); await y.see("To read only", "#gfMsgTop"); await y.see("arrives Friday", "#gfMsgTop"); await y.p.waitForTimeout(300); await shot(y.p, "shared-open-web"); assert.deepEqual(await wide(y.p), []);
  await z.see("Mate chat", ".ms-log"); await z.p.click(".ms-b:has(.ms-share) button"); await z.see("To read only", "#gfMsgTop"); await z.p.waitForTimeout(300); await shot(z.p, "shared-open-phone-dark"); assert.deepEqual(await wide(z.p), []);
  await p.locator(".ms-m.is-me").last().hover(); await p.click('.ms-bar [data-b="more"]'); await p.click('.ms-menu [data-do="unshare"]'); await y.see("Not shared any more", ".ms-log");
});

run("its tab in the side menu: last, after Coder, on the website; the three fit; nothing of a team in the person's own place", busy, async (s) => {
  const x = await s.page(s.ana, { at: "/" }), { p } = x; await p.waitForSelector("#gfPlaceMessages"); await p.waitForFunction(() => document.querySelector('.gf-tab[data-agent="gloopy"]').checkVisibility());
  const o = await p.$$eval(".gf-rail .gf-tab", (l) => l.filter((b) => b.checkVisibility()).map((b) => [b.getAttribute("aria-label").split(/[ ,:]/)[0], b.getBoundingClientRect().left, b.getBoundingClientRect().right, b.getBoundingClientRect().top]));
  assert.deepEqual(o.map((t) => t[0]), ["Mates", "Coder", "Messages"]); assert.ok(o.every((t, i) => t[1] >= (i ? o[i - 1][2] : 16) && t[2] <= 260.5 && t[3] === o[0][3]), JSON.stringify(o));
  const y = await s.page(s.ana, { at: "/", team: null }); await y.p.waitForFunction(() => document.querySelector('.gf-tab[data-agent="gloopy"]').checkVisibility() || document.querySelector("#cdSideNew")); await y.p.waitForTimeout(800); assert.equal(await y.p.locator("#gfPlaceMessages").count(), 0); assert.equal(await y.p.isVisible("#gfTeamNav"), false);
});
run("the phone layout: its tab in the middle, Mates, #, Coder and the profile, for the Tab key too; the menu, the phone's Back, and going to Coder", busy, async (s) => {
  const x = await s.page(s.ana, { where: "phone", at: "/" }), { p } = x, b = "#gfPlaceMessages"; await p.waitForSelector(b); await until(() => p.$(b + " .ms-dot"), "a count"); await shot(p, "places-phone");
  await p.click(b); await p.waitForSelector("#gfMsgSide .ms-row"); const seen = async (q) => p.locator(q).isVisible(); assert.equal(await seen("#gfColTools"), false); assert.equal(await p.innerText("#phTitle"), "Messages"); assert.equal(await seen("#gfMsgSide h1"), false, "said once"); assert.equal(await seen("#gfSideBtn"), false, "no pages of its own");
  const tabs = await p.$$eval(".gf-rail .gf-tab", (l) => l.map((e) => { const r = e.getBoundingClientRect(); return [(e.dataset.tip || e.getAttribute("aria-label")).split(" ")[0], getComputedStyle(e, "::before").content.replace(/"/g, ""), Math.round(r.left), Math.round(r.width), Math.round(r.top), r.bottom <= innerHeight]; }).filter((t) => t[3])); assert.deepEqual(tabs.map((t) => t.slice(0, 2)), [["Mates", "none"], ["Messages", "none"], ["Coder", "none"], ["Profile", "none"]]); assert.ok(tabs[0][2] < tabs[1][2] && tabs[1][2] < tabs[2][2] && tabs[2][2] < tabs[3][2] && Math.abs((tabs[1][2] + tabs[2][2] + tabs[2][3]) / 2 - 195) <= 6, "in the middle of the screen"); assert.ok(tabs.every((t) => t[5] && t[3] === tabs[0][3] && t[4] === tabs[0][4]), JSON.stringify(tabs));
  await p.click("#gfTabYou"); await p.waitForSelector("#phYou .ph-edit"); await p.goBack(); await p.waitForSelector("#gfMsgSide .ms-row:visible");
  await p.click('.ms-row:has-text("Orders")'); await x.see("arrives Friday", ".ms-log"); assert.equal(await seen(b), true, "the tabs stay under a chat"); assert.equal(await p.evaluate(() => window.gfPhoneUI.listOpen()), false);
  await p.evaluate(() => window.gfPhoneUI.toList()); await p.waitForSelector(".ms-row:visible"); assert.equal(await seen(".ms-log"), false, "the phone's Back: the list"); await p.click('.ms-row:has-text("Mia")'); await x.see("Done, sending it now.", ".ms-log"); await p.goBack(); await p.waitForSelector(".ms-row:visible");
  await p.click('.gf-tab[data-agent="coder"]'); await p.waitForFunction(() => document.getElementById("gfMessages").hidden); await p.waitForSelector("#gfApp .ph-home:visible"); assert.equal(new URL(p.url()).pathname, "/");
  await p.click(b); await p.waitForSelector("#gfMsgSide .ms-row:visible"); await p.click('.gf-tab[data-agent="gloopy"]'); await p.waitForFunction(() => location.pathname === "/gloopy" && !document.getElementById("gfGloopyApp").hidden && document.getElementById("gfMessages").hidden); assert.deepEqual(await wide(p), []);
});
run("the phone's list pulled down (phone-pull.js): asked again with the line down too; one line when it does not come", busy, async (s) => {
  const x = await s.page(s.ana, { where: "phone" }), { p } = x; await p.waitForSelector("#gfMsgSide .ms-row:visible"); await p.waitForTimeout(500); const c = await x.ctx.newCDPSession(p), touch = (type, y) => c.send("Input.dispatchTouchEvent", { type, touchPoints: y ? [{ x: 200, y }] : [] });
  const pull = async () => { await touch("touchStart", 250); for (let y = 262; y < 420; y += 12) await touch("touchMove", y); await p.waitForTimeout(60); assert.ok(await p.$(".php"), "the ring"); await touch("touchEnd"); await p.waitForFunction(() => !document.querySelector(".php"), null, { timeout: 15000 }); };
  x.net.down = true; for (const l of [...x.net.lines]) l.drop(); await s.m.mia.say(s.dm, "Written while the line was down"); await pull(); await x.see("Written while the line was down", "#gfMsgSide"); assert.ok(await p.evaluate(() => window.gfPhoneUI.listOpen()));
  x.ctl.down = true; await pull(); assert.match(await p.innerText(".gf-ph-toast"), /^Couldn’t reload/); assert.equal((await rows(p)).length, 6); x.ctl.down = false;
});

run("a phone's picture (phone-photo.js): full screen, the next one, back to the chat with Back; held down it is the message's menu", busy, async (s) => {
  const x = await s.page(s.ana, { where: "phone", at: "/messages?team=" + s.t.id + "&c=" + s.g }), { p } = x; await x.see("arrives Friday", ".ms-log"); for (const [name, a, b] of [["beach.png", [168, 200, 224], [214, 188, 140]], ["shop.png", [214, 188, 140], [90, 120, 90]]]) { const n = await p.locator(".ms-log .ms-pic img").count(); await p.setInputFiles("#msFile", { name, mimeType: "image/png", buffer: png(600, 400, a, b) }); await p.waitForFunction(() => document.querySelector(".ms-att span") && !document.querySelector(".ms-att .is-busy")); await p.click(".ms-send"); await p.waitForFunction((k) => document.querySelectorAll(".ms-log .ms-pic img").length > k, n, { timeout: 20000 }); }
  const at = p.url(), n = await p.locator(".ms-log .ms-pic img").count(); await p.waitForTimeout(500); await p.locator(".ms-log .ms-pic img").nth(n - 2).scrollIntoViewIfNeeded(); await p.locator(".ms-log .ms-pic").nth(n - 2).tap(); await p.waitForSelector("#phPhoto"); assert.equal(await p.innerText("#phPhoto .phv-n"), n - 1 + " of " + n); assert.equal(await p.locator(".ms-pop").count(), 0); await p.keyboard.press("ArrowRight"); assert.equal(await p.innerText("#phPhoto .phv-n"), n + " of " + n); await p.waitForTimeout(500);
  await p.goBack(); await p.waitForFunction(() => !document.querySelector(".phv")); assert.equal(p.url(), at); assert.ok(await p.locator(".ms-log").isVisible());
  const r = await p.locator(".ms-log .ms-pic").last().boundingBox(), c = await x.ctx.newCDPSession(p); await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: r.x + 40, y: r.y + 40 }] }); await p.waitForSelector(".ms-menu"); await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await p.locator(".ms-log .ms-pic").last().evaluate((e) => e.click()); assert.equal(await p.locator("#phPhoto").count(), 0);
});
