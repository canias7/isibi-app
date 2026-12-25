// The Suggested connectors card floats in the chat: no white box, border or divider (owner, 2026-12-16:
// "INSTEAD OF WHITE CARD THERE PLS JUST FLOATING").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const DARK = readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");
test("SGF1 no box around Suggested connectors, in light and dark", () => {
  const rule = CSS.match(/#gfApp \.cd-sg \{[^}]*\}/)[0];
  assert.doesNotMatch(rule, /border|background/);
  assert.match(CSS, /#gfApp \.cd-sg-row \{[^}]*padding: 6px 0;/);
  assert.doesNotMatch(CSS.match(/#gfApp \.cd-sg-more \{[^}]*\}/)[0], /border-top: 1px/);
  assert.doesNotMatch(CSS + DARK, /#gfApp \.cd-sg \{ background: #262626/);
});
