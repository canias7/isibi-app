// NOTEBOOK EDITS AND THE LOCKED READ ROW (2026-12-09): the owner's decisions after the NotebookEdit review.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const P = await import("../container/coder-perms.mjs");
const C = await import("../container/coder-toolchoices.mjs");
const AG = await import("../container/coder-agents.mjs");

const TOOLS = new URL("../container/coder-tools.mjs", import.meta.url).pathname;
function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), "coder-nb1209-")), seen = mkdtempSync(join(tmpdir(), "coder-nb1209-seen-"));
  const tool = (name, args) => String(spawnSync("node", ["--no-warnings", TOOLS, Buffer.from(JSON.stringify({ tool: name, args })).toString("base64")], { cwd: dir, encoding: "utf8", timeout: 20_000, env: { ...process.env, CODER_SEEN_DIR: seen } }).stdout || "");
  return { dir, tool };
}

test("A: the Tools page's Read row is locked at Always allow; an old saved Ask or Never is ignored and can't be set", () => {
  const row = C.TOOL_ROWS.find((r) => r.id === "read");
  assert.equal(row.fixed, "allow");
  assert.equal(row.def, "allow");
  assert.ok(C.SHOWN_TOOL_ROWS.some((r) => r.id === "read"), "still shown on the page, locked");
  assert.equal(C.cleanToolChoices({ read: "deny" }).read, "allow");
  assert.equal(C.cleanToolChoices({ read: "ask" }).read, "allow");
  assert.equal(C.changeToolChoice({}, "read", "deny").error, "Read is always allowed.");
  assert.equal(C.changeToolChoice({}, "read", "ask").error, "Read is always allowed.");
  // An old stored Never no longer becomes a deny rule on Read.
  const r = C.applyToolChoices({ allow: [], ask: [], deny: [] }, { read: "deny" });
  assert.ok(!r.deny.includes("Read"));
  assert.ok(r.allow.includes("Read"));
  // A typed per-file deny still refuses that file.
  const rules = C.applyToolChoices({ allow: [], ask: [], deny: ["Read(.env)"] }, { read: "allow" }, { starting: true });
  assert.equal(P.fileToolDecision("read", "/work/shop/.env", { rules, root: "/work/shop", cwd: "/work/shop" }).verdict, "deny");
  assert.notEqual(P.fileToolDecision("read", "/work/shop/a.js", { rules, root: "/work/shop", cwd: "/work/shop" }).verdict, "deny");
});

test("A: the page draws the Read row locked, with no choice to make", () => {
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  // (The Permissions page, 2026-12-15: the locked look is lockedHTML, used for a fixed row.)
  assert.match(js, /t\.fixed \? lockedHTML\(t\.name, t\.fixed\)/);
  assert.match(js, /const lockedHTML = \(name, v\) => '<span class="cd-tl-pick cd-tl-locked/);
  assert.match(readFileSync(new URL("../public/coder.css", import.meta.url), "utf8"), /\.cd-tl-locked/);
  const tip = C.TOOL_ROWS.find((r) => r.id === "read").tip;
  assert.doesNotMatch(tip, /Claude|Anthropic/);
});

test("B: a typed Read(x.ipynb) deny rule also refuses notebook_edit (stricter on purpose)", () => {
  const o = { rules: { deny: ["Read(secret.ipynb)"] }, root: "/work/shop", cwd: "/work/shop" };
  const d = P.fileToolDecision("notebook_edit", "/work/shop/secret.ipynb", o);
  assert.equal(d.verdict, "deny");
  assert.match(d.why, /covered by a Read deny rule .* cannot be edited\./);
  assert.notEqual(P.fileToolDecision("notebook_edit", "/work/shop/other.ipynb", o).verdict, "deny");
});

test("B: notebook_edit refuses a notebook that was not read first", () => {
  const { dir, tool } = sandbox();
  const file = join(dir, "a.ipynb");
  writeFileSync(file, JSON.stringify({ cells: [{ cell_type: "code", id: "c1", metadata: {}, source: "1", outputs: [], execution_count: null }], metadata: {}, nbformat: 4, nbformat_minor: 5 }));
  assert.equal(tool("notebook_edit", { notebook_path: file, cell_id: "c1", new_source: "2" }), "error: File has not been read yet. Read it first before writing to it.");
  assert.match(readFileSync(file, "utf8"), /"source":"1"/);
});

test("C: a cell with attachments can't become a code cell; a type change keeps the notebook valid", () => {
  const { dir, tool } = sandbox();
  const file = join(dir, "b.ipynb");
  const nb = { cells: [
    { cell_type: "markdown", id: "pic1", metadata: {}, source: "![x](attachment:x.png)", attachments: { "x.png": { "image/png": "AAAA" } } },
    { cell_type: "markdown", id: "txt1", metadata: {}, source: "hello" },
    { cell_type: "code", id: "code1", metadata: {}, source: "1", outputs: [{ output_type: "stream", name: "stdout", text: "1" }], execution_count: 2 },
  ], metadata: {}, nbformat: 4, nbformat_minor: 5 };
  writeFileSync(file, JSON.stringify(nb, null, 1));
  tool("read", { path: "b.ipynb" });
  const before = readFileSync(file, "utf8");
  const out = tool("notebook_edit", { notebook_path: file, cell_id: "pic1", new_source: "print(1)", cell_type: "code" });
  assert.equal(out, "error: Cannot change a markdown cell with attachments into a code cell. Code cells cannot have attachments. Remove the attachments first, or insert a new code cell instead.");
  assert.doesNotMatch(out, /Claude|Anthropic/);
  assert.equal(readFileSync(file, "utf8"), before);
  // Markdown with no attachments → code: gets outputs and a run number.
  assert.match(tool("notebook_edit", { notebook_path: file, cell_id: "txt1", new_source: "x = 1", cell_type: "code" }), /^Updated cell txt1/);
  let now = JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual(now.cells[1].outputs, []);
  assert.equal(now.cells[1].execution_count, null);
  // Code → markdown: its outputs and run number go.
  assert.match(tool("notebook_edit", { notebook_path: file, cell_id: "code1", new_source: "notes", cell_type: "markdown" }), /^Updated cell code1/);
  now = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(now.cells[2].cell_type, "markdown");
  assert.ok(!("outputs" in now.cells[2]) && !("execution_count" in now.cells[2]));
  // Markdown with attachments staying markdown: fine.
  assert.match(tool("notebook_edit", { notebook_path: file, cell_id: "pic1", new_source: "new text" }), /^Updated cell pic1/);
});

test("D: a rule on NotebookEdit's notebook_path never matches and is warned about; use Edit(path)", () => {
  for (const r of ["NotebookEdit(notebook_path:*)", "NotebookEdit(notebook_path:/x/a.ipynb)"]) {
    assert.equal(P.ruleProblem(r), "", r);
    assert.equal(P.ruleKept(r), true, r);
    const w = P.ruleWarning("deny", r);
    assert.equal(w.warning, 'Permission deny rule "' + r + '" targets notebook_path as a raw string and will not match — use Edit(…) to match notebook paths.');
    assert.equal(w.notice, "Deny rule " + r + " never matches · use Edit(…)");
    assert.match(P.ruleWarning("ask", r).warning, /^Permission ask rule/);
  }
  // It refuses nothing (never matches), as Claude Code ignores it.
  assert.notEqual(P.fileToolDecision("notebook_edit", "/work/shop/a.ipynb", { rules: { deny: ["NotebookEdit(notebook_path:*)"] }, root: "/work/shop", cwd: "/work/shop" }).verdict, "deny");
  // Its other inputs still work: NotebookEdit(edit_mode:delete).
  assert.equal(P.ruleKept("NotebookEdit(edit_mode:delete)"), false);
  assert.equal(P.fileToolDecision("notebook_edit", "/work/shop/a.ipynb", { rules: { deny: ["NotebookEdit(edit_mode:delete)"] }, root: "/work/shop", cwd: "/work/shop", input: { edit_mode: "delete" } }).verdict, "deny");
});

test("E: read-only helpers (Explore, Plan, coder-guide) don't get notebook_edit; background helpers do", () => {
  for (const t of ["Explore", "Plan", "coder-guide"]) {
    for (const n of ["notebook_edit", "edit", "write"]) assert.ok(!AG.AGENT_TYPES[t].tools.includes(n), t + " has " + n);
  }
  assert.ok(AG.SUBAGENT_BACKGROUND.includes("notebook_edit"));
});
