// A team's Messages (src/messages-*.mjs), through the real Worker: who sees what, what comes in and how, and what is refused.
import { renewLines } from "../src/messages-config.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { talk, PNG } from "./messages-fakes.mjs";

const run = (name, fn, o) => test(name, async () => { const w = talk(o); try { await fn(w); } finally { w.end(); } });
const DAY = 86400000;
/** Ana's team with Leo and Mia in it: { t, ana, leo, mia, A, L, I }. */
async function shop(w) {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana);
  await w.join(t, ana, leo); await w.join(t, ana, mia);
  return { t, ana, leo, mia, A: w.at(ana, t), L: w.at(leo, t), I: w.at(mia, t) };
}
const words = (l) => l.filter((m) => m.kind !== "note").map((m) => m.text);

for (const [name, o] of [["its own switch", { messages: "off" }], ["the teams' switch", { teams: "off" }]]) run("off by " + name + ": nothing of it answers, and nothing else changes", async (w) => {
  const ana = w.as("ana");
  assert.deepEqual((await ana.get("/messages")).d, { ok: true, on: false });
  if (o.messages) { const t = await w.team(ana); assert.equal((await ana.get("/team")).d.teams.length, 1); for (const p of ["start", "live", "chat?id=x"]) assert.equal((await ana.get("/messages/" + t.id + "/" + p)).status, 404); assert.equal((await ana.post("/messages/" + t.id + "/send", {})).status, 404); assert.equal(w.env.TEAM_ROOM.all.size, 0); }
}, o);

run("Everyone is there from the start; a message comes in by itself, once, in order, for those in the chat", async (w) => {
  const { A, L, I, leo } = await shop(w), all = await A.all(), l = await L.line(), i = await I.line();
  assert.equal(l.of("hello")[0].chats[0].name, "Everyone"); assert.equal(l.of("hello")[0].people.length, 3);
  const r = await A.say(all, "Morning!\nCoffee?  <b>hi</b>", { nonce: "same-nonce" }), again = await A.say(all, "Morning!", { nonce: "same-nonce" });
  assert.equal(again.d.m.id, r.d.m.id); assert.equal(again.d.again, true);
  await L.say(all, "Yes"); await A.say(all, "Good");
  assert.deepEqual(i.of("msg").map((x) => x.m.text), ["Morning!\nCoffee?  <b>hi</b>", "Yes", "Good"]);
  const ns = i.of("msg").map((x) => x.m.n); assert.deepEqual(ns, [...ns].sort((a, b) => a - b));
  // Person to person: nothing of it to anybody else.
  const d = await A.dm(leo); assert.equal((await L.start()).chats.length, 1, "not shown to the other one until something is written");
  const before = i.got.length; await A.say(d, "Between us");
  assert.equal(l.of("msg").at(-1).m.text, "Between us"); assert.equal(l.of("lists").at(-1).chats.length, 2); assert.equal(i.got.length, before);
});
run("back after a sleep: everything since, each once; far behind, it starts anew; the room itself asleep loses nothing", async (w) => {
  const { t, A, L } = await shop(w), all = await A.all(), l = await L.line(), m1 = (await A.say(all, "one")).d.m;
  const rev = l.got.at(-1).rev; l.leave();
  const m2 = (await A.say(all, "two")).d.m; await A.post("/edit", { id: m1.id, text: "one!", ver: m1.ver }); await A.post("/react", { id: m2.id, emoji: "👍", on: true });
  w.room(t).sleep();
  const back = await L.line({ since: rev }), h = back.of("hello")[0];
  assert.deepEqual(h.msgs.map((m) => m.text), ["one!", "two"]); assert.equal(h.again, undefined); assert.equal(h.chats[0].unread, 2);
  assert.deepEqual((await L.get("/changes?since=" + h.rev)).d.same, true, "nothing new: nothing sent");
  assert.deepEqual((await L.get("/changes?since=" + rev)).d.msgs.map((m) => m.text), ["one!", "two"], "the same without a line");
  for (let i = 0; i < 310; i++) { if (i % 30 === 0) w.forward(61000); assert.equal((await A.say(all, "m" + i)).status, 200); }
  assert.equal((await L.get("/changes?since=" + h.rev)).d.again, true);
  const last = await L.msgs(all); assert.equal(last.length, 40); assert.equal(last.at(-1).text, "m309");
  const up = (await L.get("/chat?id=" + all + "&before=" + last[0].n)).d; assert.equal(up.msgs.at(-1).text, "m269"); assert.equal(up.more, true);
});
run("somebody of another team, or nobody: nothing, whatever id is guessed", async (w) => {
  const { t, A, leo } = await shop(w), zoe = w.as("zoe"), t2 = await w.team(zoe, "Other"), d = await A.dm(leo), m = (await A.say(d, "secret")).d.m, f = (await A.file(d, "a.txt", "x")).d.file;
  for (const [how, path, body] of [["get", "/start"], ["get", "/chat?id=" + d], ["get", "/files/" + f.id], ["post", "/send", { chat: d, text: "x", nonce: "12345678" }], ["post", "/ticket", {}]]) { const r = await zoe[how]("/messages/" + t.id + path, body); assert.equal(r.status, 403); assert.ok(!JSON.stringify(r.d).includes("secret")); }
  // In their own team, with the other team's ids.
  const Z = w.at(zoe, t2); await Z.start();
  for (const r of [await Z.get("/chat?id=" + d), await Z.get("/files/" + f.id), await Z.say(d, "x"), await Z.post("/react", { id: m.id, emoji: "👍", on: true }), await Z.post("/dm", { uid: leo.id })]) assert.equal(r.status, 404);
  const r = await w.fetch(new Request("https://coder.test/api/coder/messages/" + t.id + "/live", { headers: { upgrade: "websocket", "sec-websocket-protocol": "gf-messages, t123" } })); assert.equal(r.status, 403);
  assert.equal((await w.fetch(new Request("https://coder.test/api/coder/messages/" + t.id + "/start"))).status, 401);
});
run("PRIVATE MEANS PRIVATE: the team's Owner, asking the server directly, gets the same answer as for a chat that does not exist", async (w) => {
  const { t, A, L, I, ana, leo, mia } = await shop(w), d = await L.dm(mia), g = await L.group("Surprise for Ana", mia), a = await A.line();
  const m = (await L.say(d, "She must not know")).d.m, m2 = (await I.say(g, "Cake at four")).d.m, f = (await L.file(g, "cake.png", PNG)).d.file; await L.say(g, "", { files: [f.id] });
  const asks = (chat, msg, file) => [["get", "/chat?id=" + chat], ["get", "/chat?id=" + chat + "&around=" + msg], ["get", "/files/" + file], ["get", "/pic/" + chat], ["post", "/send", { chat, text: "hi", nonce: "12345678" }], ["post", "/send", { chat: "ALL", text: "hi", nonce: "12345679", reply: msg }], ["post", "/edit", { id: msg, text: "x", ver: 1 }], ["post", "/delete", { id: msg }], ["post", "/react", { id: msg, emoji: "👍", on: true }], ["post", "/read", { chat, n: 9 }], ["post", "/set", { chat, name: "x", ver: 1 }], ["post", "/add", { chat, people: [ana.id] }], ["post", "/out", { chat, uid: mia.id }], ["post", "/own", { chat, notify: "all" }], ["post", "/halt", { id: msg }], ["post", "/unshare", { id: msg }], ["post", "/share", { chat, what: "chat-1", nonce: "12345680" }]];
  const all = await A.all();
  for (const [chat, msg, file] of [[d, m.id, f.id], [g, m2.id, f.id]]) for (const [i, [how, path, body]] of asks(chat, msg, file).entries()) {
    const none = asks("c0000", "m0000", "f0000")[i], real = await A[how](path, body && body.chat === "ALL" ? { ...body, chat: all } : body), made = await A[how](none[1], none[2] && none[2].chat === "ALL" ? { ...none[2], chat: all } : none[2]);
    assert.ok(real.status >= 400, path); assert.deepEqual(real, made, path);
  }
  const seen = JSON.stringify([await A.start(), (await A.get("/changes?since=1")).d, (await A.get("/find?q=cake")).d, (await A.get("/find?q=she")).d, (await A.get("/export")).d, a.got, (await ana.get("/team/" + t.id)).d, (await ana.get("/team/" + t.id + "/person?uid=" + leo.id)).d]);
  for (const x of ["must not know", "Cake", "cake", "Surprise", d, g]) assert.ok(!seen.includes(x), x);
});
run("a group is for the people in it: who comes later sees nothing from before, who goes sees nothing at all", async (w) => {
  const { A, L, I, ana, leo, mia } = await shop(w), g = await A.group("Website", leo), old = (await L.say(g, "before Mia")).d.m;
  assert.equal((await I.get("/chat?id=" + g)).status, 404);
  assert.equal((await A.post("/add", { chat: g, people: [mia.id] })).status, 200);
  await L.say(g, "about that", { reply: old.id });
  const seen = await I.msgs(g); assert.deepEqual(words(seen), ["about that"]); assert.deepEqual(seen.at(-1).reply, { id: "", uid: "", text: "", gone: "early" });
  assert.ok(!JSON.stringify([seen, (await I.get("/find?q=before")).d, (await I.get("/changes?since=1")).d]).includes("before Mia"));
  assert.equal((await I.post("/react", { id: old.id, emoji: "👍", on: true })).status, 404);
  assert.equal((await I.post("/out", { chat: g, uid: leo.id })).status, 403, "only its maker or the team's owner");
  const i = await I.line(); assert.equal((await A.post("/out", { chat: g, uid: mia.id })).status, 200);
  const n = i.got.length; await A.say(g, "without Mia"); assert.equal(i.got.length, n); assert.equal((await I.get("/chat?id=" + g)).status, 404); assert.ok(!i.of("lists").at(-1).chats.some((c) => c.id === g));
  // The last one out takes it along.
  await L.post("/out", { chat: g, uid: leo.id }); await A.post("/out", { chat: g, uid: ana.id });
  assert.equal(w.room({ id: (await A.start(), [...w.env.TEAM_ROOM.all.keys()][0]) }).it.one("SELECT count(*) AS k FROM msgs WHERE chat = ?", g).k, 0);
  assert.equal((await A.post("/out", { chat: await A.all(), uid: ana.id })).status, 403, "nobody leaves Everyone");
});
run("removed from the team: shut out at once, with an old sign-in, an old ticket and an open line; what they wrote stays under their name", async (w) => {
  const { t, A, L, ana, leo } = await shop(w), all = await A.all(), d = await L.dm(ana); await L.say(all, "I was here"); await L.say(d, "to Ana");
  const line = await L.line(), ticket = (await L.post("/ticket")).d.ticket;
  assert.equal((await ana.post("/team/" + t.id + "/remove", { uid: leo.id })).status, 200);
  assert.equal(line.open, false); assert.equal(line.code, 4403);
  for (const [how, path, body] of [["get", "/start"], ["get", "/chat?id=" + all], ["post", "/send", { chat: all, text: "still me", nonce: "12345678" }]]) assert.equal((await L[how](path, body)).status, 403);
  assert.equal((await w.fetch(new Request("https://coder.test/api/coder/messages/" + t.id + "/live", { headers: { upgrade: "websocket", "sec-websocket-protocol": "gf-messages, " + ticket } }))).status, 403);
  const s = await A.start(), was = s.people.find((p) => p.uid === leo.id); assert.equal(was.name, "leo"); assert.equal(was.in, false);
  assert.deepEqual(words(await A.msgs(all)), ["I was here"]);
  assert.equal((await A.say(d, "are you there?")).d.error, "They are not in this team any more.");
  // Back again: Everyone and the two of them, as they were.
  await w.join(t, ana, leo); assert.deepEqual((await L.start()).chats.map((c) => c.kind).sort(), ["all", "dm"]);
});
run("an account deleted: “Former member”, and what they shared is taken back; a deleted team keeps its messages 14 days, then nothing is left", async (w) => {
  const { t, A, L, I, ana, leo } = await shop(w), all = await A.all(), base = "coder/teamroom-" + t.id + "/";
  const place = w.env.TEAM.of(t.id).people[leo.id].place; await w.bucket.put("coder/" + place + "/chat-9/meta.json", JSON.stringify({ id: "chat-9", title: "Prices", status: "idle" })); await w.bucket.put("coder/" + place + "/chat-9/events.json", JSON.stringify([{ type: "user", text: "hi" }]));
  await L.say(all, "hello"); const f = (await L.file(all, "a.png", PNG)).d.file; await L.say(all, "", { files: [f.id] });
  const s = (await L.post("/share", { chat: all, what: "chat-9", nonce: "share-0001" })).d.m; assert.equal((await A.get("/shared/" + s.share.id)).d.title, "Prices");
  const r = await leo.post("/account/delete", { confirm: "DELETE" }); assert.equal(r.status, 200, JSON.stringify(r.d));
  const now = await A.start(); assert.equal(now.people.find((p) => p.uid === leo.id).name, "Former member");
  assert.equal((await A.msgs(all)).find((m) => m.share).share.off, true); assert.equal((await A.get("/shared/" + s.share.id)).status, 404); assert.equal(w.bucket.keys(base + "shares/").length, 0);
  assert.ok(!JSON.stringify([now, await A.msgs(all)]).includes("leo@"));
  await w.join(t, ana, w.as("tom"));
  const line = await I.line(); await ana.post("/team/" + t.id + "/delete", { confirm: "Sunny Shop" }); 
  assert.ok(w.env.TEAM.of(t.id).deleted > 0, "deleted"); assert.equal(line.open, false); assert.equal((await A.get("/start")).status, 403);
  await w.pass(t, 13 * DAY); assert.equal(w.bucket.keys(base).length, 1); assert.ok(!w.room(t).wiped);
  await w.pass(t, 2 * DAY); assert.equal(w.bucket.keys(base).length, 0); assert.equal(w.room(t).wiped, true); assert.equal(w.room(t).it.one("SELECT count(*) AS k FROM msgs").k, 0);
});
run("a deleted team brought back in time has all its messages", async (w) => {
  const { t, A, ana, leo } = await shop(w), g = await A.group("Website", leo); await A.say(g, "kept"); await ana.post("/team/" + t.id + "/delete", { confirm: "Sunny Shop" }); await w.pass(t, 5 * DAY);
  assert.equal((await ana.post("/team/" + t.id + "/undo")).status, 200); assert.deepEqual(words(await A.msgs(g)), ["kept"]); await w.pass(t, 20 * DAY); assert.deepEqual(words(await A.msgs(g)), ["kept"]);
});
run("edit and delete are for one's own; the second of two edits is told; a deleted one leaves no words, quotes or files", async (w) => {
  const { t, A, L, leo } = await shop(w), all = await A.all(), f = (await A.file(all, "plan.pdf", "%PDF-1")).d.file, m = (await A.say(all, "The first words", { files: [f.id] })).d.m;
  await L.say(all, "yes", { reply: m.id });
  assert.equal((await L.post("/edit", { id: m.id, text: "x", ver: 1 })).status, 403); assert.equal((await L.post("/delete", { id: m.id })).status, 403);
  const e = await A.post("/edit", { id: m.id, text: "Second", ver: m.ver }); assert.equal(e.d.m.text, "Second"); assert.ok(e.d.m.edited);
  const late = await A.post("/edit", { id: m.id, text: "Third", ver: m.ver }); assert.equal(late.status, 409); assert.equal(late.d.m.text, "Second");
  await A.post("/react", { id: m.id, emoji: "👍", on: true }); await A.post("/delete", { id: m.id });
  const l = await L.msgs(all); assert.deepEqual(l.map((x) => x.text), ["", "yes"]); assert.equal(l[1].reply.gone, "deleted");
  const raw = JSON.stringify([l, w.room(t).it.rows("SELECT * FROM msgs")]); for (const x of ["first words", "Second", "plan.pdf"]) assert.ok(!raw.includes(x), x);
  assert.equal((await A.get("/files/" + f.id)).status, 404); assert.equal(w.bucket.keys("coder/teamroom-").length, 0);
  assert.equal((await L.post("/react", { id: m.id, emoji: "👍", on: true })).status, 404);
  // A group named by two at once.
  const g = await A.group("One", leo), ver = (await A.start()).chats.find((c) => c.id === g).ver;
  assert.equal((await A.post("/set", { chat: g, name: "Two", ver })).d.chat.name, "Two"); const r = await L.post("/set", { chat: g, name: "Three", ver }); assert.equal(r.status, 409); assert.equal(r.d.chat.name, "Two");
});
run("what is written is kept as words: no size, name, file or reaction gets through that should not", async (w) => {
  const { A, L, leo } = await shop(w), all = await A.all();
  const x = (await A.say(all, "<img src=x onerror=alert(1)>\u202egnp.exe\u0000")).d.m.text; assert.equal(x, "<img src=x onerror=alert(1)>gnp.exe");
  assert.equal((await A.say(all, "a".repeat(8001))).status, 413); assert.equal((await A.say(all, "a".repeat(2e6))).status, 413); assert.equal((await A.say(all, "  \n ")).status, 400);
  for (const nonce of [undefined, "x", {}, "a".repeat(100)]) assert.equal((await A.say(all, "hi", { nonce })).status, 400);
  for (const emoji of ["<b>", "abc", "1", "", 5, "👍".repeat(30)]) assert.equal((await A.post("/react", { id: (await A.msgs(all))[0].id, emoji, on: true })).status, 400, String(emoji));
  const f = (await A.file(all, "../../etc/<script>alert(1)</script>.html", "<script>alert(1)</script>")).d.file; assert.equal(f.type, ""); assert.ok(!/[<>/]/.test(f.name), f.name);
  const tricky = (await A.file(all, "photo.png", "<svg onload=alert(1)>")).d.file; assert.equal(tricky.type, "", "a picture by its bytes, not its name");
  assert.equal((await A.say(all, "", { files: [f.id, tricky.id] })).status, 200);
  const res = await w.fetch(new Request("https://coder.test/api/coder/messages/" + (await A.p.get("/team")).d.teams[0].id + "/files/" + f.id, { headers: await heads(w, A.p) }));
  assert.equal(res.headers.get("content-type"), "application/octet-stream"); assert.match(res.headers.get("content-disposition"), /^attachment/); assert.equal(res.headers.get("x-content-type-options"), "nosniff"); assert.match(res.headers.get("content-security-policy"), /sandbox/);
  assert.equal((await L.say(all, "mine now", { files: [f.id] })).status, 409, "somebody else's file, or one already sent");
  assert.equal((await A.file(all, "big.bin", new Uint8Array(25 * 1024 * 1024 + 1))).status, 413); assert.equal((await A.file(all, "none.txt", "")).status, 400);
  assert.equal((await A.post("/group", { name: " ", people: [leo.id] })).status, 400); assert.equal((await A.post("/group", { name: "x", people: ["nobody"] })).status, 404);
  assert.equal((await A.post("/send", [])).status, 400); assert.equal((await A.post("/send", { chat: { a: 1 }, text: "x", nonce: "12345678" })).status, 404);
  // What only the server says of a message can't be sent in one.
  const m = (await A.post("/send", { chat: all, text: "x", nonce: "12345678", share: { id: "s1", title: "t" }, kind: "ai", uid: leo.id, extra: {} })).d.m; assert.equal(m.kind, "text"); assert.equal(m.share, undefined); assert.equal(m.uid, A.p.id);
});
const heads = async (w, p) => ({ authorization: "Bearer " + p.token, "x-coder-proof": await (await import("../src/coder-auth.mjs")).proofFor(w.env, "sid-" + p.name) });
run("a flood is stopped for the one who makes it, and nobody else", async (w) => {
  const { A, L } = await shop(w), all = await A.all(), got = [];
  for (let i = 0; i < 45; i++) got.push((await A.say(all, "x" + i)).status);
  assert.equal(got.filter((x) => x === 200).length, 40); assert.equal(got.at(-1), 429); assert.equal((await L.say(all, "me too")).status, 200);
  w.forward(61000); assert.equal((await A.say(all, "again")).status, 200);
  const line = await L.line(); await line.tell({ t: "typing", chat: all, junk: "x".repeat(600) }); assert.equal(line.open, false);
});
run("read, unread, typing and who is here", async (w) => {
  const { A, L, I, ana, leo } = await shop(w), d = await A.dm(leo), a = await A.line({ chat: d }), i = await I.line({ vis: false });
  const m = (await A.say(d, "hi")).d.m; assert.equal((await L.start()).chats.find((c) => c.id === d).unread, 1);
  const l = await L.line({ vis: true }); assert.deepEqual(a.of("here").at(-1), { t: "here", uid: leo.id, on: true });
  await l.tell({ t: "typing", chat: d }); assert.equal(a.of("typing").length, 1); assert.equal(i.of("typing").length, 0); await i.tell({ t: "typing", chat: d }); assert.equal(a.of("typing").length, 1, "not in that chat");
  await L.post("/read", { chat: d, n: 999999 }); assert.equal(a.of("read").at(-1).n, m.n); assert.equal(i.of("read").length, 0);
  assert.equal((await L.start()).chats.find((c) => c.id === d).unread, 0); assert.equal((await A.start()).chats.find((c) => c.id === d).seen[leo.id], m.n);
  l.leave(); assert.equal(a.of("here").at(-1).on, false); assert.equal((await A.start()).people.find((p) => p.uid === ana.id).here, true);
});
run("who is told: person to person, by name, a reply to them; never when it is off, in quiet hours, or with the page in front of them", async (w) => {
  const { t, A, L, I, leo, mia } = await shop(w), all = await A.all(), i = await I.line({ vis: false }), told = (x) => x.of("msg").at(-1).tell === true; let l = await L.line({ vis: false });
  await A.say(all, "lunch?"); assert.equal(told(l), false, "a group: only when it is about them");
  await A.say(all, "@Leo lunch?"); assert.equal(told(l), true); assert.equal(told(i), false);
  await A.say(all, "@everyone lunch"); assert.equal(told(i), true); await A.say(all, "mail leo@shop.test, `@leona`"); assert.equal(told(l), false);
  const m = (await L.say(all, "pizza")).d.m; await A.say(all, "ok", { reply: m.id }); assert.equal(told(l), true); assert.equal(told(i), false);
  await I.post("/own", { chat: all, notify: "all" }); await A.say(all, "news"); assert.equal(told(i), true); assert.equal(told(l), false);
  await L.post("/own", { chat: all, notify: "off" }); await A.say(all, "@leo now"); assert.equal(told(l), false);
  const d = await A.dm(leo); await A.say(d, "psst"); assert.equal(told(l), true);
  const at = new Date(w.clock()), hm = (min) => new Date(at.getTime() + min * 60000).toISOString().slice(11, 16);
  await L.post("/own", { quiet: { on: true, from: hm(-60), to: hm(60), tz: "UTC" } }); await A.say(d, "psst 2"); assert.equal(told(l), false);
  w.forward(2 * 3600000); l = await L.line({ vis: false }); await A.say(d, "psst 3"); assert.equal(told(l), true);
  // A push goes to a device only while no page of theirs is in front of them.
  const { b64u } = await import("../src/coder-push.mjs"), { changePush } = await import("../src/coder-push.mjs"), kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const sub = { endpoint: "https://fcm.googleapis.com/x", p256dh: b64u(new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey))), auth: b64u(new Uint8Array(16)) }, sent = [], had = globalThis.fetch;
  for (const uid of [mia.id, w.env.TEAM.of(t.id).people[mia.id].place]) await changePush(w.env, w.bucket, uid, (c) => ({ ...c, subs: [sub] }));
  globalThis.fetch = async (u, o) => (String(u).startsWith("https://fcm.") ? (sent.push(o), new Response("", { status: 201 })) : had(u, o));
  await A.say(all, "@mia one"); assert.equal(sent.length, 1, "each device once"); await (await I.line({ vis: false })).tell({ t: "at", vis: true, chat: "" }); await A.say(all, "@mia two"); assert.equal(sent.length, 1);
});
run("a team that is not paid for: everything can still be read and saved, nothing new is written", async (w) => {
  const { t, A, ana } = await shop(w), all = await A.all(); await A.say(all, "kept");
  await ana.post("/team/" + t.id + "/cancel"); w.forward(31 * DAY); w.stripe.renew(); await ana.get("/team/" + t.id + "?fresh=1");
  assert.equal((await A.say(all, "more")).status, 409); assert.deepEqual(words(await A.msgs(all)), ["kept"]);
  const x = (await A.get("/export")).d; assert.deepEqual(x.messages.map((m) => [m.from, m.text]), [["ana", "kept"]]); assert.equal(x.chats[0].name, "Everyone");
});
run("found by words, only in one's own chats; archived comes back with a new message", async (w) => {
  const { A, L, I, leo } = await shop(w), d = await A.dm(leo), all = await A.all(); await A.say(d, "The Blue sign"); await A.say(all, "a blue door"); await A.say(all, "100% sure_");
  assert.deepEqual((await L.get("/find?q=BLUE")).d.found.map((m) => m.text), ["a blue door", "The Blue sign"]); assert.deepEqual((await I.get("/find?q=blue")).d.found.map((m) => m.text), ["a blue door"]);
  assert.equal((await A.get("/find?q=" + encodeURIComponent("%_"))).d.found.length, 0); assert.equal((await A.get("/find?q=" + encodeURIComponent("0%"))).d.found.length, 1);
  await L.post("/own", { chat: d, archived: true }); assert.equal((await L.start()).chats.find((c) => c.id === d).archived, true); await A.say(d, "hey"); assert.equal((await L.start()).chats.find((c) => c.id === d).archived, false);
});

run("a way of signing in that no longer opens the team: its open line says nothing more, and there is no new one", async (w) => {
  const { t, A, L, ana, leo } = await shop(w), all = await A.all(), old = await L.line(), n = old.got.length;
  // A line carries nothing after ten minutes; the page asks for a new one.
  w.forward(10 * 60_000 + 1); await A.say(all, "after a while"); assert.equal(old.got.length, n); assert.equal(old.code, 4409);
  const line = await L.line(), mine = await A.line(); await A.say(all, "now"); assert.equal(line.of("msg").at(-1).m.text, "now");
  // The Owner changes how people sign in (the real address): every line is closed at once.
  const r = await ana.post("/team/" + t.id + "/security/mfa", { on: false }); assert.equal(r.status, 200, JSON.stringify(r.d)); assert.equal(line.code, 4409); assert.equal(mine.code, 4409);
  // Two steps for everybody: who came in without them gets nothing, by no address, old ticket or new.
  const ticket = (await L.post("/ticket")).d.ticket, k = w.env.TEAM.all.get(t.id).it.s; k.sec = { ...(k.sec || {}), mfa: { on: true, also: false } }; await renewLines(w.env, t.id);
  for (const [m, x, b] of [["post", "/ticket"], ["get", "/start"], ["get", "/changes?since=0"], ["get", "/chat?id=" + all], ["get", "/export"], ["post", "/send", { chat: all, text: "x", nonce: "12345678" }]]) { const a = await L[m](x, b); assert.equal(a.status, 403, x); assert.equal(a.d.place, "mfa"); }
  assert.equal((await w.fetch(new Request("https://coder.test/api/coder/messages/" + t.id + "/live", { headers: { upgrade: "websocket", "sec-websocket-protocol": "gf-messages, " + ticket } }))).status, 403);
});
