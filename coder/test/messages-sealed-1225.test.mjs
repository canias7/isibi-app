// MESSAGES ARE KEPT SEALED (2026-12-25; src/messages-seal.mjs): nothing people write or put there stands readable in the room's database, in
// the bucket or in a log; what is moved, changed or cut in the storage is refused and said; without the key nothing is kept; and the order, the
// "never twice", searching, files and old plain messages work as before. The real Worker and room; the Mates are scripted: no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { talk, PNG } from "./messages-fakes.mjs";
import { M } from "../src/messages-config.mjs";
import { handleLegal } from "../src/coder-legal.mjs";

const run = (name, fn, o) => test(name, async () => { const w = talk(o); try { await fn(w); } finally { w.end(); } });
const ROSA = "gloopy-chat-aaaaaaaaaaa1", DAMAGED = /can’t be read/;
async function shop(w) {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana); await w.join(t, ana, leo); await w.join(t, ana, mia);
  const place = (p) => w.env.TEAM.of(t.id).people[p.id].place; await w.ai.mate(place(ana), ROSA, "Zebramate");
  const A = w.at(ana, t), room = () => w.room(t), dir = "coder/teamroom-" + t.id + "/";
  return { t, ana, leo, mia, place, A, L: w.at(leo, t), I: w.at(mia, t), room, dir, sql: (q, ...a) => room().db().prepare(q).run(...a), rows: (q, ...a) => room().db().prepare(q).all(...a) };
}
/** Everything the storage holds, as somebody looking in would see it: each table's rows, each open line's note, each file's key, bytes and labels. */
function storage(w, s) {
  const out = s.rows("SELECT name FROM sqlite_master WHERE type = 'table'").map((x) => x.name + JSON.stringify(s.rows("SELECT * FROM " + x.name))); assert.ok(out.length >= 7);
  for (const k of w.bucket.keys(s.dir)) { const x = w.bucket.m.get(k); out.push(k, Buffer.from(x.b).toString("latin1"), Buffer.from(x.b).toString("utf8"), JSON.stringify([x.custom, x.http])); }
  return [...out, JSON.stringify(s.room().socks.map((x) => x.att))].join("\n");
}
const clean = (all, words, when) => { for (const x of words) for (const y of [x, x.toLowerCase(), encodeURIComponent(x), Buffer.from(x).toString("base64").replace(/=+$/, "").slice(1, -2)]) assert.ok(!all.includes(y), when + ": “" + y + "” stands in the storage"); };
/** A call with its own headers, and the bytes that come back. */
const ask = async (w, p, path, headers = {}) => { const { proofFor } = await import("../src/coder-auth.mjs"), r = await w.fetch(new Request("https://coder.test/api/coder" + path, { headers: { authorization: "Bearer " + p.token, "x-coder-proof": await proofFor(w.env, "sid-" + p.name), ...headers } })); return { status: r.status, h: r.headers, b: await r.arrayBuffer().then((x) => new Uint8Array(x), (e) => e) }; };

run("NOTHING READABLE IS KEPT: after each thing people can do, no word, name, reaction or byte of it is in the database, the bucket or a log", async (w) => {
  const s = await shop(w), { A, L, ana, leo, t } = s, all = await A.all(), logs = [], had = console.log, seen = [], kept = (when, ...x) => { seen.push(...x); clean(storage(w, s), seen, when); };
  console.log = (...a) => logs.push(a.join(" "));
  try {
    await L.line(); const m = (await A.say(all, "Pelicanword is the PIN. See https://walrusfarm.example/offer")).d.m; kept("sent", "Pelicanword", "walrusfarm");
    await L.say(all, "Answering Ottersaid", { reply: m.id }); kept("a reply", "Ottersaid");
    await A.post("/edit", { id: m.id, ver: m.ver, text: "Pelicanword, now Flamingoed" }); kept("an edit", "Flamingoed");
    await L.post("/react", { id: m.id, emoji: "🦩", on: true }); kept("a reaction", "🦩");
    const g = await A.group("Badgerplans", leo); kept("a group", "Badgerplans"); const ver = (await A.start()).chats.find((c) => c.id === g).ver; await A.post("/set", { chat: g, ver, name: "Lemurproject" }); kept("its new name", "Lemurproject");
    const pic = Buffer.concat([PNG, Buffer.from("Geckopixels")]); assert.equal((await w.raw(ana, "/messages/" + t.id + "/pic?chat=" + g + "&ver=" + (ver + 1), pic, "Geckoname.png")).status, 200); kept("its picture", "Geckopixels", "Geckoname", "image/png");
    const f = (await A.file(g, "Heronlist.pdf", "%PDF-1 Ibiscontents")).d.file, img = (await A.file(g, "Jackalphoto.png", Buffer.concat([PNG, Buffer.from("Kiwipixels")]), "&w=9041&h=7043")).d.file; assert.equal(img.type, "image/png"); assert.equal(img.w, 9041);
    kept("files, before they are sent", "Heronlist", "Ibiscontents", "Jackalphoto", "Kiwipixels", "application/pdf");
    const q = (await L.say(g, "Look at Newtquestion")).d.m; await A.say(g, "@Zebramate what is Oryxprice?", { files: [f.id, img.id], reply: q.id }); kept("a Mate asked", "Zebramate", "Newtquestion", "Oryxprice");
    await w.pass(t, 1000); assert.match(w.ai.asked.find((x) => /\/message$/.test(x.path)).b.text, /what is Oryxprice[\s\S]*Newtquestion/, "the Mate has it as it was written"); kept("while it works");
    const place = s.place(ana), mates = w.bucket.keys("coder/" + place + "/").filter((k) => /files\//.test(k) && !/json$/.test(k)).map((k) => Buffer.from(w.bucket.m.get(k).b).toString()); assert.ok(mates.some((x) => x.includes("Ibiscontents")), "and the file, opened");
    await w.ai.turn(place, ROSA, "done", "Quokkaanswer: 12"); await w.pass(t, 6000); assert.equal((await L.msgs(g)).at(-1).text, "Quokkaanswer: 12"); kept("its answer", "Quokkaanswer");
    w.ai.refuse = { status: 400, body: { error: "Ravenerror" } }; await A.say(g, "@Zebramate again"); await w.pass(t, 1000); assert.equal((await A.msgs(g)).at(-1).ai.error, "Ravenerror"); kept("why it failed", "Ravenerror"); w.ai.refuse = null;
    await w.bucket.put("coder/" + place + "/chat-7/meta.json", JSON.stringify({ id: "chat-7", title: "Sharktitle", status: "idle" })); await w.bucket.put("coder/" + place + "/chat-7/events.json", JSON.stringify([{ type: "user", text: "Tapirshared" }]));
    const sh = (await A.post("/share", { chat: g, what: "chat-7", nonce: "share-0001", text: "Urchinwith" })).d.m; assert.equal((await L.get("/shared/" + sh.share.id)).d.events[0].text, "Tapirshared"); kept("a chat shared", "Sharktitle", "Tapirshared", "Urchinwith");
    const d = await L.dm(ana); await L.say(d, "Viperbetween us"); kept("person to person", "Viperbetween"); await A.find("Viperbetween"); await A.get("/export"); await A.post("/own", { chat: d, archived: true }); await A.post("/delete", { id: sh.id }); s.room().sleep(); await A.start(); kept("searched, saved, put away, deleted, asleep");
    // Everything is still there for those who may read it.
    assert.deepEqual((await L.msgs(all)).map((x) => [x.text, x.reacts ? Object.keys(x.reacts) : 0, x.reply ? x.reply.text : 0]), [["Pelicanword, now Flamingoed", ["🦩"], 0], ["Answering Ottersaid", 0, "Pelicanword, now Flamingoed"]]);
    assert.equal((await L.start()).chats.find((c) => c.id === g).name, "Lemurproject"); assert.deepEqual((await L.msgs(g)).find((x) => x.files).files.map((x) => [x.name, x.size]), [["Heronlist.pdf", 19], ["Jackalphoto.png", 22]]);
    const back = await ask(w, leo, "/messages/" + t.id + "/pic/" + g); assert.deepEqual(Buffer.from(back.b), pic); assert.equal(back.h.get("content-type"), "image/png");
    clean(logs.join("\n"), seen, "the log");
  } finally { console.log = had; }
});

run("what is moved, changed or cut in the storage does not open: it says so, is never empty, and never shows somebody else's words", async (w) => {
  const s = await shop(w), { A, L, t, leo } = s, all = await A.all(), d = await A.dm(leo), g = await A.group("One", leo), g2 = await A.group("Two", leo), say = async (c, x, more) => (await A.say(c, x, more)).d.m;
  const a = await say(all, "the salary is ninety"), b = await say(all, "lunch at noon"), p = await say(d, "between us two"), row = (id) => s.rows("SELECT * FROM msgs WHERE id = ?", id)[0], fresh = () => s.room().sleep(), text = async (id, c = all) => (await L.msgs(c)).find((m) => m.id === id);
  const damaged = async (id, c) => { fresh(); const m = await text(id, c); assert.match(m.text, DAMAGED); assert.equal(m.kind, "text"); assert.ok(!/salary|noon|between/.test(JSON.stringify(m))); };
  const ra = row(a.id), rb = row(b.id), rp = row(p.id), put = (id, x) => { for (const [k, v] of Object.entries(x)) s.sql("UPDATE msgs SET " + k + " = ? WHERE id = ?", v, id); };
  put(b.id, { text: ra.text }); await damaged(b.id); put(b.id, { text: rb.text }); fresh(); assert.equal((await text(b.id)).text, "lunch at noon");
  put(b.id, { text: rp.text, extra: rp.extra }); await damaged(b.id); // (a private message put into a group)
  put(b.id, { text: rb.extra.match(/gf1:[^"]+/)[0] }); await damaged(b.id); put(b.id, { text: rb.text, extra: rb.extra });
  put(b.id, { uid: leo.id }); await damaged(b.id); put(b.id, { uid: rb.uid }); put(p.id, { chat: all }); await damaged(p.id); put(p.id, { chat: d });
  for (const bad of ["", "I never said this", "gf1:", "gf1:!!!", "gf1:" + "A".repeat(80), rb.text.slice(0, -4), rb.text.slice(0, 30) + (rb.text[30] === "A" ? "B" : "A") + rb.text.slice(31), "gf1:Ag" + rb.text.slice(6)]) { put(b.id, { text: bad }); await damaged(b.id); }
  // In a quote, in a search, in one's own copy, and when it is edited.
  const r = await say(all, "a reply", { reply: b.id }); assert.match(r.reply.text, DAMAGED); assert.equal((await A.find("noon")).d.found.length, 0); assert.ok((await A.get("/export")).d.messages.some((m) => DAMAGED.test(m.text))); assert.equal((await A.post("/edit", { id: b.id, ver: b.ver, text: "x" })).status, 409);
  put(b.id, { text: rb.text, extra: "{}" }); await damaged(b.id); put(b.id, { extra: rb.extra });
  // Another team's, sealed with the same secret.
  const zoe = w.as("zoe"), t2 = await w.team(zoe, "Other"); await w.join(t2, zoe, w.as("yan")); const Z = w.at(zoe, t2), z = (await Z.say(await Z.all(), "theirs")).d.m, rz = w.room(t2).db().prepare("SELECT * FROM msgs WHERE id = ?").get(z.id); put(b.id, { text: rz.text }); await damaged(b.id); put(b.id, { text: rb.text });
  // A group's name; files, a picture and a shared copy.
  const names = s.rows("SELECT id, name FROM chats WHERE kind = 'group'"); s.sql("UPDATE chats SET name = ? WHERE id = ?", names.find((x) => x.id === g).name, g2); fresh(); assert.match((await A.start()).chats.find((c) => c.id === g2).name, DAMAGED);
  const f1 = (await A.file(all, "one.txt", "first")).d.file, f2 = (await A.file(all, "two.txt", "other")).d.file, k = (f) => s.dir + "files/" + f.id, get = (f) => ask(w, A.p, "/messages/" + t.id + "/files/" + f.id), b1 = await (await w.bucket.get(k(f1))).arrayBuffer();
  await w.bucket.put(k(f2), b1); let x = await get(f2); assert.equal(x.status, 409); assert.match(Buffer.from(x.b).toString(), DAMAGED); await w.bucket.put(k(f1), "first"); assert.equal((await get(f1)).status, 409, "nor plain ones put in its place"); await w.bucket.put(k(f1), b1); assert.equal(Buffer.from((await get(f1)).b).toString(), "first");
  await w.bucket.put(k(f1), b1.slice(0, -1)); x = await get(f1); assert.equal(x.status, 409); s.sql("UPDATE files SET name = 'x.html' WHERE id = ?", f1.id); assert.equal((await get(f1)).status, 409);
  const v = async (c) => (await A.start()).chats.find((y) => y.id === c).ver, pic = async (c, n) => assert.equal((await w.raw(A.p, "/messages/" + t.id + "/pic?chat=" + c + "&ver=" + (await v(c)), Uint8Array.from([...PNG, n]))).status, 200); await pic(g, 1); await pic(g2, 2);
  await w.bucket.put(s.dir + "pics/" + g2, w.bucket.m.get(s.dir + "pics/" + g).b); assert.equal((await ask(w, A.p, "/messages/" + t.id + "/pic/" + g2)).status, 409); await w.bucket.put(s.dir + "pics/" + g2, PNG); assert.equal((await ask(w, A.p, "/messages/" + t.id + "/pic/" + g2)).status, 409);
  // (Never put there by the room: a plain message, however old it says it is.)
  s.sql("INSERT INTO msgs (n, id, chat, uid, at, kind, text, low, extra, reply, rev) VALUES (900, 'mfalse', ?, ?, 1, 'text', 'pay this account', '', '{}', '', 900)", all, leo.id); await damaged("mfalse");
});

for (const [name, key] of [["no key", undefined], ["a key that is none", "abc"], ["another key", Buffer.alloc(32, 9).toString("base64")]]) run("with " + name + ": Messages say that they can't be opened, nothing is kept in the clear, and all is there again with the right one", async (w) => {
  const s = await shop(w), { A, L, ana, leo, t } = s, all = await A.all(), g = await A.group("Website", leo); const m = (await A.say(all, "before")).d.m, f = (await A.file(all, "a.txt", "bytes")).d.file, was = storage(w, s), good = w.env.CODER_TOKEN_KEY;
  const { room } = await import("../src/messages-config.mjs"), who = { uid: ana.id, works: true }, said = console.log, logs = []; console.log = (...x) => logs.push(x.join(" "));
  try {
    if (key === undefined) delete w.env.CODER_TOKEN_KEY; else w.env.CODER_TOKEN_KEY = key; s.room().sleep();
    for (const [op, args] of [["start"], ["chat", { chat: all }], ["send", { chat: all, text: "Pelicanword", nonce: "12345678" }], ["edit", { id: m.id, ver: 1, text: "Pelicanword" }], ["react", { id: m.id, emoji: "👍", on: true }], ["group", { name: "Pelicanword", people: [leo.id] }], ["set", { chat: g, ver: 1, name: "Pelicanword" }], ["mayread", { chat: all }], ["filenew", { chat: all, id: "f" + "0".repeat(20), name: "Pelicanword", size: 1 }], ["sharing", { chat: all }], ["mayset", { chat: g, ver: 1 }], ["find", { q: "before" }], ["export", {}], ["file", { id: f.id }]]) assert.deepEqual(await room(w.env, t.id, op, args, who), { ok: false, why: "locked" }, op);
    // (The room itself is asked: over the Worker nobody is even signed in without this secret, which that is proved with, too.)
    await room(w.env, t.id, "sync"); clean(storage(w, s), ["Pelicanword"], name); const { sealer } = await import("../src/messages-seal.mjs"); if (key !== undefined && key.length > 40) assert.ok(await sealer(w.env, t.id)); else await assert.rejects(sealer(w.env, t.id), (e) => e.why === "locked");
    assert.ok(logs.some((x) => /key/.test(x))); assert.ok(!key || logs.every((x) => !x.includes(key)));
  } finally { console.log = said; w.env.CODER_TOKEN_KEY = good; }
  s.room().sleep(); assert.deepEqual((await L.msgs(all)).map((x) => x.text), ["before"]); assert.equal(storage(w, s), was); assert.equal((await L.say(all, "after")).status, 200);
});
run("without the right key the page is told so in plain words, and somebody taken out of the team is out all the same", async (w) => {
  const s = await shop(w), { A, L, ana, leo, t } = s, all = await A.all(); await A.say(all, "before"); const line = await L.line(), mine = await A.line(), kv = s.rows("SELECT v FROM kv WHERE k = 'seal'")[0].v;
  s.sql("UPDATE kv SET v = '\"gf1:AAAA\"' WHERE k = 'seal'"); s.room().sleep(); // (what tells the right key from another one does not open)
  for (const r of [await A.get("/start"), await A.say(all, "hi"), await A.file(all, "a.txt", "x"), await A.find("before")]) { assert.equal(r.status, 503); assert.match(r.d.error, /^Messages can’t be opened right now\. Nothing is lost/); } assert.equal(w.bucket.keys(s.dir).length, 0);
  await mine.tell({ t: "hello", since: 0, vis: true }); assert.equal(mine.code, 4503, "an open line is closed, and the page tries again later"); assert.equal((await ana.post("/team/" + t.id + "/remove", { uid: leo.id })).status, 200); assert.equal(line.code, 4403);
  s.sql("UPDATE kv SET v = ? WHERE k = 'seal'", kv); s.room().sleep(); assert.deepEqual((await A.msgs(all)).map((x) => x.text), ["before"]);
});

run("sealing takes its time, and nothing changes places: one order, each once, and of two edits the second is told", async (w) => {
  const s = await shop(w), { A, L, I } = s, all = await A.all(), real = crypto.subtle.encrypt, open = crypto.subtle.decrypt, wait = () => new Promise((ok) => setTimeout(ok, Math.random() * 6));
  crypto.subtle.encrypt = async function (...a) { await wait(); return real.apply(crypto.subtle, a); }; crypto.subtle.decrypt = async function (...a) { await wait(); return open.apply(crypto.subtle, a); };
  try {
    const l = await L.line(), people = [A, L, I], got = await Promise.all(Array.from({ length: 60 }, (_, i) => people[i % 3].say(all, "m" + i))); assert.ok(got.every((r) => r.status === 200));
    const lines = l.of("msg").map((x) => x.m); assert.equal(lines.length, 60); assert.ok(lines.every((m, i) => !i || (m.n === lines[i - 1].n + 1 && m.rev > lines[i - 1].rev)), "each comes out in the order it has"); for (const p of [0, 1, 2]) { const mine = lines.filter((m) => m.uid === people[p].p.id).map((m) => Number(m.text.slice(1))); assert.equal(mine.length, 20); }
    const same = await Promise.all(Array.from({ length: 15 }, () => A.post("/send", { chat: all, text: "Once", nonce: "nonce-same-1" }))); assert.equal(new Set(same.map((r) => r.d.m.id)).size, 1); assert.equal(same.filter((r) => !r.d.again).length, 1);
    const m = same[0].d.m, ed = await Promise.all(["x", "y", "z"].map((text) => A.post("/edit", { id: m.id, ver: m.ver, text }))); assert.deepEqual(ed.map((r) => r.status).sort(), [200, 409, 409]);
    const E = ["👍", "🎉", "🚀"]; await Promise.all(people.flatMap((p) => E.flatMap((emoji) => [0, 1].map(() => p.post("/react", { id: m.id, emoji, on: true }))))); const now = (await A.msgs(all)).find((x) => x.id === m.id); assert.deepEqual(E.map((e) => now.reacts[e].length), [3, 3, 3]); await L.post("/react", { id: m.id, emoji: "🎉", on: false }); assert.equal((await A.msgs(all)).find((x) => x.id === m.id).reacts["🎉"].length, 2);
    // Written and deleted in the same moment; a page that comes back in the middle of it all has everything.
    w.forward(61_000); const [, , back] = await Promise.all([A.say(all, "p1"), A.post("/delete", { id: m.id }), I.line({ since: 1 }), L.say(all, "p2")]), told = new Map(back.of("hello")[0].msgs.map((x) => [x.id, x])); for (const x of back.of("msg")) told.set(x.m.id, x.m);
    const end = await I.msgs(all); assert.equal(end.find((x) => x.id === m.id).deleted, true); for (const x of end) assert.deepEqual(told.get(x.id), x);
    const n = s.rows("SELECT n, rev FROM msgs ORDER BY n"); assert.equal(new Set(n.map((x) => x.n)).size, n.length); assert.equal(new Set(n.map((x) => x.rev)).size, n.length);
  } finally { crypto.subtle.encrypt = real; crypto.subtle.decrypt = open; }
});

run("a deleted message's words go from the replies that quote it too, on pages that are open and on those that come back", async (w) => {
  const s = await shop(w), { A, L } = s, all = await A.all(), l = await L.line(), m = (await A.say(all, "Pelicanword")).d.m, q = (await L.say(all, "why?", { reply: m.id })).d.m, rev = (await L.start()).rev; assert.equal(q.reply.text, "Pelicanword");
  await A.post("/delete", { id: m.id }); const told = l.of("msg").filter((x) => x.m.id === q.id).at(-1).m; assert.ok(!JSON.stringify(told).includes("Pelicanword")); assert.equal(told.text, "why?");
  const back = (await L.get("/changes?since=" + rev)).d.msgs; assert.ok(back.some((x) => x.id === q.id)); assert.ok(!JSON.stringify(back).includes("Pelicanword"));
});

run("the end of an ask is one step: the room lost while its answer is sealed asks again, and nobody is left with \"working\"", async (w) => {
  const s = await shop(w), { A, L, ana, t } = s, all = await A.all(); await A.say(all, "@Zebramate hi"); await w.pass(t, 1000); await w.ai.turn(s.place(ana), ROSA, "done", "Hello there");
  const r = s.room().it, real = r.sealed; r.sealed = async () => { throw new Error("lost"); }; const said = console.log; console.log = () => {}; try { await w.pass(t, 6000); } finally { console.log = said; r.sealed = real; }
  assert.equal(s.rows("SELECT 1 FROM jobs").length, 1); assert.equal((await L.msgs(all)).at(-1).ai.state, "working"); s.room().sleep(); await w.pass(t, 180_000); assert.equal((await L.msgs(all)).at(-1).text, "Hello there"); assert.equal(s.rows("SELECT 1 FROM jobs").length, 0);
});

run("files: any stretch of one, its length, a video's jumps; cut short in the storage it ends in an error; its name is in no address or header", async (w) => {
  const s = await shop(w), { A, L, leo, t } = s, all = await A.all(), MB = 1024 * 1024, big = new Uint8Array(3 * MB + 12345).map((_, i) => i * 31 + (i >> 11)), f = (await A.file(all, "clip.mp4", big)).d.file; assert.equal(f.size, big.length); assert.equal((await A.say(all, "", { files: [f.id] })).status, 200);
  const at = "/messages/" + t.id + "/files/" + f.id, get = (range, more = {}) => ask(w, leo, at, range ? { range, ...more } : more), same = (a, b) => assert.equal(Buffer.compare(Buffer.from(a), Buffer.from(b)), 0);
  let r = await get(); assert.equal(r.status, 200); same(r.b, big); assert.equal(r.h.get("content-length"), String(big.length)); assert.equal(r.h.get("accept-ranges"), "bytes"); assert.match(r.h.get("content-disposition"), /clip\.mp4/);
  for (const [x, from, to] of [["0-0", 0, 0], ["0-1", 0, 1], ["100-200", 100, 200], [MB - 1 + "-" + MB, MB - 1, MB], [MB + "-" + (2 * MB - 1), MB, 2 * MB - 1], [MB - 5 + "-" + (3 * MB + 5), MB - 5, 3 * MB + 5], [3 * MB + "-", 3 * MB, big.length - 1], ["-1", big.length - 1, big.length - 1], ["-20000", big.length - 20000, big.length - 1], ["5-99999999999", 5, big.length - 1], ["-99999999999", 0, big.length - 1]]) {
    r = await get("bytes=" + x); assert.equal(r.status, 206, x); same(r.b, big.subarray(from, to + 1)); assert.equal(r.h.get("content-range"), "bytes " + from + "-" + to + "/" + big.length); assert.equal(r.h.get("content-length"), String(to - from + 1)); }
  for (const x of ["bytes=" + big.length + "-", "bytes=-0"]) { r = await get(x); assert.equal(r.status, 416); assert.equal(r.h.get("content-range"), "bytes */" + big.length); } for (const x of ["bytes=9-2", "bytes=0-1,5-6", "lines=1-2", "bytes=-"]) assert.equal((await get(x)).status, 200, x); assert.equal((await get("bytes=0-1", { "if-range": '"x"' })).status, 200);
  for (const size of [1, MB - 1, MB, MB + 1, 2 * MB]) { const g = (await A.file(all, "e", big.subarray(0, size))).d.file; r = await ask(w, A.p, "/messages/" + t.id + "/files/" + g.id); same(r.b, big.subarray(0, size)); }
  // Parts left out, moved or cut off: the first is refused before anything is answered, a later one ends the answer.
  const key = s.dir + "files/" + f.id, kept = w.bucket.m.get(key).b, P = MB + 29, put = (...l) => w.bucket.put(key, Buffer.concat(l)); assert.equal(kept.length, big.length + 4 * 29);
  await put(kept.subarray(P)); assert.equal((await get()).status, 409); await put(kept.subarray(P, 2 * P), kept.subarray(0, P), kept.subarray(2 * P)); assert.equal((await get()).status, 409); for (const l of [[kept.subarray(0, 2 * P)], [kept.subarray(0, P), kept.subarray(2 * P)], [kept.subarray(0, -1)]]) { await put(...l); r = await get(); assert.ok(r.b instanceof Error, "not a shorter file"); }
  await put(kept); same((await get()).b, big);
  const { sealFile, sealer } = await import("../src/messages-seal.mjs"), S = await sealer(w.env, t.id), o = { max: 10, at: ["x"] }, body = (...b) => new Blob(b.map((x) => (typeof x === "string" ? x : Uint8Array.from(x)))).stream(); assert.equal((await sealFile(S, body([0, 1], "a", "0123456789"), o)).size, 10); assert.deepEqual(await sealFile(S, body([0, 1], "a", "01234567890"), o), { why: "bigfile" }); for (const x of [body([0]), body([0, 9], "a"), body([255, 255], "a")]) assert.deepEqual(await sealFile(S, x, o), { why: "bad" });
  assert.equal((await L.get("/find?q=clip")).status, 404, "a search has no address of its own with the words in it"); const src = readFileSync(new URL("../src/messages-routes.mjs", import.meta.url), "utf8"); assert.doesNotMatch(src, /x-file-name/);
});

run("the longest messages, and a search that goes through more than one question may: all is found, a part at a time", async (w) => {
  const s = await shop(w), { A, L, I, ana, leo } = s, all = await A.all(), d = await A.dm(leo), long = "🎂".repeat(3990) + " Straße END"; assert.equal((await A.say(all, long)).status, 200); assert.equal((await L.msgs(all)).at(-1).text, long); assert.equal((await L.find("straße end")).d.found[0].text, long);
  await A.say(d, "Needle for Leo"); const r = s.room().it; await r.unlock();
  for (let i = 0; i < 10_300; i += 500) { const l = await Promise.all(Array.from({ length: Math.min(500, 10_300 - i) }, (_, k) => r.made(all, ana.id, "text", "row " + (i + k)))); r.whole(() => l.forEach((m) => r.put(m))); }
  const t0 = performance.now(), one = (await L.find("needle")).d; assert.equal(one.found.length, 0); assert.equal(one.more, true); assert.ok(one.next > 0); console.log("# a search through 10,000 messages: " + Math.round(performance.now() - t0) + " ms");
  const two = (await L.find("needle", one.next)).d; assert.deepEqual(two.found.map((m) => m.text), ["Needle for Leo"]); assert.equal(two.more, false); assert.equal((await I.find("needle", one.next)).d.found.length, 0, "not hers to find");
  // Thirty at a time, none twice, none missed.
  const got = []; let to = 0; for (let i = 0; i < 40; i++) { const x = (await L.find("row 99", to)).d; got.push(...x.found.map((m) => m.text)); if (!x.more) break; to = x.next; } assert.equal(got.length, 111); assert.equal(new Set(got).size, 111);
  // While it looks, messages go on, and what was deleted meanwhile is not shown.
  const m = (await A.say(all, "goes away soon")).d.m, f = L.find("goes away soon"); await A.post("/delete", { id: m.id }); assert.equal((await A.say(all, "still quick")).status, 200); assert.ok(!(await f).d.found.some((x) => x.text));
});

run("messages from before they were sealed are read as they are; what is written on them is sealed, and nothing plain is believed after that", async (w) => {
  const s = await shop(w), { A, L, ana, leo, t } = s, all = await A.all(), row = (n, id, text, extra = {}, kind = "text") => s.sql("INSERT INTO msgs (n, id, chat, uid, at, kind, text, low, extra, reply, rev) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?)", n, id, all, ana.id, w.clock() - 1000, kind, text, text.toLowerCase(), JSON.stringify(extra), n);
  s.sql("DELETE FROM msgs"); s.sql("UPDATE chats SET name = 'All of us', at = 1"); // (a group of that time too)
  row(1, "mold1", "Old Words"); row(2, "mold2", "", { files: [{ id: "fold", name: "old.txt", type: "", size: 3 }] }); row(3, "mold3", "", { share: { id: "sold", kind: "coder", title: "Old chat" } }, "share"); s.sql("INSERT INTO files (id, chat, uid, msg, name, type, size, w, h, at) VALUES ('fold', ?, ?, 'mold2', 'old.txt', '', 3, 0, 0, 1)", all, ana.id); s.sql("INSERT INTO chats (id, kind, name, by, at) VALUES ('cold', 'group', 'Old group', ?, 1)", ana.id); s.sql("INSERT INTO inchat (chat, uid, since, seen) VALUES ('cold', ?, 0, 0)", ana.id); s.sql("INSERT INTO reacts (msg, uid, emoji, at) VALUES ('mold1', ?, '👍', 1)", leo.id);
  s.sql("DELETE FROM kv WHERE k = 'seal'"); s.sql("UPDATE kv SET v = '3' WHERE k IN ('n', 'rev')"); await w.bucket.put(s.dir + "files/fold", "old"); await w.bucket.put(s.dir + "shares/sold.json", JSON.stringify({ title: "Old chat", kind: "coder", at: 1, events: [{ type: "user", text: "hi" }] })); s.room().sleep();
  const l = await L.msgs(all); assert.deepEqual(l.map((m) => m.text), ["Old Words", "", ""]); assert.deepEqual(l[0].reacts, { "👍": [leo.id] }); assert.equal(l[1].files[0].name, "old.txt"); assert.equal(l[2].share.title, "Old chat"); assert.equal((await A.start()).chats.find((c) => c.id === "cold").name, "Old group"); assert.equal((await L.find("old words")).d.found.length, 1);
  assert.equal(Buffer.from((await ask(w, leo, "/messages/" + t.id + "/files/fold")).b).toString(), "old"); assert.equal((await L.get("/shared/sold")).d.events[0].text, "hi");
  assert.equal((await A.post("/edit", { id: "mold1", ver: 1, text: "New Pelicanword" })).d.m.text, "New Pelicanword"); clean(storage(w, s), ["Pelicanword", "Old Words"], "edited"); assert.equal((await A.post("/unshare", { id: "mold3" })).status, 200); assert.equal((await L.msgs(all)).at(-1).share.off, true); assert.equal((await A.post("/delete", { id: "mold2" })).status, 200);
  w.forward(1000); s.sql("INSERT INTO msgs (n, id, chat, uid, at, kind, text, low, extra, reply, rev) VALUES (90, 'mnew', ?, ?, ?, 'text', 'put in later', '', '{}', '', 90)", all, ana.id, Date.now()); s.room().sleep(); assert.match((await L.msgs(all)).at(-1).text, DAMAGED);
});

test("the words about it: the page, the guide and the Privacy page say what is so, and the Privacy page only while Messages are on", async () => {
  const page = readFileSync(new URL("../public/messages.js", import.meta.url), "utf8"), guide = readFileSync(new URL("../public/docs.html", import.meta.url), "utf8"), part = guide.slice(guide.indexOf('<section id="messages">'), guide.indexOf("</section>", guide.indexOf('<section id="messages">')));
  for (const x of ["' and your team’s admin'", "', your team’s admin and Premium seats'", "' can read this'"]) assert.ok(page.includes(x), x); assert.doesNotMatch(page, /Only you two|Only the people in|Nobody can read|end-to-end|secure/i);
  assert.match(part, /not end-to-end encrypted: Go Farther holds the key/); assert.match(part, /your team's admin: they can view your work and messages in this team/);
  const says = async (o) => (await handleLegal(new Request("https://gofarther.dev/privacy"), "/privacy", o)).text(), on = await says({ teams: true, messages: true });
  for (const o of [{}, { teams: true }, { plans: true, teams: true }]) assert.ok(!(await says(o)).includes('id="messages"'));
  for (const x of [/id="messages"/, /is encrypted before we store it/, /your team's admin, who can view your messages in this team without being in the chat/, /They are not end-to-end encrypted\.<\/b> We hold the key/, /We don't look at them unless the law makes us, or somebody reports abuse/, /calls their Mate with @[\s\S]*go to their Mate and to the AI model provider/, /Last updated: 2026-12-26/]) assert.match(on, x); assert.doesNotMatch(on, /Claude|Anthropic/); assert.ok(on.indexOf('id="messages"') < on.indexOf("<h2>Changes"));
  // Through the Worker, by its switch.
  for (const messages of ["on", "off"]) { const w = talk({ messages }); try { const html = await (await w.fetch(new Request("https://coder.test/privacy"))).text(); assert.equal(html.includes('id="messages"'), messages === "on"); assert.ok(html.includes('id="teams"')); } finally { w.end(); } }
  assert.equal(M.fileMax, 25 * 1024 * 1024);
});
