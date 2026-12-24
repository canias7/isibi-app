// THE GITHUB TOOLS' ROWS AND THEIR NAMES ON THE CARDS (2026-12-11). The tools themselves are the cloud chats' alone since 2026-12-24:
// gh-cloud-1224.test.mjs and gh-cloud-tools-1224.test.mjs; that no chat on a computer has them: local-folders-only-1224.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as A from "../container/coder-agent.mjs";
import { GITHUB_ROWS, applyToolChoices } from "../container/coder-toolchoices.mjs";
import { GITHUB_CONNECTOR_TOOLS, githubMcpName, shownTool, toolChoiceAskWhy, toolChoiceDenied } from "../container/coder-perms.mjs";

test("GH4 the page's settings: the Pull row asks by default; Never refuses", () => {
  const row = GITHUB_ROWS.find((r) => r.id === "github:pull");
  assert.ok(row); assert.equal(row.def, "ask"); assert.deepEqual([...row.rules], ["pull"]);
  for (const id of ["github:push_branch", "github:pull_request"]) assert.equal(GITHUB_ROWS.find((r) => r.id === id).def, "ask", id);
  assert.ok(applyToolChoices({ allow: [] }, { "github:pull": "deny" }).toolChoices.deny.includes("pull"));
  assert.match(readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), /pull: 'Pull from GitHub' \}/);
  assert.ok(A.NO_REPO_OFF.includes("pull") && A.NOT_FROM_GITHUB.includes("pull"));
  assert.ok(GITHUB_CONNECTOR_TOOLS.includes("pull")); assert.equal(githubMcpName("pull"), "mcp__github__pull");
});

test("GH6 ask cards name the GitHub tools as the Connectors page does, never mcp__github__…", () => {
  for (const [n, w] of [["push_branch", "Push branch"], ["pull_request", "Create pull request"], ["pull", "Pull from GitHub"]]) {
    assert.equal(shownTool("mcp__github__" + n), w);
    assert.equal(toolChoiceAskWhy("mcp__github__" + n), "Your Connectors page (GitHub) says to ask before Coder uses " + w + ".");
    assert.doesNotMatch(toolChoiceDenied("mcp__github__" + n), /mcp__/);
  }
  assert.equal(GITHUB_ROWS.find((r) => r.id === "github:pull").name, "Pull from GitHub");
  assert.equal(toolChoiceAskWhy("Bash"), "Your Permissions page says to ask before Coder uses Bash.");
});
