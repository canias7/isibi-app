// ONE CARD FOR A WRITE THAT LANDS OUTSIDE (owner, 2026-12-14: "make it one pop up"). Seen live in the desktop app: a local
// chat in Auto, Write on its default Ask, asked to write linkdir/z.txt where linkdir is a link in the chat's folder that
// leads outside it, showed two cards: first "Make this file in this chat's folder? / Do you want to make this edit to
// linkdir/z.txt?" (wrong: it lands outside), then after Yes the outside card ("… resolves through a symlink to …"). Claude
// Code resolves the link before it asks and asks once, naming where the write lands. Now the outside card is the only one:
// Yes writes with no second card, No writes nothing. A write that lands inside keeps today's single normal card. A write
// outside still always asks, Write on Always allow too, and nothing a card remembered lets it through.
//  OC1-OC5: the real local runner with a scripted model and real links (no AI call).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, realpathSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { linkOutWhy } from "../container/coder-perms.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import { outsideWhy } from "../container/coder-agent.mjs";
import * as RUN from "../container/coder-local.mjs";

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const text = (f) => (existsSync(f) ? readFileSync(f, "utf8") : null);

/**
 * A person's computer in a temp folder: proj/ (the chat's folder: sub/, a.txt), outside/ (not a working folder: f.txt),
 * proj/linkdir -> outside, proj/linkdir-in -> sub. `step` runs one turn of tool calls, answers each card in turn, and gives
 * back the cards (whole events) and what Coder was told.
 */
async function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "oc1214-")));
  const home = join(top, "home"), proj = join(top, "proj"), outside = join(top, "outside");
  for (const d of [join(home, ".coder"), join(proj, "sub"), outside]) mkdirSync(d, { recursive: true });
  writeFileSync(join(proj, "a.txt"), "hello\n");
  writeFileSync(join(outside, "f.txt"), "outfile\n");
  symlinkSync(outside, join(proj, "linkdir"));
  symlinkSync("sub", join(proj, "linkdir-in"));
  const box = { queue: [], checker: 0 };
  const send = async (req) => {
    if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) { box.checker++; return say('{"decision":"allow"}'); }
    if (!(req.tools || []).length) return say("ok");
    return box.queue.shift() || say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: proj, extra: [], send, home, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" }, platform: "linux" });
  let n = 0;
  const step = async (mode, page, calls, { answer = "no", hooks = null } = {}) => {
    const project = "local-oc" + (++n);
    box.queue = [...calls.map(([name, args], k) => callTool(name, args, "c" + (k + 1))), say("Done.")];
    box.checker = 0;
    // (Reads outside on Always allow: the Permissions page's Folders row since 2026-12-15, where General's switch went.)
    const account = { ...(hooks ? { hooks: { hooks } } : {}) };
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode, rules: { allow: [], toolsPage: { ...startingChoices(), "folder:outsideRead": "allow", ...page } }, account });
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
    const cards = (st.events || []).filter((e) => e.type === "permission");
    const results = (st.events || []).filter((e) => e.type === "result").map((e) => String(e.output ?? e.text ?? ""));
    return { cards, last: results[results.length - 1] || "", told: results.join("\n"), checker: box.checker };
  };
  return { top, home, proj, outside, step, done: async () => { try { await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); } };
}
const ASK = { write: "ask", edit: "ask", notebookedit: "ask" };
const ALLOW = { write: "allow", edit: "allow", notebookedit: "allow" };

test("OC1 Auto, a write through a link that lands outside: one card, the outside one, with Write on Ask and on Always allow; Yes writes, No does not", async () => {
  const c = await computer();
  try {
    const typed = join(c.proj, "linkdir", "z.txt"), lands = join(c.outside, "z.txt");
    for (const [name, page] of [["Ask", ASK], ["Always allow", ALLOW]]) {
      const write = ["write", { path: "linkdir/z.txt", content: "Z\n" }];
      const no = await c.step("auto", page, [write], { answer: "no" });
      assert.equal(no.cards.length, 1, name + ": one card, not two: " + JSON.stringify(no.cards.map((e) => e.why)));
      const card = no.cards[0];
      assert.equal(card.tool, "write");
      assert.equal(card.out, true, name + ": the outside card");
      assert.equal(card.lands, lands, name + ": it names where the write lands");
      assert.equal(card.why, linkOutWhy(typed, lands), name);
      assert.equal(card.path, typed);
      assert.ok(card.change && card.change.kind === "create", name + ": it shows what the write makes, as the normal card did");
      assert.equal(no.last, "Not run: you said no.");
      assert.equal(text(lands), null, name + ": nothing written on No");
      assert.equal(no.checker, 0, name + ": a person is asked, not Auto's checker");
      const yes = await c.step("auto", page, [write], { answer: "yes" });
      assert.equal(yes.cards.length, 1, name + ": Yes, and no second card: " + JSON.stringify(yes.cards.map((e) => e.why)));
      assert.equal(yes.cards[0].out, true);
      assert.match(yes.last, /^File created successfully at: /, name + ": " + yes.told);
      assert.equal(text(lands), "Z\n", name + ": written where the card said");
      rmSync(lands);
    }
  } finally { await c.done(); }
});

test("OC2 Manual and Plan, edit and notebook edit, and a path outside by its own name: one outside card each", async () => {
  const c = await computer();
  try {
    const cell = { cell_type: "code", id: "c1", metadata: {}, source: ["x = 1"], outputs: [], execution_count: null };
    const nbText = JSON.stringify({ cells: [cell], metadata: {}, nbformat: 4, nbformat_minor: 5 });
    const nb = join(c.outside, "n.ipynb");
    for (const mode of ["default", "plan", "auto"]) {
      const w = await c.step(mode, ASK, [["write", { path: "linkdir/z.txt", content: "Z\n" }]], { answer: "yes" });
      assert.deepEqual(w.cards.map((e) => [e.out, e.lands]), [[true, join(c.outside, "z.txt")]], mode + ": " + JSON.stringify(w.cards.map((e) => e.why)));
      assert.equal(text(join(c.outside, "z.txt")), "Z\n", mode);
      rmSync(join(c.outside, "z.txt"));
      // (The file is read first, through the link: with Settings, General's switch off that read shows no card.)
      const e = await c.step(mode, ASK, [["read", { path: "linkdir/f.txt" }], ["edit", { path: "linkdir/f.txt", old_string: "outfile", new_string: "CHANGED" }]], { answer: "no" });
      assert.deepEqual(e.cards.map((x) => [x.tool, x.out, x.lands, x.why]), [["edit", true, join(c.outside, "f.txt"), linkOutWhy(join(c.proj, "linkdir", "f.txt"), join(c.outside, "f.txt"))]], mode);
      assert.equal(text(join(c.outside, "f.txt")), "outfile\n", mode + ": nothing changed on No");
      const e2 = await c.step(mode, ASK, [["read", { path: "linkdir/f.txt" }], ["edit", { path: "linkdir/f.txt", old_string: "outfile", new_string: "CHANGED" }]], { answer: "yes" });
      assert.equal(e2.cards.length, 1, mode);
      assert.equal(text(join(c.outside, "f.txt")), "CHANGED\n", mode + ": " + e2.told);
      writeFileSync(join(c.outside, "f.txt"), "outfile\n");
      writeFileSync(nb, nbText);
      const n = await c.step(mode, ASK, [["read", { path: "linkdir/n.ipynb" }], ["notebook_edit", { path: "linkdir/n.ipynb", cell_id: "c1", new_source: "x = 2" }]], { answer: "no" });
      assert.deepEqual(n.cards.map((x) => [x.tool, x.out, x.lands]), [["notebook_edit", true, nb]], mode + ": " + n.told);
      assert.equal(text(nb), nbText, mode);
      // (Outside by its own path: the one card is the outside one, naming that path.)
      const o = await c.step(mode, ASK, [["write", { path: join(c.outside, "plain.txt"), content: "P\n" }]], { answer: "yes" });
      assert.deepEqual(o.cards.map((x) => [x.out, x.lands, x.why]), [[true, join(c.outside, "plain.txt"), outsideWhy("write", join(c.outside, "plain.txt"))]], mode);
      assert.equal(text(join(c.outside, "plain.txt")), "P\n", mode);
      rmSync(join(c.outside, "plain.txt"));
    }
  } finally { await c.done(); }
});

test("OC3 a write through a link that lands inside keeps today's single normal card", async () => {
  const c = await computer();
  try {
    // (Accept edits, not Auto, since 2026-12-15: the Auto list has no Ask, so Write's Ask is the Manual list's, which Manual,
    // Accept edits and Plan use.)
    for (const mode of ["acceptEdits", "default"]) {
      const no = await c.step(mode, ASK, [["write", { path: "linkdir-in/in.txt", content: "IN\n" }]], { answer: "no" });
      assert.equal(no.cards.length, 1, mode);
      assert.equal(no.cards[0].out, undefined, mode + ": not the outside card");
      assert.equal(no.cards[0].lands, undefined, mode);
      assert.equal(text(join(c.proj, "sub", "in.txt")), null, mode);
      const yes = await c.step(mode, ASK, [["write", { path: "linkdir-in/in.txt", content: "IN\n" }]], { answer: "yes" });
      assert.equal(yes.cards.length, 1, mode);
      assert.equal(text(join(c.proj, "sub", "in.txt")), "IN\n", mode);
      rmSync(join(c.proj, "sub", "in.txt"));
      // (And a plain file in the folder: the same one card.)
      const plain = await c.step(mode, ASK, [["write", { path: "b.txt", content: "B\n" }]], { answer: "yes" });
      assert.equal(plain.cards.length, 1, mode);
      assert.equal(plain.cards[0].out, undefined, mode);
      assert.equal(text(join(c.proj, "b.txt")), "B\n", mode);
      rmSync(join(c.proj, "b.txt"));
    }
  } finally { await c.done(); }
});

test("OC4 nothing remembered from an inside card lets a write outside through: Manual's allow-all-edits, then a write through the link still asks, once", async () => {
  const c = await computer();
  try {
    const out = await c.step("default", ASK, [["write", { path: "b.txt", content: "B\n" }], ["write", { path: "linkdir/z.txt", content: "Z\n" }]], { answer: ["acceptEdits", "no"] });
    assert.equal(out.cards.length, 2, JSON.stringify(out.cards.map((e) => e.why)));
    assert.equal(out.cards[0].toEdits, true, "the inside card offers allow-all-edits");
    assert.equal(out.cards[0].out, undefined);
    assert.equal(out.cards[1].out, true, "the write outside asks after it, on its own outside card");
    assert.equal(out.cards[1].toEdits, undefined, "and offers no allow-all-edits");
    assert.equal(text(join(c.proj, "b.txt")), "B\n");
    assert.equal(text(join(c.outside, "z.txt")), null, "nothing written outside on No");
  } finally { await c.done(); }
});

test("OC5 a PreToolUse hook that asks sees the write once, and the person gets one card, the outside one", async () => {
  const c = await computer();
  try {
    const log = join(c.top, "hook.log");
    const say = JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: "check it" } });
    const hooks = { PreToolUse: [{ matcher: "Write", hooks: [{ type: "command", command: "echo seen >> " + JSON.stringify(log) + "; echo '" + say + "'" }] }] };
    const yes = await c.step("auto", ALLOW, [["write", { path: "linkdir/z.txt", content: "Z\n" }]], { answer: "yes", hooks });
    assert.equal(text(log), "seen\n", "the hook ran once");
    assert.deepEqual(yes.cards.map((e) => [e.out, e.lands]), [[true, join(c.outside, "z.txt")]], JSON.stringify(yes.cards.map((e) => e.why)));
    assert.equal(text(join(c.outside, "z.txt")), "Z\n", yes.told);
  } finally { await c.done(); }
});
