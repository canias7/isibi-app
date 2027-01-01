// The connectors card in the chat has no white box, border or divider: it floated (2026-12-16) and is the gray card that asks since 2026-12-31.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const DARK = readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");
test("SGF1 no box of its own around the connectors to add, in light and dark", () => {
  assert.match(readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), /<div class="gf-askc cd-sg"><div class="gf-askc-h">/);
  assert.doesNotMatch(CSS + DARK, /\.cd-sg(-row|-more)? \{[^}]*(border|background)/);
});
