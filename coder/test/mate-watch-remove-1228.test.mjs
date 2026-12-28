// REMOVING A WATCH (2026-12-28): the card says which one goes, by its name as it is now; an id that isn't there is refused by the tool
// itself and nobody is asked about nothing. The real loop and the real watch kit; the Worker's answer and the AI are stand-ins.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runCoder } from "../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS } from "../container/gloopy-agent.mjs";
import { ALL_KEYS } from "../container/gloopy-permissions.mjs";
import { WATCH_TOOL, watchTools } from "../container/gloopy-watch.mjs";
import { toolForever } from "../container/mate-sure.mjs";

const ALLOW = Object.fromEntries(ALL_KEYS.map((k) => [k, "allow"]));
const W = { id: "w1", name: "Book sale", words: "When library.example changes", task: "Tell me", until: Date.now() + 864e5 };
/** One `watch` call by a Mate. `list`: what the app answers when it is asked for the watches (a function, or the watches). */
async function one(args, { list = [W], asHelper } = {}) {
  const asked = [], events = []; let i = 0;
  const kit = watchTools({ ask: async (b) => { asked.push(b.action); if (b.action === "list") return typeof list === "function" ? list() : { ok: true, watches: list }; const w = (Array.isArray(list) ? list : [W]).find((x) => x.id === b.id); return w ? { ok: true, watch: w } : { ok: false, error: "Nothing here has that id." }; } });
  const steps = [{ message: { role: "assistant", content: "", tool_calls: [{ id: "x1", type: "function", function: { name: "watch", arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } }, { message: { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } }];
  const out = await runCoder({ send: async () => steps[Math.min(i++, 1)], exec: async () => ({ code: 0, output: "" }), emit: (e) => events.push(e) },
    { text: "go", system: GLOOPY_SYSTEM, tools: [...GLOOPY_TOOLS, WATCH_TOOL], nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, permissions: ALLOW, mateKits: [kit], asHelper }, { mateKits: [kit] });
  return { asked, card: events.find((e) => e.type === "approval"), reply: String((out.messages.find((m) => m.role === "tool") || {}).content) };
}

test("WR1 the card names the watch, and nothing is removed before the yes", async () => {
  const t = await one({ action: "remove", id: "w1" });
  assert.equal(t.card.sure.title, "Delete the watch “Book sale” forever?"); assert.deepEqual(t.asked, ["list"]);
});
test("WR2 an id that isn't there asks nobody: the tool says so", async () => {
  const t = await one({ action: "remove", id: "nope" });
  assert.equal(t.card, undefined); assert.match(t.reply, /Nothing here has that id/); assert.deepEqual(t.asked, ["list", "remove"]);
});
test("WR3 the app can't be asked: it still asks first, without the name", async () => {
  for (const list of [() => null, () => { throw new Error("away"); }, () => ({ ok: false, error: "x" })]) { const t = await one({ action: "remove", id: "w1" }, { list }); assert.equal(t.card.sure.title, "Delete the watch forever?"); assert.ok(!t.asked.includes("remove")); }
});
test("WR4 pausing and changing one need no card and no extra question to the app", async () => {
  for (const action of ["pause", "resume"]) { const t = await one({ action, id: "w1" }); assert.equal(t.card, undefined); assert.deepEqual(t.asked, [action]); }
  const g = (id, watches) => toolForever("watch", { action: "remove", id }, { lists: { watches } });
  assert.equal(g("w1", [W]).gone, "the watch “Book sale”"); assert.equal(g("w2", [W]), null); assert.equal(g("w1", undefined).gone, "the watch");
});
