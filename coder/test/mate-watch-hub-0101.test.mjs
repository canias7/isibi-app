// A MATE'S ALERT ON A REPOSITORY WHEN GITHUB IS SIGNED OUT OR TURNED OFF (2027-01-01; src/gloopy-watches.mjs hubWhy): it heard nothing, and nothing said so.
// Now in the words of Coder's alerts, gone by itself once GitHub is back. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ghRig, REPO } from "./fixtures/github-stand-in.mjs";
import { d1 } from "./fixtures/d1.mjs";
import { watchAsk } from "../src/gloopy-watches.mjs";
import { alertConnectors } from "../src/coder-alerts.mjs";

test("signed out, turned off and back: said on the alert, to the page and to the Mate, as Coder says it", async () => {
  const r = await ghRig();
  try {
    r.env.GLOOPY_ON = "on"; r.env.ALERTS_DB = d1(); r.deps.gloopyCloud = { allowed: () => true };
    const k = "coder/u1/github.json", g = r.bucket.read(k), o = { now: Date.now(), fetchFn: r.deps.fetchFn }, me = (page) => ({ uid: "u1", email: "me@x.y", chat: "gloopy-main", page });
    const made = await watchAsk(r.env, r.bucket, me(true), { action: "add", kind: "github", repo: REPO, on: ["issue"], task: "Say it.", name: "Issues", again: true }, o); assert.ok(made.ok, made.error);
    const says = async (why) => {
      const page = await watchAsk(r.env, r.bucket, me(true), { action: "list" }, o), own = await watchAsk(r.env, r.bucket, me(false), { action: "list" }, o);
      assert.equal(page.watches[0].trouble, why); assert.equal(own.watches[0].trouble, why); assert.deepEqual(page.apps.github, why ? { ok: false, why } : { ok: true, name: "ana" });
      assert.equal((await alertConnectors(r.env, "u1", []))[0].why, why, "Coder's words");
    };
    await says(undefined);
    await r.bucket.delete(k); await says("Connect GitHub in Plugins first.");
    await r.bucket.put(k, JSON.stringify({ ...g, off: true })); await says("GitHub is turned off in Plugins.");
    await r.bucket.put(k, JSON.stringify(g)); await says(undefined);
  } finally { await r.stop(); }
});
