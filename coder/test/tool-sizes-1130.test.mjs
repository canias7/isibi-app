// TEMPORARY (the owner, 2026-11-30): the Tools page shows each tool's characters (instructions and input definition).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
test("TS-SIZE the sizes file is up to date and each Tools page row gets its size", async () => {
  const before = readFileSync(new URL("../container/coder-toolsizes.mjs", import.meta.url), "utf8");
  execFileSync(process.execPath, ["make-tool-sizes.mjs"], { cwd: new URL("..", import.meta.url) });
  assert.equal(readFileSync(new URL("../container/coder-toolsizes.mjs", import.meta.url), "utf8"), before, "run node make-tool-sizes.mjs");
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
