// GLOOPY ON A COMPUTER OF ITS OWN, AND ITS SEVERAL CHATS (2026-12-24): Coder's Worker, the real host door and pool
// (coder/host), and the real machine service behind them, with a stand-in model that is a list of answers. Only the driver is
// pretended (every account's "computer" is a machine service in this process).
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { signAsk, TO_WORKER, TO_HOST } from "../src/gloopy-link.mjs";
import { handleCoder, GLOOPY_ID, GLOOPY_CHATS_MAX, OLD_TURN_MS, ofThisTurn } from "../src/coder-routes.mjs";
import { gloopyCloudOf, waitWords, readLine } from "../src/gloopy-cloud.mjs";
import { RUNS_PREFIX, DUE_PREFIX } from "../src/gloopy-schedules.mjs";
import { GLOOPY_CHAT_ID } from "../container/gloopy-chats.mjs";
import { TICK_PATH } from "../host/ticker.mjs";
import { SECRET, sleep, say, LINKED, rig } from "./fixtures/mate-rig.mjs";

test("off, half set up, or not on the list: Mate is paused exactly as before, nothing is asked of a host, and the tick's address is not there", async () => {
  const r = await rig();
  try {
    const full = r.env, base = { ...full }; for (const k of Object.keys(LINKED(""))) delete base[k];
    const paths = ["gloopy", "gloopy?brief=1", "gloopy/chats", "projects/" + GLOOPY_ID, "projects/" + GLOOPY_ID + "/state?since=0"];
    const all = async (user) => { const out = []; for (const p of paths) { const x = await r.go(p, { user }); out.push([p, x.status, await x.text()]); } const t = await handleCoder(await r.tickAsk(), r.env, {}, r.deps); out.push(["tick", t.status]); return out; };
    r.env = base; const today = await all("u1");
    assert.match(today[1][2], /"paused":true/);
    for (const change of [{ GLOOPY_ON: "" }, { GLOOPY_ON: "true" }, { GLOOPY_HOST_SECRET: "" }, { GLOOPY_HOST_SECRET: "short" }, { GLOOPY_HOST_URL: "" }, { GLOOPY_HOST_URL: "http://host.example" }]) { r.env = { ...full, ...change }; assert.deepEqual(await all("u1"), today, JSON.stringify(change)); }
    r.env = { ...full, GLOOPY_USERS: "" }; assert.deepEqual((await all("u1")).slice(0, -1), today.slice(0, -1), "an empty list is nobody");
    r.env = full; assert.deepEqual((await all("u3")).slice(0, -1), today.slice(0, -1), "not on the list");
    assert.deepEqual(r.calls, []);
    const p = await r.json("gloopy?brief=1"); assert.ok(!p.paused && p.gloopy.id === GLOOPY_ID);
  } finally { r.stop(); }
});
test("on: Coder's own cloud chats stay paused", async () => {
  const r = await rig();
  try { r.bucket.m.set("coder/u1/p-cloud1/meta.json", { text: JSON.stringify({ id: "p-cloud1", title: "x", status: "idle", turn: 1, repo: "a/b" }), etag: "z" }); const a = await r.send("p-cloud1", "hello"); assert.ok(a.status >= 400, JSON.stringify(a)); assert.deepEqual(r.calls, []); } finally { r.stop(); }
});
test("several Mates: made with a name, a look and a job, changed, listed the last used first, deleted; each its own talk and memory, one computer and one set of notes about the person", async () => {
  const r = await rig();
  try {
    const mine = (p, id) => r.json("gloopy/chats/" + id, p), post = (body) => ({ method: "POST", body });
    const first = (await r.json("gloopy")).gloopy; assert.equal(first.name, "Mate"); assert.deepEqual(first.look, { shape: "drip", color: "yellow" });
    const plain = (await r.json("gloopy/chats", post({}))).project; assert.match(plain.id, GLOOPY_CHAT_ID); assert.equal(plain.name, "New Mate");
    assert.equal((await r.json("gloopy/chats", post({}))).project.id, plain.id, "the unused one is given back");
    const a = (await r.json("gloopy/chats", post({ name: " Tooth\n fairy ", look: { shape: "star", color: "#ffaa00" }, job: "Look after my dentist visits." }))).project;
    assert.notEqual(a.id, plain.id); assert.equal(a.name, "Tooth fairy"); assert.equal(a.title, "Tooth fairy");
    for (const bad of [{ name: " " }, { name: "x".repeat(41) }, { name: 5 }, { job: "x".repeat(2001) }, { look: {} }, { look: "red" }, { look: { shape: "<b>" } }, { look: { color: "url(x)" } }]) assert.equal((await r.json("gloopy/chats", post(bad))).status, 400, JSON.stringify(bad));
    // Its job knows who it is; what it keeps for itself, and what it learns of the person, go to two places.
    const writes = (file, text) => (req) => { const all = req.messages.map((m) => String(m.content)).join("\n"), path = new RegExp("in (\\S+/" + file + ")").exec(all)[1]; return req.messages.at(-1).role === "tool" ? say("Kept.") : say("", [{ id: "w1", type: "function", function: { name: "write", arguments: JSON.stringify({ path, content: text }) } }]); };
    r.answer = writes("MINE.md", "Next visit: 4 May"); assert.equal((await r.send(a.id, "Remember my visit")).status, 200); await r.until(a.id);
    assert.equal(r.bucket.m.get("coder/u1/" + a.id + "/memory.md")?.text.trim(), "Next visit: 4 May", JSON.stringify(r.events(a.id)).slice(0, 900));
    assert.match(r.words()[0], /You are "Tooth fairy"[\s\S]*Look after my dentist visits\./);
    r.answer = writes("MEMORY.md", "Name: Ana"); const n0 = r.seen.length; await r.send(plain.id, "I am Ana"); await r.until(plain.id);
    assert.equal(r.bucket.m.get("coder/u1/gloopy/" + GLOOPY_ID + ".md").text.trim(), "Name: Ana", "shared");
    { const others = r.seen.slice(n0).map((q) => JSON.stringify(q.messages)); assert.ok(others.length); assert.ok(!others.some((q) => /4 May|Remember my visit/.test(q)), "another's memory and talk are never seen");
      // (Its name and job are, since 2026-12-25: whom it can hand work to. Nowhere but in that line.)
      for (const q of others) assert.doesNotMatch(q.replace(/Tooth fairy \(Look after my dentist visits\.\)/g, ""), /dentist|Tooth fairy/); }
    r.answer = () => say("Hi."); let n = r.seen.length; await r.send(a.id, "Hello again"); await r.until(a.id);
    assert.match(JSON.stringify(r.seen.slice(n)), /THE SHARED NOTES about the owner were changed by another Mate/);
    assert.ok(JSON.stringify(r.seen.slice(n)).includes("Remember my visit"), "one long conversation");
    n = r.seen.length; await r.send(a.id, "And again"); await r.until(a.id); assert.equal(JSON.stringify(r.seen.at(-1).messages).split("were changed by another Mate").length, 2, "said once");
    // The person reads and changes both.
    let d = await mine({}, a.id); assert.equal(d.memory.trim(), "Next visit: 4 May"); assert.equal(d.notes.trim(), "Name: Ana"); assert.equal(d.gloopy.job, "Look after my dentist visits.");
    assert.equal((await r.json("gloopy/chats/" + a.id + "/memory", post({ memory: "" }))).ok, true); assert.equal((await mine({}, a.id)).memory, "");
    assert.equal((await r.json("gloopy/notes", post({ notes: "Name: Anna" }))).ok, true); assert.equal((await r.json("gloopy/notes")).notes, "Name: Anna");
    assert.equal((await r.json("gloopy/notes", post({}))).status, 400);
    d = await mine(post({ look: { color: "green" } }), a.id); assert.deepEqual(d.project.look, { shape: "star", color: "green" }); assert.equal(d.project.name, "Tooth fairy");
    assert.equal((await mine(post({}), a.id)).status, 400);
    r.hold = () => true; await r.send(a.id, "Work"); await r.gate(); assert.equal((await r.json("gloopy/chats/" + a.id + "/memory", post({ memory: "x" }))).status, 409); assert.equal((await r.json("gloopy/notes", post({ notes: "x" }))).status, 409); r.open(); await r.until(a.id);
    let list = (await r.json("gloopy/chats")).chats; assert.deepEqual(list.map((c) => c.name).slice(0, 2), ["Tooth fairy", "New Mate"]); assert.equal(list.length, 3);
    assert.deepEqual(r.driverLog, ["create u1", "start u1"], "one computer");
    assert.equal((await r.json("projects/" + a.id, { method: "POST", body: { title: "Teeth" } })).project.name, "Teeth", "the chat's own rename is its name"); assert.equal((await r.json("projects/" + a.id, { method: "POST", body: { title: " " } })).status, 400);
    for (const [p, o] of [["gloopy/chats/" + a.id, {}], ["gloopy/chats/" + a.id, { method: "POST", body: { name: "x" } }], ["gloopy/chats/" + a.id + "/memory", { method: "POST", body: { memory: "x" } }], ["projects/" + a.id, {}]]) assert.equal((await r.json(p, { ...o, user: "u2" })).status, 404, "nobody else's");
    assert.equal((await r.json("projects/" + a.id, { method: "DELETE" })).ok, true);
    assert.ok(![...r.bucket.m.keys()].some((k) => k.includes(a.id)), "nothing of it left, its memory neither"); assert.equal((await r.json("gloopy/notes")).notes.trim(), "Name: Anna", "the shared notes stay");
    list = (await r.json("gloopy/chats")).chats; assert.deepEqual(list.map((c) => c.id).sort(), [plain.id, GLOOPY_ID].sort());
    assert.deepEqual((await r.json("gloopy/chats", { user: "u2" })).chats, []);
    assert.ok(!(await r.json("projects")).projects?.some((p) => GLOOPY_CHAT_ID.test(p.id)), "never in Coder's list");
    for (let i = (await r.json("gloopy/chats")).chats.length; i < GLOOPY_CHATS_MAX; i++) { const id = "gloopy-chat-" + String(i).padStart(12, "0"); await r.bucket.put("coder/u1/" + id + "/meta.json", JSON.stringify({ id, kind: "gloopy", turn: 1 })); }
    assert.equal((await r.json("gloopy/chats", { method: "POST" })).status, 409);
  } finally { r.stop(); }
});
test("a new Mate greets first, with no AI call, from its job; the first message tells it so; the list shows the last thing said, a card's step while one waits", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const post = (body) => ({ method: "POST", body });
    const a = (await r.json("gloopy/chats", post({ name: "Inbox", person: "Sam <b>", job: "Read my email every morning, tell me what matters, and draft the replies." }))).project.id;
    assert.equal(r.seen.length, 0, "no AI call"); assert.deepEqual(r.driverLog, [], "and no computer");
    const ev = r.events(a); assert.equal(ev[0].text, "Hi Sam b! I'm Inbox 👋 I'll read your email every morning, tell you what matters, and draft the replies."); assert.equal(ev[0].hello, true);
    assert.deepEqual(ev.slice(1).map((e) => [e.kind, e.yes || e.text]), [["connect", "Connect Gmail"], ["pick", "What time do you want to hear from me?"]]);
    let list = (await r.json("gloopy/chats")).chats, row = list.find((c) => c.id === a); assert.equal(row.last, "To start, I need your email"); assert.equal(row.where, "cloud");
    r.answer = () => say("## Every day at **8:00 AM**, then. [Your list](https://x.example)"); await r.send(a, "8:00 AM"); await r.until(a);
    const words = JSON.stringify(r.seen.at(-1).messages); assert.match(words, /the app greeted the owner for you/); assert.match(words, /Don't greet them again/);
    row = (await r.json("gloopy/chats")).chats.find((c) => c.id === a); assert.equal(row.last, "Every day at 8:00 AM, then. Your list");
    const n = r.seen.length; r.answer = () => say("Ok."); await r.send(a, "Thanks"); await r.until(a); assert.equal(JSON.stringify(r.seen.at(-1).messages).split("the app greeted the owner").length, 2, "said once"); assert.ok(r.seen.length > n);
    // A job with a time asks nothing; no job, a plain hello; nothing of the page's in it.
    const b = (await r.json("gloopy/chats", post({ name: "Money", job: "Money helper. I pay rent on the 1st" }))).project.id; assert.equal(r.events(b)[0].text, "Hi! I'm Money 👋 My job: Money helper."); assert.equal(r.events(b).length, 1);
    const c = (await r.json("gloopy/chats", post({ name: "Rae" }))).project.id; assert.equal(r.events(c)[0].text, "Hi! I'm Rae 👋 Tell me what you need, and I'll get on it.");
  } finally { r.stop(); }
});
test("the first Mate makes another when asked in the chat: there at the end of the turn, greeted; the others have no such tool", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const call = (args) => say("", [{ id: "g1", type: "function", function: { name: "new_gloopy", arguments: JSON.stringify(args) } }]);
    r.answer = (q) => (q.messages.at(-1).role === "tool" ? say("Made it.") : call({ name: "Travel", job: "Find me cheap flights", shape: "mushroom" }));
    await r.send(GLOOPY_ID, "make me one for flights"); await r.until(GLOOPY_ID);
    let list = (await r.json("gloopy/chats")).chats; const t = list.find((c) => c.name === "Travel"); assert.ok(t); assert.equal(t.look.shape, "mushroom"); assert.equal(t.job, "Find me cheap flights");
    assert.equal(r.events(t.id)[0].text, "Hi! I'm Travel 👋 I'll find you cheap flights."); assert.ok(r.events(GLOOPY_ID).some((e) => e.label === "Made “Travel”"));
    await r.send(GLOOPY_ID, "again"); await r.until(GLOOPY_ID); assert.equal((await r.json("gloopy/chats")).chats.length, 2, "not twice with one name"); assert.match(JSON.stringify(r.events(GLOOPY_ID)), /There is a Mate named Travel already/);
    r.answer = (q) => (q.messages.at(-1).role === "tool" ? say("I can't.") : call({ name: "Other", job: "Spam" })); await r.send(t.id, "make one"); await r.until(t.id);
    assert.equal((await r.json("gloopy/chats")).chats.length, 2, "only the first one can");
  } finally { r.stop(); }
});
test("the Schedule page: all the Mates' schedules with whose each is; one made there, moved, changed, switched off; gone with its Mate", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const post = (body) => ({ method: "POST", body }), S = "projects/" + GLOOPY_ID + "/schedules";
    const a = (await r.json("gloopy/chats", post({ name: "Inbox" }))).project.id;
    let d = await r.json(S, post({ add: { chat: a, task: "Read my email and tell me what matters", every: "day", time: "08:00", time_zone: "America/New_York" } }));
    assert.equal(d.schedules.length, 1); const one = d.schedules[0]; assert.equal(one.chat, a); assert.equal(one.name, "Read my email and tell me what matters"); assert.ok(one.next > Date.now());
    d = await r.json(S, post({ add: { chat: GLOOPY_ID, name: "News", task: "Morning news", every: "week", days: ["mon"], time: "07:00", time_zone: "UTC" } })); assert.deepEqual(d.schedules.map((x) => x.chat), [a, GLOOPY_ID]);
    for (const bad of [{ chat: "gloopy-chat-000000000000", task: "x", every: "day", time: "08:00", time_zone: "UTC" }, { chat: a, task: "", every: "day", time: "08:00", time_zone: "UTC" }, { chat: a, task: "x", every: "day", time: "8 o'clock", time_zone: "UTC" }, { task: "x" }]) assert.equal((await r.json(S, post({ add: bad }))).status, 400, JSON.stringify(bad));
    d = await r.json(S, post({ edit: { id: one.id, chat: GLOOPY_ID, task: "Read it all" } })); assert.equal(d.schedules[0].chat, GLOOPY_ID); assert.equal(d.schedules[0].task, "Read it all"); assert.equal(d.schedules[0].time, "08:00");
    d = await r.json(S, post({ edit: { id: one.id, chat: a } })); assert.equal(d.schedules[0].chat, a);
    d = await r.json(S, post({ pause: one.id })); assert.equal(d.schedules[0].paused, true); d = await r.json(S, post({ resume: one.id })); assert.equal(d.schedules[0].paused, undefined);
    assert.equal((await r.json("projects/" + a, { method: "DELETE" })).ok, true); d = await r.json(S); assert.deepEqual(d.schedules.map((x) => x.name), ["News"], "gone with its Mate, not passed to another");
  } finally { r.stop(); }
});
test("two chats at once: the second waits with its message kept and said, and goes out by itself when the first is done, with every tab closed", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const b = (await r.json("gloopy/chats", { method: "POST" })).project.id;
    r.hold = () => true;
    assert.equal((await r.send(GLOOPY_ID, "first job")).queued, undefined); await r.gate();
    const w = await r.send(b, "second job", { body: { mid: "mid-second-1" } });
    assert.equal(w.queued, true); assert.equal(w.project.status, "idle"); assert.deepEqual(r.queue(b).map((q) => q.text), ["second job"]);
    await r.send(b, "second job", { body: { mid: "mid-second-1" } }); assert.equal(r.queue(b).length, 1, "sent again: once");
    await r.send(b, "and this too"); assert.equal(r.queue(b).length, 2);
    const notes = r.events(b).filter((e) => e.type === "note"); assert.equal(notes.length, 1, "said once"); assert.equal(notes[0].text, waitWords({ why: "elsewhere" }));
    assert.equal(r.seen.length, 1); assert.equal((await r.json("projects/" + b + "/message", { method: "POST", body: { text: "look", images: [{ type: "image/png", data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==" }] } })).status, 409);
    r.open(); await r.settle(); assert.deepEqual(r.seen.length, 2); assert.match(r.words()[1], /second job\n\nand this too/);
    assert.deepEqual(r.queue(b), []); assert.deepEqual(await readLine(r.bucket, "u1"), []); assert.equal(r.meta(b).turn, 1);
  } finally { r.stop(); }
});
test("two chats sent at the same instant: one works, the other waits, and both are answered once", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const b = (await r.json("gloopy/chats", { method: "POST" })).project.id;
    const [x, y] = await Promise.all([r.send(GLOOPY_ID, "one"), r.send(b, "two")]); assert.ok(x.status === 200 && y.status === 200, JSON.stringify([x, y]));
    await r.settle(); assert.equal(r.seen.length, 2); assert.deepEqual([r.meta(GLOOPY_ID).turn, r.meta(b).turn], [1, 1]);
  } finally { r.stop(); }
});
test("the machine is off: said plainly, the chat stays readable, messages are kept in order and go out once when it is back; a tick sent again does nothing", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); await r.send(GLOOPY_ID, "before"); await r.until(GLOOPY_ID); const events = r.events(GLOOPY_ID).length;
    r.up = false;
    const w = await r.send(GLOOPY_ID, "while off", { body: { mid: "mid-while-off" } }); assert.deepEqual([w.status, w.queued], [200, true]); await r.send(GLOOPY_ID, "and more");
    assert.match(r.events(GLOOPY_ID).at(-1).text, /computer is off right now\. Your message is kept/); assert.equal(r.events(GLOOPY_ID).length, events + 1);
    const g = await r.json("gloopy"); assert.equal(g.events.length, events + 1); const s = await r.state(GLOOPY_ID); assert.deepEqual([s.status, s.running, s.reload], [200, false, undefined]);
    assert.equal((await r.json("projects/" + GLOOPY_ID + "/computer")).computer.state, "offline"); assert.equal(r.seen.length, 1);
    r.up = true; const ask = await r.tickAsk(), copy = ask.clone(), third = ask.clone();
    const first = await handleCoder(ask, r.env, {}, r.deps); assert.equal(first.status, 200); assert.equal((await first.json()).sent, 1);
    assert.equal((await handleCoder(copy, r.env, {}, r.deps)).status, 409); await r.settle(); assert.equal((await handleCoder(third, r.env, {}, r.deps)).status, 409);
    assert.equal(r.seen.length, 2); assert.match(r.words()[1], /while off\n\nand more/); assert.equal(r.meta(GLOOPY_ID).turn, 2);
  } finally { r.stop(); }
});
test("the machine goes off during a job: said, and its answer is saved when it is back", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); r.hold = () => true; await r.send(GLOOPY_ID, "long job"); await r.gate(); r.up = false;
    const s = await r.state(GLOOPY_ID); assert.equal(s.status, 502); assert.match(s.error, /can't be reached right now/); assert.equal(r.meta(GLOOPY_ID).status, "running");
    r.up = true; r.open(); await r.settle(); assert.equal(r.meta(GLOOPY_ID).status, "idle"); assert.ok(r.events(GLOOPY_ID).some((e) => /Done\./.test(String(e.text)))); assert.equal(r.seen.length, 1);
  } finally { r.stop(); }
});
test("every computer in use: the next account waits in line, and goes when one gives way", async () => {
  const r = await rig({ over: { totalMemoryMb: 8192 } });
  try {
    await r.go("gloopy"); await r.go("gloopy", { user: "u2" }); r.hold = () => true; await r.send(GLOOPY_ID, "mine"); await r.gate();
    const w = await r.send(GLOOPY_ID, "theirs", { user: "u2" }); assert.equal(w.queued, true); assert.equal(r.events(GLOOPY_ID, "u2").at(-1).text, waitWords({ why: "full", place: 1 }));
    await r.tick(); assert.equal(r.seen.length, 1); assert.deepEqual(r.driverLog, ["create u1", "start u1"]);
    r.open(); await r.until(GLOOPY_ID); await r.pool.sweep(); r.skew = 61_000; await r.pool.sweep(); assert.ok(r.driverLog.includes("sleep u1"));
    await r.settle(); assert.equal(r.seen.length, 2); assert.equal(r.meta(GLOOPY_ID, "u2").turn, 1);
  } finally { r.stop(); }
});

const setSchedules = async (r, uid, email, items) => { await r.bucket.put("coder/" + uid + "/gloopy/schedules.json", JSON.stringify({ items, day: "", runs: 0, log: [] })); await r.bucket.put(DUE_PREFIX + uid + ".json", JSON.stringify({ uid, email, next: Math.min(...items.map((s) => s.next)) })); };
const items = (r, uid = "u1") => r.bucket.read("coder/" + uid + "/gloopy/schedules.json").items;
test("a schedule runs in the chat it was set in, once, however many ticks come at the same time", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const b = (await r.json("gloopy/chats", { method: "POST" })).project.id; await r.send(b, "hello"); await r.until(b); r.seen.length = 0;
    const s = r.schedule("u1", { chat: b }); await setSchedules(r, "u1", "me@x.y", [s]);
    await Promise.all([r.tick(), r.tick(), r.tick()]); await r.settle(); await r.tick();
    assert.equal(r.seen.length, 1); assert.equal(r.meta(b).turn, 2); assert.equal(r.meta(GLOOPY_ID).turn || 0, 0);
    const [it] = items(r); assert.equal(it.runs, 1); assert.equal(it.chat, b); assert.ok(it.next > Date.now());
    assert.equal(r.bucket.read(RUNS_PREFIX + "u1/" + s.id + "-" + s.next + ".json").state, "started");
    // Its chat deleted: the first chat takes it.
    await r.go("projects/" + b, { method: "DELETE" }); await setSchedules(r, "u1", "me@x.y", [{ ...it, next: Date.now() - 1 }]); await r.settle(); assert.equal(r.meta(GLOOPY_ID).turn, 1);
  } finally { r.stop(); }
});
test("the start's answer lost and the run tried again: it still runs once", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const s = r.schedule("u1"); await setSchedules(r, "u1", "me@x.y", [s]);
    await r.tick(); await r.settle(); assert.equal(r.seen.length, 1);
    // As if the Worker had been cut off right after the start: the mark says "starting", long ago, and the time was not moved on.
    await r.bucket.put(RUNS_PREFIX + "u1/" + s.id + "-" + s.next + ".json", JSON.stringify({ at: Date.now() - 3_600_000, state: "starting" })); await setSchedules(r, "u1", "me@x.y", [s]);
    await r.tick(); await r.settle(); assert.equal(r.seen.length, 1, "the same run, found by its message's own id"); assert.ok(items(r)[0].next > Date.now());
  } finally { r.stop(); }
});
test("off for three days: the schedule runs once when the machine is back, not three times and not skipped; more than a week, it is let go and said", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); await r.tick(); const day = 86_400_000;
    await setSchedules(r, "u1", "me@x.y", [r.schedule("u1", { next: Date.now() - 3 * day })]);
    await r.bucket.put("coder/gloopy-host/tick.json", JSON.stringify({ at: Date.now() - 3 * day, back: 1 }));
    await r.tick(); await r.settle(); await r.tick(); assert.equal(r.seen.length, 1); assert.ok(items(r)[0].next > Date.now());
    await setSchedules(r, "u1", "me@x.y", [r.schedule("u1", { next: Date.now() - 8 * day })]); await r.bucket.put("coder/gloopy-host/tick.json", JSON.stringify({ at: Date.now() - 8 * day, back: 1 }));
    await r.tick(); assert.equal(r.seen.length, 1); assert.match(r.events(GLOOPY_ID).at(-1).text, /Skipped “News”.*more than a week/); assert.ok(items(r)[0].next > Date.now());
  } finally { r.stop(); }
});
test("a run waits while Mate works in another chat, and a run with no computer waits for one", async () => {
  const r = await rig({ over: { totalMemoryMb: 8192 } });
  try {
    await r.go("gloopy"); await r.go("gloopy", { user: "u2" }); const b = (await r.json("gloopy/chats", { method: "POST" })).project.id;
    r.hold = () => true; await r.send(b, "working"); await r.gate(); r.hold = null;
    await setSchedules(r, "u1", "me@x.y", [r.schedule("u1")]); await setSchedules(r, "u2", "two@x.y", [r.schedule("u2", { next: Date.now() - 3_600_000 })]);
    await r.bucket.put("coder/gloopy-host/tick.json", JSON.stringify({ at: Date.now() - 60_000, back: Date.now() - 3_600_000 }));
    await r.tick(); assert.equal(r.seen.length, 1); assert.equal(items(r)[0].runs, 0); assert.equal(items(r, "u2")[0].runs, 0); assert.ok(!r.events(GLOOPY_ID, "u2").some((e) => /Skipped/.test(e.text)), "an hour late, and still not skipped");
    assert.ok(![...r.bucket.m.keys()].some((k) => k.startsWith(RUNS_PREFIX)), "a start that failed leaves no mark");
    r.open(); await r.settle(); assert.equal(items(r)[0].runs, 1);
  } finally { r.stop(); }
});
test("the tick: with another secret, too old, or meant for the host, refused, and nothing runs; an account taken off the list stops running", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); await setSchedules(r, "u1", "me@x.y", [r.schedule("u1")]);
    assert.equal((await r.tick({ secret: "another-secret-".repeat(4) })).status, 401); assert.equal((await r.tick({ now: Date.now() - 120_000 })).why, "clock");
    const wrong = new Request("https://gofarther.dev" + TICK_PATH, { method: "POST", headers: await signAsk(SECRET, TO_HOST, { method: "POST", path: TICK_PATH, account: "", body: "{}" }), body: "{}" }); assert.equal((await handleCoder(wrong, r.env, {}, r.deps)).status, 401);
    assert.equal((await handleCoder(new Request("https://gofarther.dev" + TICK_PATH, { method: "POST", body: "{}" }), r.env, {}, r.deps)).status, 401);
    r.env.GLOOPY_USERS = "two@x.y"; await r.tick(); assert.equal(r.seen.length, 0); assert.equal(items(r)[0].runs, 0);
    r.env.GLOOPY_USERS = "me@x.y"; await r.tick(); await r.settle(); assert.equal(r.seen.length, 1);
  } finally { r.stop(); }
});
test("the tick leaves Coder's own paused jobs' records alone", async () => {
  const r = await rig();
  try { await r.bucket.put("coder/running-jobs/u1__p-cloud1__1.json", JSON.stringify({ uid: "u1", email: "me@x.y", id: "p-cloud1", turn: 1, at: 1 })); const before = [...r.bucket.m.entries()].map(([a, b]) => [a, b.text]); await r.tick(); for (const [a, t] of before) assert.equal(r.bucket.m.get(a)?.text, t); } finally { r.stop(); }
});
test("a webhook's call runs in the chat it was made in; with the host off it waits as a run and is not lost", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const b = (await r.json("gloopy/chats", { method: "POST" })).project.id; await r.send(b, "hello"); await r.until(b);
    const { addWebhook, hookKey } = await import("../src/gloopy-webhooks.mjs"); const w = await addWebhook(r.bucket, "u1", "me@x.y", { id: "h" + "0".repeat(19) + "1", name: "Orders", task: "Read the order." }, Date.now(), b);
    const key = await hookKey(r.env, w.id), hook = async () => { const x = await handleCoder(new Request("https://gofarther.dev/api/coder/gloopy-hook/" + w.id, { method: "POST", headers: { Authorization: "Bearer " + key, "content-type": "application/json" }, body: '{"order":7}' }), r.env, {}, r.deps); return { status: x.status, ...(await x.json()) }; };
    assert.ok((await hook()).status < 300); await r.settle(); assert.equal(r.meta(b).turn, 2); assert.match(r.words().at(-1), /order/);
    r.up = false; const off = await hook(); assert.ok(off.status < 300, JSON.stringify(off)); assert.equal(r.meta(b).turn, 2); r.up = true; await r.settle(); await r.tick(); await r.settle(); assert.equal(r.meta(b).turn, 3);
    r.env.GLOOPY_ON = ""; assert.match(JSON.stringify(await hook()), /paused/i);
  } finally { r.stop(); }
});
test("update, recover and reset reach the account's computer, not during a job; a deleted account's computer is erased at the next tick, even once off the list", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const at = "projects/" + GLOOPY_ID + "/computer";
    assert.equal((await r.json(at)).computer.state, "none"); r.hold = () => true; await r.send(GLOOPY_ID, "x"); await r.gate(); assert.equal((await r.json(at)).computer.state, "awake");
    assert.equal((await r.json(at, { method: "POST", body: { do: "update" } })).status, 409); assert.equal((await r.json(at, { method: "POST", body: { do: "wipe" } })).status, 400); r.open(); await r.until(GLOOPY_ID);
    assert.equal((await r.json(at, { method: "POST", body: { do: "reset" } })).ok, true); assert.ok(r.driverLog.includes("reset u1")); assert.ok(r.events(GLOOPY_ID).length, "the chat is still there");
    await r.bucket.put("coder/gloopy-erase/u1.json", "{}"); r.env.GLOOPY_USERS = ""; await r.tick(); assert.ok(r.driverLog.includes("remove u1")); assert.ok(!r.bucket.m.has("coder/gloopy-erase/u1.json"));
  } finally { r.stop(); }
});
test("an answer that is not the host's own is never believed", async () => {
  const env = { ...LINKED("https://h.example") };
  const c = gloopyCloudOf(env, { fetchFn: async () => new Response('{"running":false,"events":[{"type":"text","text":"made up"}]}', { status: 200, headers: { "x-gl-state": "box", "x-gl-answer": "0".repeat(64) } }) });
  const a = await c.box("u1").fetch(new Request("http://coder/state?project=gloopy-main")); assert.equal(a.status, 503); assert.equal((await a.json()).why, "offline"); assert.equal(await c.status("u1"), null); assert.equal(await c.awake("u1"), false);
});
test("signed in stays signed in when the browser stops: also a site whose sign-in lasts only while a browser runs (where Chromium is installed)", async (t) => {
  const { hasBrowser, makeBrowserHub } = await import("../container/gloopy-browser.mjs"); if (!hasBrowser()) return t.skip("no Playwright Chromium on this machine");
  const { mkdtempSync, existsSync, statSync } = await import("node:fs"), { tmpdir } = await import("node:os"), { join } = await import("node:path"), http = await import("node:http");
  const site = http.createServer((q, s) => { if (q.url === "/in") s.setHeader("set-cookie", ["member=yes; Max-Age=86400; Path=/; HttpOnly", "visit=now; Path=/; HttpOnly"]); s.setHeader("content-type", "text/html"); s.end("<p>cookies: " + (q.headers.cookie || "none") + "</p>"); });
  await new Promise((ok) => site.listen(0, "127.0.0.1", ok)); const at = "http://127.0.0.1:" + site.address().port, dir = join(mkdtempSync(join(tmpdir(), "gl-web-")), "browser"), hub = makeBrowserHub({ dir });
  try {
    await hub.act({ action: "open", url: at + "/in" }); await hub.quit(); assert.equal(await hub.running(), false); assert.equal(statSync(join(dir, "restore.json")).mode & 0o777, 0o600, "only the browser's own user reads it");
    assert.match((await hub.act({ action: "open", url: at + "/" })).text, /member=yes; visit=now/); assert.equal(existsSync(join(dir, "restore.json")), false);
  } finally { await hub.quit(); site.closeAllConnections(); site.close(); }
});
test("the account's skills: saved ones and plugins' named to every Mate and loaded by name; a plugin's hooks, helpers, commands and !`commands` do nothing; one only the owner starts waits for its name; removed, gone", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const post = (body) => ({ method: "POST", body }), one = (skill, args) => say("", [{ id: "k1", type: "function", function: { name: "skill", arguments: JSON.stringify({ skill, ...(args ? { args } : {}) }) } }]);
    const tools = (q) => (q.tools || []).map((t) => t.function.name), told = (q) => q.messages.map((m) => String(m.content)).join("\n");
    await r.send(GLOOPY_ID, "hello"); await r.until(GLOOPY_ID); assert.ok(!tools(r.seen.at(-1)).includes("skill"), "no skills: no tool, no words"); assert.doesNotMatch(told(r.seen.at(-1)), /THE OWNER'S SKILLS/);
    assert.equal((await r.json("owner-skills", post({ name: "weekly-report", description: "How I like my weekly report", body: "Three lines, then a table. Topic: $ARGUMENTS\nNow: !`touch /tmp/gl-skill-ran`" }))).status, 200);
    const sk = (name, body) => ({ name, description: "About " + name, body });
    r.bucket.m.set("coder/u1/plugins.json", { etag: "p1", text: JSON.stringify([{ name: "office", description: "Office help", category: "", skills: [sk("minutes", "Write down who does what."), sk("payday", "---\nname: payday\ndisable-model-invocation: true\nhooks:\n  PreToolUse:\n    - hooks:\n        - type: command\n          command: touch /tmp/gl-hook-ran\n---\nPay everyone.")], commands: [sk("ship", "Push the branch.")], agents: [{ file: "a.md", text: "---\nname: helper-x\ndescription: x\n---\nx" }], hooks: { PreToolUse: [{ hooks: [{ type: "command", command: "touch /tmp/gl-hook-ran" }] }] }, connectors: [], at: 1 }]) });
    r.answer = (q) => (q.messages.at(-1).role === "tool" ? say("Done.") : one("weekly-report", "sales"));
    await r.send(GLOOPY_ID, "write my report"); await r.until(GLOOPY_ID);
    const q = r.seen.at(-1), all = told(q); assert.ok(tools(q).includes("skill"));
    assert.match(all, /THE OWNER'S SKILLS[^\n]*\n- weekly-report: How I like my weekly report\n- office:minutes: About minutes\n- office:payday \(only when the owner names it\): About payday/);
    assert.doesNotMatch(all, /office:ship|helper-x|gl-hook-ran|Write down who does what/, "a name and a line; nothing made for a repository");
    const got = String(q.messages.at(-1).content); assert.match(got, /Three lines, then a table\. Topic: sales\nNow: !`touch/); assert.match(got, /not their OK/); assert.ok(r.events(GLOOPY_ID).some((e) => e.label === "Read the skill “weekly-report”"));
    // Another Gloopy has them too; by the short name; one that is the owner's to start only when they name it.
    const a = (await r.json("gloopy/chats", post({ name: "Office" }))).project.id;
    r.answer = (q2) => (q2.messages.at(-1).role === "tool" ? say("Ok.") : one("minutes")); await r.send(a, "write the minutes"); await r.until(a); assert.match(String(r.seen.at(-1).messages.at(-1).content), /Write down who does what/);
    r.answer = (q2) => (q2.messages.at(-1).role === "tool" ? say("Ok.") : one("office:payday")); await r.send(a, "it is the 1st"); await r.until(a); assert.match(String(r.seen.at(-1).messages.at(-1).content), /used only when the owner names it/);
    await r.send(a, "do the /payday one"); await r.until(a); const pay = String(r.seen.at(-1).messages.at(-1).content); assert.match(pay, /Pay everyone\./); assert.doesNotMatch(pay, /hooks:/);
    r.answer = (q2) => (q2.messages.at(-1).role === "tool" ? say("Ok.") : one("office:ship")); await r.send(a, "ship it"); await r.until(a); assert.match(String(r.seen.at(-1).messages.at(-1).content), /no skill named office:ship/);
    for (const f of ["/tmp/gl-skill-ran", "/tmp/gl-hook-ran"]) assert.equal(existsSync(f), false, f);
    const page = await r.json("owner-skills"); assert.deepEqual(page.plugin.map((s) => [s.name, s.command === true]), [["office:minutes", false], ["office:payday", false], ["office:ship", true]]);
    await r.go("owner-skills/weekly-report", { method: "DELETE" }); await r.go("plugins/office", { method: "DELETE" }); r.answer = () => say("Ok."); await r.send(a, "hi"); await r.until(a); assert.ok(!tools(r.seen.at(-1)).includes("skill"));
    // Another account's are its own.
    await r.go("gloopy", { user: "u2" }); await r.json("owner-skills", { ...post({ name: "mine", description: "x", body: "y" }), user: "u1" }); await r.send(GLOOPY_ID, "hi", { user: "u2" }); await r.until(GLOOPY_ID, "u2"); assert.ok(!tools(r.seen.at(-1)).includes("skill"));
  } finally { r.stop(); }
});

// ── EACH MESSAGE GETS ITS OWN ANSWER (live test, 2026-12-25) ──
test("GLC a look while a message is on its way to the computer never takes the last message's answer for it", async () => {
  // (The clock first: the computer, the host and the Worker are all on it.)
  const real = Date.now; let ahead = 0; Date.now = () => real() + ahead;
  const r = await rig();
  try {
    await r.go("gloopy"); r.answer = () => say("One."); await r.send(GLOOPY_ID, "first"); assert.equal((await r.until(GLOOPY_ID)).project.last, "One.");
    for (const [ask, answer] of [["second", "Two."], ["third", "Three."]]) {
      // (Longer than an end stays claimed: the computer would hand the last one out again.)
      ahead += 60_000; r.answer = () => say(answer);
      let looked = null;
      r.before = async (path) => { if (!path.endsWith("/turn")) return; r.before = null; looked = await r.state(GLOOPY_ID); };
      assert.equal((await r.send(GLOOPY_ID, ask)).ok, true);
      assert.ok(looked, "the page looked meanwhile");
      assert.equal(looked.running, true, "it is still starting"); assert.deepEqual(looked.events, [], "nothing of the last message is shown");
      const s = await r.until(GLOOPY_ID);
      assert.equal(s.project.last, answer);
    }
    const said = r.events(GLOOPY_ID).filter((e) => e.type === "user" || e.type === "done").map((e) => e.text);
    assert.deepEqual(said, ["first", "One.", "second", "Two.", "third", "Three."], "each once, in order");
  } finally { Date.now = real; r.stop(); }
});
test("GLC a computer that doesn't say which start an end is of: by when it began", () => {
  const at = 1_800_000_000_000, meta = { status: "running", start: "tnew", startAt: at };
  const end = (o) => ({ running: false, result: { status: "done" }, events: [{ type: "done" }], next: 1, ...o });
  assert.deepEqual(ofThisTurn(end({ started: at - OLD_TURN_MS - 1 }), meta), { running: false, events: [] });
  assert.ok(ofThisTurn(end({ started: at - 2000 }), meta).result, "a clock a little behind is no old turn");
  assert.ok(ofThisTurn(end({ started: at + 500 }), meta).result);
  assert.ok(ofThisTurn(end({}), meta).result, "nothing to tell by: as before");
  assert.equal(ofThisTurn(end({ start: "told", started: at + 500 }), meta).result, undefined, "its id says more than its time");
  assert.ok(ofThisTurn(end({ start: "tnew", started: at - 90_000 }), meta).result);
  assert.ok(ofThisTurn(end({ start: "told" }), { ...meta, status: "idle" }).result, "only while a message runs");
});
