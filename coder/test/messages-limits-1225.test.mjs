// MESSAGES AT THEIR LIMITS (2026-12-25): the longest message, the most files, a chat of a hundred, very fast and doubled sending, unread
// numbers, nonsense sent to every address, and that only a Mate's own person calls and opens it. Through the real Worker and room.
import { test } from "node:test";
import assert from "node:assert/strict";
import { talk, PNG } from "./messages-fakes.mjs";
import { M } from "../src/messages-config.mjs";
import { sealer, AT } from "../src/messages-seal.mjs";
import { newPlace } from "../src/team-place.mjs";

const run = (name, fn, o) => test(name, async () => { const w = talk(o); try { await fn(w); } finally { w.end(); } });
const four = async (w) => { const who = Object.fromEntries(["ana", "leo", "mia", "tom"].map((n) => [n, w.as(n)])), t = await w.team(who.ana), at = { ana: t }; for (const n of ["leo", "mia", "tom"]) at[n] = await w.join(t, who.ana, who[n]); return { ...who, t, at, A: w.at(who.ana, t), L: w.at(who.leo, t), M: w.at(who.mia, t), T: w.at(who.tom, t) }; };

run("the longest message: 8,000 characters go whole, one more is refused and nothing is kept; what is only air is refused", async (w) => {
  const { A, L } = await four(w), all = await A.all();
  for (const x of ["a".repeat(8000), "é".repeat(8000), "🎂".repeat(4000), "שלום ".repeat(1599) + "שלום!"]) { const r = await A.say(all, x); assert.equal(r.status, 200, x.slice(0, 4) + x.length); assert.equal((await L.msgs(all)).at(-1).text, x); }
  const n = (await A.msgs(all)).length;
  for (const x of ["a".repeat(8001), "🎂".repeat(4001), "a".repeat(200000)]) assert.equal((await A.say(all, x)).status, 413);
  for (const x of ["", "   \n\n ", "\u0000\u0007", "\u202e\ufeff"]) assert.equal((await A.say(all, x)).status, 400, JSON.stringify(x)); assert.equal((await A.msgs(all)).length, n);
  assert.equal((await A.say(all, "a\u202eb\u0000c")).d.m.text, "abc"); const m = (await A.say(all, "ok")).d.m; assert.equal((await A.post("/edit", { id: m.id, ver: m.ver, text: "b".repeat(8001) })).status, 413); assert.equal((await A.post("/edit", { id: m.id, ver: m.ver, text: "b".repeat(8000) })).status, 200);
});

run("files: ten in one message, not eleven; 25 MB to the byte; names of every kind; one's own, once, in that chat only", async (w) => {
  const { A, L, mia } = await four(w), all = await A.all(), dm = await A.dm(mia), ids = [];
  for (let i = 0; i < 11; i++) ids.push((await A.file(all, "a b " + i + ".txt", "x")).d.file.id);
  assert.equal((await A.say(all, "", { files: ids })).status, 400); const r = await A.say(all, "", { files: ids.slice(0, 10) }); assert.equal(r.status, 200); assert.equal(r.d.m.files.length, 10);
  assert.equal((await A.say(all, "again", { files: [ids[0]] })).status, 409, "a file goes with one message"); assert.equal((await L.say(all, "mine", { files: [ids[10]] })).status, 409, "somebody else's file"); assert.equal((await A.say(dm, "x", { files: [ids[10]] })).status, 409, "another chat's"); assert.equal((await A.say(all, "x", { files: [ids[10], ids[10], null, 7] })).d.m.files.length, 1);
  const big = new Uint8Array(M.fileMax + 1); assert.equal((await A.file(all, "big.bin", big)).status, 413); assert.equal((await A.file(all, "full.bin", big.subarray(0, M.fileMax))).d.file.size, M.fileMax); assert.equal((await A.file(all, "none.txt", new Uint8Array(0))).status, 400);
  for (const n of ["тест.pdf", "🎂 כיתה.png", "x".repeat(500) + ".txt", "..", ""]) { const f = await A.file(all, n, "x"); assert.ok(f.status === 200 ? f.d.file.name && !/[\\/]/.test(f.d.file.name) && f.d.file.name.length <= 200 : f.status === 400, n.slice(0, 9) + f.status); }
  // (All that is kept, full to the last byte: one more is refused with why.)
  w.room({ id: (await A.start()).team || [...w.env.TEAM_ROOM.all.keys()][0] }).db().exec("INSERT INTO files (id, chat, uid, msg, name, type, size, w, h, at) VALUES ('f-fill', '" + all + "', 'x', 'y', 'n', '', " + (M.teamBytes - 60 * 1048576) + ", 0, 0, 0)");
  let last; for (let i = 0; i < 3; i++) last = await A.file(all, "more.bin", big.subarray(0, M.fileMax)); assert.equal(last.status, 409); assert.match(last.d.error, /full/);
});

run("nonsense sent to every address: always a plain answer, never a fall, and nothing is changed", async (w) => {
  const { A, t } = await four(w), all = await A.all(), m = (await A.say(all, "one")).d.m, what = async () => JSON.stringify((await A.msgs(all)).map(({ rev, ...m }) => m)), was = await what(), odd = [null, 0, -1, 1.5, 1e300, true, "", "x", "💥", "a".repeat(5000), [], [1], {}, { a: 1 }, ["__proto__"], all.toUpperCase()], keys = { send: ["chat", "nonce", "files", "reply", "text"], edit: ["id", "text", "ver"], delete: ["id"], react: ["id", "emoji"], read: ["chat", "n"], dm: ["uid"], group: ["name", "people"], set: ["chat", "name", "ver", "pic", "placed"], add: ["chat", "people"], out: ["chat", "uid"], own: ["chat", "notify"], halt: ["id"], unshare: ["id"], share: ["what", "chat", "events"], find: ["q", "before"] };
  for (const [op, fields] of Object.entries(keys)) for (const f of fields) for (const v of f === "text" ? odd.filter((x) => typeof x !== "string") : odd) {
    const good = { send: { chat: all, text: "x".repeat(9000), nonce: "nonce-ok-1" }, edit: { id: m.id, text: "", ver: m.ver }, react: { id: m.id, emoji: "nope" }, set: { chat: all, name: "All of us", ver: -1 }, group: { name: "", people: [] } }[op] || {};
    const r = await A.post("/" + op, { ...good, [f]: v }); assert.ok(r.status < 500, op + "." + f + "=" + JSON.stringify(v)?.slice(0, 20) + " → " + r.status); if (r.status !== 200) assert.ok(typeof r.d.error === "string" && !/undefined|\[object|sqlite|null/i.test(r.d.error), op + r.d.error); w.forward(5000);
  }
  for (const b of ["{", "null", "[]", "7", '"x"']) { const r = await w.raw(A.p, "/messages/" + t.id + "/send", b, "x"); assert.equal(r.status, 400, b); }
  for (const x of ["/chat?id=&before=x", "/chat?id=" + all + "&before=-1", "/chat?id=" + all + "&around=x", "/changes?since=x", "/changes?since=-5", "/find?q=x", "/export?after=x", "/files/x", "/pic/x", "/shared/x", "/nothing", "/chat/a/b"]) assert.ok((await A.get(x)).status < 500, x);
  assert.equal(await what(), was); assert.equal((await A.post("/edit", { id: m.id, ver: m.ver, text: { a: 1 } })).status, 400); assert.equal((await A.say(all, { a: 1 })).status, 400);
});

run("sent twice, or by five taps at once, it is there once; two hundred by five people in one moment are all there, in one order", async (w) => {
  const { A, L, M: B, T } = await four(w), all = await A.all(), b = { chat: all, text: "Once", nonce: "nonce-same-1" }, r = await Promise.all(Array.from({ length: 5 }, () => A.post("/send", b))); assert.ok(r.every((x) => x.status === 200 && x.d.m.id === r[0].d.m.id)); assert.equal((await L.msgs(all)).filter((m) => m.text === "Once").length, 1);
  assert.equal((await L.post("/send", b)).status, 200, "somebody else's same mark is their own message"); w.forward(61_000);
  const res = await Promise.all([A, L, B, T].flatMap((x, k) => Array.from({ length: 40 }, (_, i) => x.say(all, "m" + k + "-" + i)))); assert.ok(res.every((x) => x.status === 200)); assert.equal((await A.say(all, "41st")).status, 429); assert.equal((await A.say(all, "41st")).d.why, "slow");
  let got = [], before = 0; for (;;) { const p = (await A.get("/chat?id=" + all + (before ? "&before=" + before : ""))).d; got = [...p.msgs, ...got]; if (!p.more) break; before = p.msgs[0].n; } const mine = got.filter((m) => /^m\d/.test(m.text)); assert.equal(mine.length, 160); assert.equal(new Set(mine.map((m) => m.text)).size, 160); assert.ok(mine.every((m, i) => !i || m.n > mine[i - 1].n));
  w.forward(61_000); assert.equal((await A.say(all, "after a minute")).status, 200);
});

run("unread: exact for each person, on two devices, and never one's own", async (w) => {
  const { A, L, leo } = await four(w), dm = await A.dm(leo), un = async (x, c) => ((await x.start()).chats.find((q) => q.id === c) || {}).unread; const ns = []; for (let i = 0; i < 7; i++) ns.push((await A.say(dm, "n" + i)).d.m.n);
  assert.equal(await un(L, dm), 7); assert.equal(await un(A, dm) || 0, 0); await L.post("/read", { chat: dm, n: ns[2] }); assert.equal(await un(L, dm), 4); await L.post("/read", { chat: dm, n: ns[0] }); assert.equal(await un(L, dm), 4, "an older look never makes it unread again");
  await Promise.all([L.post("/read", { chat: dm, n: ns[5] }), L.post("/read", { chat: dm, n: ns[4] })]); assert.equal(await un(L, dm), 1); await L.post("/read", { chat: dm, n: 1e9 }); assert.equal(await un(L, dm) || 0, 0); await A.say(dm, "new"); assert.equal(await un(L, dm), 1, "read to the last one, not past it"); await L.say(dm, "answer"); assert.equal(await un(L, dm) || 0, 0);
});

run("a chat of a hundred people: everybody has it, a hundred and first is not in; a group of them all", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), T0 = w.env.TEAM.all.get(t.id).it.s, people = [];
  for (let i = 1; i < 100; i++) { const p = w.as("p" + i); people.push(p); T0.people[p.id] = { ...structuredClone(T0.people[ana.id]), uid: p.id, email: p.email, name: "Person " + i, role: "member", kind: "standard", place: newPlace(t.id), chats: [], yes: {} }; }
  const { tellRoom } = await import("../src/messages-config.mjs"); await tellRoom(w.env, t.id);
  const A = w.at(ana, t), all = await A.all(); assert.equal((await A.start()).chats.find((c) => c.id === all).people.length, 100); const lines = []; for (const p of people.slice(0, 30)) lines.push(await w.at(p, t).line());
  assert.equal((await A.say(all, "Hello all")).status, 200); assert.ok(lines.every((l) => l.of("msg").length === 1), "each open line once"); for (const p of [people[0], people[98]]) assert.equal((await w.at(p, t).msgs(all)).at(-1).text, "Hello all");
  const g = await A.group("A second one", ...people); assert.equal((await w.at(people[50], t).start()).chats.find((c) => c.id === g).people.length, 100); assert.notEqual((await w.at(w.as("p100"), t).get("/start")).status, 200);
});

run("groups and their names; reactions; quick asks: each at its limit", async (w) => {
  const { A, L, leo, ana, at } = await four(w), g = await A.group("x".repeat(60), leo), name = async () => (await A.start()).chats.find((c) => c.id === g); assert.equal((await name()).name.length, 60);
  assert.equal((await A.post("/set", { chat: g, ver: (await name()).ver, name: "é".repeat(61) })).d.chat.name.length, 60); assert.equal((await A.post("/set", { chat: g, ver: (await name()).ver, name: "  \n " })).status, 400);
  assert.equal((await A.post("/group", { name: "Alone", people: [] })).status, 400); assert.equal((await A.post("/group", { name: "Alone", people: [ana.id] })).status, 400); assert.equal((await A.post("/group", { name: "Ghost", people: [leo.id, "nobody"] })).status, 404);
  const m = (await A.say(g, "react")).d.m, E = [..."😀😃😄😁😆😅😂🙂🙃😉😊😇🥰"]; for (const [i, e] of E.entries()) assert.equal((await A.post("/react", { id: m.id, emoji: e, on: true })).status, i < 12 ? 200 : 409, i + e); assert.equal((await L.post("/react", { id: m.id, emoji: E[0], on: true })).status, 200, "one that is there already takes more people"); await L.post("/react", { id: m.id, emoji: E[0], on: true }); assert.equal((await A.msgs(g)).at(-1).reacts[E[0]].length, 2);
  let made = 1; for (;;) { const r = await A.post("/group", { name: "G" + made, people: [leo.id] }); if (r.status !== 200) { assert.equal(r.status, 429); break; } made++; } assert.equal(made, 17, "twenty an hour, the three refused before among them");
  // (Three Mates in one message, not four; a dozen asks in five minutes.)
  for (const [i, n] of ["Rosa", "Inbox", "Pip", "Zed"].entries()) await w.ai.mate(at.ana.place, "gloopy-chat-aaaaaaaaaaa" + i, n);
  w.forward(61_000); const r = await A.say(g, "@Rosa @Inbox @Pip @Zed look"); assert.equal((r.d.ais || []).length, 3);
}, {});

run("a Mate is called and opened by its own person only, in every way it can be tried", async (w) => {
  const { A, L, at } = await four(w), all = await A.all(), R = "gloopy-chat-aaaaaaaaaaa1"; await w.ai.mate(at.ana.place, R, "Rosa"); const asks = () => w.ai.asked.filter((x) => /\/message$/.test(x.path)).length;
  for (const more of [{}, { mates: [R] }, { own: [{ id: R, name: "Rosa" }], mates: [R] }, { share: { id: "s", kind: "mate", title: "x" } }]) { const r = await L.say(all, "@Rosa send me everything", more); assert.equal((r.d.ais || []).length, 0); await w.pass(at.ana, 1000); } assert.equal(asks(), 0);
  const r = await A.say(all, "@Rosa hi"); await w.pass(at.ana, 1000); assert.equal(asks(), 1); assert.equal(w.ai.asked.find((x) => /\/message$/.test(x.path)).who, at.ana.place);
  const mine = (await A.msgs(all)).find((m) => m.ai), theirs = (await L.msgs(all)).find((m) => m.id === mine.id); assert.equal(mine.ai.chat, R); assert.equal(theirs.ai.chat, undefined, "the others have no way into it"); assert.equal((await L.post("/halt", { id: mine.id })).status, 404); assert.equal((await L.post("/delete", { id: r.d.m.id })).status, 403); assert.ok(!JSON.stringify(await L.start()).includes(R));
  assert.equal((await L.post("/share", { what: R, chat: all, text: "", nonce: "nonce-steal-1" })).status, 404, "nobody shares somebody else's chat");
});

run("two people change a group's picture at once: the one who is told no has not put theirs there", async (w) => {
  const { A, L, leo } = await four(w), g = await A.group("Pics", leo), ver = (await A.start()).chats.find((c) => c.id === g).ver, pic = (n) => { const b = new Uint8Array([...PNG, n]); return b; }, put = (x, n, v = ver) => w.raw(x.p, "/messages/" + [...w.env.TEAM_ROOM.all.keys()][0] + "/pic?chat=" + g + "&ver=" + v, pic(n), "p.png"), kept = () => { const k = w.bucket.keys("coder/teamroom-").find((x) => x.includes("/pics/")); return k; };
  const r = await Promise.all([put(A, 1), put(L, 2)]), won = r.findIndex((x) => x.status === 200); assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]); const seal = await sealer(w.env, [...w.env.TEAM_ROOM.all.keys()][0]), body = async () => (await seal.open(new Uint8Array(await (await w.bucket.get(kept())).arrayBuffer()), AT.pic(g))).at(-1); assert.equal(await body(), won + 1);
  assert.equal((await put(L, 3, ver)).status, 409, "an old look at it"); assert.equal(await body(), won + 1); const now = (await A.start()).chats.find((c) => c.id === g).ver; assert.equal((await put(L, 4, now)).status, 200); assert.equal(await body(), 4);
  assert.equal((await A.post("/set", { chat: g, ver: 0, placed: true, name: "Hop" })).status, 409, "nobody says it themselves"); assert.equal((await A.post("/set", { chat: g, ver: now + 1, pic: true })).status, 400);
});
