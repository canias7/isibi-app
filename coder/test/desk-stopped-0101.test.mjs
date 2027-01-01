// A RUN THE PERSON STOPPED, ON THIS COMPUTER (2027-01-01): its task's Recents said "Done"; a cloud task's says "Cancelled", and so does the guide.
// The real page and the app's real task list (fixtures/desk-schedule.mjs); the chat's runner is a stand-in. No AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { desk, done } from "./fixtures/desk-schedule.mjs";
test.after(done);
const until = async (f, m) => { for (let i = 0; i < 160; i++) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 50)); } assert.fail(m || "it didn't come: " + f); };
/** A task's run going on, its chat open. `end`: what the runner says after. */
async function going(more) {
  const g = { over: null }; g.x = await desk({ look: 200, tasks: [{ name: "job", title: "Job" }], runner: (o, q) => (q === "/stop" ? ((g.over = g.over || { events: [], result: null }), { status: 200, body: { ok: true } }) : q === "/state" && o.method !== "POST" && !g.over ? { status: 200, body: { running: true, events: [], next: 0 } } : q === "/state" && o.method !== "POST" && g.over.result ? { status: 200, body: { running: false, events: g.over.events, next: g.over.events.length, result: g.over.result } } : null), ...more });
  g.x.sc.runNow("job"); await until(() => g.x.calls.some((c) => c[0] === "call" && c[1].path === "/turn")); return g;
}
const how = async (x) => { const { p } = x; await p.click("#cdSideSchedule"); await p.waitForSelector(".cds .mts-h"); await p.click("#mtsNext"); await x.open("job"); return p.innerText(".cds-recents"); };

test("DS1 Stop in its chat: Cancelled", async () => {
  const { x } = await going(), { p } = x; await p.click('.gf-item[data-chat="local-run1"]');
  await p.click("#cdStop"); await until(() => x.last("ended")); assert.equal(x.last("ended").stopped, true); assert.equal(x.sc.get("job").history[0].status, "cancelled"); const h = await how(x); assert.match(h, /Cancelled/); assert.doesNotMatch(h, /Done/); assert.deepEqual(x.errors, []); await x.end();
});
test("DS2 No on its card: Cancelled; one that ended by itself: Done", async () => {
  for (const [type, word] of [["interrupted", /Cancelled/], ["done", /Done/]]) { const g = await going(); g.over = { events: [{ type }], result: { status: "done", messages: [] } }; await until(() => g.x.last("ended")); assert.match(await how(g.x), word); await g.x.end(); }
});
