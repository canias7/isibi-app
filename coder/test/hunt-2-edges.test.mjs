// THE LIMITS OF THE ACCOUNT'S ROUTES, at the limit and one over: what is over is refused in words, and nothing already kept is lost or cut.
import { test } from "node:test";
import assert from "node:assert/strict";
import { handleCoder, DIRS_MAX, RULES_MAX } from "../src/coder-routes.mjs";
import { fakeBucket, ANA } from "./hunt-2-fake.mjs";

function app() {
  const bucket = fakeBucket(), env = { CODER_ON: "on", CODER_BUCKET: bucket, CODER_USERS: "everyone", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://coder.gofarther.dev", APP_ORIGIN: "https://gofarther.dev" };
  const deps = { authUser: async () => ANA, fetchFn: async () => new Response("{}", { status: 404 }), container: () => ({ fetch: async () => Response.json({ error: "none" }, { status: 503 }) }), cloudPaused: true };
  const go = async (path, body, method = body === undefined ? "GET" : "POST") => { const r = await handleCoder(new Request("https://gofarther.dev/api/coder/" + path, { method, headers: { "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), env, { waitUntil() {} }, deps); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
  return { bucket, env, go, chat: async (folder = "/home/a/x") => (await go("projects", { where: "local", computer: "c", computerId: "a".repeat(32), folder })).project.id };
}

test("folders Coder may also use: the last one that fits, one over, and taken off again", async () => {
  const a = app(), chat = await a.chat(), add = (n) => a.go("permissions", { chat, kind: "dirs", add: "/home/a/d" + n });
  for (let i = 1; i <= DIRS_MAX; i++) assert.equal((await add(i)).status, 200, "folder " + i);
  assert.equal((await add(1)).status, 200, "one it has already");
  const over = await add(DIRS_MAX + 1);
  assert.equal(over.status, 400); assert.match(over.error, new RegExp("at most " + DIRS_MAX + " folders"));
  const kept = (await a.go("permissions?chat=" + chat)).rules.dirs;
  assert.equal(kept.length, DIRS_MAX); assert.ok(kept.includes("/home/a/d1"), "the first is still there"); assert.ok(!kept.includes("/home/a/d" + (DIRS_MAX + 1)));
  assert.equal((await a.go("permissions", { chat, kind: "dirs", remove: "/home/a/d1" })).status, 200); assert.equal((await add(DIRS_MAX + 1)).status, 200);
});
test("a permission rule's length: at the limit it is saved, over it is refused, never taken without being saved", async () => {
  const a = app(), chat = await a.chat(), rule = (n) => "Bash(" + "x".repeat(n - 6) + ")", kept = async () => (await a.go("permissions?chat=" + chat)).rules.deny;
  assert.equal((await a.go("permissions", { chat, kind: "deny", add: rule(400) })).status, 200); assert.deepEqual(await kept(), [rule(400)]);
  for (const n of [401, 100_000]) { const r = await a.go("permissions", { chat, kind: "deny", add: rule(n) }); assert.equal(r.status, 400, n + " characters"); assert.match(r.error, /400 characters/); }
  assert.deepEqual(await kept(), [rule(400)]);
});
test("a full list of rules says so and drops none", async () => {
  const a = app(), chat = await a.chat();
  await a.go("permissions", { chat, kind: "allow", add: "Bash(a0)" });
  const key = [...a.bucket.m.keys()].find((k) => k.includes("/rules/")), rec = a.bucket.json(key);
  await a.bucket.put(key, JSON.stringify({ ...rec, allow: Array.from({ length: RULES_MAX - 1 }, (_, i) => "Bash(a" + i + ")") }));
  assert.equal((await a.go("permissions", { chat, kind: "allow", add: "Bash(last)" })).status, 200);
  const over = await a.go("permissions", { chat, kind: "allow", add: "Bash(over)" }); assert.equal(over.status, 400); assert.match(over.error, /1,000/);
  const l = a.bucket.json(key).allow; assert.deepEqual([l.length, l[0], l.at(-1)], [RULES_MAX, "Bash(a0)", "Bash(last)"]);
});
