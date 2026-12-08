// A LOCAL CHAT'S SCHEDULED TASKS, CHECKED AGAINST THE REFERENCE APP'S DOCS (2026-12-07). No paid model call: a scripted model.
//   CG1 a fire whose prompt is a /skill runs it as that skill, only one Coder may load itself (scheduled-tasks.md: "A scheduled
//       fire only runs skills that Claude is allowed to invoke on its own"; built-ins, disable-model-invocation, skillOverrides
//       off and MCP prompts reach Coder as plain text).
//   CG2 the changelog: "scheduled tasks and /loop ask before running a skill that declares allowed-tools or hooks; add
//       Skill(name) to permissions.allow to run it unattended".
//   CG3 UserPromptSubmit hooks run on each scheduled fire, a /loop wake-up too (hooks.md).
//   CG4 Stop hooks' session_crons lists a local chat's tasks and wake-up, its durable ones too (they still end with the app).
//   CG5 end to end through a local turn: a turn makes a one-shot, the page's fire text runs it as the next turn.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as H from "../container/coder-hooks.mjs";
import { skillFrom, scheduledSlash, SCHEDULED_HEAD_RE } from "../container/coder-skills.mjs";
import { cronRunText, scheduledTurn, sessionCrons, cronState } from "../container/coder-schedule.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const ROOT = "/home/ana/shop";
const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const skill = (name, extra = "") => skillFrom("---\nname: " + name + "\ndescription: Review a pull request\n" + extra + "---\nReview pull request $ARGUMENTS carefully.", name, ROOT + "/.claude/skills/" + name);
const fire = (prompt, recurring = true) => cronRunText("cron", { id: "ab12cd34", cron: "*/20 * * * *", prompt, recurring, tz: "UTC" });

async function turn(steps, { text, skills = [], hooks = {}, rules = null, answers = [], schedule = null } = {}) {
  const { runCoder } = await import("../container/coder-agent.mjs");
  const events = [], seen = [], hookCalls = [], cards = [];
  let n = 0, k = 0;
  const r = await runCoder({
    send: async (req) => { seen.push(req); return steps[Math.min(n++, steps.length - 1)]; },
    exec: async (x) => {
      const mark = /<<coder-hook-stderr-[a-z0-9]+>>/.exec(String(x.command));
      if (mark && x.hook === true) { hookCalls.push(JSON.parse(x.payload)); return { code: 0, output: "\n" + mark[0] + "\n" }; }
      return { code: 0, output: "ok\n" };
    },
    emit: (e) => events.push(e),
    ask: async (pid) => { cards.push(events.find((e) => e.type === "permission" && e.pid === pid)); return answers[k++] || { choice: "yes" }; },
    here: () => ROOT, root: ROOT, home: "/home/ana", chatId: "cron-gaps", toolSearch: "false", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
  }, { text, mode: "default", rules: rules || { allow: [], ask: [], deny: [] }, skills, hooks: H.hooksFrom({ hooks }, "settings").list, local: { folder: ROOT, home: "/home/ana", platform: "linux", os: "Linux", shell: "/bin/bash" }, ...(schedule ? { schedule } : {}) });
  const sent = seen.length ? seen[0].messages.filter((m) => m.role !== "system").map((m) => String(m.content || "")).join("\n---\n") : "";
  return { r, events, seen, sent, hookCalls, cards: cards.filter(Boolean) };
}
const HOOK = (event) => ({ [event]: [{ hooks: [{ type: "command", command: "./check.sh" }] }] });

test("CG1 scheduledSlash: a fire's /skill is that skill only when Coder may load it itself", () => {
  const ok = skill("review-pr"), hidden = skill("deploy", "disable-model-invocation: true\n"), off = { ...skill("lint"), override: "off" }, mcp = { ...skill("list_prs"), mcp: true };
  const all = [ok, hidden, off, mcp];
  assert.equal(scheduledSlash(fire("/review-pr 1234"), all).skill, ok);
  assert.equal(scheduledSlash(fire("/review-pr 1234"), all).args, "1234");
  assert.equal(scheduledSlash(cronRunText("wake", { reason: "next check", prompt: "/review-pr 9" }), all).skill, ok, "a /loop wake-up too");
  for (const t of ["/deploy now", "/lint", "/list_prs", "/clear", "/model grok"]) assert.equal(scheduledSlash(fire(t), all), null, t);
  assert.equal(scheduledSlash("/review-pr 1234", all), null, "a typed message is not a fire");
  // (The page's fire text is the runner's: its header reads as a scheduled run.)
  assert.match(PAGE, /text = '\(Scheduled task ' \+ c\.id \+ ', ' \+ lcWords\(c\) \+ \(c\.recurring \? '' : ', once'\) \+ '\.\)\\n\\n' \+ c\.prompt/);
  assert.match(PAGE, /text = '\(Self-paced \/loop wake-up: ' \+ String\(w\.reason \|\| ''\)\.slice\(0, 200\) \+ '\)\\n\\n' \+ w\.prompt/);
  assert.ok(SCHEDULED_HEAD_RE.test("(Scheduled task ab12cd34, every 20 minutes.)\n\n/review-pr 1"));
});

test("CG1b a fire of `/loop 20m /review-pr 1234` loads the skill with its arguments; a disable-model-invocation one goes as plain text", async () => {
  const a = await turn([say("Reviewed.")], { text: fire("/review-pr 1234"), skills: [skill("review-pr")] });
  assert.match(a.sent, /<command-name>\/review-pr<\/command-name>\n[^]*?Review pull request 1234 carefully\./);
  assert.ok(a.events.some((e) => e.type === "note" && e.text === "Loaded the skill review-pr."));
  const b = await turn([say("Ok.")], { text: fire("/deploy now"), skills: [skill("deploy", "disable-model-invocation: true\n")] });
  assert.doesNotMatch(b.sent, /<command-name>\/deploy/);
  assert.match(b.sent, /\n\n\/deploy now/);
});

test("CG2 a fire asks before running a skill that declares allowed-tools or hooks; Skill(name) in allow runs it unattended", async () => {
  const sk = () => skill("review-pr", "allowed-tools: Bash(gh *)\n");
  const no = await turn([say("Ok.")], { text: fire("/review-pr 1234"), skills: [sk()], answers: [{ choice: "no" }] });
  assert.equal(no.cards.length, 1);
  assert.match(no.cards[0].what || "", /Run the skill review-pr for a scheduled task/);
  assert.doesNotMatch(no.sent, /<command-name>\/review-pr/);
  assert.ok(no.events.some((e) => e.type === "note" && /was not run for this scheduled task/.test(e.text)));
  const yes = await turn([say("Ok.")], { text: fire("/review-pr 1234"), skills: [sk()], answers: [{ choice: "yes" }] });
  assert.equal(yes.cards.length, 1);
  assert.match(yes.sent, /<command-name>\/review-pr<\/command-name>/);
  const ruled = await turn([say("Ok.")], { text: fire("/review-pr 1234"), skills: [sk()], rules: { allow: ["Skill(review-pr)"], ask: [], deny: [] } });
  assert.equal(ruled.cards.length, 0, "no card with Skill(review-pr) allowed");
  assert.match(ruled.sent, /<command-name>\/review-pr<\/command-name>/);
  // (Typed by the owner, it is their own /name: no card, as before.)
  const typed = await turn([say("Ok.")], { text: "/review-pr 1234", skills: [sk()] });
  assert.equal(typed.cards.length, 0);
});

test("CG3 UserPromptSubmit hooks run on a scheduled fire and on a /loop wake-up", async () => {
  const a = await turn([say("Checked.")], { text: fire("check the deploy"), hooks: HOOK("UserPromptSubmit") });
  const up = a.hookCalls.filter((x) => x.hook_event_name === "UserPromptSubmit");
  assert.equal(up.length, 1);
  assert.match(up[0].prompt, /check the deploy$/);
  const w = await turn([say("Checked.")], { text: cronRunText("wake", { reason: "CI still running", prompt: "check CI" }), hooks: HOOK("UserPromptSubmit") });
  assert.equal(w.hookCalls.filter((x) => x.hook_event_name === "UserPromptSubmit").length, 1);
});

test("CG4 Stop's session_crons: a local chat's tasks (durable ones too) and its wake-up; a cloud chat's durable ones stay out", async () => {
  const crons = [{ id: "abcd1234", cron: "*/20 * * * *", prompt: "check", recurring: true, durable: false, at: 1, next: 2, tz: "UTC" }, { id: "ffff0000", cron: "0 1 * * *", prompt: "kept", recurring: true, durable: true, at: 1, next: 2, tz: "UTC" }];
  const st = cronState({ crons, zone: "UTC" });
  assert.deepEqual(sessionCrons(st, { local: true }).map((c) => c.id), ["abcd1234", "ffff0000"]);
  assert.deepEqual(sessionCrons(st).map((c) => c.id), ["abcd1234"]);
  const a = await turn([say("", [call("cron_create", { cron: "7 14 9 12 *", prompt: "push the release", recurring: false }, "c1")]), say("Scheduled.")], { text: "remind me", hooks: HOOK("Stop"), schedule: { crons, wake: { at: Date.UTC(2026, 11, 7, 16, 5), prompt: "check CI" }, zone: "UTC" } });
  const stop = a.hookCalls.find((x) => x.hook_event_name === "Stop");
  assert.ok(stop, "the Stop hook ran");
  const ids = stop.session_crons.map((c) => c.id);
  assert.deepEqual(ids.slice(0, 2), ["abcd1234", "ffff0000"]);
  const made = stop.session_crons.find((c) => c.prompt === "push the release");
  assert.deepEqual({ ...made, id: "x" }, { id: "x", schedule: "7 14 9 12 *", recurring: false, prompt: "push the release" });
  assert.deepEqual(stop.session_crons.at(-1), { id: "wakeup", schedule: "5 16 7 12 *", recurring: false, prompt: "check CI" });
});

test("CG5 end to end: a local turn makes a one-shot; its fire runs as the next turn, hooks and all, and the task is gone after", async () => {
  const one = await turn([say("", [call("cron_create", { cron: "7 14 9 12 *", prompt: "/review-pr 77", recurring: false }, "c1")]), say("Done.")], { text: "in a bit, review PR 77" });
  assert.equal(one.r.cronAdds.length, 1);
  const add = one.r.cronAdds[0];
  assert.equal(add.recurring, false);
  const text = cronRunText("cron", { ...add, tz: "UTC" });
  assert.ok(scheduledTurn(text));
  const two = await turn([say("PR 77 looks good.")], { text, skills: [skill("review-pr")], hooks: { ...HOOK("UserPromptSubmit"), ...HOOK("Stop") }, schedule: { crons: [], zone: "UTC" } });
  assert.match(two.sent, /<command-name>\/review-pr<\/command-name>\n[^]*?Review pull request 77 carefully\./);
  assert.equal(two.r.status, "done");
  assert.ok(two.hookCalls.some((x) => x.hook_event_name === "UserPromptSubmit"));
  assert.deepEqual(two.hookCalls.find((x) => x.hook_event_name === "Stop").session_crons, [], "the one-shot left the list when it fired");
  // (The page drops a one-shot once it runs: lcTick.)
  assert.match(PAGE, /const nx = c\.recurring && now < c\.expires \? lcNext\(c\.cron, Math\.max\(c\.next, now\)\) : null;\n\s*if \(nx === null\) x\.crons = x\.crons\.filter\(\(k\) => k !== c\);/);
});
