// MATE IN THE CLOUD, END TO END (2026-12-24): what a person does, through the real Worker, host and machine service, with a stand-in
// model (fixtures/mate-rig.mjs). No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { handleCoder, GLOOPY_ID } from "../src/coder-routes.mjs";
import { addWebhook, hookKey, HOOK_BODY_MAX } from "../src/gloopy-webhooks.mjs";
import { rig, say } from "./fixtures/mate-rig.mjs";

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const P = "projects/" + GLOOPY_ID + "/", perms = (r, set) => r.json(P + "permissions", { method: "POST", body: { set } });
/** The model's answers in order; a request without tools (a title, a check) gets a plain allow. */
const script = (steps) => { let i = 0; return (q) => { if (!(q.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}'); const s = steps[Math.min(i++, steps.length - 1)]; return typeof s === "function" ? s(q) : s; }; };
const toolText = (r, id) => { for (const q of [...r.seen].reverse()) { const m = q.messages.find((x) => x.role === "tool" && x.tool_call_id === id); if (m) return String(m.content); } return ""; };
const allow = async (r, decision = "once") => { const p = r.meta(GLOOPY_ID).pending, a = await r.json(P + "approve", { method: "POST", body: { id: p.id, decision } }); assert.equal(a.status, 200, JSON.stringify(a)); const s = await r.send(GLOOPY_ID, a.said, { body: { card: true } }); assert.equal(s.status, 200, JSON.stringify(s)); await r.until(GLOOPY_ID); };

test("ME1 a call to a webhook's address is read only as far as its limit, before anyone has shown the key", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); const w = await addWebhook(r.bucket, "u1", "me@x.y", { id: "h" + "0".repeat(19) + "1", name: "Orders", task: "Read it." }, Date.now(), GLOOPY_ID);
    let given = 0; const part = new Uint8Array(16 * 1024);
    const body = new ReadableStream({ pull(c) { given += part.length; if (given > 64 * HOOK_BODY_MAX) c.close(); else c.enqueue(part); } });
    const hook = (o) => handleCoder(new Request("https://gofarther.dev/api/coder/gloopy-hook/" + w.id, { method: "POST", duplex: "half", ...o }), r.env, {}, r.deps);
    const big = await hook({ body }); assert.equal(big.status, 413); assert.match((await big.json()).error, /over 64 KB/); assert.ok(given <= HOOK_BODY_MAX + 3 * part.length, "read " + given);
    assert.equal((await hook({ body: "{}" })).status, 401); assert.ok((await hook({ body: "{}", headers: { Authorization: "Bearer " + (await hookKey(r.env, w.id)) } })).status < 300); await r.settle();
  } finally { r.stop(); }
});
test("ME2 a tool allowed for the job stays allowed through the job's other cards; the person's next message begins another job", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); await perms(r, { t_read: "ask", t_bash: "ask" });
    const glob = (id) => say("", [call("glob", { pattern: "*.md" }, id)]), bash = (id) => say("", [call("bash", { command: "echo hi" }, id)]);
    r.answer = script([glob("g1"), glob("g2"), bash("b1"), bash("b2"), glob("g3"), say("Which one?"), glob("g4"), say("Done.")]);
    await r.send(GLOOPY_ID, "tidy up"); await r.until(GLOOPY_ID); assert.equal(r.meta(GLOOPY_ID).pending.tool.key, "t_read");
    await allow(r); assert.equal(r.meta(GLOOPY_ID).pending.tool.key, "t_bash", "reading goes on, the command asks");
    await allow(r); assert.equal(r.meta(GLOOPY_ID).pending, null, "reading was not asked about again: " + JSON.stringify(r.meta(GLOOPY_ID).pending)); assert.match(toolText(r, "b2"), /hi/); assert.doesNotMatch(toolText(r, "g3"), /waiting for the owner/);
    await r.send(GLOOPY_ID, "and now this"); await r.until(GLOOPY_ID); assert.equal(r.meta(GLOOPY_ID).pending.tool.key, "t_read", "a new job asks again");
  } finally { r.stop(); }
});
test("ME3 a choice changed on the Permissions page while Mate works holds from its next step; an Ask card is still there after a reload, and changing any choice closes it", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); let n = 0; r.hold = () => ++n === 2; const bash = (id, c) => say("", [call("bash", { command: c }, id)]);
    r.answer = script([bash("b1", "echo one"), bash("b2", "echo two"), bash("b3", "echo three"), say("Done.")]);
    await r.send(GLOOPY_ID, "go"); await r.gate(); const s = await perms(r, { t_bash: "deny" }); assert.equal(s.permissions.t_bash, "deny"); r.open(); await r.until(GLOOPY_ID);
    assert.match(toolText(r, "b1"), /one/); assert.match(toolText(r, "b2"), /never allows this tool \(Commands\)/);
    await perms(r, { t_bash: "ask" }); r.answer = script([bash("b4", "echo four"), say("Done.")]); await r.send(GLOOPY_ID, "again"); await r.until(GLOOPY_ID);
    const back = await r.json("projects/" + GLOOPY_ID); assert.equal(back.project.pending.step, "Run a command: echo four"); assert.equal(back.events.filter((e) => e.type === "approval").length, 1);
    const c = await perms(r, { t_page: "ask" }); assert.equal(c.closed, true); assert.equal(r.meta(GLOOPY_ID).pending, null);
  } finally { r.stop(); }
});
test("ME4 an account whose Mates are all on its own computer still has its Permissions, rules, sites and Vault; nothing else, and only with the switch for it on", async () => {
  const r = await rig();
  try {
    r.env.GLOOPY_ON = ""; assert.equal((await r.json(P + "permissions")).status, 404);
    r.env.GLOOPY_LOCAL = "on"; let g = await r.json(P + "permissions"); assert.equal(g.status, 200); assert.equal(g.permissions.t_bash, "allow");
    assert.equal((await perms(r, { t_bash: "ask" })).permissions.t_bash, "ask"); assert.equal((await r.json(P + "permissions")).permissions.t_bash, "ask");
    for (const a of ["rules", "sites", "options", "signins", "logins", "cards", "contacts"]) assert.equal((await r.json(P + a)).status, 200, a);
    for (const [a, o] of [["message", { method: "POST", body: { text: "hi" } }], ["schedules", {}], ["computer", {}], ["webhooks", {}]]) assert.ok((await r.json(P + a, o)).status >= 400, a);
    assert.deepEqual(r.calls, [], "no machine was asked for");
  } finally { r.stop(); }
});
test("ME5 the model fails: said in plain words in the chat, the message kept, and the next one works", async () => {
  const r = await rig();
  try {
    await r.go("gloopy"); r.answer = () => { throw new Error("HTTP 500 upstream"); }; await r.send(GLOOPY_ID, "hello"); await r.until(GLOOPY_ID);
    const ev = r.events(GLOOPY_ID); assert.equal(ev[0].text, "hello"); const e = ev.filter((x) => x.type === "error").at(-1); assert.ok(e, JSON.stringify(ev)); assert.doesNotMatch(JSON.stringify(ev), /Coder/); assert.match(e.text, /^The AI could not be reached/);
    r.answer = () => say("Hi!"); await r.send(GLOOPY_ID, "again"); await r.until(GLOOPY_ID); assert.match(JSON.stringify(r.events(GLOOPY_ID)), /Hi!/);
  } finally { r.stop(); }
});
