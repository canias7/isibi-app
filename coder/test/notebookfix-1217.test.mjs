// NOTEBOOK_EDIT FIXES FROM THE LIVE TEST (2026-12-17): a missing notebook is told it does not exist (not "read it first"),
// and an insert into a notebook that was there is a change, not a new file, on the chat's files card and in Changes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const T = await import("../container/coder-tools.mjs");
const TOOLS = new URL("../container/coder-tools.mjs", import.meta.url).pathname;
function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), "coder-nb1217-")), seen = mkdtempSync(join(tmpdir(), "coder-nb1217-seen-"));
  const tool = (name, args) => String(spawnSync("node", ["--no-warnings", TOOLS, Buffer.from(JSON.stringify({ tool: name, args })).toString("base64")], { cwd: dir, encoding: "utf8", timeout: 20_000, env: { ...process.env, CODER_SEEN_DIR: seen } }).stdout || "");
  return { dir, tool };
}
const NB = () => JSON.stringify({ cells: [{ cell_type: "code", id: "c1", metadata: {}, source: "1", outputs: [], execution_count: null }], metadata: {}, nbformat: 4, nbformat_minor: 5 }, null, 1);
const changeOf = (out) => {
  assert.ok(out.startsWith(T.WRITE_MARK), out);
  return JSON.parse(out.slice(T.WRITE_MARK.length)).change;
};

test("1: a notebook that doesn't exist says so, before the read-first rule", () => {
  const { dir, tool } = sandbox();
  assert.equal(T.NB_MISSING, "Notebook file does not exist.");
  assert.equal(tool("notebook_edit", { notebook_path: join(dir, "missing.ipynb"), cell_id: "c1", new_source: "x" }), "error: " + T.NB_MISSING);
  // (The same in the check before the permission card.)
  assert.equal(tool("file_check", { tool: "notebook_edit", args: { notebook_path: join(dir, "missing.ipynb"), cell_id: "c1", new_source: "x" } }), "error: " + T.NB_MISSING);
});

test("1: the other checks keep their order and words", () => {
  const { dir, tool } = sandbox();
  const file = join(dir, "a.ipynb");
  writeFileSync(file, NB());
  // never read
  assert.equal(tool("notebook_edit", { notebook_path: file, cell_id: "c1", new_source: "2" }), "error: " + T.EDIT_NOT_READ);
  // not a notebook (its name is checked first, even for a missing file)
  assert.equal(tool("notebook_edit", { notebook_path: join(dir, "missing.txt"), cell_id: "c1", new_source: "x" }), "error: " + T.NB_NOT_NOTEBOOK);
  // insert with no cell type
  assert.equal(tool("notebook_edit", { notebook_path: join(dir, "missing.ipynb"), cell_id: "c1", new_source: "x", edit_mode: "insert" }), "error: " + T.NB_TYPE_NEEDED);
  // read, then a bad cell id
  tool("read", { path: "a.ipynb" });
  assert.equal(tool("notebook_edit", { notebook_path: file, cell_id: "nope", new_source: "2" }), "error: " + T.NB_NOT_FOUND("nope"));
  // invalid JSON, after it was read
  const bad = join(dir, "bad.ipynb");
  writeFileSync(bad, NB());
  tool("read", { path: "bad.ipynb" });
  writeFileSync(bad, "{ not json");
  assert.match(tool("notebook_edit", { notebook_path: bad, cell_id: "c1", new_source: "2" }), /^error: /);
});

test("2: an insert into a notebook that was there is a change, not a new file", () => {
  const { dir, tool } = sandbox();
  const file = join(dir, "nb.ipynb");
  writeFileSync(file, NB());
  tool("read", { path: "nb.ipynb" });
  const ins = changeOf(tool("notebook_edit", { notebook_path: file, cell_id: "c1", new_source: "print(2)", cell_type: "code", edit_mode: "insert", show_change: true }));
  assert.equal(ins.kind, "update");
  assert.equal(ins.add, 1);
  assert.equal(ins.del, 0);
  assert.ok(ins.lines.includes("+print(2)"), JSON.stringify(ins.lines));
  assert.equal(JSON.parse(readFileSync(file, "utf8")).cells.length, 2);
  // Replace and delete stay "update".
  assert.equal(changeOf(tool("notebook_edit", { notebook_path: file, cell_id: "c1", new_source: "3", show_change: true })).kind, "update");
  assert.equal(changeOf(tool("notebook_edit", { notebook_path: file, cell_id: "c1", new_source: "", edit_mode: "delete", show_change: true })).kind, "update");
});

test("2: the files card counts an 'update' as changed and only a 'create' as created", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const src = /function filesCardWords\(files\) \{[\s\S]*?\n  \}/.exec(js);
  assert.ok(src, "filesCardWords is there");
  const words = new Function("return " + src[0])();
  assert.equal(words([{ kind: "update" }]), "Changed 1 file");
  assert.equal(words([{ kind: "create" }]), "Created 1 file");
});
