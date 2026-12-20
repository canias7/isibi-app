// VOICE MODE, SAYING DEVELOPER WORDS RIGHT (2026-12-18, owner-approved): the rule for codes, ids and version numbers in the
// instructions, and xAI's `replace` map (spoken substitutions; the Transcript keeps the written words) on session.update.
// No network, no paid call.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const L = require("../voice-logic.js");

test("VSAY-1 the instructions: codes and versions character by character, ordinary numbers natural, never code read out", () => {
  assert.match(L.INSTRUCTIONS, /character by character/);
  assert.match(L.INSTRUCTIONS, /P R four-two-one/);
  assert.match(L.INSTRUCTIONS, /error five-oh-three/);
  // (2026-12-20: shortened; one example of each kind is enough.)
  assert.match(L.INSTRUCTIONS, /keep ordinary numbers natural/);
  assert.match(L.INSTRUCTIONS, /Never read code out loud/);
  assert.match(L.instructionsFor({ target: { chat: "c1", title: "T" } }), /five-oh-three/, "every connection's instructions have it");
});

test("VSAY-2 the replace map goes with session.update, one small table, as the owner listed it", () => {
  const u = L.sessionUpdate({ voice: "eve" });
  assert.deepEqual(u.session.replace, { ...L.SAY_AS });
  assert.equal(Object.isFrozen(L.SAY_AS), true);
  const want = { npm: "N P M", JSON: "jay-son", SQL: "sequel", CLI: "C L I", API: "A P I", UI: "U I", URL: "U R L", PR: "P R", README: "read me", ".md": "dot M D", ".js": "dot J S", ".ts": "dot T S", ".py": "dot P Y", CSS: "C S S", HTML: "H T M L", GitHub: "git hub", macOS: "mac O S", localhost: "local host", stdout: "standard out", sudo: "sue-doo", regex: "reg-ex", async: "a-sync" };
  for (const [k, v] of Object.entries(want)) assert.equal(L.SAY_AS[k], v, k);
  for (const k of ["git", "repo", "env", "Coder", "Go Farther"]) assert.equal(L.SAY_AS[k], k, k + " is said as written");
  // (xAI matches keys case-insensitively: two keys differing only in case would clash.)
  const lower = Object.keys(L.SAY_AS).map((k) => k.toLowerCase());
  assert.equal(new Set(lower).size, lower.length);
  for (const v of Object.values(L.SAY_AS)) assert.doesNotMatch(v, /Claude|Anthropic/);
  // (A switch keeps the map: it sends only instructions and keyterms, and xAI keeps the rest of the session.)
  assert.equal("replace" in L.switchUpdate({}).session, false);
});
