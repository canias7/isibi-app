// Writes public/coder-hidekeys.js: the page's copy of the key hider (container/coder-hidekeys.mjs), so a feedback report's keys
// are hidden before it leaves the page. Run after changing coder-hidekeys.mjs, coder-checks.mjs KEYISH or coder-secretscan.mjs:
//   node make-hidekeys.mjs            (from coder/; --check only says whether the file is up to date)
import { readFileSync, writeFileSync } from "node:fs";
import { keyHider, KEY_RULES, HIDDEN_KEY } from "./container/coder-hidekeys.mjs";

const OUT = new URL("public/coder-hidekeys.js", import.meta.url);
const text = "// Made by make-hidekeys.mjs: don't edit. Hides anything shaped like a key in a text: CoderKeys.hide(text) gives { text, count }.\n(function () {\n  'use strict';\n  window.CoderKeys = { hide: (" + keyHider.toString() + ")(" + JSON.stringify(KEY_RULES) + ", " + JSON.stringify(HIDDEN_KEY) + ") };\n})();\n";
if (process.argv.includes("--check")) {
  let now = ""; try { now = readFileSync(OUT, "utf8"); } catch { /* not made yet */ }
  if (now !== text) { console.error("public/coder-hidekeys.js is out of date: run node make-hidekeys.mjs"); process.exit(1); }
} else writeFileSync(OUT, text);
