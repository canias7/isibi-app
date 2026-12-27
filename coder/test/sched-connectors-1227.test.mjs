// A SCHEDULED TASK'S RUN HELD TO THE CONNECTORS PICKED FOR IT, IN THE RUNNER ITSELF (2026-12-27; container/local-mcp.mjs setOnly,
// coder-local.mjs /state?only=1 and a turn's `onlyConnectors`): what isn't picked is never started, listed, called or named to the chat.
// Real servers on this computer, a made-up account, a scripted model: no network, no AI.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeLocalMcp, onlyOf } from "../container/local-mcp.mjs";
import { withLocalResources } from "../container/coder-resources.mjs";
import { connectorNames } from "../container/local-connectors.mjs";
import * as RUN from "../container/coder-local.mjs";
const HERE = path.dirname(fileURLToPath(import.meta.url));

/** A home and a folder with these servers (each leaves a file when it starts). */
function place({ user = [], project = [], approve = [] } = {}) {
  const top = realpathSync(mkdtempSync(path.join(tmpdir(), "sc1227-"))), home = path.join(top, "home"), folder = path.join(top, "proj"); mkdirSync(home); mkdirSync(folder);
  const mark = (n) => path.join(top, n + ".started"), conf = (l) => Object.fromEntries(l.map((n) => { const spec = path.join(top, n + ".json"); writeFileSync(spec, JSON.stringify({ tools: ["echo"] })); return [n, { command: "/bin/sh", args: ["-c", 'touch "$0"; exec "$1" "$2" "$3"', mark(n), process.execPath, path.join(HERE, "connectors-standin.mjs"), spec] }]; }));
  writeFileSync(path.join(home, ".coder.json"), JSON.stringify({ mcpServers: conf(user) })); if (project.length) writeFileSync(path.join(folder, ".mcp.json"), JSON.stringify({ mcpServers: conf(project) }));
  const choicesFile = path.join(top, "choices.json"); writeFileSync(choicesFile, JSON.stringify({ approved: approve }));
  return { top, home, folder, choicesFile, started: (n) => existsSync(mark(n)), done: () => rmSync(top, { recursive: true, force: true }) };
}
const ACCOUNT = { connectors: [{ name: "mcp__linear__list", label: "Linear: list", connector: "Linear", tool: "list" }, { name: "mcp__notion__find", label: "Notion: find", connector: "Notion", tool: "find" }], connectorNotes: [{ name: "Linear", instructions: "L" }, { name: "Notion", instructions: "N" }], connectorsWaiting: ["Stripe"], connectorSkills: [{ connector: "Notion", skill: "s", uri: "skill://s" }], connectorsWithResources: ["Linear", "Notion"], connectorsGone: { mcp__old__x: "Old" } };
const unix = { skip: process.platform === "win32" ? "its stand-in servers start with sh" : false, timeout: 60000 };

test("SCN1 only the picked ones: the others never start, and are in no list; a picked one works", unix, async () => {
  const c = place({ user: ["alpha", "beta"] }), called = [], hooks = []; const m = makeLocalMcp({ home: c.home, folder: c.folder, env: { ...process.env }, choicesFile: c.choicesFile, account: { list: async () => ACCOUNT, call: async (n) => { called.push(n); return { text: "ok" }; } }, accountHook: async (x) => { hooks.push(x.server); return { ok: true, body: "" }; } });
  try {
    assert.equal(await m.setOnly(["local:alpha", "account:linear"]), true); await m.sync();
    assert.equal(c.started("alpha"), true); assert.equal(c.started("beta"), false);
    assert.deepEqual(m.tools().map((t) => t.name).sort(), ["mcp__alpha__echo", "mcp__linear__list"]); assert.deepEqual(m.serverNames(), ["alpha"]); assert.deepEqual(m.status().map((s) => s.name), ["alpha", "Linear"]);
    assert.equal((await m.call("mcp__alpha__echo", { q: "hi" })).text, "echo: hi"); assert.equal((await m.call("mcp__linear__list", {})).text, "ok");
    for (const n of ["mcp__notion__find", "mcp__beta__echo", "mcp__made_up__x"]) assert.match((await m.call(n, {})).text, /No such tool available/); assert.deepEqual(called, ["mcp__linear__list"]);
    const a = m.account(); assert.deepEqual([m.notes().map((x) => x.name), m.waiting(), a.connectorSkills, a.connectorsWithResources, a.connectorsGone], [["Linear"], [], [], ["Linear"], undefined]);
    assert.equal((await m.hook({ server: "Notion", tool: "find" })).ok, false); assert.equal((await m.hook({ server: "beta", tool: "echo" })).ok, false); assert.equal((await m.hook({ server: "Linear", tool: "list" })).ok, true); assert.deepEqual(hooks, ["Linear"]);
    assert.match((await m.connectInlineServer("own", { command: process.execPath })).error, /not one of the connectors/); assert.match(m.waitFor(["Notion"]).error, /no connector named Notion/);
    // (A server switched on, or added, later in the chat stays out too; and the pick is not lost by an ask without one.)
    await m.act({ action: "add", name: "gamma", command: process.execPath, args: ["-e", "0"], scope: "user" }); await m.setOnly(undefined); await m.sync(); assert.deepEqual(m.serverNames(), ["alpha"]); assert.equal(m.tools().length, 2);
  } finally { await m.close(); c.done(); }
});

test("SCN2 none picked is none; one running that isn't picked is ended; all of them without a list", unix, async () => {
  const c = place({ user: ["alpha", "beta"] }), m = makeLocalMcp({ home: c.home, folder: c.folder, env: { ...process.env }, choicesFile: c.choicesFile, account: { list: async () => ACCOUNT, call: async () => ({ text: "ok" }) } });
  try { await m.sync(); assert.equal(m.tools().length, 4); assert.equal(m.limited(), false); await m.setOnly([]); assert.deepEqual(m.tools(), []); assert.match((await m.call("mcp__alpha__echo", {})).text, /No such tool/); await m.sync(); assert.deepEqual([m.tools(), m.status()], [[], []]); } finally { await m.close(); c.done(); }
  assert.equal(onlyOf(null), null); assert.equal(onlyOf("all"), null); assert.equal(onlyOf(["account:Linear"]).account(" LINEAR "), true); assert.equal(onlyOf(["alpha"]).local("alpha"), false);
});

test("SCN3 a folder's own server still needs its approval, picked or not; an approved one that isn't picked stays out", unix, async () => {
  const c = place({ project: ["shared", "other"], approve: ["other"] }), m = makeLocalMcp({ home: c.home, folder: c.folder, env: { ...process.env }, choicesFile: c.choicesFile });
  try { await m.setOnly(["local:shared"]); await m.sync(); assert.equal(c.started("shared"), false); assert.equal(c.started("other"), false); assert.deepEqual(m.tools(), []); assert.deepEqual(m.pending().map((p) => p.name), ["shared"]); await m.act({ action: "approve", server: "shared" }); assert.deepEqual(m.tools().map((t) => t.name), ["mcp__shared__echo"]); } finally { await m.close(); c.done(); }
});

test("SCN4 files of an account connector that isn't picked can't be read or listed, and are not named", async () => {
  const asked = [], lm = makeLocalMcp({ account: { list: async () => ACCOUNT } }); await lm.setOnly(["account:Linear"]); await lm.sync();
  const api = withLocalResources(async (b) => { asked.push(b.server || b.op); return b.op === "read" ? { ok: true, server: b.server, contents: [] } : { ok: true, resources: [{ uri: "a", server: "Linear" }, { uri: "b", server: "Notion" }], servers: [{ server: "Notion" }], failed: [{ server: "Notion", error: "x" }] }; }, lm);
  assert.deepEqual((await api({ action: "mcp_resources", op: "list" })).resources.map((r) => r.uri), ["a"]); assert.match((await api({ action: "mcp_resources", op: "read", server: "Notion", uri: "b" })).error, /not found/); assert.equal((await api({ action: "mcp_resources", op: "read", server: "Linear", uri: "a" })).ok, true); assert.match((await api({ action: "mcp_resources", op: "skill", server: "Notion", uri: "skill://s" })).error, /not found/); assert.deepEqual(asked, ["list", "Linear"]); assert.doesNotMatch(JSON.stringify(await api({ action: "mcp_resources", op: "refresh" })), /Notion/);
});

test("SCN5 the names for the form: ready ones only, a plugin's too, and nothing of how they are reached", () => {
  const c = place({ user: ["alpha", "beta"], project: ["shared", "waits"] }); try {
    const root = path.join(c.top, "plug"); mkdirSync(path.join(root, ".coder-plugin"), { recursive: true }); writeFileSync(path.join(root, ".coder-plugin", "plugin.json"), JSON.stringify({ name: "acme" })); writeFileSync(path.join(root, ".mcp.json"), JSON.stringify({ mcpServers: { files: { command: "secret-cmd" }, alpha: { command: "other" } } }));
    mkdirSync(path.join(c.home, ".coder", "plugins"), { recursive: true }); writeFileSync(path.join(c.home, ".coder", "plugins", "installed_plugins.json"), JSON.stringify({ version: 2, plugins: { "acme@m": [{ scope: "user", installPath: root, version: "1" }] } })); writeFileSync(path.join(c.home, ".coder", "settings.json"), JSON.stringify({ enabledPlugins: { "acme@m": true } }));
    writeFileSync(c.choicesFile, JSON.stringify({ approved: ["shared"], disabled: ["beta"] }));
    const l = connectorNames({ home: c.home, folder: c.folder, env: {}, choicesFile: c.choicesFile }); assert.deepEqual(l.map((x) => x.title).sort(), ["alpha", "alpha (acme)", "files", "shared"]); assert.equal(l.find((x) => x.title === "files").name, "plugin:acme:files"); assert.doesNotMatch(JSON.stringify(l), /secret-cmd|standin/);
    assert.deepEqual(connectorNames({ home: c.home, folder: path.join(c.top, "gone") }), []);
  } finally { c.done(); }
});

test("SCN6 the real runner: held before its first turn, in every turn, and the run is told when to notify", unix, async () => {
  const c = place({ user: ["alpha", "beta"] }), seen = [], send = async (q) => { seen.push(q); return { message: { role: "assistant", content: "Done." }, usage: { in: 1, out: 1 } }; };
  const r = await RUN.makeLocalRunner({ folder: c.folder, send, home: c.home, login: {}, env: { PATH: process.env.PATH, HOME: c.home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux", chat: "local-sc1227" });
  const turn = async (id, more) => { const t = await r.call("POST", "/turn", { project: "local-sc1227", text: "Look at it", messages: [], mode: "auto", rules: {}, ...more }); assert.equal(t.status, 200, JSON.stringify(t.body)); for (let i = 0; i < 300; i++) { const s = (await r.call("GET", "/state?project=local-sc1227&since=0")).body; if (s && s.running === false && s.result) return s; await new Promise((ok) => setTimeout(ok, 50)); } throw new Error("the turn did not end"); };
  try {
    assert.deepEqual((await r.call("POST", "/state?only=1", { onlyConnectors: ["local:alpha"] })).body, { ok: true, onlyConnectors: true, tellWhen: true }); assert.equal((await r.call("POST", "/state?only=1", {})).body.onlyConnectors, false);
    await turn("t1", { onlyConnectors: ["local:alpha"], tellWhen: "When something broke" }); assert.equal(c.started("beta"), false); const q = JSON.stringify(seen); assert.match(q, /When something broke/); assert.match(q, /mcp__alpha__echo|alpha/); assert.doesNotMatch(q, /mcp__beta/); const n = seen.length; await turn("t2", {}); assert.ok(seen.length > n); assert.doesNotMatch(JSON.stringify(seen.slice(n)), /mcp__beta|When something broke"?”/); assert.equal(c.started("beta"), false);
  } finally { await r.close(); c.done(); }
});
