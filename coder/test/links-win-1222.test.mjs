// FC30 (2026-12-22): on Windows a link inside the folder that leads out of it was never seen by the shell's checks: they spell a
// path as Git Bash does, /d/proj/x, and Node looked that up as a folder called d. A pretend Windows disk here; the real one is the
// scenario "links" of code-ai-live.mjs on the Windows button.
import { test } from "node:test";
import assert from "node:assert/strict";
import { realPath, leadsTo, pathExists, isFolder, expandGlob } from "../container/coder-bashcheck.mjs";
import { bashDecision, readBlockWhy } from "../container/coder-perms.mjs";
import { commandAsk } from "../container/coder-agent.mjs";
import { toolFullPath } from "../container/coder-agent.mjs";
import { gitBashPath } from "../container/coder-winpath.mjs";
import { fileRuleHit } from "../container/coder-filerules.mjs";

/** `links`: { "D:\\proj\\jn": where it leads }; every other path in `there` is a file or folder. Names in any case, as Windows reads them. */
function disk(links, there = []) {
  const L = new Map(Object.entries(links).map(([k, v]) => [k.toLowerCase(), v])), T = new Set();
  for (const p of [...Object.keys(links), ...there]) { const s = p.split("\\"); for (let i = 1; i <= s.length; i++) T.add(s.slice(0, i).join("\\").toLowerCase()); }
  const asked = [], no = () => { throw Object.assign(new Error("ENOENT"), { code: "ENOENT" }); };
  const lstat = (p) => { asked.push(p); const k = p.toLowerCase(); if (L.has(k)) return { isSymbolicLink: () => true }; return T.has(k) ? { isSymbolicLink: () => false, isDirectory: () => !/\.\w+$/.test(k) } : no(); };
  const readlink = (p) => (L.has(p.toLowerCase()) ? L.get(p.toLowerCase()) : no());
  return { asked, real: (p) => realPath(p, { lstat, readlink, win: true }), o: { lstat, stat: lstat, win: true } };
}
const D = disk({ "D:\\proj\\jn": "D:\\out\\", "D:\\proj\\two": "D:\\proj\\jn", "D:\\proj\\rel": "..\\out", "D:\\proj\\root": "\\out", "D:\\proj\\c": "\\\\?\\C:\\other", "D:\\proj\\in": "D:\\proj\\src", "D:\\proj\\loop": "D:\\proj\\loop", "D:\\proj\\net": "\\\\srv\\share\\x", "D:\\proj\\netdev": "\\\\?\\UNC\\srv\\share\\y", "D:\\proj\\mnt": "\\\\?\\Volume{1a2b}\\", "D:\\proj\\prot": "D:\\proj\\.git" }, ["D:\\proj\\src\\a.txt", "D:\\proj\\.git\\hooks", "D:\\out\\secret.txt", "C:\\other"]);

test("LW1 realPath follows a Windows link in every spelling, and gives the place back in that spelling", () => {
  for (const [p, want] of [
    ["/d/proj/jn/w.txt", "/d/out/w.txt"], ["D:\\proj\\jn\\w.txt", "D:\\out\\w.txt"], ["D:/proj/jn/w.txt", "D:/out/w.txt"], ["d:/PROJ/JN/w.txt", "D:/out/w.txt"], ["/cygdrive/d/proj/jn/w.txt", "/d/out/w.txt"],
    ["/d/proj/two/w.txt", "/d/out/w.txt"], ["/d/proj/rel/w.txt", "/d/out/w.txt"], ["/d/proj/root/w.txt", "/d/out/w.txt"], ["/d/proj/c/new/w.txt", "/c/other/new/w.txt"], ["/d/proj/jn/../x", "/d/x"],
    ["/d/proj/in/a.txt", "/d/proj/src/a.txt"], ["/d/proj/loop/x", ""], ["/d/proj/net/f", "//srv/share/x/f"], ["/d/proj/netdev/f", "//srv/share/y/f"], ["/d/proj/mnt/f", "/d/proj/mnt/f"],
    ["/d/proj/src/a.txt", "/d/proj/src/a.txt"], ["D:\\proj\\src\\a.txt", "D:\\proj\\src\\a.txt"], ["/d/proj/not/there", "/d/proj/not/there"], ["/d", "/d"], ["D:\\", "D:\\"],
  ]) assert.equal(D.real(p), want, p);
  assert.ok(!D.asked.some((p) => /^\\\\/.test(p)), "another computer is never looked up");
});
test("LW2 leadsTo names a place under the chat's folder as the folder does, also when that folder is itself a link", () => {
  assert.equal(leadsTo("/d/proj/jn/w", ["D:\\proj"], D.real), "/d/out/w");
  assert.equal(leadsTo("/d/proj/in/a.txt", ["D:\\proj"], D.real), "/d/proj/src/a.txt");
  const E = disk({ "D:\\me": "E:\\real\\me", "E:\\real\\me\\jn": "E:\\out" }, ["E:\\real\\me\\src"]);
  assert.equal(leadsTo("/d/me/src/a", ["D:\\me"], E.real), "/d/me/src/a");
  assert.equal(leadsTo("D:\\me\\src\\a", ["D:\\me"], E.real), "D:\\me\\src\\a");
  assert.equal(leadsTo("/d/me/jn/a", ["D:\\me"], E.real), "/e/out/a");
  const b = (cmd) => bashDecision(cmd, { mode: "acceptEdits", cwd: "D:\\me", workdirs: ["D:\\me"], real: E.real, home: "C:\\Users\\a", platform: "win32" });
  assert.equal(b("touch src/n.txt").verdict, "allow", "a folder that is itself a link: nothing new is asked inside it");
  assert.equal(b("touch jn/n.txt").verdict, "ask");
});
test("LW3 a command through the link is held to the place it leads to", () => {
  const b = (cmd, rules = {}) => bashDecision(cmd, { mode: "acceptEdits", cwd: "D:\\proj", workdirs: ["D:\\proj"], real: D.real, home: "C:\\Users\\a", rules, platform: "win32" });
  for (const c of ["touch jn/w.txt", "echo hi > jn/w.txt", "touch /d/proj/jn/w.txt", "touch 'D:\\proj\\jn\\w.txt'", "touch D:/proj/jn/w.txt", "cp src/a.txt two/a.txt", "touch net/f", "touch loop/f"]) assert.equal(b(c).verdict, "ask", c);
  assert.match(b("touch jn/w.txt").why, /D:\\proj\\jn\\w\.txt.*D:\\out\\w\.txt/);
  for (const c of ["touch w.txt", "touch in/w.txt", "touch /d/proj/w.txt", "touch D:/proj/w.txt", "mkdir -p a/b"]) assert.equal(b(c).verdict, "allow", c);
  const deny = { deny: ["Read(//d/out/**)"], allow: [], ask: [] };
  assert.equal(b("cat jn/secret.txt", deny).verdict, "deny");
  assert.equal(b("cat src/a.txt", deny).verdict, "allow");
  for (const p of ["D:\\proj\\jn\\secret.txt", "/d/proj/jn/secret.txt", "D:/proj/jn/secret.txt"]) assert.ok(fileRuleHit(deny.deny, "Read", p, "deny", { root: "D:\\proj", cwd: "D:\\proj", home: "", real: D.real }), p);
});
test("LW4 a link to a protected file, or out of the folder, is named on the card", () => {
  const deps = { root: "D:\\proj", home: "C:\\Users\\a", where: (p) => (/^[A-Za-z]:/.test(p) ? p : "D:\\proj\\" + p.replaceAll("/", "\\")) };
  const a = commandAsk("echo x > prot/hooks/pre-commit", deps, "D:\\proj", { real: D.real, allowed: () => false });
  assert.ok(a && a.kind === "protected" && a.viaLink === true, JSON.stringify(a));
  const o = commandAsk("echo x > jn/w.txt", deps, "D:\\proj", { real: D.real, allowed: () => false });
  assert.ok(o && o.kind === "link" && /leads to/.test(o.paths[0]), JSON.stringify(o));
  assert.equal(commandAsk("echo x > in/w.txt", deps, "D:\\proj", { real: D.real, allowed: () => false }), null);
});
test("LW5 what is on the disk is looked up as Windows names it: exists, folder, wildcards, the read block", () => {
  assert.equal(pathExists("/d/out/secret.txt", D.o), true); assert.equal(pathExists("/d/out/no.txt", D.o), false);
  assert.equal(isFolder("/d/out", D.o), true); assert.equal(isFolder("/d/out/secret.txt", D.o), false); assert.equal(isFolder("/d/none", D.o), null);
  const seen = [];
  assert.deepEqual(expandGlob("/d/out/s*", { ...D.o, readdir: (p) => { seen.push(p); return ["secret.txt", "other"]; } }), ["/d/out/secret.txt"]);
  assert.deepEqual(seen, ["D:\\out"]);
  const rb = (c) => readBlockWhy(c, { cwd: "D:\\proj", workdirs: ["D:\\proj"], home: "C:\\Users\\a", real: D.real, exists: (p) => pathExists(p, D.o) });
  assert.notEqual(rb("cat /d/out/secret.txt"), ""); assert.notEqual(rb("cat jn"), ""); assert.equal(rb("cat src/a.txt"), "");
});
test("LW6 on a Mac and Linux /d/x stays a folder called d", () => {
  const asked = [];
  assert.equal(realPath("/d/x", { win: false, lstat: (p) => { asked.push(p); return { isSymbolicLink: () => false }; } }), "/d/x");
  assert.deepEqual(asked, ["/d", "/d/x"]);
  assert.equal(realPath("D:\\x", { win: false }), "");
});
test("LW7 a file tool opens a path as Git Bash prints it, /d/a/x, on Windows only", () => {
  assert.equal(gitBashPath("/d/a b/x.txt", true), "D:\\a b\\x.txt"); assert.equal(gitBashPath("/cygdrive/c/x", true), "C:\\x"); assert.equal(gitBashPath("/d", true), "D:\\");
  for (const p of ["/tmp/x", "/dd/x", "d/x", "D:\\x", "//srv/x", ""]) assert.equal(gitBashPath(p, true), p);
  assert.equal(gitBashPath("/d/x", false), "/d/x");
  assert.equal(toolFullPath({ root: "D:\\proj", where: (p) => p }, " /d/proj/x "), "D:\\proj\\x");
  assert.equal(toolFullPath({ root: "/work", where: (p) => p }, "/d/proj/x"), "/d/proj/x");
});
