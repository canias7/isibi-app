// A SIGNED-OUT PAGE STAYS STILL (2026-12-10): gofarther.dev opened signed out reloaded itself about four times a second.
// GitHub automation's first load (ghaLoad) asked the Worker with no token, call() ended the session, and Auth.end()
// reloaded the page, which ran it again. Now that load waits for a sign-in, and Auth.end() never reloads a page that
// was opened signed out (it already shows the sign-in card), so no other caller can start the loop again.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const HERE = (p) => new URL("../" + p, import.meta.url);
const mem = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; };
function runAuth(stored) {
  let reloads = 0;
  const local = mem(stored ? { gf_session_v1: JSON.stringify(stored) } : {});
  const window = { addEventListener() {} };
  vm.runInContext(readFileSync(HERE("public/auth.js"), "utf8"), vm.createContext({ window, localStorage: local, sessionStorage: mem(), navigator: {}, location: { reload: () => { reloads++; } }, fetch: async () => new Response("{}", { status: 404 }) }));
  return { Auth: window.Auth, reloads: () => reloads };
}

test("a page opened signed out is never reloaded by Auth.end()", () => {
  const out = runAuth(null);
  out.Auth.end();
  assert.equal(out.reloads(), 0);
  assert.equal(out.Auth.justEnded(), false, "no \"Sign in again.\" for someone who was never signed in here");
});

test("a page opened signed in still goes back to sign-in once when its session ends", () => {
  const user = { id: "u1", email: "a@example.com" };
  const inn = runAuth({ access_token: "A1", refresh_token: "R1", expires_at: Date.now() + 3600e3, user, proof: "P1" });
  assert.equal(inn.Auth.isSignedIn(), true);
  inn.Auth.end(); inn.Auth.end();
  assert.equal(inn.reloads(), 1);
});

// (Since 2026-12-24 GitHub starts no work on a computer, so the page no longer asks for its events as it loads.)
test("nothing about GitHub automation is asked as the page loads: only from its settings, with GitHub connected", () => {
  const ui = readFileSync(HERE("public/coder.js"), "utf8");
  assert.doesNotMatch(ui, /ghaSyncEvents/);
  const calls = ui.split("\n").filter((l) => /\bghaLoad\(\)/.test(l) && !/function ghaLoad/.test(l));
  assert.deepEqual(calls.map((l) => /^      /.test(l) || /GHA\.rvAsked/.test(l)), calls.map(() => true));
  assert.match(ui, /if \(!\(S\.github && S\.github\.connected\)\) return;/);
});
