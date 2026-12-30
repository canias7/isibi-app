// WHO DECIDES, WHAT IS ASKED, AND WHAT RUNS AFTER AN ANSWER (2026-12-30): the ask cards behind the page, for Coder and for Mates, in a
// cloud chat and in a chat on the computer. The agent's real loop with a stand-in for the model and for the machine: no AI, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runCoder } from "../container/coder-agent.mjs";
import { applyToolChoices, startingChoices, cleanToolChoices } from "../container/coder-toolchoices.mjs";
import { cleanPermissions, keptPermissions } from "../container/gloopy-permissions.mjs";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { computer, turnHere, call as callHere, say as sayHere } from "./fixtures/mate-here.mjs";

const ROOT = "/work/shop";
const call = (name, args, id = "x1") => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const pageOf = (picks = {}) => applyToolChoices({ allow: [], ask: [], deny: [] }, { ...startingChoices(), ...picks });
const LOCAL = { name: "Laptop", platform: "darwin", osVersion: "Darwin 25.0.0", date: "2026-12-30", root: ROOT };

/** One call of Coder's, its card answered by `answer(card, set)`; `set(picks)` is the Permissions page changed meanwhile. */
async function one(name, args, { mode = "default", local = false, picks = {}, answer = () => ({ choice: "yes" }), ...opts } = {}) {
  let rules = pageOf(picks), n = 0;
  const events = [], ran = [], cards = [];
  const r = await runCoder({
    send: async (q) => {
      if (/^You are the safety checker/.test(String(q.messages[0] && q.messages[0].content))) return say('{"decision":"allow"}');
      return n++ ? say("Done.") : say("", [call(name, args)]);
    },
    exec: async (x) => { ran.push(String(x.command)); return { code: 0, output: "ok\n" }; },
    emit: (e) => events.push(e), sleep: async () => {}, here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "card-back", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
    rulesNow: () => rules,
    ask: async (pid) => { const card = events.find((e) => e.type === "permission" && e.pid === pid); cards.push(card); return answer(card, (p) => { rules = pageOf({ ...picks, ...p }); }); },
    toolSearch: "false", nestedSkills: false,
  }, { text: "go", mode, rules, checker: true, checkWhere: { key: "k" + Math.random().toString(36).slice(2) }, ...(local ? { local: LOCAL, ownModes: true } : { cloudModes: true }), powershell: { on: true }, ...opts });
  const told = String((r.messages.find((m) => m.role === "tool" && m.tool_call_id === "x1") || {}).content || "");
  return { r, events, ran, cards, told, line: events.filter((e) => e.type === "permanswer") };
}

const WAITS = [
  ["npm", "bash", { command: "npm run build" }, "cmd:bash:npm", "npm run build"],
  ["any other command", "bash", { command: "make all" }, "cmd:bash:other", "make all"],
  ["sudo", "bash", { command: "sudo ls /root" }, "cmd:bash:sudo", "sudo ls"],
  ["PowerShell", "powershell", { command: "npm run build" }, "cmd:powershell:npm", "npm run build"],
  ["a new file", "write", { file_path: "a.txt", content: "hello" }, "write", "a.txt"],
  ["a page", "web_fetch", { url: "https://example.com/a", prompt: "read it" }, "webfetch", "example.com"],
  ["deleting important folders", "bash", { command: "rm -rf ~" }, "special:rm", "rm -rf"],
  ["password and key folders", "bash", { command: "cat ~/.ssh/config" }, "special:keys", ".ssh"],
  ["files outside the chat's folders", "write", { file_path: "/etc/a.txt", content: "hello" }, "special:outsideWrite", "/etc/a.txt"],
  ["a push to GitHub", "push_branch", {}, "github:push_branch", "push", { "github:push_branch": "ask" }],
];

for (const local of [false, true]) test("CB1 a row set to Never while its card waits: a later Allow runs nothing, Coder is told why and goes on (" + (local ? "a chat on the computer" : "a cloud chat") + ")", async () => {
  for (const [what, name, args, row, text, picks = {}] of WAITS) {
    if (local && name === "push_branch") continue; // (a chat on the computer has no GitHub tools)
    const plain = await one(name, args, { local, picks });
    assert.equal(plain.cards.length, 1, what + ": asks first");
    assert.doesNotMatch(plain.told, /set.*to Never/i, what);
    const t = await one(name, args, { local, picks, answer: (card, set) => { set({ [row]: "deny" }); return { choice: "yes" }; } });
    assert.equal(t.cards.length, 1, what);
    assert.match(t.told, /to Never/, what + ": told so");
    assert.equal(t.ran.some((c) => c.includes(text) && !/^cat .*2>|stat /.test(c)), false, what + ": nothing of it runs: " + t.ran.join(" | "));
    assert.equal(t.line[0].choice, "no", what + ": the card closes as refused"); assert.ok(t.line[0].setting, what + ": by the setting");
    assert.equal(t.events.filter((e) => e.type === "done").length, 1, what + ": the turn goes on");
  }
});

test("CB2 another row changed while a card waits changes nothing for it, and the change counts from the next step", async () => {
  const t = await one("bash", { command: "npm run build" }, { answer: (card, set) => { set({ write: "deny", "cmd:bash:yarn": "deny" }); return { choice: "yes" }; } });
  assert.equal(t.ran.some((c) => c.includes("npm run build")), true);
  assert.equal(t.line[0].choice, "yes");
});

test("CB3 a Mate on the computer: its row set to Never while the card waits, and the Allow does nothing; the turn goes on", async () => {
  const c = computer();
  try {
    for (const [name, args, key] of [["bash", { command: "touch made.txt" }, "t_bash"], ["write", { path: join(c.dir, "made.txt"), content: "x" }, "t_write"], ["glob", { pattern: "*.txt" }, "t_find"]]) {
      const t = await turnHere(c, [callHere(name, args), sayHere("ok")], { permissions: { [key]: "ask" }, answers: async (card, { r, project }) => { assert.equal((await r.call("POST", "/permissions", { project, permissions: { [key]: "deny" } })).status, 200); return { choice: "yes" }; } });
      assert.equal(t.cards.length, 1, name);
      assert.equal(existsSync(join(c.dir, "made.txt")), false, name + ": nothing ran");
      assert.match(t.tools[0], /to Never/, name);
      assert.equal(t.events.find((e) => e.type === "permanswer").choice, "no", name);
      assert.equal(t.events.filter((e) => e.type === "done").length, 1, name);
      const plain = await turnHere(c, [callHere(name, args), sayHere("ok")], { permissions: { [key]: "ask" } });
      assert.doesNotMatch(plain.tools[0], /to Never/, name); if (key !== "t_find") { assert.equal(existsSync(join(c.dir, "made.txt")), true, name); rmSync(join(c.dir, "made.txt")); }
    }
  } finally { c.done(); }
});

test("CB4 a saved choice that can't be read as Always allow, Ask or Never asks, for Coder and for a Mate; it never opens what is on Never", async () => {
  for (const broken of ["always", "ALLOW", true, 1, {}, ["allow"], ""]) {
    const c = cleanToolChoices({ v: 2, write: broken, "auto:write": broken, "cmd:bash:npm": broken, "auto:cmd:bash:sudo": broken, "github:pull_request": broken, "special:keys": broken, sendmessage: broken });
    const said = JSON.stringify(broken);
    assert.deepEqual([c.write, c["cmd:bash:npm"], c["auto:cmd:bash:sudo"], c["github:pull_request"], c["special:keys"], c.sendmessage], ["ask", "ask", "deny", "ask", "ask", "ask"], said);
    assert.equal(c["auto:write"], "allow", "Auto offers no Ask: the safety checker looks at it, as from the start");
    const p = cleanPermissions({ t_image: broken, delete: broken, send: broken });
    assert.deepEqual([p.t_image, p.delete, p.send], ["ask", "ask", "ask"], said);
    assert.equal(keptPermissions({ t_image: broken, t_bash: "deny" }).t_image, "ask", "kept as Ask when another row is changed");
  }
  // (One never chosen, or forgotten, is at its start.)
  assert.equal(cleanPermissions({ t_image: null }).t_image, cleanPermissions({}).t_image); assert.equal("write" in cleanToolChoices({ v: 2, write: null }), false);
  // (Rows that are on by themselves have no other choice.)
  assert.equal(cleanPermissions({ t_read: "x" }).t_read, "allow");
  const t = await one("send_message", { to: "a", message: "x", summary: "x" }, { picks: { sendmessage: "sometimes" } });
  assert.equal(t.cards.length, 1);
});
