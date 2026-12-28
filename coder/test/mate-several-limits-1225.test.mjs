// SEVERAL MATES AT THEIR LIMITS (2026-12-25): the most Mates, groups and links, names in any letters, long messages, what is pressed twice
// at once, live pages, a memory brought over, voice chats, and meetings and purchases with their switches on and off. The real Worker, host
// and machine service; the voice, phone, meeting and shop services are stand-ins. No network, no money, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rig, bucketOf, say, sleep } from "./fixtures/mate-rig.mjs";
import { rig as cloud } from "./fixtures/cloud-rig.mjs";
import { fakeLines, MEET_ENV, PHONE_ENV } from "./fixtures/fake-lines.mjs";
import * as M from "../container/mate-core.mjs";
import { gloopyFields } from "../container/gloopy-chats.mjs";
import { cleanLive, VALUES_MAX, BUTTONS_MAX, INPUT_MAX } from "../container/mate-live.mjs";
import { keepLive, livePress } from "../src/mate-live.mjs";
import { keepPages } from "./fixtures/mate-pages.mjs";
import { mateVoiceRoute, talkKey, TALK_MAX_MS, TALK_GONE_MS, cleanLines, LINES_MAX, LINE_CHARS } from "../src/gloopy-voice.mjs";
import { lineAsk } from "../container/gloopy-lines.mjs";
import { askedOfLines, LINES_PREFIX } from "../src/gloopy-lines.mjs";
import { purchaseAnswer, purchasesRoute, readPurchases, purchasesPage, overLimit } from "../src/gloopy-purchases.mjs";

const G = "gloopy-main", DAY = 86_400_000, HOUR = 3_600_000, ASTRO = "👩‍🚀", FA = "می‌خواهم";
const mk = (r, o, user) => r.json("gloopy/chats", { method: "POST", body: o, user });
const group = (r, id, body, user) => r.json("gloopy/groups" + (id ? "/" + id : ""), { method: "POST", body, user });
const links = (r) => [...r.bucket.m.keys()].filter((k) => k.startsWith("coder-shared/mate-")).length;
const slow = (b) => { const get = b.get.bind(b); b.get = async (...a) => { const o = await get(...a); await sleep(3); return o; }; return () => { b.get = get; }; };

test("SM1 names, jobs and looks at their limits, in any letters: kept whole, or refused with the reason; the same name twice is allowed", async () => {
  const r = await rig();
  try {
    await r.go("gloopy");
    for (const name of ["a", "a".repeat(40), ASTRO + " Zoë", FA, "日本語のメイト"]) { const m = await mk(r, { name, job: "x".repeat(2000) }); assert.equal(m.status, 200, m.error); assert.equal(m.project.name, name); assert.equal(m.project.job.length, 2000); assert.equal((await r.json("projects/" + m.project.id, { method: "DELETE" })).status, 200); }
    for (const [o, why] of [[{ name: "a".repeat(41) }, /40/], [{ name: " \u202e\n " }, /name/i], [{ name: 5 }, /name/i], [{ name: "Ok", job: "x".repeat(2001) }, /2,?000/], [{ name: "Ok", sound: { voice: "eve", speed: 1.51 } }, /./], [{ name: "Ok", sound: { voice: "eve", speed: 0.69 } }, /./]]) { const m = await mk(r, o); assert.equal(m.status, 400, JSON.stringify(o)); assert.match(m.error, why); }
    assert.equal(gloopyFields({ sound: { voice: "eve", speed: 0.7 } }).set.sound.speed, 0.7); assert.equal(gloopyFields({ sound: { voice: "eve", speed: 1.5 } }).set.sound.speed, 1.5);
    const a = await mk(r, { name: "Rosa" }), b = await mk(r, { name: "Rosa" }); assert.notEqual(a.project.id, b.project.id); assert.equal((await r.json("gloopy/chats")).chats.length, 3);
    assert.equal((await r.json("gloopy/chats/" + a.project.id, { method: "POST", user: "u2", body: { name: "Mine" } })).status, 404, "another account"); assert.ok((await r.json("gloopy/chats", { user: "nobody" })).status >= 401);
  } finally { r.stop(); }
});

test("SM2 fifty Mates: the 51st is refused, also when it comes by a link, and one deleted makes room", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const first = (await mk(r, { name: "M1", job: "x" })).project; for (let i = 2; i < 50; i++) assert.equal((await mk(r, { name: "M" + i })).status, 200);
    assert.equal((await r.json("gloopy/chats")).chats.length, 50); const no = await mk(r, { name: "M50" }); assert.equal(no.status, 409); assert.match(no.error, /50 Mates already/);
    const link = (await r.json("gloopy/share", { method: "POST", body: { chat: first.id } })).link, by = await r.json("gloopy/share/" + link.id + "/add", { method: "POST", body: { tz: "UTC" } }); assert.equal(by.status, 409); assert.match(by.error, /delete one first/);
    await r.json("projects/" + first.id, { method: "DELETE" }); assert.equal((await r.json("gloopy/share/" + link.id, { user: "u2" })).status, 404, "its link goes with it"); assert.equal((await mk(r, { name: "M50" })).status, 200);
  } finally { r.stop(); }
});

test("SM3 a Mate shared by two presses at once has one link, and stopping it stops the only one there is", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const id = (await mk(r, { name: "Rosa " + ASTRO, job: "Flights" })).project.id, fast = slow(r.bucket), [a, b] = await Promise.all([1, 2].map(() => r.json("gloopy/share", { method: "POST", body: { chat: id } }))); fast();
    assert.equal(a.link.id, b.link.id); assert.equal(links(r), 1); assert.equal(a.link.mate.name, "Rosa " + ASTRO);
    await r.json("gloopy/share?chat=" + id, { method: "DELETE" }); assert.equal(links(r), 0); assert.equal((await r.json("gloopy/share/" + a.link.id, { user: "u2" })).status, 404);
    // Fifty links, and the 51st said. (Of Mates on a computer: there is no end to those.)
    const share = (i) => r.json("gloopy/share", { method: "POST", body: { chat: "local-m" + i, mate: { name: "L" + i, job: "", schedules: [] } } }); for (let i = 0; i < 50; i++) assert.equal((await share(i)).status, 200, "link " + i); const no = await share(50); assert.equal(no.status, 409); assert.match(no.error, /delete a link first/); assert.equal((await share(3)).status, 200, "one there is can still be updated");
  } finally { r.stop(); }
});

test("SM4 groups: two to six Mates, twenty groups, names in any letters; a message of 20,000 characters reaches a member whole, one more is refused", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const ids = []; for (let i = 0; i < 7; i++) ids.push((await mk(r, { name: "M" + i })).project.id);
    for (const [b, why] of [[{ name: "T", members: ids.slice(0, 1) }, /./], [{ name: "T", members: ids }, /6/], [{ name: "a".repeat(41), members: ids.slice(0, 2) }, /40/], [{ name: "T", members: [ids[0], ids[0]] }, /./], [{ name: "T", members: [ids[0], "gloopy-chat-" + "f".repeat(12)] }, /./], [{ name: "T" }, /./]]) { const g = await group(r, "", b); assert.equal(g.status, 400, JSON.stringify(b)); assert.match(g.error, why); }
    const g = await group(r, "", { name: "😀".repeat(40), members: ids.slice(0, 6) }); assert.equal(g.status, 200, g.error); assert.equal(g.group.name, "😀".repeat(40)); assert.equal((await group(r, g.group.id, { name: "Trip " + FA })).group.name, "Trip " + FA);
    const id = g.group.id, big = "START" + "w".repeat(19_992) + "END"; assert.equal(big.length, M.SAY_MAX); assert.equal((await group(r, id + "/message", { text: big + "x" })).status, 413); assert.equal((await group(r, id + "/message", { text: "  " })).status, 400); assert.equal((await group(r, id + "/message", { text: "hi", files: ["a", "b", "c", "d", "e"] })).status, 400);
    r.answer = () => say("Read it."); let last; for (let i = 0; i < 2; i++) { const s = await group(r, id + "/message", { text: big, mid: "m" + i }); assert.equal(s.status, 200, s.error); for (let k = 0; k < 100; k++) { last = (await r.json("gloopy/groups/" + id)).group; if (!last.now && !last.queue.length) break; await r.settle(); await sleep(20); } }
    // Two of them, unread by a second Mate, are over what one message may be: it is still told both, and answers.
    await group(r, id + "/message", { text: "@M1 what do you say?", mid: "m9" }); for (let k = 0; k < 100; k++) { last = (await r.json("gloopy/groups/" + id)).group; if (!last.now && !last.queue.length) break; await r.settle(); await sleep(20); }
    assert.equal(last.events.filter((e) => e.type === "said").length, 3, JSON.stringify(last.events.map((e) => [e.type, String(e.text).slice(0, 80)]))); const heard = String(r.seen.at(-1).messages.findLast((m) => m.role === "user" && String(m.content).includes("START"))?.content); assert.equal(heard.split("START").length - 1, 2); assert.ok(heard.includes("wEND"));
    assert.equal((await group(r, id + "/message", { text: "x" }, "u2")).status, 404); const same = await group(r, id + "/message", { text: "@M1 what do you say?", mid: "m9" }); assert.equal(same.group.events.filter((e) => e.type === "user").length, 3, "sent twice, there once");
    for (let i = 1; i < 20; i++) assert.equal((await group(r, "", { name: "G" + i, members: ids.slice(0, 2) })).status, 200); const no = await group(r, "", { name: "G20", members: ids.slice(0, 2) }); assert.equal(no.status, 409); assert.match(no.error, /20 groups/);
    // Its Mates deleted one by one: the group stays, and says when nobody is left.
    for (const x of ids.slice(0, 6)) await r.json("projects/" + x, { method: "DELETE" }); const left = await group(r, id + "/message", { text: "Anyone?" }); assert.equal(left.status, 409); assert.match(left.error, /Everyone left/);
  } finally { r.stop(); }
});

test("SM5 what a member is told of the group: the newest whole messages up to the limit, and that older ones were left out", () => {
  const A = { id: "a", name: "Rosa", job: "" }, B = { id: "b", name: "Bea", job: "" }; let g = M.newGroup("group-000000000001", { name: "T", members: ["a", "b"] }, 1000); const n = Math.ceil(M.GROUP_WORDS_MAX / 10_000) + 2;
  for (let i = 0; i < n; i++) g = M.personSays(g, { text: "N" + i + " " + "w".repeat(9_990), mid: "m" + i }, [B], 2000 + i).group;
  const t = M.groupWords(g, [A, B], "b"); assert.ok(t.length < M.GROUP_WORDS_MAX + 3000, String(t.length)); assert.match(t, /older messages are left out/); assert.ok(t.includes("N" + (n - 1) + " ")); assert.ok(!t.includes("N0 "));
});

test("SM6 a memory brought over: 200 facts of 400 characters, more is counted, secrets left out, letters kept, nothing added twice", () => {
  const l = Array.from({ length: 205 }, (_, i) => "- Fact number " + i).join("\n"), f = M.factsOf(l); assert.deepEqual([f.facts.length, f.more, f.secrets], [200, 5, 0]);
  assert.ok(M.factsOf("- Lives in Rome\n" + "- " + "y".repeat(100_000) + "\n- Has a cat").more > 0, "a text past what is read is said, not dropped");
  assert.equal([...M.factsOf("- " + "é".repeat(500)).facts[0]].length, 400); assert.deepEqual(M.factsOf("- Likes " + ASTRO + "\n- " + FA + "\n- تحب القهوة").facts, ["Likes " + ASTRO, FA, "تحب القهوة"]);
  const s = M.factsOf("- My password is hunter2\n- Card 4242 4242 4242 4242\n- Lives in Rome\n- lives in rome"); assert.deepEqual([s.facts, s.secrets], [["Lives in Rome"], 2]); for (const x of ["", null, undefined, 5, "```\ncode\n```", "Here is what I know:\n"]) assert.ok(M.factsOf(x).facts.length <= 1);
  const one = M.notesWith("", ["Lives in Rome"]), two = M.notesWith(one.text, ["Lives in Rome", "Has a cat"]); assert.deepEqual([one.added, two.added], [1, 1]); assert.equal(two.text.split("Lives in Rome").length, 2);
});

test("SM7 a live page: 20 values and 10 buttons, one more refused; a press past sixty in an hour refused; two presses at once are both counted", async () => {
  const toolOf = (n) => (n === "t" ? { plugin: "c1", tool: "count", reads: true } : null), val = (i, o) => ({ id: "v" + i, name: "V", tool: "t", ...o }), but = (i) => ({ id: "b" + i, name: "B", tool: "t" }), many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  assert.equal(cleanLive({ values: many(VALUES_MAX, val), buttons: many(BUTTONS_MAX, but) }, toolOf).live.values.length, 20); assert.match(cleanLive({ values: many(21, val) }, toolOf).error, /at most 20/); assert.match(cleanLive({ buttons: many(11, but) }, toolOf).error, /at most 10/); assert.match(cleanLive({ values: [val(1), val(1)] }, toolOf).error, /own id/);
  const input = (n) => ({ x: "a".repeat(n - 8) }); assert.ok(cleanLive({ values: [val(1, { input: input(INPUT_MAX) })] }, toolOf).live); assert.match(cleanLive({ values: [val(1, { input: input(INPUT_MAX + 1) })] }, toolOf).error, /too long/);
  const b = bucketOf(), P = "pabcdefghij", runs = []; await keepPages(b, "u1", [{ id: P, title: "S", html: "<p>" }]); await keepLive(b, "u1", [{ id: P, live: { values: [], buttons: [{ id: "go", name: "Go", routine: "s1" }] } }]);
  const press = (now) => livePress({ env: {}, bucket: b, uid: "u1", on: true, now, body: { run: P, button: "go" }, schedules: async () => ({ items: [{ id: "s1" }] }), runJob: async (id) => { runs.push(id); return new Response("{}"); } }), now = Date.now();
  for (let i = 0; i < 58; i++) assert.equal((await press(now + i)).status, 200); const fast = slow(b); await Promise.all([press(now + 60), press(now + 61)]); fast(); const no = await press(now + 62); assert.equal(no.status, 429); assert.match(no.body.error, /60 times/); assert.equal(runs.length, 60); assert.equal((await press(now + HOUR + 1)).status, 200);
});

test("SM8 a voice chat's limits: an hour to the moment, not heard of for ninety seconds, two windows at once, and off means off, but ending always works", async () => {
  const b = bucketOf(), env = { XAI_API_KEY: "practice" }, now = Date.now(), ask = async (o, at = now, e = env, uid = "u1") => { const r = await mateVoiceRoute(new Request("https://x.test/voice/mate", { method: "POST", body: JSON.stringify(o) }), e, b, uid, at, async () => new Response(JSON.stringify({ value: "pass", expires_at: 1 }), { status: 200 })); return { status: r.status, ...(await r.json()) }; };
  const T1 = "taaaaaaaaaa", T2 = "tbbbbbbbbbb", start = (talk, o) => ({ op: "start", talk, mate: G, name: "Rosa", ...o });
  for (const o of [{}, { op: "start" }, { op: "start", talk: "x", mate: G }, start(T1, { mate: "coder-1" }), { op: "sing", talk: T1 }]) assert.equal((await ask(o)).status, 400, JSON.stringify(o));
  const fast = slow(b), two = await Promise.all([ask(start(T1)), ask(start(T2))]); fast(); assert.deepEqual(two.map((x) => x.status).sort(), [200, 409], "one of two begins"); assert.match(two.find((x) => x.status === 409).error, /another window/); const on = two[0].status === 200 ? T1 : T2, off = on === T1 ? T2 : T1;
  assert.equal((await ask({ op: "beat", talk: off })).over, "moved"); let t = now; while (t < now + TALK_MAX_MS - 1) { t = Math.min(t + 80_000, now + TALK_MAX_MS - 1); assert.equal((await ask({ op: "beat", talk: on }, t)).status, 200); } const over = await ask({ op: "line", talk: on }, now + TALK_MAX_MS); assert.deepEqual([over.status, over.over], [410, "long"]); assert.match(over.error, /an hour/);
  assert.equal((await ask(start(off), now + TALK_MAX_MS)).status, 200, "a new one goes on from there"); const t0 = now + TALK_MAX_MS; assert.equal((await ask(start(on), t0 + TALK_GONE_MS - 1)).status, 409); assert.equal((await ask(start(on), t0 + TALK_GONE_MS)).status, 200, "the other is gone");
  assert.equal((await ask(start(off, { take: true }), t0 + TALK_GONE_MS + 1)).status, 200); assert.equal((await ask({ op: "line", talk: on }, t0 + TALK_GONE_MS + 2)).over, "moved"); assert.equal((await ask(start(on), t0, env, "u2")).status, 200, "another account's own");
  for (const e of [{}, { ...env, MATE_VOICE: "off" }]) { const no = await ask(start(T1, { take: true }), t0, e); assert.deepEqual([no.status, no.off], [503, true]); } assert.equal((await ask({ op: "end", talk: off }, t0, {})).status, 200); assert.deepEqual(b.read(talkKey("u1")), {}); assert.equal((await ask({ op: "end", talk: off })).status, 200, "twice is once");
  const line = (i, text = "hi") => ({ lid: "line" + String(i).padStart(4, "0"), who: "you", text, at: now }); assert.equal(cleanLines(Array.from({ length: LINES_MAX + 5 }, (_, i) => line(i)), now).length, LINES_MAX); assert.equal(cleanLines([line(1, "x".repeat(LINE_CHARS + 9))], now)[0].text.length, LINE_CHARS); assert.deepEqual(cleanLines([line(1), line(1), line(2, " "), null, { text: "x" }, "y"], now).length, 1);
});

test("SM9 a meeting planned weeks ahead is still followed after another one is asked for days later; the same link on another day is another meeting; ten at most", async () => {
  const f = fakeLines(), b = bucketOf(), L = { env: { ...PHONE_ENV, ...MEET_ENV, MEETINGS_PER_DAY: "100" }, bucket: b, fetchFn: f.fetch }, who = { id: "u1", email: "me@x.y" }, now = Date.now(), link = (s) => "https://meet.google.com/abc-defg-" + s;
  const join = (at, s = "hij", when = now) => askedOfLines(L, { who, mate: G, ask: { ...lineAsk("meeting", { op: "join", link: link(s), title: "Weekly plan" }), at } }, when), open = () => b.read(LINES_PREFIX + "u1.json").open.map((o) => o.id);
  const far = await join(now + 20 * DAY); assert.equal(far.state, "planned", far.error); const next = await join(now + 27 * DAY); assert.ok(next.ok, "next week's, with the same link: " + next.error); assert.match((await join(now + 20 * DAY + HOUR)).error, /joining that meeting already/);
  // Nine days on, something else is asked: the first one is still looked after.
  assert.ok((await join(0, "xyz", now + 9 * DAY)).ok); assert.ok(open().includes(far.id) && open().includes(next.id), "still on the list");
  assert.match((await join(now + 31 * DAY)).error, /30 days/); assert.match((await join(now - 7 * HOUR)).error, /past/); assert.ok((await join(now + 30 * DAY, "aaa")).ok);
  for (let i = 0; i < 6; i++) assert.ok((await join(now + DAY, "bb" + "abcdef"[i])).ok, "meeting " + (5 + i)); assert.match((await join(now + DAY, "zzz")).error, /10 meetings/);
});

test("SM10 calls and meetings switched off are truly shut: nothing is asked of any service, whatever is sent, and the tools say why", async () => {
  for (const over of [{}, { CALLS_ON: "off", MEETINGS_ON: "off" }, { CALLS_ON: "ON", MEETINGS_ON: "true" }, { CALLS_USERS: "", MEETINGS_USERS: "" }, { CALLS_USERS: "two@x.y", MEETINGS_USERS: "two@x.y" }, { TWILIO_AUTH_TOKEN: "", RECALL_API_KEY: "" }]) {
    const f = fakeLines(), b = bucketOf(), L = { env: Object.keys(over).length ? { ...PHONE_ENV, ...MEET_ENV, ...over } : {}, bucket: b, fetchFn: f.fetch }, go = (ask) => askedOfLines(L, { who: { id: "u1", email: "me@x.y" }, mate: G, ask });
    assert.match((await go({ ...lineAsk("phone_call", { op: "call", number: "+18005550199", who: "L", goal: "x" }), atNight: true })).error, /aren't set up yet/); assert.match((await go(lineAsk("meeting", { op: "join", link: "https://meet.google.com/abc-defg-hij" }))).error, /isn't set up yet/); assert.equal(f.posts.length + f.calls.length, 0); assert.equal(b.m.size, 0);
  }
  // What is asked, at its edges.
  const ask = (o) => lineAsk("phone_call", { op: "call", number: "+18005550199", who: "L", goal: "x", ...o }); for (const [k, n] of [["goal", 1500], ["may_agree", 800], ["facts", 1500]]) { assert.ok(!ask({ [k]: "a".repeat(n) }).error, k); assert.match(ask({ [k]: "a".repeat(n + 1) }).error, new RegExp(n + " characters")); } for (const o of [{ goal: "" }, { who: null }, { number: "" }, { op: "dance" }]) assert.ok(ask(o).error);
});

test("SM12 Coder's work from a Mate: a task of 20,000 characters goes whole, one more is refused; what waits while Coder works is never made longer than Coder takes", async () => {
  const r = await cloud(), use = (args) => say("", [{ id: "g" + Math.random().toString(36).slice(2), type: "function", function: { name: "coder", arguments: JSON.stringify(args) } }]), next = []; Object.assign(r.env, { GLOOPY_ON: "on", GLOOPY_USERS: "me@x.y" });
  try {
    const seen = []; r.answer = async (q, id) => { if (id !== "gloopy") return say("Made."); seen.push(q); const a = next.shift(); return a || say("All right."); }; await r.json("gloopy"); const told = () => String(seen.at(-1).messages.filter((m) => m.role === "tool").at(-1).content), hand = async (args) => { next.push(use(args), say("Told.")); assert.equal((await r.send(G, "Please")).status, 200); await r.until(G); return told(); };
    const task = "T" + "w".repeat(19_999); assert.match(await hand({ op: "start", title: "Shop", task: task + "x" }), /over 20000 characters/); await hand({ op: "start", title: "Shop", task }); const items = () => r.bucket.read("coder/u1/gloopy/coder.json").items, id = items()[0].chat; await r.until(id); assert.ok(r.seen.some((q) => q.chat === id && q.messages.some((m) => m.role === "user" && String(m.content).includes(task))), "every word reached Coder");
    await r.settle(); r.hold = (c) => c === id; await hand({ op: "send", chat: id, message: "Blue." }); await r.gate(); await hand({ op: "send", chat: id, message: "A" + "a".repeat(11_999) }); assert.match(await hand({ op: "send", chat: id, message: "B".repeat(12_000) }), /over 20000 characters together/); assert.match(await hand({ op: "send", chat: id, message: "And a map." }), /waiting to begin/);
    r.open(); await r.until(id); await r.settle(); await r.until(id); await r.settle(); assert.ok(r.seen.some((q) => q.chat === id && q.messages.some((m) => m.role === "user" && String(m.content).includes("A" + "a".repeat(11_999) + "\n\nAnd a map."))), "all that was taken is there"); assert.equal(items()[0].hold, null);
  } finally { r.stop(); }
});

test("SM11 spending limits to the cent: at it goes, a cent over does not; two paid at the same moment can't both pass the month's; the month is the person's own", async () => {
  const b = bucketOf(), usd = (n) => ({ amount: n, currency: "USD" }), NOW = Date.UTC(2026, 11, 25, 12), perms = { buy: "allow", book: "allow" }, no = async () => { throw new Error("no rate is needed"); };
  const ask = (p, now = NOW) => purchaseAnswer({}, b, "u1", p, { perms, fetchFn: no, now }), order = (site, cents, now) => ask({ op: "start", site, kind: "buy", total: usd(cents), what: "Thing at " + site, items: [] }, now), place = (id, now) => ask({ op: "place", id, kind: "buy" }, now);
  const limits = async (l, uid = "u1") => { const r = await purchasesRoute({ request: new Request("https://x/y", { method: "POST", headers: { "x-zone": "Pacific/Auckland" }, body: JSON.stringify({ limits: l }) }), bucket: b, uid, fetchFn: no, json: (d, s = 200) => ({ s, d }) }); return r; };
  for (const a of ["", " ", "abc", "-5", "5 to 9", "٥٠", null, "99999999999999999999"]) assert.equal((await limits({ currency: "USD", each: { on: true, amount: a } })).s, 400, String(a)); assert.equal((await limits({ currency: "DOGE", each: {} })).s, 400);
  assert.equal((await limits({ currency: "USD", each: { on: true, amount: "50" }, month: { on: true, amount: "$100.00" } })).s, 200);
  assert.match((await order("a.example", 5001)).error, /over the owner's limit of \$50\.00 for one purchase/); const x = await order("a.example", 5000); assert.ok(x.ok, x.error); assert.ok((await place(x.order.id)).ok); assert.match((await place(x.order.id)).error, /already pressed/);
  const y = await order("b.example", 3000), z = await order("c.example", 3000); assert.ok(y.ok && z.ok, "both fit on their own"); const fast = slow(b), both = await Promise.all([place(y.order.id), place(z.order.id)]); fast(); assert.equal(both.filter((r) => r.ok).length, 1); assert.match(both.find((r) => r.error).error, /limit of \$100\.00 for this month \(\$80\.00 of it is used\)/);
  assert.ok((await order("d.example", 2000)).ok, "exactly what is left"); assert.match((await order("e.example", 2001)).error, /this month/); assert.equal((await purchasesPage(b, "u1", { now: NOW, fetchFn: no })).month.left, "$20.00");
  // In Auckland the new month has begun while it is still December in London.
  assert.ok((await order("f.example", 5000, Date.UTC(2026, 11, 31, 10))).error); assert.ok((await order("f.example", 5000, Date.UTC(2026, 11, 31, 12))).ok); assert.equal(overLimit({ list: [], limits: {} }, usd(1e9), { now: NOW }), "", "off is no limit");
  assert.equal((await limits({ currency: "USD", each: { on: true, amount: "0" } })).s, 200); assert.match((await order("g.example", 1)).error, /limit of \$0\.00/); assert.equal((await readPurchases(b, "u2")).list.length, 0);
});
