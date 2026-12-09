// NOTHING A USER SEES MENTIONS CLAUDE CODE, CLAUDE OR ANTHROPIC (owner, 2026-11-30: "if we are going to make a
// business we can't do that"). Comments may still compare to Claude Code; string literals the page shows may not.
// Technical names users type or that must stay compatible are allowed: .claude/, CLAUDE.md, CLAUDE_CODE_*,
// claude-in-chrome, mcp__claude..., the official plugin marketplace's Git address (anthropics/claude-plugins-official, 2026-12-09:
// the Plugins page adds it, and a marketplace is added by its real address), and identifiers such as claudeDir / claudeDownload (not string text).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const ALLOW = /\banthropics\/claude-plugins-official\b|\.coder\b|CLAUDE\.(?:local\.)?md|CLAUDE_[A-Z_]+|claude-in-chrome|mcp__claude[\w-]*|claudeDir|claudeDownload|claudeMdExcludes/g;
const BAD = /claude|anthropic/i;

/** The string and template literals of a script, comments left out. */
function literals(src) {
  const out = []; let i = 0, line = 1, prev = "";
  const n = src.length;
  const regexOk = () => prev === "" || /[(,=:[!&|?{};+\-*%<>~^]$/.test(prev) || /^(return|typeof|case|in|of|delete|void|throw|new|else|do|yield|await)$/.test(prev);
  while (i < n) {
    const c = src[i];
    if (c === "\n") { line++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === "/" && src[i + 1] === "/") { while (i < n && src[i] !== "\n") i++; continue; }
    if (c === "/" && src[i + 1] === "*") { const e = src.indexOf("*/", i + 2); const end = e < 0 ? n : e + 2; line += (src.slice(i, end).match(/\n/g) || []).length; i = end; continue; }
    if (c === '"' || c === "'" || c === "`") {
      const start = line; let j = i + 1, s = "";
      while (j < n && src[j] !== c) { if (src[j] === "\\") { s += src[j] + src[j + 1]; j += 2; continue; } if (src[j] === "\n") line++; s += src[j]; j++; }
      out.push({ line: start, text: s }); i = j + 1; prev = "str"; continue;
    }
    if (c === "/" && regexOk()) { let j = i + 1, cls = false; while (j < n && src[j] !== "\n") { if (src[j] === "\\") { j += 2; continue; } if (src[j] === "[") cls = true; else if (src[j] === "]") cls = false; else if (src[j] === "/" && !cls) break; j++; } i = j + 1; while (/[a-z]/.test(src[i] || "")) i++; prev = "re"; continue; }
    if (/[\w$]/.test(c)) { let j = i; while (j < n && /[\w$.]/.test(src[j])) j++; prev = src.slice(i, j); i = j; continue; }
    prev = c; i++;
  }
  return out;
}
const hits = (items) => items.filter((it) => BAD.test(it.text.replace(ALLOW, ""))).map((it) => it.line + ": " + it.text.slice(0, 160));

test("NC1: no string in the page's scripts mentions Claude or Anthropic", () => {
  const dir = path.join(ROOT, "public");
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".js"))) {
    assert.deepEqual(hits(literals(fs.readFileSync(path.join(dir, f), "utf8"))), [], f);
  }
});

test("NC2: no page HTML (docs page included) mentions Claude or Anthropic outside its comments", () => {
  const dir = path.join(ROOT, "public");
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".html"))) {
    const src = fs.readFileSync(path.join(dir, f), "utf8").replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ""));
    const lines = src.split("\n").map((text, k) => ({ line: k + 1, text }));
    assert.deepEqual(hits(lines), [], f);
  }
});

test("NC3: the main texts the machine and Worker show say Coder, not Claude", async () => {
  const { pkillRefusal } = await import("../container/coder-checks.mjs");
  assert.doesNotMatch(pkillRefusal(42), BAD);
  assert.match(pkillRefusal(42), /matches Coder's own process \(PID 42\)/);
  const { TOOL_ROWS, GITHUB_ROWS } = await import("../container/coder-toolchoices.mjs");
  for (const r of [...TOOL_ROWS, ...GITHUB_ROWS]) for (const k of ["line", "tip", "note", "never"]) if (typeof r[k] === "string") assert.doesNotMatch(r[k], BAD, r.id + "." + k);
  const { TRUST_WARNING } = await import("../src/coder-marketplace.mjs");
  assert.doesNotMatch(TRUST_WARNING, BAD);
  const { neverKeyWhy } = await import("../container/coder-secrets.mjs");
  assert.doesNotMatch(neverKeyWhy("pypi.org"), BAD);
  // Card, note and refusal texts in the machine's sources.
  const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
  const agent = read("container/coder-agent.mjs"), server = read("container/server.mjs");
  for (const s of ["as Claude Code asks for such", "like Claude Code's auto-compact)", "error: like Claude Code", "Writes to Claude Code settings"]) assert.ok(!agent.includes(s), s);
  for (const s of ["like Claude Code, a change", "Claude Code treats such a link"]) assert.ok(!server.includes(s), s);
  assert.ok(!read("src/coder-routes.mjs").includes("(like Claude Code's auto-compact). The chat"));
  assert.ok(!read("src/coder-plugins.mjs").includes("turned Claude-drafted"));
});
