// ONE ADDRESS, ONE OWNER (2026-12-25): "Continue in cloud" and Mate's "Done, I did it" once shared /projects/<id>/handoff after a merge, and
// the first in the file took both. A chat's card answers may be claimed by nothing above them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
test("no route for a chat stands before the cards' answers under one of their names", () => {
  const s = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8"), at = s.indexOf('return goOn(gloopyCard(g, action));'); assert.ok(at > 0);
  for (const a of ["approve", "signin", "handoff", "card", "key"]) assert.doesNotMatch(s.slice(0, at), new RegExp('^\\s*if \\(action === "' + a + '"\\) return', "m"), a);
});
