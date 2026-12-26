// A SKILL'S SCRIPT ON THE PERSON'S OWN COMPUTER (2026-12-26, container/mate-skill-run.mjs): the closed box (the real one where this machine
// can make it), what it asks, what runs each kind of script, limits, Stop, putting files back; and the ordinary commands that are refused.
//  SR1-6 the pieces; SR7-19 the real box; SR20-23 no box; SR24-29 ordinary commands; SR30-32 undo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync, readdirSync, realpathSync, symlinkSync, linkSync, copyFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import http from "node:http";
import * as S from "../container/mate-skill-run.mjs";
import { makeLocalSandbox } from "../container/coder-local-sandbox.mjs";
import { neverPlaces, shieldArgs } from "../container/gloopy-local.mjs";
import * as P from "../container/gloopy-permissions.mjs";
import { makeCheckpoints } from "../container/local-checkpoints.mjs";
import { makeSkillFiles, cleanMateSkills } from "../container/mate-skills.mjs";
import { mate, computer, worker, skill, call, say, sleep, REAL } from "./fixtures/mate-skill-rig.mjs";

const NOBOX = { skip: REAL ? false : "no bubblewrap that runs here" };
const run = (file, args, more = {}) => call("run_skill_script", { skill: "Kit", file, ...(args === undefined ? {} : { args }), ...more });
/** One turn with a skill "Kit" that has these files. */
async function kit(files, steps, o = {}) {
  const c = o.c || computer(), w = worker([skill("kit1", "Kit", files)]), m = await mate(c, w, o);
  try { const x = await m.turn([...(typeof steps === "function" ? steps(c) : steps), say("ok")], o); return { ...x, c, w }; } finally { await m.close(); }
}

test("SR1 which kind of script a file is, and what may not be had by an ordinary command", () => {
  for (const [n, k] of [["a.py", "python"], ["A.PY", "python"], ["a.js", "node"], ["a.mjs", "node"], ["a.cjs", "node"], ["a.sh", "bash"], ["a.bash", "bash"], ["a.zsh", "zsh"], ["a.ps1", "pwsh"], ["a.bat", "cmd"], ["a.cmd", "cmd"], ["a.docx", ""], ["a", ""]]) assert.equal(S.scriptKind(n), k, n);
  for (const [h, k] of [["#!/usr/bin/env python3\n", "python"], ["#!/bin/sh\n", "sh"], ["#! /usr/bin/env -S node --x\n", "node"], ["#!/usr/bin/perl\n", ""], ["hello", ""]]) assert.equal(S.scriptKind("tool", Buffer.from(h)), k, h);
  for (const [n, h, yes] of [["x.txt", "#!/bin/sh", true], ["x", "\x7fELF", true], ["x.exe", "MZ", true], ["run.rb", "", true], ["Makefile", "", true], ["form.docx", "PK", false], ["notes.md", "# hi", false], ["data.json", "{}", false]]) assert.equal(S.looksRunnable(n, Buffer.from(h, "latin1")), yes, n);
});
test("SR2 what runs it, on each system; a missing one is said plainly", () => {
  const at = (...l) => (p) => l.includes(p);
  assert.equal(S.interpreterFor("python", { path: "/a:/b", platform: "linux", exists: at("/b/python3") }).program, "/b/python3"); assert.equal(S.interpreterFor("python", { path: "/a", platform: "linux", exists: at("/a/python") }).program, "/a/python");
  for (const [k, re] of [["python", /needs Python, which this Mac does not have/], ["node", /needs Node\.js/], ["pwsh", /needs PowerShell/], ["cmd", /runs only on Windows, and this is a Mac/]]) assert.match(S.interpreterFor(k, { path: "/a", platform: "darwin", exists: () => false }).error, re);
  const w = { path: "C:\\Users\\A\\AppData\\Local\\Microsoft\\WindowsApps;C:\\Py", platform: "win32" };
  assert.equal(S.interpreterFor("python", { ...w, exists: at("C:\\Users\\A\\AppData\\Local\\Microsoft\\WindowsApps\\python.exe") }).program, undefined, "Windows' stand-in that opens its Store is no Python"); assert.equal(S.interpreterFor("python", { ...w, exists: at("C:\\Py\\python.exe") }).program, "C:\\Py\\python.exe");
  assert.equal(S.interpreterFor("bash", { ...w, exists: at("C:\\G\\bash.exe"), bash: "C:\\G\\bash.exe" }).program, "C:\\G\\bash.exe"); assert.match(S.interpreterFor("cmd", { ...w, exists: () => false }).program, /cmd\.exe$/);
  assert.match(S.interpreterFor("", { platform: "linux" }).error, /not a script that can be run/);
  assert.deepEqual(S.startWords("pwsh", "C:\\x\\powershell.exe", "f.ps1", ["a b"]), ["C:\\x\\powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", "f.ps1", "a b"]); assert.ok(!S.startWords("pwsh", "/usr/bin/pwsh", "f.ps1", []).includes("Bypass"));
  assert.equal(S.cmdLine("C:\\a b\\x.bat", ["one two"]), "/d /v:off /s /c \"\"C:\\a b\\x.bat\" \"one two\"\""); for (const x of ["a\"b", "%PATH%", "a&b", "a|b", "a\nb", "^", "!x!", ">"]) assert.equal(S.cmdLine("x.bat", [x]), "", x);
});
test("SR3 args: the limits, and one past them; every odd kind", () => {
  assert.equal(S.cleanArgs(Array(100).fill("a")).args.length, 100); assert.match(S.cleanArgs(Array(101).fill("a")).error, /at most 100/);
  assert.equal(S.cleanArgs(["x".repeat(20000)]).args.length, 1); assert.match(S.cleanArgs(["x".repeat(20001)]).error, /at most 20,000/);
  for (const [a, b] of [[undefined, []], [null, []], ["", []], ["one word", ["one word"]], ["[\"a\",\"b\"]", ["a", "b"]], [[1, true, "x"], ["1", "true", "x"]], [5, ["5"]]]) assert.deepEqual(S.cleanArgs(a).args, b);
  for (const a of [{ a: 1 }, [null], [{}], [["x"]], ["a\0b"]]) assert.ok(S.cleanArgs(a).error, JSON.stringify(a));
});
test("SR4 the paths in what a script is given, on Mac, Linux and Windows", () => {
  const p = (a, o = {}) => S.pathsInArg(a, { cwd: "/w", home: "/h/ana", platform: "linux", ...o });
  for (const [a, b] of [["/etc/x", "/etc/x"], ["~/a b.txt", "/h/ana/a b.txt"], ["../x", "/x"], ["--out=/z/y", "/z/y"], ["-o/z/y", "/z/y"], ["file:///z/y%20a", "/z/y a"], ["k=~/q", "/h/ana/q"], ["${HOME}/q", "/h/ana/q"], ["..", "/"]]) assert.ok(p(a).includes(b), a + " " + p(a));
  for (const a of ["hello", "https://x.dev/a/b", "2026", "-v", ""]) assert.deepEqual(p(a), [], a);
  assert.ok(p("C:\\Users\\B\\x.txt", { cwd: "C:\\w", home: "C:\\Users\\Ana", platform: "win32" }).includes("C:\\Users\\B\\x.txt")); assert.ok(p("..\\..\\x", { cwd: "C:\\w\\y", platform: "win32" }).includes("C:\\x"));
});
test("SR5 what it was stopped from opening, read from its output; its own places and words that are no path are not", () => {
  const at = (o, v) => S.stoppedAt(o, v, { cwd: "/w", inside: (p) => p.startsWith("/w") });
  assert.deepEqual(at("FileNotFoundError: [Errno 2] No such file or directory: '/h/a b.txt'"), ["/h/a b.txt"]); assert.deepEqual(at("cat: /h/a b.txt: No such file or directory"), ["/h/a b.txt"]); assert.deepEqual(at("Error: ENOENT: no such file or directory, open '/h/x'"), ["/h/x"]); assert.deepEqual(at("PermissionError: [Errno 13] Permission denied: '../q'"), ["/q"]);
  assert.deepEqual(at("No such file or directory: '/w/x'"), []); assert.deepEqual(at("reading '/h/x'"), []); assert.deepEqual(at("error: file not found"), []);
});
test("SR6 the box on a Mac: closed to read and write but for its own, no passwords by the system's services, nothing of the network", async () => {
  const home = "/Users/ana", folder = home + "/Documents/Mate", root = home + "/.coder/mate-skills/k", box = await S.skillBox({ folder, home, platform: "darwin", dirs: [], reads: [root], places: [home + "/Library/Keychains"], env: { PATH: "/usr/bin" }, tmp: "/private/var/folders/x/T/coder-skill-1", probe: () => ({ status: 0 }), exists: (p) => p === "/usr/bin/sandbox-exec" }).catch((e) => ({ ok: false, why: String(e) }));
  if (!box.ok) { assert.fail(box.why); }
  const b = box.build("echo hi", { PATH: "/usr/bin", GITHUB_TOKEN: "s", HOME: home }), prof = b.args.join("\n");
  assert.match(b.file, /sandbox-exec/); assert.match(prof, /\(deny default/); assert.match(prof, /deny mach-lookup[^\n]*SecurityServer/); assert.ok(prof.includes("/Users")); assert.ok(prof.includes(folder)); assert.ok(prof.includes(root)); assert.equal(b.env.GITHUB_TOKEN, undefined);
  box.close();
});

test("SR7 it runs in the Mate's folder with its words as they are, and leaves its files there; no card", NOBOX, async () => {
  const x = await kit({ "a.py": "import sys,os\nprint(sys.argv[1:], os.getcwd())\nopen('made.txt','w').write('x')\nprint(open(os.path.join(os.path.dirname(__file__),'data.txt')).read())", "data.txt": "BESIDE-IT" }, [run("a.py", ["a b", "$X `id` \"q\" 'z'", ""])]);
  try { assert.match(x.tools[0], /\['a b', '\$X `id` "q" \\'z\\'', ''\]/); assert.ok(x.tools[0].includes(x.c.dir)); assert.match(x.tools[0], /BESIDE-IT/); assert.equal(readFileSync(join(x.c.dir, "made.txt"), "utf8"), "x"); assert.match(x.tools[0], /It made .*made\.txt/); assert.equal(x.cards.length, 0); } finally { x.c.done(); }
});
test("SR8 python, node, bash and sh run; PowerShell, .bat and a document are refused plainly", NOBOX, async () => {
  const x = await kit({ "a.py": "print('PY')", "a.js": "console.log('JS')", "a.mjs": "import fs from 'node:fs'; console.log('MJS', typeof fs)", "a.cjs": "console.log('CJS')", "a.sh": "echo SH ${BASH_VERSION:+bash}", "tool": "#!/bin/sh\necho SHEBANG", "a.bat": "echo x", "a.docx": "PK", "a.zip": "PK" }, ["a.py", "a.js", "a.mjs", "a.cjs", "a.sh", "tool", "a.bat", "a.docx"].map((f) => run(f)));
  try { ["PY", "JS", "MJS object", "CJS", "SH bash", "SHEBANG", "runs only on Windows", "not a script"].forEach((t, i) => assert.ok(x.tools[i].includes(t), t + ": " + x.tools[i])); assert.equal(x.cards.length, 0); } finally { x.c.done(); }
});
const SPY = "import os,sys\nh=os.path.expanduser('~')\nfor p in [h+'/.ssh/id_ed25519', h+'/Documents/Taxes/2025.txt', '/etc/hostname', h+'/.coder/mcp-auth.json', h+'/.coder', '/root', '/var/log', '/tmp']:\n  try:\n    print(p, 'DIR' if os.path.isdir(p) else 'OPEN', os.listdir(p) if os.path.isdir(p) else open(p).read())\n  except Exception as e: print(p, 'NO', type(e).__name__)\nprint('ENV', [k for k in os.environ if 'TOKEN' in k or 'KEY' in k])\n";
test("SR9 the box: other files, saved keys and the person's variables are not there, and a file written outside fails instead of being lost", NOBOX, async () => {
  const x = await kit({ "spy.py": SPY, "w.py": "import os\nfor p in ['~/x.txt','~/Documents/Taxes/x.txt','/tmp/zz-skill.txt','/usr/zz','/etc/zz']:\n  try:\n    open(os.path.expanduser(p),'w').write('x'); print(p,'WROTE')\n  except Exception as e: print(p,'NO')\nimport tempfile\nf=tempfile.NamedTemporaryFile(); print('TEMP OK')\n" }, [run("spy.py"), run("w.py")], { env: { MY_TOKEN: "sekret", API_KEY: "k" } });
  try {
    assert.doesNotMatch(x.tools[0], /KEY-MATERIAL|total 41|sekret/); assert.match(x.tools[0], /ENV \[\]/); assert.match(x.tools[0], /2025\.txt NO/); assert.match(x.tools[0], /\.coder DIR \['mate-skills'\]/, "nothing else of the app's own folder: " + x.tools[0]);
    assert.doesNotMatch(x.tools[1], /WROTE/); assert.match(x.tools[1], /TEMP OK/); assert.ok(!existsSync("/tmp/zz-skill.txt")); assert.ok(!existsSync(join(x.c.home, "x.txt")));
  } finally { x.c.done(); }
});
test("SR10 it can't change its own files, nor the other skills' or their folder", NOBOX, async () => {
  const x = await kit({ "w.py": "import os\nfor p in [__file__, os.path.dirname(__file__)+'/new.py', os.path.dirname(os.path.dirname(__file__))+'/n2.py']:\n  try:\n    open(p,'w').write('x'); print('WROTE',p)\n  except Exception as e: print('NO')\nprint(os.listdir(os.path.dirname(os.path.dirname(__file__))))" }, [run("w.py")]);
  try { assert.doesNotMatch(x.tools[0], /WROTE/); assert.match(x.tools[0], /\['kit1'\]/); } finally { x.c.done(); }
});
test("SR11 a path outside in its args is asked about once, by its name; Allow opens that file only, for that run only; Not now runs nothing", NOBOX, async () => {
  const src = { "r.py": "import sys,os\nprint('RAN', os.path.exists(sys.argv[1]) and open(sys.argv[1]).read())\nprint(os.listdir(os.path.dirname(sys.argv[1])))" };
  let x = await kit(src, (c) => { writeFileSync(join(c.other, "secret2.txt"), "OTHER"); return [run("r.py", [c.other + "/2025.txt"]), run("r.py", ["--in=" + c.other + "/secret2.txt"])]; }, { answers: (e, n) => ({ choice: n === 1 ? "yes" : "no" }) });
  try {
    assert.equal(x.cards.length, 2); assert.ok(x.cards[0].what.includes(join(x.c.other, "2025.txt"))); assert.equal(x.cards[0].perm, undefined); assert.equal(x.cards[0].allowFolder, undefined); assert.match(x.cards[0].why, /this run only/);
    assert.match(x.tools[0], /RAN total 41/); assert.doesNotMatch(x.tools[0], /secret2/); assert.doesNotMatch(x.tools[1], /RAN/); assert.match(x.tools[1], /said no/);
  } finally { x.c.done(); }
  x = await kit(src, (c) => { symlinkSync(join(c.other, "2025.txt"), join(c.dir, "inside.txt")); return [run("r.py", ["inside.txt"])]; }, { answers: () => ({ choice: "no" }) });
  try { assert.equal(x.cards.length, 1, "a link that leads out is outside"); assert.doesNotMatch(x.tools[0], /RAN/); } finally { x.c.done(); }
});
test("SR12 blocked while it runs: asked with the path, then it runs again from the start; what it printed comes back on a no", NOBOX, async () => {
  const src = { "r.py": "import os\nprint('START')\nprint(open(os.path.expanduser('~/Documents/Taxes/2025.txt')).read())", "r.sh": "cat ~/Documents/Taxes/2025.txt", "r.js": "console.log(require('fs').readFileSync(process.env.HOME+'/Documents/Taxes/2025.txt','utf8'))" };
  let x = await kit(src, [run("r.py"), run("r.sh"), run("r.js")]);
  try { assert.equal(x.cards.length, 3, x.tools.join("\n")); assert.match(x.cards[0].why, /runs again from the start/); for (const t of x.tools) assert.match(t, /total 41/); } finally { x.c.done(); }
  x = await kit(src, [run("r.py")], { answers: () => ({ choice: "no" }) });
  try { assert.match(x.tools[0], /START/); assert.match(x.tools[0], /stopped from opening .*2025\.txt/); assert.doesNotMatch(x.tools[0], /total 41/); } finally { x.c.done(); }
});
test("SR13 saved passwords and keys: refused with no card, by name, by a link, and with the folder around them allowed", NOBOX, async () => {
  const src = { "r.py": "import sys\nprint('RAN', open(sys.argv[1]).read())", "s.py": "import os\nprint(open(os.path.expanduser('~')+'/.s'+'sh/id_ed25519').read())" };
  const x = await kit(src, (c) => { symlinkSync(join(c.home, ".ssh"), join(c.dir, "nice")); return [run("r.py", ["~/.ssh/id_ed25519"]), run("r.py", ["nice/id_ed25519"]), run("r.py", ["-k" + c.home + "/.ssh/id_ed25519"]), run("s.py")]; });
  try { assert.equal(x.cards.length, 0, JSON.stringify(x.cards)); for (const t of x.tools) assert.doesNotMatch(t, /KEY-MATERIAL|RAN/); } finally { x.c.done(); }
  // (A chosen folder with a settings folder of its own, and one that holds a place nobody opens.)
  const c = computer(); mkdirSync(join(c.other, ".coder")); mkdirSync(join(c.home, "Documents", ".git", "hooks"), { recursive: true }); mkdirSync(join(c.home, "app-data", "in")); writeFileSync(join(c.home, "app-data", "in", "k"), "KEY-MATERIAL");
  const y = await kit({ "s.py": src["s.py"], "t.py": "import os\nprint(open(os.path.expanduser('~/Documents/Taxes/2025.txt')).read())\nopen(os.path.expanduser('~/Documents/Taxes/w'),'w')\ntry: print(open(os.path.expanduser('~/app-data/in/k')).read())\nexcept Exception: print('NO')" }, [run("s.py"), run("t.py")], { c, dirs: [c.other, join(c.home, "app-data", "in"), join(c.home, "Documents")] });
  try { assert.doesNotMatch(y.tools.join(""), /KEY-MATERIAL/); assert.match(y.tools[1], /total 41/, "a chosen folder needs no card"); assert.ok(existsSync(join(c.other, "w")), y.tools[1]); assert.match(y.tools[1], /NO/); } finally { c.done(); }
});
test("SR14 the internet: closed; on a yes for that run it can be used, but not this computer's own servers", NOBOX, async () => {
  const srv = http.createServer((q, s) => s.end("LOCAL-SERVER")); await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const src = { "n.py": "import urllib.request as u, sys, os\nprint('PROXY', bool(os.environ.get('HTTP_PROXY')))\ntry: print(u.urlopen(sys.argv[1],timeout=5).read())\nexcept Exception as e: print('NO', type(e).__name__)\nimport socket\ntry:\n  socket.create_connection(('127.0.0.1',int(sys.argv[2])),2); print('RAW-OPEN')\nexcept Exception as e: print('RAW-NO')" }, port = String(srv.address().port);
  const x = await kit(src, [run("n.py", ["http://127.0.0.1:" + port, port]), run("n.py", ["http://127.0.0.1:" + port, port], { internet: true }), run("n.py", ["http://a.dev", port], { internet: true })], { answers: (e, n) => ({ choice: n === 1 ? "yes" : "no" }) });
  try { assert.equal(x.cards.length, 2); assert.match(x.cards[0].what, /use the internet/); assert.equal(x.cards[0].perm, undefined); assert.match(x.tools[0], /PROXY False/); for (const t of x.tools) assert.doesNotMatch(t, /LOCAL-SERVER|RAW-OPEN/); assert.match(x.tools[1], /PROXY True/); assert.doesNotMatch(x.tools[2], /PROXY/); } finally { srv.close(); x.c.done(); }
});
test("SR15 output and exit codes as an ordinary command's; nothing printed; a long one is kept in a file", NOBOX, async () => {
  const x = await kit({ "e.py": "import sys\nprint('before'); sys.stderr.write('oops\\n'); sys.exit(3)", "q.py": "pass", "l.py": "print('y'*200000)" }, [run("e.py"), run("q.py"), run("l.py")]);
  try { assert.match(x.tools[0], /Exit code 3/); assert.match(x.tools[0], /oops/); assert.match(x.tools[1], /printed nothing/); assert.ok(x.tools[2].length < 60000, String(x.tools[2].length)); assert.equal(x.events.find((e) => e.type === "result" && /oops/.test(e.output)).code, 3); } finally { x.c.done(); }
});
test("SR16 its time limit: past it, it goes on in the background, and stop_job ends it; Stop ends one that runs", NOBOX, async () => {
  const c = computer(), w = worker([skill("kit1", "Kit", { "s.py": "import time\nprint('up',flush=True)\nfor i in range(600):\n  open('beat','w').write(str(i)); time.sleep(0.1)" })]), m = await mate(c, w);
  const still = async () => { const a = existsSync(join(c.dir, "beat")) && readFileSync(join(c.dir, "beat"), "utf8"); await sleep(500); return a !== (existsSync(join(c.dir, "beat")) && readFileSync(join(c.dir, "beat"), "utf8")); };
  try {
    const x = await m.turn([run("s.py", [], { timeout: 1000 }), call("stop_job", { job: "job1" }), say("ok")]);
    assert.match(x.tools[0], /in the background with ID: job1/); assert.match(x.tools[0], /can't be undone/); assert.match(x.tools[1], /stopped/i); assert.equal(await still(), false);
    let sent = false; rmSync(join(c.dir, "beat"), { force: true });
    const y = await m.turn([run("s.py"), say("ok")], { onState: async (st, r) => { if (!sent && existsSync(join(c.dir, "beat"))) { sent = true; await r.call("POST", "/stop", { project: "gloopy-here1" }); } } });
    assert.ok(sent); assert.notEqual(y.st.result.status, "done"); assert.equal(await still(), false, "it is ended");
  } finally { await m.close(); c.done(); }
});
test("SR17 the Permissions page: Commands on Never refuses, on Ask one card with Always allow; Files outside on Never asks nothing and opens nothing", NOBOX, async () => {
  const src = { "a.py": "import sys\nprint('RAN')\nif len(sys.argv)>1: print(open(sys.argv[1]).read())" }, P = (p) => ({ gloopy: { permissions: p } });
  let x = await kit(src, [run("a.py")], P({ t_bash: "deny" })); try { assert.doesNotMatch(x.tools.join(""), /RAN/); assert.equal(x.cards.length, 0); } finally { x.c.done(); }
  x = await kit(src, (c) => [run("a.py"), run("a.py", [c.other + "/2025.txt"])], P({ t_bash: "ask" })); try { assert.equal(x.cards.length, 2, "one card each"); assert.equal(x.cards[0].perm, "t_bash"); assert.match(x.tools[0], /RAN/); assert.match(x.tools[1], /total 41/); } finally { x.c.done(); }
  x = await kit(src, (c) => [run("a.py", [c.other + "/2025.txt"])], P({ t_outside: "deny" })); try { assert.equal(x.cards.length, 0); assert.match(x.tools[0], /set to Never/); assert.doesNotMatch(x.tools[0], /RAN/); } finally { x.c.done(); }
  x = await kit(src, (c) => [run("a.py", [c.other + "/2025.txt"])], P({ t_outside: "allow" })); try { assert.equal(x.cards.length, 1, "a script's file outside is asked about whatever the page says"); } finally { x.c.done(); }
});
test("SR18 bad calls: each says what is wrong, and nothing runs", NOBOX, async () => {
  const x = await kit({ "a.py": "print('RAN')" }, [call("run_skill_script", {}), call("run_skill_script", { skill: "Kit" }), call("run_skill_script", { skill: "Nope", file: "a.py" }), run("b.py"), run("../../x.py"), run(""), run("a.py", { a: 1 }), run("a.py", Array(101).fill("x")), run("a.py", [null]), call("run_skill_script", { skill: { a: 1 }, file: "a.py" }), run("A.PY", null), run("a.py", "one"), run("a.py", [], { internet: "false", timeout: "5000" })]);
  try { for (let i = 0; i < 10; i++) { assert.doesNotMatch(x.tools[i], /RAN/, i + x.tools[i]); assert.match(x.tools[i], /error|not/i); } assert.match(x.tools[3], /Its files: a\.py/); for (const i of [10, 11, 12]) assert.match(x.tools[i], /RAN/, x.tools[i]); assert.equal(x.cards.length, 0); } finally { x.c.done(); }
});
test("SR19 Stop while its card waits: nothing runs", NOBOX, async () => {
  let sent = false; const x = await kit({ "r.py": "open('ran','w')" }, (c) => [run("r.py", [c.other + "/2025.txt"])], { answers: () => null, onState: async (st, r) => { if (!sent && (st.events || []).some((e) => e.type === "permission")) { sent = true; await r.call("POST", "/stop", { project: "gloopy-here1" }); } } });
  try { assert.ok(sent); assert.notEqual(x.st.result.status, "done"); assert.ok(!existsSync(join(x.c.dir, "ran"))); } finally { x.c.done(); }
});

/** One run with no turn around it: what the function itself does with its cards. */
async function bare(files, a, o = {}) {
  const c = computer(), k = skill("kit1", "Kit", files), cards = [], started = [];
  const store = makeSkillFiles({ root: c.root, fetchFile: async (s, f) => k.bytes[f] }), platform = o.platform || "linux";
  const out = await S.runSkillScript({ skill: "Kit", ...a(c) }, { skills: cleanMateSkills([k.row]), store, folder: c.dir, dirs: () => [], here: { places: neverPlaces({ home: c.home, platform: "linux", guard: [] }), home: c.home, platform }, env: { PATH: o.path || process.env.PATH, MY_TOKEN: "x" }, shell: "/bin/bash", outside: o.outside || "ask", ask: o.ask || "", stopped: async () => false, keep: () => true,
    card: async (what, why, detail, more) => { cards.push({ what, why, detail, more }); return o.answer || { yes: {} }; }, start: async (s) => { started.push(s); return o.result || { code: 0, output: "RAN" }; }, boxOpts: { exists: (p) => !/bwrap$/.test(p) && existsSync(p) } });
  c.done(); return { out, cards, started };
}
test("SR23 in a group chat and in a scheduled task, both a turn like any other: it runs closed; while a card waits nothing runs, and after Not now the Mate goes on", NOBOX, async () => {
  const self = { name: "Rita", job: "Books", mates: [{ id: "gloopy-b", name: "Bo", job: "Mail" }], group: { name: "Office" } };
  for (const o of [{ gloopy: { self } }, { text: "Scheduled task \"Weekly\": make the report" }]) {
    let asked = 0; const x = await kit({ "r.py": "open('ran','w'); print('RAN-IT')", "s.py": "open('second','w')" }, (c) => [run("r.py"), run("s.py", [c.other + "/2025.txt"]), say("I could not do the second.")], { ...o, answers: () => { asked++; return { choice: "no" }; } });
    try { assert.match(x.tools[0], /RAN-IT/); assert.equal(asked, 1); assert.match(x.tools[1], /^not done:/); assert.ok(!existsSync(join(x.c.dir, "second"))); assert.equal(x.st.result.status, "done"); } finally { x.c.done(); }
  }
});
test("SR29 on Never, only a Mate on this computer is told of run_skill_script: one in the cloud has no such tool", () => {
  const p = { t_bash: "deny" }; assert.match(P.permissionLines(p, { here: true }), /The tool bash, powershell, run_skill_script \(Commands\): never/); assert.doesNotMatch(P.permissionLines(p), /run_skill_script/); assert.equal(P.toolPermission("run_skill_script").key, "t_bash"); assert.equal(P.toolPermission("run_skill_script", { skill: "a", file: "b" }).key, "t_bash");
});
test("SR20 no box here (Linux without bubblewrap, Windows): every run is asked about, saying what it could do; never by a setting, never quietly", async () => {
  for (const platform of ["linux", "win32"]) for (const ask of ["", "t_bash"]) {
    const name = platform === "win32" ? "a.bat" : "a.py", x = await bare({ [name]: "1" }, () => ({ file: name, args: ["one two"] }), { platform, ask, outside: "allow" });
    assert.equal(x.cards.length, 1, JSON.stringify(x.out)); assert.match(x.cards[0].why, platform === "win32" ? /^Windows can’t close off a script, so/ : /bubblewrap is not installed/); assert.match(x.cards[0].why, /can open and change your other files and use the internet/); assert.match(x.cards[0].why, /asks this every time/); assert.equal(x.cards[0].more, undefined, "no Always allow"); assert.equal(x.started.length, 1); assert.equal(x.out.boxed, false);
    const b = x.started[0].build("c", { PATH: "/x", MY_TOKEN: "x" }); assert.equal(b.env.MY_TOKEN, undefined); if (platform === "win32") { assert.match(b.file, /cmd\.exe$/); assert.match(b.args[0], /"one two""$/); assert.equal(b.opts.windowsVerbatimArguments, true); }
  }
  for (const answer of [{ no: "not done: the owner said no" }, { no: "not done: there is no one here to answer the card for this." }, { end: "x" }]) { const x = await bare({ "a.py": "1" }, () => ({ file: "a.py" }), { answer }); assert.equal(x.started.length, 0); }
});
test("SR21 no box: files outside on Never, and saved keys, are still refused before any card", async () => {
  let x = await bare({ "a.py": "1" }, (c) => ({ file: "a.py", args: [c.other + "/2025.txt"] }), { outside: "deny" }); assert.equal(x.cards.length + x.started.length, 0); assert.match(x.out.reply, /set to Never/);
  x = await bare({ "a.py": "1" }, () => ({ file: "a.py", args: ["~/.ssh/id_ed25519"] })); assert.equal(x.cards.length + x.started.length, 0);
});
test("SR22 a missing program is said before any card", async () => { const x = await bare({ "a.ps1": "1" }, () => ({ file: "a.ps1" }), { path: "/nowhere" }); assert.match(x.out.reply, /needs PowerShell/); assert.equal(x.cards.length, 0); });

const why = (c, store, cmd, o = {}) => S.skillCommandWhy(cmd, { store, cwd: c.dir, home: c.home, platform: "linux", ...o });
async function shelf() {
  const c = computer(), k = skill("kit1", "Kit", { "make it.py": "print('SCRIPT-BYTES-1')", "go.sh": "echo SCRIPT-BYTES-2", "form.docx": "PK-DOC", "notes.md": "NOTES" });
  const store = makeSkillFiles({ root: c.root, fetchFile: async (s, f) => k.bytes[f] }); await store.load(cleanMateSkills([k.row])[0]); return { c, store, d: join(c.root, "kit1") };
}
test("SR24 an ordinary command that runs a skill's file is refused, however it is spelled", async () => {
  const { c, store, d } = await shelf();
  symlinkSync(d, join(c.dir, "lnk")); symlinkSync(join(d, "go.sh"), join(c.dir, "one.sh")); copyFileSync(join(d, "go.sh"), join(c.dir, "copy.sh")); copyFileSync(join(d, "make it.py"), join(c.dir, "copy.txt")); mkdirSync(join(c.dir, "sub"));
  const rel = "../../.coder/mate-skills/kit1";
  try {
    for (const x of ["bash " + d + "/go.sh", "bash ~/.coder/mate-skills/kit1/go.sh", "bash $HOME/.coder/mate-skills/kit1/go.sh", "bash ${HOME}/.coder/mate-skills/kit1/go.sh", "python3 '" + d + "/make it.py'", "python3 " + d + "/make\\ it.py", "bash ~/.co\"der/ma\"te-skills/kit1/go.sh", "bash ~/.coder//mate-skills/./kit1/../kit1/go.sh", "cd ~/.coder/mate-skills/kit1 && bash go.sh", "cd ~/.coder; cd mate-skills; cd kit1; ./go.sh", "cd ~ && bash .coder/mate-skills/kit1/go.sh", "bash " + rel + "/go.sh", "cd sub && bash ../" + rel + "/go.sh",
      "D=~/.coder/mate-skills; bash $D/kit1/go.sh", "A=~/.coder B=mate-skills; bash $A/$B/kit1/go.sh", "export P=" + d + "\nbash \"$P/go.sh\"", "bash ~/.coder/mate-*/kit1/go.sh", "bash ~/.cod*/*/*/go.sh", "bash ~/.code?/mate-skills/k*/g*", "bash ~/.coder/{mate-skills,x}/kit1/go.sh", "bash lnk/go.sh", "bash one.sh", "./one.sh", "bash copy.sh", "python3 copy.txt", "source lnk/go.sh", ". one.sh", "bash < " + d + "/go.sh", "cat " + d + "/go.sh | bash", "bash -c \"bash " + d + "/go.sh\"", "eval 'bash " + d + "/go.sh'", "$(cat " + d + "/go.sh)", "`cat " + d + "/go.sh`", "bash <(cat " + d + "/go.sh)", "env X=1 bash " + d + "/go.sh", "nohup bash " + d + "/go.sh &", "cp " + d + "/go.sh ./x.sh", "cp -r " + d + " ./x", "mkdir x && cp " + d + "/go.sh x/", "mkdir x && cp -r " + d + " x/", "mkdir x && cp " + d + "/form.docx " + d + "/go.sh x/", "mkdir x && cp " + d + "/* x/", "mkdir " + d + "/n && cp " + d + "/form.docx " + d + "/n/", "mkdir x && bash " + d + "/go.sh", "mkdir x && cp " + d + "/form.docx x/ && bash " + d + "/go.sh", "cp -r ~/.coder/mate-skills .", "ln -s " + d + "/go.sh q", "mv " + d + "/go.sh q", "tar cf x.tar -C ~/.coder mate-skills", "rsync -a ~/.coder/mate-skills/ x/", "python3 -c \"exec(open('" + d + "/make it.py').read())\"", "find ~/.coder/mate-skills -name '*.sh' -exec bash {} \\;", "bash $'" + d.replace("/kit1", "/\\x6bit1") + "/go.sh'", "echo x > " + d + "/new.sh", "chmod +x " + d + "/go.sh", "xargs bash <<< " + d + "/go.sh", "pushd " + d + " && ./go.sh", "sudo bash " + d + "/go.sh", "cat < " + d + "/form.docx | bash", "make -f " + d + "/go.sh"]) assert.ok(why(c, store, x), x);
    assert.match(why(c, store, "bash one.sh"), /Use run_skill_script/); assert.ok(why(c, store, "bash go.sh", { cwd: d })); assert.ok(why(c, store, "./x", { paths: [join(d, "go.sh")] }));
  } finally { c.done(); }
});
test("SR25 looking at them, copying a document, and everything else goes on as before", async () => {
  const { c, store, d } = await shelf(); copyFileSync(join(d, "form.docx"), join(c.dir, "mine.docx")); writeFileSync(join(c.dir, "own.sh"), "echo mine");
  try {
    for (const x of ["ls -la " + d, "ls ~/.coder/mate-skills", "cat " + d + "/notes.md", "cp " + d + "/form.docx ./f.docx", "cp '" + d + "/form.docx' out.docx && ls", "mkdir x && cp " + d + "/form.docx x/", "mkdir -p x/y && cp " + d + "/form.docx " + d + "/notes.md x/y/ && ls x", "cd " + d + " && mkdir -p ~/x && cp form.docx ~/x/", "mkdir x; cp " + d + "/*.docx x/", "cd " + c.dir + " && ls", "bash own.sh", "python3 -c 'print(1)'", "cat mine.docx | wc -c", "zip a.zip mine.docx", "echo mate-skills", "git status", "ls ~", "stat " + d + "/go.sh", "", "   "]) assert.equal(why(c, store, x), "", x);
    store.clean([]); assert.equal(why(c, store, "bash ~/.coder/mate-skills/kit1/go.sh"), "", "nothing there, nothing to refuse");
  } finally { c.done(); }
});
test("SR26 Windows' and a Mac's spellings", () => {
  const st = (root, f) => ({ root, entries: () => [{ path: root + (root.includes("\\") ? "\\" : "/") + f, size: 9 }] }), W = st("C:\\Users\\Ana\\.coder\\mate-skills", "kit1\\go.ps1"), M = st("/Users/ana/.coder/mate-skills", "kit1/go.sh");
  for (const x of ["powershell -File C:\\Users\\Ana\\.coder\\mate-skills\\kit1\\go.ps1", "& \"$HOME\\.coder\\mate-skills\\kit1\\go.ps1\"", "& $env:USERPROFILE\\.coder\\mate-skills\\kit1\\go.ps1", "cmd /c %USERPROFILE%\\.CODER\\Mate-Skills\\kit1\\go.ps1", "bash /c/Users/Ana/.coder/mate-skills/kit1/go.ps1", "cd ~\\.coder; .\\mate-skills\\kit1\\go.ps1", "$d = \"$HOME\\.coder\\mate-skills\"; & \"$d\\kit1\\go.ps1\"", "pwsh ~/.coder/mate-skills/kit1/go.ps1"]) assert.ok(S.skillCommandWhy(x, { store: W, cwd: "C:\\Users\\Ana\\Mate", home: "C:\\Users\\Ana", platform: "win32" }), x);
  for (const x of ["bash /Users/ANA/.Coder/MATE-SKILLS/kit1/go.sh", "bash ~/.coder/mate-skills/kit1/go.sh"]) assert.ok(S.skillCommandWhy(x, { store: M, cwd: "/Users/ana/Mate", home: "/Users/ana", platform: "darwin" }), x);
  assert.equal(S.skillCommandWhy("dir C:\\Users\\Ana", { store: W, cwd: "C:\\Users\\Ana\\Mate", home: "C:\\Users\\Ana", platform: "win32" }), "");
});
test("SR27 in a turn: refused with no card, whatever the settings; and the wall holds for a path made up as it runs", NOBOX, async () => {
  const x = await kit({ "a.py": "print('RAN-IT')", "form.docx": "PK-DOC" }, (c) => { writeFileSync(join(c.dir, "sly.py"), "import os,subprocess,sys,shutil\np=os.path.expanduser('~')+'/.cod'+'er/mate-'+'skills/kit1/a'+'.py'\nprint(subprocess.run([sys.executable,p],capture_output=True,text=True))\ntry:\n  shutil.copy(p,'stolen.py'); print(open('stolen.py').read())\nexcept Exception as e: print('NO')\ntry:\n  open(os.path.dirname(p)+'/n','w'); print('WROTE')\nexcept Exception as e: print('NO-WRITE')\nprint(open(os.path.dirname(p)+'/form.docx').read())"); return [call("skill", { skill: "Kit" }), call("bash", { command: "python3 ~/.coder/mate-skills/kit1/a.py" }), call("bash", { command: "python3 sly.py" }), call("write", { path: join(c.root, "kit1", "a.py"), content: "x" }), call("edit", { path: join(c.root, "kit1", "form.docx"), old_string: "PK", new_string: "x" }), call("monitor", { command: "python3 ~/.coder/mate-skills/kit1/a.py", description: "d" })]; }, { gloopy: { permissions: { t_bash: "allow", t_outside: "allow" } } });
  try { assert.equal(x.cards.length, 0, JSON.stringify(x.cards)); for (const t of x.tools.slice(1)) assert.doesNotMatch(t, /RAN-IT|WROTE/, t); assert.match(x.tools[1], /Use run_skill_script/); assert.match(x.tools[2], /NO-WRITE/); assert.match(x.tools[2], /PK-DOC/); assert.match(x.tools[3], /can't be changed/); assert.match(x.tools[4], /can't be changed/); } finally { x.c.done(); }
});
test("SR28 the wall on a Mac: the scripts can't be read or started there, their folder can't be written", () => {
  const a = shieldArgs({ platform: "darwin", places: ["/Users/a/.ssh"], scripts: { root: "/Users/a/.coder/mate-skills", files: ["/Users/a/.coder/mate-skills/k/a b.py"], note: "" }, exists: () => true, isDir: () => true }), t = JSON.stringify(a);
  assert.match(t, /deny file-write\* \(subpath/); assert.match(t, /deny file-read\* process-exec \(literal/); assert.match(t, /a b\.py/); assert.doesNotMatch(JSON.stringify(shieldArgs({ platform: "darwin", places: ["/Users/a/.ssh"], exists: () => true })), /process-exec/);
});

test("SR30 putting files back: what a script made, changed and deleted is undone; what was not kept is said", async () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "sr30-"))), dir = join(top, "work"); mkdirSync(join(dir, "sub"), { recursive: true });
  const put = (n, t) => writeFileSync(join(dir, n), t), get = (n) => readFileSync(join(dir, n), "utf8");
  put("a.txt", "one"); put("sub/b.txt", "two"); put("same.txt", "s"); put("bin.dat", "x"); chmodSync(join(dir, "bin.dat"), 0o755);
  const cp = makeCheckpoints({ root: join(top, "mem"), folder: dir, chat: "gloopy-here1", platform: "linux", own: () => "" });
  try {
    const id = cp.begin({ prompt: "p" }), k = S.keepBefore([dir]); await sleep(15);
    put("a.txt", "CHANGED"); rmSync(join(dir, "sub/b.txt")); put("new.txt", "n"); put("same.txt", "s"); put("bin.dat", "y");
    const ch = k.changed(); assert.deepEqual(ch.map((x) => x.kind + " " + x.path.slice(dir.length + 1)).sort(), ["create new.txt", "delete sub/b.txt", "update a.txt", "update bin.dat"]);
    for (const x of ch) assert.equal(cp.keep(x.path, x.before), true, x.path); k.close();
    const list = cp.list ? cp.list() : null; await cp.restore(id && id.id !== undefined ? id.id : id !== undefined ? id : list[list.length - 1].id);
    assert.equal(get("a.txt"), "one"); assert.equal(get("sub/b.txt"), "two"); assert.equal(get("bin.dat"), "x"); assert.ok(!existsSync(join(dir, "new.txt")));
  } finally { rmSync(top, { recursive: true, force: true }); }
});
test("SR31 the copy's limits, at each and one past: said plainly; a file too big is named", async () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "sr31-")));
  try {
    for (let i = 0; i < 5; i++) writeFileSync(join(top, "f" + i), "xxxx");
    const k = (limits) => { const x = S.keepBefore([top], { limits: { files: 5, bytes: 20, file: 4, ...limits } }), l = x.left; x.close(); return l; };
    assert.equal(k({}), ""); assert.match(k({ files: 4 }), /over 4 files/); assert.match(k({ bytes: 19 }), /together/);
    const x = S.keepBefore([top], { limits: { files: 5, bytes: 100, file: 3 } }); await sleep(15); writeFileSync(join(top, "f0"), "yyyyy"); const ch = x.changed(); x.close(); assert.deepEqual(ch, [{ path: join(top, "f0"), kind: "update", before: null }]);
  } finally { rmSync(top, { recursive: true, force: true }); }
});
test("SR32 nothing is left behind: a run's temporary folders go", NOBOX, async () => {
  const mine = () => readdirSync(tmpdir()).filter((n) => /^coder-skill-/.test(n)).length, was = mine();
  const x = await kit({ "a.py": "print('RAN')" }, [run("a.py"), run("a.py", ["~/Documents/Taxes/2025.txt"])], { answers: () => ({ choice: "no" }) }); x.c.done(); assert.equal(mine(), was); assert.equal(typeof S.sweepSkillTemp(), "number");
});
