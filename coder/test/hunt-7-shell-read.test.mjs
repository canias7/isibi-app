// How Coder reads a shell command before it runs: here-documents, comments, `case` and process substitution are read as bash
// reads them. One that can't be read is refused in Auto, so an everyday commit message with an apostrophe never ran.
// (Text only: nothing here is run.)
import { test } from "node:test";
import assert from "node:assert/strict";
const { parseShell } = await import("../container/coder-shell.mjs");
const { dangerousRm } = await import("../container/coder-bashcheck.mjs");
const progs = (c) => { const r = parseShell(c); assert.equal(r.ok, true, c); return r.commands.map((x) => x.words.map((w) => w.text).join(" ")); };

test("a here-document inside $( … ) may hold any quotes and brackets", () => {
  for (const c of [
    "git commit -m \"$(cat <<'EOF'\nFix the login (it didn't work :)\n\nDon't sign out.\nEOF\n)\"",
    "x=$(cat <<EOF\nit's \" here ) (\nEOF\n); echo $x",
    "x=$(cat <<-'E' | sort\n\tit's\n\tE\n)",
    "x=$(cat <<A <<B\n'\nA\n\"\nB\n)",
  ]) assert.equal(parseShell(c).ok, true, c);
  assert.ok(progs("git commit -m \"$(cat <<'EOF'\ndon't\nEOF\n)\" && rm q").includes("rm q"), "what follows is still read");
  assert.ok(progs("(cat <<'E'\nit's )\nE\nrm q)").includes("rm q"));
});

test("an unquoted here-document's text is text; its $( … ) and `…` are commands", () => {
  assert.ok(progs("cat > a.txt <<EOF\nit's $(date), isn't it\nEOF\nrm q").includes("date"));
  assert.ok(progs("cat <<EOF\n${x:-$(rm q)} \\$(rm no)\nEOF").includes("rm q"));
  assert.ok(!progs("cat <<EOF\n\\$(rm no)\nEOF").includes("rm no"));
  assert.ok(progs("cat <<EOF\n$(rm \\\n q)\nEOF").some((x) => /^rm\s+q$/.test(x)), "one written over two lines");
  assert.equal(parseShell("cat <<EOF\n$(rm\nEOF").ok, false, "one never closed is not readable");
});

test("comments, case, and process substitution", () => {
  for (const c of ["ls;# it's fine", "echo $(pwd # it's here\n)", "while read -r f; do echo \"$f\"; done < <(ls)", "make > >(tee log) 2>&1", "echo \"$(case $x in a) echo hi;; esac)\" b"]) assert.equal(parseShell(c).ok, true, c);
  assert.ok(progs("while read f; do echo $f; done < <(rm q)").includes("rm q"));
  assert.ok(progs("x=$(case $x in a) echo hi;; b|c) rm q;; esac); rm z").includes("rm z"));
  assert.ok(progs("cat <(ls)#x; rm q").includes("rm q"), "a # that is part of a word is no comment");
});

test("nothing is hidden by these: a removal of the home folder is still seen", () => {
  for (const c of ["x=$(cat <<'E'\nit's\nE\n); rm -rf ~", "cat <<EOF\n$(rm -rf ~)\nEOF", "true < <(rm -rf ~)", "echo $(echo ${x:-<<'E'}\n); rm -rf ~; echo $(\nE}\n)"]) assert.ok(dangerousRm(c, { cwd: "/w", home: "/home/me" }), c);
});

test("a hard one is read quickly", () => {
  for (const c of ["\"$( (( ".repeat(1200), "$(cat <<A\n".repeat(900), "((".repeat(4000)]) { const t = Date.now(); parseShell(c); assert.ok(Date.now() - t < 3000, c.slice(0, 12)); }
});

test("xargs: the program it runs is found behind every way to write its options", () => {
  for (const c of ["xargs -i rm {}", "xargs -l rm", "xargs --replace rm {}", "xargs -0I {} rm {}", "xargs -0 -n 1 rm", "xargs -rI{} rm {}", "xargs -- rm", "xargs -d '\\n' rm", "xargs -P4 -n2 rm", "xargs --process-slot-var S rm"]) assert.ok(progs("find . | " + c).some((x) => /^rm\b/.test(x)), c);
});
