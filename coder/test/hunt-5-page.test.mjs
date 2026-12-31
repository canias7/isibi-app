// Team messages on the page: what was found in the check of 2026-12-26, in the real page with the real Worker and room (Mates scripted: no AI call).
import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync, crc32 } from "node:zlib";
import { open, skip, done } from "./team-page-kit.mjs";
import { talk } from "./messages-fakes.mjs";

test.after(done);
const HOME = "https://gofarther.test", ROSA = "gloopy-chat-aaaaaaaaaaa1";
/** A picture of one colour with a lighter hill. */
function png(w, h, a, b) {
  const rows = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = y > h * 0.55 + Math.sin(x / w * 7) * h * 0.12 ? b : a; rows.set(c, y * (w * 3 + 1) + 1 + x * 3); }
  const part = (t, d) => { const o = Buffer.alloc(d.length + 12); o.writeUInt32BE(d.length); o.write(t, 4, "latin1"); d.copy(o, 8); o.writeUInt32BE(crc32(o.subarray(4, d.length + 8)) >>> 0, d.length + 8); return o; }, head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", head), part("IDAT", deflateSync(rows)), part("IEND", Buffer.alloc(0))]);
}
/** Ana, with the Mate Rosa; Leo and Mia; a group of the three. */
async function shop() {
  const w = talk({ mail: true, more: { APP_ORIGIN: HOME } }), who = {}, at = {};
  for (const [k, name] of [["ana", "Ana"], ["leo", "Leo"], ["mia", "Mia"]]) { who[k] = w.as(k); await who[k].post("/profile", { name }); }
  const t = await w.team(who.ana); at.ana = t; for (const k of ["leo", "mia"]) at[k] = await w.join(t, who.ana, who[k]);
  await w.ai.mate(t.place, ROSA, "Rosa"); const m = Object.fromEntries(Object.keys(who).map((k) => [k, w.at(who[k], t)]));
  const g = await m.ana.group("Orders", who.leo, who.mia), dm = await m.leo.dm(who.ana); await m.leo.say(dm, "Hello Ana"); await m.leo.say(g, "First one");
  return { w, t, at, who, m, g, dm, ...who };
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
const until = async (f, what) => { for (let i = 0; i < 100; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error("never: " + what); };
const say = async (p, t) => { await p.fill("#msIn", t); await p.press("#msIn", "Enter"); }, log = (p) => p.innerText(".ms-log");
const link = (s, c) => "/messages?team=" + s.t.id + "&c=" + c, row = (p, name) => p.locator("#gfMsgSide .ms-row", { has: p.locator("b", { hasText: new RegExp("^" + name + "$") }) }).first(), unread = async (x, c) => (await x.start()).chats.find((q) => q.id === c).unread;
/** Before the page: what a test holds back or loses, by a piece of its address (`window.__slow`, `window.__lose`: the server has it, the page never hears). */
const net = (c) => c.addInitScript(() => { const f = window.fetch; window.__slow = {}; window.__lose = {}; window.fetch = async (...a) => { const u = String((a[0] && a[0].url) || a[0]), r = await f(...a); for (const k of Object.keys(window.__slow)) if (u.includes(k)) await window.__slow[k]; for (const k of Object.keys(window.__lose)) if (u.includes(k) && window.__lose[k]-- > 0) throw new TypeError("lost"); return r; }; });
const hold = (p, k) => p.evaluate((x) => { window.__slow[x] = new Promise((ok) => { window.__go = ok; }); }, k), go = (p, k) => p.evaluate((x) => { delete window.__slow[x]; window.__go(); }, k);

run("a message that comes while its chat is still loading is there when it has loaded", shop, async (s) => {
  for (let i = 0; i < 45; i++) { if (i % 30 === 0) s.w.forward(61000); await s.m.leo.say(s.g, "old " + i); }
  const x = await s.page(s.ana, { at: link(s, s.dm), before: net }), { p } = x; await x.see("Hello Ana", ".ms-log"); await p.waitForTimeout(500); const first = (await s.m.leo.msgs(s.g))[0], old = (await s.m.ana.get("/chat?id=" + s.g + "&before=" + first.n)).d.msgs.find((m) => m.text === "old 1");
  await hold(p, "/chat?id="); await row(p, "Orders").click(); await p.waitForTimeout(700); await s.m.leo.say(s.g, "In between"); await s.m.mia.post("/react", { id: old.id, emoji: "👍", on: true }); await p.waitForTimeout(400); await go(p, "/chat?id=");
  await x.see("old 44", ".ms-log"); await x.see("In between", ".ms-log"); assert.ok(!/old 1\b/.test(await log(p)), "an older one, changed meanwhile, is not shown with a gap after it"); await p.locator(".ms-older").waitFor();
});
run("read, then another chat at once: it stays read", shop, async (s) => {
  const x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x; await x.see("First one", ".ms-log"); await row(p, "Leo").click(); await x.see("Hello Ana", ".ms-log"); await until(async () => !(await unread(s.m.ana, s.dm)) && !(await unread(s.m.ana, s.g)), "both read"); await row(p, "Orders").click(); await x.see("First one", ".ms-log"); await p.waitForTimeout(400);
  await s.m.leo.say(s.g, "Newest"); await p.evaluate(() => new Promise((ok) => { const t = setInterval(() => { if (!document.querySelector(".ms-log").innerText.includes("Newest")) return; clearInterval(t); [...document.querySelectorAll("#gfMsgSide .ms-row")].find((e) => e.querySelector("b").textContent === "Leo").click(); ok(); }, 5); }));
  await s.m.leo.say(s.dm, "And you?"); await x.see("And you?", ".ms-log"); await until(async () => !(await unread(s.m.ana, s.dm)), "the second is read"); assert.equal(await unread(s.m.ana, s.g), 0);
});
run("Enter twice on an edit, with a slow connection: edited once, and the box is ready for the next message", shop, async (s) => {
  const m = (await s.m.ana.say(s.g, "at nine")).d.m, x = await s.page(s.ana, { at: link(s, s.g), before: net }), { p } = x; await x.see("at nine", ".ms-log");
  await p.hover('[data-m="' + m.id + '"]'); await p.click(".ms-bar"); await p.click('[data-do="edit"]'); await p.fill("#msIn", "at ten"); await hold(p, "/edit"); await p.press("#msIn", "Enter"); await p.press("#msIn", "Enter"); await p.waitForTimeout(500); await go(p, "/edit"); await x.see("at ten", ".ms-log"); await p.waitForTimeout(400);
  assert.equal(await p.inputValue("#msIn"), ""); assert.equal(await p.locator(".ms-rep").count(), 0); assert.equal(await p.locator(".ms-toast").count(), 0);
});
run("an edit that is slow, and another chat opened meanwhile: what is written there stays", shop, async (s) => {
  const m = (await s.m.ana.say(s.g, "at nine")).d.m, x = await s.page(s.ana, { at: link(s, s.g), before: net }), { p } = x; await x.see("at nine", ".ms-log");
  await p.hover('[data-m="' + m.id + '"]'); await p.click(".ms-bar"); await p.click('[data-do="edit"]'); await p.fill("#msIn", "at ten"); await hold(p, "/edit"); await p.press("#msIn", "Enter"); await row(p, "Leo").click(); await x.see("Hello Ana", ".ms-log"); await p.fill("#msIn", "Half a"); await p.evaluate(() => { document.querySelector("#msIn").value = "Half a sentence"; }); await go(p, "/edit"); await p.waitForTimeout(400);
  assert.equal(await p.inputValue("#msIn"), "Half a sentence");
});
run("a picture that did not come the first time comes by itself later", shop, async (s) => {
  const f = (await s.m.leo.file(s.g, "sign.png", png(60, 40, [20, 20, 20], [200, 200, 200]), "&w=60&h=40")).d.file; await s.m.leo.say(s.g, "", { files: [f.id] }); let n = 0;
  const x = await s.page(s.ana, { at: link(s, s.dm) }), { p } = x; await x.see("Hello Ana", ".ms-log"); x.ctl.map = (u) => (u.endsWith("/files/" + f.id) && n++ < 1 ? { status: 503, body: { error: "later" } } : null);
  await row(p, "Orders").click(); await until(() => n > 0, "asked"); await p.waitForSelector(".ms-pic img", { timeout: 12000 });
});
run("sharing a chat, the answer lost, pressed again: it is there once", shop, async (s) => {
  await s.w.bucket.put("coder/" + s.t.place + "/chat-9/meta.json", JSON.stringify({ id: "chat-9", title: "Prices", status: "idle", at: 1 })); await s.w.bucket.put("coder/" + s.t.place + "/chat-9/events.json", JSON.stringify([{ type: "user", text: "hi" }]));
  const x = await s.page(s.ana, { at: link(s, s.g), before: net }), { p } = x; await x.see("First one", ".ms-log"); await p.click('.ms-box [data-a="plus"]'); await p.click('[data-k="share"]'); await p.waitForSelector('[data-s="chat-9"]'); await p.evaluate(() => { window.__lose["/share"] = 1; });
  await p.click('[data-s="chat-9"]'); await p.waitForSelector(".ms-win .gls-err"); await p.click('[data-s="chat-9"]'); await p.waitForSelector(".ms-win", { state: "detached" }); assert.equal((await s.m.leo.msgs(s.g)).filter((m) => m.share).length, 1);
});
run("a menu opened while the page still settles stays: the chat it is in was asked for once more and closed it", shop, async (s) => {
  const x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x; await x.see("First one", ".ms-log"); await p.click('.ms-box [data-a="plus"]'); await p.waitForSelector('[data-k="share"]');
  await p.evaluate(() => window.gfMessages.show()); await p.waitForTimeout(150); assert.equal(await p.locator('[data-k="share"]').count(), 1);
  await p.keyboard.press("Escape"); assert.equal(await p.locator('[data-k="share"]').count(), 0);
  await p.locator(".ms-log [data-m]").last().focus(); await p.keyboard.press("Enter"); await p.waitForSelector(".ms-menu"); await p.evaluate(() => window.gfMessages.show()); await p.waitForTimeout(150); assert.equal(await p.locator(".ms-menu").count(), 1); await row(p, "Leo").click(); await x.see("Hello Ana", ".ms-log"); assert.equal(await p.locator(".ms-menu").count(), 0);
});
run("opened without a connection: what was not sent before goes when it is back, and the chat asked for opens", shop, async (s) => {
  const x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x; await x.see("First one", ".ms-log"); x.ctl.map = (u) => (u.endsWith("/send") ? { status: 503, body: { error: "later" } } : null); await say(p, "Written on the train"); await x.see("Not sent yet", ".ms-log");
  x.net.down = true; x.ctl.map = (u) => (/\/messages\/[^/]+\//.test(u) ? { status: 503, body: { error: "later" } } : null); await p.reload(); await p.waitForSelector('[data-a="retry"]'); x.net.down = false; x.ctl.map = null; await p.evaluate(() => dispatchEvent(new Event("online")));
  await x.see("First one", ".ms-log"); await until(async () => (await s.m.leo.msgs(s.g)).some((m) => m.text === "Written on the train"), "sent"); assert.equal((await s.m.leo.msgs(s.g)).filter((m) => m.text === "Written on the train").length, 1);
});
run("the first question of all failed: Messages comes when the server answers again", shop, async (s) => {
  const x = await s.page(s.ana, { at: link(s, s.g), before: (c) => c.addInitScript(() => { const f = window.fetch; let n = 0; window.fetch = (...a) => { if (/\/api\/coder\/messages$/.test(String((a[0] && a[0].url) || a[0])) && n++ < 1) return Promise.reject(new TypeError("lost")); return f(...a); }; }) });
  await x.see("First one", ".ms-log"); assert.ok(x.p.url().includes("c=" + s.g));
});
run("files attached, a look at another chat, and back: they are still there, each in its own chat", shop, async (s) => {
  const x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x; await x.see("First one", ".ms-log"); await p.setInputFiles("#msFile", { name: "plan.txt", mimeType: "text/plain", buffer: Buffer.from("plan") }); await x.see("plan.txt", ".ms-att"); await p.waitForSelector(".ms-att .is-busy", { state: "detached" });
  await row(p, "Leo").click(); await x.see("Hello Ana", ".ms-log"); assert.equal(await p.locator(".ms-att").count(), 0); await row(p, "Orders").click(); await x.see("plan.txt", ".ms-att"); await p.click(".ms-send"); await until(async () => (await s.m.leo.msgs(s.g)).some((m) => (m.files || [])[0]?.name === "plan.txt"), "sent");
  assert.equal(await p.locator(".ms-att").count(), 0); await row(p, "Leo").click(); await row(p, "Orders").click(); assert.equal(await p.locator(".ms-att").count(), 0, "sent: not there again");
});
run("a reply to a Mate that stopped is not called a file; who leaves a group is not told that they were put out", shop, async (s) => {
  await s.m.ana.say(s.g, "@Rosa look"); await s.w.pass(s.t, 1000); await s.w.ai.turn(s.t.place, ROSA, "error", "It broke"); await s.w.pass(s.t, 6000); const b = (await s.m.ana.msgs(s.g)).find((m) => m.ai);
  const x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x; await x.see("First one", ".ms-log"); await s.m.leo.say(s.g, "Try again?", { reply: b.id }); await x.see("Try again?", ".ms-log");
  const q = await p.locator(".ms-m", { hasText: "Try again?" }).locator(".ms-q").innerText(); assert.match(q, /Rosa/); assert.ok(!/File/.test(q), q);
  await p.click(".ms-who"); await p.click("[data-leave]"); await p.click("[data-leave]"); await until(async () => !(await s.m.ana.start()).chats.some((c) => c.id === s.g), "left"); await p.waitForSelector(".ms-win", { state: "detached" }); assert.ok(!(await p.innerText("body")).includes("You are not in that chat any more")); assert.equal(await row(p, "Orders").count(), 0);
});
run("the limits on the page: 8,000 characters, ten files, 25 MB, an empty file, three Mates; each says so and what was written stays", shop, async (s) => {
  const x = await s.page(s.ana, { at: link(s, s.g) }), { p } = x, F = (name, n) => ({ name, mimeType: "text/plain", buffer: Buffer.alloc(n, "x") }), toast = (t) => x.see(t, ".ms-toast"); await x.see("First one", ".ms-log");
  await say(p, "a".repeat(8001)); await toast("That message is too long. Send it as a file, or in parts."); assert.equal((await p.inputValue("#msIn")).length, 8001); await say(p, "a".repeat(8000)); await until(async () => (await s.m.leo.msgs(s.g)).some((m) => m.text.length === 8000), "8,000 went");
  await p.setInputFiles("#msFile", F("none.txt", 0)); await toast("none.txt is empty."); await p.setInputFiles("#msFile", F("big.bin", 25 * 1048576 + 1)); await toast("big.bin is over 25 MB."); assert.equal(await p.locator(".ms-att span").count(), 0);
  await p.setInputFiles("#msFile", Array.from({ length: 11 }, (_, i) => F("f" + i + ".txt", 3))); await toast("At most 10 files with one message."); await p.waitForSelector(".ms-att .is-busy", { state: "detached" }); assert.equal(await p.locator(".ms-att span").count(), 10); await p.click(".ms-send"); await until(async () => (await s.m.leo.msgs(s.g)).some((m) => (m.files || []).length === 10), "ten went");
  for (const [i, n] of ["Pip", "Zed", "Max"].entries()) await s.w.ai.mate(s.t.place, "gloopy-chat-aaaaaaaaaab" + i, n); await say(p, "@Rosa @Pip @Zed @Max look"); await x.see("was not asked: one message goes to three Mates at most.", ".ms-quiet");
  const big = "coder/" + s.at.leo.place + "/chat-9/"; await s.w.bucket.put(big + "meta.json", JSON.stringify({ id: "chat-9", title: "Long", status: "idle" })); await s.w.bucket.put(big + "events.json", JSON.stringify(Array.from({ length: 300 }, (_, i) => ({ type: "user", text: i + " " + "x".repeat(15000) }))));
  await s.m.leo.p.post("/messages/" + s.t.id + "/share", { chat: s.g, what: "chat-9", nonce: "share-0002" }); await p.click("[data-shared]"); await x.see("It is long: only its last part is here.", ".ms-win");
});
