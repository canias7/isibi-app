// A MATE'S SCHEDULES, WEB ADDRESSES, WATCHES, QUESTIONS AND OTHER MATES, TRIED AT WHAT NOBODY HAD TRIED (2026-12-26). The real Worker,
// host and machine service with a scripted model; no network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rig, say } from "./fixtures/mate-rig.mjs";
import * as S from "../container/gloopy-schedule.mjs";
import * as SS from "../src/gloopy-schedules.mjs";
import { checkWatch } from "../container/gloopy-watch.mjs";
import { watchAsk, watchesKey, WATCH_DUE } from "../src/gloopy-watches.mjs";
import { okHost } from "../container/coder-secrets.mjs";

const G = "gloopy-main", MIN = 60_000;
const call = (name, args) => ({ id: "c" + Math.random().toString(36).slice(2), type: "function", function: { name, arguments: JSON.stringify(args) } });
const day = (o = {}) => ({ name: "News", task: "Read the news.", time_zone: "UTC", every: "day", time: "09:00", ...o });
const kept = async (r) => (await SS.readSchedules(r.bucket, "u1")).items;
const post = (r, body) => r.json("projects/" + G + "/schedules", { method: "POST", body });
const allow = (r, set = { schedule: "allow", wake: "allow", events: "allow", t_resched: "allow" }) => r.json("projects/" + G + "/permissions", { method: "POST", body: { set } });
/** One turn whose model makes these calls, one list a step (a function: made from the answers so far). → what each call was answered. */
async function turn(r, steps, { id = G, text = "Please do it" } = {}) {
  steps = [[call("tool_search", { query: "select:schedule,webhook,watch,new_gloopy,ask_user,coder", max_results: 10 })], ...steps];
  let i = 0; const from = r.seen.length, answers = () => { const q = r.seen.slice(from).findLast((x) => (x.tools || []).length); if (!q) return []; const m = q.messages, at = m.findLastIndex((x) => x.role === "user" && String(x.content).includes(text)); return m.slice(at + 1).filter((x) => x.role === "tool").map((x) => String(x.content)); };
  r.answer = (q) => { if (!(q.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}'); const s = steps[i++]; return s ? say("", typeof s === "function" ? s(answers().slice(1)) : s) : say("Done."); };
  await r.send(id, text); await r.until(id); return answers().slice(1);
}
const with_ = async (fn) => { const r = await rig(); try { await r.go("gloopy"); await allow(r); await fn(r); } finally { r.stop(); } };
const edit = (id, o) => call("schedule", { action: "edit", id, ...o });

test("D1 a new time alone keeps everything else: a long task whole, the last day, the days; and the person's own change on the page keeps the last day", () => with_(async (r) => {
  const task = "Step. ".repeat(200).trim() + " THE END";
  await post(r, { add: { chat: G, ...day({ task, until: "2027-06-30" }) } });
  const [a] = await kept(r), said = await turn(r, [[edit(a.id, { time: "08:00" })]]); assert.match(said[0], /^changed/);
  let [b] = await kept(r); assert.equal(b.time, "08:00"); assert.equal(b.task, task, "not cut"); assert.equal(b.until, a.until, "its last day stays");
  assert.equal((await post(r, { edit: { id: a.id, every: "weekday", time: "07:00", name: "News", task } })).status, 200);
  [b] = await kept(r); assert.deepEqual([b.every, b.time, b.until], ["weekday", "07:00", a.until]);
  // Read whole before a part of it is changed; the list alone says where it is cut. No last day when asked.
  const l = await turn(r, [[call("schedule", { action: "list" }), call("schedule", { action: "list", id: a.id }), call("schedule", { action: "list", id: "snope" }), edit(a.id, { until: "none" })]]);
  assert.match(l[0], /…$/); assert.match(l[1], /THE END$/); assert.match(l[2], /^error: no schedule has that id/); assert.equal((await kept(r))[0].until, undefined);
}));

test("D2 new days, a day of the month, hours or a time zone alone change how it repeats, and what does nothing is refused in words", () => with_(async (r) => {
  await post(r, { add: { chat: G, ...day() } }); const [{ id }] = await kept(r), now = async () => { const [x] = await kept(r); return [x.every, x.time, x.days || x.day || x.hours, x.tz]; };
  for (const [o, want] of [[{ days: ["mon", "thu"] }, ["week", "09:00", ["mon", "thu"], "UTC"]], [{ time_zone: "Asia/Tokyo" }, ["week", "09:00", ["mon", "thu"], "Asia/Tokyo"]], [{ days: "Tuesday and fri" }, ["week", "09:00", ["tue", "fri"], "Asia/Tokyo"]], [{ day: 15 }, ["month", "09:00", 15, "Asia/Tokyo"]], [{ every: "weekday" }, ["weekday", "09:00", undefined, "Asia/Tokyo"]], [{ hours: 3 }, ["hours", undefined, 3, "Asia/Tokyo"]]]) { const [said] = await turn(r, [[edit(id, o)]]); assert.match(said, /^changed/, JSON.stringify(o) + said); assert.deepEqual(await now(), want); }
  const bad = [[edit(id, { time: "10:00" }), /takes no time/], [call("schedule", { action: "add", ...day({ days: ["mon"] }) }), /every: week/], [call("schedule", { action: "add", ...day({ every: "week", days: "mon-fri" }) }), /“mon-fri” is not a day/], [call("schedule", { action: "add", ...day({ every: "week", days: ["mon", "funday"] }) }), /“funday” is not a day/], [call("schedule", { action: "add", name: "A", task: "x", time_zone: "UTC", every: "hours", hours: 1.5 }), /whole number/], [call("schedule", { action: "add", ...day({ every: "month", day: 15.5 }) }), /1 to 28/], [call("schedule", { action: "add", ...day({ at: "2027-01-05 09:00" }) }), /either once .* or repeating/]];
  const said = await turn(r, [bad.map((x) => x[0])]); bad.forEach(([, re], i) => { assert.match(said[i], /^error/); assert.match(said[i], re); }); assert.equal((await kept(r)).length, 1);
}));

test("D3 what it changed earlier in the same turn is seen by the next step: two changes both hold, the list is up to date, the same one is not made twice", () => with_(async (r) => {
  await post(r, { add: { chat: G, ...day() } }); const [{ id }] = await kept(r);
  const said = await turn(r, [[edit(id, { time: "08:00" })], [edit(id, { name: "Morning news" })], [edit(id, { days: ["sat"] })], [call("schedule", { action: "add", ...day({ name: "Weather", task: "Look at the weather." }) })], [call("schedule", { action: "add", ...day({ name: "The weather", task: "Look at the weather." }) }), call("schedule", { action: "add", ...day({ name: "Tides", task: "Look at the tides." }) }), call("schedule", { action: "list" })],
    (a) => [call("schedule", { action: "remove", id: /- (new\d+) · Tides/.exec(a.at(-1))[1] })], [call("schedule", { action: "pause", id }), call("schedule", { action: "list" })]]);
  assert.match(said[4], /^error: you have that one already/); assert.match(said[6], new RegExp("- " + id + " · Morning news · every Saturday at 08:00")); assert.match(said[6], /Weather · every day/); assert.match(said.at(-1), /Morning news .* paused/); assert.doesNotMatch(said.at(-1), /Tides/);
  const l = await kept(r); assert.deepEqual(l.map((x) => [x.name, x.every, x.time, !!x.paused]), [["Morning news", "week", "08:00", true], ["Weather", "day", "09:00", false]]);
  // Web addresses the same.
  const w = await turn(r, [[call("webhook", { action: "add", name: "Orders", task: "Read it." }), call("webhook", { action: "add", name: "Issues", task: "Read it." }), call("webhook", { action: "list" })], (a) => [call("webhook", { action: "remove", id: /- (h\w+) · Issues/.exec(a.at(-1))[1] }), call("webhook", { action: "list" })]]);
  assert.match(w[2], /Orders[^]*Issues/); assert.doesNotMatch(w[4], /Issues/); assert.deepEqual(r.bucket.read("coder/u1/gloopy/webhooks.json").map((x) => x.name), ["Orders"]);
}));

test("D4 thirty paused in one message are all paused", () => with_(async (r) => {
  await SS.changeSchedules(r.bucket, "u1", "me@x.y", (d) => { for (let i = 0; i < 30; i++) SS.addSchedule(d, S.checkSchedule(day({ name: "J" + i })), Date.now(), G); });
  const all = (await kept(r)).map((x) => x.id); await turn(r, [all.map((id) => call("schedule", { action: "pause", id }))]); assert.equal((await kept(r)).filter((x) => x.paused).length, 30);
}));

test("D5 many at the same minute all run, one after another, however long each takes; one held up by the person's own work for half an hour is still skipped", async () => {
  const r = await rig(); try {
    await r.go("gloopy"); let now = Date.parse("2026-12-26T09:00:00Z"); await SS.changeSchedules(r.bucket, "u1", "me@x.y", (d) => { for (let i = 0; i < 6; i++) d.items.push({ ...r.schedule("u1", { name: "J" + i, next: now }) }); });
    const ran = [], meta = "coder/u1/" + G + "/meta.json", set = async (status) => r.bucket.put(meta, JSON.stringify({ ...r.meta(G), status }));
    const deps = { coder: async (q) => { ran.push((await q.json()).scheduled.name); await set("running"); return new Response("{}"); } };
    // (Each takes 12 minutes: the last begins an hour after its time.)
    for (let m = 0; m < 75; m++, now += MIN) { if (m % 12 === 11) await set("idle"); await SS.runGloopySchedules(r.env, deps, now); }
    assert.deepEqual(ran, ["J0", "J1", "J2", "J3", "J4", "J5"]); assert.equal((await SS.readSchedules(r.bucket, "u1")).log.filter((e) => e.result === "skipped").length, 0);
    await set("running"); now = Date.parse("2026-12-27T09:00:00Z"); for (let m = 0; m < 32; m++, now += MIN) await SS.runGloopySchedules(r.env, deps, now); assert.match(r.events(G).at(-1).text, /Skipped “J\d”.*busy with another message/);
  } finally { r.stop(); }
});

// ── WATCHES ──
const SITE = "https://shop.example.com/jacket";
const htmlOf = (words) => "<html><body><h1>Blue jacket</h1><p>A page with some words on it.</p><p>" + words + "</p></body></html>";
/** A Mate whose web is `r.page`: words, or a function that makes the answer. */
const watching = (fn) => with_(async (r) => {
  r.page = "Sold out"; r.world = async (u) => (u === SITE ? (typeof r.page === "function" ? r.page() : new Response(htmlOf(r.page), { headers: { "content-type": "text/html" } })) : null);
  r.ask = (b) => watchAsk(r.env, r.bucket, { uid: "u1", email: "me@x.y", chat: G, page: true }, b, { fetchFn: r.deps.fetchFn });
  r.kept = () => r.bucket.read(watchesKey("u1")).items;
  r.later = async () => { const k = watchesKey("u1"), d = r.bucket.read(k); for (const w of d.items) w.next = 1; await r.bucket.put(k, JSON.stringify(d)); await r.bucket.put(WATCH_DUE + "u1.json", JSON.stringify({ ...r.bucket.read(WATCH_DUE + "u1.json"), next: 1 })); return (await r.tick()).watches; };
  await fn(r);
});

test("D6 only its task, its name or how often changed: a watch goes on from its last look, and what came meanwhile still starts it", () => watching(async (r) => {
  const { watch } = await r.ask({ action: "add", kind: "page", url: SITE, text: "In stock", task: "Say it is back." }); assert.ok(watch.id);
  r.page = "In stock"; const e = await r.ask({ action: "edit", id: watch.id, task: "Say it is back, with the price.", minutes: 60 }); assert.equal(e.ok, true, e.error); assert.equal(e.watch.minutes, 60);
  assert.equal((await r.later()).found, 1, "the words that came before the change are news"); await r.until(G); assert.match(r.words().join("\n"), /Say it is back, with the price/);
  // One that goes on, changed while its page is down or already says the words: taken, not refused.
  const b = (await r.ask({ action: "add", kind: "page", url: SITE, on: ["changed"], task: "Say what changed." })).watch, before = r.kept().find((w) => w.id === b.id);
  r.page = () => new Response("no", { status: 500 }); assert.equal((await r.ask({ action: "edit", id: b.id, name: "Jacket" })).ok, true); assert.equal(r.kept().find((w) => w.id === b.id).at, before.at);
  assert.match((await r.ask({ action: "edit", id: b.id, text: "price" })).error, /didn't answer/, "what it looks for changed: looked at again"); assert.equal((await r.ask({ action: "resume", id: b.id })).ok, true, "already on");
  assert.match((await r.ask({ action: "pause", id: watch.id })).error, /ended already/);
}));

test("D7 a page in other letters: its own charset, accents written as names, curly quotes; what cannot be done is said, not half done", () => watching(async (r) => {
  const latin = (words, head = "") => new Response(Uint8Array.from(Buffer.from("<html>" + head + "<body><p>A page with some words on it.</p><p>" + words + "</p></body></html>", "latin1")), { headers: { "content-type": head ? "text/html" : "text/html; charset=ISO-8859-1" } });
  for (const [page, text] of [[() => latin("Disponible a\u00fan en almac\u00e9n"), "aún en almacén"], [() => latin("D\u00e9j\u00e0 l\u00e0", '<head><meta charset="windows-1252"></head>'), "déjà là"], ["D&eacute;j&agrave; vendu &frac12;", "Déjà vendu ½"], ["It’s back — “today”", 'it\'s back - "today"'], ["Cafe\u0301 open", "Café open"], ["日本語の在庫あり 👩‍🚀", "在庫あり"]]) {
    r.page = page; assert.match(String((await r.ask({ action: "add", kind: "page", url: SITE, text, task: "Say so." })).error), /says .* already/, text);
  }
  r.page = "Sold out"; assert.match((await r.ask({ action: "add", kind: "page", url: SITE, on: ["appears", "gone"], text: "In stock", task: "x" })).error, /one of .*another watch for the other/);
  const now = Date.now(), ok = (x, o) => checkWatch({ task: "x", ...x }, { now, okHost, ...o }); assert.equal(ok({ kind: "page", url: SITE, text: "In stock", again: "true" }).again, true); assert.equal(ok({ kind: "mail", again: "false" }).again, false);
  assert.deepEqual(ok({ kind: "mail", on: ["new", "changed"].slice(0, 1) }).on, ["new"]); assert.deepEqual(ok({ kind: "calendar", on: ["new", "changed"] }).on, ["changed"]); assert.deepEqual(ok({ kind: "github", repo: "a/b", on: "pr_opened, issue" }).on, ["pr_opened", "issue"]);
  const once = { ...ok({ kind: "page", url: SITE, text: "In stock" }), at: now }; assert.equal(ok({ on: ["changed"] }, { was: once }).again, true, "any change: it goes on"); assert.equal(ok({ text: "Back" }, { was: once }).again, false);
}));
