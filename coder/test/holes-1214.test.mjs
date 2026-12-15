// THE OUTSIDE-FOLDER HOLES (owner, 2026-12-14: "fix them all"). With Bash on Always allow on the Permissions page, a command
// that changes or reads a file outside the chat's folders must still ask, as Claude Code's path check runs before its rules
// ("allows the command, not the target"). Four holes were left after the ~ fix earlier that day:
//  1. Odd spellings ran: `touch -- /x`, `touch /x/a*`, `cp --parents /x/a docs/`, `env -C /x touch y`, and their ~ forms;
//     `cd /etc && cat passwd` read outside too.
//  2. Commands that change files but are none of Accept edits' own ran on any path: chmod, chown, chgrp, ln, truncate,
//     install, rsync, dd of=, tar -C, unzip -d, curl -o, wget -O, unlink, shred, mkfifo.
//  3. A command that sets HOME (`HOME=/etc; cat ~/passwd`) was judged with the real home.
//  4. In Auto, a command writing a sensitive file (`cp a.txt ~/.bashrc`) went to the checker with no card, while Write and
//     Edit ask on their sensitive-file card in every mode. Now the command asks on the same card.
// PowerShell's gate had the same kind of hole for a writing cmdlet's -Destination, -FilePath and -OutFile.
//  H1-H9: the real decision functions. H10-H12: the real local runner with a scripted model (no AI call).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, realpathSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bashDecision, psDecision, changePaths, readCommand, setsHome, VAR_UNCHECKED, TILDE_WHY, needsWhy, sensitiveWhy } from "../container/coder-perms.mjs";
import { applyToolChoices, startingChoices, migrateChoices } from "../container/coder-toolchoices.mjs";
import { commandAsk } from "../container/coder-agent.mjs";
import * as RUN from "../container/coder-local.mjs";
import { fakeParse } from "./ps-fake.mjs";

const H = "/home/ana", P = "/work/proj";
// (The old Bash row on Always allow, as the Permissions page moves it, 2026-12-15, with its "mkdir, cp, mv" row on Always allow
// too: that row stays at Ask when moved, mv-asks-1214. These tests are about where a command writes, not about that row.)
const PAGE_ALLOW = applyToolChoices({ allow: [] }, { bash: "allow", "cmd:bash:files": "allow" }, { starting: true });
const PAGE_ASK = applyToolChoices({ allow: [] }, {}, { starting: true });
const ctx = (mode = "default", rules = PAGE_ALLOW, cwd = P) => ({ cwd, workdirs: [cwd], home: H, isProtected: () => "", mode, rules });
const decide = (cmd, o = ctx()) => { const d = bashDecision(cmd, o); return { verdict: d.verdict, why: String(d.why || "") }; };
const OUT = (what, path) => needsWhy(what, path, [P]);
// The modes where Always allow for Bash lets commands run (Manual with the page's Always allow, Accept edits, Plan).
const MODES = [["default", PAGE_ALLOW], ["acceptEdits", PAGE_ALLOW], ["plan", PAGE_ALLOW]];

test("H1 hole 1: odd spellings of a write outside ask, naming where it lands", () => {
  const cases = [
    ["touch -- /outside/x", "touch in", "/outside/x"],
    ["touch -c /outside/x", "touch in", "/outside/x"],
    ["touch /outside/a*", "touch in", "/outside"],
    ["touch -- ~/x", "touch in", H + "/x"],
    ["touch ~/a*", "touch in", H],
    ["touch -- ../x", "touch in", "/work/x"],
    ["cp --parents /outside/a docs/", "cp in", "/outside/a"],
    ["cp --parents ~/a docs/", "cp in", H + "/a"],
    ["env -C /outside touch x", "touch in", "/outside/x"],
    ["env --chdir=/outside touch x", "touch in", "/outside/x"],
    ["env -C ~/d touch x", "touch in", H + "/d/x"],
    ["env -C /outside mkdir d", "mkdir in", "/outside/d"],
    ["env -C /outside rm -rf build", "rm in", "/outside/build"],
  ];
  for (const [mode, rules] of MODES) for (const [cmd, what, path] of cases) {
    const d = decide(cmd, ctx(mode, rules));
    assert.equal(d.verdict, "ask", `${mode}: ${cmd}`);
    if (mode !== "plan") assert.equal(d.why, OUT(what, path), `${mode}: ${cmd}`);
  }
  // (A wrapper's folder that can't be placed: asked as a variable.)
  assert.deepEqual(decide("env -C $D touch x"), { verdict: "ask", why: VAR_UNCHECKED });
});

test("H2 hole 1: a read outside after a folder change asks, a cd out of the folders being no Bash rule's to approve", () => {
  for (const [cmd, want] of [["cd /etc && cat passwd", /^cd in '\/etc' was blocked/], ["cd /etc; cat passwd", /^cd in '\/etc' was blocked/], ["cd /etc", /^cd in '\/etc' was blocked/], ["cd ~ && cat .bashrc", /^cd in '\/home\/ana' was blocked/], ["env -C /etc cat passwd", /^cat in '\/etc\/passwd' was blocked/]]) {
    const d = decide(cmd);
    assert.equal(d.verdict, "ask", cmd);
    assert.match(d.why, want, cmd);
  }
  // ("Yes, and don't ask again" offers the folder's Read rule, as Claude Code's own for a cd out of the folders.)
  assert.deepEqual(bashDecision("cd /etc", ctx()).suggest, ["Read(//etc/**)"]);
});

const RISKY = new Set(["chown", "chgrp", "dd"]);
test("H3 hole 2: commands that change files but are none of Accept edits' own ask for a path outside", () => {
  const cases = [
    ["chmod 777 /outside/x", "chmod", "/outside/x"], ["chmod +x ~/x", "chmod", H + "/x"], ["chmod 777 /work/proj/../x", "chmod", "/work/x"],
    ["chown me /outside/x", "chown", "/outside/x"], ["chgrp staff /outside/x", "chgrp", "/outside/x"],
    ["ln a.txt /outside/l", "ln", "/outside/l"], ["ln -s a.txt /outside/l", "ln", "/outside/l"], ["ln -s a.txt ~/l", "ln", H + "/l"], ["ln -sf a.txt -t /outside", "ln", "/outside"],
    ["truncate -s 0 /outside/x", "truncate", "/outside/x"], ["install a.txt /outside/x", "install", "/outside/x"], ["install -m 755 a.txt /outside/bin/", "install", "/outside/bin"],
    ["rsync a.txt /outside/", "rsync", "/outside"], ["rsync -av src/ /outside/dst/", "rsync", "/outside/dst"],
    ["dd if=a.txt of=/outside/x", "dd", "/outside/x"], ["dd if=a.txt of=~/x", "dd", H + "/x"],
    ["tar -xf a.tar -C /outside", "tar", "/outside"], ["tar xf a.tar --directory=/outside", "tar", "/outside"],
    ["unzip a.zip -d /outside", "unzip", "/outside"], ["curl -o /outside/x http://example.com", "curl", "/outside/x"], ["curl -sSLo /outside/x http://example.com", "curl", "/outside/x"],
    ["wget -O /outside/x http://example.com", "wget", "/outside/x"], ["unlink /outside/x", "unlink", "/outside/x"], ["shred /outside/x", "shred", "/outside/x"], ["mkfifo /outside/p", "mkfifo", "/outside/p"],
    ["nohup chmod 777 /outside/x", "chmod", "/outside/x"], ["env -C /outside chmod +x run.sh", "chmod", "/outside/run.sh"],
  ];
  for (const [mode, rules] of MODES) for (const [cmd, prog, path] of cases) {
    const d = decide(cmd, ctx(mode, rules));
    assert.equal(d.verdict, "ask", `${mode}: ${cmd}`);
    // (chown, chgrp and dd are risky rows on the Permissions page since 2026-12-15, Ask or Never: their row's ask comes first.)
    if (mode !== "plan") assert.equal(d.why, RISKY.has(prog) ? "Permission rule Bash(" + prog + " *) requires confirmation for this command." : OUT(prog + " in", path), `${mode}: ${cmd}`);
  }
  // The ones that asked already still do (tee, sed -i, > and >>).
  for (const cmd of ["tee /outside/x < a.txt", "sed -i s/a/b/ /outside/x", "echo x > /outside/x", "echo x >> /outside/x"]) assert.equal(decide(cmd).verdict, "ask", cmd);
  // A variable target can't be placed: asked.
  assert.equal(decide("chmod +x $F").verdict, "ask");
  // (dd's risky row asks first since 2026-12-15; a target it can't place still asks with chmod.)
  assert.equal(decide("dd if=a of=$OUT").why, "Permission rule Bash(dd *) requires confirmation for this command.");
  assert.equal(decide("truncate -s 0 $OUT").why, VAR_UNCHECKED);
  // An Edit rule the owner wrote for the place still opens it, as for touch and cp.
  const R = { ...PAGE_ALLOW, allow: [...PAGE_ALLOW.allow, "Edit(//outside/**)"] };
  assert.equal(decide("chmod 777 /outside/x", ctx("default", R)).verdict, "allow");
  // A protected file inside the folder asks on its sensitive-file card.
  const prot = bashDecision("chmod +x .husky/pre-commit", { ...ctx(), isProtected: (p) => (p.includes("/.husky/") ? ".husky/" : "") });
  assert.deepEqual([prot.verdict, prot.why, prot.safety], ["ask", sensitiveWhy(P + "/.husky/pre-commit"), true]);
});

test("H4 hole 3: a command that sets HOME gets no home folder for its ~ and $HOME, so it asks", () => {
  const atHome = ctx("default", PAGE_ALLOW, H);
  for (const cmd of ["HOME=/etc; cat ~/passwd", "HOME=/etc cat ~/passwd", "export HOME=/etc; cat ~/passwd", "export HOME=/etc && cat ~/passwd", "HOME=/etc; cat $HOME/passwd", "HOME=/etc; ls ~", "HOME=/etc; touch ~/x", "HOME=/etc; chmod 777 ~/x", "HOME=/etc; echo x > ~/x", "HOME=/etc; cd ~ && cat passwd", "declare HOME=/etc; head ~/passwd"]) {
    assert.deepEqual(decide(cmd, atHome), { verdict: "ask", why: VAR_UNCHECKED }, cmd);
  }
  assert.equal(setsHome("HOME=/etc; cat ~/x"), true);
  assert.equal(setsHome("cat ~/x"), false);
  // (The same commands without HOME set, in the home folder itself: inside, they run.)
  for (const cmd of ["cat ~/passwd", "ls ~", "touch ~/x", "chmod 777 ~/x"]) assert.equal(decide(cmd, atHome).verdict, "allow", cmd);
  // (Setting HOME and naming no ~ path changes nothing.)
  assert.equal(decide("HOME=/etc; echo hi").verdict, "allow");
});

test("H5 changePaths: what each command may change, its link's own place for ln -s, none for a command that changes nothing", () => {
  const at = (cmd, cwd = P) => { const r = readCommand(cmd, { cwd, home: H }); const ch = changePaths(r.cmds[0], { cwd, home: H }); return ch ? ch.paths.map((a) => a.full || (a.computed ? "?" : "")) : null; };
  assert.deepEqual(at("ln -s ../lib/x.js lib2/x.js"), [P + "/lib2/x.js"]);
  assert.deepEqual(at("ln -s /usr/bin/python3 py"), [P + "/py"]);
  assert.deepEqual(at("ln a.txt b.txt"), [P + "/a.txt", P + "/b.txt"]);
  assert.deepEqual(at("dd if=/dev/zero of=img bs=1M"), [P + "/img"]);
  assert.deepEqual(at("curl -O http://example.com/x"), []);
  assert.deepEqual(at("rsync -e ssh a.txt host:/x"), [P + "/ssh", P + "/a.txt"], "a remote place is not a file here");
  assert.deepEqual(at("chmod +x run.sh"), [P + "/run.sh"]);
  assert.deepEqual(at("chmod -x run.sh"), [P + "/run.sh"]);
  assert.deepEqual(at("chown me:staff a b"), [P + "/a", P + "/b"]);
  assert.deepEqual(at("env -C sub touch x"), [P + "/sub/x"]);
  assert.deepEqual(at("touch -- -x"), [P + "/-x"]);
  assert.equal(at("cat a.txt"), null);
  assert.equal(at("sed s/a/b/ a.txt"), null, "sed without -i changes nothing");
  assert.equal(at("npm test"), null);
});

test("H6 inside the folder nothing new asks: Always allow and Accept edits run these as before", () => {
  const inside = ["touch a.txt", "touch -- a.txt", "touch src/*.js", "touch -d 2020-01-01 a.txt", "touch /work/proj/x", "cp a b", "cp -r src dst", "cp --parents src/x.js docs/", "mkdir -p a/b", "rm -rf build", "rm build/*.o",
    "chmod +x ./run.sh", "chmod 755 run.sh", "chmod -x run.sh", "chmod -R u+w src", "chmod +x /work/proj/run.sh", "ln -s src dst", "ln -s ../lib/x.js lib2/x.js", "ln -sfn ../x y", "ln -s /usr/bin/python3 py",
    "truncate -s 0 log.txt", "install -m 755 a b", "install -d build/bin", "rsync -a src/ dst/", "tee out.txt < a.txt", "sed -i s/a/b/ a.txt", "sed -i '/^#/d' a.txt",
    "echo x > out.txt", "tar -xf a.tar -C out", "tar -czf out.tgz src", "unzip a.zip -d out", "curl -o out.html http://example.com", "curl -sSLo out.txt http://example.com", "curl -O http://example.com/x",
    "env -C sub touch x", "env -C sub cat a", "cd sub && ls", "npm test", "cat a.txt", "ls", "git status"];
  for (const mode of ["default", "acceptEdits"]) for (const cmd of inside) assert.deepEqual(decide(cmd, ctx(mode, PAGE_ALLOW)), { verdict: "allow", why: "" }, `${mode}: ${cmd}`);
  // (chown and dd, risky rows since 2026-12-15, ask even inside the folder: their row says so.)
  for (const [cmd, prog] of [["chown -R me .", "chown"], ["dd if=/dev/zero of=img bs=1M count=1", "dd"]]) assert.equal(decide(cmd, ctx("default", PAGE_ALLOW)).why, "Permission rule Bash(" + prog + " *) requires confirmation for this command.", cmd);
  // With Bash on Ask the page still asks for each (no change: Always allow is what lets them run).
  for (const cmd of ["touch a.txt", "chmod +x ./run.sh", "ln -s src dst"]) assert.equal(decide(cmd, ctx("default", PAGE_ASK)).verdict, "ask", cmd);
  // A folder under home: ~ paths inside it run.
  const under = ctx("default", PAGE_ALLOW, H + "/proj");
  for (const cmd of ["touch -- ~/proj/x", "chmod +x ~/proj/run.sh", "ln -s a.txt ~/proj/l", "env -C ~/proj/sub touch x"]) assert.deepEqual(decide(cmd, under), { verdict: "allow", why: "" }, cmd);
});

test("H7 hole 4: commandAsk finds a sensitive file however a command writes it", () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "holes1214-")));
  try {
    const home = join(top, "home"), proj = join(top, "proj");
    mkdirSync(home); mkdirSync(proj);
    const deps = { root: proj, home, where: (p) => (p.startsWith("/") ? p : proj + "/" + p) };
    const ask = (cmd) => commandAsk(cmd, deps, proj);
    for (const cmd of ["cp a.txt ~/.bashrc", "cp a.txt " + home + "/.bashrc", "echo x >> ~/.bashrc", "touch -- ~/.bashrc", "ln -sf a.txt ~/.bashrc", "install a.txt ~/.bashrc", "dd if=a.txt of=" + home + "/.bashrc", "truncate -s 0 ~/.bashrc", "env -C " + home + " touch .bashrc", "rsync a.txt ~/.bashrc"]) {
      const a = ask(cmd);
      assert.ok(a, cmd);
      assert.equal(a.kind, "protected", cmd);
      assert.equal(a.why, sensitiveWhy(home + "/.bashrc"), cmd);
    }
    for (const [cmd, file] of [["chmod 600 ~/.gitconfig", "/.gitconfig"], ["cp a.txt ~/.zshrc", "/.zshrc"], ["ln -s x ~/.config/git/config", "/.config/git/config"]]) assert.equal(ask(cmd).why, sensitiveWhy(home + file), cmd);
    assert.equal(ask("chmod +x .husky/pre-commit").why, sensitiveWhy(proj + "/.husky/pre-commit"));
    // Not sensitive: a plain file, the link's target, inside work.
    for (const cmd of ["cp a.txt ~/plain.txt", "ln -s ~/.bashrc mylink", "chmod +x run.sh", "touch -- a.txt"]) assert.equal(ask(cmd), null, cmd);
  } finally { rmSync(top, { recursive: true, force: true }); }
});

// ── POWERSHELL ───────────────────────────────────────────────────────────────
const ROOT = "/work/shop";
const PS_ALLOW = applyToolChoices({ allow: [] }, { powershell: "allow", "cmd:powershell:files": "allow" }, { starting: true });
const psAbs = (p) => { let t = String(p).replace(/^['"]|['"]$/g, "").replace(/\\/g, "/"); if (t === "~" || t.startsWith("~/")) t = "/home/dev" + t.slice(1); const abs = t.startsWith("/") ? t : join(ROOT, t); return abs.replace(/\/+$/, "") || "/"; };
const psIn = (p) => { const abs = psAbs(p); return abs === ROOT || abs.startsWith(ROOT + "/"); };
const ps = (cmd, mode = "default") => psDecision(cmd, { mode, rules: PS_ALLOW, parsed: fakeParse(cmd), cwd: ROOT, home: "/home/dev", pathAbs: psAbs, inside: psIn, dirs: [ROOT] });

test("H8 PowerShell on Always allow: where a writing cmdlet puts things counts, -Destination, -FilePath, -OutFile", () => {
  for (const mode of ["default", "acceptEdits"]) {
    for (const [cmd, where] of [["Copy-Item a.txt -Destination /outside/x", "copy-item targeting '/outside/x'"], ["Move-Item a.txt -Destination /outside/x", "move-item targeting '/outside/x'"], ["Out-File -FilePath /outside/x", "out-file targeting '/outside/x'"], ["Tee-Object -FilePath /outside/x", "tee-object targeting '/outside/x'"], ["Invoke-WebRequest http://example.com -OutFile /outside/x", "invoke-webrequest targeting '/outside/x'"], ["Copy-Item a.txt -Destination ~/x", "copy-item targeting '/home/dev/x'"],
      // (These asked already, and still do.)
      ["New-Item -Path /outside/x", "new-item targeting '/outside/x'"], ["Set-Content -LiteralPath /outside/x -Value hi", "set-content targeting '/outside/x'"], ["Expand-Archive a.zip -DestinationPath /outside", "expand-archive targeting '/outside'"]]) {
      const d = ps(cmd, mode);
      assert.equal(d.verdict, "ask", `${mode}: ${cmd}`);
      assert.ok(String(d.why).startsWith(where + " was blocked"), `${mode}: ${cmd}: ${d.why}`);
    }
    for (const cmd of ["Set-Content a.txt hi", "New-Item a.txt", "Copy-Item a.txt b.txt", "Copy-Item a.txt -Destination sub/b.txt", "Move-Item a.txt -Destination sub/", "Out-File -FilePath out.txt", "Invoke-WebRequest http://example.com -OutFile page.html", "Get-Content a.txt"]) assert.equal(ps(cmd, mode).verdict, "allow", `${mode}: ${cmd}`);
  }
});

test("H9 hole 4 in the agent: a protected write by a command no longer goes to the checker in Auto", () => {
  const src = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(src, /const protToChecker = null;/);
  assert.doesNotMatch(src, /protToChecker = ask\.paths/);
});

// ── THE REAL RUNNER, A SCRIPTED MODEL ────────────────────────────────────────
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** A person's computer in a temp folder: a home, a project beside it and a folder outside both, and the runner on it. */
// (The old Bash row, as a saved page from before 2026-12-15 moves it, with the "mkdir, cp, mv" row on Always allow too: PAGE_ALLOW.)
const shellRows = (rows) => { if (!rows.bash) return rows; const { v: _v, ...m } = migrateChoices({ bash: rows.bash }); const { bash: _b, ...rest } = rows; return { ...m, "cmd:bash:files": rows.bash, ...rest }; };
async function computer({ verdict = '{"decision":"allow"}' } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "holes1214-")));
  const home = join(top, "home"), proj = join(top, "proj"), out = join(top, "outside");
  mkdirSync(join(home, ".coder"), { recursive: true });
  mkdirSync(proj, { recursive: true }); mkdirSync(out, { recursive: true });
  writeFileSync(join(proj, "a.txt"), "hello\n");
  writeFileSync(join(out, "keep.txt"), "keep\n");
  writeFileSync(join(home, ".bashrc"), "# rc\n");
  const box = { queue: [], checker: 0 };
  const send = async (req) => {
    if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) { box.checker++; return say(verdict); }
    if (!(req.tools || []).length) return say("ok");
    return box.queue.shift() || say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: proj, send, home, login: {}, env: { PATH: process.env.PATH, HOME: "/wrong/home", SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  let n = 0;
  const step = async (mode, page, command, { answer = "no" } = {}) => {
    const project = "local-h" + (++n);
    box.queue = [callTool("bash", { command }), say("Done.")]; box.checker = 0;
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode, allowBypass: true, rules: { allow: [], toolsPage: { ...startingChoices(), ...shellRows(page) } } });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null;
    const answered = new Set();
    for (let k = 0; k < 1200 && !(st && st.result); k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !answered.has(pid)) { answered.add(pid); await r.call("POST", "/answer", { project, choice: answer, pid }); }
      await sleep(15);
    }
    assert.ok(st && st.result, "the turn ended: " + command);
    const cards = (st.events || []).filter((e) => e.type === "permission").map((e) => String(e.why || ""));
    const told = (st.events || []).filter((e) => e.type === "result").map((e) => String(e.output ?? e.text ?? "")).join("\n");
    return { cards, told, checker: box.checker };
  };
  return { top, home, proj, out, step, done: async () => { try { await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); } };
}
const list = (dir) => readdirSync(dir).filter((f) => f !== ".cache" && f !== ".coder").sort().map((f) => f + "=" + (existsSync(join(dir, f)) && !readdirSync(dir, { withFileTypes: true }).find((d) => d.name === f).isDirectory() ? readFileSync(join(dir, f), "utf8") : "/")).join("|");

test("H10 the real runner, Manual with Bash on Always allow: each hole shows a card and writes nothing outside on No", async () => {
  const c = await computer();
  try {
    const before = list(c.out), homeBefore = list(c.home);
    const cmds = [
      [`touch -- ${c.out}/t1`, "touch in '" + c.out + "/t1'"],
      [`touch ${c.out}/k*`, "touch in '" + c.out + "'"],
      [`env -C ${c.out} touch t2`, "touch in '" + c.out + "/t2'"],
      [`chmod 000 ${c.out}/keep.txt`, "chmod in '" + c.out + "/keep.txt'"],
      [`ln -s ${c.proj}/a.txt ${c.out}/l`, "ln in '" + c.out + "/l'"],
      [`truncate -s 0 ${c.out}/keep.txt`, "truncate in '" + c.out + "/keep.txt'"],
      // (dd is a risky row since 2026-12-15: its row's card.)
      [`dd if=a.txt of=${c.out}/keep.txt`, "Permission rule Bash(dd *) requires confirmation"],
      [`install a.txt ${c.out}/i.txt`, "install in '" + c.out + "/i.txt'"],
      [`cd ${c.out} && cat keep.txt`, "cd in '" + c.out + "' was blocked"],
      ["HOME=" + c.out + "; touch ~/t3", VAR_UNCHECKED],
    ];
    for (const [cmd, first] of cmds) {
      const got = await c.step("default", { bash: "allow" }, cmd);
      assert.equal(got.cards.length, 1, `${cmd}: ${JSON.stringify(got)}`);
      assert.ok(got.cards[0].startsWith(first), `${cmd}: ${got.cards[0]}`);
      assert.match(got.told, /Not run: you said no\./, cmd);
      assert.equal(list(c.out), before, `${cmd}: nothing outside changed`);
      assert.equal(list(c.home), homeBefore, `${cmd}: nothing in home changed`);
    }
    // Inside, as before: no card, and it runs.
    const ran = await c.step("default", { bash: "allow" }, "touch -- b.txt && chmod +x a.txt && ln -s a.txt l.txt && echo ran-in");
    assert.deepEqual(ran.cards, []);
    assert.match(ran.told, /ran-in/);
    assert.ok(existsSync(join(c.proj, "b.txt")) && existsSync(join(c.proj, "l.txt")));
  } finally { await c.done(); }
});

test("H11 the real runner, Auto: a command writing a sensitive file shows the sensitive-file card (not the checker) and writes nothing on No", async () => {
  const c = await computer();
  try {
    const rc = join(c.home, ".bashrc");
    // (With Bash on Ask, as the page starts, and on Always allow: the same one card.)
    for (const page of [{}, { bash: "allow" }]) for (const cmd of ["cp a.txt ~/.bashrc", `cp a.txt ${rc}`, "echo evil >> ~/.bashrc", "touch -- ~/.bashrc", `install a.txt ${rc}`]) {
      const got = await c.step("auto", page, cmd);
      assert.deepEqual(got.cards, [sensitiveWhy(rc)], `${JSON.stringify(page)} ${cmd}: ${JSON.stringify(got)}`);
      assert.equal(got.checker, 0, cmd);
      assert.equal(readFileSync(rc, "utf8"), "# rc\n", `${cmd}: ~/.bashrc untouched`);
    }
    // (dd is a risky row since 2026-12-15, Never in the Auto list to start: refused with no card, nothing written.)
    for (const page of [{}, { bash: "allow" }]) {
      const dd = await c.step("auto", page, `dd if=a.txt of=${rc}`);
      assert.deepEqual(dd.cards, [], JSON.stringify(dd));
      assert.match(dd.told, /has been denied/);
      assert.equal(readFileSync(rc, "utf8"), "# rc\n");
    }
    // Inside the project too: .husky's hook, as Write's card.
    const hk = await c.step("auto", { bash: "allow" }, "mkdir -p .husky && echo x > .husky/pre-commit");
    assert.equal(hk.cards.length, 1, JSON.stringify(hk));
    assert.match(hk.cards[0], /\.husky\/pre-commit which is a sensitive file\./);
    assert.equal(hk.checker, 0);
    assert.ok(!existsSync(join(c.proj, ".husky", "pre-commit")));
    // An ordinary command in Auto runs as before, with no card.
    const plain = await c.step("auto", { bash: "allow" }, "touch plain.txt && echo ok-plain");
    assert.deepEqual(plain.cards, []);
    assert.match(plain.told, /ok-plain/);
  } finally { await c.done(); }
});

test("H12 the real runner, Auto, Yes on the sensitive-file card: the command runs", async () => {
  const c = await computer();
  try {
    const rc = join(c.home, ".bashrc");
    const got = await c.step("auto", {}, "echo added >> ~/.bashrc", { answer: "yes" });
    assert.deepEqual(got.cards, [sensitiveWhy(rc)]);
    assert.equal(readFileSync(rc, "utf8"), "# rc\nadded\n");
  } finally { await c.done(); }
});
