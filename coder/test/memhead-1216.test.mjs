// The Memory page's title keeps its own width: a long reason beside Edit (a linked rule, an older desktop app) goes to the
// next line instead of squeezing the title into "Sha / red" (found live, 2026-12-16).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const DARK = readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");
test("MH1 the head wraps, the title doesn't shrink, the actions may", () => {
  assert.match(CSS, /\.cd-mem-head \{ display: flex; flex-wrap: wrap;/);
  assert.match(CSS, /\.cd-mem-head h2 \{ flex: 0 0 auto; max-width: 100%;/);
  assert.match(CSS, /\.cd-mem-acts \{ flex: 0 1 auto; min-width: 0; margin-left: auto;/);
  assert.ok(DARK.length > 0);
});
