// A PATH THAT PASSES THROUGH A LINK IS JUDGED BY WHERE IT LANDS (owner, 2026-12-14; the tool audit's YELLOW-3). A link in the
// folder that points outside was refused by read, grep, glob, write and edit ("that path leads outside the project") while the
// same outside file by its own path was read, or written after its card; a link into another of the chat's working folders
// was refused too; and with Edit on Always allow a shell write through such a link went to Auto's checker with no card.
// Claude Code's way (permissions docs, "Symlinks"): "the permission check covers two paths: the one Claude requested and the
// file it resolves to"; "If the path Claude asks to edit or write is itself a symlink, the Edit and Write tools refuse the
// write and direct Claude to the link's target"; a write through a linked folder that "resolves outside the working
// directories … isn't auto-approved in acceptEdits mode. In auto mode, unless an allow rule approves the write, you're
// prompted for it instead of the classifier deciding. The prompt names the path the write resolves to"; "Allow rules: apply
// only when both the requested path and the file it resolves to match".
//  SL1-SL12: the real local runner with a scripted model and real links (no AI call). SL13-SL15: the real loop and functions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, realpathSync, symlinkSync, lstatSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { linkOutWhy } from "../container/coder-perms.mjs";
import { startingChoices, CMD_ROWS } from "../container/coder-toolchoices.mjs";
import { commandAsk, outsideWhy, outsideTold, runCoder } from "../container/coder-agent.mjs";
import { realPath } from "../container/coder-bashcheck.mjs";
import * as RUN from "../container/coder-local.mjs";

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * A person's computer in a temp folder, with real links:
 *   proj/             the working folder (a.txt, sub/in.txt, node_modules as npm and pnpm lay it out)
 *   extra/            a second working folder the person added
 *   outside/          not a working folder (secret.txt, dir/f.txt)
 *   proj/link-out.txt -> outside/secret.txt     proj/linkdir-out   -> outside/dir
 *   proj/link-in.txt  -> sub/in.txt             proj/linkdir-in    -> sub
 *   proj/link-extra.txt -> extra/e.txt          proj/linkdir-extra -> extra
 *   proj/loop-a <-> proj/loop-b                 proj/dangling      -> outside/nothing-here
 * `viaLink`: the project sits behind a linked folder, as macOS's /tmp is a link to /private/tmp, and is opened by the link.
 * `git`: the project is a git repository with one commit (for the chat's own worktree).
 */
async function computer({ viaLink = false, git = false, worktree = false, worktreeLocation = "" } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "sl1214-")));
  const home = join(top, "home");
  mkdirSync(join(top, "private", "tmp"), { recursive: true });
  symlinkSync(join(top, "private", "tmp"), join(top, "tmp"));
  const proj = viaLink ? join(top, "private", "tmp", "proj") : join(top, "proj"), opened = viaLink ? join(top, "tmp", "proj") : proj;
  const outside = join(top, "outside"), extra = join(top, "extra");
  for (const d of [join(home, ".coder"), join(proj, "sub"), join(outside, "dir"), extra, join(proj, "node_modules", ".bin"), join(proj, "node_modules", ".pnpm", "pkg@1", "node_modules", "pkg")]) mkdirSync(d, { recursive: true });
  writeFileSync(join(proj, "a.txt"), "hello\n");
  writeFileSync(join(proj, "sub", "in.txt"), "inside\n");
  writeFileSync(join(outside, "secret.txt"), "secret\n");
  writeFileSync(join(outside, "dir", "f.txt"), "outfile\n");
  writeFileSync(join(extra, "e.txt"), "extra\n");
  writeFileSync(join(proj, "node_modules", ".pnpm", "pkg@1", "node_modules", "pkg", "cli.js"), "cli\n");
  if (git) {
    const g = (...a) => execFileSync("git", a, { cwd: proj, stdio: "pipe", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" } });
    g("init", "-q", "-b", "main"); g("add", "a.txt", "sub/in.txt"); g("commit", "-q", "-m", "start");
  }
  symlinkSync(join(outside, "secret.txt"), join(proj, "link-out.txt"));
  symlinkSync("sub/in.txt", join(proj, "link-in.txt"));
  symlinkSync(join(outside, "dir"), join(proj, "linkdir-out"));
  symlinkSync("sub", join(proj, "linkdir-in"));
  symlinkSync(extra, join(proj, "linkdir-extra"));
  symlinkSync(join(extra, "e.txt"), join(proj, "link-extra.txt"));
  symlinkSync(".pnpm/pkg@1/node_modules/pkg", join(proj, "node_modules", "pkg"));
  symlinkSync("../pkg/cli.js", join(proj, "node_modules", ".bin", "tool"));
  symlinkSync(join(outside, "nothing-here"), join(proj, "dangling"));
  symlinkSync("loop-b", join(proj, "loop-a"));
  symlinkSync("loop-a", join(proj, "loop-b"));
  const box = { queue: [], checker: 0 };
  const send = async (req) => {
    if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) { box.checker++; return say('{"decision":"allow"}'); }
    if (!(req.tools || []).length) return say("ok");
    return box.queue.shift() || say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: opened, extra: [extra], worktree, ...(worktree ? { chat: "sl1214wt", worktreeLocation: worktreeLocation ? join(home, worktreeLocation) : "" } : {}), send, home, login: {}, env: { PATH: process.env.PATH, HOME: "/wrong/home", SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" }, platform: "linux" });
  let n = 0;
  /**
   * One turn that makes the tool calls in `calls` ([name, args]), one a round: the cards it showed (their words), what the
   * chat showed for each call, and how often Auto's checker was asked. `answer`: what each card is answered, in turn.
   */
  // (`readsOff`: Settings, General, "Ask before reading files outside this chat's folders" turned off, sent as the account's
  // page sends it, 2026-12-14; on by default, so a read outside asks first.)
  const step = async (mode, page, calls, { answer = "no", rules = {}, readsOff = false } = {}) => {
    const project = "local-sl" + (++n);
    const list = typeof calls[0] === "string" ? [calls] : calls;
    box.queue = [...list.map(([name, args], i) => callTool(name, args, "c" + (i + 1))), say("Done.")];
    box.checker = 0;
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode, allowBypass: true, searchTools: true, rules: { allow: [], ...rules, toolsPage: { ...startingChoices(), ...(readsOff ? { "folder:outsideRead": "allow" } : {}), ...page } } });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null;
    const answered = [];
    for (let k = 0; k < 1600 && !(st && st.result); k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !answered.includes(pid)) { answered.push(pid); await r.call("POST", "/answer", { project, choice: Array.isArray(answer) ? answer[answered.length - 1] || "no" : answer, pid }); }
      await sleep(15);
    }
    assert.ok(st && st.result, "the turn ended: " + JSON.stringify(calls));
    const cards = (st.events || []).filter((e) => e.type === "permission").map((e) => String(e.why || ""));
    const results = (st.events || []).filter((e) => e.type === "result").map((e) => String(e.output ?? e.text ?? ""));
    return { cards, told: results.join("\n"), last: results[results.length - 1] || "", checker: box.checker };
  };
  return { top, home, proj, outside, extra, step, done: async () => { try { await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); } };
}
// (Glob and Grep: brought in by the turn's searchTools, as Claude Code's --tools names them; automatic since 2026-12-15, they
// are not on Linux otherwise. Bash on Always allow: every ordinary command row and Any other command since 2026-12-15. Reads outside turned off:
// the Permissions page's Folders row on Always allow, where General's switch went.)
const ALLOW = { write: "allow", edit: "allow", notebookedit: "allow", ...Object.fromEntries(CMD_ROWS.filter((r) => r.shell === "Bash" && !r.risky && !r.fixed).map((r) => [r.id, "allow"])) };
const ASKING = ["default", "acceptEdits", "auto"];
const text = (f) => (existsSync(f) ? readFileSync(f, "utf8") : null);

test("SL1 write and edit on a path that is itself a link are refused, its target named, wherever it points; nothing is written", async () => {
  const c = await computer();
  try {
    for (const mode of [...ASKING, "bypassPermissions"]) {
      const out = await c.step(mode, ALLOW, ["write", { path: "link-out.txt", content: "NEW\n" }]);
      assert.deepEqual(out.cards, [], mode + ": no card for a write that is refused");
      assert.equal(out.told, "error: Refusing to write link-out.txt: it is a symbolic link. Write to the link's target path instead: " + join(c.outside, "secret.txt") + ".", mode);
      const ins = await c.step(mode, ALLOW, ["write", { path: "link-in.txt", content: "NEW\n" }]);
      assert.deepEqual(ins, { cards: [], told: "error: Refusing to write link-in.txt: it is a symbolic link. Write to the link's target path instead: sub/in.txt.", last: ins.last, checker: 0 }, mode);
      // (The read first is outside: with Settings, General's switch off it shows no card, so only the edit is judged here.)
      const ed = await c.step(mode, ALLOW, [["read", { path: join(c.outside, "secret.txt") }], ["edit", { path: "link-out.txt", old_string: "secret", new_string: "CHANGED" }]], { readsOff: true });
      assert.deepEqual(ed.cards, [], mode);
      assert.equal(ed.last, "error: Refusing to write link-out.txt: it is a symbolic link. Write to the link's target path instead: " + join(c.outside, "secret.txt") + ".", mode);
      // (A link that leads nowhere, and links in a loop on the way.)
      assert.equal((await c.step(mode, ALLOW, ["write", { path: "dangling", content: "NEW\n" }])).told, "error: Refusing to write dangling: it is a symbolic link. Write to the link's target path instead.", mode);
      assert.match((await c.step(mode, ALLOW, ["write", { path: "loop-a/x.txt", content: "NEW\n" }])).told, /^error: Refusing to write loop-a\/x\.txt: where it leads on disk could not be determined/, mode);
      assert.equal(text(join(c.outside, "secret.txt")), "secret\n");
      assert.equal(text(join(c.proj, "sub", "in.txt")), "inside\n");
      assert.ok(!existsSync(join(c.outside, "nothing-here")));
      assert.ok(lstatSync(join(c.proj, "link-out.txt")).isSymbolicLink());
    }
  } finally { await c.done(); }
});

test("SL2 write under a linked folder that lands outside: one card that names the landing place, with Write on Always allow, in Manual, Accept edits and Auto", async () => {
  const c = await computer();
  try {
    for (const mode of ASKING) for (const [file, was] of [["new.txt", null], ["f.txt", "outfile\n"]]) {
      const typed = join(c.proj, "linkdir-out", file), lands = join(c.outside, "dir", file);
      // (The file that is already there is read first: since 2026-12-14 write does not replace an existing file the chat never
      // read. With "Ask before reading files outside this chat's folders" off, the read shows no card; the one card is the
      // write's. Both together, with the switch on, are SL7's.)
      const write = ["write", { path: "linkdir-out/" + file, content: "NEW\n" }];
      const calls = was === null ? write : [["read", { path: "linkdir-out/" + file }], write];
      const no = await c.step(mode, ALLOW, calls, { answer: "no", readsOff: true });
      assert.deepEqual(no.cards, [linkOutWhy(typed, lands)], `${mode}, ${file}: the card names where the write lands`);
      assert.equal(no.cards[0], `${typed} resolves through a symlink to ${lands}, which is outside the allowed working directories`);
      assert.equal(no.last, "Not run: you said no.");
      assert.equal(no.checker, 0, "a person is asked, not Auto's checker");
      assert.equal(text(lands), was, `${mode}, ${file}: nothing written on No`);
      const yes = await c.step(mode, ALLOW, calls, { answer: "yes", readsOff: true });
      assert.deepEqual(yes.cards, [linkOutWhy(typed, lands)], `${mode}, ${file}`);
      assert.match(yes.last, was === null ? /^File created successfully at: linkdir-out\/new\.txt/ : /^The file linkdir-out\/f\.txt has been updated successfully/);
      assert.equal(text(lands), "NEW\n", `${mode}, ${file}: written where the card said, on Yes`);
      // And never read: refused after the card's Yes, nothing written.
      if (was !== null) {
        writeFileSync(lands, was);
        const blind = await c.step(mode, ALLOW, write, { answer: "yes" });
        assert.equal(blind.last, "error: File has not been read yet. Read it first before writing to it.", mode);
        assert.equal(text(lands), was, `${mode}: an unread file is left as it was`);
      }
      if (was === null) rmSync(lands); else writeFileSync(lands, was);
    }
  } finally { await c.done(); }
});

test("SL3 edit and notebook_edit under a linked folder that lands outside ask the same card", async () => {
  const c = await computer();
  try {
    const nb = join(c.outside, "dir", "n.ipynb");
    const cell = { cell_type: "code", id: "c1", metadata: {}, source: ["x = 1"], outputs: [], execution_count: null };
    const nbText = JSON.stringify({ cells: [cell], metadata: {}, nbformat: 4, nbformat_minor: 5 });
    // (Each edit reads its file first, through the link: with Settings, General's switch off that read shows no card, so the
    // cards here are the edits' own. With it on the read asks first: SL7.)
    for (const mode of ASKING) {
      const typed = join(c.proj, "linkdir-out", "f.txt"), lands = join(c.outside, "dir", "f.txt");
      const no = await c.step(mode, ALLOW, [["read", { path: "linkdir-out/f.txt" }], ["edit", { path: "linkdir-out/f.txt", old_string: "outfile", new_string: "CHANGED" }]], { answer: "no", readsOff: true });
      assert.deepEqual(no.cards, [linkOutWhy(typed, lands)], mode);
      assert.equal(text(lands), "outfile\n", mode);
      const yes = await c.step(mode, ALLOW, [["read", { path: "linkdir-out/f.txt" }], ["edit", { path: "linkdir-out/f.txt", old_string: "outfile", new_string: "CHANGED" }]], { answer: "yes", readsOff: true });
      assert.deepEqual(yes.cards, [linkOutWhy(typed, lands)], mode);
      assert.equal(text(lands), "CHANGED\n", mode + ": " + yes.told);
      writeFileSync(lands, "outfile\n");
      writeFileSync(nb, nbText);
      const n = await c.step(mode, ALLOW, [["read", { path: "linkdir-out/n.ipynb" }], ["notebook_edit", { path: "linkdir-out/n.ipynb", cell_id: "c1", new_source: "x = 2" }]], { answer: "no", readsOff: true });
      assert.deepEqual(n.cards, [linkOutWhy(join(c.proj, "linkdir-out", "n.ipynb"), nb)], mode + ": " + n.told);
      assert.equal(text(nb), nbText, mode);
      // (And the notebook by its own path: its outside-folder card, which the check before the card had cut off.)
      const d = await c.step(mode, ALLOW, [["read", { path: nb }], ["notebook_edit", { path: nb, cell_id: "c1", new_source: "x = 2" }]], { answer: "no", readsOff: true });
      assert.deepEqual(d.cards, [outsideWhy("notebook_edit", nb)], mode + ": " + d.told);
    }
  } finally { await c.done(); }
});

test("SL4 no whole-tool allow, Always allow or mode approves it; only an Edit rule that covers both the path and where it lands", async () => {
  const c = await computer();
  try {
    const typed = join(c.proj, "linkdir-out", "new.txt"), lands = join(c.outside, "dir", "new.txt");
    const write = ["write", { path: "linkdir-out/new.txt", content: "NEW\n" }];
    const asks = async (name, page, rules) => {
      for (const mode of ASKING) {
        const g = await c.step(mode, page, write, { rules, answer: "no" });
        assert.equal(g.cards[g.cards.length - 1], linkOutWhy(typed, lands), `${name}, ${mode}: ${JSON.stringify(g)}`);
        assert.ok(!existsSync(lands), `${name}, ${mode}`);
      }
    };
    await asks("Write on Always allow", ALLOW, {});
    await asks("rules on the whole of Edit and Write", ALLOW, { allow: ["Edit", "Write"] });
    await asks("Edit(*) and Write(*)", ALLOW, { allow: ["Edit(*)", "Write(*)"] });
    await asks("an Edit rule on the typed path only", ALLOW, { allow: ["Edit(//" + c.proj.slice(1) + "/**)"] });
    await asks("an Edit rule on the landing place only", ALLOW, { allow: ["Edit(//" + c.outside.slice(1) + "/**)"] });
    for (const mode of ASKING) {
      const g = await c.step(mode, ALLOW, write, { rules: { allow: ["Edit(//" + c.proj.slice(1) + "/**)", "Edit(//" + c.outside.slice(1) + "/**)"] } });
      assert.deepEqual(g.cards, [], mode + ": an Edit rule on both opens it");
      assert.equal(text(lands), "NEW\n", mode);
      rmSync(lands);
    }
  } finally { await c.done(); }
});

// (ONE CARD, owner 2026-12-14: "make it one pop up". Until then the card that comes first (the Permissions page on Ask, Manual's
// edit card, Plan's) was followed by the link's outside card. Now, as Claude Code resolves the link before it asks, the
// outside card is the only one; one-card-1214.test.mjs has the rest.)
test("SL5 where a card would come first (the Permissions page on Ask, Manual, Plan mode), the link's outside card is the only one; No writes nothing, Yes writes with no second card", async () => {
  const c = await computer();
  try {
    const typed = join(c.proj, "linkdir-out", "new.txt"), lands = join(c.outside, "dir", "new.txt");
    const write = ["write", { path: "linkdir-out/new.txt", content: "NEW\n" }];
    for (const [mode, page] of [["default", {}], ["acceptEdits", {}], ["plan", ALLOW]]) {
      const g = await c.step(mode, page, write, { answer: ["no", "no"] });
      assert.deepEqual(g.cards, [linkOutWhy(typed, lands)], mode);
      assert.equal(g.told, "Not run: you said no.");
      assert.ok(!existsSync(lands), mode);
      const y = await c.step(mode, page, write, { answer: ["yes", "no"] });
      assert.deepEqual(y.cards, [linkOutWhy(typed, lands)], mode);
      assert.equal(text(lands), "NEW\n", mode + ": " + y.told);
      rmSync(lands);
      // (The same file by its own path: the same one card, in the outside-folder words.)
      const d = await c.step(mode, page, ["write", { path: lands, content: "NEW\n" }], { answer: ["no", "no"] });
      assert.deepEqual(d.cards, [outsideWhy("write", lands)], mode);
      assert.ok(!existsSync(lands), mode);
    }
  } finally { await c.done(); }
});

test("SL6 bypass permissions writes through the link with no card, as it writes the outside file by its own path", async () => {
  const c = await computer();
  try {
    const lands = join(c.outside, "dir", "new.txt");
    const g = await c.step("bypassPermissions", ALLOW, ["write", { path: "linkdir-out/new.txt", content: "NEW\n" }]);
    assert.deepEqual(g.cards, []);
    assert.equal(text(lands), "NEW\n");
    const d = await c.step("bypassPermissions", ALLOW, ["write", { path: join(c.outside, "dir", "direct.txt"), content: "NEW\n" }]);
    assert.deepEqual(d.cards, []);
    assert.equal(text(join(c.outside, "dir", "direct.txt")), "NEW\n");
  } finally { await c.done(); }
});

test("SL7 the audit's case: read, grep and glob through a link that leaves the folder do what the outside path itself does", async () => {
  const c = await computer();
  try {
    for (const readsOff of [false, true]) for (const [mode, page] of [["default", {}], ["acceptEdits", ALLOW], ["plan", ALLOW], ["auto", ALLOW]]) {
      const pairs = [
        [["read", { path: "link-out.txt" }], ["read", { path: join(c.outside, "secret.txt") }], /^\s*1\s+secret$/],
        [["read", { path: "linkdir-out/f.txt" }], ["read", { path: join(c.outside, "dir", "f.txt") }], /^\s*1\s+outfile$/],
        [["grep", { pattern: "outfile", path: "linkdir-out" }], ["grep", { pattern: "outfile", path: join(c.outside, "dir") }], /^Found 1 file\n.*f\.txt$/],
        [["grep", { pattern: "secret", path: "link-out.txt" }], ["grep", { pattern: "secret", path: join(c.outside, "secret.txt") }], /^Found 1 file\n/],
        [["glob", { pattern: "*.txt", path: "linkdir-out" }], ["glob", { pattern: "*.txt", path: join(c.outside, "dir") }], /f\.txt$/],
      ];
      for (const [link, direct, want] of pairs) {
        const a = await c.step(mode, page, link, { answer: "yes", readsOff }), b = await c.step(mode, page, direct, { answer: "yes", readsOff });
        assert.deepEqual(a.cards, b.cards, `${mode}: ${JSON.stringify(link)} shows the cards the outside path shows`);
        // (Settings, General, "Ask before reading files outside this chat's folders", the owner, 2026-12-14: on, a read outside
        // asks first, by its own path or through the link, naming where it lands; auto mode reads with no card, as Claude
        // Code's does. Off: no card, the owner's 2026-12-09 behaviour.)
        const asks = !readsOff && mode !== "auto";
        assert.deepEqual(a.cards, asks ? [b.cards[0]] : [], `${mode}, switch ${readsOff ? "off" : "on"}: ${JSON.stringify(a.cards)}`);
        if (asks) assert.match(a.cards[0], /^Coder wants to (read|search) .*outside.*, which is outside the working folders\.$/);
        assert.match(a.told, want, `${mode}: ${JSON.stringify(link)} -> ${a.told}`);
        assert.match(b.told, want, `${mode}: ${JSON.stringify(direct)} -> ${b.told}`);
        assert.doesNotMatch(a.told, /leads outside the project/);
      }
    }
  } finally { await c.done(); }
});

test("SL8 a Read deny rule on where the link lands still refuses the read through it; links in a loop are refused in the documented words", async () => {
  const c = await computer();
  try {
    const deny = { deny: ["Read(//" + c.outside.slice(1) + "/**)"] };
    for (const call of [["read", { path: "link-out.txt" }], ["read", { path: "linkdir-out/f.txt" }], ["grep", { pattern: "outfile", path: "linkdir-out" }]]) {
      const g = await c.step("default", ALLOW, call, { rules: deny });
      assert.doesNotMatch(g.told, /secret|outfile\b|Found 1 file/, JSON.stringify(call) + " -> " + g.told);
      assert.match(g.told, /denied|deny rule/i, JSON.stringify(call) + " -> " + g.told);
    }
    const loop = await c.step("default", ALLOW, ["read", { path: "loop-a" }]);
    assert.equal(loop.told, "error: Refusing to read loop-a: where it leads on disk could not be determined (a link on the way could not be examined, or the links do not resolve).");
  } finally { await c.done(); }
});

test("SL9 no new cards: links that stay inside the working folders read and write as plain paths do", async () => {
  const c = await computer();
  try {
    for (const mode of ["default", "acceptEdits", "auto"]) {
      const ok = async (call, file, want, seen) => {
        const g = await c.step(mode, ALLOW, call);
        assert.deepEqual(g.cards, [], `${mode}: ${JSON.stringify(call)} shows no card: ${JSON.stringify(g)}`);
        assert.doesNotMatch(g.told, /outside|Refusing/, `${mode}: ${JSON.stringify(call)} -> ${g.told}`);
        if (seen) assert.match(g.told, seen, `${mode}: ${JSON.stringify(call)} -> ${g.told}`);
        if (file) { assert.equal(text(file), want, `${mode}: ${JSON.stringify(call)}`); rmSync(file); }
      };
      // A linked folder inside the project.
      await ok(["write", { path: "linkdir-in/new.txt", content: "NEW\n" }], join(c.proj, "sub", "new.txt"), "NEW\n");
      await ok(["read", { path: "link-in.txt" }], "", "", /inside/);
      await ok(["read", { path: "linkdir-in/in.txt" }], "", "", /inside/);
      await ok(["grep", { pattern: "inside", path: "linkdir-in" }], "", "", /Found 1 file/);
      await ok(["bash", { command: "touch linkdir-in/t.txt" }], join(c.proj, "sub", "t.txt"), "");
      // A link into a folder the person added as a working folder (was refused: "that path leads outside the project").
      await ok(["write", { path: "linkdir-extra/new.txt", content: "NEW\n" }], join(c.extra, "new.txt"), "NEW\n");
      await ok(["read", { path: "link-extra.txt" }], "", "", /extra/);
      await ok(["read", { path: "linkdir-extra/e.txt" }], "", "", /extra/);
      await ok(["grep", { pattern: "extra", path: "linkdir-extra" }], "", "", /Found 1 file/);
      await ok(["bash", { command: "touch linkdir-extra/t.txt" }], join(c.extra, "t.txt"), "");
      await ok(["write", { path: join(c.extra, "direct.txt"), content: "NEW\n" }], join(c.extra, "direct.txt"), "NEW\n");
      // node_modules as npm and pnpm lay it out: .bin links, and a package that is a link into .pnpm.
      await ok(["read", { path: "node_modules/.bin/tool" }], "", "", /cli/);
      await ok(["read", { path: "node_modules/pkg/cli.js" }], "", "", /cli/);
      await ok(["write", { path: "node_modules/pkg/new.js", content: "NEW\n" }], join(c.proj, "node_modules", ".pnpm", "pkg@1", "node_modules", "pkg", "new.js"), "NEW\n");
      await ok(["bash", { command: "touch node_modules/pkg/t.js" }], join(c.proj, "node_modules", ".pnpm", "pkg@1", "node_modules", "pkg", "t.js"), "");
      await ok(["bash", { command: "node_modules/.bin/tool --version 2>/dev/null; cat node_modules/.bin/tool" }], "", "", /cli/);
      // A plain file, as ever.
      await ok(["write", { path: "plain.txt", content: "NEW\n" }], join(c.proj, "plain.txt"), "NEW\n");
    }
    // (An edit of a file reached through an inside link, read first: no card.)
    const e = await c.step("acceptEdits", ALLOW, [["read", { path: "linkdir-in/in.txt" }], ["edit", { path: "linkdir-in/in.txt", old_string: "inside", new_string: "CHANGED" }]]);
    assert.deepEqual(e.cards, [], JSON.stringify(e));
    assert.equal(text(join(c.proj, "sub", "in.txt")), "CHANGED\n");
  } finally { await c.done(); }
});

test("SL10 no new cards: a project behind a linked folder (macOS's /tmp and /var), opened by the link", async () => {
  const c = await computer({ viaLink: true });
  try {
    assert.equal(c.proj, join(c.top, "private", "tmp", "proj"));
    for (const mode of ["default", "acceptEdits", "auto"]) {
      // (Short paths, and full ones by the folder's real place, as Coder is told it.)
      for (const p of ["mac.txt", join(c.proj, "mac-full.txt"), "linkdir-in/mac.txt"]) {
        const g = await c.step(mode, ALLOW, ["write", { path: p, content: "NEW\n" }]);
        assert.deepEqual(g.cards, [], `${mode}: ${p}: ${JSON.stringify(g)}`);
        assert.match(g.told, /^File created successfully/, `${mode}: ${p}`);
      }
      for (const f of ["mac.txt", "mac-full.txt", "sub/mac.txt"]) { assert.equal(text(join(c.proj, f)), "NEW\n", mode + ": " + f); rmSync(join(c.proj, f)); }
      const r = await c.step(mode, ALLOW, ["read", { path: "a.txt" }]);
      assert.deepEqual(r.cards, []);
      assert.match(r.told, /hello/);
      const b = await c.step(mode, ALLOW, ["bash", { command: "touch mac-b.txt && cp a.txt sub/mac-c.txt" }]);
      assert.deepEqual(b.cards, [], `${mode}: ${JSON.stringify(b)}`);
      assert.ok(existsSync(join(c.proj, "mac-b.txt")) && existsSync(join(c.proj, "sub", "mac-c.txt")), mode);
      rmSync(join(c.proj, "mac-b.txt")); rmSync(join(c.proj, "sub", "mac-c.txt"));
      // (And a link out of such a project still asks, naming the landing place.)
      const out = await c.step(mode, ALLOW, ["write", { path: "linkdir-out/new.txt", content: "NEW\n" }]);
      assert.deepEqual(out.cards, [linkOutWhy(join(c.proj, "linkdir-out", "new.txt"), join(c.outside, "dir", "new.txt"))], mode);
    }
  } finally { await c.done(); }
});

for (const [where, worktreeLocation] of [["in the project's .coder/worktrees", ""], ["under ~/.coder", ".coder/worktrees"]]) {
  test(`SL11 no new cards: a chat in its own worktree (${where}) writes and reads its files with no card`, async () => {
    const c = await computer({ git: true, worktree: true, worktreeLocation });
    try {
      let at = "";
      for (const mode of ["default", "acceptEdits", "auto"]) {
        const b = await c.step(mode, ALLOW, ["bash", { command: "touch wt-b-" + mode + ".txt && pwd" }]);
        assert.deepEqual(b.cards, [], `${mode}: ${JSON.stringify(b)}`);
        at = b.told.trim().split("\n").pop();
        assert.ok(at.startsWith(worktreeLocation ? join(c.home, ".coder", "worktrees") + "/" : join(c.proj, ".coder", "worktrees") + "/"), "the commands run in the chat's worktree: " + b.told);
        for (const p of ["wt-" + mode + ".txt", join(at, "wt-full-" + mode + ".txt")]) {
          const w = await c.step(mode, ALLOW, ["write", { path: p, content: "NEW\n" }]);
          assert.deepEqual(w.cards, [], `${mode}: ${p}: ${JSON.stringify(w)}`);
          assert.match(w.told, /^File created successfully/, mode);
        }
        assert.equal(text(join(at, "wt-" + mode + ".txt")), "NEW\n");
        assert.equal(text(join(at, "wt-full-" + mode + ".txt")), "NEW\n");
        const r = await c.step(mode, ALLOW, ["read", { path: "a.txt" }]);
        assert.deepEqual(r.cards, [], mode);
        assert.match(r.told, /hello/, mode);
      }
      assert.ok(!existsSync(join(c.proj, "wt-default.txt")), "written in the worktree, not the main checkout");
    } finally { await c.done(); }
  });
}

test("SL12 a shell write through a link that lands outside asks in every mode, with Bash and Edit on Always allow too (it went to Auto's checker)", async () => {
  const c = await computer();
  try {
    const CMDS = [
      ["echo NEW > linkdir-out/b.txt", join(c.proj, "linkdir-out", "b.txt"), join(c.outside, "dir", "b.txt")],
      ["touch linkdir-out/t.txt", join(c.proj, "linkdir-out", "t.txt"), join(c.outside, "dir", "t.txt")],
      ["cp a.txt linkdir-out/c.txt", join(c.proj, "linkdir-out", "c.txt"), join(c.outside, "dir", "c.txt")],
      ["mkdir -p linkdir-out/made", join(c.proj, "linkdir-out", "made"), join(c.outside, "dir", "made")],
      ["echo NEW | tee link-out.txt", join(c.proj, "link-out.txt"), join(c.outside, "secret.txt")],
      ["echo NEW >> link-out.txt", join(c.proj, "link-out.txt"), join(c.outside, "secret.txt")],
    ];
    for (const [mode, page] of [["default", ALLOW], ["acceptEdits", ALLOW], ["auto", ALLOW], ["plan", ALLOW], ["auto", { bash: "allow" }]]) for (const [cmd, typed, lands] of CMDS) {
      const g = await c.step(mode, page, ["bash", { command: cmd }]);
      assert.deepEqual(g.cards, [linkOutWhy(typed, lands)], `${mode}, ${JSON.stringify(page)}: ${cmd}: ${JSON.stringify(g)}`);
      assert.equal(g.checker, 0, `${mode}: ${cmd}: a person is asked, not the checker`);
      assert.equal(g.told, "Not run: you said no.");
      assert.equal(text(join(c.outside, "secret.txt")), "secret\n", cmd);
      assert.ok(lands.endsWith("secret.txt") || !existsSync(lands), `${mode}: ${cmd}: nothing made outside`);
    }
    // (An Edit rule on both the path and where it lands still opens it, as before; the command then goes on as any command.)
    const both = { allow: ["Edit(//" + c.proj.slice(1) + "/**)", "Edit(//" + c.outside.slice(1) + "/**)"] };
    const g = await c.step("acceptEdits", ALLOW, ["bash", { command: "touch linkdir-out/t.txt" }], { rules: both });
    assert.deepEqual(g.cards, [], JSON.stringify(g));
    assert.ok(existsSync(join(c.outside, "dir", "t.txt")));
    // (A link inside the folder, and one into an added working folder: no link card.)
    for (const cmd of ["touch linkdir-in/t.txt", "touch linkdir-extra/t.txt"]) for (const mode of ["default", "acceptEdits", "auto", "plan"]) {
      const h = await c.step(mode, ALLOW, ["bash", { command: cmd }]);
      assert.deepEqual(h.cards.filter((w) => /symlink/.test(w)), [], `${mode}: ${cmd}`);
    }
  } finally { await c.done(); }
});

test("SL13 the command check: a rule on the whole of Edit does not open a write through a link; an Edit rule on a path does", () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "sl13-")));
  try {
    const proj = join(top, "proj"), out = join(top, "out");
    mkdirSync(proj); mkdirSync(out);
    symlinkSync(out, join(proj, "ld"));
    const deps = { root: proj, home: join(top, "home"), where: (p) => (String(p).startsWith("/") ? p : join(proj, p)) };
    const ask = (allowed) => commandAsk("touch ld/x.txt", deps, proj, { real: (p) => realPath(p), allowed });
    const a = ask(() => false);
    assert.equal(a.kind, "link");
    assert.equal(a.why, linkOutWhy(join(proj, "ld", "x.txt"), join(out, "x.txt")));
    assert.equal(ask(() => true), null, "the owner's Edit rule on both paths");
    assert.equal(commandAsk("touch x.txt", deps, proj, { real: (p) => realPath(p), allowed: () => false }), null, "a plain file asks nothing");
    // (How Coder's loop builds `allowed`: path rules only.)
    const src = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
    assert.equal(src.split('allowed: (full) => !github && !!fileRuleHit(rulesB.allow, "Edit", full, "allow", { root: deps.root || "/", cwd: where0 || deps.root || "/", home: deps.home || "", real: (p) => realPath(p), pathOnly: true })').length - 1, 2, "bash's and PowerShell's");
  } finally { rmSync(top, { recursive: true, force: true }); }
});

// ── THE REAL LOOP, THE TOOLS SCRIPT STUBBED ──────────────────────────────────
const sayL = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 3, out: 2 } });
const callL = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const toldL = (r, id) => String((r.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content || "");
const LROOT = "/data/coder/projects/sl-1214";
/** The loop with a tools script that answers a write as the real one does: refused until the request carries `outside`. */
async function loop({ refusal, ask, mode = "acceptEdits", path = "linkdir-out/new.txt" }) {
  const runs = [], events = [];
  let n = 0;
  const exec = async (x) => {
    const m = / ([A-Za-z0-9+/=]{20,})$/.exec(String(x.command));
    let req = null;
    try { req = m ? JSON.parse(Buffer.from(m[1], "base64").toString("utf8")) : null; } catch { req = null; }
    if (req && req.tool === "write") { runs.push(req.outside === true); return req.outside ? { code: 0, output: "File created successfully at: " + path } : { code: 1, output: refusal }; }
    return { code: 0, output: "" };
  };
  const r = await runCoder({
    send: async () => [sayL("", [callL("write", { path, content: "x" }, "w1")])][n++] || sayL("ok"),
    exec, emit: (e) => events.push(e), here: () => LROOT, root: LROOT, home: "/home/dev", where: (p) => (p.startsWith("/") ? p : LROOT + "/" + p), ...(ask ? { ask } : {}),
  }, { text: "go", mode, allowBypass: true, rules: { allow: ["Write", "Edit"] } });
  return { runs, cards: events.filter((e) => e.type === "permission").map((e) => String(e.why || "")), told: toldL(r, "w1") };
}

test("SL14 with nobody to answer, the link's ask ends as the outside-folder ask does: not written, Coder told, no waiting", async () => {
  const full = LROOT + "/linkdir-out/new.txt";
  const link = await loop({ refusal: "error: that path leads outside the project" });
  const plain = await loop({ refusal: "error: that path is outside the project" });
  assert.deepEqual(link, { runs: [false], cards: [], told: outsideTold("write", full) });
  assert.deepEqual(link, plain, "the same end as the outside-folder ask");
  assert.equal(link.told, "Coder requested permissions to edit " + full + ", but you haven't granted it yet.");
  // (And with someone there: asked once, then sent again with `outside`; a No sends nothing.)
  const yes = await loop({ refusal: "error: that path leads outside the project", ask: async () => ({ choice: "yes" }) });
  assert.deepEqual(yes.runs, [false, true]);
  assert.equal(yes.cards.length, 1);
  assert.match(yes.told, /^File created successfully/);
  const no = await loop({ refusal: "error: that path leads outside the project", ask: async () => ({ choice: "no" }) });
  assert.deepEqual(no.runs, [false]);
});

test("SL15 the tools themselves: a link out of the folder is opened only with the request's `outside`; one into another working folder always", async () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "sl15-")));
  const env = { CODER_ROOT: process.env.CODER_ROOT, CODER_WORK_DIRS: process.env.CODER_WORK_DIRS };
  try {
    const proj = join(top, "proj"), out = join(top, "out"), extra = join(top, "extra");
    for (const d of [proj, out, extra]) mkdirSync(d);
    writeFileSync(join(out, "f.txt"), "outfile\n");
    writeFileSync(join(extra, "e.txt"), "extra\n");
    symlinkSync(out, join(proj, "ld-out"));
    symlinkSync(join(out, "f.txt"), join(proj, "l-out.txt"));
    symlinkSync(extra, join(proj, "ld-extra"));
    const script = `
      import { toolRead, toolWrite, allowOutside } from ${JSON.stringify(new URL("../container/coder-tools.mjs", import.meta.url).href)};
      const out = {};
      const go = async (k, f) => { try { out[k] = String(await f()).split("\\n")[0]; } catch (e) { out[k] = "error: " + e.message; } };
      await go("read", () => toolRead({ path: "ld-out/f.txt" }));
      await go("write", () => toolWrite({ path: "ld-out/new.txt", content: "x" }));
      await go("writeLink", () => toolWrite({ path: "l-out.txt", content: "x" }));
      await go("extraRead", () => toolRead({ path: "ld-extra/e.txt" }));
      await go("extraWrite", () => toolWrite({ path: "ld-extra/new.txt", content: "x" }));
      allowOutside(true);
      await go("readOk", () => toolRead({ path: "ld-out/f.txt" }));
      await go("writeOk", () => toolWrite({ path: "ld-out/new.txt", content: "x" }));
      await go("writeLinkOk", () => toolWrite({ path: "l-out.txt", content: "x" }));
      console.log(JSON.stringify(out));`;
    const got = JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", script], { cwd: proj, encoding: "utf8", env: { ...process.env, CODER_ROOT: proj, CODER_WORK_DIRS: extra, CODER_SEEN_DIR: join(top, "seen"), HOME: join(top, "home") } }).trim().split("\n").pop());
    assert.equal(got.read, "error: that path leads outside the project");
    assert.equal(got.write, "error: that path leads outside the project");
    assert.equal(got.writeLink, "error: Refusing to write l-out.txt: it is a symbolic link. Write to the link's target path instead: " + join(out, "f.txt") + ".");
    assert.match(got.extraRead, /extra/);
    assert.match(got.extraWrite, /^File created successfully/);
    assert.match(got.readOk, /outfile/);
    assert.match(got.writeOk, /^File created successfully/);
    assert.equal(got.writeLinkOk, got.writeLink, "the owner's yes for an outside path never writes through a link itself");
    assert.equal(readFileSync(join(out, "f.txt"), "utf8"), "outfile\n");
    assert.equal(readFileSync(join(extra, "new.txt"), "utf8"), "x");
  } finally {
    for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    rmSync(top, { recursive: true, force: true });
  }
});
