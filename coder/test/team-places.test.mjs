// PERSONAL AND THE TEAM, KEPT APART (2026-12-25): attacked through the real Worker. What is one place's is never seen or used in the other,
// and somebody who left is out at once, whatever they still hold.
import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./team-fakes.mjs";
import { isPlace, newPlace, newTeamId, teamOf, placeShut } from "../src/team-place.mjs";
import { teammate, teammates } from "../src/team-profile.mjs";
import { team } from "../src/team-ledger.mjs";
import { eraseDue } from "../src/team-routes.mjs";
import { ownerSkills, ownerPluginParts } from "../src/coder-plugins.mjs";
import { readPermissions } from "../src/coder-routes.mjs";
import { triggerHookCall } from "../src/coder-schedules.mjs";
import { shareRoutes } from "../src/mate-share.mjs";
import { handleLegal } from "../src/coder-legal.mjs";
import { chatPreview, handlePreview } from "../src/coder-apppreview.mjs";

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
  await leo.post("/team/" + t.id + "/agree", { ver: 1 });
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
  const send = async () => { const r = await ana.post(url + "/invite", { emails: [leo.email], kind: "standard", pay: true }); return [r.d.sent[0].link.split(".").at(-1), r.d.invites[0].id]; }, join = (p, secret) => p.post("/team/join", { team: t.id, secret });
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
run("Premium (Admin), Premium, Standard: what each may do, asked of the server itself", async (w) => {
  const { ana, leo, mia, t, url } = await three(w), max = w.as("max"), eve = "eve@shop.test"; await w.join(t, ana, max, { kind: "premium" });
  const n = w.stripe.asked.filter((x) => x.m !== "GET").length, was = JSON.stringify((await ana.get(url)).d.people.map((p) => [p.uid, p.kind, p.role]));
  for (const p of [max, mia]) {
    for (const [what, b] of [["invite", { emails: [eve] }], ["resend", { id: "x" }], ["uninvite", { id: "x" }], ["remove", { uid: leo.id }], ["remove", { uid: ana.id }], ["seat", { uid: p.id, kind: "premium", pay: true }], ["seat", { uid: leo.id, kind: "standard" }], ["hand", { uid: p.id }], ["set", { name: "Mine" }], ["set", { more: { on: true } }], ["set", { premiumSees: true }], ["logo", { pic: "" }], ["perm", { key: "terminal", mode: "allow" }], ["connector", { name: "x", url: "https://x.test" }], ["skill", { name: "x" }], ["cancel"], ["resume"], ["yearly"], ["portal"], ["checkout", { kind: "pack", uid: p.id }], ["checkout", { kind: "team", every: "year" }], ["delete", { confirm: "Sunny Shop" }], ["undo"], ["clear", { uid: leo.id, what: "name" }]]) assert.equal((await p.post(url + "/" + what, b)).status, 403, p.name + " " + what);
    for (const what of ["/bills", "/usage"]) assert.equal((await p.get(url + what)).status, 403);
    const v = (await p.get(url)).d; assert.ok(!v.bill && !v.invites && !v.log && !v.left && !v.more); assert.ok(!JSON.stringify(v).includes('"place"'), "no place's id");
  }
  assert.equal(w.stripe.asked.filter((x) => x.m !== "GET").length, n, "nothing reached the payment service"); assert.equal(JSON.stringify((await ana.get(url)).d.people.map((p) => [p.uid, p.kind, p.role])), was);
  assert.ok(!JSON.stringify((await mia.get(url)).d.people).includes('"last"'), "Standard sees nothing of others' work"); assert.equal((await mia.get(url + "/person?uid=" + leo.id)).status, 403);
  // Handed over: to a Premium seat only; the old owner is Premium, and can't do an owner's things any more.
  assert.equal((await ana.post(url + "/leave")).status, 409); assert.equal((await ana.post(url + "/hand", { uid: leo.id })).d.why, "premium");
  assert.equal((await ana.post(url + "/hand", { uid: max.id })).status, 200); assert.equal((await ana.post(url + "/set", { name: "Mine" })).status, 403); assert.equal((await ana.get(url)).d.me.kind, "premium"); assert.equal((await max.post(url + "/remove", { uid: leo.id })).status, 200);
  const log = (await max.get(url)).d.log.map((x) => x.what); for (const x of ["invited", "joined", "handed over", "removed"]) assert.ok(log.includes(x), x);
});
run("a hundred at most, waiting invites among them, and two at once can't pass it", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), url = "/team/" + t.id;
  for (let i = 0; i < 5; i++) { const n = i === 4 ? 19 : 20; assert.equal((await ana.post(url + "/invite", { emails: Array.from({ length: n }, (_, k) => "p" + i + "x" + k + "@shop.test"), kind: "standard", pay: true })).status, 200); }
  const more = await ana.post(url + "/invite", { emails: ["last@shop.test"], kind: "standard", pay: true }); assert.equal(more.d.why, "full"); assert.equal(more.d.max, 100);
  assert.equal((await ana.get(url)).d.count, 100);
});

run("their name and picture in the team: a copy at first, theirs to change, and only taken away by the owner", async (w) => {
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
  assert.deepEqual(await teammate(w.env, t.id, mia.id, ana.id), { uid: ana.id, name: "ana", role: "owner", kind: "premium", does: "", pic: 0, here: true });
  assert.equal((await teammates(w.env, t.id, mia.id)).length, 3); await assert.rejects(teammate(w.env, t.id, w.as("eve").id, ana.id), /place gone/);
});

const chatIn = async (w, t, at, id, meta = {}, events = []) => { const k = "coder/" + at.place + "/" + id + "/"; await w.bucket.put(k + "meta.json", JSON.stringify({ id, title: "Orders page", ...meta })); await w.bucket.put(k + "events.json", JSON.stringify(events)); await team(w.env, t.id, "did", { place: at.place, chat: id, kind: "coder", where: meta.where || "cloud" }); };
run("reading: where the admin has switched it on, a Premium seat reads Standard ones, after their yes, view only, and each opening is seen", async (w) => {
  const { ana, leo, mia, t, url, leoAt } = await three(w), o = { team: t.id }, max = w.as("max"), maxAt = await w.join(t, ana, max, { kind: "premium" });
  await ana.post(url + "/set", { premiumSees: true }); const V = 2; // (asked anew by the switch)
  const read = (p, id, who = leo) => p.get(url + "/read?uid=" + who.id + "&chat=" + id);
  // Before the yes: looking goes on, writing doesn't, and what is there stays closed.
  await chatIn(w, t, leoAt, "before01");
  const no = await leo.post("/projects", { title: "x" }, o); assert.equal(no.status, 403); assert.equal(no.d.place, "agree"); assert.equal(no.d.ver, V); assert.deepEqual(no.d.readers, ["ana", "max"]);
  assert.equal((await leo.get("/projects", o)).status, 200); assert.equal((await read(ana, "before01")).d.why, "before");
  // A Premium seat is asked too, about the owner only; the owner is asked nothing.
  const pm = await max.post("/projects", { title: "x" }, o); assert.equal(pm.d.place, "agree"); assert.deepEqual(pm.d.readers, ["ana"]); assert.notEqual((await ana.post("/projects", { title: "x" }, o)).d.place, "agree");
  await chatIn(w, t, maxAt, "premium0"); assert.equal((await max.post(url + "/agree", { ver: 1 })).status, 200);
  assert.equal((await leo.post(url + "/agree", { ver: 9 })).status, 409); assert.equal((await leo.post(url + "/agree", { ver: 1 })).status, 409, "what they were asked before the switch is no yes to this"); assert.equal((await leo.post(url + "/agree", { ver: V })).status, 200);
  assert.notEqual((await leo.post("/projects", { title: "x" }, o)).d.place, "agree");
  const key = "sk-ant-" + "api03-" + "A1b2C3d4".repeat(6);
  await chatIn(w, t, leoAt, "after001", { teamRead: V }, [{ type: "user", text: "Fix the pay button. My key is " + key }, { tool: "vault_login", verb: "Used", command: "bank password hunter2" }, { type: "ask", token: "tok123" }, { type: "text", text: "Fixed." }]);
  await chatIn(w, t, leoAt, "local001", { teamRead: V, where: "local", name: "secret folder" }, [{ type: "user", text: "words at home" }]);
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
});
run("the seat decides: who comes down is asked again, who goes up is read by the owner alone, and a new owner starts from new", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), max = w.as("max"), t = await w.team(ana), url = "/team/" + t.id, o = { team: t.id }, on = await ana.post(url + "/set", { premiumSees: true }), leoAt = await w.join(t, ana, leo), maxAt = await w.join(t, ana, max, { kind: "premium" });
  const read = async (p, id, who) => (await p.get(url + "/read?uid=" + who.id + "&chat=" + id)).d.why || "yes", seat = (p, kind) => ana.post(url + "/seat", { uid: p.id, kind });
  await leo.post(url + "/agree", { ver: 1 }); await max.post(url + "/agree", { ver: 1 }); await chatIn(w, t, leoAt, "leo1", { teamRead: 1 }); await chatIn(w, t, maxAt, "max1", { teamRead: 1 });
  assert.equal(on.status, 200); assert.equal(await read(max, "leo1", leo), "yes");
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
  assert.equal((await ana.post(url + "/hand", { uid: max.id })).status, 200);
  assert.equal(await read(max, "leo3", leo), "before"); const h = await leo.post("/projects", {}, o); assert.equal(h.d.place, "agree"); assert.deepEqual(h.d.readers, ["max", "ana"]); assert.equal((await ana.post("/projects", {}, o)).d.place, "agree");
  assert.equal(await read(ana, "leo3", leo), "yes", "a Premium seat still"); await leo.post(url + "/agree", { ver: h.d.ver }); await chatIn(w, t, leoAt, "leo4", { teamRead: h.d.ver }); assert.equal(await read(max, "leo4", leo), "yes"); assert.equal(await read(ana, "max1", max), "reader");
}, { plans: false, free: "ana@shop.test" });

run("deleted: shut for everybody, 14 days to bring it back, then gone with all its places and the plan", async (w) => {
  const { ana, leo, t, url, leoAt } = await three(w), key = "coder/" + leoAt.place + "/c1234567/meta.json"; await w.bucket.put(key, "{}");
  // (Its connectors are kept beside its folder; the same person's own list is not the team's.)
  const apps = ["connectors/" + leoAt.place + ".json", "connectors/" + leoAt.place + "-settings.json", "connectors/" + leoAt.place + "/auth-notes.json"], own = "connectors/" + leo.id + ".json"; for (const k of [...apps, own]) await w.bucket.put(k, "[]");
  assert.equal((await ana.post(url + "/delete", { confirm: "sunny" })).status, 400);
  assert.equal((await ana.post(url + "/delete", { confirm: "Sunny Shop" })).d.deleted, true);
  assert.equal((await leo.get("/profile", { team: t.id })).status, 403); assert.equal(w.stripe.subs[0].cancel_at_period_end, true);
  assert.equal((await ana.get("/team")).d.deleted[0].id, t.id); assert.equal((await leo.get("/team")).d.deleted, undefined); assert.equal((await leo.post(url + "/undo")).status, 403);
  assert.equal((await ana.post(url + "/undo")).status, 200); assert.equal((await leo.get("/profile", { team: t.id })).status, 200); assert.equal(w.stripe.subs[0].cancel_at_period_end, false);
  await ana.post(url + "/delete", { confirm: "Sunny Shop" }); w.forward(13 * DAY); await eraseDue(w.env); assert.ok(w.bucket.m.has(key)); for (const k of apps) assert.ok(w.bucket.m.has(k), k);
  w.forward(DAY + 1000); for (let i = 0; i < 6; i++) await eraseDue(w.env);
  assert.ok(!w.bucket.m.has(key)); assert.deepEqual(apps.filter((k) => w.bucket.m.has(k)), []); assert.ok(w.bucket.m.has(own)); assert.equal(w.stripe.subs[0].status, "canceled"); assert.equal((await ana.post(url + "/undo")).status, 404);
  assert.deepEqual(w.bucket.keys("coder/team-erase/"), []);
});
run("free accounts can try a team while nothing is sold; everybody else can't", async (w) => {
  const ana = w.as("ana"), eve = w.as("eve"), t = await w.team(ana); assert.equal(t.state, "free");
  assert.equal((await eve.post("/team", { name: "x" })).status, 403); assert.equal((await w.join(t, ana, eve)).role, "member"); assert.equal(w.stripe.asked.length, 0);
}, { plans: false, free: "ana@shop.test" });
run("what the team can use: the owner's switches count for everybody, on the server, and nobody else can touch them", async (w) => {
  const { ana, leo, mia, t, url, miaAt } = await three(w), o = { team: t.id }, B = w.bucket, AIR = "https://mcp.airtable.com/mcp";
  const yes = async (p) => p.post(url + "/agree", { ver: (await p.get("/team")).d.teams[0].askVer }); await yes(mia); await yes(leo);
  await B.put("connectors/" + miaAt.place + ".json", JSON.stringify([{ id: "cair1234567", name: "Airtable", url: AIR, status: "ok", auth: "none", tools: [{ name: "list", readOnly: true }] }, { id: "cown1234567", name: "Own", url: "https://own.example/mcp", status: "ok", auth: "none", tools: [{ name: "go" }] }]));
  await B.put("coder/" + miaAt.place + "/plugins.json", JSON.stringify([{ name: "kit", description: "d", skills: [{ name: "one", description: "d", body: "b" }] }]));
  const list = async () => (await mia.get("/connectors", o)).d.connectors.map((c) => [c.name, c.status, c.teamOff === true]);
  assert.deepEqual(await list(), [["Airtable", "ok", false], ["Own", "ok", false]], "everything is on until it is changed");
  assert.notEqual((await mia.post("/voice/session", {}, o)).status, 403);
  const set = async (b, by = ana) => by.post(url + "/part", b);
  for (const p of [leo, mia]) assert.equal((await set({ key: "voice", on: false }, p)).status, 403);
  for (const b of [{ key: "nothing", on: false }, { key: "voice" }, { url: "http://x", on: false }]) assert.equal((await set(b)).status, 400, JSON.stringify(b));
  for (const b of [{ key: "voice", on: false }, { key: "computer", on: false }, { key: "plugins", on: false }, { key: "custom", on: false }, { url: AIR, on: false }]) assert.equal((await set(b)).status, 200);
  for (const [m, p] of [["POST", "/voice/session"], ["POST", "/voice/tts"], ["POST", "/voice/mate"], ["GET", "/voice/sample"], ["POST", "/plugins"]]) { const r = await mia.call(m, p, m === "GET" ? undefined : { name: "kit" }, o); assert.equal(r.status, 403, p); assert.equal(r.d.error, "Turned off by your team’s admin."); }
  assert.equal((await ana.post("/voice/session", {}, o)).status, 403, "the owner too");
  assert.deepEqual(await list(), [["Airtable", "disabled", true], ["Own", "disabled", true]]);
  for (const b of [["/connectors/cair1234567/state", { disabled: false }], ["/connectors/cair1234567/accounts", {}], ["/connectors", { name: "Airtable", url: AIR + "/" }], ["/connectors", { name: "New", url: "https://new.example/mcp" }]]) assert.equal((await mia.post(b[0], b[1], o)).status, 403, b[0]);
  assert.equal((await readPermissions(B, miaAt.place)).t_screen, "deny");
  assert.ok(!(await ownerSkills(B, miaAt.place)).some((s) => s.name === "kit:one")); assert.equal((await ownerPluginParts(B, miaAt.place)).files.length, 0);
  // (Personal is nobody's but theirs.)
  assert.notEqual((await mia.post("/voice/session", {})).status, 403); assert.notEqual((await readPermissions(B, mia.id)).t_screen, "deny");
  for (const b of [{ key: "voice", on: true }, { key: "computer", on: true }, { key: "plugins", on: true }, { key: "custom", on: true }, { url: AIR, on: true }]) assert.equal((await set(b)).status, 200);
  assert.deepEqual(await list(), [["Airtable", "ok", false], ["Own", "ok", false]], "nothing of theirs was changed"); assert.ok((await ownerSkills(B, miaAt.place)).some((s) => s.name === "kit:one"));
  const s = (await ana.get(url + "/shared")).d; assert.ok(!s.parts.some((p) => p.key === "computer"), "no switch for the mouse and keyboard while no Mate has them"); assert.ok(!s.parts.some((p) => p.key === "messages"), "Messages is listed once there are any"); assert.ok(s.apps.length > 50);
});
run("what the team shares reaches everybody in it, and only there", async (w) => {
  const { ana, mia, t, url, miaAt } = await three(w), o = { team: t.id }, own = async (id) => (await ownerSkills(w.bucket, id)).filter((s) => s.source !== "plugin go-farther"); // (ours are everybody's: 2026-12-27)
  await ana.post(url + "/skill", { name: "house-style", description: "How we write", body: "Write short." }); await ana.post(url + "/connector", { name: "Stock", url: "https://stock.example/mcp" });
  assert.deepEqual((await own(miaAt.place)).map((s) => [s.name, s.source]), [["house-style", "team"]]); assert.deepEqual(await own(mia.id), []);
  const first = async (x) => (await mia.get("/connectors", x)).d.catalog[0]; assert.equal((await first(o)).group, "From your team"); assert.equal((await first(o)).name, "Stock"); assert.notEqual((await first({})).name, "Stock");
  await ana.post(url + "/skill", { name: "house-style", on: false }); await ana.post(url + "/connector", { name: "stock", on: false });
  assert.deepEqual(await own(miaAt.place), []); assert.notEqual((await first(o)).name, "Stock");
});
run("a connector shared with the team is its name and address: nobody gets, sees or can name an account of the one who shared it", async (w) => {
  const { ana, mia, t, url } = await three(w), o = { team: t.id }, at = t.place, U = "https://mcp.notion.com/mcp";
  await w.bucket.put("connectors/" + at + ".json", JSON.stringify([{ id: "cnotion001", name: "Notion", url: U, auth: "oauth", status: "ok", as: "ana@gmail.com", tools: [{ name: "search", readOnly: true }], accounts: [{ id: "asunnyshop1", side: "coder", n: 2, at: 2, as: "ana@sunnyshop.com", auth: "oauth", status: "ok" }] }]));
  assert.equal((await ana.get("/connectors", o)).d.connectors[0].accounts.length, 2); await ana.post(url + "/connector", { name: "Notion", url: U }); await mia.post(url + "/agree", { ver: (await mia.get("/team")).d.teams[0].askVer });
  const got = await mia.get("/connectors", o); assert.deepEqual(got.d.connectors, []); assert.equal(got.d.catalog[0].group, "From your team"); assert.ok(!/ana@|asunnyshop1|cnotion001/.test(JSON.stringify(got.d)));
  for (const [m, p] of [["POST", "/connectors/cnotion001/accounts"], ["POST", "/connectors/cnotion001/accounts/asunnyshop1"], ["POST", "/connectors/cnotion001/accounts/asunnyshop1/use"], ["DELETE", "/connectors/cnotion001/accounts/asunnyshop1"]]) assert.equal((await mia.call(m, p, { on: false }, o)).status, m === "POST" && !p.endsWith("use") ? 400 : 404, m + p);
  assert.equal((await ana.get("/connectors", o)).d.connectors[0].accounts.length, 2, "nothing of theirs was changed");
});
run("a cloud chat's app preview: somebody removed is out of an address and a cookie they still hold", async (w) => {
  const { ana, mia, t, url, miaAt } = await three(w), env = { ...w.env, CODER_ON: "on", CODER_PREVIEW_HOST: "previews.example" }, id = "shop-abc12", at = { "content-type": "application/json" };
  await w.bucket.put("coder/" + miaAt.place + "/" + id + "/meta.json", JSON.stringify({ id, repo: "a/b", status: "idle" }));
  const got = async () => (await (await chatPreview({ request: new Request("https://x.test/", { method: "POST", headers: at, body: '{"port":3000}' }), env, uid: miaAt.place, id, meta: { id } })).json()).url;
  const chatOf = () => ({ fetch: async () => new Response(':{"status":200,"headers":[["content-type","text/plain"]]}\nthe app', { headers: { "content-type": "text/plain" } }) });
  const go = (u, headers = {}) => handlePreview(new Request(u, { headers, redirect: "manual" }), env, { chatOf });
  const link = await got(), cookie = (await go(link)).headers.get("set-cookie").split(";")[0], home = new URL("/", link).href, r = await go(home, { cookie });
  assert.equal(r.status, 200); assert.equal(await r.text(), "the app");
  const later = await got(); await ana.post(url + "/remove", { uid: mia.id });
  assert.equal((await go(home, { cookie })).status, 403, "the cookie"); const c2 = ((await go(later)).headers.get("set-cookie") || "").split(";")[0]; assert.equal((await go(home, { cookie: c2 })).status, 403, "a fresh address");
  assert.equal((await mia.get("/projects/" + id + "/term", { team: t.id })).status, 403, "and its terminal");
});
test("Privacy and Terms speak of teams while teams are on, and only then", async () => {
  const says = async (path, o) => (await handleLegal(new Request("https://gofarther.dev" + path), path, o)).text();
  for (const path of ["/privacy", "/terms"]) { assert.ok(!(await says(path, {})).includes('id="teams"')); assert.ok(!(await says(path, { plans: true })).includes('id="teams"')); for (const plans of [true, false]) assert.match(await says(path, { plans, teams: true }), /id="teams"/); }
  assert.match(await says("/privacy", { teams: true }), /admin can view your work and messages in this team/); assert.match(await says("/terms", { teams: true }), /starts at \$150 a month/); assert.match(await says("/privacy", { teams: true }), /What is not shown to them:<\/b> your personal account, your passwords/);
});
run("a chat shared by a link from the team: it ends when its person leaves or is removed, unless the owner keeps what they shared", async (w) => {
  const { ana, leo, mia, t, url, leoAt, miaAt } = await three(w), bob = w.as("bob");
  const chat = async (p, at, id) => {
    await w.bucket.put("coder/" + at.place + "/" + id + "/meta.json", JSON.stringify({ id, name: id, title: "Orders", status: "idle", at: 1 }));
    await w.bucket.put("coder/" + at.place + "/" + id + "/events.json", JSON.stringify([{ type: "user", text: "the words of " + id }]));
    assert.equal((await p.post("/projects/" + id + "/share", { visibility: "public" }, { team: t.id })).status, 200);
  };
  const open = async (id) => bob.get("/shared/" + id);
  for (const p of [leo, mia]) await p.post(url + "/agree", { ver: 1 });
  await chat(leo, leoAt, "chat-leoleo11"); await chat(mia, miaAt, "chat-miamia11");
  for (const id of ["chat-leoleo11", "chat-miamia11"]) assert.match(JSON.stringify((await open(id)).d), /the words of/);
  await ana.post(url + "/remove", { uid: leo.id }); await ana.post(url + "/remove", { uid: mia.id, pages: true });
  const gone = await open("chat-leoleo11"); assert.equal(gone.status, 404); assert.doesNotMatch(JSON.stringify(gone.d), /the words of/);
  assert.equal((await open("chat-miamia11")).status, 200, "kept by the owner, with their pages");
  // (Of a person outside any team it is as before.)
  await w.bucket.put("coder/" + ana.id + "/chat-anaana11/meta.json", JSON.stringify({ id: "chat-anaana11", name: "x", status: "idle", at: 1, visibility: "public" }));
  await w.bucket.put("coder-shared/chat-anaana11.json", JSON.stringify({ uid: ana.id, id: "chat-anaana11" })); assert.equal((await open("chat-anaana11")).status, 200);
});
run("a Mate shared by a link from the team: it ends when its maker is removed, unless the owner keeps what they shared", async (w) => {
  const { ana, leo, mia, url, leoAt, miaAt } = await three(w), rec = (uid, id) => w.bucket.put("coder-shared/" + id + ".json", JSON.stringify({ uid, id, chat: "x", mate: { name: "Rosa", job: "Orders", skills: [], schedules: [] }, at: 1, updated: 1 }));
  const L = "mate-" + "A".repeat(22), M = "mate-" + "B".repeat(22); await rec(leoAt.place, L); await rec(miaAt.place, M);
  const open = async (id) => (await shareRoutes({ request: new Request("https://x.test/"), parts: ["gloopy", "share", id], bucket: w.bucket, user: { id: ana.id }, chats: [], origin: "", coder: null, shut: (u) => placeShut(w.env, u, { shared: true }) })).status;
  assert.deepEqual([await open(L), await open(M)], [200, 200]);
  await ana.post(url + "/remove", { uid: leo.id, pages: true }); await ana.post(url + "/remove", { uid: mia.id });
  assert.deepEqual([await open(L), await open(M)], [200, 404]);
});
