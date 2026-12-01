// NOTHING ABOUT THE REFERENCE APP IN THE BROWSER'S FILES (owner, 2026-12-01; docs/owner-preferences.md "Nothing about
// Claude Code on the site"): every file under coder/public ships to the visitor, so none may name it, even in a comment,
// since anyone can View Source. Only the functional forms other tools need stay: CLAUDE.md, .claude/, CLAUDE_CODE_*,
// claude.ai addresses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../public/", import.meta.url));
const files = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? files(p) : [p];
});
const ALLOWED = /CLAUDE\.md|\.claude\b|CLAUDE_CODE_\w*|claude\.ai/g;

test("NV1: no file under coder/public names Claude or Anthropic, outside the functional names", () => {
  const text = files(ROOT).filter((p) => /\.(js|mjs|css|html|json|webmanifest|svg|txt)$/.test(p));
  assert.ok(text.length > 5, "the public files were found");
  const hits = [];
  for (const p of text) {
    readFileSync(p, "utf8").split("\n").forEach((line, i) => {
      if (/Claude|Anthropic|CLAUDE CODE|ANTHROPIC/.test(line.replace(ALLOWED, ""))) hits.push(p.slice(ROOT.length) + ":" + (i + 1) + ": " + line.trim().slice(0, 120));
    });
  }
  assert.deepEqual(hits, []);
});

test("NV2: the check itself catches a comment that names it", () => {
  assert.ok(/Claude|Anthropic/.test("/* like Claude Code's */".replace(ALLOWED, "")));
  assert.ok(!/Claude|Anthropic/.test("// see CLAUDE.md and .claude/skills".replace(ALLOWED, "")));
});
