// NOTEBOOK_EDIT'S INPUTS: a cell_id that is not text, or an input it does not have, is refused, not dropped without a word.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const T = await import("../container/coder-tools.mjs");
const TOOLS = fileURLToPath(new URL("../container/coder-tools.mjs", import.meta.url));

test("a number for cell_id, or an unknown input, is refused; null, \"\" and the tool's other names are taken", () => {
  const ok = { notebook_path: "/p/a.ipynb", new_source: "x", cell_type: "code", edit_mode: "insert" };
  assert.match(T.notebookInputProblem({ ...ok, cell_id: 1 }), /^InputValidationError: NotebookEdit failed[\s\S]*cell_id/);
  assert.match(T.notebookInputProblem({ ...ok, cell_id: "a", cell: 2 }), /^InputValidationError: NotebookEdit failed[\s\S]*unexpected parameter `cell`/);
  for (const more of [{}, { cell_id: null }, { cell_id: "" }, { cell_id: "cell-1" }, { description: "x" }, { show_change: true, facts: true }]) assert.equal(T.notebookInputProblem({ ...ok, ...more }), "", JSON.stringify(more));
});

test("an insert after cell 1, the number: nothing is written; and a write to the folder itself names it", () => {
  const dir = mkdtempSync(join(tmpdir(), "hunt6-nb-"));
  try {
    const run = (tool, args) => { const r = spawnSync(process.execPath, [TOOLS, Buffer.from(JSON.stringify({ tool, args })).toString("base64")], { cwd: dir, encoding: "utf8", env: { ...process.env, CODER_LOCAL: "1" } }); return r.stdout; };
    const text = JSON.stringify({ cells: [{ cell_type: "code", id: "aa", source: "a", metadata: {}, outputs: [], execution_count: 1 }], metadata: {}, nbformat: 4, nbformat_minor: 5 });
    writeFileSync(join(dir, "n.ipynb"), text);
    assert.match(run("notebook_edit", { notebook_path: "n.ipynb", cell_id: 0, new_source: "b", cell_type: "code", edit_mode: "insert" }), /^error: InputValidationError/);
    assert.equal(readFileSync(join(dir, "n.ipynb"), "utf8"), text);
    assert.match(run("write", { path: ".", content: "x" }), /^error: \S*hunt6-nb-\S* is a directory, not a file/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
