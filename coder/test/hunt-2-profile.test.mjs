// Settings > Profile: a name and a photo saved at the same moment are both kept.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeBucket } from "./hunt-2-fake.mjs";
import { profileRoute, PROFILE_NAME_MAX } from "../src/coder-profile.mjs";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const go = (b, sub, method, body, type = "application/json") => profileRoute(new Request("https://gofarther.dev/api/coder/profile" + sub, { method, body, headers: { "content-type": type } }), b, "u1", ("profile" + sub).split("/"));
const name = (b, v) => go(b, "", "POST", JSON.stringify({ name: v }));

test("both at once, and both undone at once", async () => {
  const b = fakeBucket();
  await Promise.all([name(b, "Ana"), go(b, "/photo", "POST", PNG, "image/png")]);
  let me = await (await go(b, "", "GET")).json();
  assert.deepEqual([me.name, me.photo], ["Ana", true]);
  await Promise.all([name(b, ""), go(b, "/photo", "DELETE")]);
  me = await (await go(b, "", "GET")).json();
  assert.deepEqual([me.name, me.photo], ["", false]);
});
test("the name's limit: at it, over it, and what is not a name", async () => {
  const b = fakeBucket();
  for (const [v, want] of [["x".repeat(PROFILE_NAME_MAX), 200], ["😀".repeat(PROFILE_NAME_MAX), 200], ["x".repeat(PROFILE_NAME_MAX + 1), 400], ["x".repeat(1e6), 400], [5, 400], [["a"], 400], [{}, 400], ["a\nb", 400], ["  ", 200], [null, 200]]) assert.equal((await name(b, v)).status, want, JSON.stringify(v).slice(0, 30));
  for (const raw of ["", "{", "null"]) assert.ok((await go(b, "", "POST", raw)).status < 500);
});
