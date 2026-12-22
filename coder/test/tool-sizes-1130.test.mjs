// TEMPORARY (the owner, 2026-11-30): the Tools page shows each tool's characters (instructions and input definition).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
test("TS-SIZE the sizes file is up to date and each Tools page row gets its size", async () => {
  const before = readFileSync(new URL("../container/coder-toolsizes.mjs", import.meta.url), "utf8");
  // (The file is put back as it was, 2026-12-22: this left the new one behind, so an old sizes file failed once and passed on
  // the runner's second try, and nobody was told.)
  const file = new URL("../container/coder-toolsizes.mjs", import.meta.url);
  let made = "";
  try { execFileSync(process.execPath, ["make-tool-sizes.mjs"], { cwd: new URL("..", import.meta.url) }); made = readFileSync(file, "utf8"); } finally { if (made !== before) writeFileSync(file, before); }
  assert.equal(made, before, "run node make-tool-sizes.mjs");
  const R = await import("../src/coder-routes.mjs");
  const { SHOWN_TOOL_ROWS } = await import("../container/coder-toolchoices.mjs");
  const { TOOL_ROWS } = await import("../container/coder-toolchoices.mjs");
  // (Bash's row is set by its command rows since 2026-12-15, so it is hidden from the tool list; its size is still known.)
  const bash = R.rowSize(TOOL_ROWS.find((r) => r.id === "bash"));
  assert.equal(bash.tools.length, 1); assert.ok(bash.tools[0].instructions > 500 && bash.tools[0].input > 100);
  const tasks = R.rowSize(SHOWN_TOOL_ROWS.find((r) => r.id === "task-list"));
  assert.ok(tasks.tools.length >= 4, "per tool: " + tasks.tools.map((t) => t.name).join(","));
  assert.match(readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), /t\.size\.tools\.map/);
});
