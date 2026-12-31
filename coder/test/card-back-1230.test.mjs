// WHO DECIDES, WHAT IS ASKED, AND WHAT RUNS AFTER AN ANSWER (2026-12-30): the ask cards behind the page, for Coder and for Mates, in a
// cloud chat and in a chat on the computer. The agent's real loop with a stand-in for the model and for the machine: no AI, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runCoder, askedText, ASKED_TEXT_MAX } from "../container/coder-agent.mjs";
import { applyToolChoices, startingChoices, cleanToolChoices } from "../container/coder-toolchoices.mjs";
import { cleanPermissions, keptPermissions } from "../container/gloopy-permissions.mjs";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { computer, turnHere, call as callHere, say as sayHere } from "./fixtures/mate-here.mjs";
import { place, turn as turnApp } from "./fixtures/mate-apps.mjs";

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

test("CB5 one card answered from two devices at the same moment: the first answer holds, the other is told so; the same answer sent again is fine", async () => {
  const c = computer();
  try {
    for (const mate of [false, true]) for (const [first, second, ran] of [["no", "yes", false], ["yes", "no", true]]) {
      const got = [];
      const t = await turnHere(c, [callHere("bash", { command: "touch two.txt" }), sayHere("ok")], { mate, rules: pageOf(), permissions: { t_bash: "ask" }, answers: async (card, { r, project }) => {
        for (const choice of [first, second, first]) got.push((await r.call("POST", "/answer", { project, pid: card.pid, choice })).body.ok);
        return null;
      } });
      assert.equal(t.cards.length, 1);
      assert.equal(existsSync(join(c.dir, "two.txt")), ran, (mate ? "Mate" : "Coder") + ": " + first + ", then " + second);
      assert.equal(t.events.find((e) => e.type === "permanswer").choice, first);
      assert.deepEqual(got.slice(0, 2), [true, false]);
      rmSync(join(c.dir, "two.txt"), { force: true });
    }
  } finally { c.done(); }
});

test("CB6 a Mate in the cloud, after “Decline and send”: what the person asked to have changed is asked about on a new card; the very same thing is not asked again, and after Decline alone nothing of that step is", async () => {
  const r = await place(); await r.send("Email Ana");
  const label = "Gmail: send_email", first = { to: "ana@x.y", body: "See you at 5" }, better = { to: "ana@x.y", body: "See you at 6" };
  const asked = (await turnApp(label, [first])).out.approvalRequest;
  for (const [n, note, again] of [[1, "Say 6, not 5", true], [2, "", false]]) {
    await r.end({ approvalRequest: { ...asked, id: "ap" + n } }, [{ type: "approval", id: "ap" + n, step: asked.step, kind: "connector", request: true }]);
    const p = await r.press("ap" + n, "deny", note ? { note } : {}); assert.equal(p.status, 200, JSON.stringify(p));
    await r.send(p.said, { card: true }); const { denied } = r.jobs.at(-1); assert.ok(denied.length);

    const same = await turnApp(label, [first], { denied }); assert.equal(same.card, undefined); assert.match(same.told(), /said no to this just now/);
    const t = await turnApp(label, [better], { denied }); assert.equal(!!t.card, again, note || "Decline alone"); assert.equal(t.ran.length, 0, "never sent without their yes");
    if (again) assert.match(t.card.detail, /at 6/);
    await r.send("Something else");
  }
  assert.equal(r.calls.length, 0);
});

test("CB7 on the computer: a declined step is not asked about twice; after a note, once something else was done or the step was changed, it may be asked again", async () => {
  const c = computer();
  try {
    const cmd = (command, id) => callHere("bash", { command }, id), file = (content, id) => callHere("write", { path: join(c.dir, "w.txt"), content }, id);
    const NO = { choice: "no" }, NOTE = { choice: "no", comment: "Make the folder first, then this" };
    for (const [what, mate, answer, steps, cards] of [
      ["a Mate, a command again", true, NO, [cmd("touch q.txt", "a1"), cmd("touch q.txt", "a2")], 1],
      ["a Mate, a file again in other words", true, NO, [file("x", "a1"), file("y", "a2")], 1],
      ["a Mate, a note, the same again", true, NOTE, [cmd("touch q.txt", "a1"), cmd("touch q.txt", "a2")], 1],
      ["a Mate, a note, the file changed", true, NOTE, [file("x", "a1"), file("y", "a2")], 2],
      ["a Mate, a note, after another step", true, NOTE, [cmd("touch q.txt", "a1"), cmd("mkdir -p d", "b1"), cmd("touch q.txt", "a2")], 3],
      ["Coder, a note, the same again", false, NOTE, [cmd("touch q.txt", "a1"), cmd("touch q.txt", "a2")], 1],
      ["Coder, a note, after another step", false, NOTE, [cmd("touch q.txt", "a1"), cmd("mkdir -p d", "b1"), cmd("touch q.txt", "a2")], 3],
      ["Coder, a note, another command", false, NOTE, [cmd("touch q.txt", "a1"), cmd("touch r.txt", "a2")], 2],
    ]) {
      const t = await turnHere(c, [...steps, sayHere("ok")], { mate, rules: pageOf(), permissions: { t_bash: "ask", t_write: "ask" }, answers: (card) => (/mkdir/.test(JSON.stringify(card.lines || card.command || "")) ? { choice: "yes" } : answer) });
      assert.equal(t.cards.length, cards, what + ": " + t.tools.join(" | "));
      assert.equal(existsSync(join(c.dir, "q.txt")) || existsSync(join(c.dir, "w.txt")), false, what);
      if (cards === 1) assert.match(t.tools[1], /just now|declined/i, what);
      rmSync(join(c.dir, "d"), { recursive: true, force: true });
    }
  } finally { c.done(); }
});

test("CB8 a push to GitHub in Auto with its row on Ask: one card for one push, and none is pushed on Decline; the git push row still asks where the GitHub row lets it by", async () => {
  for (const [row, answer, cards, pushes] of [["ask", "yes", 1, 1], ["ask", "no", 1, 0], ["allow", "yes", 1, 1], ["deny", "yes", 0, 0]]) {
    const events = [], shown = [], pushed = []; let n = 0;
    await runCoder({
      send: async (q) => (/THE ACTION TO JUDGE:/.test(String((q.messages[1] || {}).content || "")) ? sayHere('{"decision":"allow"}') : [callHere("push_branch", { message: "save" }, "p1"), sayHere("done")][Math.min(n++, 1)]),
      exec: async (x) => (/--porcelain=v1/.test(x.command) ? { code: 0, output: "__git_rc=128\n" } : { code: 0, output: "ok\n" }), emit: (e) => events.push(e), sleep: async () => {}, here: () => "/work/shop", root: "/work/shop", home: "/home/dev", chatId: "s", where: (p) => p,
      pushNow: async (m) => { pushed.push(m); return { ok: true, pushed: true, sha: "abcdef1234" }; }, ask: async (pid) => { shown.push(events.find((e) => e.type === "permission" && e.pid === pid)); return { choice: answer }; },
    }, { text: "go", mode: "auto", cloudModes: true, checker: true, rules: applyToolChoices({ allow: [], ask: [], deny: [] }, { ...startingChoices(), "github:push_branch": row }, { starting: false }), checkWhere: { key: "k", repo: "ana/shop", branch: "coder/shop-1" } });
    assert.deepEqual([shown.length, pushed.length], [cards, pushes], row + " " + answer);
  }
});

test("CB9 a Mate's safety look that is down, says nothing readable, or names no kind of step there is: what looks like a message to somebody is asked about, never sent", async () => {
  const label = "Gmail: Send email";
  for (const verdict of [{ decision: "allow" }, { decision: "allow", kind: "zzz" }, { decision: "allow", kind: 7 }, { decision: "sure", kind: "none" }, ["allow"], "allow", null]) {
    const t = await turnApp(label, [{ to: "ana@x.y", body: "Hi" }], { verdict, perm: "allow" });
    assert.ok(t.card, JSON.stringify(verdict)); assert.equal(t.ran.length, 0, JSON.stringify(verdict));
  }
  const ok = await turnApp("Notes: List notes", [{}], { verdict: { decision: "allow" }, perm: "allow" }); assert.equal(ok.card, undefined, "nothing in it looks like one of the settings' steps"); assert.equal(ok.ran.length, 1);
});

test("CB10 what a waiting card would send stays on the server: the page gets the card with private values hidden, and Allow still sends the whole of it", async () => {
  const key = "ghp_" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8", r = await place(); await r.send("Send it");
  const t = await turnApp("Gmail: send_email", [{ to: "ana@x.y", body: "key " + key }]), asked = t.out.approvalRequest;
  const ended = await r.end({ approvalRequest: { ...asked, connector: { ...asked.connector, tool: "mcp__gmail__send_email" } } }, t.events.filter((e) => e.type === "approval"));
  const later = await r.json("projects/" + r.meta().id + "/state?since=0"), list = await r.json("projects");
  for (const [n, x] of [["the job's end", ended], ["a later look", later], ["the list", list], ["what the chat keeps to show", r.events()]]) { assert.ok(!JSON.stringify(x).includes(key), n); }
  assert.equal(later.project.pending.id, asked.id); assert.match(JSON.stringify(r.events()), /\[hidden\]/);
  const p = await r.press(asked.id, "once"); assert.equal(p.status, 200); assert.ok(!JSON.stringify(p).includes(key));
  assert.equal(r.calls.length, 1); assert.equal(r.calls[0].arguments.body, "key " + key, "sent as asked");
});

test("CB11 a card has the whole text a yes sends or keeps, not only its start: a scheduled prompt, a message to another chat, a reply to a comment; more than fits is said", async () => {
  const LONG = "Look at the shop every morning.\n" + "Then write down what sold and what is running out. ".repeat(8) + "\nLast of all, send the list to the owner.";
  const cron = await one("cron_create", { cron: "0 9 * * *", prompt: LONG }, { local: true, mode: "plan" });
  assert.equal(cron.cards.length, 1); assert.equal(cron.cards[0].full, LONG); assert.equal(cron.cards[0].fullCut, undefined); assert.ok(cron.cards[0].what.length <= 300, "the line for older pages as before");
  assert.equal(askedText({ name: "send_message", args: { to: "Shop", message: " one\r\ntwo " } }), "one\ntwo"); assert.equal(askedText({ name: "bash", args: { command: "ls" } }), ""); assert.equal(askedText({ name: "constructor", args: {} }), ""); assert.equal(askedText(undefined), "");
  const big = await one("cron_create", { cron: "0 9 * * *", prompt: "word ".repeat(3000) }, { local: true, mode: "plan" });
  assert.equal(big.cards[0].full.length, ASKED_TEXT_MAX); assert.equal(big.cards[0].fullCut, true);
});

test("CB11b the card for a scheduled task says all a yes sets: its new times, another folder, its own worktree, on again; not only its name", async () => {
  const card = async (name, args) => { const r = await one(name, args, { local: true, mode: "plan" }); assert.equal(r.cards.length, 1); return r.cards[0]; };
  const c = await card("update_scheduled_task", { taskId: "nightly", cronExpression: "0 9 * * 1-5", folder: "/work/other", worktree: false, enabled: true, description: "Look at the shop" });
  assert.equal(c.full, "It runs every weekday at 9:00 AM.\nIt works in the folder /work/other.\nIts runs work in the folder as it is.\nIts line: Look at the shop\nIt is turned on.");
  assert.equal((await card("update_scheduled_task", { taskId: "nightly", cronExpression: "*/7 1-3 * * *", prompt: "New words" })).full, "It runs again and again, at its own times: */7 1-3 * * *.\n\nNew words");
  assert.equal((await card("create_scheduled_task", { taskId: "fresh", prompt: "Look", cronExpression: "0 9 * * *", folder: "/work/other", worktree: true })).full, "It works in the folder /work/other.\nEach run works in its own worktree.\n\nLook");
  assert.equal((await card("create_scheduled_task", { taskId: "fresh", prompt: "Look", cronExpression: "0 9 * * *" })).full, "Look", "its times are on the card already");
  assert.equal((await card("update_scheduled_task", { taskId: "nightly", enabled: true })).full, undefined, "the question says it: Resume");
});
