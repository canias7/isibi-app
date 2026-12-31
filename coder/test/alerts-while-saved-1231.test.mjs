// AN ALERT TURNED OFF, OR GIVEN A NAME, WHILE ITS NEW WORDS ARE BEING READ (2026-12-31; src/coder-alerts.mjs alertAsk, src/gloopy-watches.mjs): that
// takes a few seconds, and what another device or window set meanwhile was undone by it: an alert just turned off was on again. No network, no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { alertsRig } from "./fixtures/alerts-rig.mjs";
import { rig } from "./fixtures/mate-rig.mjs";
import { d1, alertsOf } from "./fixtures/d1.mjs";
import { watchesKey, WATCH_DUE } from "../src/gloopy-watches.mjs";
import { CODER_ENDPOINT } from "../container/coder-model.mjs";

test("AS1 Coder: Off and a new name while the words are read stay, and the new words are there", async () => {
  const r = await alertsRig(); try {
    await r.make(); const id = (await r.alerts())[0].id, read = r.ai.read; let meanwhile = null;
    r.ai.read = async (u) => { if (meanwhile) { const f = meanwhile; meanwhile = null; await f(); } return read(u); };
    const save = (o) => r.sched({ alert: id, update: o }), now = async () => (await r.alerts())[0];
    meanwhile = async () => { await r.sched({ alert: id, enabled: false }); await save({ name: "Reviews", minutes: 30 }); };
    assert.equal((await save({ instructions: "When a pull request is opened, summarize it." })).status, 200);
    let a = await now(); assert.equal(a.enabled, false); assert.equal(a.name, "Reviews"); assert.match(JSON.stringify(a), /summarize it/);
    // (And the other way round: turned on meanwhile. A name in the same Save is the one that counts.)
    meanwhile = async () => { await r.sched({ alert: id, enabled: true }); await save({ name: "Other" }); };
    assert.equal((await save({ instructions: "When a pull request is opened, test it.", name: "Tests" })).status, 200); a = await now(); assert.equal(a.enabled, true); assert.equal(a.name, "Tests");
  } finally { r.stop(); }
});

for (const DB of [false, true]) test("AS2 a Mate's: turned off, or on, while the words are read" + (DB ? " (database)" : ""), async () => {
  const r = await rig({ worker: true }), G = "gloopy-main", SHOP = "https://shop.example.com/jacket"; try {
    let meanwhile = null; r.env.XAI_API_KEY = "test-only";
    r.world = async (u, init = {}) => {
      if (u === SHOP) return new Response("<html><body><h1>Blue jacket</h1><p>$40</p><p>A warm jacket for the winter, in five sizes.</p><p>Free returns for thirty days.</p></body></html>", { headers: { "content-type": "text/html" } });
      if (u !== CODER_ENDPOINT) return null;
      const q = JSON.parse(init.body).input, split = /^A person wrote what an alert must do/.test(q[0].content); if (split && meanwhile) { const f = meanwhile; meanwhile = null; await f(); }
      return new Response(JSON.stringify({ output: [{ content: [{ type: "output_text", text: JSON.stringify(split ? { when: "it costs under " + /under (\$\d+)/.exec(q[1].content)[1], does: false, once: false, question: "" } : { so: false, new: false, what: "", title: "Blue jacket" }) }] }] }), { headers: { "content-type": "application/json" } });
    };
    alertsOf(r, { db: DB ? d1() : null, key: watchesKey("u1"), due: WATCH_DUE }); await r.json("gloopy"); await r.bucket.put("coder/u1/profile.json", JSON.stringify({ email: "me@x.y" }));
    const ask = (body) => r.json("projects/" + G + "/watches", { method: "POST", body }), list = async () => (await r.json("projects/" + G + "/watches")).watches[0];
    const add = await ask({ action: "add", chat: G, kind: "page", url: SHOP, instructions: "Tell me when it costs under $30." }); assert.equal(add.status, 200, add.error); const id = (await list()).id;
    meanwhile = () => ask({ action: "pause", id }); let e = await ask({ action: "edit", id, instructions: "Tell me when it costs under $20." }); assert.equal(e.status, 200, e.error);
    assert.equal((await list()).paused, true); assert.match(JSON.stringify(await list()), /under \$20/);
    meanwhile = () => ask({ action: "resume", id }); e = await ask({ action: "edit", id, instructions: "Tell me when it costs under $10." }); assert.equal(e.status, 200, e.error); assert.ok(!(await list()).paused);
  } finally { r.stop(); }
});
