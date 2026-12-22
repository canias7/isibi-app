// WRITE MUST HAVE READ AN EXISTING FILE FIRST (the owner, 2026-12-14: match Claude Code; audit YELLOW-5).
// Before: `write` replaced an existing file the chat had never read and answered "file state is current in your context",
// while `edit` refused the same file ("File has not been read yet. Read it first before writing to it.").
// Claude Code's tools reference, Write: "Claude Opus 4.6, Claude Haiku 4.5, and older models always require the read, so a
// Write to an unread existing file fails with an error. … Jupyter notebooks, and files Claude has read only partially with a
// PARTIAL view notice, require the read on every model. This constraint doesn't apply to new files. Viewing the file with
// Bash also satisfies this requirement". Its changelog 2.0.15: a file Claude created and an @-mentioned file count as read.
// Every case here runs the real local runner and the real tools; the model is scripted (no AI call).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as RUN from "../container/coder-local.mjs";
import { EDIT_NOT_READ, WRITE_CHANGED, WRITE_START } from "../container/coder-tools.mjs";

const NOT_READ = "File has not been read yet. Read it first before writing to it.";
const TOOLS = fileURLToPath(new URL("../container/coder-tools.mjs", import.meta.url));
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
let nextId = 0;
const callTool = (name, args, id = "w" + ++nextId) => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });

function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "coder-wrf-")));
  const home = join(top, "home"), proj = join(top, "shop"), out = join(top, "elsewhere");
  for (const d of [join(home, ".coder"), proj, out]) mkdirSync(d, { recursive: true });
  return { top, home, proj, out, done: () => rmSync(top, { recursive: true, force: true }) };
}
/**
 * One turn of the real runner: `steps` are the scripted model's answers in order (a function is run when the model is asked,
 * so it can change a file "from outside" between two calls). → each tool call's answer, in order, as the model got it.
 */
async function run(c, steps, { text = "go", helper = null } = {}) {
  const sent = [], ids = [];
  let i = 0, h = 0;
  const send = async (req) => {
    const all = JSON.stringify(req.messages || []);
    if (/safety checker of Coder's auto mode/.test(all)) return say('{"decision":"allow"}');
    sent.push(req);
    // (A helper's own requests: its task is a message from the user, and nothing of the chat's is before it.)
    if (helper && (req.messages || []).some((m) => m && m.role === "user" && typeof m.content === "string" && m.content.startsWith(helper.mark))) {
      const s = helper.steps[Math.min(h++, helper.steps.length - 1)];
      const a = typeof s === "function" ? s() : s;
      for (const t of (a.message && a.message.tool_calls) || []) ids.push(t.id);
      return a;
    }
    const s = steps[Math.min(i++, steps.length - 1)];
    const a = typeof s === "function" ? s() : s;
    for (const t of (a.message && a.message.tool_calls) || []) ids.push(t.id);
    return a;
  };
  const r = await RUN.makeLocalRunner({ folder: c.proj, send, home: c.home, login: {}, env: { PATH: process.env.PATH, HOME: "/wrong/home", SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  try {
    const project = "wrf-" + Math.random().toString(36).slice(2, 8);
    const t = await r.call("POST", "/turn", { messages: [], rules: { allow: [] }, mode: "bypassPermissions", allowBypass: true, project, text });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null;
    for (let k = 0; k < 2400 && !(st && st.result); k++) { st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; await sleep(25); }
    assert.ok(st && st.result, "the turn ended");
    assert.equal(st.result.status, "done", JSON.stringify(st.events).slice(-800));
    const outs = new Map();
    for (const q of sent) for (const m of q.messages || []) if (m && m.role === "tool" && typeof m.tool_call_id === "string") outs.set(m.tool_call_id, typeof m.content === "string" ? m.content : JSON.stringify(m.content));
    return { answers: ids.map((id) => (outs.has(id) ? outs.get(id) : null)), by: (id) => (outs.has(id) ? outs.get(id) : null), sent, events: st.events };
  } finally { await Promise.resolve(r.close()).catch(() => {}); }
}

test("WR1 write to a new path needs no read: the file is made", async () => {
  const c = computer();
  try {
    const { answers } = await run(c, [callTool("write", { path: "new/deep/made.txt", content: "fresh\n" }), say("Done.")]);
    assert.match(answers[0], /^File created successfully at: new\/deep\/made\.txt/);
    assert.equal(readFileSync(join(c.proj, "new/deep/made.txt"), "utf8"), "fresh\n");
  } finally { c.done(); }
});

test("WR2 write to an existing file the chat never read is refused in the reference's words, and the file is left as it was", async () => {
  const c = computer();
  try {
    writeFileSync(join(c.proj, "keep.txt"), "the owner's own text\n");
    const { answers } = await run(c, [callTool("write", { path: "keep.txt", content: "clobbered\n" }), say("Done.")]);
    assert.equal(EDIT_NOT_READ, NOT_READ, "one text for write and edit");
    assert.equal(answers[0], "error: " + NOT_READ);
    assert.doesNotMatch(answers[0], /current in your context/);
    assert.equal(readFileSync(join(c.proj, "keep.txt"), "utf8"), "the owner's own text\n", "nothing was written");
  } finally { c.done(); }
});

test("WR3 write and edit give the same answer for the same unread file", async () => {
  const c = computer();
  try {
    writeFileSync(join(c.proj, "same.txt"), "alpha\n");
    const { answers } = await run(c, [callTool("edit", { path: "same.txt", old_string: "alpha", new_string: "beta" }), callTool("write", { path: "same.txt", content: "beta\n" }), say("Done.")]);
    assert.equal(answers[0], "error: " + NOT_READ);
    assert.equal(answers[1], answers[0]);
    assert.equal(readFileSync(join(c.proj, "same.txt"), "utf8"), "alpha\n");
  } finally { c.done(); }
});

test("WR4 read, then write: the file is replaced", async () => {
  const c = computer();
  try {
    writeFileSync(join(c.proj, "a.txt"), "one\n");
    const { answers } = await run(c, [callTool("read", { path: "a.txt" }), callTool("write", { path: "a.txt", content: "two\n" }), say("Done.")]);
    assert.match(answers[1], /^The file a\.txt has been updated successfully\./);
    assert.equal(readFileSync(join(c.proj, "a.txt"), "utf8"), "two\n");
  } finally { c.done(); }
});

test("WR5 a file read only in part (a PARTIAL view) is not replaced until it is read whole", async () => {
  const c = computer();
  try {
    // (About 180,000 characters: over what one read gives, under the 256 KB a whole read may have.)
    const big = Array.from({ length: 3000 }, (_, k) => "line " + k + " " + "x".repeat(50)).join("\n") + "\n";
    writeFileSync(join(c.proj, "long.txt"), big);
    const { answers } = await run(c, [
      callTool("read", { path: "long.txt" }),
      callTool("write", { path: "long.txt", content: "short now\n" }),
      callTool("read", { path: "long.txt", allow_large: true }),
      callTool("write", { path: "long.txt", content: "short now\n" }),
      say("Done."),
    ]);
    assert.match(answers[0], /PARTIAL view/);
    assert.match(answers[1], /^error: long\.txt has not been read yet\. Read it first before writing to it: you read only part of it \(a PARTIAL view\)/);
    assert.doesNotMatch(answers[2], /PARTIAL view/);
    assert.match(answers[3], /^The file long\.txt has been updated successfully\./);
    assert.equal(readFileSync(join(c.proj, "long.txt"), "utf8"), "short now\n");
  } finally { c.done(); }
});

test("WR5b the partial-read refusal leaves the file whole on disk", async () => {
  const c = computer();
  try {
    const big = Array.from({ length: 3000 }, (_, k) => "line " + k + " " + "y".repeat(50)).join("\n") + "\n";
    writeFileSync(join(c.proj, "long.txt"), big);
    const { answers } = await run(c, [callTool("read", { path: "long.txt" }), callTool("write", { path: "long.txt", content: "short now\n" }), say("Done.")]);
    assert.match(answers[1], /^error: .*PARTIAL view/);
    assert.equal(readFileSync(join(c.proj, "long.txt"), "utf8"), big);
  } finally { c.done(); }
});

test("WR6 write, then write again: a file Coder made itself counts as read", async () => {
  const c = computer();
  try {
    const { answers } = await run(c, [callTool("write", { path: "mine.txt", content: "first\n" }), callTool("write", { path: "mine.txt", content: "second\n" }), callTool("write", { path: "mine.txt", content: "third\n" }), say("Done.")]);
    assert.match(answers[0], /^File created successfully at: mine\.txt/);
    assert.match(answers[1], /^The file mine\.txt has been updated successfully\./);
    assert.match(answers[2], /^The file mine\.txt has been updated successfully\./);
    assert.equal(readFileSync(join(c.proj, "mine.txt"), "utf8"), "third\n");
  } finally { c.done(); }
});

test("WR7 a file edit made (no old text, no file) counts as read for write, and an edited file too", async () => {
  const c = computer();
  try {
    writeFileSync(join(c.proj, "b.txt"), "alpha\n");
    const { answers } = await run(c, [
      callTool("edit", { path: "made.txt", old_string: "", new_string: "by edit\n" }),
      callTool("write", { path: "made.txt", content: "by write\n" }),
      callTool("read", { path: "b.txt" }),
      callTool("edit", { path: "b.txt", old_string: "alpha", new_string: "beta" }),
      callTool("write", { path: "b.txt", content: "gamma\n" }),
      say("Done."),
    ]);
    assert.match(answers[1], /^The file made\.txt has been updated successfully\./);
    assert.match(answers[4], /^The file b\.txt has been updated successfully\./);
    assert.equal(readFileSync(join(c.proj, "made.txt"), "utf8"), "by write\n");
    assert.equal(readFileSync(join(c.proj, "b.txt"), "utf8"), "gamma\n");
  } finally { c.done(); }
});

test("WR8 read, then something else changes the file, then write: refused (modified since read), the other change kept", async () => {
  const c = computer();
  try {
    const f = join(c.proj, "shared.txt");
    writeFileSync(f, "as read\n");
    const { answers } = await run(c, [
      callTool("read", { path: "shared.txt" }),
      // (The owner's editor saves the file while the model is thinking.)
      () => { writeFileSync(f, "as read\nand a line the owner added\n"); return callTool("write", { path: "shared.txt", content: "Coder's version\n" }); },
      callTool("read", { path: "shared.txt" }),
      callTool("write", { path: "shared.txt", content: "Coder's version\n" }),
      say("Done."),
    ]);
    assert.equal(answers[1], "error: " + WRITE_CHANGED + ".");
    assert.match(answers[2], /and a line the owner added/, "read again: the owner's line is seen");
    assert.match(answers[3], /^The file shared\.txt has been updated successfully\./);
    assert.equal(readFileSync(f, "utf8"), "Coder's version\n");
  } finally { c.done(); }
});

test("WR8b the modified-since-read refusal writes nothing", async () => {
  const c = computer();
  try {
    const f = join(c.proj, "shared.txt");
    writeFileSync(f, "as read\n");
    const { answers } = await run(c, [callTool("read", { path: "shared.txt" }), () => { writeFileSync(f, "the owner's newer text\n"); return callTool("write", { path: "shared.txt", content: "Coder's version\n" }); }, say("Done.")]);
    assert.match(answers[1], /^error: File has been modified since read/);
    assert.equal(readFileSync(f, "utf8"), "the owner's newer text\n");
  } finally { c.done(); }
});

test("WR9 a file the person attached with @ counts as read", async () => {
  const c = computer();
  try {
    writeFileSync(join(c.proj, "notes.txt"), "the attached notes\n");
    writeFileSync(join(c.proj, "other.txt"), "not attached\n");
    const { answers, sent } = await run(c, [callTool("write", { path: "notes.txt", content: "rewritten\n" }), callTool("write", { path: "other.txt", content: "rewritten\n" }), say("Done.")], { text: "rewrite @notes.txt please" });
    assert.match(JSON.stringify(sent[0].messages), /the attached notes/, "its text went with the message");
    assert.match(answers[0], /^The file notes\.txt has been updated successfully\./);
    assert.equal(answers[1], "error: " + NOT_READ, "the one beside it, not attached, is still unread");
    assert.equal(readFileSync(join(c.proj, "notes.txt"), "utf8"), "rewritten\n");
    assert.equal(readFileSync(join(c.proj, "other.txt"), "utf8"), "not attached\n");
  } finally { c.done(); }
});

test("WR10 a file a command showed whole (cat) counts as read; one a command only listed does not", async () => {
  const c = computer();
  try {
    writeFileSync(join(c.proj, "shown.txt"), "shown by cat\n");
    writeFileSync(join(c.proj, "listed.txt"), "only listed\n");
    const { answers } = await run(c, [
      callTool("bash", { command: "cat shown.txt" }),
      callTool("bash", { command: "ls -l listed.txt" }),
      callTool("write", { path: "shown.txt", content: "new\n" }),
      callTool("write", { path: "listed.txt", content: "new\n" }),
      say("Done."),
    ]);
    assert.match(answers[2], /^The file shown\.txt has been updated successfully\./);
    assert.equal(answers[3], "error: " + NOT_READ);
    assert.equal(readFileSync(join(c.proj, "listed.txt"), "utf8"), "only listed\n");
  } finally { c.done(); }
});

test("WR11 outside the folder: a read there counts, and an unread file there is refused the same way", async () => {
  const c = computer();
  try {
    const seen = join(c.out, "seen.txt"), unseen = join(c.out, "unseen.txt");
    writeFileSync(seen, "outside, read\n");
    writeFileSync(unseen, "outside, never read\n");
    const { answers } = await run(c, [callTool("read", { path: seen }), callTool("write", { path: seen, content: "outside, replaced\n" }), callTool("write", { path: unseen, content: "clobbered\n" }), callTool("write", { path: join(c.out, "brand-new.txt"), content: "made outside\n" }), say("Done.")]);
    assert.match(answers[1], /has been updated successfully\./);
    assert.equal(readFileSync(seen, "utf8"), "outside, replaced\n");
    assert.equal(answers[2], "error: " + NOT_READ);
    assert.equal(readFileSync(unseen, "utf8"), "outside, never read\n");
    assert.match(answers[3], /^File created successfully at: /);
    assert.equal(readFileSync(join(c.out, "brand-new.txt"), "utf8"), "made outside\n");
  } finally { c.done(); }
});

test("WR12 a big file (over 256 KB) the chat never read is not replaced either", async () => {
  const c = computer();
  try {
    const big = "z".repeat(99) + "\n";
    const all = big.repeat(4200); // 420 KB
    writeFileSync(join(c.proj, "big.txt"), all);
    const { answers } = await run(c, [callTool("write", { path: "big.txt", content: "clobbered big\n" }), say("Done.")]);
    assert.equal(answers[0], "error: " + NOT_READ);
    assert.equal(readFileSync(join(c.proj, "big.txt"), "utf8").length, all.length);
  } finally { c.done(); }
});

test("WR13 a helper has its own record (2026-12-22; it shared the chat's): what only the chat read is refused to it, what it read or made itself is not, and what it made is not read for the chat", async () => {
  const c = computer();
  try {
    writeFileSync(join(c.proj, "read-by-main.txt"), "main read this\n");
    writeFileSync(join(c.proj, "read-by-nobody.txt"), "nobody read this\n");
    const helper = { mark: "HELPER-TASK-1214", steps: [callTool("write", { path: "read-by-main.txt", content: "helper replaced it\n" }, "h-read"), callTool("write", { path: "read-by-nobody.txt", content: "clobbered\n" }, "h-nobody"), callTool("write", { path: "helper-made.txt", content: "v1\n" }, "h-made"), callTool("write", { path: "helper-made.txt", content: "v1b\n" }, "h-again"), say("Helper finished.")] };
    const { by } = await run(c, [
      callTool("read", { path: "read-by-main.txt" }),
      callTool("agent", { description: "Rewrite files", prompt: "HELPER-TASK-1214: rewrite the files", subagent_type: "general-purpose", run_in_background: false }),
      callTool("write", { path: "helper-made.txt", content: "v2 by main\n" }, "m-after"),
      say("Done."),
    ], { helper });
    assert.equal(by("h-read"), "error: " + NOT_READ);
    assert.equal(readFileSync(join(c.proj, "read-by-main.txt"), "utf8"), "main read this\n");
    assert.equal(by("h-nobody"), "error: " + NOT_READ);
    assert.match(by("h-made"), /^File created successfully at: helper-made\.txt/);
    assert.match(by("h-again"), /^The file helper-made\.txt has been updated successfully\./, "its own");
    assert.equal(by("m-after"), "error: " + NOT_READ, "the chat reads what the helper made before it replaces it");
    assert.equal(readFileSync(join(c.proj, "read-by-nobody.txt"), "utf8"), "nobody read this\n");
    assert.equal(readFileSync(join(c.proj, "helper-made.txt"), "utf8"), "v1b\n");
  } finally { c.done(); }
});

test("WR13b a helper starting does not empty the chat's record: the chat still writes and edits what it read before", async () => {
  const c = computer();
  try {
    writeFileSync(join(c.proj, "m.txt"), "main read this\n");
    writeFileSync(join(c.proj, "m2.txt"), "alpha\n");
    const helper = { mark: "HELPER-TASK-1214", steps: [say("Helper finished.")] };
    const { by } = await run(c, [
      callTool("read", { path: "m.txt" }), callTool("read", { path: "m2.txt" }),
      callTool("agent", { description: "Look around", prompt: "HELPER-TASK-1214: look around", subagent_type: "general-purpose", run_in_background: false }, "ag"),
      callTool("write", { path: "m.txt", content: "v2\n" }, "mw"),
      callTool("edit", { path: "m2.txt", old_string: "alpha", new_string: "beta" }, "me"),
      say("Done."),
    ], { helper });
    assert.match(by("ag"), /Helper finished\./);
    assert.match(by("mw"), /^The file m\.txt has been updated successfully\./);
    assert.match(by("me"), /^The file m2\.txt has been updated successfully\./);
    assert.equal(readFileSync(join(c.proj, "m.txt"), "utf8"), "v2\n");
    assert.equal(readFileSync(join(c.proj, "m2.txt"), "utf8"), "beta\n");
  } finally { c.done(); }
});

test("WR14 the write tool's description tells the model to read an existing file first", async () => {
  const c = computer();
  try {
    const { sent } = await run(c, [say("Done.")]);
    const w = (sent[0].tools || []).find((t) => t && t.function && t.function.name === "write");
    assert.ok(w, "write is offered");
    const d = w.function.description;
    assert.match(d, /Read an existing file in this conversation before you replace it/);
    assert.match(d, /a write to an existing file you have not read fails with an error/);
    assert.match(d, /A new file needs no read/);
    assert.match(d, /PARTIAL view/);
    assert.doesNotMatch(d, /Claude|Anthropic/);
  } finally { c.done(); }
});

// ── THE TOOLS SCRIPT ITSELF (as the runner calls it: one run per call, the chat's record in CODER_SEEN_DIR) ──────────────
function bench() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "coder-wrf-tools-")));
  const dir = join(top, "proj"), seen = join(top, "seen");
  mkdirSync(dir); mkdirSync(seen);
  const tool = (name, args, env = {}) => String(spawnSync("node", ["--no-warnings", TOOLS, Buffer.from(JSON.stringify({ tool: name, args })).toString("base64")], { cwd: dir, encoding: "utf8", timeout: 30_000, env: { ...process.env, CODER_SEEN_DIR: seen, ...env } }).stdout || "");
  return { top, dir, seen, tool, done: () => rmSync(top, { recursive: true, force: true }) };
}

test("WR15 the check before the hooks (file_check) refuses the unread file too, with or without the read-would-ask flag", () => {
  const b = bench();
  try {
    writeFileSync(join(b.dir, "u.txt"), "unread\n");
    assert.equal(b.tool("file_check", { tool: "write", args: { path: "u.txt" } }), "error: " + NOT_READ);
    assert.equal(b.tool("file_check", { tool: "write", args: { path: "u.txt" }, guard: true }), "error: " + NOT_READ);
    assert.equal(b.tool("file_check", { tool: "write", args: { path: "not-there.txt" } }), "ok", "a new file needs no read");
    b.tool("read", { path: "u.txt" });
    assert.equal(b.tool("file_check", { tool: "write", args: { path: "u.txt" } }), "ok");
  } finally { b.done(); }
});

test("WR16 kept as they were: a notebook's own words, the start-only words, the memory file, and a machine that follows no files", () => {
  const b = bench();
  try {
    writeFileSync(join(b.dir, "nb.ipynb"), JSON.stringify({ cells: [], metadata: {}, nbformat: 4, nbformat_minor: 5 }));
    assert.match(b.tool("write", { path: "nb.ipynb", content: "{}" }), /^error: nb\.ipynb has not been read yet\. Read it first before writing to it: a notebook is read before it is replaced/);
    // An instruction file shown only from its start: its own, longer words come first.
    writeFileSync(join(b.dir, "CODER.md"), "rules\n");
    assert.equal(b.tool("seen", { path: "CODER.md", start: true }), "shown in part");
    assert.equal(b.tool("write", { path: "CODER.md", content: "x\n" }), "error: CODER.md: " + WRITE_START);
    assert.equal(readFileSync(join(b.dir, "CODER.md"), "utf8"), "rules\n");
    // Coder's memory file is held to the rule too (FC9, 2026-12-22: a write over memories nobody had read lost them); read, it is written.
    const mem = join(b.top, "memory", "MEMORY.md");
    mkdirSync(join(b.top, "memory"));
    writeFileSync(mem, "- old note\n");
    assert.match(b.tool("write", { path: mem, content: "- new note\n" }, { CODER_MEMORY_FILE: mem }), /has not been read yet/);
    assert.equal(readFileSync(mem, "utf8"), "- old note\n", "nothing lost");
    b.tool("read", { path: mem }, { CODER_MEMORY_FILE: mem });
    assert.match(b.tool("write", { path: mem, content: "- new note\n" }, { CODER_MEMORY_FILE: mem }), /has been updated successfully/);
    // No record at all (CODER_SEEN_DIR unset): nothing can count as read, so nothing is refused for it (as in edit).
    writeFileSync(join(b.dir, "plain.txt"), "old\n");
    assert.match(b.tool("write", { path: "plain.txt", content: "new\n" }, { CODER_SEEN_DIR: "" }), /^The file plain\.txt has been updated successfully\./);
    assert.ok(existsSync(join(b.dir, "plain.txt")));
  } finally { b.done(); }
});
