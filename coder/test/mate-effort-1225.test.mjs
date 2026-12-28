// MATE'S OWN EFFORT (2026-12-25, container/gloopy-effort.mjs): each AI call's level, chosen by Mate, raised by the app, never shown.
// A stand-in model; no network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { runCoder } from "../container/coder-agent.mjs";
import { GLOOPY_SYSTEM, GLOOPY_TOOLS } from "../container/gloopy-agent.mjs";
import { MATE_EFFORT, EFFORT_TOOL, EFFORT_RULE, mateEffort, wentWrong } from "../container/gloopy-effort.mjs";
import { CODER_MODELS } from "../container/coder-model.mjs";
import { GLOOPY_ID, usageSummary } from "../src/coder-routes.mjs";
import { writeSchedules } from "../src/gloopy-schedules.mjs";
import { rig, say } from "./fixtures/mate-rig.mjs";

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const step = (name, args, id) => say("", [call(name, args, id)]), effort = (level, id = "e" + level) => step("effort", { level }, id);
/** A run: the effort of each of Mate's calls, and of its checks. */
async function run(steps, extra = {}, deps = {}) {
  const sent = [], checks = [], events = [], reqs = []; let i = 0;
  const out = await runCoder({ exec: async () => ({ code: 0, output: "ran" }), emit: (e) => events.push(e), ...deps, send: async (q) => { if (!(q.tools || []).length) { checks.push(q.effort); return say(JSON.stringify(deps.verdict || { decision: "allow", kind: "none", why: "" })); } sent.push(q.effort); reqs.push(q); return steps[Math.min(i++, steps.length - 1)]; } },
    { text: "go", system: GLOOPY_SYSTEM, tools: GLOOPY_TOOLS, nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, ownEffort: {}, ...extra });
  return { out, sent, checks, events, reqs };
}
const page = { act: async () => ({ text: "Did it", shot: "", thumb: "" }), describe: async () => ({ element: { role: "button", name: "Go on" }, url: "https://shop.example/", host: "shop.example", frameHost: "shop.example", title: "Shop" }) };
const click = (id) => step("browser", { action: "click", ref: "e1" }, id);

test("EF1 a job starts on low; Mate raises and lowers it for its next steps; the tool is never a step in the chat, and only low, medium and high are taken", async () => {
  assert.equal(MATE_EFFORT, "auto"); assert.deepEqual(EFFORT_TOOL.function.parameters.properties.level.enum, ["low", "medium", "high"]);
  for (const l of ["low", "medium", "high"]) assert.ok(CODER_MODELS[0].efforts.includes(l));
  const r = await run([effort("medium"), step("bash", { command: "ls" }, "b1"), effort("low"), effort("xhigh"), say("Done.")], { effort: "high" });
  assert.deepEqual(r.sent, ["low", "medium", "medium", "low", "low"]); assert.equal(r.out.effortLevel, "low");
  assert.doesNotMatch(JSON.stringify(r.events), /effort/i); assert.equal(r.events.filter((e) => e.type === "bash").length, 1);
  const tool = (id) => r.out.messages.find((m) => m.tool_call_id === id).content; assert.match(tool("emedium"), /^ok: medium/); assert.match(tool("exhigh"), /^error: level is low, medium or high/);
  // Told when, in its instructions, the same at every call (so the start of each request stays as the cache has it).
  for (const w of [/quick fact/, /comparing/, /money, contracts/, /went wrong/, /never speak of it/]) assert.match(EFFORT_RULE, w);
  const heads = new Set(r.reqs.map((q) => JSON.stringify([q.messages[0], q.tools]))); assert.equal(heads.size, 1); assert.ok(r.reqs[0].messages[0].content.includes(EFFORT_RULE)); assert.equal(r.reqs[0].tools.at(-1).function.name, "effort");
});
test("EF2 two steps in a row that failed, or were the same again, raise it one level; one that worked between them doesn't", async () => {
  const bad = (n) => step("bash", { command: "try " + n }, "b" + n), exec = async (x) => (/^try/.test(x.command) || /try /.test(x.command) ? { code: 1, output: "no such thing" } : { code: 0, output: "ran" });
  let r = await run([bad(1), bad(2), bad(3), bad(4), bad(5), say("ok")], {}, { exec }); assert.deepEqual(r.sent, ["low", "low", "medium", "medium", "high", "high"]);
  r = await run([bad(1), step("bash", { command: "ls" }, "g"), bad(2), step("bash", { command: "pwd" }, "h"), say("ok")], {}, { exec }); assert.deepEqual(new Set(r.sent), new Set(["low"]));
  const m = mateEffort(), same = { name: "browser", args: { action: "click", ref: "e1" }, text: "Did it" }; m.steps([same, same]); assert.equal(m.level(), "low"); m.steps([same]); assert.equal(m.level(), "medium");
  for (const t of ["error: no element has that ref", "Exit code 1\nno", "error: the page could not be loaded"]) assert.equal(wentWrong(t), true, t);
  for (const t of ["ran", "Exit code 0", "not done: the owner's Permissions page never allows this tool (Commands).", "waiting for the owner's OK to: Buy"]) assert.equal(wentWrong(t), false, t);
});
test("EF3 a step that buys, books, signs up, deletes or changes an account gets at least medium; the others, and one on Never, don't; the checks stay on low", async () => {
  for (const [kind, want] of [["buy", "medium"], ["book", "medium"], ["signup", "medium"], ["delete", "medium"], ["account", "medium"], ["post", "low"], ["none", "low"]]) {
    const r = await run([click("c1"), say("ok")], { permissions: { buy: "allow", book: "allow", delete: "allow", signup: "allow", account: "allow", post: "allow" } }, { browser: page, verdict: { decision: "allow", kind, why: "x" } }); assert.deepEqual(r.sent, ["low", want], kind); assert.deepEqual(new Set(r.checks), new Set(["low"]), kind);
  }
  let r = await run([click("c1"), say("ok")], { permissions: { buy: "deny" } }, { browser: page, verdict: { decision: "allow", kind: "buy", why: "x" } }); assert.deepEqual(r.sent, ["low", "low"]);
  r = await run([effort("high"), click("c1"), say("ok")], { permissions: { buy: "allow", book: "allow", delete: "allow", signup: "allow", account: "allow", post: "allow" } }, { browser: page, verdict: { decision: "allow", kind: "buy", why: "x" } }); assert.deepEqual(r.sent, ["low", "high", "high"], "never lowered by it"); assert.deepEqual(new Set(r.checks), new Set(["low"]));
});
test("EF4 switched off with the one constant: every call on that level, no tool and no word of it; Coder is untouched", async () => {
  const r = await run([step("bash", { command: "ls" }, "b1"), say("ok")], { ownEffort: { mode: "medium" }, effort: "high" }); assert.deepEqual(r.sent, ["medium", "medium"]); assert.equal(r.reqs[0].tools.some((t) => t.function.name === "effort"), false); assert.equal(r.reqs[0].messages[0].content.includes(EFFORT_RULE), false); assert.equal(r.out.effortLevel, undefined);
  const m = mateEffort({ mode: "medium", start: "high" }); m.kind("buy"); assert.match(m.set("high"), /^error/); assert.equal(m.level(), "medium");
  const c = await run([say("ok")], { ownEffort: null, tools: undefined, who: "Coder", effort: "high" }); assert.deepEqual(c.sent, ["high"]); assert.equal(c.reqs[0].tools.some((t) => t.function.name === "effort"), false);
});
test("EF5 a helper has its own: low at first, raised by itself, and its helper's level is not the chat's", async () => {
  const helper = { system: "You are a helper.", tools: GLOOPY_TOOLS.filter((t) => t.function.name === "bash"), browserTool: null, context: "x" };
  const r = await run([effort("high"), step("helpers", { tasks: [{ name: "A", task: "look" }] }, "h"), effort("medium", "in"), say("found"), say("ok")], { helper }); assert.deepEqual(r.sent, ["low", "high", "low", "medium", "high"]); assert.doesNotMatch(JSON.stringify(r.events), /effort/i);
});
test("EF6 through the real Worker and machine: it lasts over the job's card, starts on low at the next message and in a scheduled run, and each call's level is kept beside its usage", async () => {
  const r = await rig(), P = "projects/" + GLOOPY_ID + "/", lv = (n) => r.seen.filter((q) => (q.tools || []).length).slice(n).map((q) => q.effort), n = () => r.seen.filter((q) => (q.tools || []).length).length;
  const script = (steps) => { let i = 0; r.answer = (q) => (!(q.tools || []).length ? say('{"decision":"allow","kind":"none","why":""}') : { ...steps[Math.min(i++, steps.length - 1)], usage: { in: 100, out: 5, cached: 80, effort: q.effort } }); };
  try {
    await r.go("gloopy"); await r.json(P + "permissions", { method: "POST", body: { set: { t_bash: "ask" } } }); const bash = (id) => step("bash", { command: "echo hi" }, id);
    script([effort("high"), bash("b1"), say("Done.")]); await r.send(GLOOPY_ID, "a contract"); await r.until(GLOOPY_ID); assert.deepEqual(lv(0), ["low", "high"]);
    const m = r.meta(GLOOPY_ID); assert.deepEqual(m.usage.efforts, ["low", "high"]); assert.deepEqual(m.usage.each.map((x) => x.slice(0, 4)), [["low", 100, 80, 5], ["high", 100, 80, 5]]);
    let at = n(); script([bash("b2"), say("Done.")]); const a = await r.json(P + "approve", { method: "POST", body: { id: m.pending.id, decision: "once" } }); await r.send(GLOOPY_ID, a.said, { body: { card: true } }); await r.until(GLOOPY_ID); assert.deepEqual(new Set(lv(at)), new Set(["high"]), "the same job goes on as it was");
    at = n(); script([say("Hi!")]); await r.send(GLOOPY_ID, "hello"); await r.until(GLOOPY_ID); assert.deepEqual(lv(at), ["low"]); assert.doesNotMatch(JSON.stringify(r.events(GLOOPY_ID)), /effort/i);
    at = n(); script([effort("medium"), say("Read.")]); await writeSchedules(r.bucket, "u1", "me@x.y", { items: [r.schedule("u1")] }); await r.tick(); await r.settle(); assert.deepEqual(lv(at), ["low", "medium"]);
  } finally { r.stop(); }
  const u = usageSummary([{ effort: "low", in: 3 }, { effort: "low", kind: "check", in: 9 }], 1, { each: true }); assert.deepEqual([u.calls, u.each, u.checker.calls], [1, [["low", 3, 0, 0, 0, 0]], 1]); assert.equal(usageSummary([], 1).each, undefined);
});
