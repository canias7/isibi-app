// A FILE READ OUTSIDE THE CHAT'S FOLDER IS NOT "DELETED OR MOVED" (2026-12-14, the tool audit's RED-3, the owner's go-ahead).
// After Coder read, wrote or edited any file outside the chat's folder, the next command's result said that command had
// "deleted or moved" it (it was untouched), the read was forgotten, and the next edit said "File has not been read yet".
// Why: the change checker asked the plain path check (`inside`, with no tool and no yes) about every followed file, and
// took its refusal of an outside path for "no such file" (coder-tools.mjs, changedNow).
// The reference app: a read outside the project counts as a read (2.1.327), a read mark goes by the file itself, the note
// after a command lists files that "changed while the command ran, which can include writes by other processes" (2.1.293),
// and nothing reports a file that is still there as deleted.
//  SN1 the real file tools (the tools script, one run per call): outside files in every path form;
//  SN2 the real ones, really changed, really deleted, a link pointed elsewhere; SN3 inside the folder, as before;
//  SN4 the note's words; SN5 and SN6 the real local runner with a scripted model (no AI call).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, realpathSync, symlinkSync, unlinkSync, utimesSync, renameSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import * as RUN from "../container/coder-local.mjs";
import { commandChangedNote, changedOnDiskNote } from "../container/coder-agent.mjs";
import { EDIT_NOT_READ } from "../container/coder-tools.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const TOOLS = join(here, "..", "container", "coder-tools.mjs");

/** A computer in a temp folder: a home, the chat's folder, a folder outside it, an added working folder. */
function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "sn1214-")));
  const home = join(top, "home"), proj = join(top, "proj"), out = join(top, "elsewhere"), work = join(top, "added"), seen = join(top, "seen");
  for (const d of [join(home, ".coder"), proj, out, work, seen]) mkdirSync(d, { recursive: true });
  writeFileSync(join(proj, "in.txt"), "one\ntwo\nthree\n");
  writeFileSync(join(out, "notes.txt"), "alpha\nbeta\ngamma\n");
  writeFileSync(join(home, "tilde.txt"), "home one\nhome two\n");
  writeFileSync(join(work, "added.txt"), "added one\nadded two\n");
  return { top, home, proj, out, work, seen, done: () => rmSync(top, { recursive: true, force: true }) };
}
/** The tools script, one run per call, as Coder's machine runs it. `outside`: the owner's yes for a path outside. */
function tools(c, env = {}) {
  return (tool, args = {}, { outside = false } = {}) => {
    const r = spawnSync("node", ["--no-warnings", TOOLS, Buffer.from(JSON.stringify({ tool, args, ...(outside ? { outside: true } : {}) })).toString("base64")],
      { cwd: c.proj, encoding: "utf8", timeout: 60_000, env: { PATH: process.env.PATH, HOME: c.home, CODER_SEEN_DIR: c.seen, CODER_LOCAL: "1", ...env } });
    return String(r.stdout || "");
  };
}
const changed = (tool) => JSON.parse(tool("changed"));

test("SN1 a file outside the chat's folder that is still there and unchanged gives no note and keeps its read mark, however its path was written (full, short, ~, through a link, in an added working folder, one Coder made itself)", () => {
  const c = computer();
  try {
    const tool = tools(c, { CODER_WORK_DIRS: c.work });
    writeFileSync(join(c.out, "target.txt"), "x1\nx2\n");
    symlinkSync(join(c.out, "target.txt"), join(c.out, "link-out.txt"));       // a link outside the folder
    symlinkSync(join(c.proj, "in.txt"), join(c.proj, "link-in.txt"));          // a link in the folder, to a file in it
    symlinkSync(c.out, join(c.top, "alias"));                                   // a linked folder on the way
    writeFileSync(join(c.out, "second.txt"), "s1\ns2\n");
    writeFileSync(join(c.out, "third.txt"), "t1\nt2\n");
    const reads = [
      [join(c.out, "notes.txt"), true],                 // its full path
      ["../elsewhere/second.txt", true],                // a short path that climbs out
      ["~/tilde.txt", true],                            // the home folder
      [join(c.out, "link-out.txt"), true],              // through a link
      ["link-in.txt", false],                           // through a link in the folder
      [join(c.top, "alias", "third.txt"), true],        // through a linked folder
      [join(c.work, "added.txt"), false],               // an added working folder: no yes needed
      ["in.txt", false],                                // the chat's own folder
    ];
    for (const [p, outside] of reads) assert.doesNotMatch(tool("read", { path: p }, { outside }), /^error/, "read " + p);
    // (And a file Coder itself makes outside the folder.)
    assert.doesNotMatch(tool("write", { path: join(c.out, "made.txt"), content: "made by Coder\n" }, { outside: true }), /^error/);
    // The check after an unrelated command: nothing changed, all nine still followed.
    const a = changed(tool);
    assert.deepEqual(a.changed, [], "no file is reported: " + JSON.stringify(a.changed));
    assert.equal(a.followed, 9);
    // Asked twice (a second command): still nothing.
    assert.deepEqual(changed(tool), { followed: 9, changed: [] });
    // The read marks are kept: an edit of each outside file is taken, never "File has not been read yet".
    const e1 = tool("edit", { path: join(c.out, "notes.txt"), old_string: "beta", new_string: "BETA" }, { outside: true });
    assert.ok(!e1.includes(EDIT_NOT_READ), e1);
    assert.equal(readFileSync(join(c.out, "notes.txt"), "utf8"), "alpha\nBETA\ngamma\n");
    const e2 = tool("edit", { path: "~/tilde.txt", old_string: "home two", new_string: "home 2" }, { outside: true });
    assert.ok(!e2.includes(EDIT_NOT_READ), e2);
    assert.equal(readFileSync(join(c.home, "tilde.txt"), "utf8"), "home one\nhome 2\n");
    // Coder's own edits are no news either.
    assert.deepEqual(changed(tool).changed, []);
    // A file only touched (the same bytes, a new time) is no change.
    const later = new Date(Date.now() + 5000);
    utimesSync(join(c.out, "second.txt"), later, later);
    assert.deepEqual(changed(tool).changed, []);
  } finally { c.done(); }
});

test("SN2 an outside file that really changed is said to have changed, with its lines, and stays followed; one really deleted or moved is said to be, and only then is its read mark dropped; a link pointed at another file is \"changed\" with none of the new file's lines", () => {
  const c = computer();
  try {
    const tool = tools(c);
    const notes = join(c.out, "notes.txt"), gone = join(c.out, "gone.txt"), moved = join(c.out, "moved.txt");
    writeFileSync(gone, "g\n"); writeFileSync(moved, "m\n");
    writeFileSync(join(c.out, "secret.txt"), "SECRET-LINE\n");
    const link = join(c.out, "link.txt");
    symlinkSync(notes, link);
    for (const p of [notes, gone, moved, link]) assert.doesNotMatch(tool("read", { path: p }, { outside: true }), /^error/);
    assert.deepEqual(changed(tool), { followed: 4, changed: [] });

    // REALLY CHANGED (by a command, or by anything else while it ran).
    writeFileSync(notes, "alpha\nbeta changed\ngamma\n");
    const a = changed(tool);
    const byPath = Object.fromEntries(a.changed.map((x) => [x.path, x]));
    assert.deepEqual(Object.keys(byPath).sort(), [notes, link].sort(), "the file, and the link that leads to it");
    assert.equal(byPath[notes].gone, undefined, "not said to be deleted");
    assert.match(byPath[notes].lines, /^ {5}2\tbeta changed$/m, "the changed line, numbered as read numbers it");
    assert.equal(a.followed, 4, "still followed");
    // Said once: the next check has nothing new.
    assert.deepEqual(changed(tool), { followed: 4, changed: [] });
    // Its read mark is kept (the reference app: a file that changed on disk can still be edited when old_string matches).
    tool("changed", { shown: [notes] });
    const e = tool("edit", { path: notes, old_string: "beta changed", new_string: "beta" }, { outside: true });
    assert.ok(!e.includes(EDIT_NOT_READ), e);
    assert.equal(readFileSync(notes, "utf8"), "alpha\nbeta\ngamma\n");

    // REALLY DELETED, AND REALLY MOVED.
    unlinkSync(gone);
    renameSync(moved, join(c.out, "moved-away.txt"));
    const b = changed(tool);
    assert.deepEqual(b.changed.filter((x) => x.gone).map((x) => x.path).sort(), [gone, moved].sort());
    assert.ok(b.changed.every((x) => x.gone || x.path === link), JSON.stringify(b.changed)); // (link.txt: the edit just above reached it too)
    assert.equal(b.followed, 2, "the two that are gone are no longer followed");
    // Put back by hand, it was not read since: the read mark is gone, as it should be for a file that went away.
    writeFileSync(gone, "g\n");
    assert.ok(tool("edit", { path: gone, old_string: "g", new_string: "h" }, { outside: true }).includes(EDIT_NOT_READ));

    // A LINK POINTED AT ANOTHER FILE: changed (truthfully), not "deleted", and none of the new file's lines.
    unlinkSync(link);
    symlinkSync(join(c.out, "secret.txt"), link);
    const d = changed(tool);
    assert.deepEqual(d.changed, [{ path: link }]);
    assert.ok(!JSON.stringify(d).includes("SECRET-LINE"));
  } finally { c.done(); }
});

test("SN3 inside the chat's folder nothing is different: unchanged, no note; changed, its lines; deleted, gone", () => {
  const c = computer();
  try {
    const tool = tools(c);
    writeFileSync(join(c.proj, "b.txt"), "b\n");
    tool("read", { path: "in.txt" }); tool("read", { path: join(c.proj, "b.txt") });
    assert.deepEqual(changed(tool), { followed: 2, changed: [] });
    writeFileSync(join(c.proj, "in.txt"), "one\nTWO\nthree\n");
    const a = changed(tool);
    assert.equal(a.changed.length, 1);
    assert.equal(a.changed[0].path, "in.txt");
    assert.match(a.changed[0].lines, /^ {5}2\tTWO$/m);
    unlinkSync(join(c.proj, "b.txt"));
    assert.deepEqual(changed(tool), { followed: 1, changed: [{ path: "b.txt", gone: true }] });
  } finally { c.done(); }
});

test("SN4 the note's words: the files changed while the command ran (not \"this command changed\"), another program's change can be among them, and \"deleted or moved\" only on a file the checker said is gone", () => {
  assert.equal(commandChangedNote([{ path: "a.js" }]), "[1 file you read before changed while this command ran (another program's change can be among them): a.js. Read it again before editing.]");
  assert.equal(commandChangedNote([{ path: "/x/a.js" }, { path: "/x/b.js", gone: true }]), "[2 files you read before changed while this command ran (another program's change can be among them): /x/a.js, /x/b.js (deleted or moved). Read it again before editing.]");
  assert.equal(commandChangedNote([{ path: "b.js", gone: true }]), "[1 file you read before changed while this command ran (another program's change can be among them): b.js (deleted or moved).]");
  assert.doesNotMatch(commandChangedNote([{ path: "a.js" }]), /This command changed/);
  assert.match(changedOnDiskNote("/x/a.js", { lines: "     1\tz" }), /^Note: \/x\/a\.js changed on disk since you last read it\./);
});

// ── THE REAL LOCAL RUNNER, A SCRIPTED MODEL ──────────────────────────────────────────────────────────────────────────
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id) => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** One turn of a chat in the computer's folder: the steps in order, then what each tool call was answered. */
async function chat(c, project, steps) {
  const sent = [];
  let i = 0;
  const send = async (req) => {
    if (!(Array.isArray(req && req.tools) && req.tools.some((t) => (t.name || (t.function && t.function.name)) === "bash"))) return say("ok");
    sent.push(JSON.parse(JSON.stringify(req)));
    return i < steps.length ? steps[i++] : say("Done.");
  };
  const roots = ["mem", "git", "bg"].map((x) => { const d = join(c.top, x + "-" + project); mkdirSync(d, { recursive: true }); return d; });
  const r = await RUN.makeLocalRunner({ folder: c.proj, send, home: c.home, login: {}, platform: "linux", memRoot: roots[0], gitRoot: roots[1], bgRoot: roots[2],
    env: { PATH: process.env.PATH, HOME: c.home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
  try {
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], rules: { allow: [] }, mode: "bypassPermissions", allowBypass: true });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null;
    for (let k = 0; k < 2400 && !(st && st.result); k++) { st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; await sleep(25); }
    assert.ok(st && st.result, "the turn ended");
    assert.equal(st.result.status, "done", JSON.stringify(st.result).slice(0, 600));
    const replies = new Map(), notes = [];
    for (const req of sent) for (const m of req.messages || []) {
      if (m && m.role === "tool" && typeof m.tool_call_id === "string") replies.set(m.tool_call_id, typeof m.content === "string" ? m.content : JSON.stringify(m.content));
      else if (m && typeof m.content === "string" && /changed on disk since you last read it/.test(m.content) && !notes.includes(m.content)) notes.push(m.content);
    }
    return { reply: (id) => replies.get(id), notes, all: JSON.stringify(sent[sent.length - 1].messages) };
  } finally { await Promise.resolve(r.close()).catch(() => {}); }
}

test("SN5 the real runner: reading files outside the folder, then an unrelated command: no note on the command's result; the edit after it is made; a command that changes the file says it changed (with its lines after the round); one that deletes it says deleted or moved", async () => {
  const c = computer();
  try {
    const notes = join(c.out, "notes.txt"), keep = join(c.out, "keep.txt");
    writeFileSync(keep, "k1\nk2\n");
    const t = await chat(c, "local-sn5", [
      callTool("read", { file_path: notes }, "r1"),
      callTool("read", { file_path: "/etc/hostname" }, "r2"),
      callTool("read", { file_path: "~/tilde.txt" }, "r3"),
      callTool("read", { file_path: keep }, "r4"),
      callTool("bash", { command: "true" }, "b1"),
      callTool("edit", { file_path: notes, old_string: "beta", new_string: "BETA" }, "e1"),
      callTool("bash", { command: "true" }, "b2"),
      callTool("bash", { command: "printf 'k1\\nk2 by the command\\n' > '" + keep + "'" }, "b3"),
      callTool("bash", { command: "true" }, "b4"),
      callTool("bash", { command: "rm '" + keep + "'" }, "b5"),
      callTool("bash", { command: "true" }, "b6"),
      say("Done."),
    ]);
    for (const id of ["r1", "r3", "r4"]) assert.doesNotMatch(String(t.reply(id)), /^error/, id + ": " + t.reply(id));
    // The unrelated command: its own result, nothing after it.
    assert.equal(t.reply("b1"), "(Bash completed with no output)");
    // The edit of the outside file is made.
    assert.ok(!String(t.reply("e1")).includes(EDIT_NOT_READ), String(t.reply("e1")));
    assert.equal(readFileSync(notes, "utf8"), "alpha\nBETA\ngamma\n");
    // Coder's own edit is no news to the next command.
    assert.equal(t.reply("b2"), "(Bash completed with no output)");
    // A command that changed a file read before: said so, as a file that changed while it ran, by its name.
    assert.equal(t.reply("b3"), "(Bash completed with no output)\n[1 file you read before changed while this command ran (another program's change can be among them): " + keep + ". Read it again before editing.]");
    assert.equal(t.notes.length, 1, "one note with the lines, for the one change");
    assert.match(t.notes[0], new RegExp("Note: " + keep.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + " changed on disk since you last read it\\."));
    assert.match(t.notes[0], /2\tk2 by the command/);
    // Said once.
    assert.equal(t.reply("b4"), "(Bash completed with no output)");
    // A command that deleted it: said so, and only now.
    assert.equal(t.reply("b5"), "(Bash completed with no output)\n[1 file you read before changed while this command ran (another program's change can be among them): " + keep + " (deleted or moved).]");
    assert.equal(t.reply("b6"), "(Bash completed with no output)");
    // Nowhere in what the model was sent is a file that is still there called deleted.
    assert.ok(existsSync(notes) && existsSync("/etc/hostname") && existsSync(join(c.home, "tilde.txt")));
    assert.equal((t.all.match(/deleted or moved/g) || []).length, 1);
    assert.doesNotMatch(t.all, /This command changed/);
  } finally { c.done(); }
});

test("SN6 the real runner, inside the folder, as before: unrelated command, no note; changed, the note; deleted, deleted or moved; the edit of a read file is made", async () => {
  const c = computer();
  try {
    writeFileSync(join(c.proj, "b.txt"), "b1\nb2\n");
    const t = await chat(c, "local-sn6", [
      callTool("read", { file_path: "in.txt" }, "r1"),
      callTool("read", { file_path: "b.txt" }, "r2"),
      callTool("bash", { command: "true" }, "b1"),
      callTool("edit", { file_path: "in.txt", old_string: "two", new_string: "TWO" }, "e1"),
      callTool("bash", { command: "printf 'b1\\nb2 changed\\n' > b.txt" }, "b2"),
      callTool("bash", { command: "rm b.txt" }, "b3"),
      say("Done."),
    ]);
    assert.equal(t.reply("b1"), "(Bash completed with no output)");
    assert.ok(!String(t.reply("e1")).includes(EDIT_NOT_READ), String(t.reply("e1")));
    assert.equal(readFileSync(join(c.proj, "in.txt"), "utf8"), "one\nTWO\nthree\n");
    assert.equal(t.reply("b2"), "(Bash completed with no output)\n[1 file you read before changed while this command ran (another program's change can be among them): b.txt. Read it again before editing.]");
    assert.equal(t.reply("b3"), "(Bash completed with no output)\n[1 file you read before changed while this command ran (another program's change can be among them): b.txt (deleted or moved).]");
    assert.equal(t.notes.length, 1);
    assert.match(t.notes[0], /2\tb2 changed/);
  } finally { c.done(); }
});
