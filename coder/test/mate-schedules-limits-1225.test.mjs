// A MATE'S SCHEDULES, WATCHES AND WEB ADDRESSES AT THEIR LIMITS (2026-12-25): clock changes, days that don't exist, the most there can
// be, two changes at the same moment, and what is deleted. The real Worker, host and machine service; no network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { handleCoder } from "../src/coder-routes.mjs";
import { rig, say, sleep } from "./fixtures/mate-rig.mjs";
import * as S from "../container/gloopy-schedule.mjs";
import * as SS from "../src/gloopy-schedules.mjs";
import { cleanWebhook } from "../container/gloopy-schedule.mjs";
import { checkWatch, WATCHES_PER_MATE, PAGES_MAX } from "../container/gloopy-watch.mjs";
import { okHost } from "../container/coder-secrets.mjs";
import { watchesKey, startOnEvent, WATCH_DUE } from "../src/gloopy-watches.mjs";
import { addWebhook, readWebhooks, removeWebhook, hookKey } from "../src/gloopy-webhooks.mjs";
import { keepRoutine, answerRoutine } from "../src/mate-routines.mjs";

process.env.MATE_EVENTS = "on"; // (web addresses, not offered for now, are tried as they are where they are)
const G = "gloopy-main", ME = { id: "u1", email: "me@x.y" }, MIN = 60_000, HOUR = 60 * MIN;
const call = (name, args) => ({ id: "c" + Math.random().toString(36).slice(2), type: "function", function: { name, arguments: JSON.stringify(args) } });
const day = (o = {}) => ({ name: "News", task: "Read the news.", time_zone: "UTC", every: "day", time: "09:00", ...o });
const kept = (r) => SS.readSchedules(r.bucket, "u1");
const post = (r, body, user) => r.json("projects/" + G + "/schedules", { method: "POST", body, user });
const mate = async (r, name) => (await r.json("gloopy/chats", { method: "POST", body: { name, job: "x" } })).project.id;
/** `n` schedules of a Mate, put there at once. */
const fill = (r, n, chat) => SS.changeSchedules(r.bucket, "u1", ME.email, (d) => { for (let i = 0; i < n; i++) SS.addSchedule(d, S.checkSchedule(day({ name: "J" + i })), Date.now(), chat); });
/** Runs wait their turn when the bucket is slow: every read answers a moment later, so two writers read the same thing. */
const slow = (r) => { const get = r.bucket.get.bind(r.bucket); r.bucket.get = async (...a) => { const o = await get(...a); await sleep(3); return o; }; return () => { r.bucket.get = get; }; };

test("SL1 a time the clock change skips is moved on, never back, in every zone; one that comes twice runs once", () => {
  for (const [z, d, want] of [["America/New_York", [2026, 3, 8, 2, 30], "Sun 8 Mar, 03:30"], ["America/Los_Angeles", [2026, 3, 8, 2, 30], "Sun 8 Mar, 03:30"], ["Europe/Berlin", [2026, 3, 29, 2, 30], "Sun 29 Mar, 03:30"], ["Europe/Lisbon", [2026, 3, 29, 1, 30], "Sun 29 Mar, 02:30"], ["America/Santiago", [2026, 9, 6, 0, 15], "Sun 6 Sept, 01:15"], ["Australia/Lord_Howe", [2026, 10, 4, 2, 15], "Sun 4 Oct, 02:45"]]) assert.equal(S.whenLocal(S.zoned(...d, z), z), want, z);
  // Every day for ten days over each change: one run a day, at its time but for the one that is not there.
  for (const [tz, time, from] of [["America/New_York", "02:30", "2026-03-03T12:00Z"], ["America/New_York", "01:30", "2026-10-28T12:00Z"], ["Europe/Berlin", "02:30", "2026-10-20T12:00Z"], ["America/Santiago", "00:15", "2026-09-01T12:00Z"], ["Asia/Kathmandu", "05:45", "2026-03-01T12:00Z"]]) {
    let t = Date.parse(from); const days = new Set(); let off = 0;
    for (let i = 0; i < 10; i++) { t = S.nextRun({ every: "day", time, tz }, t); const p = S.localParts(t, tz); days.add(p.m + "-" + p.d); off += String(p.h).padStart(2, "0") + ":" + String(p.mi).padStart(2, "0") === time ? 0 : 1; }
    assert.equal(days.size, 10, tz + " " + time); assert.ok(off <= 1);
  }
  // Only on Sundays, on the Sunday of the change: that Sunday, not the Saturday before.
  assert.equal(S.whenLocal(S.nextRun({ every: "week", days: ["sun"], time: "00:15", tz: "America/Santiago" }, Date.parse("2026-09-03T12:00Z")), "America/Santiago"), "Sun 6 Sept, 01:15");
});

test("SL2 every kind of time at its limits: the edge is taken, one past it is refused in words, and a day that is not there is no day", () => {
  const now = Date.parse("2026-12-25T12:00:00Z"), ok = (o) => S.checkSchedule({ name: "N", task: "T", time_zone: "UTC", ...o }, now);
  for (const o of [{ in_minutes: 2 }, { in_minutes: 10080 }, { at: "2027-02-28 09:00" }, { at: "2027-12-26 12:00" }, { every: "hours", hours: 1 }, { every: "hours", hours: 12 }, { every: "day", time: "00:00" }, { every: "day", time: "23:59" }, { every: "week", days: ["mon", "mon", "sun"], time: "8:05" }, { every: "month", day: 1, time: "08:00" }, { every: "month", day: 28, time: "08:00" }, { every: "day", time: "13:00", until: "2026-12-25" }]) assert.ok(S.nextRun(ok(o), now) > now, JSON.stringify(o));
  for (const [o, why] of [[{ in_minutes: 1 }, /5 to 10080/], [{ in_minutes: 10081 }, /5 to 10080/], [{ in_minutes: "soon" }, /5 to 10080/], [{ at: "2027-02-31 09:00" }, /no such day/], [{ at: "2027-13-01 09:00" }, /no such day/], [{ at: "2027-01-05 25:00" }, /no such day/], [{ at: "2027-01-05 09:60" }, /no such day/], [{ at: "2027-12-27 12:01" }, /at most a year/], [{ at: "2026-12-25 11:00" }, /has passed/], [{ at: "tomorrow" }, /local date/],
    [{ every: "hours", hours: 0 }, /1 to 12/], [{ every: "hours", hours: 13 }, /1 to 12/], [{ every: "day", time: "24:00" }, /give time/], [{ every: "week", time: "08:00", days: [] }, /give days/], [{ every: "month", time: "08:00", day: 29 }, /1 to 28/], [{ every: "month", time: "08:00", day: 0 }, /1 to 28/], [{ every: "year", time: "08:00" }, /every/], [{}, /in_minutes or at/], [{ every: "day", time: "08:00", until: "2027-02-31" }, /no such day/], [{ every: "day", time: "08:00", until: "2026-12-24" }, /has passed/], [{ every: "day", time: "08:00", time_zone: "Mars/Base" }, /time_zone/]]) assert.throws(() => ok(o), why, JSON.stringify(o));
});

test("SL3 a task too long is refused with its length, never cut; names keep their letters and emoji", async () => {
  const long = "x".repeat(2001), now = Date.now();
  assert.equal(S.checkSchedule(day({ task: "x".repeat(2000) })).task.length, 2000); assert.throws(() => S.checkSchedule(day({ task: long })), /2,000 characters, and it has 2,001/);
  assert.throws(() => checkWatch({ kind: "page", url: "https://a.example.com", task: long }, { now, okHost }), /too long/);
  assert.equal(S.checkSchedule(day({ name: "👩‍🚀 می‌خواهم\u202e" })).name, "👩‍🚀 می‌خواهم"); assert.equal(S.checkSchedule(day({ name: "a".repeat(59) + "😀😀" })).name, "a".repeat(59) + "😀"); assert.equal(S.checkSchedule(day({ task: "One\n\tتقرير می‌خواهم 👩‍🚀" })).task, "One\n\tتقرير می‌خواهم 👩‍🚀");
  assert.equal(cleanWebhook({ name: "👩‍🚀", task: "x" }).name, "👩‍🚀");
  const r = await rig();
  try {
    await r.go("gloopy"); const no = await post(r, { add: { chat: G, ...day({ task: long }) } }); assert.equal(no.status, 400); assert.match(no.error, /too long/); assert.equal((await kept(r)).items.length, 0);
    // The Mate is told the same, for a schedule and for a web address.
    let n = 0; r.answer = () => (n++ ? say("Too long.") : say("", [call("schedule", { action: "add", ...day({ task: long }) }), call("webhook", { action: "add", name: "Orders", task: long })]));
    await r.send(G, "Do it every day"); await r.until(G); const told = r.seen.at(-1).messages.filter((m) => m.role === "tool").map((m) => String(m.content)); assert.equal(told.filter((t) => /^error: The task is too long/.test(t)).length, 2, told.join("\n"));
  } finally { r.stop(); }
});

test("SL4 fifty for each Mate: the 51st is refused for that Mate alone, nothing of a full account is lost, and its own are all shown to it", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const ids = [G]; for (let i = 0; i < 21; i++) ids.push(await mate(r, "M" + i));
    for (const id of ids) await fill(r, 50, id);
    assert.equal((await kept(r)).items.length, 1100, "all kept");
    const no = await post(r, { add: { chat: ids[1], ...day() } }); assert.equal(no.status, 400); assert.match(no.error, /50 schedules already/);
    // One of them switched off: all the others are still there after the write.
    const [one] = (await kept(r)).items; assert.equal((await post(r, { pause: one.id })).status, 200); assert.equal((await kept(r)).items.length, 1100);
    // The 50th can be found by the Mate itself, and stopped by it; and a full Mate is told so though others' come after.
    const mine = (await kept(r)).items.filter((x) => x.chat === ids[3]); let step = 0;
    r.answer = () => [say("", [call("schedule", { action: "add", ...day() })]), say("", [call("schedule", { action: "list" })]), say("Done.")][step++] || say("ok");
    await r.send(ids[3], "One more please"); await r.until(ids[3]); const told = r.seen.at(-1).messages.filter((m) => m.role === "tool").map((m) => String(m.content));
    assert.match(told[0], /you have 50 schedules already/); assert.ok(told[1].includes(mine[49].id), "its last one is listed"); assert.match(told[1], /another Mate's/);
    // One less, and there is room again: another Mate's 50 are not counted as its own.
    await post(r, { remove: mine[0].id }); step = 0; r.answer = () => [say("", [call("schedule", { action: "add", ...day({ name: "Room" }) })]), say("Done.")][step++] || say("ok");
    await r.send(ids[3], "Every day at nine read me the news"); await r.until(ids[3]); assert.doesNotMatch(String(r.seen.flatMap((q) => q.messages).filter((m) => m.role === "tool").at(-1).content), /50 schedules already/);
  } finally { r.stop(); }
});

test("SL5 a shared Mate's schedules and a suggested routine count for the Mate they are for, not the first one", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const b = await mate(r, "Bea"); await fill(r, 1, b); await fill(r, 50, G);
    const s = (await kept(r)).items.find((x) => x.chat === b), l = await r.json("gloopy/share", { method: "POST", body: { chat: b, schedules: [s.id] } }); assert.equal(l.status, 200, l.error);
    const a = await r.json("gloopy/share/" + l.link.id + "/add", { method: "POST", body: { tz: "UTC" } }); assert.deepEqual([a.status, a.late], [200, 0]); assert.deepEqual((await kept(r)).items.filter((x) => x.chat === a.project.id).map((x) => x.paused), [true]);
    const spec = S.checkSchedule(day({ name: "Weekly look", task: "Look at the numbers of the week." })), one = { id: "r" + "a".repeat(10), ...spec };
    assert.equal(await keepRoutine(r.bucket, "u1", b, one), true); const two = await Promise.all([answerRoutine(r.bucket, ME, { id: one.id, do: "add" }), answerRoutine(r.bucket, ME, { id: one.id, do: "add" })]);
    assert.deepEqual(two.map((x) => x.status).sort(), [200, 409], "pressed twice, added once"); assert.equal((await kept(r)).items.filter((x) => x.chat === b && x.name === "Weekly look").length, 1);
    // Full: said, and the suggestion is still there to add once there is room.
    await fill(r, 48, b); const six = { ...one, id: "r" + "b".repeat(10), name: "Rent", task: "Pay attention to the rent day." }; assert.equal(await keepRoutine(r.bucket, "u1", b, six), true);
    const full = await answerRoutine(r.bucket, ME, { id: six.id, do: "add" }); assert.equal(full.status, 409); assert.match(full.body.error, /50 schedules/); await post(r, { remove: (await kept(r)).items.find((x) => x.chat === b).id }); assert.equal((await answerRoutine(r.bucket, ME, { id: six.id, do: "add" })).status, 200);
    // Moved to a Mate that is full: refused, and it stays where it was.
    const c = (await kept(r)).items.find((x) => x.chat === a.project.id), mv = await post(r, { edit: { id: c.id, chat: G } }); assert.equal(mv.status, 400); assert.match(mv.error, /50 schedules already/); assert.equal((await kept(r)).items.find((x) => x.id === c.id).chat, a.project.id);
    // More than a link holds is said, not left off.
    await fill(r, 11, a.project.id); const eleven = (await kept(r)).items.filter((x) => x.chat === a.project.id).slice(0, 11).map((x) => x.id), too = await r.json("gloopy/share", { method: "POST", body: { chat: a.project.id, schedules: eleven } }); assert.equal(too.status, 400); assert.match(too.error, /at most 10 schedules/);
    assert.equal((await r.json("gloopy/share", { method: "POST", body: { chat: a.project.id, schedules: eleven.slice(1) } })).link.mate.schedules.length, 10);
  } finally { r.stop(); }
});

test("SL6 changes at the same moment are all kept: six added at once, and a switch pressed while one is added", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); await fill(r, 1); const [old] = (await kept(r)).items, fast = slow(r);
    const all = await Promise.all([...Array.from({ length: 6 }, (_, i) => post(r, { add: { chat: G, ...day({ name: "At once " + i }) } })), post(r, { pause: old.id })]); fast();
    assert.deepEqual(all.map((x) => x.status), Array(7).fill(200)); const d = await kept(r); assert.equal(d.items.length, 7); assert.equal(d.items.find((x) => x.id === old.id).paused, true);
    // The next run is known: the record that says when follows the last change.
    assert.equal(r.bucket.read(SS.DUE_PREFIX + "u1.json").next, Math.min(...d.items.filter((x) => !x.paused).map((x) => x.next)));
    // The limit holds at the same moment too.
    await fill(r, 42); const f2 = slow(r), last = await Promise.all([1, 2, 3].map(() => post(r, { add: { chat: G, ...day() } }))); f2(); assert.deepEqual(last.map((x) => x.status).sort(), [200, 400, 400]); assert.equal((await kept(r)).items.length, 50);
  } finally { r.stop(); }
});

test("SL7 web addresses: five calls at once while Mate is busy all wait, the sixth is told to try again, and one removed stays removed", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const id = (n) => "h" + String(n).padStart(20, "0");
    const w = await addWebhook(r.bucket, "u1", ME.email, { id: id(1), name: "Orders", task: "Read it." }), key = await hookKey(r.env, w.id); assert.ok(key);
    const send = (h, k) => handleCoder(new Request("https://gofarther.dev/api/coder/gloopy-hook/" + h, { method: "POST", headers: { Authorization: "Bearer " + k, "content-type": "application/json" }, body: '{"n":1}' }), r.env, {}, r.deps).then((x) => x.status);
    r.hold = () => true; await r.send(G, "Work"); await r.gate(); const fast = slow(r); assert.deepEqual((await Promise.all([1, 2, 3, 4, 5].map(() => send(w.id, key)))), [202, 202, 202, 202, 202]); fast();
    assert.equal((await kept(r)).items.filter((x) => x.event).length, 5, "each one that was told it waits does wait"); assert.equal(await send(w.id, key), 429); assert.equal((await readWebhooks(r.bucket, "u1"))[0].calls, 6);
    assert.equal(await send(w.id, "gk_wrong"), 401); assert.ok((await send(id(9), key)) >= 400);
    // Taken away while calls come in: gone, and it stays gone.
    const f2 = slow(r); await Promise.all([send(w.id, key), removeWebhook(r.bucket, "u1", w.id), send(w.id, key)]); f2(); assert.deepEqual(await readWebhooks(r.bucket, "u1"), []); assert.ok((await send(w.id, key)) >= 400);
    // Ten and no more, though twelve are asked for at once; an address that was refused answers nothing.
    const f3 = slow(r), made = await Promise.all(Array.from({ length: 12 }, (_, i) => addWebhook(r.bucket, "u1", ME.email, { id: id(20 + i), name: "N" + i, task: "x" }))); f3(); assert.equal(made.filter(Boolean).length, 10); assert.equal((await readWebhooks(r.bucket, "u1")).length, 10);
    const refused = id(20 + made.findIndex((x) => !x)); assert.ok((await send(refused, await hookKey(r.env, refused))) >= 400);
  } finally { r.stop(); }
});

test("SL8 twenty runs in an hour and not one more, whatever else is written in the history; the next hour goes on", () => {
  const now = Date.parse("2026-12-25T10:00:00Z"), data = { items: [], day: "", runs: 0, log: [] }, it = { id: "s1aaaa", name: "Hook", event: { hook: "h" + "1".repeat(20) } };
  for (let i = 0; i < 20; i++) { assert.equal(SS.runsLeft(data, now + i), true); SS.countRun(data, it, now + i); }
  assert.equal(SS.runsLeft(data, now + 30), false); for (let i = 0; i < 25; i++) SS.logRun(data, it, "skipped", "busy", now + 40 + i);
  assert.equal(SS.runsLeft(data, now + 100), false, "skipped ones don't push the runs out of the count"); assert.equal(SS.runsLeft(data, now + HOUR + 1), true); assert.equal(SS.runsLeft(data, now + HOUR - 1), false);
  data.runs = 99; assert.equal(SS.runsLeft(data, now + 2 * HOUR), true); data.runs = 100; assert.equal(SS.runsLeft(data, now + 2 * HOUR), false); assert.equal(SS.runsLeft(data, now + 24 * HOUR), true, "a new day");
});

test("SL9 a Mate's own wake-ups are five each: one-time jobs the person set, and other Mates' wake-ups, are not counted", () => {
  const now = Date.now(), once = (name, m) => S.checkSchedule({ name, task: "x", time_zone: "UTC", in_minutes: m }, now), data = { items: [], log: [] }, B = "gloopy-chat-" + "b".repeat(12);
  for (let i = 0; i < 5; i++) SS.addSchedule(data, once("Mine " + i, 30 + i), now); assert.equal(SS.addWakeups(data, Array.from({ length: 5 }, (_, i) => once("W" + i, 10 + i)), now), 5); assert.equal(SS.addWakeups(data, [once("Six", 9)], now), 0);
  assert.equal(SS.addWakeups(data, [once("B1", 9)], now, B), 1); const told = SS.schedulesForTurn(data, B); assert.deepEqual([told[0].name, told[0].other, told[1].other], ["B1", undefined, true]);
});

test("SL10 what a watch finds past the hour's runs waits its turn; with too much waiting the person is told in the chat", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const w = { id: "w" + "1".repeat(10), kind: "page", url: "https://a.example.com/", on: ["appears"], text: "In stock", again: false, name: "Jacket", task: "Say it is back.", chat: G }, coder = async () => { throw new Error("nothing may start"); };
    await SS.changeSchedules(r.bucket, "u1", ME.email, (d) => { for (let i = 0; i < 20; i++) SS.countRun(d, { id: "s" + i + "aaaa", name: "x" }, Date.now()); });
    const go = () => startOnEvent(r.env, { uid: "u1", email: ME.email, coder, w, data: "In stock", now: Date.now() });
    assert.equal(await go(), "queued"); assert.equal((await kept(r)).items[0].event.data, "In stock"); await r.tick(); assert.equal(r.seen.length, 0, "not in this hour");
    // An hour on it runs, though more than half an hour late.
    r.skewed = Date.now() + HOUR + MIN; const out = await SS.runGloopySchedules(r.env, { coder: async (q) => { r.sent = await q.json(); return new Response("{}"); } }, r.skewed); assert.equal(out.started, 1); assert.match(r.sent.text, /Say it is back/);
    await SS.changeSchedules(r.bucket, "u1", ME.email, (d) => { for (let i = 0; i < 20; i++) SS.countRun(d, { id: "s" + i + "bbbb", name: "x" }, Date.now()); });
    for (let i = 0; i < 20; i++) assert.equal(await go(), "queued"); assert.equal(await go(), "full"); assert.match(r.events(G).at(-1).text, /Skipped “Jacket”: it happened, but too much was waiting/);
    assert.equal(await go(), "full"); assert.match(r.events(G).at(-1).text, /Skipped 2 things that happened/, "one line that counts");
  } finally { r.stop(); }
});

test("SL11 watches: eight for a Mate and five pages in all, also at the same moment; one that is off stays off when changed; a deleted Mate's go with it", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); r.world = async (u) => (u.startsWith("https://shop.example.com/") ? new Response("<h1>Blue jacket, size M</h1><p>Sold out for now</p>", { headers: { "content-type": "text/html" } }) : null);
    const b = await mate(r, "Bea"), ask = (o) => r.json("projects/" + G + "/watches", { method: "POST", body: o }), add = (n, chat = G) => ask({ action: "add", chat, kind: "page", url: "https://shop.example.com/" + n, task: "Say so.", text: "In stock" });
    for (let i = 0; i < PAGES_MAX - 1; i++) assert.equal((await add(i, b)).status, 200); const fast = slow(r), two = await Promise.all([add(8, b), add(9, b)]); fast();
    assert.deepEqual(two.map((x) => x.status).sort(), [200, 400]); assert.match(two.find((x) => x.status === 400).error, /At most 5 pages/); const l = r.bucket.read(watchesKey("u1")).items; assert.equal(l.length, PAGES_MAX);
    // Eight of one Mate: the rest here are mail watches, put as kept.
    await r.bucket.put(watchesKey("u1"), JSON.stringify({ items: [...l, ...Array.from({ length: WATCHES_PER_MATE - PAGES_MAX }, (_, i) => ({ ...l[0], id: "wmail" + String(i).padStart(6, "0"), kind: "mail", on: ["new"] }))] })); assert.match((await add(1, b)).error, /at most 8 things/); assert.match((await add(1)).error, /At most 5 pages/);
    // Off, changed, still off.
    await ask({ action: "pause", id: l[0].id }); const e = await ask({ action: "edit", id: l[0].id, chat: b, text: "Back" }); assert.equal(e.watch.paused, true); assert.equal(e.watch.text, "Back"); const on = await ask({ action: "resume", id: l[0].id }); assert.equal(on.watch.paused, undefined);
    const other = await r.json("projects/" + G + "/watches", { method: "POST", user: "u2", body: { action: "remove", id: l[0].id } }); assert.notEqual(other.status, 200, "another account"); assert.equal(r.bucket.read(watchesKey("u1")).items.length, 8);
    assert.equal((await r.json("projects/" + b, { method: "DELETE" })).status, 200); assert.deepEqual(r.bucket.read(watchesKey("u1")).items, []); assert.equal(r.bucket.read(WATCH_DUE + "u1.json"), null); assert.deepEqual([...r.bucket.m.keys()].filter((k) => /\/watch-w/.test(k)), []); assert.equal((await add(1)).status, 200, "there is room again");
  } finally { r.stop(); }
});
