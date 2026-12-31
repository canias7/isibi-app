// ONE TEAM FOR EACH PERSON, and how a team begins (2026-12-26; src/team-one.mjs, team-logo.mjs), through the real Worker.
import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./team-fakes.mjs";

const run = (name, fn, o) => test(name, async () => { const w = world(o); try { await fn(w); } finally { w.end(); } });
const invite = async (t, by, p) => ({ team: t.id, secret: (await by.post("/team/" + t.id + "/invite", { emails: [p.email], kind: "standard", pay: true })).d.sent[0].link.split(".").at(-1), agree: "admin" });
const ONE = "You’re already in a team. Leave it first, or use another email address.";

run("in a team: no other can be made or joined; left, it can; another email address is another person", async (w) => {
  const ana = w.as("ana"), zoe = w.as("zoe"), leo = w.as("leo"), t = await w.team(ana), t2 = await w.team(zoe, "Other"), i = await invite(t2, zoe, leo); await w.join(t, ana, leo);
  for (const p of [ana, leo]) { const r = await p.post("/team", { every: "month" }); assert.equal(r.status, 409); assert.equal(r.d.error, ONE); assert.equal((await p.get("/team")).d.make, false); }
  const n = w.stripe.total(), j = await leo.post("/team/join", i); assert.equal(j.status, 409); assert.equal(j.d.error, ONE); assert.equal(w.stripe.total(), n, "no seat was paid for");
  assert.equal((await ana.post("/team/join", await invite(t2, zoe, ana))).d.why, "one");
  await leo.post("/team/" + t.id + "/leave"); assert.equal((await leo.get("/team")).d.make, true); assert.equal((await leo.post("/team/join", i)).status, 200); assert.equal((await leo.get("/team")).d.teams.length, 1);
  const again = w.as("leo2", "leo@home.test"); assert.equal((await again.post("/team/join", await invite(t, ana, again))).status, 200);
});
run("two joins, or a join and a new team, in the same moment: one of them", async (w) => {
  const ana = w.as("ana"), zoe = w.as("zoe"), leo = w.as("leo"), t = await w.team(ana), t2 = await w.team(zoe, "Other"), a = await invite(t, ana, leo), b = await invite(t2, zoe, leo);
  const rs = await Promise.all([leo.post("/team/join", a), leo.post("/team/join", b), leo.post("/team", { every: "month" })]); assert.equal(rs.filter((r) => r.status === 200).length, 1, JSON.stringify(rs.map((r) => [r.status, r.d.why])));
  const l = (await leo.get("/team?paid=1")).d.teams; assert.ok(l.length <= 1);
});
run("a team begun and not paid for doesn't stop a join; its payment page can't be used after", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), c = await leo.post("/team", { every: "month" }); assert.equal(c.status, 200);
  assert.equal((await leo.post("/team/join", await invite(t, ana, leo))).status, 200); assert.equal(w.stripe.pay(c.d.url), false); assert.deepEqual((await leo.get("/team?paid=1")).d.teams.map((x) => x.id), [t.id]);
});
run("a deleted team comes back only to somebody in no other; whoever went elsewhere stays there", async (w) => {
  const ana = w.as("ana"), zoe = w.as("zoe"), leo = w.as("leo"), t = await w.team(ana), t2 = await w.team(zoe, "Other"); await w.join(t, ana, leo); await ana.post("/team/" + t.id + "/delete", { confirm: "Sunny Shop" });
  assert.equal((await leo.post("/team/join", await invite(t2, zoe, leo))).status, 200); await w.join(t2, zoe, ana); assert.equal((await ana.post("/team/" + t.id + "/undo")).d.error, ONE);
  await ana.post("/team/" + t2.id + "/leave"); assert.equal((await ana.post("/team/" + t.id + "/undo")).status, 200); assert.deepEqual((await leo.get("/team")).d.teams.map((x) => x.id), [t2.id]); assert.equal((await ana.get("/team/" + t.id)).d.people.length, 1);
});
run("a personal plan and a team seat, each paid for by itself, under one sign-in", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), c = await leo.post("/plan/checkout", { kind: "plan", plan: "pro", every: "month" }); w.stripe.pay(c.d.url); await leo.get("/plan?fresh=1"); await w.join(t, ana, leo);
  assert.equal((await leo.get("/plan")).d.plan.id, "pro"); assert.equal((await leo.get("/plan", { team: t.id })).d.team.name, "Sunny Shop"); await ana.post("/team/" + t.id + "/remove", { uid: leo.id }); assert.equal((await leo.get("/plan")).d.state, "active");
});
run("paid for without a name: its admin is asked for it once, with a logo; nobody else may, and only a picture is kept", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), c = await ana.post("/team", { every: "month" }); w.stripe.pay(c.d.url); const t = (await ana.get("/team?paid=1")).d.made, url = "/team/" + t.id; assert.equal(t.setup, true);
  const png = "data:image/png;base64," + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]).toString("base64");
  await w.join(t, ana, leo); assert.equal((await leo.get("/team")).d.teams[0].setup, undefined); for (const [k, b] of [["logo", { pic: png }], ["set", { name: "Mine" }]]) assert.equal((await leo.post(url + "/" + k, b)).status, 403);
  assert.equal((await leo.get(url + "/logo")).status, 404); for (const pic of ["data:image/png;base64," + Buffer.from("<svg onload=x>").toString("base64"), "data:image/svg+xml;base64,AAAA", "https://x.test/a.png", "data:image/png;base64," + "A".repeat(400_000), 7]) assert.equal((await ana.post(url + "/logo", { pic })).status, 400, String(pic).slice(0, 40));
  assert.equal((await ana.post(url + "/logo", { pic: png })).status, 200); assert.equal((await ana.post(url + "/set", { name: "Sunny Shop" })).status, 200);
  const l = (await leo.get("/team")).d.teams[0]; assert.equal(l.name, "Sunny Shop"); assert.ok(l.logo > 0); assert.equal((await ana.get("/team")).d.teams[0].setup, undefined); assert.equal((await leo.get(url + "/logo")).status, 200); assert.equal((await w.as("eve").get(url + "/logo")).status, 403);
  await ana.post(url + "/logo", { pic: "" }); assert.equal((await leo.get(url + "/logo")).status, 404);
});
