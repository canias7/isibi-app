// A TASK'S AND AN ALERT'S OWN CONNECTORS (2026-12-29): an app connected again is still the one that was ticked, and a run that can't be held to
// its connectors is never started. Real routes and records, stand-ins around them, no AI.
import { test } from "node:test";
import assert from "node:assert/strict";
import { alertsRig, LIN } from "./fixtures/alerts-rig.mjs";
import { startTrigger, writeTriggers, readTriggers } from "../src/coder-schedules.mjs";
import { cronLimits } from "../container/coder-schedule.mjs";

const OTHER = (id, name) => LIN({ id, name, url: "https://" + name.toLowerCase() + ".example/mcp" });
test("CT1 an alert's ticked connectors disconnected and connected again are still ticked: in its chat, on the page, and for an alert from before their names were kept", async () => {
  const r = await alertsRig();
  try {
    await r.apps([LIN(), OTHER("c2", "Slack"), OTHER("c3", "Notion")]); const a = await r.make({ connectors: ["github", "c1", "c2"] }); assert.equal(a.status, 200, a.error); const b = await r.make({ name: "Old", connectors: ["github", "c2"] });
    // (The second as one made before names were kept: the daily look gives it them.)
    r.db.sql.prepare("UPDATE alerts SET body = json_remove(body, '$.names'), next = 1 WHERE id = ?").run(b.created); await r.minute();
    await r.apps([LIN({ id: "n1" }), OTHER("n2", "slack"), OTHER("c3", "Notion")]);
    assert.deepEqual((await r.alerts()).map((x) => x.connectors), [["github", "n1", "n2"], ["github", "n2"]]);
    await r.g.hook("pull_request", r.opened()); const off = Object.fromEntries(r.chats().map((c) => [c.title, c.connectorsOff])); assert.deepEqual(Object.values(off).sort((x, y) => x.length - y.length), [["c3"], ["n1", "c3"]]);
    // One that is only gone stays ticked by its name, and nothing else takes its place.
    await r.apps([OTHER("c3", "Notion")]); assert.deepEqual((await r.alerts())[0].connectors, ["github", "n1", "n2"]);
    // A small change of an alert whose app came back is not read again.
    await r.apps([LIN({ id: "m1" }), OTHER("m2", "Slack")]); const n = r.reads.length; assert.equal((await r.sched({ alert: a.created, update: { name: "Renamed" } })).status, 200); assert.equal(r.reads.length, n); assert.deepEqual((await r.alerts())[0].connectors, ["github", "m1", "m2"]);
  } finally { r.stop(); }
});

/** A task limited to Linear, with storage that can fail: `fail(op, key)`. */
async function task({ meta = true } = {}) {
  const m = new Map(), st = { fail: () => false, sent: [], made: 0 };
  const bucket = { get: async (k) => { if (st.fail("get", k)) throw new Error("storage is down"); return m.has(k) ? { text: async () => m.get(k) } : null; }, put: async (k, v) => { if (st.fail("put", k)) throw new Error("storage is down"); m.set(k, String(v)); return {}; }, delete: async (k) => { m.delete(k); }, list: async ({ prefix }) => ({ objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }) };
  const env = { CODER_BUCKET: bucket }, rec = { uid: "u1", email: "ana@test.dev" }, it = { id: "trig_aaaaaaaaaaaa", name: "Report", prompt: "Report.", connectors: ["Linear"], enabled: true, cron: "0 9 * * *", next: 1, runs: [], hooks: [] }, t = { items: [it] };
  m.set("connectors/u1.json", JSON.stringify([LIN(), OTHER("c2", "Slack")])); await writeTriggers(bucket, "u1", rec.email, t);
  const coder = async (q) => { if (/\/projects$/.test(q.url)) { st.made++; if (meta) m.set("coder/u1/p1/meta.json", JSON.stringify({ id: "p1" })); return new Response(JSON.stringify({ project: { id: "p1" } })); } st.sent.push(JSON.parse(m.get("coder/u1/p1/meta.json") || "{}").connectorsOff); return new Response("{}"); };
  return { st, m, go: () => startTrigger(env, bucket, { coder }, rec, t, it, cronLimits({}), Date.now(), true), runs: async () => { st.fail = () => false; return (await readTriggers(bucket, "u1")).items[0].runs; } };
}
test("CT2 a task whose connectors can't be read, or whose chat can't be limited, is not started, and its history says why; a short trouble is tried again", async () => {
  let x = await task(); assert.equal(await x.go(), "p1"); assert.deepEqual(x.st.sent, [["c2"]]);
  x = await task(); x.st.fail = (op, k) => k === "connectors/u1.json"; assert.equal(await x.go(), null); assert.deepEqual(x.st.sent, []); assert.equal(x.st.made, 0); let [r] = await x.runs(); assert.equal(r.result, "failed"); assert.match(r.why, /its connectors could not be limited/);
  x = await task(); x.st.fail = (op, k) => op === "put" && /p1\/meta/.test(k); assert.equal(await x.go(), null); assert.deepEqual(x.st.sent, []); [r] = await x.runs(); assert.equal(r.result, "failed"); assert.equal(r.chat, "p1"); assert.match(r.why, /its connectors could not be limited/);
  x = await task({ meta: false }); assert.equal(await x.go(), null); assert.deepEqual(x.st.sent, []);
  x = await task(); let n = 0; x.st.fail = (op, k) => k === "connectors/u1.json" && n++ < 1; assert.equal(await x.go(), "p1"); assert.deepEqual(x.st.sent, [["c2"]]);
});
