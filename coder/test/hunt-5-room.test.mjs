// Team messages, the room: what was found in the check of 2026-12-26, through the real Worker (Mates scripted: no AI call).
import { test } from "node:test";
import assert from "node:assert/strict";
import { talk } from "./messages-fakes.mjs";

const run = (name, fn, o) => test(name, async () => { const w = talk(o); try { await fn(w); } finally { w.end(); } });
async function shop(w) {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana), al = await w.join(t, ana, leo); await w.join(t, ana, mia);
  await leo.post("/team/" + t.id + "/agree", { ver: (await leo.get("/team")).d.teams[0].askVer });
  return { t, al, ana, leo, mia, A: w.at(ana, t), L: w.at(leo, t), I: w.at(mia, t) };
}
const ROSA = "gloopy-chat-aaaaaaaaaaa1", ai = async (x, chat) => (await x.msgs(chat)).find((m) => m.kind === "ai");

run("two people open the same new chat before either writes: it stays open for both", async (w) => {
  const { A, L, I, ana, leo } = await shop(w), d = await A.dm(leo); assert.equal(await L.dm(ana), d);
  for (const x of [A, L]) assert.ok((await x.start()).chats.some((c) => c.id === d));
  assert.equal(await A.dm(leo), d); assert.ok((await L.start()).chats.some((c) => c.id === d)); assert.ok(!(await I.start()).chats.some((c) => c.id === d));
});
run("a Mate at work for somebody who leaves the group, or is taken out of the team: it never says “working” for good", async (w) => {
  const { t, al, A, L, ana, leo } = await shop(w), g = await A.group("Orders", leo), all = await A.all(); await w.ai.mate(al.place, ROSA, "Rosa");
  await L.say(g, "@Rosa look"); await w.pass(t, 1000); assert.equal((await ai(A, g)).ai.state, "working");
  assert.equal((await L.post("/out", { chat: g, uid: leo.id })).status, 200); await w.pass(t, 6000);
  assert.equal((await ai(A, g)).ai.state, "failed"); await w.ai.turn(al.place, ROSA, "done", "x");
  await L.say(all, "@Rosa again"); await w.pass(t, 1000); assert.equal((await ai(A, all)).ai.state, "working");
  assert.equal((await ana.post("/team/" + t.id + "/remove", { uid: leo.id })).status, 200); await w.pass(t, 6000);
  assert.equal((await ai(A, all)).ai.state, "failed"); assert.equal(w.room(t).it.rows("SELECT * FROM jobs").length, 0);
});
run("whoever made a group is taken out of the team: somebody in it can look after it", async (w) => {
  const { t, L, I, ana, leo, mia } = await shop(w), tom = w.as("tom"); await w.join(t, ana, tom);
  const g = await L.group("Website", mia, tom); assert.equal((await I.post("/out", { chat: g, uid: tom.id })).status, 403);
  await ana.post("/team/" + t.id + "/remove", { uid: leo.id }); assert.equal((await I.start()).chats.find((c) => c.id === g).by, mia.id);
  assert.equal((await I.post("/out", { chat: g, uid: tom.id })).status, 200);
});
run("a message edited: the ones that quote it say the new words, on an open page and for one that comes back", async (w) => {
  const { A, L } = await shop(w), all = await A.all(), m = (await A.say(all, "at noon")).d.m, q = (await L.say(all, "ok", { reply: m.id })).d.m, l = await L.line(), rev = (await L.start()).rev;
  await A.post("/edit", { id: m.id, text: "at two", ver: m.ver });
  assert.equal((l.of("msg").filter((x) => x.m.id === q.id).at(-1) || { m: { reply: {} } }).m.reply.text, "at two");
  const back = (await L.get("/changes?since=" + rev)).d.msgs.find((x) => x.id === q.id); assert.equal(back && back.reply.text, "at two"); assert.equal(back.edited, undefined);
});
run("a Mate that was picked, while the list of Mates can’t be had: the message is not sent without asking the Mate", async (w) => {
  const { al, L } = await shop(w), all = await L.all(), b = { mates: [ROSA], nonce: "wait-for-it" }, had = w.bucket.list; await w.ai.mate(al.place, ROSA, "Rosa");
  w.bucket.list = async (o) => { if (String(o.prefix).startsWith("coder/" + al.place + "/gloopy-")) throw new Error("storage"); return had.call(w.bucket, o); };
  const r = await L.say(all, "@Rosa look", b); assert.equal(r.status, 503); assert.equal((await L.msgs(all)).length, 0); assert.equal((await L.say(all, "@leo hi")).status, 200, "a name that is no Mate’s goes");
  w.bucket.list = had; assert.equal((await L.say(all, "@Rosa look", b)).d.ais.length, 1);
});
run("a long line of replies goes to a Mate within what its chat takes, the nearest first, and says what is not there", async (w) => {
  const { t, al, A, L } = await shop(w), all = await A.all(); await w.ai.mate(al.place, ROSA, "Rosa"); let to = "";
  for (let i = 0; i < 6; i++) to = (await A.say(all, "part" + i + " " + (i % 2 ? "x".repeat(7990) : "[[".repeat(3990)), to ? { reply: to } : {})).d.m.id;
  await L.say(all, "@Rosa sum it up", { reply: to }); await w.pass(t, 1000);
  const text = w.ai.asked.find((x) => /\/message$/.test(x.path)).b.text; assert.ok(text.length <= 20000, text.length + " characters"); assert.match(text, /^sum it up\n/); assert.match(text, /ana: part5 /); assert.ok(!text.includes("part0")); assert.match(text, /left out/); assert.match(text, /\[\[end of team messages\]\]$/);
});
run("five of one’s Mates in a message: three are asked, and the writer is told of the others", async (w) => {
  const { al, L } = await shop(w), all = await L.all(), n = ["Rosa", "Inbox", "Pip", "Zed", "Max"]; for (const [i, x] of n.entries()) await w.ai.mate(al.place, "gloopy-chat-aaaaaaaaaaa" + i, x);
  const r = await L.say(all, n.map((x) => "@" + x).join(" ") + " look"), asked = r.d.ais.map((x) => x.ai.name); assert.equal(asked.length, 3);
  assert.deepEqual((r.d.quiet || []).map((q) => [q.why, q.name]).sort(), n.filter((x) => !asked.includes(x)).map((x) => ["many", x]).sort());
});
run("everyone’s name in code, or as the start of a longer word, tells nobody", async (w) => {
  const { A, L } = await shop(w), all = await A.all(), l = await L.line({ vis: false }), told = () => l.of("msg").at(-1).tell === true; await L.post("/own", { chat: all, notify: "me" }); // (a group tells of all at first)
  for (const [x, is] of [["use `@everyone` there", false], ["```\n@everyone\n```", false], ["@allé", false], ["@everyone hi", true], ["(@all)", true]]) { await A.say(all, x); assert.equal(told(), is, x); }
});
run("a message in the phone apps too: once for each phone, and a phone that is gone is forgotten", async (w) => {
  const { pushTo } = await import("../src/messages-notify.mjs"), { changePush, readPush } = await import("../src/coder-push.mjs"), { mia } = await shop(w), sent = [];
  const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign"]), pem = "-----BEGIN PRIVATE KEY-----\n" + Buffer.from(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).toString("base64") + "\n-----END PRIVATE KEY-----";
  const env = { ...w.env, FCM_SERVICE_ACCOUNT: JSON.stringify({ project_id: "p", client_email: "a@b.c", private_key: pem }) }, sub = (n) => ({ endpoint: "android:" + n.repeat(80), native: "android", token: n.repeat(80) });
  for (const uid of [mia.id, "place-of-mia"]) await changePush(env, w.bucket, uid, (c) => ({ ...c, subs: [sub("a"), sub("b")] }));
  const fetchFn = async (u, o) => { if (/oauth2|token$/.test(String(u))) return Response.json({ access_token: "t", expires_in: 3600 }); const m = JSON.parse(o.body).message; sent.push(m); return m.token[0] === "b" ? Response.json({ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }, { status: 404 }) : Response.json({ name: "x" }); };
  await pushTo(env, [{ uid: mia.id, place: "place-of-mia" }], { title: "Ana", body: "hello", tag: "messages-c", url: "/messages?team=1&c=2" }, { fetchFn });
  assert.equal(sent.filter((m) => m.token[0] === "a").length, 1); assert.match(JSON.stringify(sent[0]), /hello/); assert.match(JSON.stringify(sent[0]), /messages\?team=1/);
  assert.deepEqual((await readPush(env, w.bucket, mia.id)).subs.map((s) => s.token[0]), ["a"]);
});
run("the number of unread comes with each message: a Mate’s answer counts once, a deleted message no longer", async (w) => {
  const { t, al, A, L } = await shop(w), all = await A.all(); await w.ai.mate(al.place, ROSA, "Rosa"); const a = await A.line(), n = () => a.of("msg").at(-1).unread;
  await L.say(all, "@Rosa look"); assert.equal(n(), 2); await w.pass(t, 1000); await w.ai.turn(al.place, ROSA, "done", "Here"); await w.pass(t, 6000); assert.equal(n(), 2);
  const m = (await L.say(all, "oops")).d.m; assert.equal(n(), 3); await L.post("/delete", { id: m.id }); assert.equal(n(), 2);
});
run("a shared chat too long for a copy says that its start is not there", async (w) => {
  const { al, A, L } = await shop(w), all = await L.all(), big = "coder/" + al.place + "/chat-9/";
  const put = async (n) => { await w.bucket.put(big + "meta.json", JSON.stringify({ id: "chat-9", title: "Long", status: "idle" })); await w.bucket.put(big + "events.json", JSON.stringify(Array.from({ length: n }, (_, i) => ({ type: "user", text: i + " " + "x".repeat(15000) })))); };
  const look = async (nonce) => (await A.get("/shared/" + (await L.post("/share", { chat: all, what: "chat-9", nonce })).d.m.share.id)).d;
  await put(3); assert.equal((await look("share-0001")).cut, undefined); await put(300); const d = await look("share-0002"); assert.equal(d.cut, true); assert.match(d.events.at(-1).text, /^299 /);
});
