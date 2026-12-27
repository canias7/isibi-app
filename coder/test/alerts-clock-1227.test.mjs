// THE ALERTS' CLOCK FOR EVERYBODY (2026-12-27; src/alerts-clock.mjs): GitHub's news kept while the database is away, many due at once, work that can't
// be begun, an account deleted and a team left. The real Worker on stand-ins; no network, no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { alertsRig, LIN, alertsMinute } from "./fixtures/alerts-rig.mjs";
import { LOOKS_A_TICK, KEPT } from "../src/alerts-clock.mjs";
import { changeAlerts, eraseAlerts } from "../src/alerts-db.mjs";
import { alertsOnGithub } from "../src/coder-mentions.mjs";
import { handleCoder } from "../src/coder-routes.mjs";
import { accountDeleteRoute } from "../src/coder-account-delete.mjs";
import { alertsClock } from "../src/alerts-clock.mjs";
import { gaveUp } from "../src/coder-alerts.mjs";
const run = (name, f, o) => test(name, async () => { const r = await alertsRig(o); try { await f(r); } finally { r.stop(); } });

run("CL1 the database away: GitHub's delivery is kept as a file and handled a minute later, once; one that is days old is let go", async (r) => {
  await r.make(); r.db.down = "away"; assert.equal(await r.g.hook("pull_request", r.opened(), { id: "d-1" }), 202); assert.equal(r.chats().length, 0); assert.deepEqual(r.keys(KEPT), [KEPT + "d-1.json"]);
  const coder = (q, who) => handleCoder(q, r.env, {}, { ...r.deps, authUser: async () => who }), cloud = { allowed: () => true }, tick = (now = Date.now()) => alertsClock(r.env, { coder, fetchFn: r.deps.fetchFn, coders: () => true, github: (e, p, d) => alertsOnGithub(r.env, { coder, fetchFn: r.deps.fetchFn, cloud }, e, p, d) }, now);
  await tick(); assert.equal(r.keys(KEPT).length, 1, "still away"); r.db.down = ""; await tick(); assert.equal(r.chats().length, 1); assert.equal(r.keys(KEPT).length, 0); await tick(); await r.g.hook("pull_request", r.opened(), { id: "d-1" }); assert.equal(r.chats().length, 1);
  await r.bucket.put(KEPT + "old.json", JSON.stringify({ event: "pull_request", delivery: "old", at: Date.now() - 4 * 86_400_000, payload: { ...r.opened(), repository: { full_name: "ana/shop" } } })); await tick(); assert.equal(r.chats().length, 1); assert.equal(r.keys(KEPT).length, 0);
});

run("CL2 hundreds due at the same minute: so many a tick, dealt out between the accounts, the rest a minute later, none twice", async (r) => {
  await r.apps([LIN()]); r.ai.read = () => ({ connector: "c1", events: [], when: "a new issue comes", repos: [] }); await r.make({ connectors: ["c1"] }); const base = JSON.parse(r.db.rows("SELECT body FROM alerts")[0].body), many = (uid, email, n) => changeAlerts(r.env, "coder", uid, email, (l) => { l.length = 0; for (let i = 0; i < n; i++) l.push({ ...base, id: "a" + uid + i, connector: "gone" }); }, () => ({ next: 5, repos: [] }));
  await r.alerts("u2"); await many("u1", "me@x.y", LOOKS_A_TICK + 40); await many("u2", "two@x.y", 3); r.due(); const looked = () => r.db.rows("SELECT uid, count(*) AS n FROM alerts WHERE next > 1000 GROUP BY uid").reduce((o, x) => ({ ...o, [x.uid]: x.n }), {});
  await Promise.all([r.minute(), r.minute()]); const a = looked(); assert.equal(a.u2, 3, "the few of the other are not behind the many"); assert.ok(a.u1 >= LOOKS_A_TICK - 3); await r.minute(); assert.equal(looked().u1, LOOKS_A_TICK + 40);
});

run("CL3 work that could not be begun after many tries: said on the alert, told once, and dropped", async (r) => {
  await r.make({ name: "N" }); const id = (await r.alerts())[0].id; r.db.sql.prepare("INSERT INTO news (id, side, uid, email, alert, at, claim, claim_by, tries, body) VALUES ('news1','coder','u1','me@x.y',?,1,0,'',10,?)").run(id, JSON.stringify({ id: "news1", kind: "gh", alert: id, event: "pull_request.opened", repo: "ana/shop", start: true }));
  await r.minute(); assert.equal(r.db.rows("SELECT 1 FROM news").length, 0); assert.equal(r.chats().length, 0); assert.match((await r.alerts())[0].trouble, /its job could not be started/); assert.deepEqual((await r.told()).map((x) => [x.title, x.body]), [["N", "It could not finish. It could not be started."]]); assert.ok(gaveUp);
});

run("CL4 an account that is deleted takes its alerts, their runs and their counts along; another's stay", async (r) => {
  const uid = "11111111-1111-4111-9111-111111111111"; r.env.CODER_USERS += ",x@x.y"; await r.make(); await changeAlerts(r.env, "coder", "u1", "me@x.y", () => false, () => ({ next: null, repos: [] }));
  const { moveIn } = await import("../src/alerts-db.mjs"); await moveIn(r.env, "coder", uid, "x@x.y", {}, () => ({ next: null, repos: [] })); await changeAlerts(r.env, "coder", uid, "x@x.y", (l) => { l.push({ id: "ax", words: "w" }); }, () => ({ next: 1, repos: ["ana/shop"] })); assert.equal(r.db.rows("SELECT 1 FROM alerts").length, 2);
  const res = await accountDeleteRoute(new Request("https://gofarther.dev/api/coder/account/delete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm: "DELETE" }) }), r.env, r.bucket, { id: uid, email: "x@x.y" }, { fetchFn: r.deps.fetchFn }); assert.equal(res.status, 200, await res.clone().text());
  assert.deepEqual(r.db.rows("SELECT uid FROM alerts").map((x) => x.uid), ["u1"]); for (const t of ["gh_alerts", "accounts", "news"]) assert.equal(r.db.rows("SELECT * FROM " + t).filter((x) => x.uid === uid || x.alert === "ax").length, 0, t); assert.ok(eraseAlerts);
});

run("CL5 a team's place its person may not use: nothing of it is looked at, and it is no longer due", async (r) => {
  const place = "11111111-1111-8111-9111-111111111111"; const { moveIn } = await import("../src/alerts-db.mjs"); await moveIn(r.env, "coder", place, "me@x.y", {}, () => ({ next: null, repos: [] })); await changeAlerts(r.env, "coder", place, "me@x.y", (l) => { l.push({ id: "ap", kind: "app", connector: "c1", words: "w", when: "w" }); }, () => ({ next: 1, repos: [] }));
  assert.deepEqual(await r.minute(), { looked: 0, found: 0 }); assert.equal(r.db.rows("SELECT next FROM alerts WHERE id = 'ap'")[0].next, null); assert.equal(r.reads.length, 0);
});

run("CL6 the timer does nothing without the database, or with the cloud off", async (r) => {
  assert.equal(await alertsMinute({ ...r.env, ALERTS_DB: undefined }, {}), null); assert.equal(await alertsMinute({ ...r.env, CODER_ON: "" }, {}), null); assert.equal(await alertsMinute({ CODER_ON: "on", CODER_BUCKET: r.bucket, ALERTS_DB: r.db }, {}), null);
});
