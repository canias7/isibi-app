// The people of a page: taking somebody off, or changing what they may do, works by the email shown in the list, whichever of
// the person's accounts was added, and also when that person can't be found any more.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeInvite, acceptInvite, roleOf, personKey } from "../src/coder-artifact-share.mjs";
import { pageOf, ANA, BO } from "./hunt-2-fake.mjs";

const PLACE = { id: "aaaaaaaa-0000-8000-8000-000000000001", email: "bo@test.dev" };
const share = (fx, who, role) => fx.call(ANA, "page-share/LINK", { who, role });

test("someone who took an invite from another of their accounts is taken off by their email", async () => {
  const fx = await pageOf();
  const { token } = await makeInvite(fx.bucket, "u1", fx.id, "editor");
  assert.equal((await acceptInvite(fx.bucket, token, PLACE)).ok, true);
  const down = await share(fx, "bo@test.dev", "viewer");
  assert.equal(down.status, 200);
  assert.equal(await roleOf(fx.bucket, "u1", fx.id, PLACE.id), "viewer", "the role in the list is theirs");
  const r = await share(fx, "bo@test.dev", "");
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.people, []);
  assert.equal(await roleOf(fx.bucket, "u1", fx.id, PLACE.id), "", "and they can't open it any more");
  assert.deepEqual(fx.bucket.json("coder/" + PLACE.id + "/artifacts/shared-with-me.json"), [], "nor is it on their list");
});

test("someone whose account was made again, or is closed, can still be taken off", async () => {
  const fx = await pageOf();
  assert.equal((await share(fx, "bo@test.dev", "viewer")).status, 200);
  await fx.bucket.put(await personKey("bo@test.dev"), JSON.stringify({ uid: "u9", email: "bo@test.dev", name: "bo" }));
  assert.equal((await share(fx, "bo@test.dev", "")).data.people.length, 0);
  assert.equal(await roleOf(fx.bucket, "u1", fx.id, BO.id), "");
  assert.equal((await share(fx, "cy@test.dev", "viewer")).status, 200);
  fx.env.CODER_USERS = "ana@test.dev";
  const r = await share(fx, "cy@test.dev", "");
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.people, []);
  assert.equal((await share(fx, "nobody@test.dev", "")).status, 400, "a stranger is still told");
});
