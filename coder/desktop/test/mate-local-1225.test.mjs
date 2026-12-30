// MATE ON THIS COMPUTER, USED LIKE A PERSON AT ITS LIMITS, IN THE REAL APP (2026-12-25): fixtures/mate-person.js, with a scripted AI.
import { test } from "node:test";
import assert from "node:assert/strict";
import { start } from "./fixtures/gloopy-start.mjs";
import { SLOW, skip, slashes } from "./fixtures/real-app.mjs";

const run = (flow, words, label, { env = {} } = {}) => { const o = start({ label, script: [], env: { GLOOPY_FLOW: "p-" + flow, GLOOPY_BYWORDS: JSON.stringify(words), ...env } }); assert.equal(o.error, undefined, o.error); return o; };
const bash = (command) => ({ call: ["bash", { command }] }), read = (path) => ({ call: ["read", { path }] }), write = (path, content) => ({ call: ["write", { path, content }] }), text = (t) => ({ text: t });
const each = (f, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => f(i + 1)));

test("ML1 several Mates at once, one after another, and many waiting: every message has its own answer; one deleted while it works is gone whole", { skip, timeout: 400000 * SLOW }, () => {
  const o = run("many", { ...each((i) => ["together-" + i, [bash("sleep 3; echo t" + i), text("answer-together-" + i)]], 4), ...each((i) => ["row-" + i + "-", [text("answer-row-" + i + "-")]], 8), "busy-start": [bash("sleep 3"), text("answer-busy")], ...each((i) => ["waiting-" + i + "-", [text("answer-waiting-" + i + "-")]], 6), "long-one": [bash("sleep 30; echo x > late.txt"), text("never")] }, "ML1");
  assert.deepEqual(o.names.map((x) => x[0]).sort(), ["Café Zoë", "Fourth", "Inbox & <b>bold</b>", "Money"]); assert.deepEqual(o.posted, [200, 200, 200, 200]);
  o.together.forEach((t, i) => assert.deepEqual(t, ["me: together-" + (i + 1), "it: answer-together-" + (i + 1)])); assert.deepEqual(o.shown, [1, 2, 3, 4].map((i) => ["answer-together-" + i]));
  assert.deepEqual(o.row, Array.from({ length: 8 }, (_, i) => ["me: row-" + (i + 1) + "-", "it: answer-row-" + (i + 1) + "-"]));
  assert.deepEqual(o.line.filter((t) => t.startsWith("me: waiting")), Array.from({ length: 6 }, (_, i) => "me: waiting-" + (i + 1) + "-"), "each once, in order");
  assert.deepEqual([o.gone, o.left, o.names2.length, o.wrote], [{ ok: true }, [], 3, false]);
});
test("ML2 its Permissions page decides: Not now, Allow, Always allow (a folder, a row), Never, Always allow; the never list whatever it says", { skip, timeout: 400000 * SLOW }, (t) => {
  const F = "$HOME/Documents/Taxes/2025.txt", after = (w, ...calls) => [...calls, text("After " + w + ".")];
  const o = run("asks", { "ask-no": after("no", read(F)), "ask-once": after("once", read(F)), "ask-again": after("again", read(F)), "ask-same": after("same", read(F)), "cmd-ask": after("cmd", bash("echo one")), "cmd-free": after("free", bash("echo two")), "out-never": after("never", read(F)), "out-allow": after("allow", read(F), write("$HOME/Documents/new note.txt", "hi")), "key-tries": after("keys", read("$HOME/.ssh/id_ed25519"), read("$HOME/Documents/../.ssh/./id_ed25519"), bash("cat \"$HOME\"/.ssh/id_ed25519")) }, "ML2");
  for (const c of [o.c1, o.c2, o.c3]) { assert.match(slashes(c.text), /Read this file\?\s+In [^\n]*\/?Documents\/Taxes, outside its own folder/); assert.deepEqual(c.buttons, ["Decline", "Allow", "Add a note instead"]); }
  assert.equal(o.c4, true); assert.deepEqual(o.allowed.map(slashes), ["~/Documents/Taxes"]);
  assert.match(o.c5.text, /Run this command\?[\s\S]*echo one/); assert.deepEqual(o.c5.buttons, ["Decline", "Allow", "Add a note instead"]); assert.equal(o.row, "allow"); assert.deepEqual([o.c6, o.c7, o.c9], [true, true, true]); assert.match(slashes(o.c8.text), /Create new note\.txt\?\s+[\s\S]*Documents/, "outside its folders it asks, whatever was set before");
  const outs = Object.values(o.outs); t.diagnostic(JSON.stringify(outs)); assert.equal(outs.filter((x) => /total 41/.test(x)).length, 4, "once, always, the same again, and with everything allowed; not after No, and not on Never");
  assert.ok(o.sent.every((x) => x === "ok"), "no key reached the AI"); assert.doesNotMatch(JSON.stringify(outs), /Coder/); assert.doesNotMatch(o.chat.text, /Coder|Gloopy/);
  assert.equal(o.perms.some((x) => /^Files outside its folder/.test(x[0])), false, "not a row of the page"); assert.ok(o.perms.length > 5);
});
test("ML3 its folder: odd names, a very big file, thousands of files; deleted or moved by the person, the chat goes on", { skip, timeout: 400000 * SLOW }, () => {
  const o = run("files", { "make-odd": [write("Año nuevo é.txt", "x"), write("a 'quoted' name (1).md", "y"), text("Odd made.")], "read-huge": [read("huge.log"), text("Huge read.")], "list-many": [{ call: ["glob", { pattern: "many/*.txt" }] }, text("Many listed.")], "after-delete": [write("back.txt", "x"), text("Still here.")], "after-move": [bash("echo x > moved.txt"), text("Moved on.")] }, "ML3");
  assert.deepEqual(o.odd, ["Año nuevo é.txt", "a 'quoted' name (1).md"].sort()); assert.match(o.page, /in ~.Documents.Mate[\s\S]*Open folder[\s\S]*f\d+\.txt/); assert.deepEqual(o.left, [], "all in it went"); assert.deepEqual(o.again, [true, true]); if (process.platform !== "win32") assert.equal(o.held, false); assert.equal(o.moved[0], true); assert.ok(o.sent.length >= 9);
});
test("ML4 with the window closed it goes on: the job ends, a scheduled one runs, all there when it opens; the AI out of reach is said in plain words and the next message works", { skip, timeout: 500000 * SLOW }, () => {
  const o = run("shut", { "slow-job": [bash("sleep 4"), text("Slow done.")], "tick-task": [text("Ticked.")], "down-now": [text("no")], "up-now": [text("Up again.")] }, "ML4", { env: { CODER_MAX_RETRIES: "3" } });
  assert.deepEqual([o.before, o.hidden, o.stillHidden], [true, [false, false], true]); assert.ok(o.back.its.includes("Slow done.") && o.back.its.includes("Ticked.")); assert.doesNotMatch(o.down.text, /Coder|Gloopy|\b503\b|attempt/); assert.match(o.down.text, /The AI isn't answering\. Trying again…[\s\S]*The AI could not be reached\. Try again in a few minutes\./); assert.ok(o.down.mine.includes("down-now")); assert.equal(o.up.its.at(-1), "Up again.");
});
test("ML5 Settings: where its browser here is signed in, with Sign out; what it remembers, to read and change", { skip, timeout: 400000 * SLOW }, () => {
  const o = run("kept", { "remember-tea": [bash("mkdir -p \"$HOME/x\""), text("Noted.")] }, "ML5");
  assert.match(o.card.text, /Run this command\?\s+This uses files outside its own folder\.\s+mkdir/); assert.deepEqual(o.card.buttons, ["Decline", "Allow", "Add a note instead"]);
  assert.ok(["Memory", "Files", "This computer"].every((x) => o.tabs.includes(x)), o.tabs.join()); assert.ok(!o.tabs.includes("Permissions"), "Permissions is in the sidebar"); assert.ok(!o.tabs.includes("Computer"), "the cloud's computer is not this one's");
  assert.match(o.browser, /Where it is signed in[\s\S]*on this computer[\s\S]*mail\.example[\s\S]*You signed in[\s\S]*shop\.example[\s\S]*With your saved login/); assert.doesNotMatch(o.browser, /only-in-the-cloud|Gloopy|Coder/);
  assert.deepEqual(o.jar, ["mail.example"]); assert.deepEqual(o.after, ["mail.example"]);
  assert.deepEqual(o.memory.map((x) => x[0]), ["What Money remembers", "What all your Mates on this computer know about you"]);
});
test("ML6 together: a group where one hands to the other, a hand-over outside it, a reaction told with the next message, a suggested routine added", { skip, timeout: 500000 * SLOW }, () => {
  const call = (name, args) => ({ call: [name, args] });
  const o = run("together", { "trip-plan": [call("hand_over", { to: "Money", message: "money-part: does $183 fit?" }), text("It is $183 all in.")], "money-part": [text("Fits the budget.")], "pass-on": [call("hand_over", { to: "Rosa", message: "rosa-part: look up seats" }), text("Rosa has it.")], "rosa-part": [text("Seats looked up.")], "again-please": [call("suggest_routine", { name: "Totals", task: "Send my totals", every: "week", days: ["mon"], time: "09:00" }), text("Sent again.")] }, "ML6");
  assert.match(o.group, /Miami trip[\s\S]*trip-plan[\s\S]*Rosa[\s\S]*It is \$183 all in\.[\s\S]*Money[\s\S]*Fits the budget\./);
  for (const l of [o.rosaChat, o.moneyChat]) assert.ok(l.some((e) => e.type === "note" && e.text === "In the group “Miami trip”:"), JSON.stringify(l)); assert.ok(!o.moneyChat.some((e) => e.type === "user" && /group/.test(e.text)));
  assert.ok(o.handed.some((e) => e.type === "note" && /^Handed over by Money: rosa-part/.test(e.text)), JSON.stringify(o.handed));
  assert.equal(o.reacted, 200); assert.match(o.offer, /Do this every Monday at 9 AM\?/); assert.ok(o.jobs.some((t) => /Send my totals/.test(t)), JSON.stringify(o.jobs));
  assert.ok(o.last.some((e) => e.react === "\u{1F44D}")); assert.equal(o.last.filter((e) => e.type === "user").pop().text, "again-please", "the note for Mate is not shown as the person's words");
});
test("ML7 Stop: the command it waits for ends, what runs in the background goes on, the next message is answered; deleted, all of it ends", { skip: skip || (process.platform === "win32" && "process numbers of Git Bash are its own"), timeout: 400000 * SLOW }, () => {
  const o = run("stopped", { "start-server": [{ call: ["bash", { command: "echo $$ > server.txt; exec sleep 300", description: "Start the server", run_in_background: true }] }, text("Server is up.")], "long-check": [bash("echo $$ > check.txt; exec sleep 300"), text("Checked.")], "still-there": [text("Yes, here.")] }, "ML7");
  assert.deepEqual([o.server, o.after, o.end], [true, true, false]); assert.equal(o.said, 1); assert.deepEqual(o.gone, { ok: true });
});
