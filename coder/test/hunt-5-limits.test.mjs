// Team messages: every limit and every parameter that the other tests leave out, at it, one under and one over (2026-12-26). Through
// the real Worker and room (Mates scripted: no AI call).
import { test } from "node:test";
import assert from "node:assert/strict";
import { talk, PNG } from "./messages-fakes.mjs";
import { M, RATES } from "../src/messages-config.mjs";
import { cleanQuiet, quietNow } from "../src/messages-notify.mjs";

const run = (name, fn, o) => test(name, async () => { const w = talk(o); try { await fn(w); } finally { w.end(); } });
async function shop(w) {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana); await w.join(t, ana, leo); await w.join(t, ana, mia);
  return { t, ana, leo, mia, A: w.at(ana, t), L: w.at(leo, t), I: w.at(mia, t) };
}
const ROSA = "gloopy-chat-aaaaaaaaaaa1", MIN = 60_000, fill = (w, t, chat, uid, n) => { const r = w.room(t).it, from = r.get("n", 0); w.room(t).db().exec("BEGIN"); for (let i = 1; i <= n; i++) r.sql.exec("INSERT INTO msgs (n, id, chat, uid, at, kind, text, low, extra, reply, rev) VALUES (?, ?, ?, ?, 0, 'text', '', '', '{}', '', ?)", from + i, "mfill" + (from + i), chat, uid, r.get("rev", 0) + i); r.set("n", from + n); r.set("rev", r.get("rev", 0) + n); w.room(t).db().exec("COMMIT"); };

for (const [kind, [max, ms]] of Object.entries(RATES).filter(([k]) => k !== "line")) run("how many in how long: " + kind + ", " + max + " in " + ms / 1000 + " seconds, not one more, for that person only, and again after it", async (w) => {
  const { t, leo, A, L } = await shop(w), all = await A.all(), m = (await L.say(all, "one")).d.m; await A.say(all, "warm"); w.forward(ms + 1); await w.ai.mate(t.place, ROSA, "Rosa"); let n = 0; const pic = (await A.file(all, "a.txt", "x")).d.file.id; await A.say(all, "", { files: [pic] }); w.forward(RATES.file[1]);
  await w.bucket.put("coder/" + t.place + "/chat-9/meta.json", JSON.stringify({ id: "chat-9", title: "P", status: "idle" })); await w.bucket.put("coder/" + t.place + "/chat-9/events.json", JSON.stringify([{ type: "user", text: "hi" }]));
  await L.post("/own", { chat: all, notify: "all" });
  const one = (x) => ({ send: () => x.say(all, "x"), file: () => x.file(all, "a.txt", "x"), ask: () => x.say(all, "@Rosa " + ++n), find: () => x.find("one"), react: () => x.post("/react", { id: m.id, emoji: "👍", on: n++ % 2 === 0 }), group: () => x.post("/group", { name: "G", people: [leo.id] }), change: () => x.post("/own", { chat: all, archived: false }), ticket: () => x.post("/ticket"), share: () => x.post("/share", { chat: all, what: "chat-9", nonce: "share-num-" + ++n }), look: () => x.get("/changes?since=1"), bytes: () => x.get("/files/" + pic) })[kind];
  const mine = one(A); for (let i = 0; i < max; i++) assert.equal((await mine()).status, 200, kind + " " + (i + 1));
  const over = await mine(); assert.equal(over.status, 429); assert.match(over.d.error, kind === "ask" ? /asks at once/ : /Wait a moment/);
  if (!["ask", "share", "group"].includes(kind)) assert.equal((await one(L)()).status, 200, "somebody else");
  w.forward(ms + 1); assert.equal((await mine()).status, 200);
});
run("what tells a message apart (nonce): 8 to 64 letters, digits, - and _", async (w) => {
  const { A } = await shop(w), all = await A.all();
  for (const [nonce, is] of [["a".repeat(7), 400], ["a".repeat(8), 200], ["b".repeat(64), 200], ["b".repeat(65), 400], ["has space", 400], ["", 400], [null, 400], [12345678, 200]]) assert.equal((await A.say(all, "x", { nonce })).status, is, String(nonce));
});
run("a page of a chat: 40, and more only when there is; far behind: 300 changes come, 301 start anew; a copy comes 500 at a time", async (w) => {
  const { t, leo, A, L } = await shop(w), all = await A.all(), get = async (q = "") => (await A.get("/chat?id=" + all + q)).d;
  fill(w, t, all, leo.id, M.page - 1); /* (the line that says who made the group is one too) */ assert.deepEqual([(await get()).msgs.length, (await get()).more], [40, false]); fill(w, t, all, leo.id, 1); const p = await get(); assert.deepEqual([p.msgs.length, p.more], [40, true]);
  const up = await get("&before=" + p.msgs[0].n); assert.deepEqual([up.msgs.length, up.more], [1, false]); assert.equal((await get("&before=1")).msgs.length, 0);
  const rev = (await L.start()).rev; fill(w, t, all, leo.id, M.behind); const c = (await L.get("/changes?since=" + rev)).d; assert.deepEqual([c.msgs.length, c.again], [300, undefined]); fill(w, t, all, leo.id, 1); assert.equal((await L.get("/changes?since=" + rev)).d.again, true);
  for (const x of ["0", "-1", "1.5", "999999", "x", ""]) assert.equal((await L.get("/changes?since=" + x)).d.again, true, "since=" + x);
  const a = await get("&around=mfill2"); assert.equal(a.cut, true); assert.equal(a.msgs.filter((m) => m.kind !== "note").length, 301); assert.equal((await A.start()).chats[0].unread, 100, "counted up to 100, shown as 99+");
  fill(w, t, all, leo.id, 500 - 341); const e = (await A.get("/export")).d; assert.equal(e.messages.length, 500); const e2 = (await A.get("/export?after=" + e.next)).d; assert.deepEqual([e2.messages.length, e2.next], [0, 0]); fill(w, t, all, leo.id, 1); assert.equal((await A.get("/export?after=" + e.next)).d.messages.length, 1);
});
run("open lines: eight for one person, the ninth takes the first one’s place; a ticket is good once, for a minute; 500 characters on a line", async (w) => {
  const { t, A, L } = await shop(w), l = []; for (let i = 0; i < M.sockets; i++) l.push(await A.line()); const other = await L.line(); assert.ok(l.every((x) => x.open)); const ninth = await A.line(); assert.deepEqual([l[0].open, l[0].code, l[1].open, ninth.open, other.open], [false, 4408, true, true, true]);
  const go = (k) => w.fetch(new Request("https://coder.test/api/coder/messages/" + t.id + "/live", { headers: { upgrade: "websocket", "sec-websocket-protocol": "gf-messages, " + k } })), k = async () => (await L.post("/ticket")).d.ticket;
  const a = await k(); assert.equal((await go(a)).status, 101); assert.equal((await go(a)).status, 403, "a second time"); const b = await k(); w.forward(MIN - 2000); assert.equal((await go(b)).status, 101); const c = await k(); w.forward(MIN + 1); assert.equal((await go(c)).status, 403, "too late");
  const x = await L.line(), say = (n) => { const o = { t: "at", vis: true, chat: "", x: "" }; return { ...o, x: "x".repeat(n - JSON.stringify(o).length) }; }; await x.tell(say(500)); assert.equal(x.open, true); await x.tell(say(501)); assert.equal(x.open, false);
  const y = await L.line(); for (const o of [null, 5, [], { t: 5 }, { t: "typing", chat: {} }, { t: "at", vis: "yes", chat: 7 }]) await y.tell(o); assert.equal(y.open, true, "nonsense on a line is passed over");
});
run("a group’s picture: 200 KB to the byte, a real one; five hundred groups, not one more", async (w) => {
  const { t, A, leo, ana } = await shop(w), g = await A.group("Pics", leo), ver = async () => (await A.start()).chats.find((c) => c.id === g).ver, put = async (b) => w.raw(A.p, "/messages/" + t.id + "/pic?chat=" + g + "&ver=" + (await ver()), b, "p"), of = (n) => { const b = new Uint8Array(n); b.set(PNG); return b; };
  assert.equal((await put(of(M.picMax))).status, 200); assert.equal((await put(of(M.picMax + 1))).status, 400); assert.equal((await put(new Uint8Array(0))).status, 400); assert.equal((await put("not a picture")).status, 400); assert.equal((await A.post("/set", { chat: g, ver: await ver(), pic: false })).d.chat.pic, 0);
  const r = w.room(t).it; for (let i = 0; i < M.groups - 2; i++) r.sql.exec("INSERT INTO chats (id, kind, name, by, at) VALUES (?, 'group', 'x', ?, 0)", "cfill" + i, ana.id);
  assert.equal((await A.post("/group", { name: "500th", people: [leo.id] })).status, 200); const over = await A.post("/group", { name: "501st", people: [leo.id] }); assert.equal(over.status, 409); assert.match(over.d.error, /as many groups/);
});
run("a line of replies: twenty messages go to the Mate, not a twenty-first", async (w) => {
  const { t, A, L } = await shop(w), all = await A.all(); await w.ai.mate(t.place, ROSA, "Rosa"); let to = ""; for (let i = 1; i <= 21; i++) to = (await L.say(all, "line" + i + ".", to ? { reply: to } : {})).d.m.id;
  await A.say(all, "@Rosa and?", { reply: to }); await w.pass(t, 1000); const x = w.ai.asked.find((y) => /\/message$/.test(y.path)).b.text; assert.equal(x.match(/line\d+\./g).length, M.chain); assert.ok(!x.includes("line1.")); assert.ok(!x.includes("left out"));
});
run("an ask is followed for a day, then it says so; a file nobody sent is kept a day", async (w) => {
  const { t, A, L } = await shop(w), all = await A.all(), of = async () => (await L.msgs(all)).find((m) => m.ai).ai.state; await w.ai.mate(t.place, ROSA, "Rosa"); await A.say(all, "@Rosa slow"); await w.pass(t, 1000); await w.pass(t, M.askMs - 60_000); assert.equal(await of(), "working"); await w.pass(t, 120_000); assert.equal(await of(), "failed");
  await w.pass(t, M.day); const f = (await A.file(all, "a.txt", "x")).d.file, there = () => w.bucket.keys("coder/teamroom-").some((k) => k.includes(f.id)); await w.pass(t, M.day - 60_000); assert.ok(there()); await w.pass(t, M.day); await w.pass(t, 60_000); assert.ok(!there()); assert.equal((await A.say(all, "", { files: [f.id] })).status, 409);
});
run("a search: two letters at least; thirty at a time and on from there", async (w) => {
  const { A } = await shop(w), all = await A.all(); for (let i = 0; i < 31; i++) await A.say(all, "zebra " + i); for (const q of ["", " ", "z", null, 5]) assert.deepEqual((await A.find(q)).d.found, []);
  const f = (await A.find("ze")).d; assert.deepEqual([f.found.length, f.more], [30, true]); const g = (await A.find("ze", f.next)).d; assert.deepEqual([g.found.map((m) => m.text), g.more], [["zebra 0"], false]);
});
test("do not disturb: the first minute is in, the last is out; over midnight; by the person’s own clock, summer and winter; what is no time is the usual one", () => {
  const at = (s) => Date.parse(s), q = (from, to, tz = "UTC") => ({ on: true, from, to, tz });
  for (const [x, t, is] of [[q("09:00", "10:00"), "2026-12-26T08:59:59Z", false], [q("09:00", "10:00"), "2026-12-26T09:00:00Z", true], [q("09:00", "10:00"), "2026-12-26T09:59:59Z", true], [q("09:00", "10:00"), "2026-12-26T10:00:00Z", false], [q("22:00", "07:00"), "2026-12-26T23:59:00Z", true], [q("22:00", "07:00"), "2026-12-26T00:00:00Z", true], [q("22:00", "07:00"), "2026-12-26T07:00:00Z", false], [q("08:00", "08:00"), "2026-12-26T08:00:00Z", false],
    [q("20:00", "08:00", "America/New_York"), "2026-01-10T01:00:00Z", true], [q("20:00", "08:00", "America/New_York"), "2026-01-10T00:59:00Z", false], [q("20:00", "08:00", "America/New_York"), "2026-07-10T00:00:00Z", true], [q("20:00", "08:00", "America/New_York"), "2026-07-10T12:00:00Z", false], [{ ...q("00:00", "23:59"), on: "yes" }, "2026-01-01T05:00:00Z", false]]) assert.equal(quietNow(x, at(t)), is, JSON.stringify(x) + t);
  for (const x of [null, 5, {}, { from: "24:00", to: "8:00", tz: "No/Where" }, { from: 9, to: {}, tz: [] }]) assert.deepEqual(cleanQuiet(x), { on: false, from: "20:00", to: "08:00", tz: "UTC" });
});
