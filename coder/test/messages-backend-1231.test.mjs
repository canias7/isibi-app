// Team messages, the server's side: what was found on 2026-12-31 when the real Worker was run on Cloudflare's own runtime, on this
// machine. (Scripted people, devices and Mates: no network, no AI call.)
import { test } from "node:test";
import assert from "node:assert/strict";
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
  const { b64u } = await import("../src/coder-push.mjs"), kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]), at = "https://fcm.googleapis.com/fcm/send/" + p.name, had = globalThis.fetch; let n = 0;
  globalThis.fetch = async (u, o) => (String(u) === at ? (n++, new Response("", { status: 201 })) : had(u, o)); w.after = [...(w.after || []), () => { globalThis.fetch = had; }];
  assert.equal((await p.post("/push/subscribe", { endpoint: at, keys: { p256dh: b64u(new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey))), auth: b64u(new Uint8Array(16)) } })).status, 200);
  return { got: () => { const k = n; n = 0; return k; } };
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
