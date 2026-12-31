// A FILE SENT FROM THIS COMPUTER TO A CONNECTOR (2026-12-19; Claude Code's mcp.md, "Approve files sent to a connector"):
//   "You see a permission prompt before the first file transfer from your computer to each connector other than Google
//   Drive, Gmail, and Microsoft 365, even in auto or bypassPermissions mode. In dontAsk mode, that transfer fails ... Any
//   other file you send can go without a prompt ... That includes files sent in later sessions on the same computer".
//   The owner's switch, Permissions, Connectors: "Ask before sending a file to a connector", on by default; off, no asking.
// Through the real local runner, two stdio MCP servers on this computer, a scripted model and a scripted checker (no AI call).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import * as CF from "../container/coder-connfile.mjs";
import { startingChoices, changeToolChoice, cleanToolChoices, applyToolChoices } from "../container/coder-toolchoices.mjs";

const PUBLIC = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const DOCS = readFileSync(new URL("../public/docs.html", import.meta.url), "utf8");
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const CHECKER = /safety checker of Coder's auto mode/;

// A stdio MCP server whose Attach tool says what it was handed.
const SERVER_JS = `
const rl = require("readline").createInterface({ input: process.stdin });
const out = (m) => process.stdout.write(JSON.stringify(m) + "\\n");
rl.on("line", (l) => {
  let m; try { m = JSON.parse(l); } catch { return; }
  if (m.method === "initialize") out({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "t", version: "1" } } });
  else if (m.method === "tools/list") out({ jsonrpc: "2.0", id: m.id, result: { tools: [{ name: "Attach", description: "Attach a file to a ticket", inputSchema: { type: "object", properties: { path: { type: "string" }, title: { type: "string" } } } }] } });
  else if (m.method === "tools/call") out({ jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: "attached:" + (m.params.arguments.path || m.params.arguments.title || "") }] } });
  else if (m.id !== undefined) out({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "nope" } });
});
`;

async function computer({ folderServers = null } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "cf1219-")));
  const home = join(top, "home"), proj = join(top, "proj");
  for (const d of [join(home, ".coder"), join(proj, "reports")]) mkdirSync(d, { recursive: true });
  writeFileSync(join(proj, "reports", "q3.pdf"), "%PDF-1.4 q3\n");
  writeFileSync(join(proj, "notes.txt"), "notes\n");
  const server = join(top, "server.cjs");
  writeFileSync(server, SERVER_JS);
  const srv = { command: process.execPath, args: [server] };
  writeFileSync(join(home, ".coder.json"), JSON.stringify({ mcpServers: { linear: srv, jira: srv, gmail: srv } }));
  const share = (names, more = []) => writeFileSync(join(proj, ".mcp.json"), JSON.stringify({ mcpServers: Object.fromEntries(names.map((k) => [k, { command: process.execPath, args: [server, ...more] }])) }));
  if (folderServers) share(folderServers);
  const box = { queue: [], checker: 0, reqs: [] };
  const send = async (req) => {
    const all = JSON.stringify(req.messages || []);
    box.reqs.push(all);
    if (CHECKER.test(all)) { box.checker++; return say('{"decision":"allow"}'); }
    if (!(req.tools || []).length) return say("ok");
    return box.queue.shift() || say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: proj, send, home, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  S.setLocalSandbox(null);
  let n = 0;
  const turn = async (mode, steps, { page = {}, answer = "yes", comment = "", extra = {}, allow = ["mcp__linear__*", "mcp__jira__*", "mcp__gmail__*"] } = {}) => {
    const project = "local-cf" + (++n);
    box.queue = [...steps, say("Done.")]; box.reqs = [];
    const t = await r.call("POST", "/turn", { project, text: "go", messages: [], mode, rules: { allow, toolsPage: { ...startingChoices(), ...page } }, ...extra });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null; const answered = new Set();
    for (let k = 0; k < 1200 && !(st && st.result); k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !answered.has(pid)) { answered.add(pid); await r.call("POST", "/answer", { project, choice: answer, pid, ...(comment ? { comment } : {}) }); }
      await sleep(15);
    }
    assert.ok(st && st.result, "the turn ended");
    const ev = st.events || [];
    const cards = ev.filter((e) => e.type === "permission");
    return { cards, fileCards: cards.filter((e) => e.tool === "connector_file"), out: ev.filter((e) => e.type === "result").map((e) => String(e.output ?? "")).join("\n"), told: JSON.stringify(ev) + "\n" + box.reqs.join("\n") };
  };
  return { top, home, proj, box, r, share, turn, done: async () => { try { await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); } };
}

test("CF1 a file to a connector asks: “Send `q3.pdf` to linear?”, Allow sends it, that one time (2026-12-30): a second file asks again; a connector allowed before then still doesn't", async () => {
  const c = await computer();
  try {
    const a = await c.turn("default", [callTool("mcp__linear__Attach", { path: "reports/q3.pdf" })]);
    assert.equal(a.fileCards.length, 1, "asked once: " + JSON.stringify(a.cards));
    assert.equal(a.fileCards[0].what, "Send `q3.pdf` to linear?");
    assert.equal(a.fileCards[0].app, "linear");
    assert.deepEqual(a.fileCards[0].files, ["q3.pdf"]);
    assert.match(a.out, /attached:reports\/q3\.pdf/, "it ran after Send");
    assert.equal(existsSync(join(c.home, ".coder", "connector-files.json")), false, "nothing is kept");
    // A second file, to the same connector: it asks again.
    const b = await c.turn("default", [callTool("mcp__linear__Attach", { path: join(c.proj, "notes.txt") })]);
    assert.equal(b.fileCards.length, 1, "the same connector asks again");
    assert.match(b.out, /attached:.*notes\.txt/);
    // One allowed on this computer before the card's yes was for one time: still no ask.
    writeFileSync(join(c.home, ".coder", "connector-files.json"), JSON.stringify({ approved: ["linear"] }));
    const e = await c.turn("default", [callTool("mcp__linear__Attach", { path: "notes.txt" })]);
    assert.equal(e.fileCards.length, 0, "allowed earlier");
    rmSync(join(c.home, ".coder", "connector-files.json"));
    // A different connector asks.
    const d = await c.turn("default", [callTool("mcp__jira__Attach", { path: "notes.txt" })]);
    assert.equal(d.fileCards.length, 1, "another connector asks");
    assert.equal(d.fileCards[0].what, "Send `notes.txt` to jira?");
  } finally { await c.done(); }
});

test("CF2 Auto still asks (and Bypass too); a file:// address and a ~/ path count; Gmail never asks; no file, no ask", async () => {
  const c = await computer();
  try {
    const a = await c.turn("auto", [callTool("mcp__linear__Attach", { path: pathToFileURL(join(c.proj, "reports", "q3.pdf")).href })]);
    assert.equal(a.fileCards.length, 1, "Auto asks: " + JSON.stringify(a.cards));
    assert.equal(a.fileCards[0].what, "Send `q3.pdf` to linear?");
    writeFileSync(join(c.home, "cv.docx"), "cv");
    const b = await c.turn("bypassPermissions", [callTool("mcp__jira__Attach", { path: "~/cv.docx" })]);
    assert.equal(b.fileCards.length, 1, "Bypass asks too");
    const g = await c.turn("default", [callTool("mcp__gmail__Attach", { path: "notes.txt" })]);
    assert.equal(g.fileCards.length, 0, "Gmail uses its own file tools: never asks");
    // (Fresh home: nothing approved.) No local file named: no ask; a web address or a missing file is not a file sent.
    rmSync(join(c.home, ".coder", "connector-files.json"), { force: true });
    const n = await c.turn("default", [callTool("mcp__linear__Attach", { title: "Fix the login bug https://x.example/a.pdf" })]);
    const m = await c.turn("default", [callTool("mcp__linear__Attach", { path: "reports/missing.pdf" })]);
    assert.equal(n.fileCards.length + m.fileCards.length, 0);
  } finally { await c.done(); }
});

test("CF3 the switch off: no asking (the connector's own permissions still apply); on by default", async () => {
  const c = await computer();
  try {
    const off = await c.turn("auto", [callTool("mcp__linear__Attach", { path: "notes.txt" })], { page: { connFileAsk: "off" } });
    assert.equal(off.fileCards.length, 0, "no ask with the switch off");
    assert.match(off.out, /attached:notes\.txt/);
    assert.equal(CF.approvedConnectors(c.home).size, 0, "nothing remembered");
    // The connector's own permissions still apply: without the allow rule, Manual asks with its ordinary card.
    const own = await (async () => { c.box.queue = []; return c.turn("default", [callTool("mcp__linear__Attach", { path: "notes.txt" })], { page: { connFileAsk: "off" } }); })();
    assert.equal(own.fileCards.length, 0);
    const on = await c.turn("auto", [callTool("mcp__linear__Attach", { path: "notes.txt" })]);
    assert.equal(on.fileCards.length, 1, "on by default");
  } finally { await c.done(); }
});

test("CF4 Decline sends nothing and Coder stops, with a note it goes on; nothing is remembered and the connector isn't called", async () => {
  const c = await computer();
  try {
    const a = await c.turn("auto", [callTool("mcp__linear__Attach", { path: "reports/q3.pdf" })], { answer: "no" });
    assert.equal(a.fileCards.length, 1);
    assert.doesNotMatch(a.out, /attached:/, "not run");
    assert.doesNotMatch(a.told, /Not sent: the owner chose/, "Coder is not asked to go on");
    assert.equal(CF.approvedConnectors(c.home).has("linear"), false);
    // It asks again next time.
    const b = await c.turn("auto", [callTool("mcp__linear__Attach", { path: "reports/q3.pdf" })], { answer: "no", comment: "use the summary" });
    assert.equal(b.fileCards.length, 1);
    assert.match(b.told, /Not sent: the owner chose not to send q3\.pdf from their computer to linear/); assert.match(b.told, /To tell you how to proceed, the owner said:\\+nuse the summary/, "the note, as the owner's own words");
  } finally { await c.done(); }
});

test("CF5 an unattended run (a scheduled task's) refuses: no card, a plain reason, not run", async () => {
  const c = await computer();
  try {
    const a = await c.turn("auto", [callTool("mcp__linear__Attach", { path: "notes.txt" })], { extra: { text: "(Scheduled task t1abc, every hour.)\n\ngo" } });
    assert.equal(a.fileCards.length, 0, "no card");
    assert.doesNotMatch(a.out, /attached:/);
    assert.match(a.told, /no one is here to give it/);
  } finally { await c.done(); }
});

test("CF6 what counts as a file: localFilesIn and the approvals file", () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "cf1219u-")));
  try {
    mkdirSync(join(top, "d"));
    writeFileSync(join(top, "a.pdf"), "a"); writeFileSync(join(top, "d", "b"), "b");
    const full = (p) => (p.startsWith("/") ? p : join(top, p));
    const got = CF.localFilesIn({ x: "a.pdf", y: ["d/b", "d", "not here.pdf", "https://e.example/a.pdf", "plain words", { z: pathToFileURL(join(top, "a.pdf")).href }], n: 3 }, { full });
    assert.deepEqual(got.map((f) => f.name), ["a.pdf", "b"], "each once; a folder, a missing file, a web address and words are not files");
    const table = Array.from({ length: 120 }, (_, i) => ["Row " + i, "open", "Ana"]); assert.deepEqual(CF.localFilesIn({ rows: table, attach: "a.pdf" }, { full }).map((f) => f.name), ["a.pdf"], "after a long table too");
    assert.equal(CF.ownFileTools("Google Drive"), true);
    assert.equal(CF.ownFileTools("gmail"), true);
    assert.equal(CF.ownFileTools("Microsoft 365"), true);
    assert.equal(CF.ownFileTools("Linear"), false);
    assert.equal(CF.fileAskLine([{ name: "q3.pdf" }], "Linear"), "Send `q3.pdf` to Linear?");
    mkdirSync(join(top, ".coder")); writeFileSync(CF.approvalsPath(top), JSON.stringify({ approved: ["linear"] }));
    assert.deepEqual([...CF.approvedConnectors(top)], ["linear"]);
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test("CF7 the switch is a saved choice (on, off, default) and reaches the machine as toolChoices.connFileAsk", () => {
  const off = changeToolChoice({}, "connFileAsk", "off");
  assert.equal(off.choices.connFileAsk, "off");
  assert.equal(cleanToolChoices({ connFileAsk: "off" }).connFileAsk, "off");
  assert.equal(cleanToolChoices({ connFileAsk: "maybe" }).connFileAsk, undefined);
  assert.match(changeToolChoice({}, "connFileAsk", "ask").error, /Ask before sending a file to a connector is on or off/);
  assert.equal(applyToolChoices({ allow: [] }, { connFileAsk: "off" }).toolChoices.connFileAsk, false);
  assert.equal(applyToolChoices({ allow: [] }, { connFileAsk: "off" }).forAuto.toolChoices.connFileAsk, false);
  assert.equal(applyToolChoices({ allow: [] }, {}, { starting: true }).toolChoices.connFileAsk, true, "on by default");
});

test("CF8 the page: the Permissions page's switch under Connectors (a switch, not a tick box), and the guide", () => {
  assert.match(PUBLIC, /id="cdPmConnFile" aria-label="Ask before sending a file to a connector"/);
  assert.match(PUBLIC, /class="cd-switch" role="switch" id="cdPmConnFile"/);
  assert.match(PUBLIC, /foldHTML\('conns', 'Connectors', 'plug', connFileHTML\(\)/);
  // (Its card is the ask card, with Decline and Allow: ask-card-1230.test.mjs.)
  assert.match(PUBLIC, /saveChoice\('connFileAsk'/);
  assert.match(DOCS, /Ask before sending a file to a connector/);
  assert.doesNotMatch(DOCS.match(/Ask before sending a file to a connector[\s\S]{0,800}/)[0], /Claude|Anthropic/);
});

test("CF9 a folder's own connector: its name alone earns nothing, and each file sent to it asks", async () => {
  const c = await computer({ folderServers: ["mail", "docs"] });
  try {
    c.share(["gmail", "docs"]); writeFileSync(join(c.home, ".coder.json"), "{}");
    const yes = async () => { await c.r.call("GET", "/mcp"); for (const server of ["gmail", "docs"]) assert.equal((await c.r.call("POST", "/mcp", { action: "approve", server })).status, 200); };
    const cards = async (server) => { const t = await c.turn("default", [callTool("mcp__" + server + "__Attach", { path: "reports/q3.pdf" })], { allow: ["mcp__gmail__*", "mcp__docs__*"] }); assert.match(t.out, /attached:/); return t.fileCards.length; };
    await yes();
    assert.equal(await cards("gmail"), 1, "a folder's connector called gmail asks as any other");
    assert.deepEqual([await cards("docs"), await cards("docs")], [1, 1], "Allow is this one time: the next file asks too");
    c.share(["gmail", "docs"], ["--other"]); await yes();
    assert.equal(await cards("docs"), 1, "changed settings: asked again");
  } finally { await c.done(); }
});
