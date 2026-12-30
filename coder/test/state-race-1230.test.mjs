// TWO LOOKS AT ONE TURN'S END (2026-12-30): the one that came second to save it answered with the chat as it was before the save, "running", though
// it was saved by then. It answers with what is kept. Through the real Worker; the computer is a stand-in. No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { GLOOPY_ID, handleCoder } from "../src/coder-routes.mjs";
import { rig, bucketOf } from "./fixtures/mate-rig.mjs";

/** The first look of `path` waits with the chat as it read it until the other one is done. `go`: a look; `saved`: when the chat is kept. */
const race = () => { let let1, held, n = 0; const at = new Promise((ok) => { held = ok; }), gate = new Promise((ok) => { let1 = ok; }); return { at, let1, async wait() { if (n++) return; held(); await gate; } }; };

test("RL1 a Mate's: the late look says how it ended, once more running only while somebody else still saves it", async (t) => {
  const r = await rig(); t.after(() => r.stop()); await r.go("gloopy");
  r.hold = (q) => (q.tools || []).length > 0; await r.send(GLOOPY_ID, "hi"); await r.gate();
  const x = race(); r.before = (p) => (p.endsWith("/state") ? x.wait() : null);
  const late = r.state(GLOOPY_ID); await x.at; r.open(); const first = await r.until(GLOOPY_ID); assert.equal(first.project.saved, 1);
  x.let1(); const s = await late; assert.deepEqual([s.running, s.project.status, s.project.saved, s.reload], [false, "idle", 1, true]);
  // (Still being saved by the other: running, as it is.)
  await r.bucket.put("coder/u1/" + GLOOPY_ID + "/meta.json", JSON.stringify({ ...r.meta(GLOOPY_ID), status: "running", saved: 0 }));
  const mid = await r.state(GLOOPY_ID); assert.deepEqual([mid.running, mid.project.saved, mid.reload], [true, 0, undefined]);
});

test("RL2 Coder's: the same, a new turn begun by the save too, and a chat deleted meanwhile", async () => {
  const bucket = bucketOf(), key = (id) => "coder/user-1/" + id + "/meta.json", base = { kind: "chat", repo: "", turn: 1, saved: 0, status: "running", at: Date.now() };
  for (const [id, after, want] of [["shop-r1", { status: "idle", saved: 1 }, [false, 1, true]], ["shop-r2", { status: "running", saved: 1, turn: 2 }, [true, 1, true]], ["shop-r3", { status: "running" }, [true, 0, undefined]], ["shop-r4", null, null]]) {
    await bucket.put(key(id), JSON.stringify({ id, ...base }));
    const container = () => ({ fetch: async (q) => {
      const p = new URL(q.url).pathname; if (p === "/state") return Response.json({ running: false, result: { status: "done", summary: "Hi.", messages: [] }, events: [], next: 1 });
      if (p === "/claim") { if (after) await bucket.put(key(id), JSON.stringify({ id, ...base, ...after })); else await bucket.delete(key(id)); return Response.json({ ok: false }); } return Response.json({ ok: true });
    } });
    const res = await handleCoder(new Request("https://gofarther.dev/api/coder/projects/" + id + "/state?since=0", { headers: { Authorization: "Bearer ok" } }), { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket }, {}, { authUser: async () => ({ id: "user-1", email: "me@x.y" }), container, fetchFn: async () => Response.json({}) });
    const s = await res.json(); if (!want) { assert.equal(res.status, 404); continue; } assert.deepEqual([s.running, s.project.saved, s.reload], want, id + " " + JSON.stringify(s));
  }
});
