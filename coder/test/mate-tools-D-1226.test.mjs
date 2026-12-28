// A MATE'S SCHEDULES, WEB ADDRESSES, WATCHES, QUESTIONS AND OTHER MATES, TRIED AT WHAT NOBODY HAD TRIED (2026-12-26). The real Worker,
// host and machine service with a scripted model; no network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { rig, say } from "./fixtures/mate-rig.mjs";
import * as S from "../container/gloopy-schedule.mjs";
import * as SS from "../src/gloopy-schedules.mjs";
import { checkWatch } from "../container/gloopy-watch.mjs";
import { watchAsk, watchesKey, WATCH_DUE } from "../src/gloopy-watches.mjs";
import { okHost } from "../container/coder-secrets.mjs";
import { filesFor } from "../container/gloopy-coder.mjs";
import { mateEffort } from "../container/gloopy-effort.mjs";
import { socialTools } from "../container/mate-social.mjs";
import * as M from "../container/mate-core.mjs";

process.env.MATE_EVENTS = "on"; // (web addresses, not offered for now, are tried as they are where they are)
const G = "gloopy-main", MIN = 60_000;
const call = (name, args) => ({ id: "c" + Math.random().toString(36).slice(2), type: "function", function: { name, arguments: JSON.stringify(args) } });
const day = (o = {}) => ({ name: "News", task: "Read the news.", time_zone: "UTC", every: "day", time: "09:00", ...o });
const kept = async (r) => (await SS.readSchedules(r.bucket, "u1")).items;
const post = (r, body) => r.json("projects/" + G + "/schedules", { method: "POST", body });
const allow = (r, set = { schedule: "allow", wake: "allow", events: "allow", t_resched: "allow" }) => r.perms(set);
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
  // Made without being asked about, it still has its card in the chat, with its address (the key on request, never kept in the chat): the Schedule page shows neither.
  const [hook] = r.bucket.read("coder/u1/gloopy/webhooks.json"), card = r.events(G).filter((e) => e.type === "hook" && e.id === hook.id); assert.equal(card.length, 1); assert.match(card[0].url, new RegExp(hook.id)); assert.equal("key" in card[0], false);
  const key = await r.json("projects/" + G + "/webhooks", { method: "POST", body: { reveal: hook.id } }); assert.ok(key.key.length > 20);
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

const ask = (questions) => call("ask_user", { questions }), Q = (o = {}) => ({ question: "Which one?", header: "Pick", options: [{ label: "A", description: "a" }, { label: "B", description: "b" }], ...o });
test("D8 a question whose card would leave something out is refused in words; several to choose holds as text too; other languages and emoji whole", () => with_(async (r) => {
  const five = ["1", "2", "3", "4", "5"], bad = [[Q({ options: five }), /at most 4 options/], [Q({ options: ["Yes", "yes "] }), /same label/], [Q({ question: "w".repeat(501) }), /over 500/], [Q({ options: ["n".repeat(121), "B"] }), /over 120/], [Q({ options: ["A"] }), /2 to 4 options/], [Q({ options: [{ label: "A", description: "d".repeat(301) }, "B"] }), /over 300/]];
  const said = await turn(r, [bad.map(([q]) => ask([q])), [ask([Q(), Q()])]]); bad.forEach(([, re], i) => assert.match(said[i], re)); assert.match(said.at(-1), /two questions are the same/);
  const good = Q({ question: "¿Cuál? 請選擇 🎄", multi_select: "true", options: [{ label: "أزرق 🔵", description: "d".repeat(300) }, { label: "赤" }] }); await turn(r, [[ask([good])]], { text: "Ask me" });
  const q = JSON.stringify(await r.json("projects/" + G + "/state?since=0")); assert.match(q, /請選擇 🎄/); assert.match(q, /أزرق 🔵/); assert.match(q, /"multi":true/); assert.match(q, /"d{300}"/);
}));

test("D9 another Mate: past the most there can be it says so and never “made”; a face that is none is refused; made ones are there", () => with_(async (r) => {
  const one = (o) => call("new_gloopy", { name: "Rosa", job: "Looks after orders.", ...o });
  const said = await turn(r, [[one({ shape: "dragon" }), one({ name: "張偉 🐟", shape: "fish" }), one({ name: "張偉 🐟" })]]); assert.match(said[0], /^error: shape is one of: drip/); assert.match(said[1], /^made/); assert.match(said[2], /already/);
  const list = async () => (await r.json("gloopy/chats")).chats; assert.deepEqual((await list()).map((x) => x.name).filter((n) => /張/.test(n)), ["張偉 🐟"]);
  for (let i = (await list()).length; i < 49; i++) assert.equal((await r.json("gloopy/chats", { method: "POST", body: { name: "M" + i } })).status, 200);
  const full = await turn(r, [[one({ name: "Fifty" }), one({ name: "Past" })]], { text: "Two more" }); assert.match(full[0], /^made/); assert.match(full[1], /^error: The owner has 50 Mates/); assert.equal((await list()).length, 50);
}));

test("D10 effort in capitals, and a routine at 9:00 on “Monday”, are taken as meant", () => {
  const e = mateEffort({ mode: "auto" }); assert.match(e.set(" High "), /^ok: high/); assert.equal(e.level(), "high"); assert.match(e.set("max"), /^error/); assert.match(e.set(null), /^error/);
  const s = () => socialTools({ self: { routine: { no: [] } }, zone: "America/New_York" }), a = { name: "Sales", task: "Sum up the sales.", every: "week", time: "9:00", days: ["Monday"] };
  const got = s().run("suggest_routine", a); assert.ok(!got.bad, got.text); assert.equal(got.events[0].when, "every Monday at 09:00 (America/New_York)"); assert.match(s().run("suggest_routine", { ...a, days: ["someday"] }).text, /not a day/); assert.match(s().run("suggest_routine", { ...a, time: "25:00" }).text, /HH:MM/);
  // (A person who lives by another zone than their device's: the card and the schedule are in it.)
  const lis = s().run("suggest_routine", { ...a, time_zone: "Europe/Lisbon" }); assert.ok(!lis.bad, lis.text); assert.equal(lis.events[0].when, "every Monday at 09:00 (Europe/Lisbon)"); assert.match(s().run("suggest_routine", { ...a, time_zone: "New York" }).text, /time_zone is a name like/);
});

test("D11 in a group, work handed to a Mate is not lost when the owner writes to that Mate, or another hands it more, before its turn", () => {
  const mates = ["a", "b", "c"].map((id) => ({ id, name: { a: "Ana", b: "Bea", c: "Cy" }[id], job: "" })), done = (who, turn, hands) => ({ who, name: who, turn, state: "done", text: "ok", hands });
  let g = M.newGroup("group-000000000000", { name: "Team", members: ["a", "b", "c"] }, 1); g = M.personSays(g, { text: "@Ana @Cy plan it" }, mates, 2).group; g = M.takeNext(g, "m1", 3); g = M.memberDone(g, done("a", 1, [{ to: "b", ask: "Book the blue room." }]), 4);
  g = M.personSays(g, { text: "@Bea and make it cheap" }, mates, 5).group; assert.deepEqual(g.queue.map((q) => q.to), ["b", "c"], "once, in its place"); const b = M.takeNext(g, "m2", 6), said = M.groupWords(b, mates, "b"); assert.match(said, /Ana handed this to you: Book the blue room\./); assert.match(said, /make it cheap/);
  let h = M.takeNext({ ...g, queue: [{ to: "c" }, { to: "b", by: "a", ask: "Book the blue room." }] }, "m3", 7); h = M.memberDone(h, done("c", 1, [{ to: "b", ask: "Order lunch." }]), 8); assert.deepEqual(h.queue.map((q) => q.ask), ["Order lunch.", "Book the blue room."]);
});

test("D12 on this computer: a due job's own hand-overs are counted anew each time, not only until five have gone since the owner last wrote", async () => {
  const kept = new Map(), w = { Auth: { userId: () => "u1" } }, sent = [], people = [["local-a", "Rosa"], ["local-b", "Bea"]].map(([id, name]) => ({ id, gloopy: { name, job: "", look: {} } })), read = (f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8");
  new Function("window", "localStorage", "imp", read("mate-here.js").replace("import('/mate-core.js')", "imp()"))(w, { getItem: (k) => kept.get(k) || null, setItem: (k, v) => kept.set(k, v) }, async () => M); const L = w.gfLocalGroups; await L.ready;
  L.on({ rows: () => people, busy: () => false, asking: () => false, message: async (id, b) => { sent.push(id); return { status: 200 }; } });
  for (let i = 0; i < 8; i++) { L.person("local-a"); assert.equal(L.selfOf(people[0], {}).left, M.HANDS_MAX); await L.ended(people[0], { summary: "ok", handOvers: [{ to: "local-b", ask: "part " + i }] }); await new Promise((ok) => setTimeout(ok, 5)); }
  assert.equal(sent.length, 8); const page = read("coder.js"); for (const f of ["ghScheduled(run)", "ghEvent(e)"]) assert.match(page.slice(page.indexOf("async function " + f)).slice(0, 1500), /gfLocalGroups\.person\(id\)/, f);
});

test("D13 on this computer: a file given to a group is there for each of its Mates, not only for the first to answer", async () => {
  const w = {}, read = (f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8"), took = []; vm.runInNewContext(read("gloopy-here.js"), { window: w, document: { addEventListener() {} }, setTimeout, clearTimeout, setInterval, clearInterval, URLSearchParams, encodeURIComponent, decodeURIComponent, console });
  let groups = null; w.gfLocalGroups = { ready: Promise.resolve(), words: (_id, _b, t) => t, on: (h) => { groups = h; }, gone() {} };
  const G2 = (id) => ({ id, where: "local", folder: "/g", gloopy: { name: id, job: "", look: {}, made: 1 } }), S2 = { projects: [G2("local-a"), G2("local-b")], localQ: [] };
  const H = w.makeGloopyHere({ S: S2, LT: new Map(), ENDING: new Map(), GH: { on: true, may: true, folder: "/g", allowed: [] }, SCHED: null, isHere: (f) => f === "/g", asking: () => false, goingOut: () => false, saving: () => false, readB64: async () => "QQ==", turn: async (id, o) => { took.push([id, (o.items[0].att || []).length]); return true; } });
  const f = (await H.api("/projects/local-a/files", { method: "PUT", raw: { name: "plan.pdf", size: 1 } })).data.file; assert.ok(f.id);
  for (const id of ["local-a", "local-b"]) assert.equal((await groups.message(id, { text: "Read it", files: [f.id], passed: true })).status, 200); assert.deepEqual(took, [["local-a", 1], ["local-b", 1]]);
});

test("D14 the chat names the schedule or web address that was changed, paused or stopped, never its id", () => with_(async (r) => {
  await post(r, { add: { chat: G, ...day() } }); const [{ id }] = await kept(r); await turn(r, [[call("webhook", { action: "add", name: "Orders", task: "Read it." })]]);
  await turn(r, [[edit(id, { time: "08:00" }), call("schedule", { action: "pause", id }), call("schedule", { action: "resume", id: "snope" })]], { text: "Tidy up" });
  // (Removing one for good asks first on Always allow too, 2026-12-27: each goes with its own Yes.)
  for (const c of [["schedule", { action: "remove", id }], ["webhook", { action: "remove", id: r.bucket.read("coder/u1/gloopy/webhooks.json")[0].id }]]) {
    await turn(r, [[call(...c)]], { text: "Remove it" }); const p = r.meta(G).pending; assert.equal(p.sure, "delete"); const a = await r.json("projects/" + G + "/approve", { method: "POST", body: { id: p.id, decision: "once" } }); assert.equal(a.status, 200);
    let i = 0; r.answer = (q) => (!(q.tools || []).length ? say('{"decision":"allow","kind":"none","why":""}') : i++ ? say("ok") : say("", [call(...c)])); assert.equal((await r.send(G, a.said, { body: { card: true } })).status, 200); await r.until(G);
  }
  assert.deepEqual(r.events(G).filter((e) => e.type === "bash" && ["schedule", "webhook"].includes(e.tool)).filter((e) => e.verb !== "Asked to").slice(-5).map((e) => [e.verb, e.command]), [["Changed a schedule", "News"], ["Paused a schedule", "News"], ["Resumed a schedule", ""], ["Stopped", "News"], ["Stopped a webhook", "Orders"]]);
}));

test("D15 files for Coder given as anything but names are refused: it never starts without them and says it has them", async () => {
  const read = async (p) => (p === "plan.pdf" ? { name: "plan.pdf", data: "QQ==" } : { error: "it is not there" });
  for (const bad of [[{ name: "plan.pdf" }], { name: "plan.pdf" }, 5, ["plan.pdf", null]]) assert.match((await filesFor(bad, { read })).error, /list of names/);
  for (const good of [["plan.pdf"], "plan.pdf"]) assert.equal((await filesFor(good, { read })).attach[0].name, "plan.pdf"); assert.match((await filesFor(["計画 📄.pdf"], { read })).error, /“計画 📄\.pdf” could not be read: it is not there/);
});

test("D16 Never holds for every way in: a wake-up can't be turned into a repeating schedule or a page's watch, nor work handed out, by a change or another word", () => with_(async (r) => {
  await allow(r, { schedule: "deny", events: "deny", wake: "allow", t_resched: "allow", t_new: "deny", t_coder: "deny" });
  const said = await turn(r, [[call("schedule", { action: "add", ...day() }), call("schedule", { action: "add", in_minutes: 30, name: "Later", task: "Look again.", time_zone: "UTC" }), call("webhook", { action: "add", name: "Orders", task: "Read it." }), call("watch", { action: "add", name: "Price", task: "Tell me.", kind: "page", url: "https://a.com", on: "changed" }), call("new_gloopy", { name: "Rosa", job: "Orders" }), call("schedule", { action: "edit", id: "new1", every: "day", time: "09:00" })]]);
  assert.match(said[0], /never allow repeating/); assert.match(said[1], /^kept/); assert.match(said[2], /never allow this/); assert.match(said[4], /never allows this tool/); const [w] = await kept(r); assert.ok(w.once && !w.every);
  const more = await turn(r, [[edit(w.id, { every: "day", time: "09:00", time_zone: "UTC" })]], { text: "Every day then" }); assert.match(more[0], /never allow repeating/); const l = await kept(r); assert.ok(l.every((x) => !x.every), JSON.stringify(l));
  assert.equal((await r.json("gloopy/chats")).chats.length, 1); assert.equal((r.bucket.read("coder/u1/gloopy/webhooks.json") || []).length, 0);
}));

test("D17 in some minutes needs no time zone; a time of day still does", () => with_(async (r) => {
  const add = (o) => call("schedule", { action: "add", name: "Tickets", task: "Look at the tickets again.", ...o }), t = Date.now();
  const said = await turn(r, [[add({ in_minutes: 30 }), add({ at: "2027-05-01T09:00" })]]);
  assert.doesNotMatch(said[0], /^error/); assert.match(said[1], /^error: give time_zone/);
  const l = await kept(r); assert.equal(l.length, 1); assert.ok(l[0].once >= t + 30 * MIN - 1000 && l[0].once < t + 32 * MIN);
}));
