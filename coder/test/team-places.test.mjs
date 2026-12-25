// PERSONAL AND THE TEAM, KEPT APART (2026-12-25): attacked through the real Worker. What is one place's is never seen or used in the other,
// and somebody who left is out at once, whatever they still hold.
import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./team-fakes.mjs";
import { isPlace, newPlace, newTeamId, teamOf, placeShut } from "../src/team-place.mjs";
import { teammate, teammates } from "../src/team-profile.mjs";
import { team } from "../src/team-ledger.mjs";
import { eraseDue } from "../src/team-routes.mjs";
import { triggerHookCall } from "../src/coder-schedules.mjs";

const DAY = 86400000;
const run = (name, fn, o) => test(name, async () => { const w = world(o); try { await fn(w); } finally { w.end(); } });
const three = async (w) => { const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana); return { ana, leo, mia, t, url: "/team/" + t.id, leoAt: await w.join(t, ana, leo), miaAt: await w.join(t, ana, mia) }; };

test("a place's id is no sign-in's, says its team, and can't be guessed", () => {
  const id = newTeamId(), a = newPlace(id), b = newPlace(id);
  assert.ok(isPlace(a)); assert.equal(teamOf(a), id); assert.notEqual(a, b);
  assert.equal(isPlace("6c656f78-7878-4aaa-8aaa-6c656f787878"), false);
});
run("a setting, a name and a memory of one place are not in the other, for the same person", async (w) => {
  const { leo, t } = await three(w), o = { team: t.id };
  await leo.post("/profile", { name: "Leo at home" }); await leo.post("/profile", { name: "Leo at work", does: "Orders" }, o);
  assert.equal((await leo.get("/profile")).d.name, "Leo at home"); assert.equal((await leo.get("/profile", o)).d.name, "Leo at work");
  await leo.post("/settings", { instructions: "home words" }); await leo.post("/settings", { instructions: "work words" }, o);
  const inTeam = JSON.stringify((await leo.get("/settings", o)).d), own = JSON.stringify((await leo.get("/settings")).d);
  assert.ok(!inTeam.includes("home words") && !own.includes("work words"));
  // (Nothing written in the team is under their own id, and nothing of theirs under the place's.)
  const place = (await leo.get("/team")).d.teams[0].place;
  for (const k of w.bucket.keys("coder/" + leo.id + "/")) assert.ok(!JSON.stringify(w.bucket.json(k) || "").includes("work"), k);
  for (const k of w.bucket.keys("coder/" + place + "/")) assert.ok(!JSON.stringify(w.bucket.json(k) || "").includes("home words"), k);
});
run("a guessed team, a made-up one, and somebody else's place: refused, never answered from Personal", async (w) => {
  const { t, leoAt } = await three(w), eve = w.as("eve");
  await eve.post("/profile", { name: "Eve" });
  for (const team of [t.id, "000000000000", "x", t.id.toUpperCase(), t.id + "~" + t.id, leoAt.place]) {
    const r = await eve.get("/profile", { team }); assert.equal(r.status, 403, team); assert.equal(r.d.place, "gone"); assert.ok(!JSON.stringify(r.d).includes("Eve"));
  }
  for (const [m, p, b] of [["GET", ""], ["GET", "/usage"], ["GET", "/shared"], ["GET", "/bills"], ["GET", "/export"], ["GET", "/person?uid=" + eve.id], ["GET", "/photo?uid=" + eve.id], ["POST", "/invite", { emails: ["eve@x.test"] }], ["GET", "/read?uid=" + eve.id + "&chat=abcd"], ["POST", "/agree", { ver: 1 }], ["POST", "/hand", { uid: eve.id }], ["POST", "/delete", { confirm: "Sunny Shop" }], ["POST", "/leave"]]) assert.equal((await eve.call(m, "/team/" + t.id + p, b)).status, 403, m + p);
});
run("removed: out at once on every device, with every address and pass; the team keeps the work, and it is back if they are", async (w) => {
  const { ana, leo, t, url, leoAt } = await three(w), o = { team: t.id };
  await leo.post("/profile", { name: "Leo at work" }, o);
  const key = "coder/" + leoAt.place + "/c1234567/meta.json"; await w.bucket.put(key, JSON.stringify({ title: "Orders page" }));
  assert.equal(await placeShut(w.env, leoAt.place), false);
  assert.equal((await ana.post(url + "/remove", { uid: leo.id })).status, 200);
  const two = await Promise.all([leo.get("/profile", o), leo.get("/projects", o), leo.post("/projects", {}, o), leo.get(url), leo.get(url + "/export")]);
  for (const r of two) { assert.equal(r.status, 403); assert.equal(r.d.place, "gone"); }
  assert.equal(await placeShut(w.env, leoAt.place), true);
  assert.equal((await leo.get("/profile")).status, 200, "Personal goes on");
  assert.deepEqual((await leo.get("/team")).d.teams, []);
  assert.ok(w.bucket.m.has(key));
  assert.equal((await ana.get(url)).d.left[0].name, "Leo at work");
  const back = await w.join(t, ana, leo);
  assert.equal(back.place, leoAt.place); assert.equal((await leo.get("/profile", o)).d.name, "Leo at work");
});
run("a schedule's address made in the team stops with its person", async (w) => {
  const { ana, leo, url, leoAt } = await three(w);
  await w.bucket.put("coder/trigger-hooks/x.json", "{}");
  await ana.post(url + "/remove", { uid: leo.id });
  const r = await triggerHookCall(new Request("https://coder.test/", { method: "POST" }), w.env, w.bucket, { uid: leoAt.place, id: "abcdefgh", token: "x" }).catch(() => null);
  assert.ok(!r || r.status >= 400);
});
run("the team switched off: every place is shut, Personal goes on", async (w) => {
  const { leo, t } = await three(w);
  w.env.CODER_TEAMS = "off";
  const r = await leo.get("/profile", { team: t.id }); assert.equal(r.status, 403); assert.equal(r.d.place, "off");
  assert.equal((await leo.get("/profile")).status, 200); assert.equal((await leo.get("/team")).d.on, false);
  assert.equal((await leo.post("/team", { name: "x" })).status, 404);
});
run("the team's record can't be reached: nobody is let in on a guess", async (w) => {
  const { leo, t } = await three(w); w.env.TEAM.fail = true;
  const r = await leo.get("/profile", { team: t.id }); assert.ok(r.status >= 500); assert.ok(!JSON.stringify(r.d).includes("leo"));
});

run("invites: one address, once, 21 days; sent again, the link before stops; cancelled", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), eve = w.as("eve"), t = await w.team(ana), url = "/team/" + t.id;
  const send = async () => { const r = await ana.post(url + "/invite", { emails: [leo.email], kind: "standard" }); return [r.d.sent[0].link.split(".").at(-1), r.d.invites[0].id]; }, join = (p, secret) => p.post("/team/join", { team: t.id, secret });
  let [s, id] = await send();
  const other = await join(eve, s); assert.equal(other.status, 403); assert.ok(!JSON.stringify(other.d).includes("Sunny"), "not even the team's name");
  assert.ok(!JSON.stringify([...w.env.TEAM.all.values()].map((x) => [...x.kept.values()])).includes(s), "the link itself is not kept");
  const r = await ana.post(url + "/resend", { id }); const s2 = r.d.sent[0].link.split(".").at(-1);
  assert.equal((await join(leo, s)).status, 404);
  w.forward(21 * DAY + 1000); w.stripe.subs[0].items.data.forEach((i) => { i.current_period_end += 40 * 86400; }); await ana.get(url + "?fresh=1");
  assert.equal((await join(leo, s2)).d.why, "old");
  [s, id] = await send(); await ana.post(url + "/uninvite", { id }); assert.equal((await join(leo, s)).status, 404);
  [s] = await send(); assert.equal((await join(leo, s)).status, 200); assert.equal((await join(eve, s)).status, 409); assert.equal((await join(leo, s)).status, 200, "pressed twice");
});
run("what each role may do, asked of the server", async (w) => {
  const { ana, leo, mia, url } = await three(w), eve = "eve@shop.test";
  await ana.post(url + "/role", { uid: leo.id, role: "admin" });
  const say = async (p, what, b) => (await p.post(url + "/" + what, b)).status;
  // A Member.
  for (const [what, b] of [["invite", { emails: [eve] }], ["remove", { uid: leo.id }], ["seat", { uid: mia.id, kind: "premium" }], ["role", { uid: mia.id, role: "admin" }], ["set", { name: "Mine" }], ["perm", { key: "terminal", mode: "allow" }], ["connector", { name: "x", url: "https://x.test" }], ["cancel"], ["yearly"], ["portal"], ["delete", { confirm: "Sunny Shop" }], ["clear", { uid: leo.id, what: "name" }]]) assert.ok((await say(mia, what, b)) >= 400, "member " + what);
  assert.equal((await mia.get(url + "/usage")).status, 403);
  const seen = (await mia.get(url)).d; assert.ok(!seen.bill && !seen.invites && !seen.log && !JSON.stringify(seen.people).includes("chats"));
  assert.ok(!JSON.stringify(seen).includes("place\":\"" ), "no place's id");
  // An Admin.
  for (const [what, b] of [["remove", { uid: ana.id }], ["seat", { uid: mia.id, kind: "premium" }], ["role", { uid: mia.id, role: "admin" }], ["hand", { uid: leo.id }], ["set", { more: { on: true } }], ["cancel"], ["checkout", { kind: "team" }], ["portal"], ["delete", { confirm: "Sunny Shop" }], ["invite", { emails: [eve], role: "admin" }]]) assert.ok((await say(leo, what, b)) >= 400, "admin " + what);
  assert.equal((await leo.get(url + "/bills")).status, 403); assert.equal((await leo.get(url)).d.bill, undefined);
  // An admin adds nothing to the bill: the owner is asked, and nobody is invited until the yes.
  const asked = await leo.post(url + "/invite", { emails: [eve], kind: "standard" }); assert.deepEqual(asked.d.asked, [eve]); assert.equal(asked.d.invites.length, 0); assert.equal(asked.d.sent, undefined);
  const want = (await ana.get(url)).d.wants[0]; assert.equal(want.by, "leo"); assert.equal(want.cents, 3000);
  assert.equal(await say(leo, "answer", { id: want.id, yes: true }), 403); assert.equal(await say(mia, "answer", { id: want.id, yes: true }), 403);
  const total = w.stripe.total(), yes = await ana.post(url + "/answer", { id: want.id, yes: true }); assert.equal(yes.d.wants.length, 0); assert.equal(yes.d.invites.length, 1); assert.equal(yes.d.sent[0].email, eve); assert.equal(w.stripe.total(), total);
  await ana.post(url + "/uninvite", { id: yes.d.invites[0].id });
  await leo.post(url + "/invite", { emails: [eve], kind: "premium" }); const w2 = (await ana.get(url)).d.wants[0]; await ana.post(url + "/answer", { id: w2.id, yes: false }); assert.equal((await ana.get(url)).d.wants.length, 0);
  assert.equal(await say(leo, "remove", { uid: mia.id }), 200);
  assert.equal(await say(leo, "invite", { emails: [eve], kind: "standard" }), 200, "into the seat that is free now");
  // Changed back while their page is open.
  await ana.post(url + "/role", { uid: leo.id, role: "member" });
  assert.equal((await leo.get(url + "/usage")).status, 403);
  assert.equal(await say(ana, "leave"), 409, "the owner can't leave");
  const log = (await ana.get(url)).d.log.map((x) => x.what); for (const x of ["invited", "joined", "role", "removed"]) assert.ok(log.includes(x), x);
});
run("a Premium seat gives nothing of the membership", async (w) => {
  const { ana, mia, t, url } = await three(w), max = w.as("max"); await w.join(t, ana, max, { kind: "premium" }); const n = w.stripe.asked.filter((x) => x.m !== "GET").length;
  for (const [what, b] of [["invite", { emails: ["x@y.test"] }], ["remove", { uid: mia.id }], ["seat", { uid: mia.id, kind: "premium", pay: true }], ["seat", { uid: max.id, kind: "standard" }], ["role", { uid: max.id, role: "admin" }], ["hand", { uid: max.id }], ["set", { name: "Mine" }], ["cancel"], ["resume"], ["yearly"], ["portal"], ["checkout", { kind: "pack", uid: max.id }], ["checkout", { kind: "team", every: "year" }], ["delete", { confirm: "Sunny Shop" }], ["undo"], ["perm", { key: "terminal", mode: "allow" }]]) assert.equal((await max.post(url + "/" + what, b)).status, 403, what);
  for (const what of ["/bills", "/usage"]) assert.equal((await max.get(url + what)).status, 403);
  assert.equal(w.stripe.asked.filter((x) => x.m !== "GET").length, n, "nothing reached the payment service");
});
run("a hundred at most, waiting invites among them, and two at once can't pass it", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), url = "/team/" + t.id;
  for (let i = 0; i < 4; i++) { const n = i === 3 ? 24 : 25; assert.equal((await ana.post(url + "/invite", { emails: Array.from({ length: n }, (_, k) => "p" + i + "x" + k + "@shop.test"), kind: "standard" })).status, 200); }
  const more = await ana.post(url + "/invite", { emails: ["last@shop.test"], kind: "standard" }); assert.equal(more.d.why, "full"); assert.equal(more.d.max, 100);
  assert.equal((await ana.get(url)).d.count, 100);
});

run("their name and picture in the team: a copy at first, theirs to change, and only taken away by an admin", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const put = async (p, bytes, type, o) => { const real = w.fetch; let out; w.fetch = async (r) => real(new Request(r.url, { method: "POST", headers: { ...Object.fromEntries(r.headers), "content-type": type }, body: bytes })); try { out = await p.post("/profile/photo", {}, o); } finally { w.fetch = real; } return out; };
  await leo.post("/profile", { name: "Leo" }); assert.equal((await put(leo, png, "image/png")).status, 200);
  const t = await w.team(ana), url = "/team/" + t.id, at = { team: t.id }; await w.join(t, ana, leo); await w.join(t, ana, mia);
  const him = async () => (await mia.get(url)).d.people.find((p) => p.uid === leo.id);
  assert.equal((await him()).name, "Leo"); assert.ok((await him()).pic > 0); assert.equal((await mia.get(url + "/photo?uid=" + leo.id)).status, 200);
  await leo.post("/profile", { name: "Leo from Orders", does: "Orders" }, at);
  assert.equal((await leo.get("/profile")).d.name, "Leo"); assert.equal((await him()).does, "Orders");
  assert.equal((await put(leo, png, "image/jpeg", at)).status, 415, "the same checks");
  await leo.call("DELETE", "/profile/photo", undefined, at); assert.equal((await him()).pic, 0); assert.equal((await leo.get("/profile")).d.photo, true);
  await put(leo, png, "image/png", at); assert.ok((await him()).pic > 0);
  assert.equal((await mia.post(url + "/clear", { uid: leo.id, what: "photo" })).status, 403);
  await ana.post(url + "/clear", { uid: leo.id, what: "photo" }); assert.equal((await mia.get(url + "/photo?uid=" + leo.id)).status, 404); assert.equal((await leo.get("/profile", at)).d.photo, false);
  await ana.post(url + "/clear", { uid: leo.id, what: "name" }); assert.equal((await him()).name, "leo");
  // The one function for the parts built on top.
  assert.deepEqual(await teammate(w.env, t.id, mia.id, ana.id), { uid: ana.id, name: "ana", role: "owner", does: "", pic: 0, here: true });
  assert.equal((await teammates(w.env, t.id, mia.id)).length, 3); await assert.rejects(teammate(w.env, t.id, w.as("eve").id, ana.id), /place gone/);
});

const chatIn = async (w, t, at, id, meta = {}, events = []) => { const k = "coder/" + at.place + "/" + id + "/"; await w.bucket.put(k + "meta.json", JSON.stringify({ id, title: "Orders page", ...meta })); await w.bucket.put(k + "events.json", JSON.stringify(events)); await team(w.env, t.id, "did", { place: at.place, chat: id, kind: "coder", where: meta.where || "cloud" }); };
run("reading: a Premium seat reads Standard ones, after their yes, view only, and each opening is seen", async (w) => {
  const { ana, leo, mia, t, url, leoAt } = await three(w), o = { team: t.id }, max = w.as("max"), maxAt = await w.join(t, ana, max, { kind: "premium" });
  const read = (p, id, who = leo) => p.get(url + "/read?uid=" + who.id + "&chat=" + id);
  // Before the yes: looking goes on, writing doesn't, and what is there stays closed.
  await chatIn(w, t, leoAt, "before01");
  const no = await leo.post("/projects", { title: "x" }, o); assert.equal(no.status, 403); assert.equal(no.d.place, "agree"); assert.equal(no.d.ver, 1); assert.deepEqual(no.d.readers, ["ana", "max"]);
  assert.equal((await leo.get("/projects", o)).status, 200); assert.equal((await read(ana, "before01")).d.why, "before");
  // A Premium seat is asked too, about the owner only; the owner is asked nothing.
  const pm = await max.post("/projects", { title: "x" }, o); assert.equal(pm.d.place, "agree"); assert.deepEqual(pm.d.readers, ["ana"]); assert.notEqual((await ana.post("/projects", { title: "x" }, o)).d.place, "agree");
  await chatIn(w, t, maxAt, "premium0"); assert.equal((await max.post(url + "/agree", { ver: 1 })).status, 200);
  assert.equal((await leo.post(url + "/agree", { ver: 9 })).status, 409); assert.equal((await leo.post(url + "/agree", { ver: 1 })).status, 200);
  assert.notEqual((await leo.post("/projects", { title: "x" }, o)).d.place, "agree");
  const key = "sk-ant-" + "api03-" + "A1b2C3d4".repeat(6);
  await chatIn(w, t, leoAt, "after001", { teamRead: 1 }, [{ type: "user", text: "Fix the pay button. My key is " + key }, { tool: "vault_login", verb: "Used", command: "bank password hunter2" }, { type: "ask", token: "tok123" }, { type: "text", text: "Fixed." }]);
  await chatIn(w, t, leoAt, "local001", { teamRead: 1, where: "local", name: "secret folder" }, [{ type: "user", text: "words at home" }]);
  await chatIn(w, t, maxAt, "premium1", { teamRead: 1 });
  // Both Premium seats read it; nobody else does.
  for (const p of [ana, max]) { const r = await read(p, "after001"), s = JSON.stringify(r.d); assert.equal(r.status, 200); assert.ok(s.includes("Fixed.")); for (const x of [key, "hunter2", "tok123"]) assert.ok(!s.includes(x), x); }
  for (const p of [leo, mia, w.as("eve")]) assert.equal((await read(p, "after001")).status, 403);
  // The owner reads Premium, after their yes; Premium reads no Premium; nobody reads the owner.
  const zed = w.as("zed"); await w.join(t, ana, zed, { kind: "premium" });
  assert.equal((await read(ana, "premium1", max)).status, 200); assert.equal((await read(ana, "premium0", max)).d.why, "before"); assert.equal((await read(zed, "premium1", max)).d.why, "reader");
  await chatIn(w, t, { place: t.place }, "owners01", { teamRead: 1 }); for (const p of [max, leo]) assert.equal((await read(p, "owners01", ana)).d.why, "reader");
  assert.equal((await read(ana, "local001")).d.why, "local");
  const list = (await max.get(url + "/person?uid=" + leo.id)).d; assert.deepEqual(list.chats.map((c) => c.id), ["after001"]); assert.ok(!JSON.stringify((await ana.get(url + "/person?uid=" + leo.id)).d).includes("secret folder"));
  assert.equal((await mia.get(url + "/person?uid=" + leo.id)).status, 403);
  // A Premium seat that is no admin sees who works on what, not the rest.
  const v = (await max.get(url)).d; assert.ok(v.people.find((p) => p.uid === leo.id).last); assert.ok(!v.bill && !v.invites && !v.log); assert.equal((await max.get(url + "/usage")).status, 403);
  // The person sees each opening, by name.
  const seen = (await leo.get(url)).d; assert.deepEqual(seen.opens.map((x) => x.by).sort(), ["ana", "max"]); assert.equal(seen.opens[0].title, "Orders page"); assert.deepEqual(seen.readers.slice(0, 2), ["ana", "max"]);
  // An admin on a Standard seat reads nothing.
  await ana.post(url + "/role", { uid: mia.id, role: "admin" }); assert.equal((await read(mia, "after001")).d.why, "reader");
});
run("the seat decides: who comes down is asked again, who goes up is read by the owner alone, and a new owner starts from new", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), max = w.as("max"), t = await w.team(ana), url = "/team/" + t.id, o = { team: t.id }, leoAt = await w.join(t, ana, leo), maxAt = await w.join(t, ana, max, { kind: "premium" });
  const read = async (p, id, who) => (await p.get(url + "/read?uid=" + who.id + "&chat=" + id)).d.why || "yes", seat = (p, kind) => ana.post(url + "/seat", { uid: p.id, kind });
  await leo.post(url + "/agree", { ver: 1 }); await max.post(url + "/agree", { ver: 1 }); await chatIn(w, t, leoAt, "leo1", { teamRead: 1 }); await chatIn(w, t, maxAt, "max1", { teamRead: 1 });
  assert.equal(await read(max, "leo1", leo), "yes");
  // Leo up: Premium seats lose the reading at once, the owner keeps it, and Leo isn't asked again.
  await seat(leo, "premium"); assert.equal(await read(max, "leo1", leo), "reader"); assert.equal(await read(ana, "leo1", leo), "yes"); assert.notEqual((await leo.post("/projects", {}, o)).d.place, "agree");
  await chatIn(w, t, leoAt, "leo2", { teamRead: 1 });
  // Leo down: asked again; what was written before stays closed to Premium seats, and open to the owner.
  await seat(leo, "standard"); const q = await leo.post("/projects", {}, o); assert.equal(q.d.place, "agree"); assert.deepEqual(q.d.readers, ["ana", "max"]); assert.equal((await leo.post(url + "/agree", { ver: 1 })).status, 409);
  await leo.post(url + "/agree", { ver: q.d.ver }); await chatIn(w, t, leoAt, "leo3", { teamRead: q.d.ver });
  assert.equal(await read(max, "leo2", leo), "before"); assert.equal(await read(max, "leo3", leo), "yes"); assert.equal(await read(ana, "leo2", leo), "yes");
  // Max down: no more reading.
  await seat(max, "standard"); assert.equal(await read(max, "leo3", leo), "reader"); assert.deepEqual((await leo.get(url)).d.readers, ["ana"]); await seat(max, "premium");
  // Handed over: everybody is asked again, and the new owner reads only what comes after.
  await ana.post(url + "/role", { uid: max.id, role: "admin" }); assert.equal((await ana.post(url + "/hand", { uid: max.id })).status, 200);
  assert.equal(await read(max, "leo3", leo), "before"); const h = await leo.post("/projects", {}, o); assert.equal(h.d.place, "agree"); assert.deepEqual(h.d.readers, ["max", "ana"]); assert.equal((await ana.post("/projects", {}, o)).d.place, "agree");
  assert.equal(await read(ana, "leo3", leo), "yes", "a Premium seat still"); await leo.post(url + "/agree", { ver: h.d.ver }); await chatIn(w, t, leoAt, "leo4", { teamRead: h.d.ver }); assert.equal(await read(max, "leo4", leo), "yes"); assert.equal(await read(ana, "max1", max), "reader");
}, { plans: false, free: "ana@shop.test" });

run("deleted: shut for everybody, 14 days to bring it back, then gone with all its places and the plan", async (w) => {
  const { ana, leo, t, url, leoAt } = await three(w), key = "coder/" + leoAt.place + "/c1234567/meta.json"; await w.bucket.put(key, "{}");
  assert.equal((await ana.post(url + "/delete", { confirm: "sunny" })).status, 400);
  assert.equal((await ana.post(url + "/delete", { confirm: "Sunny Shop" })).d.deleted, true);
  assert.equal((await leo.get("/profile", { team: t.id })).status, 403); assert.equal(w.stripe.subs[0].cancel_at_period_end, true);
  assert.equal((await ana.get("/team")).d.deleted[0].id, t.id); assert.equal((await leo.get("/team")).d.deleted, undefined); assert.equal((await leo.post(url + "/undo")).status, 403);
  assert.equal((await ana.post(url + "/undo")).status, 200); assert.equal((await leo.get("/profile", { team: t.id })).status, 200); assert.equal(w.stripe.subs[0].cancel_at_period_end, false);
  await ana.post(url + "/delete", { confirm: "Sunny Shop" }); w.forward(13 * DAY); await eraseDue(w.env); assert.ok(w.bucket.m.has(key));
  w.forward(DAY + 1000); for (let i = 0; i < 6; i++) await eraseDue(w.env);
  assert.ok(!w.bucket.m.has(key)); assert.equal(w.stripe.subs[0].status, "canceled"); assert.equal((await ana.post(url + "/undo")).status, 404);
  assert.deepEqual(w.bucket.keys("coder/team-erase/"), []);
});
run("free accounts can try a team while nothing is sold; everybody else can't", async (w) => {
  const ana = w.as("ana"), eve = w.as("eve"), t = await w.team(ana); assert.equal(t.state, "free");
  assert.equal((await eve.post("/team", { name: "x" })).status, 403); assert.equal((await w.join(t, ana, eve)).role, "member"); assert.equal(w.stripe.asked.length, 0);
}, { plans: false, free: "ana@shop.test" });
