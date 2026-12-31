// TEAMS AT THEIR LIMITS (2026-12-25): one person to a hundred and one, every kind of seat and what each may read, invites from every wrong
// side, money when somebody changes their mind or goes, and everything shut while teams are off. Through the real Worker.
import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./team-fakes.mjs";
import { inviteMail, askMail } from "../src/team-mail.mjs";
import { team } from "../src/team-ledger.mjs";
import { eraseDue } from "../src/team-routes.mjs";
import { newTeamId } from "../src/team-place.mjs";
import { TEAM } from "../src/team-config.mjs";

const DAY = 86400000;
const run = (name, fn, o) => test(name, async () => { const w = world(o); try { await fn(w); } finally { w.end(); } });
const secretOf = (link) => link.split(".").at(-1);
const del = (p, confirm = "DELETE") => p.post("/account/delete", { confirm });

run("a team from 1 to 100 people: each new seat is charged once, the 101st is refused and charges nothing", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), url = "/team/" + t.id; let paid = w.stripe.total(); assert.equal(paid, 15000);
  for (let from = 1; from < 100; from += 20) {
    const names = Array.from({ length: Math.min(20, 100 - from) }, (_, i) => "p" + (from + i)), r = await ana.post(url + "/invite", { emails: names.map((n) => n + "@shop.test"), kind: "standard", pay: true }); assert.equal(r.status, 200, JSON.stringify(r.d)); const now = w.stripe.total(), more = names.length - (from === 1 ? 1 : 0); assert.ok(now - paid <= 2500 * more && now - paid >= 2490 * more, from + ": " + (now - paid) + ", but for the Standard seat a team starts with"); paid = now;
    for (const [i, n] of names.entries()) { const j = await w.as(n).post("/team/join", { team: t.id, secret: secretOf(r.d.sent[i].link) }); assert.equal(j.status, 200, n + JSON.stringify(j.d)); assert.equal(w.stripe.total(), paid, "joining costs nothing"); }
  }
  const v = (await ana.get(url)).d; assert.equal(v.people.length, 100); assert.equal(v.count, 100); assert.equal(w.stripe.bill(), 12500 + 99 * 2500);
  const no = await ana.post(url + "/invite", { emails: ["p101@shop.test"], kind: "standard", pay: true }); assert.equal(no.status, 409); assert.match(no.d.error, /full/); assert.equal(w.stripe.total(), paid);
  // (One goes: there is a place again, and its seat is not paid for a second time.)
  await ana.post(url + "/remove", { uid: w.as("p7").id }); const x = await w.join(t, ana, w.as("late")); assert.equal(x.works, true, JSON.stringify(x)); assert.equal(w.stripe.total(), paid);
});

run("emails to invite: every wrong list is refused whole, 120 a day at most, and nothing is sent", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), url = "/team/" + t.id + "/invite", ask = (emails, kind = "standard") => ana.post(url, { emails, kind, pay: true });
  for (const bad of [[], "a@x.test", null, [""], [" "], ["a"], ["a@b"], ["a@x.test", "b@"], ["a b@x.test"], ["a@x.test\nbcc: b@x.test"], [{}], [["a@x.test"]].map(() => 7), ["<a@x.test>"], ["é".repeat(300) + "@x.test"]]) assert.ok((await ask(bad)).status >= 400, JSON.stringify(bad).slice(0, 40));
  assert.equal((await ask(["a@x.test"], "gold")).status, 400); assert.equal((await ask(["a@x.test"], "__proto__")).status, 400); assert.equal((await ask([ana.email])).status, 409);
  assert.equal(w.sent.length, 0); assert.equal((await ana.get("/team/" + t.id)).d.invites.length, 0);
  assert.equal((await ask(Array.from({ length: 101 }, (_, i) => "m" + i + "@x.test"))).status, 400); assert.equal((await ask(Array.from({ length: 100 }, (_, i) => "m" + i + "@x.test"))).d.why, "full", "with its owner that is 101");
  assert.equal((await ana.post("/team", { name: "Two", every: "month", emails: Array.from({ length: 21 }, (_, i) => "m" + i + "@x.test") })).status, 400);
  assert.equal((await ask(["Same@X.test", "same@x.test", " same@x.test "])).d.invites.length, 1);
  await ana.post("/team/" + t.id + "/uninvite", { id: (await ana.get("/team/" + t.id)).d.invites[0].id });
  let n = 1; for (let k = 0; n < 120; k++) { const l = Array.from({ length: Math.min(20, 120 - n) }, (_, i) => "d" + k + "-" + i + "@x.test"), r = await ask(l); assert.equal(r.status, 200, n + JSON.stringify(r.d)); n += l.length; for (const i of r.d.invites) await ana.post("/team/" + t.id + "/uninvite", { id: i.id }); }
  assert.equal((await ask(["more@x.test"])).status, 429); w.forward(DAY); assert.equal((await ask(["more@x.test"])).status, 200);
}, { mail: true });

run("an invite: 21 days to the second, twice, another address, taken back, sent again, two tabs at once", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), url = "/team/" + t.id, make = async (p) => { const r = await ana.post(url + "/invite", { emails: [p.email], kind: "standard", pay: true }); return { team: t.id, secret: secretOf(r.d.sent[0].link), id: r.d.invites.find((i) => i.email === p.email).id }; };
  const leo = w.as("leo"), mia = w.as("mia"), sam = w.as("sam"), a = await make(leo), b = await make(mia);
  const wrong = await mia.post("/team/invite", a); assert.equal(wrong.status, 403); assert.ok(!JSON.stringify(wrong.d).includes("Sunny"), "a stranger isn't told which team"); assert.equal((await mia.post("/team/join", a)).status, 403);
  for (const x of [{}, { team: t.id }, { team: t.id, secret: "" }, { team: t.id, secret: "x".repeat(32) }, { team: "../x", secret: a.secret }, { team: newTeamId(), secret: a.secret }, { team: t.id, secret: [a.secret] , id: 1 }].slice(0, 6)) assert.equal((await leo.post("/team/join", x)).status, 404);
  w.forward(21 * DAY - 60_000); const both = await Promise.all([leo.post("/team/join", a), leo.post("/team/join", a)]); assert.deepEqual(both.map((x) => x.status), [200, 200]); assert.equal((await ana.get(url)).d.people.length, 2); assert.equal(w.stripe.subs[0].items.data.find((i) => /standard/.test(i.price.id)).quantity, 2, "his seat and Mia's, for two taps");
  assert.equal((await mia.post("/team/join", b)).status, 200);
  const c = await make(sam); w.forward(21 * DAY + 1000); w.stripe.renew(); await ana.get(url + "?fresh=1"); assert.equal((await sam.post("/team/join", c)).d.why, "old");
  const again = await ana.post(url + "/resend", { id: c.id }); assert.equal(again.status, 200); assert.equal((await sam.post("/team/join", c)).status, 404, "the link before stops"); const d = { team: t.id, secret: secretOf(again.d.sent[0].link) };
  await ana.post(url + "/uninvite", { id: c.id }); assert.equal((await sam.post("/team/join", d)).status, 404); assert.equal((await ana.post(url + "/resend", { id: c.id })).status, 404);
});

run("an invite that waits is never lost to the many that came after it", async (w) => {
  const id = newTeamId(), ask = (op, a) => team(w.env, id, op, a, w.clock()); await ask("make", { id, uid: "u-owner", email: "o@x.test", team: "Big", place: "p", free: true });
  const inv = (e) => ask("invite", { by: "u-owner", emails: [e], kind: "standard", hashes: ["h-" + e], ids: [e] }); await inv("first@x.test");
  for (let i = 0; i < 330; i++) { if (i % 100 === 0) w.forward(DAY); await inv("x" + i + "@x.test"); await ask("cancel", { by: "u-owner", id: "x" + i + "@x.test" }); }
  assert.equal((await ask("look", { hash: "h-first@x.test", email: "first@x.test" })).ok, true); assert.ok(w.env.TEAM.of(id).invites.length <= 300);
});

run("who reads whom, for every pair of Owner, Premium and Standard, before and after a yes", async (w) => {
  const P = { ana: w.as("ana"), leo: w.as("leo"), pia: w.as("pia"), mia: w.as("mia"), sam: w.as("sam") }, t = await w.team(P.ana), at = { ana: t }, url = "/team/" + t.id; await P.ana.post(url + "/set", { premiumSees: true });
  for (const [k, kind] of [["leo", "premium"], ["pia", "premium"], ["mia", "standard"], ["sam", "standard"]]) at[k] = await w.join(t, P.ana, P[k], { kind });
  const put = async (k, id, where, teamRead) => { await w.bucket.put("coder/" + at[k].place + "/" + id + "/meta.json", JSON.stringify({ id, title: "T", at: 1, where, teamRead })); await w.bucket.put("coder/" + at[k].place + "/" + id + "/events.json", JSON.stringify([{ type: "user", text: "words of " + k }])); };
  const read = async (me, k, id) => { const r = await P[me].get(url + "/read?uid=" + P[k].id + "&chat=" + id); return r.status === 200 && JSON.stringify(r.d).includes("words of " + k); };
  for (const k of Object.keys(P)) { await put(k, "before-1", "cloud", undefined); if (k !== "ana") await P[k].post(url + "/agree", { ver: (await P[k].get("/team")).d.teams[0].askVer }); const ver = k === "ana" ? 0 : (await team(w.env, t.id, "member", { uid: P[k].id })).person.readVer; await put(k, "cloud-1", "cloud", ver); await put(k, "local-1", "local", ver); }
  const may = { ana: ["leo", "pia", "mia", "sam"], leo: ["mia", "sam"], pia: ["mia", "sam"], mia: [], sam: [] };
  for (const me of Object.keys(P)) for (const k of Object.keys(P)) if (me !== k) { assert.equal(await read(me, k, "cloud-1"), may[me].includes(k), me + " reads " + k); assert.equal(await read(me, k, "local-1"), false, "a chat on a computer: " + me + k); assert.equal(await read(me, k, "before-1"), false, "from before the yes: " + me + k); }
  // (Nor somebody of another team, nor one who left, nor with made-up ids.)
  const eve = w.as("eve"), other = await w.team(eve, "Other"); for (const u of [url, "/team/" + other.id]) assert.notEqual((await eve.get(u + "/read?uid=" + P.mia.id + "&chat=cloud-1")).status, 200);
  await P.leo.post(url + "/leave"); assert.equal(await read("leo", "mia", "cloud-1"), false); for (const c of ["", "../x", "cloud-1/../local-1", "%00"]) assert.notEqual((await P.ana.get(url + "/read?uid=" + P.mia.id + "&chat=" + encodeURIComponent(c))).status, 200);
  for (const [path, who] of [["/usage", ["ana"]], ["/bills", ["ana"]]]) for (const k of ["ana", "pia", "mia"]) assert.equal((await P[k].get(url + path)).status === 200, who.includes(k), k + path);
  // (What a Standard seat is sent has nothing of the bill, the invites, the list of changes or who works on what.)
  const v = (await P.mia.get(url)).d; for (const k of ["bill", "invites", "log", "left", "more", "seats"]) assert.equal(v[k], undefined, k); assert.ok(v.people.every((x) => x.chats === undefined && x.place === undefined));
});

run("only the Owner: every other address, tried by Premium, Standard, a stranger and somebody signed out", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), eve = w.as("eve"), t = await w.team(ana), url = "/team/" + t.id; await w.join(t, ana, leo, { kind: "premium" }); await w.join(t, ana, mia); const was = JSON.stringify(w.env.TEAM.of(t.id)), money = w.stripe.total();
  const all = { invite: { emails: ["x@x.test"], kind: "standard" }, resend: { id: "x" }, uninvite: { id: "x" }, remove: { uid: ana.id }, seat: { uid: mia.id, kind: "premium" }, hand: { uid: leo.id }, set: { name: "Mine", more: { on: true, cap: 200000 } }, clear: { uid: ana.id, what: "name" }, wait: { uid: mia.id }, perm: { key: "x", mode: "allow" }, connector: { name: "X", url: "https://x.test" }, skill: { name: "x", description: "x", body: "x" }, part: { key: "messages", on: false }, delete: { confirm: "Sunny Shop" }, checkout: { kind: "pack", uid: mia.id, cents: 1000 }, portal: {}, cancel: {}, resume: {}, yearly: {}, undo: {} };
  for (const p of [leo, mia, eve]) for (const [k, b] of Object.entries(all)) { const r = await p.post(url + "/" + k, b); assert.ok([403, 404, 409].includes(r.status), p.name + " " + k + " " + r.status + JSON.stringify(r.d)); }
  assert.equal(JSON.stringify(w.env.TEAM.of(t.id)), was); assert.equal(w.stripe.total(), money);
  const out = await w.fetch(new Request("https://coder.test/api/coder" + url)); assert.equal(out.status, 401);
});

run("give more: exactly the four amounts, and never past either limit", async (w) => {
  const ana = w.as("ana"), mia = w.as("mia"), t = await w.team(ana), url = "/team/" + t.id; await w.join(t, ana, mia); const give = (cents) => ana.post(url + "/checkout", { kind: "pack", uid: mia.id, cents });
  assert.equal((await give(1000)).status, 409, "switched off");
  for (const cap of [999, 200001, 0, -5, 1000.5, "x", null]) assert.equal((await ana.post(url + "/set", { more: { on: true, cap } })).status, 400, String(cap));
  for (const cap of [1000, 200000]) assert.equal((await ana.post(url + "/set", { more: { on: true, cap, each: 1000 } })).d.more.cap, cap);
  for (const c of [0, 999, 1001, 3000, 20000, -1000, "1000 ", null]) if (Number(c) !== 1000) assert.equal((await give(c)).status, 400, String(c));
  const over = await give(2000); assert.equal(over.status, 409, JSON.stringify(over.d) + "over what one person may be given"); assert.equal((await give(1000)).status, 200); w.stripe.pay(w.stripe.sessions.at(-1).url); await ana.get(url + "?fresh=1"); w.forward(16_000); assert.equal((await give(1000)).d.why, "cap"); assert.equal(w.stripe.sessions.length, 2);
});

run("a payment the bank is looking into: the team can still be cancelled or deleted, and is not charged again", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), url = "/team/" + t.id, c = w.stripe.charges[0]; w.stripe.fight(c, "needs_response"); let v = (await ana.get(url + "?fresh=1")).d; assert.equal(v.state, "stopped"); assert.equal(v.works, false);
  const r = await ana.post(url + "/cancel"); assert.equal(r.status, 200, r.d.error); assert.equal(r.d.bill.stops, true); assert.equal(w.stripe.subs[0].cancel_at_period_end, true); w.stripe.fight(c, "won"); assert.equal((await ana.get(url + "?fresh=1")).d.state, "ending");
  const bo = w.as("bo"), u = await w.team(bo, "Two"); w.stripe.fight(w.stripe.charges.at(-1), "needs_response"); await bo.get("/team/" + u.id + "?fresh=1"); assert.equal((await bo.post("/team/" + u.id + "/delete", { confirm: "Two" })).status, 200); assert.equal(w.stripe.subs.at(-1).cancel_at_period_end, true, "a deleted team never renews");
});

run("deleted and brought back: a plan that was going on goes on; one its owner had cancelled stays cancelled", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), url = "/team/" + t.id, sub = () => w.stripe.subs[0].cancel_at_period_end;
  assert.equal((await ana.post(url + "/delete", { confirm: "sunny shop " })).status, 400); await ana.post(url + "/delete", { confirm: "Sunny Shop" }); assert.equal(sub(), true); await ana.post(url + "/undo"); assert.equal(sub(), false);
  await ana.post(url + "/cancel"); assert.equal(sub(), true); await ana.post(url + "/delete", { confirm: "Sunny Shop" }); w.forward(14 * DAY - 1000); assert.equal((await ana.post(url + "/undo")).status, 200); assert.equal(sub(), true, "nobody asked for it to be charged again"); assert.equal((await ana.get(url)).d.state, "ending");
  await ana.post(url + "/delete", { confirm: "Sunny Shop" }); w.forward(14 * DAY); assert.equal((await ana.post(url + "/undo")).status, 404);
  for (let i = 0; i < 4; i++) await eraseDue(w.env, w.clock()); const kept = JSON.stringify(w.env.TEAM.of(t.id)); for (const x of ["ana@shop.test", "Sunny"]) assert.ok(!kept.includes(x), x + " is gone with the team"); assert.equal(w.stripe.subs[0].status, "canceled");
});

run("deleting one's account: a wrong word, or a payment service that is down, takes nobody out of any team", async (w) => {
  const ana = w.as("ana"), mia = w.as("mia"), t = await w.team(ana), url = "/team/" + t.id; await w.join(t, ana, mia); const there = async () => (await ana.get(url)).d.people.map((p) => p.email).includes(mia.email);
  for (const word of ["", "delete", "DELETE ", null]) { assert.equal((await del(mia, word)).status, 400); assert.equal(await there(), true, "still in the team after " + word); }
  assert.equal((await del(ana)).status, 409); assert.match((await del(ana)).d.error, /Hand it over or delete it first/);
  w.forward(3600_000 + 1000); await mia.post("/plan/checkout", { kind: "plan", plan: "pro", every: "month" }); w.stripe.down = true; assert.equal((await del(mia)).status, 502); w.stripe.down = false; assert.equal(await there(), true);
  assert.equal((await del(mia)).status, 200); assert.equal(await there(), false); const kept = JSON.stringify(w.env.TEAM.of(t.id)); assert.ok(!kept.includes(mia.email), "not who they were, the invite and the list of changes too");
  assert.ok((await ana.get(url)).d.log.length >= 2);
});

run("an account deleted with a team half bought: its page can't be paid on any more", async (w) => {
  const ana = w.as("ana"), r = await ana.post("/team", { name: "Half", every: "month", emails: ["friend@x.test"] }); assert.equal(r.status, 200);
  assert.equal((await del(ana)).status, 200); assert.equal(w.stripe.pay(r.d.url), false); assert.equal(w.stripe.total(), 0); const [k] = [...w.env.TEAM.all.keys()]; assert.ok(!JSON.stringify(w.env.TEAM.of(k)).includes("friend@x.test"));
  // (Paid for just now and not looked at yet: it is theirs, and they are told to hand it over first.)
  const bo = w.as("bo"), q = await bo.post("/team", { name: "Paid", every: "month" }); w.stripe.pay(q.d.url); const id = [...w.env.TEAM.all.keys()].at(-1); const { reconcileTeam } = await import("../src/team-stripe.mjs"); await reconcileTeam(w.env, id); assert.equal((await del(bo)).status, 409);
});

run("a team's two pages to pay on in one moment, the app's and the website's: one is left", async (w) => {
  const ana = w.as("ana"), r = await Promise.all([ana.post("/team", { name: "One", every: "month", app: true }), ana.post("/team", { name: "One", every: "month" })]); assert.ok(r.some((x) => x.status === 200), JSON.stringify(r)); assert.equal(w.stripe.sessions.filter((s) => s.status === "open").length, 1);
});

test("names in an email are words: nothing in one becomes a link, however it is put together", () => {
  for (const bad of ["https://evil.test", "www.evil.test", "hthttp://tp://evil.test", "wwwwww..evil.test", "HTTPhttps://S://evil.test", "h\u200bttps://evil.test"]) for (const m of [inviteMail({ team: bad, from: bad, url: "https://ok.test/x", days: 21 }), askMail({ team: bad, name: bad, url: "https://ok.test/x" })]) { const t = (m.subject + "\n" + m.text).replaceAll("https://ok.test/x", ""); assert.ok(!/https?:\/\/|www\./i.test(t), bad + " → " + t.slice(0, 80)); }
  const m = inviteMail({ team: "A\nBcc: x@x.test", from: "", url: "u", days: 21 }); assert.ok(!m.subject.includes("\n")); assert.match(m.subject, /^Somebody invited you/);
  assert.match(inviteMail({ team: "קפה 🎂 Café", from: "é", url: "u", days: 21 }).subject, /קפה 🎂 Café/);
});

run("off: no team address answers and nothing is made, asked for or charged", async (w) => {
  const ana = w.as("ana"); const g = await ana.get("/team"); assert.equal(g.status, 200); assert.equal(g.d.on, false); assert.equal(JSON.stringify(g.d).includes("$"), false);
  for (const p of ["", "/invite", "/join", "/" + newTeamId() + "/invite", "/" + newTeamId() + "/undo"]) assert.ok((await ana.post("/team" + p, { name: "X", every: "month" })).status >= 403, p);
  assert.equal((await ana.get("/messages")).d.on ?? false, false); assert.equal(w.stripe.asked.length, 0); assert.equal(w.env.TEAM.all.size, 0);
}, { teams: "off" });

test("the numbers", () => { assert.deepEqual([TEAM.max, TEAM.inviteMs / DAY, TEAM.undoMs / DAY, TEAM.graceMs / DAY, TEAM.askMs / DAY], [100, 21, 14, 14, 1]); });
