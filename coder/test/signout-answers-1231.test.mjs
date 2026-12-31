// SIGNING OUT TAKES WHAT PAGES KEPT OF THE PERSON'S CONNECTORS (2026-12-31): a page keeps their connectors' answers in this browser, to show them
// at once the next time (public/page-view.js, mcpKeep). With Sign out they go, as the words left in the boxes do; anything else stays.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const read = (p) => readFileSync(new URL("../public/" + p, import.meta.url), "utf8");
/** A browser's storage: its keys are its own, its methods are not among them. */
const storage = (init = {}) => Object.assign(Object.create({ getItem(k) { return Object.hasOwn(this, k) ? this[k] : null; }, setItem(k, v) { this[k] = String(v); }, removeItem(k) { delete this[k]; } }), init);

test("Sign out takes the connectors' answers kept for pages, and nothing else of the browser's", async () => {
  const key = /return ('gfMcp:' \+ [^;]+);/.exec(read("page-view.js")); assert.ok(key, "what page-view.js calls them");
  const user = { id: "u1", email: "a@example.com" }, answer = "gfMcp:Abcdefghijklmnopqrstuv:a1b2c3d4e5f6a7b8c9d0e1f2:1x2y3z:40";
  const localStorage = storage({ gf_session_v1: JSON.stringify({ access_token: "A1", refresh_token: "R1", expires_at: Date.now() + 3600e3, user, proof: "P1" }), [answer]: JSON.stringify({ q: "q", v: { mail: "words" }, at: 1 }), gf_theme: "dark", gf_mate_volume: "60" });
  const window = { addEventListener() {} };
  vm.runInContext(read("auth.js"), vm.createContext({ window, localStorage, sessionStorage: storage(), navigator: {}, location: { reload() {} }, fetch: async () => new Response('{"ok":true,"revoked":true}', { headers: { "content-type": "application/json" } }), Response, URL, URLSearchParams, Date, JSON, Object, setTimeout, clearTimeout, AbortSignal, console, crypto, TextEncoder, btoa, atob }));
  assert.equal(window.Auth.isSignedIn(), true); assert.ok(localStorage.getItem(answer));
  assert.equal(await window.Auth.signOut(), true);
  assert.deepEqual(Object.keys(localStorage).sort(), ["gf_mate_volume", "gf_theme"]);
});
