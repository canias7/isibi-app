// A CARD ASKED DURING ITS STEP IS DRAWN ABOVE IT (2026-12-01): a card asked while its step was already shown (a page read of
// another account's public page, a Read file outside the project) is saved after the step, and was drawn under it. Any tool's
// card of the same call is now drawn first, then the step, in live and finished chats; a card asked before its step changes nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ui = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const line = (head) => { const s = ui.indexOf(head); assert.ok(s >= 0, head); return ui.slice(s, ui.indexOf("\n", s)); };
const STEP = line("    S.events.forEach((e, i) => { if (e.type === 'bash' && e.id) lastStep[e.id] = i; });");
const CARD = line("    S.events.forEach((x, k) => { if (x.type === 'permission'");
const HOLD = line("        if (e.id && cardAfter[e.id] > i && !heldStep[e.id])");
const DRAW = line("      else if (e.type === 'permission') { out.push(permFrom(e, permHTML(e)));");
// The chat's order loop, cut down to steps and cards: each step is drawn where it is let through.
const order = new Function("S", "const lastStep = {}, cardAfter = {}, heldStep = {}, out = [];\n" + STEP + "\n" + CARD + `
  const draw = ([e]) => out.push('step ' + e.id);
  S.events.forEach((e, i) => {
    if (e.type === 'bash') {
      if (e.id && lastStep[e.id] !== i) return;
      ${HOLD.trim()}
      draw([e, i]); return;
    }
    if (e.type === 'permission') { out.push('card ' + e.id + ' ' + e.tool); const hs = e.id && cardAfter[e.id] === i ? heldStep[e.id] : null; if (hs) draw(hs); }
  });
  return out;`);

test("CO-1 a card asked during its step is drawn above it, for any tool", () => {
  const S = { events: [
    { type: "user", text: "read their page" },
    { type: "permission", pid: "p1", id: "c1", tool: "artifact", what: "Use Pages" },
    { type: "bash", id: "c1", tool: "artifact", command: 'Read "X" (summary)' },
    { type: "permission", pid: "p2", id: "c1", tool: "artifact", what: "Read X, another account's public page" },
    { type: "result", id: "c1", code: 0 },
    { type: "bash", id: "c2", tool: "read", verb: "Read", command: "/etc/hosts" },
    { type: "permission", pid: "p3", id: "c2", tool: "read", path: "/etc/hosts" },
    { type: "result", id: "c2", code: 0 },
    { type: "bash", id: "c3", tool: "bash", command: "ls" },
  ] };
  assert.deepEqual(order(S), ["card c1 artifact", "card c1 artifact", "step c1", "card c2 read", "step c2", "step c3"]);
});

test("CO-2 a card asked before its step, and unrelated events, keep their places", () => {
  const S = { events: [
    { type: "permission", pid: "p1", id: "c1", tool: "edit" },
    { type: "bash", id: "c1", tool: "edit" },
    { type: "permission", pid: "p2", id: "c9", tool: "bash" },
    { type: "bash", id: "c2", tool: "bash" },
  ] };
  assert.deepEqual(order(S), ["card c1 edit", "step c1", "card c9 bash", "step c2"]);
});

test("CO-3 the rule covers every tool and the drawing loop holds the step", () => {
  assert.doesNotMatch(CARD, /x\.tool === 'artifact'/);
  assert.match(CARD, /lastStep\[x\.id\] < k/);
  assert.match(DRAW, /group\.push\(hs\); flush\(\);/);
});
