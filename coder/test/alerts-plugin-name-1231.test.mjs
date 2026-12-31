// A PLUGIN'S CONNECTOR IN CODER'S ALERTS IS CALLED BY ITS OWN NAME (2026-12-31; src/coder-alerts.mjs, src/gloopy-watches.mjs callApp): the list to tick
// says "notes", but what was wrong with it read "Connect plugin:pack:notes again in Plugins." No AI call, no network.
import test from "node:test";
import assert from "node:assert/strict";
import { alertsRig, LIN } from "./fixtures/alerts-rig.mjs";

const RAW = "plugin:pack:notes", why = async (r) => (await r.sched()).alert_connectors.find((c) => c.id === "c1").why || "";
test("AN1 what is wrong with it, in the list to tick and when an alert is made, says \"notes\"", async () => {
  const r = await alertsRig(); try {
    await r.apps([LIN({ name: RAW })]); assert.equal(await why(r), "");
    for (const [more, says] of [[{ status: "auth" }, "Connect notes again in Plugins."], [{ disabled: true }, "notes is turned off in Plugins."], [{ tools: [] }, "notes has no list set to Always allow on the Permissions page, so it can’t be looked at by itself."]]) {
      await r.apps([LIN({ name: RAW, ...more })]); assert.equal(await why(r), says);
      const m = await r.sched({ createAlert: { name: "Bugs", instructions: "When an urgent bug is added, look into it.", connectors: ["c1"], minutes: 15 } }); assert.notEqual(m.status, 200); assert.equal(m.error, says);
    }
  } finally { r.stop(); }
});
