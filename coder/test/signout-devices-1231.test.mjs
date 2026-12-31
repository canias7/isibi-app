// SIGN OUT IS EVERYWHERE, FOR NOTIFICATIONS TOO (2026-12-31; src/coder-push-out.mjs): the account's other devices get none of them any more, in
// Personal or in its team. Nobody else's devices change, and a sign-out the sign-in service didn't take changes nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./team-fakes.mjs";
import { readPush, changePush, notifyOwner } from "../src/coder-push.mjs";

const b64 = (n, x) => Buffer.alloc(n, x).toString("base64url"), device = (n) => ({ endpoint: "https://fcm.googleapis.com/fcm/send/" + n, keys: { p256dh: b64(65, 4), auth: b64(16, 5) } });

test("after Sign out no device of the account is told anything, in Personal or in its team", async () => {
  const w = world(), ana = w.as("ana"), leo = w.as("leo");
  try {
    const t = await w.team(ana, "Shop"), l = await w.join(t, ana, leo, { agree: "admin" }), on = async (at) => (await readPush(w.env, w.bucket, at)).subs.map((s) => s.endpoint.split("/").pop());
    for (const [p, n, o] of [[leo, "laptop"], [leo, "phone"], [leo, "phone", { team: t.id }], [ana, "hers"], [ana, "hers", { team: t.id }]]) assert.equal((await p.post("/push/subscribe", device(n), o)).status, 200);
    await leo.post("/push/settings", { decides: false });
    assert.deepEqual([await on(leo.id), await on(l.place), await on(ana.id), await on(t.place)], [["laptop", "phone"], [], ["hers"], []], "a device is kept for the person, not for the team it was turned on in");
    // (Kept for the team's place, as before that: gone too.)
    const old = (await readPush(w.env, w.bucket, leo.id)).subs[1]; await changePush(w.env, w.bucket, l.place, (c) => ({ ...c, subs: [old] })); assert.deepEqual(await on(l.place), ["phone"]);
    const out = (token) => w.fetch(new Request("https://coder.test/api/auth/logout", { method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body: "{}" })).then((r) => r.json());
    // (Somebody else's words for whose session it is: the sign-in service doesn't know that token.)
    assert.deepEqual(await out("h." + Buffer.from(JSON.stringify({ session_id: "sid-x", sub: leo.id })).toString("base64url") + ".forged"), { ok: true });
    assert.equal((await on(leo.id)).length, 2);
    assert.deepEqual(await out(leo.token), { ok: true });
    assert.deepEqual([await on(leo.id), await on(l.place), await on(ana.id), await on(t.place)], [[], [], ["hers"], []]);
    assert.equal((await readPush(w.env, w.bucket, leo.id)).decides, false, "what they chose to be told stays");
    assert.equal((await notifyOwner(w.env, leo.id, { kind: "actions", title: "Mate needs you", body: "words" })).why, "no devices");
    // Signed in again, a device turned on is told again.
    assert.equal((await leo.post("/push/subscribe", device("laptop"))).d.devices, 1);
  } finally { w.end(); }
});
