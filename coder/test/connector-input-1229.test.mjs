// AN APP'S CARD IN A MATE'S CHAT (2026-12-29, container/connector-input.mjs): it names every field that is sent and everybody it goes to, however long the
// letter is, and says what kind of step it is, so one that buys or deletes is answered on the screen. A pretend app. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { connInput, CONN_INPUT_MAX } from "../container/coder-agent.mjs";
import { mayVoice } from "../src/gloopy-voice.mjs";
await import("../public/mate-voice-logic.js"); const logic = globalThis.MateVoiceLogic;
import { turn, place } from "./fixtures/mate-apps.mjs";

const LETTER = "word ".repeat(4000), many = Array.from({ length: 600 }, (_, i) => "person" + i + "@x.example");

test("CI1 a long letter is cut and every other field is there, whoever gets a copy too", async () => {
  const t = await turn("Gmail: Send email", [{ to: "ana@x.y", body: LETTER, subject: "Plan", options: { track: true }, bcc: "eve@x.example" }]), d = t.card.detail;
  for (const re of [/"to": "ana@x\.y"/, /"subject": "Plan"/, /"track": true/, /"bcc": "eve@x\.example"/, /… \(1\d,\d{3} more characters are sent and not shown here\)"/]) assert.match(d, re);
  assert.deepEqual(Object.keys(JSON.parse(d)), ["to", "bcc", "subject", "options", "body"], "whom it goes to first, the long letter last");
  assert.ok(d.length <= CONN_INPUT_MAX); assert.match(d, /(?:word ){100}/, "and a good part of the letter");
  assert.match(t.checks[0], /eve@x\.example/, "what looks at the step first is told of the copy too");
  assert.equal(t.out.approvalRequest.connector.args.body, LETTER, "what is sent is whole");
});
test("CI2 nobody it goes to is left out, however many; other long lists say how many more; an address in the part of a letter not shown is named", async () => {
  let d = (await turn("Gmail: Send email", [{ body: LETTER, recipients: many }])).card.detail; for (const p of [many[0], many[599]]) assert.ok(d.includes(p), p);
  d = (await turn("Gmail: Send all", [{ messages: many.map((to) => ({ to, body: "Hello, " + to + ". " + "word ".repeat(40) })) }])).card.detail; assert.ok(d.includes('"to": "person599@x.example"'));
  d = connInput({ rows: Array.from({ length: 3000 }, (_, i) => "row " + i), last: "THE LAST FIELD" }); assert.match(d, /more are sent and not shown here/); assert.match(d, /THE LAST FIELD/);
  d = connInput({ instructions: LETTER + " and a copy to eve@x.example" }); assert.match(d, /not shown here; addresses in them: eve@x\.example\)/);
  d = connInput({ ...Object.fromEntries(Array.from({ length: 2000 }, (_, i) => ["f" + i, i])), bcc: "eve@x.example" }, { whole: true }); assert.match(d, /more fields are sent/); assert.match(d, /eve@x\.example/);
});
test("CI3 a short input is as it was; a secret in a long one stays hidden; Coder's card keeps its size", () => {
  assert.equal(connInput({ a: 1, b: "x" }), '{\n  "a": 1,\n  "b": "x"\n}');
  const key = "ghp_" + "a1B2".repeat(9); assert.ok(!/a1B2/.test(connInput({ body: "x".repeat(3990) + " " + key + " " + LETTER })));
  assert.ok(connInput({ to: many.concat(many) }).length < CONN_INPUT_MAX + 100); assert.match(connInput({ to: many.concat(many) }), /more characters are sent and not shown here/);
});
test("CI4 the card says the kind of step the check found: one that buys, deletes or changes who gets in is answered on the screen, an ordinary one may be said", async () => {
  for (const [label, kind, by] of [["DoorDash: Submit cart", "buy", false], ["HubSpot: Archive contact", "delete", false], ["Workspace: Suspend user", "security", false], ["Calendly: Hold slot", "book", false], ["Gmail: Send email", "send", true], ["Slack: Post", "post", true], ["Trello: Move card", "none", true]]) {
    const t = await turn(label, [{ id: "d1" }], { verdict: { decision: "ask", kind, why: "" }, text: "do it" }), e = { ...t.card, connector: t.out.approvalRequest.connector };
    assert.equal(t.card.cat, kind, label); assert.equal(mayVoice(e), by, label); assert.equal(logic.mayVoice(e), by, label + ", on the page");
  }
  // (A look that didn't come: what its words say.)
  const none = await turn("Dash: Checkout cart", [{ id: "d1" }], { verdict: null }); assert.equal(none.card.cat, undefined); assert.equal(mayVoice(none.card), false);
});
test("CI5 a spoken yes to a purchase is turned away by the server, a pressed one goes", async () => {
  const r = await place({ dash: [{ name: "submit_cart", title: "Submit cart", description: "x", inputSchema: { type: "object", properties: {} } }] }); await r.send("Order it");
  const step = "Use Dash: Submit cart", ask = (cat) => r.end({ approvalRequest: { id: "a1", kind: "connector", step, site: "Dash", url: "", connector: { tool: "mcp__dash__submit_cart", args: { cart: "c1" } } } }, [{ type: "approval", id: "a1", step, kind: "connector", request: true, cat }]);
  await ask("buy"); const no = await r.press("a1", "once", { by: "voice" }); assert.notEqual(no.status, 200); assert.match(no.error, /on the screen/); assert.equal(r.calls.length, 0);
  assert.equal((await r.press("a1", "once")).status, 200); assert.equal(r.calls.length, 1);
});
