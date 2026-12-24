// THE TOOLS PAGE'S CHOICES AS RULES (the owner, 2026-11-24): Always allow is an allow rule on the tool's Claude Code name,
// Ask an ask rule, Never a deny rule; a row never changed adds nothing; the owner's own rules and the repository's
// .claude/settings.json rules come first; Coder's safety checks still run. No model calls: the loop runs on a stub.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TOOL_ROWS, applyToolChoices, cleanToolChoices, changeToolChoice, toolChoiceSets } from "../container/coder-toolchoices.mjs";
import { bashDecision, fetchDecision, fileToolDecision, parseRule } from "../container/coder-perms.mjs";
import { droppedInAuto } from "../container/coder-checker.mjs";
import { withRepoRules } from "../container/server.mjs";

const EMPTY = { allow: [], ask: [], deny: [] };

test("TC1 the page's rows: every group and tool of the mockup, each with its explanation and the names its rule uses", () => {
  assert.equal(TOOL_ROWS.length, 59);
  assert.deepEqual([...new Set(TOOL_ROWS.map((r) => r.group))], ["Files", "Running and stopping", "Web", "Browser", "Helpers", "Scheduling", "Sharing", "Side copies", "Connector files", "Loading skills", "Plugins and connectors", "Plugins and skills", "Other"]); // (2026-12-17: Commands is "Running and stopping", the browser rows their own "Browser", Connectors "Connector files": perm-sidebar-1217)
  for (const r of TOOL_ROWS) { assert.ok(r.tip.length > 20 && r.line && r.rules.length, r.id); assert.ok(["allow", "ask", "deny"].includes(r.def), r.id); assert.doesNotMatch(r.tip + r.line + r.name, /\p{Extended_Pictographic}/u); }
  const by = Object.fromEntries(TOOL_ROWS.map((r) => [r.name, r.rules]));
  assert.deepEqual([by.Bash, by.Edit, by.WebFetch, by.Agent, by.CronCreate, by["Connector tools"]], [["Bash"], ["Edit"], ["WebFetch"], ["Agent"], ["CronCreate"], ["mcp__*"]]);
  assert.match(readFileSync(new URL("../container/coder-toolchoices.mjs", import.meta.url), "utf8"), /^(?![\s\S]*\bprocess\.)/, "no process in the Worker's copy");
});

// (THE TWO LISTS, 2026-12-15: the old Bash and PowerShell rows became their command rows, the choices carry a version mark
// and an Auto list under "auto:". These tests were moved over to that; permissions-1215.test.mjs has the lists' own.)
test("TC2 storing: only known rows and the three values; Reset to default forgets the row; Bash's row is its commands now", () => {
  assert.deepEqual(cleanToolChoices({ write: "deny", nope: "allow", read: "maybe" }), { write: "deny", "auto:write": "deny", v: 2 });
  assert.deepEqual(changeToolChoice({}, "write", "allow"), { choices: { v: 2, write: "allow" } });
  assert.deepEqual(changeToolChoice({ v: 2, write: "allow", edit: "ask" }, "write", "default"), { choices: { v: 2, edit: "ask" } });
  // (Read is locked at Always allow since 2026-12-09: an old Ask reads as Always allow.)
  assert.equal(cleanToolChoices({ read: "ask" }).read, "allow");
  assert.match(changeToolChoice({}, "rm-rf", "allow").error, /no tool/);
  assert.match(changeToolChoice({}, "bash", "allow").error, /no tool/, "Bash is its command rows now");
  assert.match(changeToolChoice({}, "write", "sometimes").error, /Ask, Always allow, Never/);
  // (An old saved Bash Never: every command row that can change, in both lists.)
  const old = cleanToolChoices({ bash: "deny" });
  assert.equal(old["cmd:bash:npm"], "deny"); assert.equal(old["auto:cmd:bash:other"], "deny"); assert.ok(!("bash" in old));
});

test("TC3 a choice becomes the right rule in each list; nothing chosen changes nothing", () => {
  const rules = { allow: ["Bash(npm test)"], ask: [], deny: [] };
  assert.equal(applyToolChoices(rules, {}), rules, "no choices: the very same rules");
  assert.equal(applyToolChoices(rules, undefined), rules);
  const m = applyToolChoices(EMPTY, { v: 2, write: "allow", read: "ask", "webfetch": "deny", edit: "deny", agent: "deny", "croncreate": "ask", "connector-tools": "ask", "task-list": "allow", "endconversation": "deny" });
  assert.ok(!TOOL_ROWS.some((r) => r.id === "endconversation"), "no EndConversation row (owner, 2026-12-08); an old saved choice for it is ignored");
  // (Read is locked at Always allow since 2026-12-09: a saved Ask for it is ignored.)
  assert.deepEqual(m.allow, ["Read", "Write", "TodoWrite", "TaskCreate", "TaskGet", "TaskList", "TaskUpdate"]);
  assert.deepEqual(m.deny, ["Edit", "WebFetch"]);
  // (The command rows' risky Ask rules are in the Manual list's ask rules; no rule is on the whole shell until Any other
  // command is Always allow.)
  assert.ok(m.ask.includes("Bash(sudo *)") && !m.allow.includes("Bash") && !m.ask.includes("Bash"));
  // (Agent: always allowed since 2026-12-11; a saved Never or Ask is ignored.) Names Coder's rule reader has no rule for go to the machine by name.
  assert.deepEqual([m.toolChoices.allow, m.toolChoices.ask, m.toolChoices.deny, m.toolChoices.aside, m.toolChoices.list], [["Agent"], ["CronCreate", "mcp__*"], [], [], "manual"]);
  assert.deepEqual(m.toolChoices.ruled, ["Read", "Write", "TodoWrite", "TaskCreate", "TaskGet", "TaskList", "TaskUpdate", "Edit", "WebFetch"], "command rules are not page-made");
  for (const k of ["allow", "ask", "deny"]) for (const r of m[k]) assert.ok(parseRule(r), r);
  assert.ok(!m.deny.includes("EndConversation") && !m.toolChoices.deny.includes("EndConversation"));
  assert.deepEqual(toolChoiceSets(m).deny, new Set()); assert.ok(!toolChoiceSets(m).ask.has("Agent") && toolChoiceSets(m).allow.has("Agent"));
  // (The Auto list: Always allow adds no rule for a tool, the safety checker decides; Never is still a deny rule.)
  assert.ok(!m.forAuto.allow.includes("Write"));
  assert.deepEqual(m.forAuto.deny.filter((x) => !/^(Bash|PowerShell)\(/.test(x)), [], "the Auto list is its own: nothing chosen there");
  const a = applyToolChoices(EMPTY, { v: 2, "auto:edit": "deny", "auto:write": "allow" });
  assert.deepEqual(a.forAuto.deny.filter((x) => !/^(Bash|PowerShell)\(/.test(x)), ["Edit"]);
  assert.ok(!a.forAuto.allow.includes("Write"));
});

test("TC4 the owner's own rules and the repository's come first: a tool they name keeps its rules, and the choice is set aside", () => {
  // The owner's allow rule for one command: Any other command on Never doesn't override it.
  let m = applyToolChoices({ allow: ["Bash(npm test *)"], ask: [], deny: [] }, { v: 2, "cmd:bash:other": "deny", write: "deny" });
  assert.deepEqual([m.deny, m.toolChoices.otherDeny], [["Write"], ["Bash"]]);
  assert.equal(bashDecision("npm test", { mode: "acceptEdits", rules: m, cwd: "/w", workdirs: ["/w"] }).verdict, "allow");
  // The owner's ask rule beats Always allow.
  // (Since 2026-12-14 a rule on one site no longer sets WebFetch's row aside, as a site rule is what its own card saves:
  // Always allow still opens every other site, and the owner's ask rule still asks for its site, ask before allow. Before,
  // the row was set aside and every other site asked. A rule on the whole tool sets the row aside as before.)
  m = applyToolChoices({ allow: [], ask: ["WebFetch(domain:example.com)"], deny: [] }, { v: 2, "webfetch": "allow" });
  assert.deepEqual([m.allow, m.toolChoices.aside], [["WebFetch"], []]);
  assert.equal(fetchDecision("https://example.com/x", { mode: "acceptEdits", rules: m }).verdict, "ask");
  assert.equal(fetchDecision("https://other.example/x", { mode: "acceptEdits", rules: m }).verdict, "allow");
  m = applyToolChoices({ allow: [], ask: ["WebFetch"], deny: [] }, { v: 2, "webfetch": "allow" });
  assert.deepEqual([m.allow, m.toolChoices.aside], [[], ["webfetch"]]);
  assert.equal(fetchDecision("https://other.example/x", { mode: "acceptEdits", rules: m }).verdict, "ask");
  // A wildcard names it too.
  assert.deepEqual(applyToolChoices({ allow: [], ask: [], deny: ["Web*"] }, { v: 2, "websearch": "allow" }).toolChoices.aside, ["websearch"]);
  // The repository's .claude/settings.json rules, merged on the machine (withRepoRules), come first too.
  m = withRepoRules({ allow: [], ask: [], deny: [], toolsPage: { v: 2, "cmd:bash:git-push": "allow", lsp: "deny" } }, { allow: [], ask: ["Bash(git push *)"], deny: [] });
  assert.ok(m.deny.includes("LSP"));
  assert.equal(bashDecision("git push origin x", { mode: "acceptEdits", rules: m, cwd: "/w", workdirs: ["/w"] }).verdict, "ask", "the repository's ask rule beats the row's Always allow");
  // With no repository rules, the owner's choices still apply.
  m = withRepoRules({ allow: [], ask: [], deny: [], toolsPage: { v: 2, "cmd:bash:npm": "deny" } }, { allow: [], ask: [], deny: [] });
  assert.ok(m.deny.includes("Bash(npm test *)"));
  assert.equal(bashDecision("npm test", { mode: "acceptEdits", rules: m, cwd: "/w", workdirs: ["/w"] }).verdict, "deny");
  assert.equal(withRepoRules({ allow: ["Bash(ls)"], ask: [], deny: [] }, { allow: [], ask: [], deny: [] }).toolChoices, undefined, "nothing chosen, nothing added");
});

test("TC5 Coder's safety checks still run: a Bash allow is dropped in Auto (the checker still checks), a protected file still asks", () => {
  const m = applyToolChoices(EMPTY, { v: 2, "cmd:bash:other": "allow", edit: "allow", write: "allow" });
  assert.deepEqual(m.allow.filter((x) => !x.includes("(")), ["Write", "Edit", "Bash"]);
  assert.equal(droppedInAuto("Bash"), true, "in Auto a whole-tool Bash allow is dropped, so the checker still runs");
  const d = fileToolDecision("edit", "/w/.git/config", { rules: m, root: "/w", cwd: "/w", mode: "acceptEdits" });
  assert.notEqual(d && d.verdict, "allow", "a protected path is never allowed by a rule: " + JSON.stringify(d));
});

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
async function job(steps, { mode = "auto", rules = null } = {}) {
  const { runCoder } = await import("../container/coder-agent.mjs");
  const events = [], ran = [], cards = [], checks = [];
  let n = 0;
  const r = await runCoder({
    send: async (req) => {
      const sys = String((req.messages[0] && req.messages[0].content) || "");
      if (/^You are the safety checker/.test(sys)) { checks.push(req); return { message: { role: "assistant", content: '{"decision":"allow"}' }, usage: { in: 1, out: 1 } }; }
      return steps[Math.min(n++, steps.length - 1)];
    },
    exec: async (x) => { if (!x.tool) ran.push(x.command); return { code: 0, output: "ok\n" }; },
    emit: (e) => events.push(e),
    here: () => "/work/shop", root: "/work/shop", where: (p) => (p.startsWith("/") ? p : "/work/shop/" + p),
    ask: async (pid) => { cards.push(events.find((e) => e.type === "permission" && e.pid === pid)); return { choice: "yes" }; },
  }, { text: "ship it", mode, rules, checker: true, checkWhere: { key: "tc-" + Math.random() } });
  const told = (id) => (r.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content || "";
  return { r, events, ran, cards, checks, told };
}

test("TC6 on Coder's loop: a command row's Ask asks before its commands, a read-only one does not (the built-in list is locked); the owner's rule for it comes first", async () => {
  const ask = applyToolChoices(EMPTY, { v: 2, "cmd:bash:other": "allow", "cmd:bash:npm": "ask", "auto:cmd:bash:npm": "allow" });
  let t = await job([say("", [call("bash", { command: "ls -la" }, "b1")]), say("", [call("bash", { command: "npm run build" }, "b2")]), say("ok")], { rules: ask, mode: "default" });
  assert.equal(t.cards.length, 1, "a card for npm run, none for ls: " + JSON.stringify(t.cards));
  assert.match(JSON.stringify(t.cards[0]), /npm run build/);
  assert.deepEqual(t.ran, ["ls -la", "npm run build"]);
  // (The Auto list on a chat in Auto is the real local runner's: permissions-1215.test.mjs PM7 and PM17. This loop runs as a
  // paused cloud chat, which has no Auto of its own.)
  // The owner's own allow rule for the command: no card.
  t = await job([say("", [call("bash", { command: "npm run build" }, "b2")]), say("ok")], { rules: applyToolChoices({ allow: ["Bash(npm run *)"], ask: [], deny: [] }, { v: 2, "cmd:bash:other": "allow", "cmd:bash:npm": "ask" }), mode: "default" });
  assert.equal(t.cards.length, 0, "own rule: " + JSON.stringify(t.cards));
});

test("TC7 on Coder's loop: Never refuses a tool by its name (PushNotification), Ask puts a card first", async () => {
  let t = await job([say("", [call("notify", { message: "done" }, "n1")]), say("ok")], { rules: applyToolChoices(EMPTY, { "pushnotification": "deny" }) });
  assert.match(t.told("n1"), /PushNotification/);
  assert.match(t.told("n1"), /denied|not available|no tool|unknown/i);
  t = await job([say("", [call("notify", { message: "done" }, "n1")]), say("ok")], { rules: applyToolChoices(EMPTY, { "pushnotification": "ask" }) });
  assert.equal(t.cards.length, 1);
  assert.match(JSON.stringify(t.cards[0]), /PushNotification/);
});

test("TC8 the Worker keeps the choices per owner (coder/<uid>/tools.json): GET the rows and choices, POST one, Reset to default", async () => {
  const { handleCoder } = await import("../src/coder-routes.mjs");
  const m = new Map();
  const bucket = { async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
  const uid = "user-1234567890abcdef";
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://coder.gofarther.dev", CODER_BUCKET: bucket };
  const deps = { cloudPaused: true, fetchFn: async () => new Response("{}", { status: 404 }), authUser: async () => ({ id: uid, email: "me@x.y" }), container: () => ({ fetch: async () => Response.json({ ok: true }) }) }; // (An account without cloud chats, as on the live Worker; with them: cloud-env-1224.test.mjs.)
  const go = (method, body) => handleCoder(new Request("https://gofarther.dev/api/coder/tool-choices", { method, headers: { "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, { waitUntil() {} }, deps);
  let r = await go("GET");
  let j = await r.json();
  assert.equal(r.status, 200);
  assert.deepEqual([j.rows.length, j.groups.length, j.choices], [46, 12, { v: 2 }]); // (12 shown groups since "Browser" got its own, 2026-12-17)
  assert.deepEqual(j.lists, ["manual", "auto"]);
  // (No row for a tool only the paused cloud chats have, "Reply to a review comment"; a choice saved for it is kept. 2026-12-22.)
  assert.deepEqual(j.github.map((r) => r.tool), ["push_branch", "pull_request", "pr_read", "pr_comments", "auto_fix", "review", "pull"]);
  assert.deepEqual(cleanToolChoices({ "github:reply_review": "deny" }), { "github:reply_review": "deny", v: 2 });
  assert.ok(j.commands.length > 20 && j.special.length === 5 && j.folders.length === 1);
  assert.equal([...m.keys()].filter((k) => !k.startsWith("coder/people/")).length, 0, "nothing stored until the owner picks something (the account itself is remembered for sharing pages: group B)");
  r = await go("POST", { id: "cmd:bash:npm", value: "deny" });
  assert.deepEqual((await r.json()).choices, { v: 2, "cmd:bash:npm": "deny" });
  assert.deepEqual(JSON.parse(m.get("coder/" + uid + "/tools.json")), { v: 2, "cmd:bash:npm": "deny" });
  r = await go("POST", { id: "cmd:bash:npm", value: "allow", list: "auto" });
  assert.deepEqual((await r.json()).choices, { v: 2, "cmd:bash:npm": "deny", "auto:cmd:bash:npm": "allow" });
  r = await go("POST", { id: "cmd:bash:npm", value: "sometimes" });
  assert.equal(r.status, 400);
  r = await go("POST", { id: "cmd:bash:npm", value: "default" });
  r = await go("POST", { id: "cmd:bash:npm", value: "default", list: "auto" });
  assert.deepEqual((await r.json()).choices, { v: 2 });
  // The turn sends them with the rules, as toolsPage (read by server.mjs withRepoRules).
  assert.match(readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8"), /, toolsPage: await toolsPageFor\(bucket, uid, body\.fromGithub === true\), /);
});
