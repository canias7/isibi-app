// CLOUD TASKS' NEW FIELDS (2026-12-27): GitHub as one of the connectors, the repository chosen at each run, the mode its chats work in and its
// own notification; and a task from before, which keeps all it had. The real Worker, host and machine service; no network, no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { alertsRig, LIN, REPO, sleep } from "./fixtures/alerts-rig.mjs";
const run = (name, f, o) => test(name, async () => { const r = await alertsRig(o); try { await f(r); } finally { r.stop(); } });
const task = (r, o) => r.sched({ create: { name: "T", prompt: "Check the build.", cron_expression: "0 9 * * *", ...o } });
const go = async (r, id) => { const was = new Set(r.chats().map((c) => c.id)); const a = await r.sched({ trigger: id, run: true }); assert.equal(a.status, 200, a.error); return r.chats().find((c) => !was.has(c.id)); };

run("CT1 all connectors, or GitHub ticked, with no repository: chosen at the run (named in its words with nothing read, else one small reading, else a chat that says which there are); not ticked, no GitHub", async (r) => {
  await r.apps([LIN()]); let a = await task(r, { connectors: "all", mode: "auto" }); assert.equal(a.status, 200, a.error); let t = a.triggers.find((x) => x.id === a.created); assert.deepEqual([t.connectors, t.github, t.repo, t.mode, t.view], ["all", true, "", "auto", "task"]);
  let c = await go(r, t.id); assert.equal(c.noRepo, true); assert.equal(c.mode, "auto"); assert.equal(r.reads.at(-1).k, "repo"); assert.match(r.starts().at(-1).start.text, /This chat has no repository open[\s\S]*Theirs: ana\/shop, ana\/site\./);
  r.ai.repo = () => ({ repo: "ana/site" }); c = await go(r, t.id); assert.equal(c.repo, "ana/site"); r.ai.repo = () => ({ repo: "evil/other" }); assert.equal((await go(r, t.id)).noRepo, true, "only one of theirs");
  a = await task(r, { prompt: "Check the build of ana/shop.", connectors: ["Linear", "github"] }); t = a.triggers.find((x) => x.id === a.created); assert.deepEqual(t.connectors, ["github", "Linear"]); const n = r.reads.length; assert.equal((await go(r, t.id)).repo, REPO); assert.equal(r.reads.length, n);
  a = await task(r, { prompt: "Check ana/shop.", connectors: ["Linear"] }); t = a.triggers.find((x) => x.id === a.created); assert.equal(t.github, false); c = await go(r, t.id); assert.equal(c.noRepo, true); assert.equal(r.reads.length, n);
  a = await task(r, { connectors: ["github"], repo: "ana/site" }); t = a.triggers.find((x) => x.id === a.created); assert.equal((await go(r, t.id)).repo, "ana/site"); assert.deepEqual(r.meta(r.chats().find((x) => x.repo === "ana/site" && Array.isArray(x.connectorsOff) && x.connectorsOff.length).id).connectorsOff, ["c1"]);
  // All repositories again, and GitHub unticked.
  let v = await r.sched({ trigger: t.id, update: { repo: "" } }); assert.equal(v.status, 200, v.error); v = v.triggers.find((x) => x.id === t.id); assert.deepEqual([v.repo, v.github], ["", true]); v = (await r.sched({ trigger: t.id, update: { connectors: [], repo: "" } })).triggers.find((x) => x.id === t.id); assert.deepEqual([v.connectors, v.github], [[], false]);
});

run("CT2 a task from before: its repository and its list as they were, Manual, and the notifications every chat has", async (r) => {
  await r.apps([LIN(), LIN({ id: "c2", name: "Notion", url: "https://n.example/mcp" })]); const a = await task(r, { repo: REPO, connectors: ["Linear"] }), k = r.keys("schedules/").find((x) => (r.bucket.read(x).items || []).length) || r.keys("triggers").find((x) => (r.bucket.read(x).items || []).length), kept = r.bucket.read(k).items[0]; for (const f of ["gh", "mode", "notifyOn", "notify"]) assert.equal(f in kept, false, f);
  const t = a.triggers[0]; assert.deepEqual([t.repo, t.connectors, t.github, t.mode, t.notifyOn, t.notify], [REPO, ["Linear"], true, "default", true, ""]); const c = await go(r, t.id); assert.equal(c.repo, REPO); assert.equal(c.mode || "default", "default"); assert.deepEqual(c.connectorsOff, ["c2"]); assert.equal(r.starts().at(-1).start.alert, undefined); assert.equal(r.reads.length, 0);
  // A change of its name touches none of it.
  await r.sched({ trigger: t.id, update: { name: "New" } }); const now = r.bucket.read(k).items[0]; for (const f of ["gh", "mode", "notifyOn"]) assert.equal(f in now, false, f); assert.equal(now.repo, REPO);
});

run("CT3 its own notification: on, one when the run ends; off, none; with words, only what meets them", async (r) => {
  r.answer = () => ({ message: { role: "assistant", content: "The build is fine." }, usage: { in: 1, out: 1 } }); const a = await task(r, { name: "Build", repo: REPO, notifyOn: true }), id = a.created, t = async (u) => { const v = u ? await r.sched({ trigger: id, update: u }) : await r.sched(); assert.equal(v.status, 200, v.error); return v.triggers[0]; }, once = async () => { const was = (await r.told()).length; await go(r, id); await r.settle(); await sleep(80); return (await r.told()).slice(was).map((x) => [x.title, x.body]); };
  assert.deepEqual(await once(), [["Build", "The build is fine."]]); assert.equal((await t({ notifyOn: false })).notifyOn, false); assert.deepEqual(await once(), []);
  assert.deepEqual([(await t({ notifyOn: true, notify: "It fails" })).notify, r.reads.length], ["It fails", 0]); r.ai.met = () => ({ so: false }); assert.deepEqual(await once(), []); assert.equal(r.reads.at(-1).k, "met"); r.ai.met = () => ({ so: true }); assert.equal((await once()).length, 1);
  assert.equal((await t({ notify: "" })).notify, "");
});

run("CT4 what can't be kept is refused with its number; Plan stays Plan; what a stranger wrote is held whatever the mode", async (r) => {
  assert.match((await task(r, { repo: REPO, notify: "n".repeat(301) })).error, /301 characters, over the 300/); assert.match((await task(r, { repo: REPO, mode: "bypass" })).error, /mode: one of auto, default, plan/); assert.equal((await r.sched()).triggers.length, 0);
  let a = await task(r, { repo: REPO, mode: "plan", notify: "n".repeat(300) }); assert.equal(a.status, 200, a.error); assert.equal((await go(r, a.created)).mode, "plan");
  a = await task(r, { repo: REPO, mode: "auto" }); assert.equal((await go(r, a.created)).mode, "auto"); const p = await r.json("settings", { method: "POST", body: { prefs: { autoOff: true } } }); assert.equal(p.status, 200, p.error); assert.equal((await go(r, a.created)).mode, "default", "Auto is off for them");
});
