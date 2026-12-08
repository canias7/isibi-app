// GREP, 2026-12-09 (the owner approved, to match Claude Code's changelog): a zero -C/context keeps -A/-B; the `type`
// description without "include"; -o with an empty match at the end of a file with no last newline and with multiline line
// numbers; a single-file grep/egrep/fgrep/rg in bash counts as reading the file for edit's read-first check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const S = await import("../container/coder-search.mjs");
const { viewedFile } = await import("../container/coder-compact.mjs");
const T = await import("../container/coder-tools.mjs");
const TOOLS = join(import.meta.dirname, "../container/coder-tools.mjs");

const insideOf = (root) => async (p) => ({ abs: p, rel: p === root ? "" : p.slice(root.length + 1) });
const grep = (root, args) => S.grepTool(args, { base: root, inside: insideOf(root) });
const text = async (root, args) => { const r = await grep(root, args); return typeof r === "string" ? r : r.text; };
const proj = () => realpathSync(mkdtempSync(join(tmpdir(), "grep1209-")));

test("the type description no longer names an include parameter", () => {
  assert.equal(S.searchToolDef("grep").function.parameters.properties.type.description, "File type to search (rg --type). Common types: js, py, rust, go, java, etc.");
  assert.doesNotMatch(JSON.stringify(S.searchToolDef("grep")), /include/);
});

test("a zero -C or context does not drop -A and -B", async () => {
  const d = proj();
  writeFileSync(join(d, "a.txt"), "one\ntwo\nHIT\nfour\nfive\n");
  for (const zero of [{ "-C": 0 }, { context: 0 }]) {
    const out = await text(d, { pattern: "HIT", path: "a.txt", output_mode: "content", ...zero, "-A": 1, "-B": 1 });
    assert.match(out, /two/, JSON.stringify(zero));
    assert.match(out, /four/, JSON.stringify(zero));
    assert.doesNotMatch(out, /one|five/);
  }
  // A -C above 0 still wins over -A/-B.
  const c = await text(d, { pattern: "HIT", path: "a.txt", output_mode: "content", "-C": 2, "-A": 0 });
  assert.match(c, /one/); assert.match(c, /five/);
});

test("-o finds a match at the end of a file with no last newline", async () => {
  const d = proj();
  writeFileSync(join(d, "a.txt"), "x\nend");
  const out = await text(d, { pattern: "end$", path: "a.txt", output_mode: "content", "-o": true });
  assert.match(out, /2:end/);
  const empty = await text(d, { pattern: "$", path: "a.txt", output_mode: "content", "-o": true });
  assert.notEqual(empty, "No matches found", "an empty match at the end is still found");
});

test("-o with multiline numbers each match by its own line, with no empty lines added", async () => {
  const d = proj();
  writeFileSync(join(d, "a.txt"), "aaa\nfoo\nbar\nzzz\nfoo\nbar\n");
  const out = await text(d, { pattern: "foo\\nbar", path: "a.txt", output_mode: "content", "-o": true, multiline: true });
  assert.match(out, /2:foo/); assert.match(out, /5:foo/);
  assert.doesNotMatch(out, /\n\n/, out);
});

test("a single-file grep, egrep, fgrep or rg names that file; anything else names none", () => {
  for (const [c, f] of [["grep login app.js", "app.js"], ["egrep -n 'a+' app.js", "app.js"], ["fgrep -i x app.js", "app.js"], ["rg foo app.js", "app.js"], ["grep -A 3 foo app.js", "app.js"], ["grep -e foo app.js", "app.js"], ["grep --regexp=foo app.js", "app.js"], ["grep -efoo app.js", "app.js"]]) assert.equal(viewedFile(c), f, c);
  for (const c of ["grep foo a.js b.js", "grep foo", "grep foo a.js | tee b", "grep foo a.js > out", "grep -e foo a.js b.js", "cat a | grep x"]) assert.equal(viewedFile(c), "", c);
});

test("after the app follows a grep-viewed file, edit no longer says it was not read", () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "grep1209-e-")));
  const seen = mkdtempSync(join(tmpdir(), "grep1209-seen-"));
  const tool = (name, args) => String(spawnSync("node", ["--no-warnings", TOOLS, Buffer.from(JSON.stringify({ tool: name, args })).toString("base64")], { cwd: dir, encoding: "utf8", env: { ...process.env, CODER_SEEN_DIR: seen } }).stdout || "");
  writeFileSync(join(dir, "app.js"), "function login() {}\n");
  assert.equal(tool("file_check", { tool: "edit", args: { path: "app.js", old_string: "login", new_string: "signIn" } }), "error: " + T.EDIT_NOT_READ);
  const f = viewedFile("grep login app.js");
  assert.equal(f, "app.js");
  assert.equal(tool("seen", { path: f }), "followed");
  assert.equal(tool("file_check", { tool: "edit", args: { path: "app.js", old_string: "login", new_string: "signIn" } }), "ok");
});
