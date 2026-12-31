// THE DOORS THAT TAKE WORDS BEFORE ANYBODY IS KNOWN READ ONLY AS FAR AS THEIR LIMIT (2026-12-31): signing in (worker.js), GitHub's news
// (src/coder-mentions.mjs) and the payment service's (src/plan-stripe.mjs). The rest of what is sent is never kept in the Worker's memory. What
// they are for goes on as before.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { world } from "./team-fakes.mjs";

const MB = 1024 * 1024;
/** `all` bytes in pieces of 64 KB with no length said, and how many were asked for. */
function long(all) {
  const s = { read: 0 };
  s.body = new ReadableStream({ pull(c) { if (s.read >= all) return c.close(); s.read += 65536; c.enqueue(new Uint8Array(65536).fill(32)); } }, { highWaterMark: 0 });
  return s;
}

test("signing in, GitHub's news and the payment service's: no more is read than fits", async () => {
  const w = world(), ask = (at, body, headers = {}) => w.fetch(new Request("https://coder.test" + at, { method: "POST", headers: { "content-type": "application/json", ...headers }, body, duplex: "half" }));
  try {
    for (const [at, all, most] of [["/api/auth/signin", 40, 1], ["/api/auth/verify", 40, 1], ["/api/auth/refresh", 40, 1], ["/api/auth/logout", 40, 1], ["/api/auth/mfa/status", 40, 1], ["/api/auth/sso/start", 40, 1], ["/api/auth/oauth/claim", 40, 1], ["/api/coder/plan/webhook", 40, 1.1], ["/api/coder/github/webhook", 60, 25.1]]) {
      const s = long(all * MB), r = await ask(at, s.body);
      assert.equal(r.status, 413, at);
      assert.ok(s.read <= most * MB, at + " read " + s.read);
    }
    // One that says how long it is: not read at all.
    assert.equal((await ask("/api/auth/signin", new Uint8Array(MB))).status, 413);
  } finally { w.end(); }
});
test("what they are for goes on: a code asked for, a session kept, signed news taken and other news refused", async () => {
  const w = world(), ana = w.as("ana");
  try {
    const post = (at, o, headers = {}) => w.fetch(new Request("https://coder.test" + at, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof o === "string" ? o : JSON.stringify(o) }));
    assert.equal((await post("/api/auth/signin", { email: "nobody" })).status, 400);
    const out = await post("/api/auth/logout", {}, { authorization: "Bearer " + ana.token });
    assert.deepEqual([out.status, await out.json()], [200, { ok: true }]);
    w.env.CODER_GITHUB_WEBHOOK_SECRET = "news";
    const body = JSON.stringify({ zen: "Ünïcode ✓" }), sign = "sha256=" + createHmac("sha256", "news").update(body).digest("hex");
    const ok = await post("/api/coder/github/webhook", body, { "x-github-event": "ping", "x-hub-signature-256": sign });
    assert.deepEqual([ok.status, await ok.text()], [200, "pong"]);
    assert.equal((await post("/api/coder/github/webhook", body + " ", { "x-github-event": "ping", "x-hub-signature-256": sign })).status, 401);
  } finally { w.end(); }
});
