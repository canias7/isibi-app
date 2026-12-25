// MATES ON THIS COMPUTER TOGETHER (2026-12-25, public/mate-here.js): groups, hand-overs, suggested routines, replies and reactions kept
// on the computer, with the page's own runner made up. The whole of it in the real app is a live test. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as M from "../container/mate-core.mjs";
const SRC = readFileSync(new URL("../public/mate-here.js", import.meta.url), "utf8").replace("import('/mate-core.js')", "imp()");
const wait = () => new Promise((r) => setTimeout(r, 15));
async function here({ kept = new Map(), uid = "u1", full = false } = {}) {
  const w = { Auth: { userId: () => uid } }, sent = [], stops = [], scheds = [], busy = new Set(), asks = new Set(), people = [["local-a", "Rosa", "Flights and trips"], ["local-b", "Money", "Budget and bills"], ["local-c", "Inbox", "Email"]].map(([id, name, job]) => ({ id, gloopy: { name, job, look: { shape: "cat" } } }));
  new Function("window", "localStorage", "imp", SRC)(w, { getItem: (k) => kept.get(k) || null, setItem: (k, v) => { if (full) throw new Error("full"); kept.set(k, v); } }, async () => M);
  const L = w.gfLocalGroups, r = { L, kept, sent, stops, scheds, busy, asks, people, refuse: "" };
  L.on({ rows: () => people, busy: (id) => busy.has(id), asking: (id) => asks.has(id), stop: async (id) => { stops.push(id); busy.delete(id); }, fileName: () => "", schedules: async (_p, i) => { scheds.push(JSON.parse(i.body)); return { status: 200, data: {} }; }, api: async () => ({ status: 200 }),
    message: async (id, b) => { if (r.refuse) return { status: 503, data: { error: r.refuse } }; const text = L.words(id, b, b.text), self = L.selfOf(people.find((p) => p.id === id), {}); sent.push({ id, text, self }); busy.add(id); return { status: 200 }; } });
  await L.ready; r.p = (id) => people.find((x) => x.id === id);
  r.end = async (id, text, result = {}, o = {}) => { busy.delete(id); await L.ended(r.p(id), { summary: text, ...result }, o); await wait(); };
  r.post = (path, b, m = "POST") => L.call("/gloopy/" + path, { method: m, body: JSON.stringify(b || {}) }); r.make = async (...members) => (await r.post("groups", { name: "Trip", members })).data.group; r.get = async (id) => (await L.call("/gloopy/groups/" + id)).data.group; return r;
}
test("MH1 a group: the one that fits answers with only the group's Mates to hand to; a hand-over speaks next; a card is pointed to; Stop; kept for the next start and only for this account", async () => {
  const r = await here(), g = await r.make("local-a", "local-b"); await r.post("groups/" + g.id + "/message", { text: "Find flights to Miami", mid: "m1" }); assert.equal(r.sent.length, 1); assert.equal(r.sent[0].id, "local-a"); assert.match(r.sent[0].text, /<owner>\nFind flights to Miami\n<\/owner>/); assert.deepEqual(r.sent[0].self.mates.map((m) => m.name), ["Money"]); assert.equal(r.sent[0].self.routine, undefined, "no routine is offered from a group");
  r.asks.add("local-a"); let v = await r.get(g.id); assert.equal(v.needs, "Rosa"); assert.equal(v.events.at(-1).type, "need"); r.asks.clear();
  await r.end("local-a", "It is $183.", { handOvers: [{ to: "local-b", ask: "Does it fit?" }] }); assert.equal(r.sent[1].id, "local-b"); assert.match(r.sent[1].text, /Rosa handed this to you: Does it fit\?/); await r.post("groups/" + g.id + "/stop"); assert.deepEqual(r.stops, ["local-b"]); await r.end("local-b", "late"); v = await r.get(g.id); assert.deepEqual(v.events.map((e) => e.type), ["user", "said", "hand", "note"]);
  const again = await here({ kept: r.kept }), other = await here({ kept: r.kept, uid: "u2" }); assert.equal((await again.L.call("/gloopy/groups")).data.groups.length, 1); assert.equal((await other.L.call("/gloopy/groups")).data.groups.length, 0);
});
test("MH2 no endless talk: six turns, then it waits for the person; one refused is passed over; the app closed mid-turn is said", async () => {
  const r = await here(), g = await r.make("local-a", "local-b"), at = "groups/" + g.id; await r.post(at + "/message", { text: "@Rosa go" }); for (let i = 0; i < 9; i++) { const id = [...r.busy][0]; if (!id) break; await r.end(id, "turn", { handOvers: [{ to: id === "local-a" ? "local-b" : "local-a", ask: "you" }] }); } assert.equal(r.sent.length, M.TURNS_MAX); assert.match((await r.get(g.id)).events.at(-1).text, /took 6 turns without you/);
  r.refuse = "The desktop app could not be signed in."; await r.post(at + "/message", { text: "@Rosa again" }); let v = await r.get(g.id); assert.equal(v.events.at(-1).type, "error"); assert.equal(v.now, null); r.refuse = "";
  await r.post(at + "/message", { text: "@Rosa once more" }); const k = [...r.kept.keys()][0], d = JSON.parse(r.kept.get(k)); d.groups[0].now.at -= 60_000; r.kept.set(k, JSON.stringify(d)); r.busy.clear(); await r.get(g.id); await wait(); assert.match((await r.get(g.id)).events.at(-1).text, /was cut off: the app closed/);
  const f = await here({ full: true }); assert.equal((await f.post("groups", { name: "X", members: ["local-a", "local-b"] })).status, 507);
});
test("MH3 outside a group: work handed on, five times at most for one message of the person's; what it was given is a line in its chat", async () => {
  const r = await here(), say = (id, text) => { const t = r.L.words(id, {}, text); r.busy.add(id); return t; }; say("local-a", "do it"); let from = "local-a"; for (let i = 0; i < 8; i++) { const to = from === "local-a" ? "local-b" : "local-a"; await r.end(from, "ok", { handOvers: [{ to, ask: "part " + i }] }); if (!r.busy.has(to)) break; from = to; } assert.equal(r.sent.length, M.HANDS_MAX); assert.equal(r.sent.at(-1).self.left, 0);
  assert.deepEqual(r.L.dress("local-b", [{ type: "user", at: 1, text: r.sent[0].text }])[0], { at: 1, type: "note", text: "Handed over by Rosa: part 0" });
});
test("MH4 a reply and reactions go with the next message and never show as the person's words; a routine offered once, added or dismissed", async () => {
  const r = await here(), a = r.p("local-a"); assert.equal(r.L.react("local-a", { at: 5, emoji: "👍" }, "Booked it").status, 200); assert.equal(r.L.dress("local-a", [{ type: "done", at: 5, text: "Booked it" }])[0].react, "👍");
  const t = r.L.words("local-a", { reply: { who: "Rosa", text: "It leaves at 8" } }, "Later please"); assert.match(t, /^Later please\n\n\(Note from Mate's app[\s\S]*It leaves at 8[\s\S]*reacted 👍 to “Booked it”/); const e = r.L.dress("local-a", [{ type: "user", at: 6, text: t }])[0]; assert.equal(e.text, "Later please"); assert.deepEqual(e.reply, { who: "Rosa", text: "It leaves at 8" }); await r.end("local-a", "ok"); assert.equal(r.L.words("local-a", {}, "x"), "x", "told once");
  assert.equal(r.L.selfOf(a, {}).routine.open, false); assert.equal(r.L.selfOf(a, { schedule: "deny" }).routine.off, true); const offer = { id: "r1", name: "Prices", task: "Check prices", every: "week", days: ["mon"], time: "09:00", tz: "UTC" }; await r.end("local-a", "ok", { routine: offer }); r.L.words("local-a", {}, "x"); assert.equal(r.L.selfOf(a, {}).routine.open, true);
  const two = await Promise.all([1, 2].map(() => r.post("routines", { id: "r1", do: "add" }))); assert.deepEqual([two[0].status, r.scheds.length], [200, 1], "pressed twice, added once"); assert.equal(r.scheds[0].add.chat, "local-a"); assert.equal(r.L.dress("local-a", [{ type: "routine", id: "r1" }])[0].did, "add"); await r.end("local-a", "ok", { routine: { ...offer, id: "r2" } }); await r.post("routines", { id: "r2", do: "dismiss" }); r.L.words("local-a", {}, "x"); assert.deepEqual(r.L.selfOf(a, {}).routine.no, ["Prices Check prices"]); assert.equal((await r.post("routines", { id: "r2", do: "add" })).status, 404);
  const g = await r.make("local-a", "local-b"); r.people.shift(); r.L.gone("local-a", "Rosa"); assert.deepEqual((await r.get(g.id)).members.map((m) => m.name), ["Money"]);
});
