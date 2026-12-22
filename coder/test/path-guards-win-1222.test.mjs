// CHECKS THAT KNOW A PATH BY ITS SPELLING, IN A WINDOWS CHAT (2026-12-22, FC33 to FC39 of docs/tool-by-tool.md): each took only a path
// that starts with "/", so in a Windows chat (D:\proj, C:\Users\me) it passed a drive path by. Pure checks, run anywhere; the real thing
// is the scenarios "hook-scripts" and "path-guards" of code-ai-live.mjs on the Windows and Mac buttons.
import test from "node:test";
import assert from "node:assert/strict";
import { hookScriptPaths, hookPath, givenPathKept } from "../container/coder-hooks.mjs";
import { bashDecision, ifRuleMatches, outsideWriteOf, psRemovals, psPlanFile } from "../container/coder-perms.mjs";
import { commandAsk, psPaths, outsideWork } from "../container/coder-agent.mjs";
import { keyFolderInCommand } from "../container/coder-toolchoices.mjs";
import { projectRel, mdExcluded, importTarget } from "../container/server.mjs";

const W = { root: "D:\\a\\proj", home: "C:\\Users\\me" }, M = { root: "/a/proj", home: "/Users/me" };
const hook = (command, more = {}) => ({ type: "command", event: "PreToolUse", command, ...more });

test("FC33 a hook's script is known in every spelling on Windows, and as before on a Mac", () => {
  const at = (c, more, o = W) => hookScriptPaths([hook(c, more)], o);
  for (const c of ["node hooks/a.mjs", "node \"$CLAUDE_PROJECT_DIR/hooks/a.mjs\"", "node ${CLAUDE_PROJECT_DIR}/hooks/a.mjs", "node \"${CODER_PROJECT_DIR}\"/hooks/a.mjs", "node \"D:\\a\\proj\\hooks\\a.mjs\"", "node D:/a/proj/hooks/a.mjs", "node /d/a/proj/hooks/a.mjs", "node /cygdrive/d/a/proj/hooks/a.mjs", "node \"hooks\\a.mjs\"", "node ./x/../hooks/a.mjs"]) assert.ok(at(c).includes("/d/a/proj/hooks/a.mjs"), c + ": " + at(c));
  assert.ok(at("& \"$env:CLAUDE_PROJECT_DIR\\hooks\\a.ps1\"", { shell: "powershell" }).includes("/d/a/proj/hooks/a.ps1"));
  assert.ok(at("& D:\\a\\proj\\hooks\\a.ps1", { shell: "powershell" }).includes("/d/a/proj/hooks/a.ps1"));
  assert.ok(at("node", { args: ["D:\\a\\proj\\hooks\\a.mjs"] }).includes("/d/a/proj/hooks/a.mjs"));
  assert.ok(at("node", { args: ["${CLAUDE_PROJECT_DIR}\\hooks\\a.mjs"] }).includes("/d/a/proj/hooks/a.mjs"));
  assert.ok(at("${CLAUDE_PLUGIN_ROOT}/x.sh", { pluginRoot: "C:\\pl" }).includes("/c/pl/x.sh"));
  assert.ok(at("~/x.sh").includes("/c/Users/me/x.sh"));
  assert.deepEqual(at("node \"$CLAUDE_PROJECT_DIR/hooks/a.mjs\" ~/b.sh", {}, M), ["/a/proj/hooks/a.mjs", "/Users/me/b.sh"]);
  assert.deepEqual(at("& \"$env:CLAUDE_PROJECT_DIR/hooks/a.ps1\"", { shell: "powershell" }, M), ["/a/proj/hooks/a.ps1"]);
  assert.deepEqual(at("curl https://x/y", {}, W), []);
});
test("FC34 a hook is told a Windows file's full path, and its `if` on a path matches there", () => {
  const o = { cwd: W.root, home: W.home };
  for (const p of ["src/a.txt", "src\\a.txt", "D:\\a\\proj\\src\\a.txt", "D:/a/proj/src/a.txt", "/d/a/proj/src/a.txt", " ./x/../src/a.txt "]) assert.equal(hookPath(p, o), "D:\\a\\proj\\src\\a.txt", p);
  assert.equal(hookPath("~/a", o), "C:\\Users\\me\\a");
  assert.equal(hookPath("", o), "D:\\a\\proj");
  assert.equal(hookPath("src/a.txt", { cwd: M.root, home: M.home }), "/a/proj/src/a.txt");
  // (A hook's own new path is a place on the disk; the same file keeps the spelling asked for.)
  assert.equal(givenPathKept("write", { path: "D:\\a\\proj\\src\\a.txt" }, { path: "src/a.txt" }, o).path, "src/a.txt");
  assert.equal(givenPathKept("write", { path: "other.txt" }, { path: "src/a.txt" }, o).path, "D:\\a\\proj\\other.txt");
  const hit = (rule, file_path) => ifRuleMatches(rule, "Write", { file_path }, { cwd: W.root, root: W.root, home: W.home });
  for (const p of ["D:\\a\\proj\\src\\a.txt", "D:/a/proj/src/a.txt", "/d/a/proj/src/a.txt", "d:\\A\\PROJ\\SRC\\a.txt"]) assert.ok(hit("Write(src/**)", p), p);
  assert.ok(hit("Write(*.txt)", "D:\\a\\proj\\src\\a.txt"));
  assert.ok(hit("Write(~/keep/**)", "C:\\Users\\me\\keep\\a"));
  assert.ok(!hit("Write(src/**)", "D:\\a\\proj\\lib\\a.txt"));
  assert.ok(!hit("Write(src/**)", "D:\\a\\other\\src\\a.txt"));
});
test("FC35 ~ and $HOME in a command are the Windows home folder: outside writes ask, and its start-up files are protected", () => {
  for (const c of ["touch ~/x", "cp a ~/x", "echo x > ~/x", "cp a \"$HOME/x\""]) assert.ok(outsideWriteOf(c, { rules: {}, cwd: W.root, workdirs: [W.root], home: W.home, real: (p) => p }), c);
  assert.equal(outsideWriteOf("touch ~/x", { rules: {}, cwd: "C:\\Users\\me", workdirs: ["C:\\Users\\me"], home: W.home, real: (p) => p }), null, "a chat in the home folder itself");
  const ask = commandAsk("cp a ~/.zshrc", { root: W.root, home: W.home, where: (p) => p }, W.root, { real: (p) => p });
  assert.equal(ask && ask.kind, "protected");
  assert.match(ask.why, /C:\\Users\\me\\\.zshrc/);
  assert.ok(psPlanFile("~/.coder/plans/p.md", { planFile: "C:\\Users\\me\\.coder\\plans\\p.md", cwd: W.root, home: W.home }));
  // (The chat's own memory folder is read without asking there, as on a Mac; another folder beside it asks, and no write is let in.)
  const manual = (cmd) => bashDecision(cmd, { mode: "default", rules: {}, cwd: W.root, workdirs: [W.root], home: W.home, real: (p) => p, memoryDir: "C:\\Users\\me\\.coder\\projects\\p\\memory" }).verdict;
  assert.deepEqual(["cat ~/.coder/projects/p/memory/MEMORY.md", "cat ~/.coder/projects/q/memory/MEMORY.md", "echo x > ~/.coder/projects/p/memory/a.md"].map(manual), ["allow", "ask", "ask"]);
  assert.ok(!psPlanFile("~/.coder/plans/q.md", { planFile: "C:\\Users\\me\\.coder\\plans\\p.md", cwd: W.root, home: W.home }));
});
test("FC36 a command that names a key folder by the home folder's own path", () => {
  for (const c of ["cat /c/Users/me/.ssh/id", "cat 'C:\\Users\\me\\.ssh\\id'", "cat C:\\\\Users\\\\me\\\\.ssh\\\\id", "cat C:/Users/me/.ssh/id", "cat c:/users/ME/.SSH/id", "Get-Content C:\\Users\\me\\.ssh\\id", "type %USERPROFILE%\\.ssh\\id", "cat \"$HOME\"/.ssh/id"]) assert.equal(keyFolderInCommand(c, W.home), "~/.ssh", c);
  for (const c of ["cat /c/Users/other/x", "cat D:/a/proj/.sshx", "cat C:/Users/me/ssh"]) assert.equal(keyFolderInCommand(c, W.home), "", c);
  assert.equal(keyFolderInCommand("cat /Users/me/.ssh/id", M.home), "~/.ssh");
});
test("FC37 a Windows file is named from the project in any spelling, for its folder's instructions and the security rules", () => {
  for (const p of ["src/a.md", "src\\a.md", "D:\\a\\proj\\src\\a.md", "D:/a/proj/src/a.md", "/d/a/proj/src/a.md", "d:\\A\\proj\\src\\a.md"]) assert.equal(projectRel(W.root, p), "src/a.md", p);
  for (const p of ["D:\\a\\project2\\a", "C:\\x", "/d/a", "../x", "D:\\a\\proj"]) assert.equal(projectRel(W.root, p), "", p);
  assert.equal(projectRel(M.root, "/a/proj/src/a.md"), "src/a.md");
  assert.equal(projectRel(M.root, "/a/proj2/a"), "");
  assert.ok(mdExcluded(["D:/a/proj/sub/**"], W.root, "sub/CODER.md"));
  assert.ok(mdExcluded(["D:\\a\\proj\\sub\\**"], W.root, "sub/CODER.md"));
  assert.ok(!mdExcluded(["C:/other/**"], W.root, "sub/CODER.md"));
  assert.equal(importTarget(W.root, "CODER.md", "D:/a/proj/docs/x.md"), "docs/x.md");
  assert.equal(importTarget(W.root, "CODER.md", "C:/other/x.md"), "");
  assert.equal(outsideWork({ root: W.root }, "C:\\Users\\me\\.coder\\plans\\p.md"), true);
  assert.equal(outsideWork({ root: W.root }, "D:/a/proj/x"), false);
});
test("FC39 PowerShell's Remove-Item on the home folder, the chat's folder or one above it, on Windows", () => {
  const { full } = psPaths({ base: W.root, home: W.home, workdirs: [W.root] });
  const got = (c) => psRemovals(null, [c], { pathAbs: full, cwd: W.root, home: W.home });
  for (const c of ["Remove-Item -Recurse ~", "Remove-Item -Recurse $HOME", "Remove-Item -Recurse C:\\Users\\me", "Remove-Item -Recurse c:/users/ME/", "rm -r $env:USERPROFILE"]) assert.ok(got(c).deny, c);
  for (const c of ["Remove-Item -Recurse .", "Remove-Item -Recurse ..", "Remove-Item -Recurse D:\\a\\proj", "Remove-Item -Recurse d:/A/PROJ"]) assert.ok(got(c).ask || got(c).deny, c);
  for (const c of ["Remove-Item -Recurse node_modules", "Remove-Item -Recurse D:\\a\\proj\\dist", "Remove-Item ~\\x.txt"]) assert.deepEqual(got(c), { deny: "", ask: "" }, c);
});
