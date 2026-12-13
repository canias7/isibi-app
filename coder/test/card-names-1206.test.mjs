// Ask and Never cards name a tool the way its Tools page row does (live check, 2026-12-06: the card said rename_chat).
import { test } from "node:test";
import assert from "node:assert/strict";
import { TOOL_ROWS } from "../container/coder-toolchoices.mjs";
import { shownTool, toolChoiceAskWhy, toolChoiceDenied, askedWhy } from "../container/coder-perms.mjs";

const SNAKE = /\b[a-z]+(?:_[a-z]+)+\b/;
const BROWSER = new Set(["Browser", "Browser reading", "Browser plan", "Browser recording"]);

test("Rename chat's card says Rename chat", () => {
  assert.equal(shownTool("rename_chat"), "Rename chat");
  assert.equal(toolChoiceAskWhy("rename_chat"), "Your Permissions page says to ask before Coder uses Rename chat.");
  assert.equal("Use " + shownTool("rename_chat"), "Use Rename chat");
});

test("no card shows a snake_case internal name for any row tool", () => {
  for (const r of TOOL_ROWS) for (const t of r.rules) {
    if (!/^[A-Za-z_]\w*$/.test(t)) continue;
    const names = BROWSER.has(r.name) ? ["mcp__claude-in-chrome__" + t] : [t];
    for (const n of names) {
      for (const line of [shownTool(n), toolChoiceAskWhy(n), toolChoiceDenied(n), askedWhy(n)]) {
        assert.ok(!SNAKE.test(line), r.name + " / " + n + ": " + line);
      }
      if (BROWSER.has(r.name)) assert.ok(shownTool(n).startsWith(r.name + ": "), n);
      else if (t.includes("_")) assert.equal(shownTool(n), r.name, n);
    }
  }
});

test("tools with their own card wording keep it", () => {
  assert.equal(shownTool("Bash"), "Bash");
  assert.equal(shownTool("Edit"), "Edit");
  assert.equal(shownTool("Artifact"), "Pages");
  assert.equal(shownTool("mcp__claude-in-chrome__navigate"), "Browser: navigate");
  assert.equal(shownTool("mcp__claude-in-chrome__get_page_text"), "Browser reading: get page text");
});
