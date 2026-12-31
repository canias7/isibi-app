// A TEAMMATE'S SEAT, OPENED READ ONLY (2026-12-26; src/team-view.mjs), attacked through the real Worker: who may look, at what, and that
// nothing but looking is possible with it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { talk, PNG } from "./messages-fakes.mjs";
import { team } from "../src/team-ledger.mjs";
import { openChats } from "../src/team-view.mjs";

const run = (name, fn, o) => test(name, async () => { const w = talk(o); try { await fn(w); } finally { w.end(); } });
const pass = (uid) => ({ headers: { "x-coder-seat": uid } });
const chatIn = async (w, t, place, id, meta = {}, events = []) => { const k = "coder/" + place + "/" + id + "/"; await w.bucket.put(k + "meta.json", JSON.stringify({ id, title: "T " + id, at: Date.now(), ...meta })); await w.bucket.put(k + "events.json", JSON.stringify(events)); };
/** Ana (admin), Max (Premium), Leo and Mia (Standard). */
async function shop(w, o = {}) {
  const [ana, max, leo, mia] = ["ana", "max", "leo", "mia"].map((n) => w.as(n)), t = await w.team(ana), url = "/team/" + t.id;
  if (o.sees) await ana.post(url + "/set", { premiumSees: true });
  const agree = o.sees ? "premium" : "admin", maxAt = await w.join(t, ana, max, { kind: "premium" }), leoAt = await w.join(t, ana, leo, { agree }), miaAt = await w.join(t, ana, mia, { agree });
  const look = (p, uid, what = "person", q = {}, over = pass(uid)) => p.get(url + "/" + what + "?" + new URLSearchParams({ uid, ...q }), over || undefined);
  return { t, url, ana, max, leo, mia, maxAt, leoAt, miaAt, look, A: w.at(ana, t), X: w.at(max, t), L: w.at(leo, t), I: w.at(mia, t) };
}
/** Everything stored and who has read what: the same before and after a look. */
const kept = (w, t) => JSON.stringify([[...w.bucket.m.entries()].map(([k, v]) => [k, typeof v === "object" && v && v.body !== undefined ? String(v.body) : JSON.stringify(v)]), w.room(t) && w.room(t).it.rows("SELECT * FROM inchat"), w.room(t) && w.room(t).it.rows("SELECT count(*) AS n FROM msgs"), w.ai.asked.length]);

run("the admin opens a seat: Mates' chats, cloud Coder chats and Messages; never what runs on their computer, what is from before the yes, or Personal", async (w) => {
  const { t, ana, leo, mia, leoAt, look, L } = await shop(w), ver = leoAt.readable || 1;
  await chatIn(w, t, leoAt.place, "gloopy-a", { kind: "gloopy", name: "Rosa", teamRead: ver }, [{ type: "user", text: "Book a van" }, { type: "text", text: "Booked." }]);
  await chatIn(w, t, leoAt.place, "orders-1", { teamRead: ver }, [{ type: "user", text: "Fix it" }, { tool: "vault_login", command: "hunter2" }, { type: "text", text: "Fixed." }]);
  await chatIn(w, t, leoAt.place, "old-one1", {}); await chatIn(w, t, leoAt.place, "at-home1", { where: "local", teamRead: ver, title: "secret folder" });
  await w.bucket.put("coder/" + leo.id + "/mine-111/meta.json", JSON.stringify({ id: "mine-111", title: "Personal thing", teamRead: ver }));
  const d = await L.dm(mia); await L.say(d, "Lunch?"); await L.say(await L.all(), "Morning");
  const was = kept(w, t), p = await look(ana, leo.id); assert.equal(p.status, 200, JSON.stringify(p.d));
  assert.deepEqual(p.d.chats.map((c) => [c.id, c.kind]).sort(), [["gloopy-a", "mate"], ["orders-1", "coder"]]); assert.equal(p.d.talks, true);
  for (const x of ["secret folder", "Personal thing", leoAt.place]) assert.ok(!JSON.stringify(p.d).includes(x), x);
  const c = await look(ana, leo.id, "read", { chat: "orders-1" }); assert.equal(c.status, 200); assert.ok(JSON.stringify(c.d).includes("Fixed.")); assert.ok(!JSON.stringify(c.d).includes("hunter2"));
  for (const chat of ["at-home1", "old-one1", "mine-111", "../" + leo.id + "/mine-111"]) assert.ok((await look(ana, leo.id, "read", { chat })).status >= 403, chat);
  const l = await look(ana, leo.id, "talks"); assert.equal(l.status, 200); assert.deepEqual(l.d.chats.map((x) => x.name).sort(), ["All of us", "mia"]);
  const m = await look(ana, leo.id, "talk", { chat: d }); assert.deepEqual(m.d.msgs.map((x) => x.text), ["Lunch?"]);
  // Nothing was marked read, nothing written but the opening, no AI asked, no computer called.
  assert.equal(kept(w, t), was); assert.equal((await w.at(mia, t).start()).chats.find((x) => x.id === d).unread, 1);
});
run("every opening is in the team's activity, once a sitting; the person sees which chats and that their Messages were opened", async (w) => {
  const { url, ana, leo, leoAt, look, L } = await shop(w); await chatIn(w, null, leoAt.place, "orders-1", { teamRead: 1 }); await L.say(await L.all(), "Hi");
  const opened = async () => (await ana.get(url)).d.log.filter((x) => x.what === "opened");
  await look(ana, leo.id); await look(ana, leo.id); assert.equal((await opened()).length, 1); assert.equal((await opened())[0].to, "leo");
  await look(ana, leo.id, "read", { chat: "orders-1" }); await look(ana, leo.id, "talks"); assert.equal((await opened()).length, 1, "the same sitting");
  assert.deepEqual((await leo.get(url)).d.opens.map((o) => o.title).sort(), ["Messages", "T orders-1"]);
  w.forward(11 * 60_000); await look(ana, leo.id, "talks"); assert.equal((await opened()).length, 2);
});
run("who may not: another team's admin, a Standard seat, a Premium seat while it is off, somebody outside; and nobody opens the admin's", async (w) => {
  const { t, url, ana, max, leo, mia, leoAt, look } = await shop(w), zoe = w.as("zoe"), t2 = await w.team(zoe, "Other"), eve = w.as("eve"); await chatIn(w, t, leoAt.place, "orders-1", { teamRead: 1 }); await w.at(leo, t).say(await w.at(leo, t).all(), "Hi");
  for (const p of [zoe, eve, max, mia, leo]) for (const [what, q] of [["person", {}], ["read", { chat: "orders-1" }], ["talks", {}], ["talk", { chat: "all" }], ["talkfile", { file: "f" }]]) { const r = await look(p, leo.id, what, q); assert.ok(r.status === 403 || r.status === 404, p.name + " " + what + " " + r.status); assert.ok(!JSON.stringify(r.d).includes("Hi")); }
  // Through one's own team, with the other team's person.
  for (const what of ["person", "talks"]) assert.ok((await zoe.get("/team/" + t2.id + "/" + what + "?uid=" + leo.id, pass(leo.id))).status >= 403);
  for (const p of [max, leo, zoe, ana]) for (const what of ["person", "talks", "read"]) assert.ok((await look(p, ana.id, what, { chat: "orders-1" })).status >= 403, p.name + " the admin's " + what);
  await ana.post(url + "/set", { premiumSees: true }); for (const p of [max, leo]) assert.ok((await look(p, ana.id)).status >= 403);
  assert.equal((await ana.get(url)).d.log.filter((x) => x.what === "opened").length, 0, "nothing was opened");
});
run("the switch for Premium seats: off at first, the admin's alone; on, Standard ones after they agreed anew, never Premium ones or their private chats", async (w) => {
  const { t, url, ana, max, leo, mia, leoAt, maxAt, look, L } = await shop(w); assert.equal((await ana.get(url)).d.premiumSees, false);
  await chatIn(w, t, leoAt.place, "before-1", { teamRead: 1 }); for (const p of [max, leo]) assert.equal((await p.post(url + "/set", { premiumSees: true })).status, 403);
  const all = await L.all(); await L.say(all, "said before"); w.forward(1000);
  assert.equal((await ana.post(url + "/set", { premiumSees: true })).d.premiumSees, true); assert.ok((await ana.get(url)).d.log.some((x) => x.what === "premium sees on"));
  assert.deepEqual((await look(max, leo.id)).d.chats, [], "not before Leo has agreed to it"); assert.equal((await look(max, leo.id, "talks")).status, 403);
  assert.equal((await L.say(all, "x")).status, 403, "and Leo writes nothing before that"); const ask = (await leo.get("/team")).d.teams[0]; assert.deepEqual(ask.readers, ["ana", "max"]); assert.equal((await leo.post(url + "/agree", { ver: ask.askVer })).status, 200);
  w.forward(1000); await chatIn(w, t, leoAt.place, "after-11", { teamRead: ask.askVer }); await L.say(all, "said after"); const dm = await L.dm(ana), dx = await L.dm(max), dz = await L.dm(mia); await L.say(dm, "only for ana"); await L.say(dx, "for max"); await L.say(dz, "for mia");
  assert.deepEqual((await look(max, leo.id)).d.chats.map((c) => c.id), ["after-11"]); assert.equal((await look(max, leo.id, "read", { chat: "before-1" })).d.why, "before");
  const l = (await look(max, leo.id, "talks")).d.chats; assert.deepEqual(l.map((c) => c.name).sort(), ["All of us", "max", "mia"], "not the one with the admin"); assert.equal((await look(max, leo.id, "talk", { chat: dm })).status, 404);
  assert.deepEqual((await look(max, leo.id, "talk", { chat: all })).d.msgs.map((m) => m.text), ["said after"]); assert.equal((await look(ana, leo.id, "talk", { chat: all })).d.msgs.filter((m) => m.kind !== "note").length, 2);
  const zed = w.as("zed"); await w.join(t, ana, zed, { kind: "premium" }); assert.equal((await look(max, zed.id)).status, 403); assert.equal((await look(leo, maxAt.uid || max.id)).status, 403);
  await ana.post(url + "/set", { premiumSees: false }); for (const what of ["person", "talks"]) assert.equal((await look(max, leo.id, what)).status, 403, "off again, at once"); assert.equal((await look(ana, leo.id)).status, 200);
});
run("EVERY WRITE IS REFUSED ON A VIEWING PASS, by the server, wherever it is sent; so is every read that is not the seat's", async (w) => {
  const { t, url, ana, leo, leoAt, L } = await shop(w); await chatIn(w, t, leoAt.place, "orders-1", { teamRead: 1 }); const all = await L.all(), m = (await L.say(all, "Hi")).d.m, was = kept(w, t), h = pass(leo.id);
  // (The addresses are read out of the Worker itself, so that a new one is tried here too.)
  const src = ["coder-routes", "gloopy-routes", "team-routes", "messages-routes", "team-secure-routes", "plan-routes"].map((f) => { try { return readFileSync(new URL("../src/" + f + ".mjs", import.meta.url), "utf8"); } catch { return ""; } }).join("\n"), found = [...new Set([...src.matchAll(/(?:case |parts\[\d\] === |what === )"([a-z][a-z-]{2,20})"/g)].map((x) => x[1]))]; assert.ok(found.length > 40, String(found.length));
  const M = "/messages/" + t.id, P = "/projects/orders-1", tries = [...found.flatMap((x) => ["/" + x, P + "/" + x, url + "/" + x, M + "/" + x]), "/projects", P, P + "/message", P + "/stop", P + "/approve", P + "/answer", P + "/rename", "/gloopy/chats", "/gloopy/computer", "/gloopy/vault", "/gloopy/permissions", "/settings", "/connectors", "/connectors/cnotion001/accounts", "/connectors/cnotion001/accounts/cnotion001/use", "/voice/session", "/profile", "/plan/checkout", "/plan/cancel", M + "/send", M + "/edit", M + "/delete", M + "/react", M + "/read", M + "/ticket", M + "/files?chat=" + all, url + "/set", url + "/remove", url + "/agree", url + "/person?uid=" + leo.id, url + "/talk?uid=" + leo.id + "&chat=" + all];
  for (const at of new Set(tries)) for (const o of [h, { ...h, team: t.id }]) { const r = await ana.call("POST", at, { uid: leo.id, chat: all, text: "x", id: m.id, nonce: "12345678", title: "x", name: "x" }, o); assert.equal(r.status, 403, "POST " + at); assert.equal(r.d.place, "view", at); }
  for (const method of ["PUT", "PATCH", "DELETE"]) for (const at of ["/projects/orders-1", url, url + "/person?uid=" + leo.id, "/profile/photo", "/connectors/x", "/connectors/x/accounts/cnotion001"]) assert.equal((await ana.call(method, at, {}, h)).status, 403, method + at);
  for (const at of ["/projects", P + "/state", "/gloopy/vault", "/gloopy/chats", "/settings", "/connectors", "/plan", "/profile", url, url + "/usage", url + "/bills", url + "/export", url + "/shared", url + "/security", "/team", M + "/start", M + "/changes?since=0", M + "/chat?id=" + all, M + "/live", M + "/export", M + "/mates", url + "/person", url + "/person?uid=" + ana.id, url + "/talks?uid=" + ana.id]) for (const o of [h, { ...h, team: t.id }]) { const r = await ana.get(at, o); assert.equal(r.status, 403, "GET " + at); assert.equal(r.d.place, "view", at); }
  // Other doors of the Worker: the sign-in's, the machine's, the model's, Remote Control's.
  for (const at of ["/api/auth/session", "/api/coder/mcp", "/api/coder/model", "/api/coder/env", "/api/coder/remote/x", "/api/coder/desktop/vault", "/api/coder/team/" + t.id + "/security/mfa", "/api/coder/team/" + t.id + "/person/x?uid=" + leo.id, "/api/coder//team/" + t.id + "/person?uid=" + leo.id]) assert.equal((await w.fetch(new Request("https://coder.test" + at, { method: "POST", body: "{}", headers: { authorization: "Bearer " + ana.token, "x-coder-seat": leo.id } }))).status, 403, at);
  assert.equal(kept(w, t), was, "nothing was changed by any of it"); assert.equal((await ana.get(url)).d.name, "Sunny Shop");
});
run("the pass is no key: the admin's calls without it are the admin's own, and a made-up place opens nothing", async (w) => {
  const { t, url, ana, leo, leoAt, look, L } = await shop(w); await chatIn(w, t, leoAt.place, "orders-1", { teamRead: 1 }); const d = await L.dm(w.as("mia")); await L.say(d, "between us");
  assert.ok((await ana.get("/projects/orders-1/state", { team: t.id })).status >= 400); assert.equal((await w.at(ana, t).get("/chat?id=" + d)).status, 404, "in Messages themselves, a chat they are not in"); assert.equal((await w.at(ana, t).say(d, "hello")).status, 404);
  for (const team of [leoAt.place, t.id + "~" + leoAt.place]) assert.equal((await ana.get("/projects", { team })).status, 403);
  assert.ok((await look(ana, leoAt.place)).status >= 403); assert.equal((await look(ana, leo.id)).status, 200);
});
run("live lines: none can be opened from a look, with the header or with a ticket asked for on it", async (w) => {
  const { t, url, ana, leo, L } = await shop(w); await L.start();
  for (const at of ["/api/coder/messages/" + t.id + "/live", "/api/coder" + url + "/person?uid=" + leo.id, "/api/coder" + url + "/talk?uid=" + leo.id, "/api/coder/voice/line", "/api/coder/projects/x/term"]) { const r = await w.fetch(new Request("https://coder.test" + at, { headers: { upgrade: "websocket", authorization: "Bearer " + ana.token, "x-coder-seat": leo.id, "sec-websocket-protocol": "gf-messages, t123" } })); assert.equal(r.status, 403, at); }
  assert.equal((await ana.post("/messages/" + t.id + "/ticket", {}, pass(leo.id))).status, 403);
  // Their own line says nothing of what others say to each other.
  const a = await w.at(ana, t).line(), n = a.got.length; await L.say(await L.dm(w.as("mia")), "psst"); assert.equal(a.got.slice(n).filter((x) => x.t === "msg").length, 0);
});
run("stale: somebody who left or was removed can't be opened, an admin who handed over or was removed opens nothing, a deleted team neither", async (w) => {
  const { t, url, ana, max, leo, mia, leoAt, miaAt, look, L } = await shop(w); await chatIn(w, t, leoAt.place, "orders-1", { teamRead: 1 }); await chatIn(w, t, miaAt.place, "orders-2", { teamRead: 1 }); const all = await L.all(); await L.say(all, "Hi");
  const every = [["person", {}], ["read", { chat: "orders-1" }], ["talks", {}], ["talk", { chat: all }]]; for (const [x, q] of every) assert.equal((await look(ana, leo.id, x, q)).status, 200, x);
  await ana.post(url + "/remove", { uid: leo.id }); for (const [x, q] of every) assert.ok((await look(ana, leo.id, x, q)).status >= 403, "removed: " + x);
  assert.equal((await mia.post(url + "/leave")).status, 200); assert.ok((await look(ana, mia.id)).status >= 403);
  await w.join(t, ana, mia); assert.equal((await look(ana, mia.id)).status, 200, "back, and open again");
  assert.equal((await ana.post(url + "/hand", { uid: max.id })).status, 200); for (const x of ["person", "talks"]) assert.equal((await look(ana, mia.id, x)).status, 403, "not the admin any more");
  assert.deepEqual((await look(max, mia.id)).d.chats, [], "the new admin: nothing from before they agreed to that"); assert.equal((await look(max, mia.id, "talks")).status, 403);
  await max.post(url + "/remove", { uid: ana.id }); assert.equal((await look(ana, mia.id)).status, 403); assert.equal((await look(ana, max.id)).status, 403);
  await max.post(url + "/delete", { confirm: "Sunny Shop" }); assert.equal((await look(max, mia.id)).status, 403);
});
run("THE TEAM'S OWN PAGE IS NO OTHER WAY IN: the same calls without the pass follow the same rule, and are written down", async (w) => {
  const { t, url, ana, max, leo, mia, leoAt, miaAt, look } = await shop(w), did = (at, chat) => team(w.env, t.id, "did", { place: at.place, chat, kind: "coder", where: "cloud" }), opened = async () => (await ana.get(url)).d.log.filter((x) => x.what === "opened").length;
  for (const [at, id, meta] of [[leoAt, "orders-1", { teamRead: 1 }], [leoAt, "before-1", {}], [leoAt, "at-home1", { where: "local", teamRead: 1 }], [miaAt, "orders-2", { teamRead: 1 }]]) { await chatIn(w, t, at.place, id, meta, [{ type: "user", text: "words" }]); await did(at, id); }
  for (const over of [null, pass(leo.id)]) {
    const p = await look(ana, leo.id, "person", {}, over); assert.equal(p.status, 200); assert.deepEqual(p.d.chats.map((c) => c.id), ["orders-1"]); assert.ok(!/before-1|at-home1/.test(JSON.stringify(p.d)));
    assert.equal((await look(ana, leo.id, "read", { chat: "orders-1" }, over)).status, 200); for (const chat of ["before-1", "at-home1"]) assert.ok((await look(ana, leo.id, "read", { chat }, over)).status >= 403, chat);
    const m = await look(max, leo.id, "person", {}, over); assert.ok(over ? m.status === 403 : m.d.reads === false && m.d.chats.length === 0); assert.equal((await look(max, leo.id, "read", { chat: "orders-1" }, over)).status, 403);
  }
  assert.equal(await opened(), 1); await look(ana, mia.id, "person", {}, null); assert.equal(await opened(), 2, "written down from the team's page too"); await look(max, leo.id, "person", {}, null); await look(ana, ana.id, "person", {}, null); assert.equal(await opened(), 2, "nothing was opened");
  // (Who works on what: the name of a chat only when it may be read.)
  await did(leoAt, "before-1"); const v = (await ana.get(url)).d.people; assert.equal(v.find((p) => p.uid === leo.id).last.title, ""); assert.equal(v.find((p) => p.uid === mia.id).last.title, "T orders-2");
  await ana.post(url + "/remove", { uid: leo.id }); await mia.post(url + "/leave"); for (const p of [leo, mia]) for (const [what, q] of [["person", {}], ["read", { chat: p === leo ? "orders-1" : "orders-2" }]]) for (const over of [null, pass(p.id)]) assert.ok((await look(ana, p.id, what, q, over)).status >= 403, p.name + " has gone: " + what);
  assert.equal(await opened(), 2); assert.equal((await ana.get(url)).d.left.length, 2, "that they were here is still said");
});
run("a file in a chat of theirs opens; one they put in the box and didn't send, or from a chat that isn't theirs, does not", async (w) => {
  const { t, ana, leo, mia, look, L, A, I } = await shop(w), all = await L.all(), f = (await L.file(all, "a.txt", "hello")).d.file, g = (await L.file(all, "b.txt", "draft")).d.file; await L.say(all, "see", { files: [f.id] });
  const r = await look(ana, leo.id, "talkfile", { file: f.id }); assert.equal(r.status, 200); assert.equal(r.d, "hello"); assert.equal((await look(ana, leo.id, "talkfile", { file: g.id })).status, 404);
  const d = await A.dm(mia), k = (await A.file(d, "c.txt", "not leo's")).d.file; await A.say(d, "x", { files: [k.id] }); assert.equal((await look(ana, leo.id, "talkfile", { file: k.id })).status, 404); assert.equal((await look(ana, mia.id, "talkfile", { file: k.id })).status, 200); assert.ok(I);
});
run("Messages switched off for the team or for good: the rest of a seat still opens", async (w) => {
  const { ana, leo, look, L } = await shop(w); await L.start(); w.env.CODER_MESSAGES = "off"; assert.equal((await look(ana, leo.id)).d.talks, false); assert.ok((await look(ana, leo.id, "talks")).status >= 400);
  w.env.CODER_TEAMS = "off"; assert.ok((await look(ana, leo.id)).status >= 400);
});
run("Join is the yes to what its page said, and to no more", async (w) => {
  const [ana, leo, mia] = ["ana", "leo", "mia"].map((n) => w.as(n)), t = await w.team(ana), url = "/team/" + t.id, secret = async (p) => (await ana.post(url + "/invite", { emails: [p.email], kind: "standard", pay: true })).d.sent[0].link.split(".").at(-1), s = await secret(leo), s2 = await secret(mia);
  const seen = (await leo.post("/team/invite", { team: t.id, secret: s })).d; assert.equal(seen.team.premiumSees, false); assert.equal(seen.team.name, "Sunny Shop"); assert.equal((await ana.get(url)).d.people.length, 1, "looking is not joining");
  // The page was opened, then the admin let Premium seats look too: what Leo agreed to is less than that, so he is asked.
  await ana.post(url + "/set", { premiumSees: true }); const a = await leo.post("/team/join", { team: t.id, secret: s, agree: "admin" }); assert.equal(a.d.team.agreed, false); assert.ok(a.d.team.askVer);
  const b = await mia.post("/team/join", { team: t.id, secret: s2, agree: "premium" }); assert.equal(b.d.team.agreed, true);
});
test("a chat on a computer is not in the list even when its record says otherwise", async () => {
  const m = new Map([["coder/p/local-11/meta.json", { where: "local", teamRead: 1 }], ["coder/p/cloud-11/meta.json", { teamRead: 1, title: "A" }], ["coder/p/other-11/meta.json", { teamRead: 2 }], ["coder/p/x/y/meta.json", { teamRead: 1 }]]);
  const B = { list: async ({ prefix }) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }), get: async (k) => (m.has(k) ? { text: async () => JSON.stringify(m.get(k)), etag: "1", httpEtag: '"1"' } : null) };
  assert.deepEqual((await openChats(B, "p", [1])).map((c) => c.id), ["cloud-11"]); assert.deepEqual(await openChats(B, "p", []), []); assert.ok(team && PNG);
});
