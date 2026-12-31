// The new Messages, the server's side (2026-12-31): there are only chats that somebody began; a group tells of every message at first; a file is
// found by its name. Fakes only: no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { talk } from "./messages-fakes.mjs";

const run = (name, fn, o) => test(name, async () => { const w = talk(o); try { await fn(w); } finally { w.end(); } });
const ROSA = "gloopy-chat-aaaaaaaaaaa1";
/** Ana (the admin) has the Mate Rosa; Leo and Mia are in her team. */
async function shop(w) {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana); await w.join(t, ana, leo); await w.join(t, ana, mia);
  const who = w.env.TEAM.of(t.id).people[ana.id].place; await w.ai.mate(who, ROSA, "Rosa");
  return { t, ana, leo, mia, who, A: w.at(ana, t), L: w.at(leo, t), I: w.at(mia, t) };
}

run("a team begins with no chat at all: only what somebody began is there, for those in it", async (w) => {
  const { A, L, I, leo, t } = await shop(w); for (const x of [A, L, I]) assert.deepEqual((await x.start()).chats, []); assert.equal((await A.start()).people.length, 3);
  assert.deepEqual((await L.line()).of("hello")[0].chats, []); assert.equal(w.room(t).it.one("SELECT count(*) AS k FROM chats").k, 0); assert.deepEqual((await A.get("/export")).d.chats, []);
  const d = await A.dm(leo); await A.say(d, "Hi"); assert.deepEqual((await L.start()).chats.map((c) => c.id), [d]); assert.deepEqual((await I.start()).chats, []);
  // Somebody who joins later has nobody's chat either.
  const nora = w.as("nora"); await w.join(t, A.p, nora); assert.deepEqual((await w.at(nora, t).start()).chats, []);
});
run("a group tells of every message till somebody chooses; @everyone means its people, whoever chose Only @me too, and nobody else", async (w) => {
  const { A, L, I, leo } = await shop(w), g = await A.group("Orders", leo), l = await L.line({ vis: false }), i = await I.line({ vis: false }), told = async (text) => { await A.say(g, text); return l.of("msg").at(-1).tell === true; };
  assert.equal((await L.start()).chats[0].notify, "all"); assert.equal(await told("hello"), true); await L.post("/own", { chat: g, notify: "me" }); assert.equal(await told("nothing for Leo"), false); assert.equal(await told("@everyone lunch"), true);
  await L.post("/own", { chat: g, notify: "off" }); assert.equal(await told("@everyone again"), false); assert.equal(i.of("msg").length, 0);
});
run("what goes to a Mate with messages of a chat is closed for a reader with a Premium seat, in every chat there is", async (w) => {
  const { A, L, t, leo, mia, who } = await shop(w), { closePrivate } = await import("../src/messages-ai.mjs");
  for (const g of [await A.group("All of us", leo, mia), await A.dm(leo)]) {
    const m = (await L.say(g, "the secret price is ninety")).d.m; await A.say(g, "@Rosa is that right?", { reply: m.id }); await w.pass(t, 1000);
    const evs = w.bucket.json("coder/" + who + "/" + ROSA + "/events.json"); assert.match(evs.at(-1).text, /secret price/); assert.ok(!JSON.stringify((await closePrivate(w.bucket, who, ROSA, evs)).events).includes("secret price")); await w.ai.turn(who, ROSA, "done", "Yes."); await w.pass(t, 6000);
  }
});
run("a file is found by its name, a Mate's too, by those in its chat only", async (w) => {
  const { A, L, I, leo, t, who } = await shop(w), d = await A.dm(leo), f = (await A.file(d, "Quarter Plan.pdf", "%PDF")).d.file; await A.say(d, "", { files: [f.id] }); await A.say(d, "have a look");
  assert.deepEqual((await L.find("quarter pl")).d.found.map((m) => m.files[0].name), ["Quarter Plan.pdf"]); assert.deepEqual((await I.find("quarter")).d.found, []);
  await A.say(d, "@Rosa make a list"); await w.pass(t, 1000); await w.ai.turn(who, ROSA, "done", "Here.", [await w.ai.gift(who, ROSA, "Guests.csv", "a,b")]); await w.pass(t, 6000);
  assert.deepEqual((await L.find("guests")).d.found.map((m) => [m.kind, m.text]), [["ai", "Here."]]);
  // Words and name in one message: it is there once. Deleted: not at all. A file's kind and what it is sealed with are nobody's words.
  const g = (await A.file(d, "roof.txt", "x")).d.file, m = (await A.say(d, "the roof", { files: [g.id] })).d.m; assert.equal((await A.find("roof")).d.found.length, 1); await A.post("/delete", { id: m.id }); assert.equal((await A.find("roof")).d.found.length, 0);
  for (const x of ["application", "\"name\"", "gf1"]) assert.equal((await A.find(x)).d.found.length, 0, x);
  // A name that does not open is passed over, and the search goes on.
  w.room(t).db().prepare("UPDATE files SET name = 'gf1:AAAA' WHERE id = ?").run(f.id); w.room(t).sleep(); assert.deepEqual((await L.find("quarter")).d.found, []); assert.equal((await L.find("look")).d.found.length, 1);
});
