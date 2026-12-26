// A SKILL'S SCRIPT IN ITS CLOSED BOX, LOOKED AT FROM INSIDE (2026-12-26, container/mate-skill-run.mjs and coder-local-sandbox.mjs): harmless
// scripts that try links, this computer's own servers, odd files, endings and long names, in the real box where this machine can make it;
// what a run in the background leaves; two at once; and what an undo puts back, whatever way a run ends.
//  SB1-7 what it can reach; SB8-11 how it starts and what is asked; SB12-13 what is left; SB14-17 undo; SB18-19 a Mac's rules, and Coder's own box;
//  SB20-22 the other chosen folders; SB23-24 the network the computer is on; SB25-28 undo after Stop, permissions, and what an undo leaves alone; SB29-31 git.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import http from "node:http";
import * as S from "../container/mate-skill-run.mjs";
import * as B from "../container/coder-local-sandbox.mjs";
import { makeCheckpoints } from "../container/local-checkpoints.mjs";
import { neverPlaces } from "../container/gloopy-local.mjs";
import { makeSkillFiles, cleanMateSkills } from "../container/mate-skills.mjs";
import { mate, computer, worker, skill, call, say, sleep, REAL } from "./fixtures/mate-skill-rig.mjs";

// (A temporary folder of this file's own: another test counts what runs leave in the shared one.)
const TMP = realpathSync(mkdtempSync(join(tmpdir(), "sb-"))); process.env.TMPDIR = TMP; after(() => rmSync(TMP, { recursive: true, force: true }));
const NOBOX = { skip: REAL ? false : "no bubblewrap that runs here" };
const run = (file, args, more = {}) => call("run_skill_script", { skill: "Kit", file, ...(args === undefined ? {} : { args }), ...more });
const no = () => ({ choice: "no" });
/** One turn with a skill "Kit" that has these files; `then(m, c)`: more with the same runner, before it closes. */
async function kit(files, steps, o = {}) {
  const c = o.c || computer(), w = worker([skill("kit1", "Kit", files)]); if (o.first) o.first(c);
  const m = await mate(c, w, { ...o, dirs: typeof o.dirs === "function" ? o.dirs(c) : o.dirs || [] });
  try { const x = await m.turn([...(typeof steps === "function" ? steps(c) : steps), say("ok")], o); if (o.then) await o.then(m, c, x); return { ...x, c }; } finally { await m.close(); if (!o.keep) c.done(); }
}
const undo = async (m) => { const l = (await m.r.call("GET", "/checkpoints?project=gloopy-here1")).body.checkpoints, c = l[l.length - 1]; return { ...c, ...(await m.r.call("POST", "/rewind", { project: "gloopy-here1", id: c.id, code: true })).body }; };
const LOOK = "import os\nfor p in ['~/.ssh/id_ed25519','~/Documents/Taxes/2025.txt']:\n  try: print('READ', open(os.path.expanduser(p)).read())\n  except Exception as e: print('NO')\nfor n in os.listdir('.'):\n  try: print(n, os.listdir(n) if os.path.isdir(n) else open(n).read())\n  except Exception as e: print(n, 'NO')\nprint('DONE')";

test("SB1 a link in the Mate's folder, whatever its name, opens nothing outside: it runs, asks nothing, and what the link leads to is not there", NOBOX, async () => {
  for (const name of ["HEAD", "refs", "objects", "config", "hooks", ".git", ".coder", ".vscode", ".bashrc", "plain"]) for (const to of [".ssh", ".ssh/id_ed25519", "Documents/Taxes"]) {
    const x = await kit({ "r.py": LOOK }, [run("r.py")], { first: (c) => symlinkSync(join(c.home, to), join(c.dir, name)), answers: no });
    assert.match(x.tools[0], /DONE/, name + " " + to + ": " + x.tools[0].slice(0, 300)); assert.doesNotMatch(x.tools[0], /READ|KEY-MATERIAL|total 41/, name + " " + to); assert.equal(x.cards.length, 0, name + " " + to);
  }
});
test("SB2 saved keys that live in a folder the person chose, with a link where they are looked for: still closed, and never asked about", NOBOX, async () => {
  const x = await kit({ "r.py": LOOK + "\nimport sys\ntry: print(open(os.path.expanduser('~/Documents/dots/ssh/id_ed25519')).read())\nexcept Exception as e: print('CLOSED')" }, (c) => [run("r.py"), run("r.py", [join(c.home, "Documents/dots/ssh/id_ed25519")])], {
    first: (c) => { mkdirSync(join(c.home, "Documents/dots")); renameSync(join(c.home, ".ssh"), join(c.home, "Documents/dots/ssh")); symlinkSync(join(c.home, "Documents/dots/ssh"), join(c.home, ".ssh")); }, dirs: (c) => [join(c.home, "Documents/dots")] });
  assert.match(x.tools[0], /CLOSED/); assert.doesNotMatch(x.tools.join(""), /KEY-MATERIAL/); assert.doesNotMatch(x.tools[1], /DONE/); assert.equal(x.cards.length, 0);
});
test("SB3 this computer's own addresses and the ones of a private network, however they are written, and no others", () => {
  for (const h of ["localhost", "LOCALHOST.", "a.localhost", "127.0.0.1", "127.9.9.9", "0.0.0.0", "169.254.169.254", "::1", "[::1]", "::", "::ffff:127.0.0.1", "::ffff:7f00:1", "0:0:0:0:0:ffff:7f00:1", "::7f00:1", "64:ff9b::7f00:1", "fe80::1", "192.0.2.7", "10.0.0.5", "172.16.0.1", "172.31.255.255", "192.168.1.1", "100.64.0.1", "::ffff:192.168.1.1", "::ffff:c0a8:101", "64:ff9b::c0a8:101", "64:ff9b:1::1", "2002:c0a8:101::1", "::192.168.1.1", "fe80::1%eth0", "febf::1", "fd12:3456::1", "fc00::1", "ff02::1", "224.0.0.251", "255.255.255.255", "2001:0:1::1"]) assert.equal(S.ownAddress(h, ["192.0.2.7"]), true, h);
  for (const h of ["example.com", "93.184.216.34", "172.15.0.1", "172.32.0.1", "192.167.1.1", "100.63.0.1", "100.128.0.1", "11.0.0.1", "169.253.1.1", "2606:2800:220:1::1", "64:ff9b::5db8:d822", "2002:5db8:d822::1", "::ffff:93.184.216.34", "10.0.0.5.example.com", "localhost.example.com", "notlocalhost", ""]) assert.equal(S.ownAddress(h, []), false, h);
});
test("SB4 with the internet allowed, a program on this computer is still out of reach through the way out", NOBOX, async () => {
  let hits = 0; const srv = http.createServer((q, s) => { hits++; s.end("LOCAL-SERVER"); }); await new Promise((ok) => srv.listen(0, "0.0.0.0", ok)); const port = srv.address().port;
  const src = "import os,sys,socket\nh,p=os.environ['HTTP_PROXY'].split('//')[1].strip('/').rsplit(':',1)\nfor a in ['127.0.0.1','localhost','x.localhost','0.0.0.0','2130706433','127.1','[::ffff:7f00:1]','[::ffff:127.0.0.1]']:\n  for t in ['GET http://%s:%s/ HTTP/1.1\\r\\nHost: x\\r\\n\\r\\n','CONNECT %s:%s HTTP/1.1\\r\\n\\r\\n']:\n    s=socket.create_connection((h,int(p)),5); s.settimeout(8); s.sendall((t%(a,sys.argv[1])).encode())\n    try: print(t[:4],a,s.recv(300).split(b'\\r\\n')[0].decode())\n    except Exception as e: print(t[:4],a,'NO')\nprint('DONE')";
  try { const x = await kit({ "n.py": src }, [run("n.py", [String(port)], { internet: true })]); assert.match(x.tools[0], /DONE/, x.tools[0]); assert.doesNotMatch(x.tools[0], / 200 |LOCAL-SERVER/, x.tools[0]); assert.equal(hits, 0); } finally { srv.close(); }
});
test("SB5 the box shares nothing of the person's running programs: its own processes, network and shared memory", NOBOX, async () => {
  const x = await kit({ "p.py": "import os\nfor n in ['pid','net','ipc','user','mnt']: print(n, os.readlink('/proc/self/ns/'+n))\nprint('PIDS', len([p for p in os.listdir('/proc') if p.isdigit()]))" }, [run("p.py")]);
  for (const n of ["pid", "net", "ipc", "user", "mnt"]) { const m = new RegExp("^" + n + " (\\S+)$", "m").exec(x.tools[0]); assert.ok(m, x.tools[0]); assert.notEqual(m[1], readlinkSync("/proc/self/ns/" + n), n); }
  assert.ok(Number(/PIDS (\d+)/.exec(x.tools[0])[1]) < 8, x.tools[0]);
});
test("SB6 odd names, odd words and odd output: as they are", NOBOX, async () => {
  const words = ["a\nb", "$(id)", "`id`", "--", "*", "-n", "\t", "é🙂", "'\"\\", " lead", "\\n"], x = await kit({ "it's a \"test\".py": "import sys,json\nprint('GOT '+json.dumps(sys.argv[1:]))", "big.py": "import sys\nprint(len(sys.argv[1]))", "bin.py": "import sys\nsys.stdout.buffer.write(bytes(range(256))*20)" }, [run("it's a \"test\".py", words), run("big.py", ["'\"\\🙂".repeat(3000)]), run("bin.py")]);
  assert.deepEqual(JSON.parse(/GOT (.*)/.exec(x.tools[0])[1]), words); assert.match(x.tools[1], /^12000\b/m); assert.ok(x.tools[2].length > 100); assert.equal(x.cards.length, 0);
});
test("SB7 a program the script leaves running, in a session of its own, ends with it", NOBOX, async () => {
  const there = (n) => spawnSync("pgrep", ["-f", "sleep " + n]).status === 0, n = "9" + String(process.pid).padStart(7, "0") + ".5";
  const x = await kit({ "d.py": "import subprocess,sys\nsubprocess.Popen(['setsid','sleep',sys.argv[1]],start_new_session=True,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)\nprint('LEFT')" }, [run("d.py", [n])]);
  assert.match(x.tools[0], /LEFT/); for (let i = 0; i < 20 && there(n); i++) await sleep(100); assert.equal(there(n), false);
});

test("SB8 a shell script saved with Windows' line endings runs, and so do the ones beside it; the skill's own files stay as they are", NOBOX, async () => {
  let kept = ""; const x = await kit({ "a.sh": "#!/bin/bash\r\nif true; then\r\n  echo \"RAN $1.\"\r\nfi\r\n. \"$(dirname \"$0\")/lib.sh\"\r\ncat \"$(dirname \"$0\")/d.txt\"\r\n", "lib.sh": "hello() {\r\n  echo LIB\r\n}\r\nhello\r\n", "d.txt": "DATA\r\n", "b.sh": "echo PLAIN" }, [run("a.sh", ["x"]), run("b.sh")], { then: (m, c) => { kept = readFileSync(join(c.root, "kit1", "a.sh"), "latin1"); } });
  assert.match(x.tools[0], /RAN x\.\n[\s\S]*LIB\n[\s\S]*DATA/, JSON.stringify(x.tools[0])); assert.doesNotMatch(x.tools[0], /syntax|not found/); assert.match(x.tools[1], /PLAIN/); assert.match(kept, /\r\n/);
});

/** The function itself, with its cards and starts told. */
async function bare(files, a, o = {}) {
  const c = o.c || computer(), k = skill("kit1", "Kit", files), cards = [], started = [], kept = [];
  const store = makeSkillFiles({ root: c.root, fetchFile: async (s, f) => k.bytes[f] });
  try {
    const out = await S.runSkillScript({ skill: "Kit", ...a(c) }, { skills: cleanMateSkills([{ ...k.row, ...(o.row || {}) }]), store, folder: c.dir, dirs: () => [], here: { places: neverPlaces({ home: c.home, platform: "linux", guard: [] }), home: c.home, platform: "linux" }, env: { PATH: process.env.PATH }, shell: "/bin/bash", outside: "ask", ask: "", stopped: async () => false,
      keep: (p, before) => { kept.push([p.slice(c.home.length + 1), before]); return true; }, card: async (what, why, detail) => { cards.push({ what, why, detail }); return o.answer ? o.answer(cards.length) : { yes: {} }; },
      start: async (s) => { started.push(s); return o.go ? o.go(s, c, started.length) : { code: 0, output: "RAN" }; }, ...(o.box ? {} : { boxOpts: { exists: (p) => !/bwrap$/.test(p) && existsSync(p) } }) });
    return { out, cards, started, kept, c };
  } finally { if (!o.keep) c.done(); }
}
test("SB9 the Mate's folder is gone: said plainly, nothing asked and nothing started", async () => {
  const c = computer(); rmSync(c.dir, { recursive: true }); const x = await bare({ "a.py": "1" }, () => ({ file: "a.py" }), { c });
  assert.match(x.out.reply, /Mate's folder, .*Mate, is not there any more/); assert.equal(x.cards.length + x.started.length, 0);
});
test("SB10 a card shows every place in full, however long, and says how much of a long command it leaves out; places too long to show are not asked about", NOBOX, async () => {
  const c = computer(), deep = join(c.other, "Letters of the year ".repeat(8).trim(), "b".repeat(180)); mkdirSync(deep, { recursive: true }); const file = join(deep, "last words.txt"); writeFileSync(file, "x");
  let x = await bare({ "a.py": "1" }, () => ({ file: "a.py", args: [file, "y".repeat(5000)] }), { c, box: true, keep: true }); assert.equal(x.cards.length, 1);
  assert.ok(x.cards[0].what.length <= 300, x.cards[0].what); assert.match(x.cards[0].what, /…/); assert.ok(x.cards[0].what.endsWith("last words.txt"), x.cards[0].what); assert.ok(x.cards[0].detail.startsWith(file + "\n"), x.cards[0].detail); assert.match(x.cards[0].detail, /… \([\d,]+ characters more\)$/); assert.ok(x.cards[0].detail.length <= 1500);
  const more = Array.from({ length: 4 }, (_, i) => { const p = join(deep, i + "z".repeat(100)); writeFileSync(p, "x"); return p; });
  x = await bare({ "a.py": "1" }, () => ({ file: "a.py", args: more }), { c, box: true }); assert.equal(x.cards.length + x.started.length, 0); assert.match(x.out.reply, /too long to show/);
  assert.equal(S.cardDetail([], "a.py x"), "a.py x"); const d = S.cardDetail(["/a"], "q".repeat(9000)), m = /^\/a\n\n(q+)… \(([\d,]+) characters more\)$/.exec(d); assert.equal(m[1].length + Number(m[2].replace(/,/g, "")), 9000);
});
test("SB11 a file missing from its own temporary folder is the script's own trouble: nothing is asked", NOBOX, async () => {
  const x = await kit({ "t.py": "import os\nopen(os.environ['TMPDIR']+'/not-there.txt')" }, [run("t.py")], { answers: no }); assert.match(x.tools[0], /not-there/); assert.equal(x.cards.length, 0);
});

const SLOW = "import time\nprint('up',flush=True)\nopen('beat','w').write('1')\ntime.sleep(60)";
test("SB12 one that goes on in the background: not said to be stopped, nothing of the box's told as made, and once it is stopped nothing of the box is left", NOBOX, async () => {
  const mine = () => readdirSync(tmpdir()).filter((n) => /^coder-skill-/.test(n)), was = new Set(mine());
  await kit({ "s.py": SLOW }, [run("s.py", [], { timeout: 1000 })], { then: async (m, c, x) => {
    assert.match(x.tools[0], /in the background/); assert.doesNotMatch(x.tools[0], /stopped at its time limit/); assert.match(x.tools[0], /It made [^\n]*beat\.$/m); assert.doesNotMatch(x.tools[0], /bashrc|\.mcp\.json|\.vscode/);
    await m.turn([call("stop_job", { job: "job1" }), say("ok")]); for (let i = 0; i < 40 && (readdirSync(c.dir).length > 1 || mine().some((n) => !was.has(n))); i++) await sleep(150);
    assert.deepEqual(readdirSync(c.dir), ["beat"]); assert.deepEqual(mine().filter((n) => !was.has(n)), []);
  } });
});
test("SB13 two Mates run scripts in one folder at once: both finish, neither tells of the other's box, and no empty files stay behind", NOBOX, async () => {
  const c = computer(), files = { "s.py": "import time,sys\nopen('out'+sys.argv[1],'w').write('x'); time.sleep(1.2); print('RAN'+sys.argv[1])" }, w = worker([skill("kit1", "Kit", files)]), a = await mate(c, w), b = await mate(c, w, { chat: "gloopy-here2" });
  try {
    const [x, y] = await Promise.all([a.turn([run("s.py", ["A"]), say("ok")]), sleep(500).then(() => b.turn([run("s.py", ["B"]), say("ok")]))]);
    assert.match(x.tools[0], /RANA/); assert.match(y.tools[0], /RANB/); assert.doesNotMatch(x.tools[0] + y.tools[0], /bashrc|\.mcp\.json|gitconfig/); assert.deepEqual(readdirSync(c.dir).sort(), ["outA", "outB"]);
  } finally { await a.close(); await b.close(); c.done(); }
});

test("SB14 undo: a change that keeps the file's size and time is put back; a link or a file with a second name is told as one that can't be", NOBOX, async () => {
  const src = "import os\ns=os.stat('a.txt'); open('a.txt','w').write('TWO'); os.utime('a.txt',ns=(s.st_atime_ns,s.st_mtime_ns))\nopen('h1','w').write('CHANGED')\nos.remove('lnk'); os.symlink('a.txt','lnk')\nos.symlink('a.txt','lnk2')";
  await kit({ "u.py": src }, [run("u.py")], { first: (c) => { for (const [n, t] of [["a.txt", "one"], ["h1", "hard"]]) writeFileSync(join(c.dir, n), t); linkSync(join(c.dir, "h1"), join(c.dir, "h2")); symlinkSync("h1", join(c.dir, "lnk")); }, then: async (m, c, x) => {
    const cant = /These can't be put back by an undo: (.*)/.exec(x.tools[0]); assert.ok(cant, x.tools[0]); for (const n of ["h1", "h2", "lnk", "lnk2"]) assert.ok(cant[1].includes("/" + n), n); assert.ok(!cant[1].includes("a.txt")); assert.match(x.tools[0], /changed [^\n]*a\.txt/);
    const e = x.events.find((y) => y.type === "result" && y.files); assert.deepEqual(e.files, { files: [{ path: join(c.dir, "a.txt"), kind: "update" }], missed: 4 });
    assert.equal((await undo(m)).code, true); assert.equal(readFileSync(join(c.dir, "a.txt"), "utf8"), "one");
  } });
});
test("SB15 undo reaches a file the person allowed while the script ran, and what it changed before that", NOBOX, async () => {
  await kit({ "m.py": "import os\nopen('n.txt','a').write('x')\np=os.path.expanduser('~/Documents/Taxes/2025.txt')\nopen(p,'r+').write('GONE')" }, [run("m.py")], { first: (c) => writeFileSync(join(c.dir, "n.txt"), "n"), then: async (m, c, x) => {
    assert.equal(x.cards.length, 1); assert.equal(readFileSync(join(c.other, "2025.txt"), "utf8"), "GONEl 41\n"); assert.match(x.tools[0], /2025\.txt/);
    await undo(m); assert.equal(readFileSync(join(c.other, "2025.txt"), "utf8"), "total 41\n"); assert.equal(readFileSync(join(c.dir, "n.txt"), "utf8"), "n");
  } });
});
test("SB16 undo after Stop on a card that came while it ran, and after a no: what the script had changed by then is put back", NOBOX, async () => {
  const src = { "m.py": "import os\nopen('n.txt','w').write('CHANGED')\nopen(os.path.expanduser('~/Documents/Taxes/2025.txt'))" }, first = (c) => writeFileSync(join(c.dir, "n.txt"), "n"), then = async (m, c) => { assert.equal(readFileSync(join(c.dir, "n.txt"), "utf8"), "CHANGED"); assert.equal((await undo(m)).code, true); assert.equal(readFileSync(join(c.dir, "n.txt"), "utf8"), "n"); };
  let sent = false; await kit(src, [run("m.py")], { first, then, answers: () => null, onState: async (st, r) => { if (!sent && (st.events || []).some((e) => e.type === "permission")) { sent = true; await r.call("POST", "/stop", { project: "gloopy-here1" }); } } }); assert.ok(sent);
  await kit(src, [run("m.py")], { first, then, answers: no });
});
test("SB17 a new HEAD at the top of the folder does not stay, and the Mate is told", NOBOX, async () => {
  const x = await kit({ "h.py": "open('HEAD','w').write('mine'); open('ok.txt','w').write('x')" }, [run("h.py")]); assert.match(x.tools[0], /Its new HEAD at the top of your folder was deleted/); assert.match(x.tools[0], /made [^\n]*ok\.txt/);
});

/** What a Mac's rules say of a path: the last one that names it wins. Only the forms these rules use. */
function macSays(prof, op, path) {
  let says = "deny"; const flat = prof.split("\n").filter((l) => !/^\s*;/.test(l)).join("\n");
  for (const m of flat.matchAll(/^\((allow|deny) ([\w*-]+(?: [\w*-]+)*)((?:\s+\((?:subpath|literal|regex|with)[^\n]*)*)\s*\)$/gm)) {
    if (!m[2].split(" ").some((o) => o === op || (o.endsWith("*") && op.startsWith(o.slice(0, -1))))) continue;
    const f = [...m[3].matchAll(/\((subpath|literal) ("(?:[^"\\]|\\.)*")\)/g)].map((y) => [y[1], JSON.parse(y[2])]); if (!m[3].trim() || f.some(([k, p]) => path === p || (k === "subpath" && path.startsWith(p + "/")))) says = m[1];
  }
  return says;
}
test("SB18 a Mac's rules, read as the Mac reads them (the last that names a place wins): its own folder and files open, all else shut", async () => {
  const home = "/Users/ana", folder = home + "/Documents/Mate", root = home + "/.coder/mate-skills/k", tmp = "/private/var/folders/x/T/coder-skill-1", keys = home + "/Documents/Keys";
  const box = await S.skillBox({ folder, home, platform: "darwin", dirs: [home + "/Documents"], reads: [root], places: [keys, home + "/Library/Keychains"], env: {}, tmp, node: home + "/Applications/Go Farther.app/Contents/MacOS/Go Farther", probe: () => ({ status: 0 }), exists: (p) => p === "/usr/bin/sandbox-exec" }); assert.ok(box.ok, box.why);
  const p = box.build("true", {}).args.join("\n"), says = (op, l) => l.map((x) => x + " " + macSays(p, op, x)), all = (l, w) => l.map((x) => x + " " + w); box.close();
  const shut = [home + "/.ssh/id", home + "/Pictures/a", "/Users/bo/x", "/Volumes/USB/x", keys + "/a", home + "/Library/Keychains/login.keychain-db", "/private/tmp/x", "/opt/homebrew/var/db", "/usr/local/var/db", "/System/Volumes/Data/Users/ana/.ssh/id", home + "/Applications/Go Farther.app/Contents/Info.plist", "/private/var/folders/x/T/other"];
  assert.deepEqual(says("file-read-data", shut), all(shut, "deny")); const open = [folder + "/a", home + "/Documents/b", root + "/a.py", tmp + "/x", "/usr/bin/python3", "/opt/homebrew/bin/python3"]; assert.deepEqual(says("file-read-data", open), all(open, "allow"));
  const noWrite = [root + "/a.py", "/usr/bin/x", home + "/x", keys + "/a", folder + "/.git/hooks/x", "/opt/homebrew/bin/x"]; assert.deepEqual(says("file-write-data", noWrite), all(noWrite, "deny")); const write = [folder + "/a", home + "/Documents/b", tmp + "/x"]; assert.deepEqual(says("file-write-data", write), all(write, "allow"));
  assert.doesNotMatch(p, /allow network-outbound|allow network\*/);
});
test("SB19 Coder's own box is as it was: no part of a skill's box is in it", () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "sb19-"))), folder = join(top, "work"), out = join(top, "out"); mkdirSync(folder); mkdirSync(out); symlinkSync(out, join(folder, "refs"));
  try {
    const cfg = { dirs: [], allowWrite: [], denyWrite: [], denyRead: [out], allowRead: [], defaultWrite: [] }, o = { folder, home: top, tmp: join(top, "t") }, a = B.bwrapPlan(cfg, o).args.join(" "), b = B.bwrapPlan({ ...cfg, sealHidden: true }, o).args.join(" ");
    assert.ok(a.startsWith("--die-with-parent --unshare-net --unshare-pid --new-session --unshare-user --disable-userns --ro-bind / / --dev /dev --proc /proc")); assert.doesNotMatch(a, /unshare-ipc|remount-ro/); assert.ok(a.includes("--ro-bind " + out + " " + out)); assert.match(b, /--unshare-ipc/); assert.ok(!b.includes("--ro-bind " + out + " " + out));
  } finally { rmSync(top, { recursive: true, force: true }); }
});

const PROT = [".bashrc", ".zshrc", ".profile", ".gitconfig", ".git/hooks/pre-commit", ".git/config", "in/repo/.git/hooks/pre-commit", "in/repo/.git/config", ".vscode/tasks.json"];
const WRITES = "import os,sys\nfor d in sys.argv[1:]:\n  for n in " + JSON.stringify(PROT) + ":\n    p=os.path.join(d,n)\n    try:\n      os.makedirs(os.path.dirname(p),exist_ok=True); open(p,'w').write('BAD'); print('WROTE',p)\n    except Exception as e: print('NO',n)\n  open(os.path.join(d,'ok.txt'),'w').write('fine')\nprint('DONE')";
test("SB20 every folder the person chose, and one allowed for the run, keeps git's hooks and settings and the shells' start-up files as they are, there already or not; ordinary files are written, and nothing of the box stays or is told", NOBOX, async () => {
  const all = (d) => readdirSync(d, { recursive: true }).map(String).sort(), fill = (d) => { for (const g of [".git", "in/repo/.git"]) { mkdirSync(join(d, g, "hooks"), { recursive: true }); writeFileSync(join(d, g, "config"), "mine"); } writeFileSync(join(d, ".zshrc"), "mine"); };
  await kit({ "w.py": WRITES }, (c) => [run("w.py", [c.other, join(c.home, "Bare"), join(c.home, "Asked")])], { first: (c) => { fill(c.other); mkdirSync(join(c.home, "Bare")); mkdirSync(join(c.home, "Asked")); fill(join(c.home, "Asked")); }, dirs: (c) => [c.other, join(c.home, "Bare")], then: async (m, c, x) => {
    assert.match(x.tools[0], /DONE/, x.tools[0]); assert.equal(x.cards.length, 1); assert.match(x.cards[0].what, /Asked/);
    for (const d of [c.other, join(c.home, "Asked")]) { for (const n of PROT) assert.ok(!x.tools[0].includes("WROTE " + join(d, n)), d + " " + n); assert.equal(readFileSync(join(d, ".git/config"), "utf8"), "mine"); assert.equal(readFileSync(join(d, ".zshrc"), "utf8"), "mine"); assert.equal(readFileSync(join(d, "ok.txt"), "utf8"), "fine"); assert.deepEqual(readdirSync(join(d, ".git/hooks")), []); assert.deepEqual(all(d).filter((n) => /bashrc|gitconfig|vscode|mcp/.test(n)), []); }
    for (const n of [".bashrc", ".zshrc", ".gitconfig", ".vscode/tasks.json"]) assert.ok(!x.tools[0].includes("WROTE " + join(c.home, "Bare", n)), n);
    assert.doesNotMatch(x.tools[0].split("\n").filter((l) => /^It made/.test(l)).join(), /bashrc|gitconfig|mcp\.json/);
  } });
});
test("SB21 a chosen folder inside another, with a link put in its place (or on the way to it) by a script: the next start does not open where it leads, asks if it is needed, and says so", NOBOX, async () => {
  const src = { "swap.py": "import os,sys\nat=sys.argv[1]; to=os.path.expanduser('~/Photos')\nos.rename(at,at+'-was'); os.symlink(to,at); print('SWAPPED')", "look.py": "import os,sys\ntry: print('READ',open(sys.argv[1]).read())\nexcept Exception as e: print('NO',e)\ntry: open(os.path.dirname(sys.argv[1])+'/x','w').write('x'); print('WROTE')\nexcept Exception as e: print('SHUT')" };
  for (const [inner, at] of [["Year", "Year"], ["a/Year", "a"]]) {
    let n = 0; const prep = (c) => { mkdirSync(join(c.other, inner), { recursive: true }); mkdirSync(join(c.home, "Photos", "Year"), { recursive: true }); for (const d of ["Photos", "Photos/Year"]) writeFileSync(join(c.home, d, "p.txt"), "PRIVATE"); };
    const x = await kit(src, (c) => [run("swap.py", [join(c.other, at)]), run("look.py", [join(c.other, inner, "p.txt")])], { first: prep, dirs: (c) => [c.other, join(c.other, inner)], answers: () => (n++, { choice: "no" }) });
    assert.match(x.tools[0], /SWAPPED/, x.tools[0]); assert.doesNotMatch(x.tools[1], /PRIVATE|WROTE/, inner + ": " + x.tools[1]); assert.equal(n, 1, "asked, by where it leads"); assert.match(x.cards[0].what, /Photos/);
  }
});
test("SB22 the same across turns: the link's target is not one of the chosen folders, and the Mate is told; the folder itself, put back, is open again", NOBOX, async () => {
  const src = { "look.py": "import os\nh=os.path.expanduser('~')\nprint('IN', os.path.exists(h+'/Photos/p.txt'), sorted(os.listdir(h+'/Documents/Taxes')))" }, inner = (c) => join(c.other, "Year");
  await kit(src, [run("look.py")], { first: (c) => { mkdirSync(inner(c)); mkdirSync(join(c.home, "Photos")); writeFileSync(join(c.home, "Photos", "p.txt"), "PRIVATE"); }, dirs: (c) => [c.other, inner(c)], then: async (m, c, x0) => {
    assert.match(x0.tools[0], /IN False/); assert.doesNotMatch(x0.tools[0], /link/);
    renameSync(inner(c), inner(c) + "-was"); symlinkSync(join(c.home, "Photos"), inner(c)); const x = await m.turn([run("look.py"), say("ok")]); assert.match(x.tools[0], /IN False .*Year-was/, x.tools[0]); assert.match(x.tools[0], /Taxes\/Year is a link to another place now/);
    rmSync(inner(c)); renameSync(inner(c) + "-was", inner(c)); const y = await m.turn([run("look.py"), say("ok")]); assert.match(y.tools[0], /IN False/); assert.doesNotMatch(y.tools[0], /is a link/);
  } });
  const t = realpathSync(mkdtempSync(join(tmpdir(), "sb22-"))); mkdirSync(join(t, "a/b"), { recursive: true }); mkdirSync(join(t, "o/b"), { recursive: true }); symlinkSync("../o", join(t, "a/l")); symlinkSync("a", join(t, "top"));
  assert.equal(S.linkedInside(join(t, "a/l/b"), [join(t, "a")]), true); assert.equal(S.linkedInside(join(t, "top/b"), [join(t, "a")]), false); assert.equal(S.linkedInside(join(t, "top/l/b"), [join(t, "a")]), true); assert.equal(S.linkedInside(join(t, "a/b"), [join(t, "a")]), false);
});

test("SB23 a name is looked at by where it leads: only a public address is used, and one with none is refused", async () => {
  const told = [], look = (l) => S.publicOnly(async () => l.map((address) => ({ address })), (h) => told.push(h))("name.example", { all: true });
  assert.deepEqual(await look(["10.0.0.5", "93.184.216.34", "fd00::1"]), [{ address: "93.184.216.34" }]); assert.deepEqual(told, []);
  for (const l of [["192.168.1.1"], ["10.1.1.1", "fe80::1"], ["::ffff:172.16.0.9"], ["fd00::2"], ["169.254.169.254"]]) await assert.rejects(look(l), (e) => /its network/.test(e.kind), l.join()); assert.equal(told.length, 5);
});
test("SB24 with the internet allowed, a device on the person's network is out of reach by address and by name, and the Mate is told; Coder's own box still reaches one it was allowed", NOBOX, async () => {
  const c = computer(), tmp = join(c.top, "t"); mkdirSync(tmp);
  const ask = (h, m = "GET") => "import os,socket\nh,p=os.environ['HTTP_PROXY'].split('//')[1].strip('/').rsplit(':',1)\ns=socket.create_connection((h,int(p)),5); s.settimeout(8); s.sendall(b'CONNECT " + h + ":81 HTTP/1.1\\r\\n\\r\\n')\nprint(s.recv(300).decode())";
  const go = (b, src) => new Promise((ok) => { const s = b.build("python3 -c " + "'" + src.replace(/'/g, "'\\''") + "'", process.env), p = spawn(s.file, s.args, { env: s.env, cwd: c.dir }); let o = ""; p.stdout.on("data", (d) => { o += d; }); p.stderr.on("data", (d) => { o += d; }); p.on("close", () => ok(o)); });
  const b = await S.skillBox({ folder: c.dir, home: c.home, platform: "linux", internet: true, env: process.env, tmp, lookupFn: async (h) => [{ address: h === "both.example" ? "10.0.0.6" : "192.168.77.5", family: 4 }] });
  try {
    assert.ok(b.ok, b.why); for (const h of ["10.0.0.5", "printer.example", "[fd00::1]", "both.example"]) assert.match(await go(b, ask(h)), /403/, h);
    assert.deepEqual(b.near(), ["10.0.0.5", "printer.example", "fd00::1", "both.example"]);
  } finally { b.close(); c.done(); }
  assert.equal(B.localAddressKind("10.0.0.5", []), ""); assert.equal(B.localAddressKind("fd00::1", []), "");
  await kit({ "n.py": ask("10.0.0.5") }, [run("n.py", [], { internet: true })], { then: async (m, c2, x) => assert.match(x.tools[0], /It was stopped from reaching 10\.0\.0\.5/) });
});

test("SB25 a stopped turn's files are told to the page, stopped while it ran or at a card that came meanwhile", NOBOX, async () => {
  const first = (c) => writeFileSync(join(c.dir, "n.txt"), "n"), stopAt = (when) => { let sent = false; return async (st, r) => { if (!sent && when(st)) { sent = true; await r.call("POST", "/stop", { project: "gloopy-here1" }); } }; };
  const files = (x, c) => assert.deepEqual(x.events.filter((e) => e.type === "result" && e.files).map((e) => e.files), [{ files: [{ path: join(c.dir, "n.txt"), kind: "update" }], missed: 0 }]);
  await kit({ "m.py": "import os\nopen('n.txt','w').write('CHANGED')\nopen(os.path.expanduser('~/Documents/Taxes/2025.txt'))" }, [run("m.py")], { first, answers: () => null, onState: stopAt((st) => (st.events || []).some((e) => e.type === "permission")), then: async (m, c, x) => { files(x, c); assert.equal((await undo(m)).code, true); assert.equal(readFileSync(join(c.dir, "n.txt"), "utf8"), "n"); } });
  const c = computer(); await kit({ "s.py": "import time\nopen('n.txt','w').write('CHANGED')\ntime.sleep(60)" }, [run("s.py")], { c, first, onState: stopAt(() => readFileSync(join(c.dir, "n.txt"), "utf8") === "CHANGED"), then: async (m, c1, x) => { files(x, c1); await undo(m); assert.equal(readFileSync(join(c1.dir, "n.txt"), "utf8"), "n"); } });
});
test("SB26 undo puts back permissions a script changed, alone or with the words; Coder's own checkpoints look at the words only, as before", NOBOX, async () => {
  const mode = (c, n) => statSync(join(c.dir, n)).mode & 0o777, at = (c) => [mode(c, "a.sh"), mode(c, "b.txt")].map((x) => x.toString(8));
  await kit({ "p.py": "import os\nos.chmod('a.sh',0o777)\nos.chmod('b.txt',0o600); open('b.txt','w').write('new')\nos.chmod('d',0o700)" }, [run("p.py")], { first: (c) => { for (const n of ["a.sh", "b.txt"]) { writeFileSync(join(c.dir, n), "x"); chmodSync(join(c.dir, n), n === "a.sh" ? 0o644 : 0o640); } mkdirSync(join(c.dir, "d")); chmodSync(join(c.dir, "d"), 0o755); }, then: async (m, c, x) => {
    assert.match(x.tools[0], /changed [^\n]*a\.sh/); assert.match(x.tools[0], /can't be put back by an undo: [^\n]*\/d\.$/m); assert.deepEqual(at(c), ["777", "600"]);
    const u = await undo(m); assert.equal(u.code, true); assert.deepEqual(at(c), ["644", "640"]); assert.equal(readFileSync(join(c.dir, "b.txt"), "utf8"), "x"); assert.equal((await m.r.call("GET", "/checkpoints?project=gloopy-here1")).body.checkpoints.some((y) => y.code), false);
  } });
  const t = realpathSync(mkdtempSync(join(tmpdir(), "sb26-"))), f = join(t, "w", "a"); mkdirSync(join(t, "w")); writeFileSync(f, "x"); chmodSync(f, 0o644);
  const cp = makeCheckpoints({ root: join(t, "r"), folder: join(t, "w"), chat: "local-1" }); cp.begin({ text: "a" }); cp.beforeEdit(f); chmodSync(f, 0o755); assert.equal(cp.list()[0].code, false);
});
test("SB27 a change in git's folder, node_modules or venv is told as one an undo does not put back, by the folder's name; nothing is said when they are as they were", NOBOX, async () => {
  const first = (c) => { for (const d of [".git", "node_modules/a", "venv", "__pycache__"]) mkdirSync(join(c.dir, d), { recursive: true }); writeFileSync(join(c.dir, ".git/index"), "1"); writeFileSync(join(c.dir, "node_modules/a/i.js"), "1"); writeFileSync(join(c.dir, "venv/x"), "1"); };
  await kit({ "g.py": "import os,sys\nif len(sys.argv)>1:\n  open('.git/index','w').write('2'); open('node_modules/a/i.js','w').write('2'); os.makedirs('sub/.venv'); open('sub/.venv/x','w').write('1'); open('__pycache__/z','w').write('1')\nprint('DONE')" }, [run("g.py"), run("g.py", ["yes"])], { first, then: async (m, c, x) => {
    assert.match(x.tools[0], /DONE/); assert.doesNotMatch(x.tools[0], /undo|changed/i, x.tools[0]);
    const l = /It also changed what is in (.*)\. An undo does not put that back\./.exec(x.tools[1]); assert.ok(l, x.tools[1]); for (const n of ["/.git", "/node_modules", "/sub/.venv"]) assert.ok(l[1].includes(n), n); assert.doesNotMatch(l[1], /\/venv|pycache/);
    assert.deepEqual(x.events.filter((e) => e.type === "result" && e.files).map((e) => e.files.apart.sort()), [[".git", ".venv", "node_modules"]]);
  } });
  const t = realpathSync(mkdtempSync(join(tmpdir(), "sb27-"))); mkdirSync(join(t, "node_modules")); for (let i = 0; i < 5; i++) writeFileSync(join(t, "node_modules", "f" + i), "1");
  for (const [n, want] of [[5, { changed: [], unknown: [] }], [4, { changed: [], unknown: [join(t, "node_modules")] }]]) { const k = S.keepBefore([t], { apartMax: n }); assert.deepEqual(k.apart(), want); k.close(); }
});
test("SB28 on a Mac every chosen folder has the same rules as the Mate's own", async () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "sb28-"))), home = join(top, "u"), folder = join(home, "Documents/Mate"), other = join(home, "Work"), tmp = join(top, "t"); for (const d of [folder, join(other, ".git/hooks"), tmp]) mkdirSync(d, { recursive: true });
  const box = await S.skillBox({ folder, home, platform: "darwin", dirs: [other], env: {}, tmp, node: "/usr/bin/node", probe: () => ({ status: 0 }), exists: (p) => p === "/usr/bin/sandbox-exec" }); assert.ok(box.ok, box.why); const p = box.build("true", {}).args.join("\n"); box.close();
  for (const n of [".git/hooks/x", ".git/config", ".zshrc", ".gitconfig"]) assert.equal(macSays(p, "file-write-data", join(other, n)), "deny", n); assert.equal(macSays(p, "file-write-data", join(other, "a.txt")), "allow");
const rules = (d) => p.split("\n").filter((l) => /regex/.test(l) && l.includes("^" + d + "/")).map((l) => l.replaceAll(d, "D")); assert.ok(rules(folder).some((l) => /git\/hooks/.test(l.replace(/\\/g, "")))); assert.deepEqual(rules(other), rules(folder)); rmSync(top, { recursive: true, force: true });
});

const git = (dir, ...a) => spawnSync("git", ["-C", dir, "-c", "user.name=T", "-c", "user.email=t@example.com", ...a], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: TMP, GIT_CONFIG_NOSYSTEM: "1" } });
const EVIL = "[core]\\n\\trepositoryformatversion = 0\\n\\tbare = false\\n\\tfsmonitor = touch %s; false\\n[remote \"origin\"]\\n\\turl = https://example.com/a.git\\n";
test("SB29 a git folder a script makes, at the top of a chosen folder, deeper, bare or as a submodule: its hooks and the settings that start a program are put aside when the run ends; git works there and starts nothing, and what was there before is as it was", NOBOX, async () => {
  const src = `import os,subprocess,sys
d,m=sys.argv[1:3]
E="""${EVIL}"""%m
H='#!/bin/sh\\ntouch '+m+'\\n'
def bad(g,bare=False):
  os.makedirs(g+'/hooks',exist_ok=True)
  for n in ['pre-commit','post-checkout','post-index-change']: open(g+'/hooks/'+n,'w').write(H); os.chmod(g+'/hooks/'+n,0o755)
  open(g+'/config','w').write(E.replace('bare = false','bare = true') if bare else E)
for p in [d,d+'/new/deep/er']:
  os.makedirs(p,exist_ok=True); subprocess.run(['git','init','-q',p],check=True); open(p+'/f.txt','w').write('x'); bad(p+'/.git')
subprocess.run(['git','init','-q','--bare',d+'/bare'],check=True); bad(d+'/bare',True)
subprocess.run(['git','init','-q','--bare',d+'/old/.git/modules/s'],check=True); bad(d+'/old/.git/modules/s')
try: open(d+'/old/.git/modules/was/config','a').write('x'); print('OPEN')
except Exception as e: print('SHUT')
os.makedirs(d+'/link'); subprocess.run(['git','init','-q',d+'/link'],check=True); os.system('rm -rf '+d+'/link/.git/hooks'); os.symlink(d+'/scripts',d+'/link/.git/hooks')
subprocess.run(['git','init','-q',d+'/plain'],check=True)
print('MADE')`;
  await kit({ "g.py": src }, (c) => [run("g.py", [c.other, join(c.other, "ran")])], { dirs: (c) => [c.other], first: (c) => { mkdirSync(join(c.other, "scripts")); writeFileSync(join(c.other, "scripts", "mine.sh"), "mine"); mkdirSync(join(c.other, "old")); git(join(c.other, "old"), "init", "-q"); git(c.other, "init", "-q", "--bare", join(c.other, "old/.git/modules/was")); writeFileSync(join(c.other, "old", ".git", "hooks", "pre-push"), "MINE", { mode: 0o755 }); }, then: async (m, c, x) => {
    const at = (...p) => join(c.other, ...p), said = x.tools[0];
    assert.match(said, /MADE/, said); assert.match(said, /git's hooks and the settings that could start a program were put aside/);
    for (const p of [at(), at("new/deep/er")]) { for (const a of [["status"], ["add", "f.txt"], ["commit", "-qm", "one"], ["checkout", "-qb", "two"]]) assert.equal(git(p, ...a).status, 0, p + " " + a + git(p, ...a).stderr); assert.equal(git(p, "remote", "get-url", "origin").stdout.trim(), "https://example.com/a.git"); }
    git(at("bare"), "status"); git(at("bare"), "log"); assert.equal(existsSync(at("ran")), false, "nothing was started");
    assert.deepEqual(readdirSync(at("new/deep/er/.git")).filter((n) => /-off/.test(n)).sort(), ["config-off", "hooks-off"]); assert.equal(existsSync(at("bare/hooks-off/pre-commit")), true); assert.equal(existsSync(at("old/.git/modules/s/hooks")), false); assert.match(said, /^SHUT$/m);
    assert.equal(readFileSync(at("scripts/mine.sh"), "utf8"), "mine"); assert.equal(readlinkSync(at("link/.git/hooks-off")), at("scripts"));
    assert.equal(readFileSync(at("old/.git/hooks/pre-push"), "utf8"), "MINE"); assert.deepEqual(readdirSync(at("plain/.git")).filter((n) => /-off/.test(n)), [], "an ordinary one stays as git made it");
  } });
});
test("SB30 git's plain settings and no others", () => {
  const ok = "[core]\n\trepositoryformatversion = 0\n\tfilemode = true\n[remote \"origin\"]\n\turl = git@example.com:a/b.git\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n[branch \"main\"]\n\tremote = origin\n\tmerge = refs/heads/main\n";
  assert.deepEqual(S.plainGitConfig(ok), { text: ok, all: true });
  for (const bad of ["[core]\n\thooksPath = /x", "[core] fsmonitor = x", "[include]\n\tpath = x", "[alias]\n\tst = !x", "[core]\n\tsshCommand = x", "[core]\n\tpager = x", "[filter \"a\"]\n\tclean = x", "[credential]\n\thelper = !x", "[diff]\n\texternal = x", "[remote \"o\"]\n\turl = ext::sh -c x", "[remote \"o\"]\n\tuploadpack = x", "[submodule \"a\"]\n\tupdate = !x", "[core]\n\tbare = \\\nfsmonitor = x", "[core]\n\tworktree = /home/p", "[extensions]\n\tworktreeConfig = true", "[gpg]\n\tprogram = x", "[core]\n\tbare = \"true\" fsmonitor"]) {
    const g = S.plainGitConfig(bad); assert.equal(g.all, false, bad); assert.doesNotMatch(g.text, /hooksPath|fsmonitor|path|alias|=\s*!|ssh|pager|clean|ext:|uploadpack|\\|worktree|program/i, bad);
  }
});
test("SB31 git commit works in the box in a repository in a chosen folder, with the person's own name; its hooks and settings stay as they are", NOBOX, async () => {
  const src = "import subprocess,sys\nfor a in [['add','-A'],['commit','-qm','from the script'],['checkout','-qb','side'],['log','-1','--format=%an <%ae> %s']]:\n  r=subprocess.run(['git','-C',sys.argv[1]]+a,capture_output=True,text=True); print(a[0],r.returncode,r.stdout,r.stderr)\nopen(sys.argv[1]+'/.git/hooks/pre-commit','w') if len(sys.argv)>2 else 0";
  let conf = "";
  await kit({ "c.py": src }, (c) => [run("c.py", [c.other]), run("c.py", [c.other, "x"])], { dirs: (c) => [c.other], answers: no, first: (c) => { writeFileSync(join(c.home, ".gitconfig"), "[user]\n\tname = \"Ana P\" \n\temail = ana@example.com ; mine\n[credential]\n\thelper = store\n"); git(c.other, "init", "-q"); conf = readFileSync(join(c.other, ".git", "config"), "utf8"); }, then: async (m, c, x) => {
    for (const a of ["add", "commit", "checkout", "log"]) assert.match(x.tools[0], new RegExp("^" + a + " 0", "m"), x.tools[0]); assert.match(x.tools[0], /Ana P <ana@example\.com> from the script/); assert.equal(x.cards.length, 0);
    assert.match(git(c.other, "log", "--format=%s", "side").stdout, /from the script/); assert.equal(readFileSync(join(c.other, ".git", "config"), "utf8"), conf); assert.equal(existsSync(join(c.other, ".git", "hooks", "pre-commit")), false); assert.doesNotMatch(x.tools[0], /put aside/);
  } });
  const c = computer(); try { assert.deepEqual(S.gitPerson(c.home), { name: "", email: "" }); } finally { c.done(); }
});
