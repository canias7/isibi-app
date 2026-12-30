// The sidebar works without GitHub (owner 2026-12-04: "why the left sidebar is greyed out" after Disconnect GitHub).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
test("SNG1 the sidebar, the chat list refresh and page links do not wait for GitHub", () => {
  assert.match(PAGE, /const ready = true;/);
  assert.match(PAGE, /if \(GLOOPY \|\| S\.refreshingProjects\) return false;/);
  assert.equal(/const ready = S\.github && S\.github\.connected;/.test(PAGE), false);
});
