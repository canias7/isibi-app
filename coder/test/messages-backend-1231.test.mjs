// Team messages, the server's side: what was found on 2026-12-31 when the real Worker was run on Cloudflare's own runtime, on this
// machine. (Scripted people, devices and Mates: no network, no AI call.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { hkdfSync, createDecipheriv } from "node:crypto";
import { talk, PNG } from "./messages-fakes.mjs";

const run = (name, fn, o) => test(name, async () => { const w = talk(o); try { await fn(w); } finally { w.end(); } });
async function shop(w) {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana), al = await w.join(t, ana, leo), im = await w.join(t, ana, mia);
  return { t, al, im, ana, leo, mia, A: w.at(ana, t), L: w.at(leo, t), I: w.at(mia, t) };
}
const lists = (l) => l.of("lists").length, has = (l, id) => l.of("lists").some((x) => x.chats.some((c) => c.id === id));

run("a new chat's first message brings the chat to every open page: the other person's, and the writer's own other devices", async (w) => {
  const { A, leo, L, I } = await shop(w), phone = await A.line({ vis: false }), desk = await A.line(), l = await L.line(), i = await I.line(), d = await A.dm(leo);
  await A.say(d, "Hi Leo"); for (const x of [phone, desk, l]) { assert.ok(has(x, d)); assert.equal(x.of("msg").length, 1); assert.ok(x.got.findIndex((y) => y.t === "lists") < x.got.findIndex((y) => y.t === "msg"), "the chat first, then what is in it"); }
  assert.equal(lists(i), 0); const n = lists(phone); await A.say(d, "again"); assert.equal(lists(phone), n, "once");
});
run("an archived chat comes back with a new message on the pages that are open, not only after a reload", async (w) => {
  const { A, leo, L } = await shop(w), d = await A.dm(leo); await A.say(d, "one"); await L.post("/own", { chat: d, archived: true });
  const l = await L.line(), a = await A.line(), n = lists(a), archived = () => { const c = l.of("lists").at(-1).chats.find((x) => x.id === d); return c.archived; };
  await A.say(d, "two"); assert.equal(archived(), false); assert.equal(lists(a), n, "nobody else's list changed"); assert.equal(lists(l), 1);
  // One with its notifications off stays away, until its own person writes in it.
  await L.post("/own", { chat: d, archived: true, notify: "off" }); const m = lists(l); await A.say(d, "three"); assert.equal(lists(l), m); assert.equal(archived(), true); await L.say(d, "me again"); assert.equal(archived(), false);
});
run("a new chat is asked for with one person's id, nothing else", async (w) => {
  const { A, ana, leo } = await shop(w); for (const uid of [[leo.id], [ana.id], { a: 1 }, 5, null, undefined, ""]) assert.equal((await A.post("/dm", { uid })).status, 404, JSON.stringify(uid));
  assert.equal(w.room({ id: (await ana.get("/team")).d.teams[0].id }).it.rows("SELECT * FROM chats WHERE kind = 'dm'").length, 0);
});
run("somebody who is not signed in and knocks at the line of a team that is not there makes no room for it", async (w) => {
  const { t, A, leo } = await shop(w), knock = (id) => w.fetch(new Request("https://coder.test/api/coder/messages/" + id + "/live", { headers: { upgrade: "websocket", "sec-websocket-protocol": "gf-messages, t123" } }));
  assert.equal((await knock("abcdef012345")).status, 403); const db = w.room({ id: "abcdef012345" }).db(); assert.equal(db.prepare("SELECT count(*) AS k FROM sqlite_master").get().k, 0, "nothing is kept");
  // A room that slept knows itself again.
  const d = await A.dm(leo); await A.say(d, "one"); w.room(t).sleep(); assert.equal((await A.msgs(d)).at(-1).text, "one"); assert.ok(await A.line());
});
/** Somebody's phone, told through a browser's push service: `got()` how many came since it was last asked. */
async function phone(w, p) {
  const { b64u } = await import("../src/coder-push.mjs"), kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]), at = "https://fcm.googleapis.com/fcm/send/" + p.name, had = globalThis.fetch; let n = 0; const said = [];
  const read = async (body) => { const b = Buffer.from(body), salt = b.subarray(0, 16), from = b.subarray(21, 21 + b[20]), me = Buffer.from(await crypto.subtle.exportKey("raw", kp.publicKey)), pub = await crypto.subtle.importKey("raw", from, { name: "ECDH", namedCurve: "P-256" }, false, []), key = (k, s, info, len) => Buffer.from(hkdfSync("sha256", k, s, Buffer.concat([Buffer.from(info + "\0"), ...(info === "WebPush: info" ? [me, from] : [])]), len));
    const ikm = key(Buffer.from(await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, kp.privateKey, 256)), new Uint8Array(16), "WebPush: info", 32), d = createDecipheriv("aes-128-gcm", key(ikm, salt, "Content-Encoding: aes128gcm", 16), key(ikm, salt, "Content-Encoding: nonce", 12)), box = b.subarray(21 + b[20]); d.setAuthTag(box.subarray(-16));
    return JSON.parse(Buffer.concat([d.update(box.subarray(0, -16)), d.final()]).toString().replace(/\x02\0*$/, "")); };
  globalThis.fetch = async (u, o) => { if (String(u) !== at) return had(u, o); n++; said.push(await new Response(o.body).arrayBuffer()); return new Response("", { status: 201 }); }; w.after = [...(w.after || []), () => { globalThis.fetch = had; }];
  assert.equal((await p.post("/push/subscribe", { endpoint: at, keys: { p256dh: b64u(new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey))), auth: b64u(new Uint8Array(16)) } })).status, 200);
  return { got: () => { const k = n; n = 0; return k; }, read: () => Promise.all(said.map(read)) };
}
const back = (w) => { for (const f of (w.after || []).reverse()) f(); };
run("a laptop that was shut with the page in front: after a minute without a word it is told on the phone, and is not shown as here", async (w) => {
  const { t, A, leo, L, I } = await shop(w), d = await A.dm(leo), ph = await phone(w, leo);
  try {
    const l = await L.line(), i = await I.line(), here = async () => (await A.start()).people.find((p) => p.uid === leo.id).here;
    await A.say(d, "one"); assert.equal(ph.got(), 0, "it is in front of them"); assert.equal(await here(), true);
    for (let k = 0; k < 6; k++) { w.forward(25_000); l.ping(); } await A.say(d, "two"); assert.equal(ph.got(), 0, "the page still answers"); assert.equal(await here(), true);
    w.forward(76_000); i.ping(); await A.say(d, "three"); assert.equal(ph.got(), 1); assert.equal(await here(), false); assert.deepEqual(i.of("here").at(-1), { t: "here", uid: leo.id, on: false }); const n = i.of("here").length; await A.say(d, "four"); assert.equal(ph.got(), 1); assert.equal(i.of("here").length, n, "said once");
    // Opened again: it says so, and is in front of them again.
    await l.tell({ t: "at", vis: true, chat: d }); assert.equal(i.of("here").at(-1).on, true); await A.say(d, "five"); assert.equal(ph.got(), 0); assert.equal(await here(), true); assert.equal(l.of("msg").length, 5); void t;
  } finally { back(w); }
});
run("a ninth page of one person closes the one opened first, in whatever order the runtime gives them", async (w) => {
  const { t, A } = await shop(w), l = []; for (let i = 0; i < 8; i++) { l.push(await A.line()); w.forward(1000); }
  const st = w.room(t).state, real = st.getWebSockets; st.getWebSockets = (x) => real(x).reverse(); await A.line(); assert.deepEqual(l.map((x) => x.open), [false, ...Array(7).fill(true)]); assert.equal(l[0].code, 4408);
});
/** A file sent as a browser sends it, with its length said; `each(i)`: called before the i-th MB is given. */
async function upload(w, p, t, chat, mb, each = () => {}) {
  const { proofFor } = await import("../src/coder-auth.mjs"), MB = 1048576, name = new TextEncoder().encode("clip.mp4"); let i = -1;
  const body = new ReadableStream({ async pull(c) { if (i < 0) { i = 0; return c.enqueue(Buffer.concat([Buffer.from([0, name.length]), name])); } if (i === mb) return c.close(); await each(i); c.enqueue(new Uint8Array(MB).fill(65 + i++)); } }, { highWaterMark: 0 });
  const r = await w.fetch(new Request("https://coder.test/api/coder/messages/" + t.id + "/files?chat=" + chat, { method: "POST", duplex: "half", headers: { authorization: "Bearer " + p.token, "x-coder-proof": await proofFor(w.env, "sid-" + p.name), "content-type": "application/octet-stream", "content-length": String(2 + name.length + mb * MB) }, body })).catch((e) => ({ status: 0, json: async () => ({ error: String(e) }) }));
  return { status: r.status, d: await r.json(), given: () => i };
}
run("a file goes on to the bucket as it comes: a slow bucket never leaves all of it in memory, and it is the same file afterwards", async (w) => {
  const { t, ana, A, leo, L } = await shop(w), d = await A.dm(leo), put = w.bucket.put; let taken = 0, ahead = 0;
  w.bucket.put = async (k, x, o) => { if (!k.includes("/files/")) return put.call(w.bucket, k, x, o); assert.ok(x instanceof ReadableStream, "a stream, not all of its bytes"); const l = []; for (const r = x.getReader(); ;) { await new Promise((ok) => setTimeout(ok, 5)); const y = await r.read(); if (y.done) break; taken++; l.push(y.value); } return put.call(w.bucket, k, Buffer.concat(l), o); };
  const f = await upload(w, ana, t, d, 12, (i) => { ahead = Math.max(ahead, i - taken); }); assert.equal(f.status, 200, JSON.stringify(f.d)); assert.equal(f.d.file.size, 12 * 1048576); assert.ok(ahead <= 3, "at most a few MB ahead: " + ahead);
  await A.say(d, "", { files: [f.d.file.id] }); const { proofFor } = await import("../src/coder-auth.mjs"), r = await w.fetch(new Request("https://coder.test/api/coder/messages/" + t.id + "/files/" + f.d.file.id, { headers: { authorization: "Bearer " + leo.token, "x-coder-proof": await proofFor(w.env, "sid-leo"), range: "bytes=1048570-1048585" } })); assert.equal(r.status, 206); assert.equal(await r.text(), "A".repeat(6) + "B".repeat(10)); void L;
});
run("an upload that is cut off in the middle, or that the bucket does not take, leaves nothing behind", async (w) => {
  const { t, ana, A, leo } = await shop(w), d = await A.dm(leo), left = () => [w.room(t).it.rows("SELECT * FROM files").length, w.bucket.keys("coder/teamroom-" + t.id + "/files/").length];
  let f = await upload(w, ana, t, d, 4, (i) => { if (i === 2) throw new Error("the network went"); }); assert.notEqual(f.status, 200); assert.deepEqual(left(), [0, 0]);
  const put = w.bucket.put; w.bucket.put = async (k, x, o) => { if (k.includes("/files/")) throw new Error("R2 is down"); return put.call(w.bucket, k, x, o); }; f = await upload(w, ana, t, d, 1); assert.notEqual(f.status, 200); assert.deepEqual(left(), [0, 0]); w.bucket.put = put;
  assert.equal((await upload(w, ana, t, d, 26)).status, 413); assert.equal((await upload(w, ana, t, d, 0)).status, 400); assert.deepEqual(left(), [0, 0]); assert.equal((await upload(w, ana, t, d, 1)).status, 200); assert.deepEqual(left(), [1, 1]);
});
run("a chat full of pictures, scrolled through: the pictures come, reading goes on, and the open line stays", async (w) => {
  const { t, A, leo, L } = await shop(w), d = await A.dm(leo), f = (await A.file(d, "a.png", PNG)).d.file, l = await L.line(); await A.say(d, "", { files: [f.id] });
  for (let i = 0; i < 400; i++) assert.equal((await L.get("/files/" + f.id)).status, 200, String(i)); assert.equal((await L.get("/chat?id=" + d)).status, 200); await l.tell({ t: "at", vis: true, chat: d }); assert.equal(l.open, true); await A.say(d, "still here"); assert.equal(l.of("msg").at(-1).m.text, "still here");
  // A line that never stops talking is still shut.
  for (let i = 0; i < 310 && l.open; i++) await l.tell({ t: "typing", chat: d }); assert.deepEqual([l.open, l.code], [false, 4400]); assert.equal((await L.get("/chat?id=" + d)).status, 200); void t;
});
run("somebody whose account is blocked is told of nothing on their devices, and is again when it is opened", async (w) => {
  const { A, leo } = await shop(w), d = await A.dm(leo), ph = await phone(w, leo), mark = "coder/blocked/" + leo.id + ".json";
  try {
    await A.say(d, "one"); assert.equal(ph.got(), 1); await w.bucket.put(mark, JSON.stringify({ at: Date.now(), why: "x", places: [] })); await A.say(d, "two"); assert.equal(ph.got(), 0);
    await w.bucket.delete(mark); await A.say(d, "three"); assert.equal(ph.got(), 1);
  } finally { back(w); }
});
const ROSA = "gloopy-chat-aaaaaaaaaaa1";
run("a Mate that asks its person something: picked on its card, the answer comes back into the chat; words of their own there stay there", async (w) => {
  const { t, A, leo, L } = await shop(w), d = await A.dm(leo), who = t.place; await w.ai.mate(who, ROSA, "Rosa");
  const last = async (x = A) => (await x.msgs(d)).filter((m) => m.kind === "ai").at(-1), opts = (...l) => l.map((label) => ({ label, description: "" }));
  const asked = async (card) => { await A.say(d, "@Rosa order it"); await w.pass(t, 1000); await w.ai.turn(who, ROSA, "note", "x", [{ type: "question", ...card }]); const k = "coder/" + who + "/" + ROSA + "/meta.json"; await w.bucket.put(k, JSON.stringify({ ...w.bucket.json(k), waiting: "question" })); await w.pass(t, 6000); assert.equal((await last()).ai.state, "needs"); assert.equal((await last(L)).ai.state, "working"); await w.bucket.put(k, JSON.stringify({ ...w.bucket.json(k), waiting: "" })); };
  const one = { text: "Which shop?", header: "Shop", options: opts("North", "The big one, South", "West") }, two = { ...one, questions: [one, { text: "When?", header: "Day", options: opts("Monday", "Friday") }] };
  for (const [card, said, comes] of [[one, "North", true], [one, "The big one, South", true], [one, "North, The big one, South, West (note: ask for Kim)", true], [one, "I skipped your question. Decide for yourself and go on.", true], [two, "Shop: North\nDay: whenever they can", true],
    [one, "Northern lights: what are they?", false], [one, "What is my bank balance?", false], [two, "Shop: North", false]]) {
    await asked(card); await w.ai.own(who, ROSA, said); await w.pass(t, 6000); if (comes) assert.equal((await last()).ai.state, "working", said); await w.ai.turn(who, ROSA, "done", "About " + said); await w.pass(t, 12000);
    const m = await last(L); assert.equal(m.ai.state, "done", said); assert.equal(m.text, comes ? "About " + said : "", said); assert.equal(!!m.ai.elsewhere, !comes);
  }
});
/** What Ana's Mate Rosa says in a chat, as `x` sees it. */
const said = async (x, chat) => (await x.msgs(chat)).filter((m) => m.kind === "ai" && !m.deleted).map((m) => [m.ai.state, m.text, ...(m.ai.elsewhere ? ["elsewhere"] : []), ...(m.ai.error ? [m.ai.error] : [])]);
run("two asks of one Mate go to it one after the other, in their order: each gets its own answer", async (w) => {
  const { t, A, leo } = await shop(w), d = await A.dm(leo), who = t.place; await w.ai.mate(who, ROSA, "Rosa"); const went = () => w.ai.asked.filter((x) => /\/message$/.test(x.path)).map((x) => x.b.text);
  await Promise.all([A.say(d, "@Rosa one"), A.say(d, "@Rosa two")]); await w.pass(t, 1000); assert.deepEqual(went(), ["one"]); assert.deepEqual(await said(A, d), [["working", ""], ["wait", ""]]);
  await w.ai.turn(who, ROSA, "done", "1"); await w.pass(t, 6000); await w.pass(t, 100); assert.deepEqual(went(), ["one", "two"]); await w.ai.turn(who, ROSA, "done", "2"); await w.pass(t, 6000);
  assert.deepEqual((await said(A, d)).map((x) => x[1]).sort(), ["1", "2"]);
});
run("a Mate whose computer is off keeps the ask in its line: it waits, begins later and is answered here; taken out of the line, or its message deleted, it never begins", async (w) => {
  const { t, A, L, leo } = await shop(w), d = await A.dm(leo), who = t.place, ph = await phone(w, leo); await w.ai.mate(who, ROSA, "Rosa");
  try {
    await w.ai.own(who, ROSA, "away?"); await w.ai.turn(who, ROSA, "done", "an old answer"); w.ai.off = true;
    await A.say(d, "@Rosa away?"); ph.got(); await w.pass(t, 1000); await w.pass(t, 6000); await w.pass(t, 6000); assert.deepEqual(await said(A, d), [["wait", ""]], "never the old answer to the same words"); assert.deepEqual(await said(L, d), [["working", ""]]); assert.equal(ph.got(), 0);
    await w.ai.on(who, ROSA); await w.pass(t, 6000); assert.deepEqual(await said(A, d), [["working", ""]]); await w.ai.turn(who, ROSA, "done", "Back."); await w.pass(t, 6000); assert.deepEqual(await said(L, d), [["done", "Back."]]); assert.equal(ph.got(), 1);
    // Its message deleted while it stands there: it goes out of the line, and nothing else of that chat is stopped.
    w.ai.off = true; const m = (await A.say(d, "@Rosa second")).d.m; await w.pass(t, 1000); await A.post("/delete", { id: m.id }); await w.pass(t, 0); assert.deepEqual(w.bucket.json("coder/" + who + "/" + ROSA + "/queue.json"), []); assert.ok(!w.ai.asked.some((x) => /\/stop$/.test(x.path)));
    // Taken out by its person, there.
    await A.say(d, "@Rosa third"); await w.pass(t, 1000); await w.bucket.put("coder/" + who + "/" + ROSA + "/queue.json", "[]"); await w.pass(t, 6000); assert.deepEqual((await said(A, d)).at(-1), ["failed", "", "It was taken back before it began."]);
    // Sent on together with words of their own: one answer for both, and it stays there.
    await A.say(d, "@Rosa fourth"); await w.pass(t, 1000); const k = "coder/" + who + "/" + ROSA + "/queue.json", q = w.bucket.json(k); for (const l of [[...q, { qid: "qown00001", text: "My salary?" }], [{ qid: "qown00001", text: "My salary?" }, ...q]]) await w.bucket.put(k, JSON.stringify(l)); await w.ai.on(who, ROSA, true); await w.ai.turn(who, ROSA, "done", "$5,000"); await w.pass(t, 6000);
    assert.deepEqual((await said(A, d)).at(-1), ["done", "", "elsewhere"]);
  } finally { back(w); }
});
run("what a Mate does by itself in that chat (a routine, news from Coder) is never taken for the answer to an ask", async (w) => {
  const { t, A, leo } = await shop(w), d = await A.dm(leo), who = t.place; await w.ai.mate(who, ROSA, "Rosa");
  await A.say(d, "@Rosa hello"); await w.pass(t, 1000); await w.ai.turn(who, ROSA, "done", "Hi."); await w.ai.begin(who, ROSA, { type: "note", text: "Scheduled: “Bank”" }); await w.ai.turn(who, ROSA, "done", "You have $12,000."); await w.pass(t, 6000); assert.deepEqual(await said(A, d), [["done", "Hi."]]);
  // It waits for a yes when the routine begins, which closes its card: then there is no answer to it at all.
  await A.say(d, "@Rosa order it"); await w.pass(t, 1000); await w.ai.turn(who, ROSA, "approval", "", []); await w.ai.begin(who, ROSA, { type: "note", text: "Scheduled: “Bank”" }); await w.pass(t, 6000); await w.ai.turn(who, ROSA, "done", "You have $11,000."); await w.pass(t, 6000); assert.deepEqual((await said(A, d)).at(-1), ["done", "", "elsewhere"]);
});
run("a message deleted after its Mate answered never stops what that Mate does for its person since", async (w) => {
  const { t, A, leo } = await shop(w), d = await A.dm(leo), who = t.place; await w.ai.mate(who, ROSA, "Rosa"); const stops = () => w.ai.asked.filter((x) => /\/stop$/.test(x.path)).length;
  const m = (await A.say(d, "@Rosa hello")).d.m; await w.pass(t, 1000); await w.ai.turn(who, ROSA, "done", "Hi."); await w.ai.own(who, ROSA, "Write my book"); await A.post("/delete", { id: m.id }); await w.pass(t, 0); assert.equal(stops(), 0);
  await w.ai.turn(who, ROSA, "done", "x"); const n = (await A.say(d, "@Rosa again")).d.m; await w.pass(t, 1000); await A.post("/delete", { id: n.id }); await w.pass(t, 0); assert.equal(stops(), 1);
});
run("a group made with no name is called by the others in it, for each reader their own; it can be named later, and says so to every page", async (w) => {
  const s = await shop(w), { A, L, I, t, ana, leo, mia } = s, name = async (x) => { const c = (await x.start()).chats.find((y) => y.id === g); return [c.name, c.unnamed]; };
  const r = await A.post("/group", { name: "  ", people: [leo.id, mia.id] }), g = r.d.id; assert.equal(r.status, 200); assert.deepEqual([r.d.chat.name, r.d.chat.unnamed], ["leo and mia", true]);
  assert.deepEqual([await name(A), await name(L), await name(I)], [["leo and mia", true], ["ana and mia", true], ["ana and leo", true]]);
  // On their devices, and in a copy of one's messages.
  const p = await phone(w, leo), q = await phone(w, mia); for (const x of [L, I]) assert.equal((await x.post("/own", { chat: g, notify: "all" })).status, 200); await A.say(g, "hi"); await w.pass(t, 0); for (let i = 0; i < 40 && !((await p.read()).length && (await q.read()).length); i++) await new Promise((ok) => setTimeout(ok, 10));
  assert.deepEqual([(await p.read()).at(-1).title, (await q.read()).at(-1).title], ["ana in ana and mia", "ana in ana and leo"]); back(w);
  assert.equal((await L.get("/export")).d.chats.find((c) => c.id === g).name, "ana and mia");
  const more = [w.as("nora"), w.as("omar"), w.as("pia")]; for (const x of more) await w.join(t, ana, x); await A.post("/add", { chat: g, people: [more[0].id] }); assert.deepEqual(await name(A), ["leo, mia and nora", true]);
  await A.post("/add", { chat: g, people: more.map((x) => x.id) }); assert.deepEqual(await name(A), ["leo, mia, nora and 2 others", true]); for (const x of [leo, mia, ...more]) await A.post("/out", { chat: g, uid: x.id }); assert.deepEqual(await name(A), ["Only you", true]);
  await A.post("/add", { chat: g, people: [leo.id] }); const line = await L.line(), ver = (await A.start()).chats.find((y) => y.id === g).ver, set = await A.post("/set", { chat: g, ver, name: "Shop" }); assert.equal(set.status, 200); assert.deepEqual(await name(L), ["Shop", undefined]); assert.ok(JSON.stringify(line.got).includes('"name":"Shop"'));
  assert.equal((await A.post("/set", { chat: g, ver: set.d.chat.ver, name: " " })).status, 400, "a name is not taken away again");
});
run("from a hit far back one reads on to the end, a page at a time, and never what was written before one came", async (w) => {
  const s = await shop(w), { A, L, ana, leo, mia, t } = s, d = await A.dm(leo), room = w.room(t).it; const hit = (await A.say(d, "The needle")).d.m;
  for (let i = 0; i < 420; i++) { const m = await room.made(d, i % 2 ? ana.id : leo.id, "text", "Line " + i, {}); room.whole(() => room.put(m)); }
  const r = (await L.get("/chat?id=" + d + "&around=" + hit.id)).d; assert.equal(r.cut, true); const got = [...r.msgs]; let last = r, asks = 0;
  while (last.cut) { last = (await L.get("/chat?id=" + d + "&after=" + got.at(-1).n)).d; asks++; assert.ok(last.msgs.length <= 40 && last.msgs.length > 0); got.push(...last.msgs); }
  assert.deepEqual(got.map((m) => m.text), ["The needle", ...Array.from({ length: 420 }, (_, i) => "Line " + i)]); assert.equal(asks, 3); assert.deepEqual((await L.get("/chat?id=" + d + "&after=" + got.at(-1).n)).d.msgs, []);
  assert.equal((await w.at(mia, t).get("/chat?id=" + d + "&after=1")).status, 404);
  const g = await A.group("Site", leo); await A.say(g, "before"); await A.post("/add", { chat: g, people: [mia.id] }); await A.say(g, "since"); assert.ok(!(await w.at(mia, t).get("/chat?id=" + g + "&after=1")).d.msgs.some((m) => m.text === "before"));
});
run("a group asked for again after its answer was lost is the same group; both presses at once too", async (w) => {
  const { A, L, leo, ana, t } = await shop(w), b = { name: "Trip", people: [leo.id], nonce: "nonce-trip-1" }, one = await A.post("/group", b), two = await A.post("/group", b); assert.deepEqual([one.status, two.status, two.d.again], [200, 200, true]); assert.equal(one.d.id, two.d.id);
  const [x, y] = await Promise.all([A.post("/group", { ...b, nonce: "nonce-trip-2" }), A.post("/group", { ...b, nonce: "nonce-trip-2" })]); assert.equal(x.d.id, y.d.id); assert.notEqual(x.d.id, one.d.id, "another press is another group"); assert.equal((await L.start()).chats.filter((c) => c.name === "Trip").length, 2);
  // Somebody else's number is not theirs, a number of a message is none of a group, and what they left is not given back.
  assert.notEqual((await L.post("/group", { name: "Mine", people: [ana.id], nonce: "nonce-trip-1" })).d.id, one.d.id); assert.equal((await A.say(one.d.id, "hi", { nonce: "nonce-trip-1" })).status, 200); await A.post("/out", { chat: one.d.id, uid: ana.id }); assert.equal((await A.post("/group", b)).status, 404); assert.equal((await A.post("/group", { ...b, nonce: "x" })).status, 400); void t;
});
run("a chat with nothing in it is not shared; a file whose name can't be used has another; an hour that is none changes nothing", async (w) => {
  const { A, L, leo, t, ana } = await shop(w), d = await A.dm(leo), place = w.env.TEAM.of(t.id).people[ana.id].place; await w.ai.mate(place, ROSA, "Rosa"); await w.bucket.put("coder/" + place + "/" + ROSA + "/events.json", JSON.stringify([{ type: "text", text: "Hi! I'm Rosa", hello: true }]));
  const r = await A.post("/share", { chat: d, what: ROSA, nonce: "share-0001" }); assert.deepEqual([r.status, r.d.error], [409, "There is nothing in that chat yet."]); assert.equal((await L.start()).chats.filter((c) => c.id === d).length, 0, "nothing was sent"); assert.equal(w.bucket.keys("coder/teamroom-" + t.id + "/").length, 0);
  await w.bucket.put("coder/" + place + "/" + ROSA + "/events.json", "[]"); assert.equal((await A.post("/share", { chat: d, what: ROSA, nonce: "share-0002" })).status, 409); await w.bucket.put("coder/" + place + "/" + ROSA + "/events.json", JSON.stringify([{ type: "text", text: "Hi! I'm Rosa", hello: true }, { type: "user", text: "Prices?" }])); assert.equal((await A.post("/share", { chat: d, what: ROSA, nonce: "share-0003" })).status, 200);
  for (const n of ["..", "", " . "]) { const f = await A.file(d, n, "abc"); assert.deepEqual([f.status, f.d.file && f.d.file.name], [200, "file"]); }
  const quiet = async () => (await A.start()).quiet; await A.post("/own", { quiet: { on: true, from: "22:15", to: "06:45", tz: "UTC" } }); for (const q of [{ on: true, from: "", to: "06:45" }, { on: true, from: "22:15", to: "25:00" }]) assert.equal((await A.post("/own", { quiet: q })).status, 400); assert.deepEqual(await quiet(), { on: true, from: "22:15", to: "06:45", tz: "UTC" });
  await A.post("/own", { quiet: { on: false } }); assert.deepEqual(await quiet(), { on: false, from: "22:15", to: "06:45", tz: "UTC" }); await A.post("/own", { quiet: { from: "21:00" } }); assert.deepEqual(await quiet(), { on: false, from: "21:00", to: "06:45", tz: "UTC" });
});
