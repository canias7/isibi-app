// VOICE FIRST, STAGE 2 (owner, 2026-12-19): the desktop app greets the person by first name after signing in ("Hi Chris, you're
// in."). The Worker's session now carries the name the account gave (Google's or GitHub's), and nothing else of Supabase's user.
import test from "node:test";
import assert from "node:assert/strict";
import { sessionOf } from "../src/coder-signin.mjs";

test("SN-1 the session carries the account's name when there is one, and nothing else of the user", () => {
  const base = { access_token: "a", refresh_token: "r", expires_in: 3600 };
  assert.deepEqual(sessionOf({ ...base, user: { id: "u1", email: "c@example.com", role: "x" } }).user, { id: "u1", email: "c@example.com" }, "no name: as before");
  assert.deepEqual(sessionOf({ ...base, user: { id: "u1", email: "c@example.com", user_metadata: { full_name: "  Chris   Smith ", avatar_url: "https://x", provider_id: "9" } } }).user, { id: "u1", email: "c@example.com", name: "Chris Smith" });
  assert.equal(sessionOf({ ...base, user: { id: "u1", user_metadata: { user_name: "chris-gh" } } }).user.name, "chris-gh", "the provider login when there is no name");
  assert.equal(sessionOf({ ...base, user: { id: "u1", user_metadata: { full_name: "x".repeat(200) } } }).user.name.length, 80);
});
