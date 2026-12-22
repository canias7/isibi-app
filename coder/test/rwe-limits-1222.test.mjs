// READ, WRITE AND EDIT AT THEIR LIMITS: what the full pass of 2026-12-22 fixed, piece by piece (docs/tool-by-tool.md, sections 1 to
// 3). The tools themselves, through the real runner, are in files-rwe-scenarios.mjs (files-limits-1221.test.mjs runs them); here
// are the parts one computer can't show whole: Windows' own names, a computer without `diff`, each helper's own record.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as T from "../container/coder-tools.mjs";
import * as A from "../container/coder-agent.mjs";
import { winNameProblem } from "../container/coder-winpath.mjs";
import { seenDirFor, SEEN_AGENTS } from "../container/server.mjs";

const temp = (t) => { const d = mkdtempSync(join(tmpdir(), "rwe-")); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };

test("RWE1 inputs are checked like a strict schema: missing, of the wrong type, not the tool's own; other names, text numbers and empty optional ones are taken", () => {
  const f = T.rweSchemaProblem, P = (t, ...l) => "InputValidationError: " + t + " failed due to the following " + (l.length > 1 ? "issues" : "issue") + ":\n" + l.join("\n");
  assert.equal(f("read", {}), P("Read", "The required parameter `path` is missing"));
  assert.equal(f("read", { path: "a", offset: "abc" }), P("Read", "The parameter `offset` type is expected as `number` but provided as `string`"));
  assert.equal(f("read", { path: "a", offset: 1.5 }), P("Read", "The parameter `offset` type is expected as `int` but provided as `number`"));
  assert.equal(f("read", { path: "a", encoding: "utf8" }), P("Read", "An unexpected parameter `encoding` was provided"));
  assert.equal(f("write", { path: "a", content: { a: 1 } }), P("Write", "The parameter `content` type is expected as `string` but provided as `object`"));
  assert.equal(f("edit", { path: "a", old_string: 5, new_string: "b", replace_all: "maybe" }), P("Edit", "The parameter `old_string` type is expected as `string` but provided as `number`", "The parameter `replace_all` type is expected as `boolean` but provided as `string`"));
  for (const [t, a] of [["read", { file_path: "a", offset: "3", limit: null, allow_large: "true", description: "x" }], ["read", { path: "a", offset: "", limit: 0, pages: "1-3" }], ["write", { file_path: "a", file_text: "", description: "x" }], ["edit", { file_path: "a", old_str: "x", new_str: "", replace_all: "FALSE" }]]) assert.equal(f(t, a), "", t + JSON.stringify(a));
});

test("RWE2 an edit in a file with both line endings leaves every other line's own", () => {
  const go = (text, old, now, all = false) => {
    const body = text.replace(/\r\n/g, "\n"), at = [];
    for (let i = body.indexOf(old); i >= 0; i = all ? body.indexOf(old, i + old.length) : -1) at.push(i);
    return T.mixedEdit(text, body, at, old.length, now);
  };
  assert.equal(go("a\r\nb\nc\r\nd\n", "b", "B"), "a\r\nB\nc\r\nd\n");
  assert.equal(go("a\r\nb\nc\r\nd\n", "a\nb\n", "a\nx\nb\n"), "a\r\nx\r\nb\nc\r\nd\n", "a line put in takes the ending before it");
  assert.equal(go("a\r\nb\nc\r\nd\n", "b\nc\n", ""), "a\r\nd\n");
  assert.equal(go("x\r\nx\nx\r\n", "x\n", "y\n", true), "y\r\ny\ny\r\n");
});

test("RWE3 a change's lines on a computer without `diff`: every hunk's rows and numbers fit both texts", () => {
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  for (let k = 0; k < 400; k++) {
    const a = Array.from({ length: rnd(30) }, () => "l" + rnd(6)), b = a.flatMap((x) => { const r = rnd(8); return r === 0 ? [] : r === 1 ? [x, "n" + rnd(3)] : r === 2 ? ["c" + rnd(3)] : [x]; });
    const was = a.join("\n") + (a.length && rnd(3) ? "\n" : ""), now = b.join("\n") + (b.length && rnd(3) ? "\n" : "");
    const rows = T.plainDiff(was, now);
    if (was === now) { assert.deepEqual(rows, []); continue; }
    // (Applied to the old text, the rows give the new one.)
    const src = was.split("\n"); if (src.at(-1) === "") src.pop();
    const out = []; let at = 0, need = null, seen = null, cut = false, wasCut = !!was && !was.endsWith("\n");
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@$/.exec(r);
      if (m) {
        if (need) assert.deepEqual(seen, need);
        const o = m[2] === undefined ? 1 : +m[2], n = m[4] === undefined ? 1 : +m[4], from = o ? +m[1] - 1 : +m[1];
        while (at < from) out.push(src[at++]);
        assert.equal(out.length, n ? +m[3] - 1 : +m[3], rows.join("\n"));
        need = [o, n]; seen = [0, 0]; continue;
      }
      if (r[0] === "\\") { if (rows[i - 1][0] !== "-") cut = true; continue; }
      if (r[0] !== "+") { assert.equal(r.slice(1), src[at++]); seen[0]++; }
      if (r[0] !== "-") { out.push(r.slice(1)); seen[1]++; }
    }
    assert.deepEqual(seen, need);
    if (at < src.length) { while (at < src.length) out.push(src[at++]); cut = wasCut; }
    assert.equal(out.join("\n") + (out.length && !cut ? "\n" : ""), now, JSON.stringify([was, now, rows]));
  }
  assert.deepEqual(T.plainDiff("a\nb", "a\nc"), ["@@ -1,2 +1,2 @@", " a", "-b", "\\ No newline at end of file", "+c", "\\ No newline at end of file"]);
});

test("RWE4 names Windows reads as something else: a colon always, a device's name and an ending dot or space only to write", () => {
  for (const p of ["C:\\w\\notes.txt:x", ".npmrc::$DATA", "./a:b.txt", "\\\\srv\\share\\x.txt:s"]) assert.match(winNameProblem(p), /has a colon/, p);
  for (const p of ["C:\\w\\NUL", "con.txt", "sub/COM1.log", "LPT9", "aux/x.txt"]) { assert.match(winNameProblem(p, true), /keeps for a device/, p); assert.equal(winNameProblem(p), "", p); }
  for (const p of ["C:\\w\\a.txt.", "dir./x.txt", "a "]) assert.match(winNameProblem(p, true), /ends in a dot or a space/, p);
  for (const p of ["C:\\w\\a.txt", "..\\b.txt", "./c.txt", "console.txt", "com10.txt", "null", "\\\\?\\C:\\w\\a.txt", "\\\\srv\\share\\x.txt", ".env"]) assert.equal(winNameProblem(p, true), "", p);
});

test("RWE5 the check of a settings file edit knows Windows' paths too", () => {
  for (const p of ["/w/.coder/settings.json", "C:\\w\\.coder\\settings.local.json", ".coder/settings.json"]) assert.equal(T.settingsFile(p), true, p);
  for (const p of ["C:\\w\\my.coder\\settings.json", "/w/settings.json"]) assert.equal(T.settingsFile(p), false, p);
});

test("RWE6 each helper has its own record of what was read: a new one empty, a fork a copy of its parent's, a helper's helper its own", async (t) => {
  const top = temp(t);
  writeFileSync(join(top, "index.json"), "[1]"); writeFileSync(join(top, "lines-ab12.txt"), "x");
  const a = await seenDirFor(top, "a1");
  assert.equal(a, join(top, "agents", "a1")); assert.deepEqual(readdirSync(a), []);
  const f = await seenDirFor(top, "f1", true);
  assert.equal(readFileSync(join(f, "index.json"), "utf8"), "[1]"); assert.ok(existsSync(join(f, "lines-ab12.txt")));
  writeFileSync(join(a, "index.json"), "[2]");
  assert.equal(readFileSync(join(await seenDirFor(top, "f2", "a1"), "index.json"), "utf8"), "[2]", "a helper's fork copies that helper's");
  assert.equal(readFileSync(join(await seenDirFor(top, "a1", true), "index.json"), "utf8"), "[2]", "continued: as it was");
  assert.equal(await seenDirFor(top, "../x"), top, "a name that is no plain id");
  for (let i = 0; i < SEEN_AGENTS + 5; i++) await seenDirFor(top, "n" + i);
  assert.ok(readdirSync(join(top, "agents")).length <= SEEN_AGENTS + 1);

  const got = [], run = (o) => { got.push(o); return { code: 0, output: "" }; };
  const up = A.subExec([], { exec: run }, null, "", { id: "up", fork: false }), fork = A.subExec([], up, null, "", { id: "kid", fork: true });
  await up.exec({ tool: true, command: "x" }); await fork.exec({ tool: true, command: "x" }); await up.exec({ command: "ls" });
  assert.deepEqual(got.map((o) => [o.seenAs, o.seenFork]), [["up", undefined], ["kid", "up"], [undefined, undefined]]);
});

test("RWE7 a long refusal keeps its end", () => {
  assert.ok(T.errorLine(new Error("a/long/folder/name.txt " + T.notTextRefused("not_utf8"))).endsWith("delete it first, then write it."));
});
