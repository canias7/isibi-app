// CODER'S OWN AUTO MEMORY, WRITTEN WITH NO CARD; AND NONE AT ALL WHILE MEMORY IS OFF (2026-12-16).
//   Live in the desktop app (a local chat in Auto, its fresh scratch folder): "Please remember for future chats in this folder:
//   the project codename is REDWOOD. Save it to your memory." showed a card, "Coder requested permissions to edit
//   …/memory/project_codename.md which is a sensitive file.", then another for MEMORY.md. Claude Code's permissions docs: file
//   edits need approval "except files such as Claude Code's own plan and auto memory files". Now a write or an edit of the
//   chat's own memory folder (only that folder, only .md files, no "..", not through a link) runs with no card in every mode,
//   unless a deny rule covers it; everything else under ~/.coder is still a protected path.
//   With auto memory off for the folder, Coder hunted for its memory folder with commands and tried to make MEMORY.md there
//   ("outside the working folders" card). Claude Code's memory docs: with auto memory off, "Claude doesn't read from or write
//   to the auto memory directory". Now Coder is told memory is off (and given no memory folder), and a write into a memory
//   folder is refused with that reason, never asked about.
// Through the real local runner with a scripted model (no AI call), the sandbox off.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, existsSync, readFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import { ownMemoryWrite, memoryOffWrite, MEMORY_OFF_WRITE } from "../container/memory-files.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const NOTE = "---\nname: Project codename\ndescription: The project's codename is REDWOOD\ntype: project\n---\nThe project codename is REDWOOD.\n";

async function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "mw1216-")));
  const home = join(top, "home"), proj = join(top, "proj");
  for (const d of [join(home, ".coder"), proj]) mkdirSync(d, { recursive: true });
  const box = { queue: [], saw: [] };
  const send = async (req) => {
    if (!(req.tools || []).length) return say("ok");
    box.saw.push(JSON.stringify(req.messages || []));
    return box.queue.shift() || say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: proj, send, home, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  S.setLocalSandbox(null);
  const memDir = join(RUN.projectBase(home, proj).base, "memory");
  let n = 0;
  const turn = async (mode, steps, { answer = "no", extra = {}, rules = {} } = {}) => {
    const project = "local-mw" + (++n);
    box.queue = [...steps, say("Done.")]; box.saw = [];
    const t = await r.call("POST", "/turn", { project, text: "remember it", messages: [], mode, rules: { allow: [], ...rules, toolsPage: startingChoices() }, ...extra });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null; const answered = new Set();
    for (let k = 0; k < 1200 && !(st && st.result); k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !answered.has(pid)) { answered.add(pid); await r.call("POST", "/answer", { project, choice: answer, pid }); }
      await sleep(15);
    }
    assert.ok(st && st.result, "the turn ended");
    const ev = st.events || [];
    return { cards: ev.filter((e) => e.type === "permission").map((e) => String(e.why || "")), told: ev.filter((e) => e.type === "result").map((e) => String(e.output ?? e.text ?? "")).join("\n"), saw: box.saw[0] || "" };
  };
  return { top, home, proj, memDir, turn, done: async () => { try { await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); } };
}
const remember = (memDir, name = "project_codename.md") => [
  callTool("write", { path: join(memDir, name), content: NOTE }, "w1"),
  callTool("write", { path: join(memDir, "MEMORY.md"), content: "- [Project codename](" + name + ") — the codename is REDWOOD\n" }, "w2"),
];

test("MW1 helpers: only the chat's own memory folder, .md names, no '..', not through a link; memory off covers every memory folder", () => {
  const mem = "/h/.coder/projects/-p/memory/MEMORY.md", same = (x) => x;
  assert.equal(ownMemoryWrite("/h/.coder/projects/-p/memory/a.md", "/h/.coder/projects/-p/memory/a.md", mem, same), true);
  assert.equal(ownMemoryWrite(mem, mem, mem, same), true);
  assert.equal(ownMemoryWrite("/h/.coder/projects/-p/memory/a.txt", "x", mem, same), false, "only .md");
  assert.equal(ownMemoryWrite("/h/.coder/projects/-q/memory/a.md", "x", mem, same), false, "another folder's");
  assert.equal(ownMemoryWrite("/h/.coder/projects/-p/memory/sub/a.md", "x", mem, same), false, "no sub folders");
  assert.equal(ownMemoryWrite("/h/.coder/projects/-p/memory/a.md", "/h/.coder/projects/-p/x/../memory/a.md", mem, same), false, "no ..");
  assert.equal(ownMemoryWrite("/h/.coder/projects/-p/memory/a.md", "a", mem, (x) => (x.endsWith("/a.md") ? "/etc/a.md" : x)), false, "a link");
  assert.equal(ownMemoryWrite("/h/.coder/settings.json", "x", mem, same), false);
  assert.equal(ownMemoryWrite("/h/.coder/projects/-p/memory/a.md", "x", "", same), false, "memory off");
  const off = "/h/.coder/projects/-p/memory";
  assert.equal(memoryOffWrite("/h/.coder/projects/-p/memory/MEMORY.md", off), true);
  assert.equal(memoryOffWrite("/h/.coder/projects/-other/memory/x.md", off), true);
  assert.equal(memoryOffWrite("/h/.coder/projects/-p/background/x", off), false);
  assert.equal(memoryOffWrite("/h/.coder/settings.json", off), false);
  assert.equal(memoryOffWrite("/h/.coder/projects/-p/memory/a.md", ""), false, "memory on: nothing refused here");
  assert.doesNotMatch(MEMORY_OFF_WRITE + S.MEMORY_OFF_NOTE, /Claude|Anthropic/);
});

test("MW2 memory on: writes to the chat's own memory folder run with no card in Auto, Manual and Plan", async () => {
  const c = await computer();
  try {
    for (const mode of ["auto", "default", "plan"]) {
      const name = "codename_" + mode + ".md";
      // (Each is a new chat, so it reads the index the one before wrote first: written over unread, that chat's line was lost. FC9, 2026-12-22.)
      const [w1, w2] = remember(c.memDir, name), t = await c.turn(mode, [w1, callTool("read", { path: join(c.memDir, "MEMORY.md") }, "r1"), w2]);
      assert.deepEqual(t.cards, [], mode + ": no card: " + JSON.stringify(t));
      assert.equal(readFileSync(join(c.memDir, name), "utf8").includes("REDWOOD"), true, mode + ": written");
      assert.match(readFileSync(join(c.memDir, "MEMORY.md"), "utf8"), new RegExp(name.replace(".", "\\.")));
      assert.doesNotMatch(t.told, /sensitive file/);
      // (It was told where its memory is.)
      assert.ok(t.saw.includes(join(c.memDir, "MEMORY.md")), mode + ": memory folder told");
    }
    // (An edit of the index too.)
    const e = await c.turn("auto", [callTool("read", { path: join(c.memDir, "MEMORY.md") }, "r1"), callTool("edit", { path: join(c.memDir, "MEMORY.md"), old_string: "REDWOOD", new_string: "REDWOOD (from the owner)" }, "e1")]);
    assert.deepEqual(e.cards, []);
    assert.match(readFileSync(join(c.memDir, "MEMORY.md"), "utf8"), /from the owner/);
  } finally { await c.done(); }
});

test("MW3 memory on: another folder's memory folder, a link and a '..' path are still guarded; the rest of ~/.coder too", async () => {
  const c = await computer();
  try {
    const other = join(c.home, ".coder", "projects", "-elsewhere", "memory");
    mkdirSync(other, { recursive: true });
    const o = await c.turn("auto", [callTool("write", { path: join(other, "x.md"), content: NOTE })]);
    assert.equal(o.cards.length, 1, "asked: " + JSON.stringify(o));
    assert.equal(existsSync(join(other, "x.md")), false, "not written after No");
    // (A link in the memory folder that leads out.)
    mkdirSync(c.memDir, { recursive: true });
    writeFileSync(join(c.proj, "target.md"), "keep\n");
    symlinkSync(join(c.proj, "target.md"), join(c.memDir, "link.md"));
    const l = await c.turn("auto", [callTool("write", { path: join(c.memDir, "link.md"), content: NOTE })]);
    assert.equal(l.cards.length, 1, "a link asks");
    assert.equal(readFileSync(join(c.proj, "target.md"), "utf8"), "keep\n");
    const d = await c.turn("auto", [callTool("write", { path: c.memDir + "/../memory/dots.md", content: NOTE })]);
    assert.equal(d.cards.length, 1, "a '..' path asks");
    assert.equal(existsSync(join(c.memDir, "dots.md")), false);
    const s = await c.turn("auto", [callTool("write", { path: join(c.home, ".coder", "settings.json"), content: "{}" })]);
    assert.equal(s.cards.length, 1, "~/.coder's own files stay protected");
    assert.match(s.cards[0], /settings\.json/);
  } finally { await c.done(); }
});

test("MW4 memory on: a deny rule on the memory folder still refuses, with no card", async () => {
  const c = await computer();
  try {
    const t = await c.turn("auto", remember(c.memDir), { rules: { deny: ["Edit(/" + c.memDir + "/**)"] } });
    assert.deepEqual(t.cards, []);
    assert.equal(existsSync(join(c.memDir, "project_codename.md")), false, "not written");
    assert.match(t.told, /denied|deny rule/i, t.told);
  } finally { await c.done(); }
});

test("MW5 memory off: told it is off, given no memory folder; a write into a memory folder is refused with the reason, no card", async () => {
  const c = await computer();
  try {
    const other = join(c.home, ".coder", "projects", "-elsewhere", "memory");
    const t = await c.turn("auto", [...remember(c.memDir, "off_note.md"), callTool("write", { path: join(other, "x.md"), content: NOTE }, "w3")], { extra: { prefs: { autoMemoryOff: true } } });
    assert.deepEqual(t.cards, [], "no card: " + JSON.stringify(t.cards));
    assert.ok(t.saw.includes("AUTO MEMORY IS OFF for this folder"), "the off line");
    assert.ok(t.saw.includes("~/.coder/CODER.md"), "offers CODER.md");
    assert.ok(!t.saw.includes(c.memDir), "no memory folder told");
    assert.ok(!t.saw.includes("YOUR MEMORY FOR THIS PROJECT"), "no memory instructions");
    assert.equal(existsSync(join(c.memDir, "off_note.md")), false);
    assert.equal(existsSync(join(other, "x.md")), false);
    assert.equal(t.told.split(MEMORY_OFF_WRITE).length - 1, 3, "each refused with the reason: " + t.told);
    // (In Manual too: refused, not asked.)
    const m = await c.turn("default", remember(c.memDir, "off2.md"), { extra: { prefs: { autoMemoryOff: true } } });
    assert.deepEqual(m.cards, []);
    assert.match(m.told, /auto memory is off for this folder/);
    // (On again: no off line.)
    const on = await c.turn("auto", [say("ok")]);
    assert.ok(!on.saw.includes("AUTO MEMORY IS OFF"), "no off line with memory on");
  } finally { await c.done(); }
});
