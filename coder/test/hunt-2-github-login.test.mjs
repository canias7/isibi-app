// One GitHub login connected from two accounts: `@coder` goes to the last one that connected it, and stays there when the other disconnects.
import { test } from "node:test";
import assert from "node:assert/strict";
import { handleCoder } from "../src/coder-routes.mjs";
import { fakeBucket } from "./hunt-2-fake.mjs";

const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const env = (b) => ({ CODER_ON: "on", CODER_BUCKET: b, CODER_USERS: "everyone", CODER_TOKEN_KEY: "k".repeat(40), GITHUB_APP_CLIENT_ID: "id", GITHUB_APP_CLIENT_SECRET: "secret", GITHUB_APP_SLUG: "coder", CODER_PUBLIC_URL: "https://coder.gofarther.dev" });
const disconnect = (b, uid) => handleCoder(new Request("https://gofarther.dev/api/coder/github/disconnect", { method: "POST", body: "{}" }), env(b), {}, { authUser: async () => ({ id: uid, email: "a@test.dev" }), fetchFn: async () => new Response("{}", { status: 404 }), container: () => null });
const login = "coder/logins/ana.json";

test("disconnecting GitHub takes away only this account's own record of the login", async () => {
  const b = fakeBucket();
  for (const uid of [A, B]) await b.put("coder/" + uid + "/github.json", JSON.stringify({ login: "ana" }));
  await b.put(login, JSON.stringify({ uid: B }));
  assert.equal((await disconnect(b, A)).status, 200);
  assert.deepEqual(b.json(login), { uid: B }, "it still goes to the other account");
  assert.equal((await disconnect(b, B)).status, 200);
  assert.equal(b.json(login), null);
});
