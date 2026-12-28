// THE MONITOR TOOL, MADE TO MATCH CLAUDE CODE'S (2026-12-09, the owner approved the five fixes): plugin monitors
// (monitors/monitors.json and the manifest's experimental.monitors, `when: always` and `on-skill-invoke:<skill>`, no
// ${user_config.*}, outside the sandbox, never in a non-interactive run); a stopped helper's monitors stop; no `persistent`
// watch; each event's caught line on the chat's row; the stderr file named only for a watch that expired with no events.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PM = await import("../container/coder-pluginmonitors.mjs");
const LP = await import("../container/local-plugins.mjs");
const A = await import("../container/coder-agent.mjs");
const HC = await import("../container/coder-hookcheck.mjs");
const SV = await import("../container/server.mjs");
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const readJson = (f) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return null; } };

function plugin(files) {
  const root = mkdtempSync(join(tmpdir(), "pm-"));
  for (const [f, v] of Object.entries(files)) { mkdirSync(join(root, f, ".."), { recursive: true }); writeFileSync(join(root, f), typeof v === "string" ? v : JSON.stringify(v)); }
  return root;
}

test("plugin monitors are read as Claude Code reads them: monitors/monitors.json by default, experimental.monitors (array or path) instead of it, a top-level monitors still loads", () => {
  const one = { name: "error-log", command: "tail -F ./logs/error.log", description: "Application error log" };
  let root = plugin({ "monitors/monitors.json": [one] });
  assert.deepEqual(PM.pluginMonitorsOf(root, {}, readJson, "p"), { monitors: [{ ...one, when: "always" }], errors: [] });
  // (experimental.monitors is read INSTEAD of monitors/monitors.json.)
  const two = { name: "deploy-status", command: "\"${CLAUDE_PLUGIN_ROOT}\"/scripts/poll-deploy.sh", description: "Deployment status changes", when: "on-skill-invoke:deploy" };
  assert.deepEqual(PM.pluginMonitorsOf(root, { experimental: { monitors: [two] } }, readJson, "p").monitors, [two]);
  root = plugin({ "extra/mon.json": [two], "monitors/monitors.json": [one] });
  assert.deepEqual(PM.pluginMonitorsOf(root, { experimental: { monitors: "./extra/mon.json" } }, readJson, "p").monitors, [two]);
  assert.deepEqual(PM.pluginMonitorsOf(root, { monitors: [two] }, readJson, "p").monitors, [two], "a top-level monitors key still loads");
  assert.match(PM.pluginMonitorsOf(root, { experimental: { monitors: "../out.json" } }, readJson, "p").errors[0], /escapes plugin directory/);
  assert.match(PM.pluginMonitorsOf(root, { experimental: { monitors: "./nope.json" } }, readJson, "p").errors[0], /path not found/);
});

test("each entry is a strict object: name, command and description required, `when` always or on-skill-invoke:<skill>, names unique, and ${user_config.*} refused with Claude Code's own error", () => {
  const ok = { name: "a", command: "echo hi", description: "A" };
  const r = PM.pluginMonitorsOf("/x", { experimental: { monitors: [ok, { ...ok, extra: 1, name: "b" }, { name: "c", command: "x" }, { ...ok, name: "d", when: "sometimes" }, { ...ok }, { ...ok, name: "deploy-status", command: "./poll.sh ${user_config.token}" }] } }, readJson, "deploy-tools");
  assert.deepEqual(r.monitors.map((m) => m.name), ["a"]);
  assert.equal(r.errors.length, 5);
  assert.equal(r.errors[4], "Monitor \"deploy-status\" from plugin deploy-tools references ${user_config.*} in its command. The substituted value would be passed to a shell. Monitor commands cannot safely reference ${user_config.*}; have the monitor script read the value from a config file or prompt instead.");
});

test("a local plugin's and a synced plugin's monitors reach the chat (readPlugin, localPlugins' pluginMonitors, syncedParts as name@synced)", () => {
  const root = plugin({ ".claude-plugin/plugin.json": { name: "logs" }, "monitors/monitors.json": [{ name: "err", command: "tail -F ${CLAUDE_PLUGIN_ROOT}/e.log", description: "Errors" }] });
  const home = mkdtempSync(join(tmpdir(), "pmh-"));
  const p = LP.readPlugin(home, "logs@mkt", root);
  assert.equal(p.monitors.length, 1);
  assert.match(read("container/local-plugins.mjs"), /pluginMonitors: plugins\.filter\(/);
  const parts = { hooks: [], agents: [], files: [{ id: "logs@mkt", enabled: true, root: "/opt/coder-plugins/cache/m/logs/1", data: "/opt/coder-plugins/data/logs" }] };
  const s = LP.syncedParts(parts, { home, sync: { all: true, off: [] }, readMonitors: () => ({ monitors: p.monitors, errors: [] }) });
  assert.equal(s.pluginMonitors.length, 1);
  assert.equal(s.pluginMonitors[0].id, "logs@synced");
  assert.ok(s.pluginMonitors[0].root.startsWith(join(home, ".coder", "plugins", "synced")));
  const off = LP.syncedParts(parts, { home, sync: { all: false, off: [] }, readMonitors: () => ({ monitors: p.monitors, errors: [] }) });
  assert.equal(off.pluginMonitors.length, 0, "a synced plugin turned off on this computer starts none");
  assert.match(read("container/coder-local.mjs"), /pluginMonitors: \[\.\.\.\(plugins\.pluginMonitors \|\| \[\]\), \.\.\.\(synced\.pluginMonitors \|\| \[\]\)\]/);
});

test("which start when: `always` at the chat's start, `on-skill-invoke:<skill>` the first time that skill runs (bare or plugin:skill), each once", () => {
  const P = [{ id: "d@m", plugin: "d", monitors: [{ name: "a", command: "x", description: "A", when: "always" }, { name: "b", command: "y", description: "B", when: "on-skill-invoke:deploy" }] }];
  const started = new Set();
  assert.deepEqual(PM.monitorsToStart(P, "always", started).map((x) => x.monitor.name), ["a"]);
  assert.deepEqual(PM.monitorsToStart(P, { skill: "other" }, started), []);
  assert.deepEqual(PM.monitorsToStart(P, { skill: "d:deploy" }, started).map((x) => x.monitor.name), ["b"]);
  assert.deepEqual(PM.monitorsToStart(P, { skill: "deploy" }, started).map((x) => x.monitor.name), ["b"]);
  for (const x of PM.monitorsToStart(P, "always", started)) started.add(x.key);
  assert.deepEqual(PM.monitorsToStart(P, "always", started), [], "once");
  assert.equal(PM.pluginMonitorsAllowed({ github: true }), false, "never in a non-interactive run");
  assert.equal(PM.pluginMonitorsAllowed({ gloopy: true }), false);
  assert.equal(PM.pluginMonitorsAllowed({}), true);
});

test("startPluginMonitors: a monitor with no deadline, its path variables put in, no plugin options in its env, its errors shown once; one that ended in its first second still gives its lines", async () => {
  const bg = mkdtempSync(join(tmpdir(), "pmbg-"));
  const P = [{ id: "d@m", plugin: "d", root: "/r", data: "/dd", errors: ["bad one"], monitors: [{ name: "a", command: "tail -F ${CLAUDE_PLUGIN_ROOT}/x.log", description: "A log", when: "always" }, { name: "b", command: "echo ready", description: "B", when: "on-skill-invoke:deploy" }] }];
  const runs = [], notes = [];
  const run = async (command, env) => { runs.push({ command, env }); return command.includes("tail") ? { background: true, pid: 999881, log: join(bg, "a.log") } : { code: 0, output: "ready\n" }; };
  try {
    const got = await SV.startPluginMonitors("pm-chat", P, "always", { run, note: (t) => notes.push(t), home: "/home/u", bgDir: bg });
    assert.equal(got.length, 1);
    const j = SV.JOBS.get(999881);
    assert.equal(j.monitor, true); assert.equal(j.deadline, Infinity); assert.equal(j.desc, "A log"); assert.equal(j.command, "tail -F /r/x.log");
    assert.match(runs[0].command, /exec 2>>"\$HOME\/\.coder-monitors\//);
    assert.equal(runs[0].env.CLAUDE_PLUGIN_ROOT, "/r");
    assert.ok(!Object.keys(runs[0].env).some((k) => k.startsWith("CLAUDE_PLUGIN_OPTION_")));
    assert.deepEqual(notes, ["bad one"]);
    await SV.startPluginMonitors("pm-chat", P, "always", { run, note: (t) => notes.push(t), home: "/home/u", bgDir: bg });
    assert.equal(runs.length, 1, "started once"); assert.deepEqual(notes, ["bad one"], "shown once");
    await SV.startPluginMonitors("pm-chat", P, { skill: "d:deploy" }, { run, home: "/home/u", bgDir: bg });
    const news = SV.monitorNews("pm-chat").find((n) => n.desc === "B");
    assert.deepEqual(news.lines, ["ready"]);
    assert.equal(news.end.code, 0);
  } finally { for (const [k, j] of SV.JOBS) if (j.project === "pm-chat") SV.JOBS.delete(k); }
  // (Wired in: outside the sandbox (no `boxed`), never for GitHub or Gloopy, and a skill's run starts its monitors.)
  const s = read("container/server.mjs");
  assert.match(s, /pluginMonitorsAllowed\(\{ github: body\.github === true, gloopy \}\)/);
  assert.match(s, /run: \(command, env\) => execIn\(dir, command, 1, \{ bgDir, kill: false, home, room: t\.room, box: t\.box, prefix: "", extraEnv: env/);
  assert.match(s, /pluginSkillRan: \(name\) => \{ void monStart\(\{ skill: String\(name \|\| ""\) \}\); \}/);
  assert.match(read("container/coder-agent.mjs"), /deps\.pluginSkillRan\(String\(sk\.name\)\)/);
});

test("a skill the AI loads starts its plugin's on-skill-invoke monitors (runCoder calls deps.pluginSkillRan)", async () => {
  const ran = [];
  let k = 0;
  const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
  const turns = [say("", [{ id: "c1", type: "function", function: { name: "skill", arguments: JSON.stringify({ skill: "d:deploy" }) } }]), say("done")];
  await A.runCoder({ send: async () => turns[k++], exec: async () => ({ code: 0, output: "" }), emit: () => {}, pluginSkillRan: (n) => ran.push(n) }, { text: "deploy", skills: [{ name: "d:deploy", description: "Deploy", body: "Deploy it.", dir: "/x", model: true, user: true }] });
  assert.deepEqual(ran, ["d:deploy"]);
});

test("a stopped helper's monitors are stopped (Claude Code's 'Fixed stopping a background subagent leaving its monitors running')", async () => {
  const started = [];
  const d = A.subExec(started, { exec: async () => ({ background: true, pid: 77, jobId: "job3" }) });
  await d.exec({ command: "tail -f x", monitor: true });
  await d.exec({ command: "sleep 99", inBg: true });
  assert.deepEqual(started, [{ pid: 77, monitor: true }, { pid: 77, monitor: false }]);
  assert.deepEqual(A.subJobsToStop(started, { background: true, stopped: true }), [{ pid: 77, monitor: true }]);
  assert.deepEqual(A.subJobsToStop(started, { background: true, stopped: false }), [], "a background helper that finished keeps them");
  const stopped = [];
  assert.equal(await A.stopSubJobs({ alive: async () => true, stop: async (p) => { stopped.push(p); return true; } }, A.subJobsToStop(started, { background: true, stopped: true })), 1);
  assert.deepEqual(stopped, [77]);
});

test("no persistent watch: the output always says persistent:false, and a hook's persistent:true gets the deadline text", () => {
  assert.match(read("container/coder-agent.mjs"), /timeoutMs: Number\(c\.args && c\.args\.timeout\) \|\| 0, persistent: false, keptInSandboxByCheck: false/);
  assert.doesNotMatch(read("container/coder-hookcheck.mjs"), /runs until stop_job or chat end/);
  const given = { taskId: "job1", timeoutMs: 300000, persistent: false, keptInSandboxByCheck: false };
  const r = HC.outputRewrite("Monitor", { monitorText: A.monitorStarted }, given)({ ...given, persistent: true });
  assert.equal(r.text, A.monitorStarted("job1", 300000));
});

test("its stderr file is named only for a watch that expired with no events (and only when it wrote to stderr)", () => {
  const n = (end) => A.monitorSaid({ id: "job1", desc: "Errors", lines: [], errLog: "/h/.coder-monitors/x.err", end });
  assert.match(n({ why: "limit", events: 0, ms: 300000 }), /Its stderr is in \/h\/\.coder-monitors\/x\.err\.$/);
  assert.doesNotMatch(n({ why: "limit", events: 2, ms: 300000 }), /stderr/);
  assert.doesNotMatch(n({ why: "exit", code: 3, events: 0 }), /stderr/);
  assert.doesNotMatch(n({ why: "exit", code: 0, events: 0 }), /stderr/);
  const dir = mkdtempSync(join(tmpdir(), "pme-"));
  const log = join(dir, "o.log"), err = join(dir, "e.err");
  writeFileSync(log, ""); writeFileSync(err, "");
  const j = { project: "pm-err", id: "job1", pid: 999882, log, desc: "E", at: Date.now() - 1000, deadline: Date.now() - 1, limitMs: 1000, monitor: true, readAt: 0, part: "", pending: [], dropped: 0, errLog: err, end: { code: null, why: "limit", at: Date.now() }, told: false };
  SV.JOBS.set(j.pid, j);
  try {
    assert.equal(SV.monitorNews("pm-err")[0].errLog, undefined, "an empty stderr file is not named");
    writeFileSync(err, "oops\n"); j.told = false;
    assert.equal(SV.monitorNews("pm-err")[0].errLog, err);
  } finally { SV.JOBS.delete(j.pid); }
});

test("the chat's monitor row shows each event's caught line, the description as its tooltip and on the end row", () => {
  const js = read("public/coder.js");
  assert.match(js, /<b>' \+ \(GLOOPY \? esc\(desc \|\| 'Watching'\) : 'Monitor event'\) \+ '<\/b> · <span class="cd-monev-caught">' \+ esc\(all\[k\] \|\| ''\)/);
  assert.match(js, /'<div class="cd-monev-head" data-tip="' \+ esc\(desc\) \+ '">'/);
  assert.match(read("public/coder.css"), /\.cd-monev-caught \{/);
  // (Its card in the background panel keeps "View output", the latest lines, read again while it runs.)
  assert.match(js, /S\.bgOutTimer = setTimeout\(bgOutTick, BG_OUT_POLL_MS\)/);
  for (const w of ["Claude", "Anthropic"]) assert.ok(!/cd-monev[^\n]*\b/.test(js) || !new RegExp("cd-monev[^\\n]*" + w).test(js));
});
