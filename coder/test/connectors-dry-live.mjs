// THE CONNECTOR (MCP) TOOLS AT EVERY PARAMETER AND LIMIT, THROUGH THE REAL RUNNER (2026-12-22; docs/tool-by-tool.md, section 22:
// list_mcp_resources, read_mcp_resource, read_mcp_resource_dir, refresh_mcp_tools, wait_for_mcp_servers, a connector's own tools
// mcp__server__tool, tool_search with connectors; and rename_chat). The suite "connectors-dry" of the Mac and Windows test buttons,
// and `npm test` through connectors-1222.test.mjs. NO AI CALL, ever: a scripted model makes each call exactly as written.
// The runner is container/coder-local.mjs makeLocalRunner, what the desktop app's Local mode starts. The connectors are stand-ins
// (connectors-standin.mjs) on this machine: stdio programs, HTTP, HTTP + SSE and WebSocket servers. Any other address is refused.
// CONNDRY_ONLY: scenario ids, comma-separated. CONNDRY_OUT: the log and results. Every check is read from what the tools returned,
// the tools each request carried, the chat's events, the servers' own record and the disk.
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as RUN from "../container/coder-local.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import { CODER_DEFAULT_MODEL } from "../container/coder-model.mjs";
import { PNG, PDF, startWeb, startWs } from "./connectors-standin.mjs";

const WIN = process.platform === "win32", SET = WIN ? "windows" : process.platform === "darwin" ? "mac" : "linux";
const ONLY = String(process.env.CONNDRY_ONLY || "all").split(/[\s,]+/).filter((x) => x && x !== "all");
const OUT = process.env.CONNDRY_OUT || join(tmpdir(), "connectors-dry"), QUIET = process.env.CONNDRY_QUIET === "1";
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "connectors-" + SET + ".log");
const log = (...a) => { const s = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "); if (!QUIET) console.log(s); appendFileSync(LOG, s + "\n"); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const STANDIN = fileURLToPath(new URL("./connectors-standin.mjs", import.meta.url));
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => x.text || "").join("\n") : "");

/** One chat of a scenario: its own computer (home and project), its servers and its scripted model. */
async function chat(no, { servers = {}, project = {}, env = {}, settings = null } = {}) {
  const top = realpathSync(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "conndry-"))), home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj);
  let files = 0;
  // ({ spec } is a stand-in run as a program; anything else is the server's settings as written.)
  const conf = (list) => Object.fromEntries(Object.entries(list).map(([n, c]) => { if (!c.spec) return [n, c]; const { spec, ...rest } = c, f = join(top, "spec" + files++ + ".json"); writeFileSync(f, JSON.stringify(spec)); return [n, { command: process.execPath, args: [STANDIN, f], ...rest }]; }));
  writeFileSync(join(home, ".coder.json"), JSON.stringify({ mcpServers: conf(servers) }));
  if (Object.keys(project).length) writeFileSync(join(proj, ".mcp.json"), JSON.stringify({ mcpServers: conf(project) }));
  if (settings) writeFileSync(join(home, ".coder", "settings.json"), JSON.stringify(settings));
  const e = {};
  for (const [k, v] of Object.entries(process.env)) if (!/TOKEN|SECRET|PASSWORD|_KEY$|^ACTIONS_|^CLAUDE|^MCP_|^ENABLE_TOOL_SEARCH/i.test(k)) e[k] = v;
  e.HOME = home; if (WIN) e.USERPROFILE = home; else { e.SHELL = "/bin/bash"; delete e.CODER_SHELL; }
  e.CODER_ENABLE_PROMPT_SUGGESTION = "false";
  const c = { top, home, proj, main: [], sub: [], reqs: [], subReqs: [], turns: [], queue: [], subQueue: [], n: 0 };
  const send = async (req) => {
    const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } }), all = JSON.stringify(req.messages || []);
    if (/safety checker of Coder's auto mode/.test(all)) return say(c.checker || '{"decision":"allow"}');
    if (!(req.tools || []).length) return say("ok");
    const isMain = /^You are Coder/.test(textOf(((req.messages || [])[0] || {}).content)), calls = isMain ? c.main : c.sub;
    (isMain ? c.reqs : c.subReqs).push({ turn: c.turns.length, tools: req.tools.map((t) => t.function || t), text: all });
    for (const m of req.messages || []) if (m.role === "tool") { const x = calls.find((y) => y.id === m.tool_call_id); if (x && x.out === null) x.out = textOf(m.content); }
    let next = (isMain ? c.queue : c.subQueue).shift();
    if (typeof next === "function") next = await next();
    if (!next) return !isMain && req.tools.some((t) => t.function && t.function.name === "subagent_handback") ? { message: { role: "assistant", content: "", tool_calls: [{ id: "s" + (++c.n), type: "function", function: { name: "subagent_handback", arguments: '{"message":"SUB-REPORT"}' } }] }, usage: { in: 1, out: 1 } } : say("done (scripted)");
    // (A list of calls is one reply with them all.)
    const list = Array.isArray(next[0]) ? next : [next];
    return { message: { role: "assistant", content: "", tool_calls: list.map(([name, args]) => { const id = "c" + (++c.n); calls.push({ id, name, args, out: null, turn: c.turns.length }); return { id, type: "function", function: { name, arguments: JSON.stringify(args) } }; }) }, usage: { in: 1, out: 1 } };
  };
  const fetchFn = async (url, init) => { const u = new URL(String(url)); if (u.hostname === "127.0.0.1") return fetch(url, init); throw new Error("no such address in this test: " + u.host); };
  const r = await RUN.makeLocalRunner({ folder: proj, home, chat: "local-conndry" + no, model: { url: "https://gofarther.dev/api/coder/model", token: "t", proof: "p", desktop: "d", chat: "local-conndry" + no }, send, fetchFn, env: { ...e, ...env }, platform: process.platform, ...(WIN ? { login: {} } : {}) });
  const id = "local-conndry" + no;
  /** A turn: its calls, one per reply. `answer`: what each card gets. `during(state)`: called while it runs. */
  c.turn = async (calls, { mode = "auto", allow = [], deny = [], ask = [], answer = "yes", sub = [], during = null, page = {}, text = "go" } = {}) => {
    c.queue = calls.slice(); c.subQueue = sub.slice();
    const first = c.main.length, firstSub = c.sub.length, at = Date.now();
    const res = await r.call("POST", "/turn", { project: id, text, messages: c.messages || [], mode, allowBypass: true, model: CODER_DEFAULT_MODEL, effort: "low", rules: { allow, deny, ask, toolsPage: { ...startingChoices(), ...page } } });
    if (res.status !== 200) throw new Error("turn refused: " + JSON.stringify(res.body).slice(0, 300));
    const seen = new Set(); let st = null;
    while (Date.now() - at < 60_000) {
      st = (await r.call("GET", "/state?project=" + id + "&since=0")).body;
      if (st && st.result) break;
      if (during) await during(st, c);
      const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
      if (pid && !seen.has(pid)) { seen.add(pid); await r.call("POST", "/answer", { project: id, pid, choice: answer }); }
      await sleep(30);
    }
    if (!(st && st.result)) { await r.call("POST", "/stop", { project: id }).catch(() => null); throw new Error("the turn did not end; last call " + JSON.stringify(c.main[c.main.length - 1] || {}).slice(0, 300)); }
    if (Array.isArray(st.result.messages)) { c.messages = st.result.messages; for (const m of c.messages) if (m.role === "tool") { const x = c.main.find((y) => y.id === m.tool_call_id); if (x && x.out === null) x.out = textOf(m.content); } }
    const ev = st.events || [], t = { ev, ms: Date.now() - at, status: st.result.status, calls: c.main.slice(first), subCalls: c.sub.slice(firstSub), cards: ev.filter((x) => x.type === "permission"), result: st.result, reqs: c.reqs.filter((q) => q.turn === c.turns.length) };
    t.out = (i) => (t.calls[i] ? t.calls[i].out ?? "(no answer)" : "(no such call)");
    t.tools = (i = 0) => ((t.reqs[i] || {}).tools || []).map((x) => x.name);
    for (const x of [...t.calls, ...t.subCalls]) { log("  > " + x.name + " " + JSON.stringify(x.args).slice(0, 160)); log("    -> " + String(x.out ?? "(no answer)").slice(0, 400).replace(/\n/g, "\n       ")); }
    c.turns.push(t);
    return t;
  };
  c.stop = () => r.call("POST", "/stop", { project: id });
  c.mcp = async () => { const x = await r.call("GET", "/mcp?project=" + id).catch(() => null); return (x && x.body) || {}; };
  c.end = async () => { try { r.endCommands(); await r.close(); } catch { /* gone */ } await sleep(WIN ? 300 : 20); try { rmSync(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* held */ } };
  return c;
}

// ── Scenarios: { id, what, run(open, ok) }: open(options) starts a chat (closed after), ok(name, pass, detail) is a check ──
const NOSEARCH = { ENABLE_TOOL_SEARCH: "false" };
const LIST = "list_mcp_resources", READ = "read_mcp_resource", DIR = "read_mcp_resource_dir", REFRESH = "refresh_mcp_tools", WAIT = "wait_for_mcp_servers";
const docs = [{ uri: "docs://a/one.md", name: "One", mimeType: "text/markdown", text: "# One\nline two" }, { uri: "docs://a/sub/two.md", name: "Two" }, { uri: "docs://a/sub/deep/three.md", name: "Three" }, { uri: "docs://pic", name: "Pic", mimeType: "image/png", blob: PNG }, { uri: "docs://report", name: "Report", mimeType: "application/octet-stream", blob: PDF }, { uri: "docs://long", name: "Long", text: ("a line of the long one\n").repeat(5000) }, { uri: "docs://oneline", name: "One line", big: 60_000 }, { uri: "docs://none", name: "Empty", contents: [] }, { uri: "docs://both", name: "Both", contents: [{ uri: "docs://both#1", text: "first" }, { uri: "docs://both#2", mimeType: "application/pdf", blob: PDF }] }, { uri: "ui://card", name: "Card", mimeType: "text/html;profile=mcp-app", text: "<p>card</p>" }];
const SCEN = [
  { id: "wrong-inputs", what: "read, folder and wait: the wrong inputs the other scenarios don't give, each refused by name", run: async (open, ok) => {
    const c = await open({ servers: { Docs: { spec: { tools: ["echo"], resources: docs } } }, env: NOSEARCH }), u = "docs://a/one.md";
    const wrong = [[READ, { server: "Docs", uri: u, urii: "x" }, "urii"], [READ, { server: 5, uri: u }, "server"], [DIR, { uri: u }, "server"], [DIR, { server: 5, uri: u }, "server"], [DIR, { server: "Docs", uri: 5 }, "uri"]];
    const t = await c.turn(wrong.map(([n, a]) => [n, a]));
    wrong.forEach(([n, a, k], i) => ok(n + " " + JSON.stringify(a) + ": refused, naming " + k, /InputValidationError/.test(t.out(i)) && t.out(i).includes("`" + k + "`"), t.out(i).slice(0, 200)));
    const w = await c.turn([[WAIT, { servers: [5] }]]);
    ok("wait: a server that is a number is refused, or it is no tool of this chat", /InputValidationError[\s\S]*servers|No such tool|no such tool/.test(w.out(0)), w.out(0).slice(0, 200));
  } },
  { id: "resources", what: "list, read and folder: every parameter, every kind of resource", run: async (open, ok) => {
    const c = await open({ servers: { Docs: { spec: { tools: ["echo"], resources: docs, templates: [{ uriTemplate: "tpl://{id}", name: "By id" }] } }, plain: { spec: { tools: ["look"] } } }, env: NOSEARCH });
    const t = await c.turn([[LIST, {}], [LIST, { server: "Docs" }], [LIST, { server: "docs" }], [LIST, { server: "plain" }], [LIST, { server: "Nope" }], [LIST, { server: 5 }], [LIST, { servr: "Docs" }],
      [READ, { server: "Docs", uri: "docs://a/one.md" }], [READ, { server: "Docs", uri: "docs://pic" }], [READ, { server: "Docs", uri: "docs://report" }], [READ, { server: "Docs", uri: "docs://long" }], [READ, { server: "Docs", uri: "docs://oneline" }], [READ, { server: "Docs", uri: "docs://none" }], [READ, { server: "Docs", uri: "docs://both" }], [READ, { server: "Docs", uri: "ui://card" }], [READ, { server: "Docs", uri: "tpl://42" }], [READ, { server: "Docs", uri: "docs://gone" }], [READ, { server: "Docs" }], [READ, { uri: "docs://pic" }], [READ, { server: "", uri: "" }], [READ, { server: "plain", uri: "x://1" }], [READ, { server: "Docs", uri: ["a"] }],
      [DIR, { server: "Docs", uri: "docs://a" }], [DIR, { server: "Docs", uri: "docs://a/" }], [DIR, { server: "Docs", uri: "docs://a/sub/" }], [DIR, { server: "Docs", uri: "docs://nothing/" }], [DIR, { server: "Docs" }], [DIR, { server: "plain", uri: "a://b" }], [DIR, { server: "Docs", uri: "docs://a", deep: true }]], { mode: "acceptEdits" });
    const o = (i) => t.out(i);
    ok("the three tools are offered with a server that has resources", [LIST, READ, DIR].every((n) => t.tools().includes(n)));
    ok("list: every server's, each with its server and address", /docs:\/\/a\/one\.md/.test(o(0)) && /"server": ?"Docs"/.test(o(0)), o(0).slice(0, 200));
    ok("list: said to be outside data", /data, not/.test(o(0)));
    ok("list: a page for an app (ui://) left out", !/ui:\/\/card/.test(o(0)));
    ok("list: one server by name", /docs:\/\/pic/.test(o(1)));
    ok("list: the name in another case", /docs:\/\/pic/.test(o(2)), o(2).slice(0, 120));
    ok("list: a server with none says so", /No resources found/.test(o(3)), o(3).slice(0, 200));
    ok("list: an unknown server is named with those there are", /^error/.test(o(4)) && /Docs, plain/.test(o(4)), o(4));
    ok("list: a number for the server is refused", /InputValidationError/.test(o(5)), o(5));
    ok("list: a misspelt parameter is refused", /unexpected parameter `servr`/.test(o(6)), o(6));
    ok("read: the text", /# One\\nline two/.test(o(7)), o(7));
    const at = (s) => (/saved to (.+?)\](?:"|$)/m.exec(s) || /"blobSavedTo": "(.+?)"/.exec(s) || [])[1] || "";
    const file = (s) => { const f = at(s).replace(/\\\\/g, "\\"); try { return readFileSync(isAbsolute(f) ? f : join(c.proj, f)); } catch { return Buffer.alloc(0); } };
    ok("read: a picture's bytes are saved whole as .png", /\.png$/.test(at(o(8))) && file(o(8)).equals(Buffer.from(PNG, "base64")), o(8));
    ok("read: a PDF sent as octet-stream is saved as .pdf", /\.pdf$/.test(at(o(9))) && file(o(9)).equals(Buffer.from(PDF, "base64")), o(9));
    const saved = (/saved to (.+?\.txt)/.exec(o(10)) || [])[1] || "";
    ok("read: a long text goes to a file and its path is told", /^Output too large/.test(o(10)) && !!saved, o(10).slice(0, 300));
    let long = ""; try { long = readFileSync(saved, "utf8"); } catch { /* said below */ }
    ok("read: the file holds the text line by line", long.split("\n").length >= 5000 && long.startsWith("a line of the long one\n"), long.slice(0, 80));
    ok("read: one very long line is told apart", /one very long line/.test(o(11)), o(11).slice(0, 300));
    ok("read: no contents is an answer, not a failure", /"contents": \[\]/.test(o(12)), o(12));
    ok("read: two contents, a text and a file", /"text": "first"/.test(o(13)) && /\.pdf/.test(o(13)), o(13));
    ok("read: a ui:// address still reads", /<p>card<\/p>/.test(o(14)), o(14));
    ok("read: an address made from a template reads", /made from a template: tpl:\/\/42/.test(o(15)), o(15));
    ok("read: an unknown address gives the server's words", /Resource not found: docs:\/\/gone/.test(o(16)), o(16));
    ok("read: no uri, no server: refused by name", /required parameter `uri` is missing/.test(o(17)) && /required parameter `server` is missing/.test(o(18)), o(17) + " | " + o(18));
    ok("read: empty strings refused", /^error/.test(o(19)), o(19));
    ok("read: a server without resources says so", /does not support resources/.test(o(20)), o(20));
    ok("read: a list for the uri is refused", /InputValidationError/.test(o(21)), o(21));
    const kids = (s) => { try { return JSON.parse(s.slice(s.indexOf("{"))).resources.map((x) => x.uri + (x.mimeType === "inode/directory" ? " (folder)" : "")); } catch { return []; } };
    ok("folder: its direct children, deeper ones as their folder", JSON.stringify(kids(o(22))) === JSON.stringify(["docs://a/one.md", "docs://a/sub/ (folder)"]), JSON.stringify(kids(o(22))));
    ok("folder: with and without the last slash", o(22) === o(23));
    ok("folder: a folder in a folder", JSON.stringify(kids(o(24))) === JSON.stringify(["docs://a/sub/two.md", "docs://a/sub/deep/ (folder)"]), JSON.stringify(kids(o(24))));
    ok("folder: nothing there is an empty list", /"resources": \[\]/.test(o(25)), o(25));
    ok("folder: no uri refused; a server without resources says so; an unknown parameter refused", /`uri` is missing/.test(o(26)) && /does not support resources/.test(o(27)) && /unexpected parameter `deep`/.test(o(28)), o(26) + " | " + o(27) + " | " + o(28));
    ok("none of them asked", t.cards.length === 0);
    const d = await c.turn([[LIST, {}]], { mode: "acceptEdits", deny: ["ListMcpResourcesTool"] });
    ok("a deny rule takes the tool out", !d.tools().includes(LIST) && !/docs:/.test(d.out(0)), d.out(0));
    const p = await c.turn([[LIST, {}], [READ, { server: "Docs", uri: "docs://a/one.md" }]], { mode: "plan" });
    ok("Plan: list and read work", /docs:\/\/pic/.test(p.out(0)) && /line two/.test(p.out(1)), p.out(1));
  } },
  { id: "many", what: "many resources, pages, long addresses, a list that never ends, a slow and a failing server", run: async (open, ok) => {
    const url = "long://" + "q".repeat(3000);
    const c = await open({ servers: { big: { spec: { manyResources: 6000, pageSize: 500, tools: ["echo"] } }, mid: { spec: { manyResources: 1500, pageSize: 50, tools: ["echo"] } }, long: { spec: { resources: [{ uri: url, name: "L", text: "right one" }], tools: ["echo"] } }, loop: { spec: { resources: [{ uri: "a://1", name: "x" }], loopCursor: true, tools: ["echo"] } } }, env: NOSEARCH });
    const t = await c.turn([[LIST, { server: "mid" }], [LIST, { server: "big" }], [READ, { server: "big", uri: "item://5999" }], [LIST, { server: "long" }], [READ, { server: "long", uri: url }], [LIST, { server: "loop" }], [LIST, {}]]);
    const file = (s) => { const f = (/saved to (.+?\.txt)/.exec(s) || [])[1]; try { return readFileSync(f, "utf8"); } catch { return s; } };
    const count = (s) => (s.match(/"uri"/g) || []).length;
    ok("1,500 in pages of 50: every one, in a file", count(file(t.out(0))) === 1500 && /^Output too large/.test(t.out(0)), String(count(file(t.out(0)))));
    ok("6,000: the first 5,000 and a note that there are more", count(file(t.out(1))) === 5000 && /There are more/.test(file(t.out(1))), String(count(file(t.out(1)))));
    ok("one past the list still reads", /text of item:\/\/5999/.test(t.out(2)), t.out(2).slice(0, 200));
    ok("a 3,000-character address is listed whole", t.out(3).includes(url));
    ok("and reads", /right one/.test(t.out(4)), t.out(4).slice(-120));
    ok("a list that never ends: each once", count(t.out(5)) === 1, String(count(t.out(5))));
    ok("every server at once", /There are more/.test(file(t.out(6))));
  } },
  { id: "calls", what: "a connector's own tools: arguments, results of every kind, errors, long answers", run: async (open, ok) => {
    const tools = ["echo", "long", "fail", "fail_parts", "rpcfail", "nothing", "structured", "both", "picture", "pictures", "svg", "sound", "pdf", "inline_text", "link", "binary_line", "crash"];
    const c = await open({ servers: { s: { spec: { tools } } }, env: NOSEARCH });
    const m = (t, a = {}) => ["mcp__s__" + t, a];
    const t = await c.turn([m("echo", { q: "hé \"quoted\" \n 日本 🙂" }), m("echo", { extra: { deep: [1, null, true] } }), m("long", { n: 50_000 }), m("long", { n: 50_001 }), m("fail"), m("fail", { n: 10_000 }), m("fail", { n: 30_000 }), m("fail_parts"), m("rpcfail"), m("nothing"), m("structured"), m("both"), m("picture"), m("pictures", { n: 7 }), m("svg"), m("sound"), m("pdf"), m("inline_text"), m("link"), m("binary_line", { mb: 5 }), m("binary_line", { mb: 17 }), m("echo", { q: "after" }), m("nosuch"), ["mcp__none__echo", {}], m("crash"), m("echo", { q: "gone" })], { mode: "bypassPermissions" });
    const o = (i) => t.out(i), read = (s, re) => { const f = (re.exec(s) || [])[1]; try { return readFileSync(isAbsolute(f) ? f : join(c.proj, f)); } catch { return Buffer.alloc(0); } };
    ok("arguments arrive as written", o(0).includes("hé \"quoted\" \n 日本 🙂"), o(0));
    ok("said to be outside data", /data/.test(o(0).split("\n")[0]), o(0).slice(0, 150));
    ok("nested arguments too", o(1).includes('{"extra":{"deep":[1,null,true]}}'), o(1));
    ok("50,000 characters inline", /START/.test(o(2)) && /END/.test(o(2)) && !/saved in/.test(o(2)));
    ok("50,001 to a file, whole", read(o(3), /saved in (.+?\.txt)/).length >= 50_001, o(3).slice(-250));
    ok("a tool's error in its words", /it did not work/.test(o(4)), o(4));
    ok("an error of 10,000 whole", /HEAD/.test(o(5)) && /TAIL/.test(o(5)) && !/left out/.test(o(5)));
    ok("a longer one: its start and end", /HEAD/.test(o(6)) && /TAIL/.test(o(6)) && /left out/.test(o(6)) && o(6).length < 12_000, String(o(6).length));
    ok("every part of an error", /first part/.test(o(7)) && /second part/.test(o(7)), o(7));
    ok("a refusal of the server's", /bad input for rpcfail/.test(o(8)), o(8));
    ok("an empty answer is no error", !/^error/.test(o(9)), o(9));
    ok("structured results alone, and beside words", /"rows"/.test(o(10)) && /in words/.test(o(11)) && /"rows"/.test(o(11)), o(11));
    const png = (s) => read(s, /saved at (.+?\.png)/);
    ok("a picture is shown and saved", png(o(12)).equals(Buffer.from(PNG, "base64")), o(12));
    ok("7 pictures: five shown, two in files", (o(13).match(/shown to you/g) || []).length === 5 && (o(13).match(/File \d/g) || []).length === 2, o(13));
    ok("an SVG is saved as .svg", /^<svg/.test(read(o(14), /saved at (.+?\.svg)/).toString()), o(14));
    ok("a sound is saved as .wav", /^RIFF/.test(read(o(15), /saved at (.+?\.wav)/).toString()), o(15));
    ok("a PDF is saved as .pdf", read(o(16), /saved at (.+?\.pdf)/).equals(Buffer.from(PDF, "base64")), o(16));
    ok("a text inside a resource, and a link", /the note's text/.test(o(17)) && /https:\/\/example\.com\/a/.test(o(18)), o(18));
    ok("5 MB on one line comes back, in a file", read(o(19), /saved in (.+?\.txt)/).length > 5_000_000, o(19).slice(-250));
    ok("17 MB: refused at once, with why", /16 MiB/.test(o(20)), o(20));
    ok("and the server still works after it", /echo: after/.test(o(21)), o(21));
    ok("a tool it doesn't have; a server there is none of", /^Error: No such tool available|^error/i.test(o(22)) && /No such tool available|^error/i.test(o(23)), o(22) + " | " + o(23));
    ok("a server that dies in a call: said, with a warning that it may have run", /connection closed before the tool call was answered/.test(o(24)) && /may have run/.test(o(24)), o(24));
    ok("its tools after: not connected, and how to bring it back", /not connected/.test(o(25)) && /Reconnect/.test(o(25)), o(25));
  } },
  { id: "transports", what: "HTTP, HTTP + SSE and WebSocket: calls, a restart, a lost session, a change of tools, headers, sign-in", run: async (open, ok) => {
    const tools = ["echo", "look", "slow", "add_tool", "crash", "progress"], spec = () => ({ tools, resources: [{ uri: "a://1", name: "x" }] });
    const h = await startWeb({ ...spec(), listenGet: true, needToken: "tok-9f" }), s = await startWeb(spec(), "sse"), w = await startWs(spec()), locked = await startWeb({ tools, needToken: "zz" }), b4 = await startWeb({ ...spec(), badSession: true });
    const head = { headers: { Authorization: "Bearer tok-9f" } };
    const c = await open({ servers: { h: { type: "http", url: h.url, ...head }, s: { type: "sse", url: s.url }, w: { type: "ws", url: w.url }, locked: { type: "http", url: locked.url }, b4: { type: "http", url: b4.url } }, env: NOSEARCH });
    const all = ["h", "s", "w", "b4"];
    const t = await c.turn(all.flatMap((n) => [["mcp__" + n + "__echo", { q: n }], [READ, { server: n, uri: "a://1" }]]).concat([["mcp__locked__echo", {}]]));
    all.forEach((n, i) => { ok(n + ": a call and a read", new RegExp("echo: " + n).test(t.out(2 * i)) && /text of a:\/\/1/.test(t.out(2 * i + 1)), t.out(2 * i) + " | " + t.out(2 * i + 1)); });
    ok("sign-in needed: its tools are not offered, and /mcp says so", !t.tools().some((n) => n.startsWith("mcp__locked__")) && /not connected|No such tool/.test(t.out(8)), t.out(8));
    await h.stop(); await h.start(); b4.forget(); s.drop(); w.drop();
    const again = await c.turn(all.map((n) => [READ, { server: n, uri: "a://1" }]).concat(all.map((n) => ["mcp__" + n + "__look", { q: n }])));
    all.forEach((n, i) => ok(n + ": back after a restart or a lost connection", /text of a:\/\/1/.test(again.out(i)) && new RegExp("looked: " + n).test(again.out(4 + i)), again.out(i) + " | " + again.out(4 + i)));
    const ch = await c.turn(all.flatMap((n) => [["mcp__" + n + "__add_tool", { name: "fresh" }], ["mcp__" + n + "__slow", { ms: 900 }], ["mcp__" + n + "__fresh", { q: 1 }]]));
    all.forEach((n, i) => ok(n + ": a tool added in the middle works in the same turn", /echo: 1/.test(ch.out(3 * i + 2)), ch.out(3 * i + 2)));
    h.brain.state.added.push("late"); h.notify("notifications/tools/list_changed"); await sleep(900);
    const late = await c.turn([["mcp__h__late", { q: 2 }]]);
    ok("h: a change announced between messages is heard", /echo: 2/.test(late.out(0)), late.out(0));
    ok("the token is nowhere in the chat", !JSON.stringify([c.messages, c.turns.map((x) => x.ev), c.reqs.map((q) => q.text)]).includes("tok-9f"));
    ok("and it was sent to the server", h.brain.headers.some((x) => x.authorization === "Bearer tok-9f"));
    for (const x of [h, s, w, locked, b4]) await x.stop();
  } },
  { id: "time", what: "timeouts, progress, Stop in the middle, the server told", run: async (open, ok) => {
    const w = await startWeb({ tools: ["hang", "progress", "told", "echo", "slow"], resources: [{ uri: "a://hang", name: "h", hang: true }, { uri: "a://1", name: "x" }] });
    const c = await open({ servers: { a: { type: "http", url: w.url }, cap: { spec: { tools: ["progress", "echo"] }, timeout: 1500 } }, env: { ...NOSEARCH, CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: "1200" } });
    const t = await c.turn([["mcp__a__hang", {}], ["mcp__a__progress", { ms: 3000, every: 400 }], ["mcp__cap__progress", { ms: 4000, every: 300 }], ["mcp__cap__echo", { q: "ok" }]]);
    ok("no answer and no progress: ended at the idle limit", /gave no answer for 1 seconds/.test(t.out(0)), t.out(0));
    ok("progress keeps a long call alive", /finished with progress/.test(t.out(1)), t.out(1));
    ok("the server's own `timeout` ends it even with progress", /timed out|no answer/.test(t.out(2)), t.out(2));
    ok("the server still answers after", /echo: ok/.test(t.out(3)), t.out(3));
    const told = () => w.brain.seen.filter((m) => m.method === "notifications/cancelled").length;
    ok("the server was told the first was given up", told() === 1, String(told()));
    await c.end();
    const d = await open({ servers: { a: { type: "http", url: w.url }, i: { spec: { tools: ["hang", "echo"] } } }, env: NOSEARCH });
    const stopAt = () => { let at = 0; return async (st, me) => { if (!at && me.main.length && me.main[me.main.length - 1].out === null && (st.events || []).some((e) => e.type === "bash")) { at = Date.now(); await sleep(400); await me.stop(); } }; };
    for (const [name, call] of [["a call over HTTP", ["mcp__a__hang", {}]], ["a call over stdio", ["mcp__i__hang", {}]], ["a read", [READ, { server: "a", uri: "a://hang" }]]]) {
      const x = await d.turn([call], { during: stopAt() });
      ok("Stop in " + name + ": ends at once", x.ms < 8000 && x.status !== "done", x.ms + " ms, " + x.status);
    }
    await sleep(300);
    ok("Stop: the server is told each time", told() === 3, String(told()));
    const x = await d.turn([["mcp__a__echo", { q: "on" }], ["mcp__i__echo", { q: "on" }]]);
    ok("both servers work after", /echo: on/.test(x.out(0)) && /echo: on/.test(x.out(1)), x.out(0));
    await w.stop();
  } },
  { id: "refresh", what: "refresh_mcp_tools, and a tool list that changes", run: async (open, ok) => {
    const c = await open({ servers: { a: { spec: { tools: ["echo", "add_quiet", "drop_tool", "add_tool", "storm", "slow"] } }, gone: { command: process.execPath, args: ["-e", "process.exit(3)"] }, "Two words": { spec: { tools: ["echo"] } } }, env: { ...NOSEARCH, CODER_ENABLE_REFRESH_MCP_TOOLS: "1" } });
    const J = (s) => { try { return JSON.parse(s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1)).servers; } catch { return []; } };
    const t = await c.turn([[REFRESH, {}], ["mcp__a__add_quiet", { name: "quiet" }], [REFRESH, { server: "a" }], ["mcp__a__quiet", { q: 3 }], [REFRESH, { server: "gone" }], [REFRESH, { server: "nope" }], [REFRESH, { server: "two words" }], [REFRESH, { server: 1 }], [REFRESH, { all: true }], ["mcp__a__add_tool", { name: "loud" }], ["mcp__a__slow", { ms: 900 }], ["mcp__a__loud", { q: 4 }], ["mcp__a__drop_tool", { name: "loud" }], ["mcp__a__slow", { ms: 900 }], ["mcp__a__loud", { q: 5 }], ["mcp__a__storm", { n: 200 }]]);
    const all = J(t.out(0)), by = (n) => all.find((x) => x.server === n) || {};
    ok("offered when switched on", t.tools().includes(REFRESH));
    ok("every server: read again or not connected, with why", by("a").status === "refreshed" && by("a").toolCount === 6 && by("gone").status === "not_connected" && by("Two words").status === "refreshed", t.out(0));
    ok("one server: what was added", JSON.stringify((J(t.out(2))[0] || {}).added) === '["quiet"]', t.out(2));
    ok("and it can be called at once", /echo: 3/.test(t.out(3)), t.out(3));
    ok("a server not connected", (J(t.out(4))[0] || {}).status === "not_connected", t.out(4));
    ok("an unknown server, with those there are", /^error/.test(t.out(5)) && /Two words/.test(t.out(5)), t.out(5));
    ok("a name in another case", (J(t.out(6))[0] || {}).status === "refreshed", t.out(6));
    ok("a wrong type and an unknown parameter are refused", /InputValidationError/.test(t.out(7)) && /unexpected parameter `all`/.test(t.out(8)), t.out(8));
    ok("a tool announced works", /echo: 4/.test(t.out(11)), t.out(11));
    ok("one taken away is said to be gone", /No such tool available/.test(t.out(14)), t.out(14));
    ok("200 announcements at once: a few reads, not 200", Number((/asked (\d+) times/.exec(t.out(15)) || [])[1]) <= 3, t.out(15));
    const off = await open({ servers: { a: { spec: { tools: ["echo"] } } }, env: NOSEARCH });
    ok("not offered when not switched on", !(await off.turn([])).tools().includes(REFRESH));
  } },
  { id: "waiting", what: "a server slow to start, one that never does: the message starts, the wait, tool_search", run: async (open, ok) => {
    const slow = () => ({ slow: { spec: { tools: ["echo"], startMs: 4000 } }, never: { spec: { noInit: true } }, fast: { spec: { tools: ["echo"] } }, dead: { command: process.execPath, args: ["-e", "process.exit(3)"] } });
    const env = { MCP_CONNECT_TIMEOUT_MS: "800", MCP_TIMEOUT: "9000" };
    const c = await open({ servers: slow(), env: { ...NOSEARCH, ...env } });
    const t = await c.turn([["mcp__fast__echo", { q: 1 }], [WAIT, { servers: ["slow"], timeout_seconds: 20 }], ["mcp__slow__echo", { q: 2 }], [WAIT, { servers: ["never"], timeout_seconds: 1 }], [WAIT, { servers: ["dead"] }], [WAIT, { servers: ["who"] }], [WAIT, { servers: "slow" }], [WAIT, { timeout_seconds: "5" }], [WAIT, { secs: 5 }], [WAIT, { servers: [] , timeout_seconds: 1 }]]);
    ok("the wait is offered while a server is connecting", t.tools().includes(WAIT));
    ok("the message starts with the fast one", /echo: 1/.test(t.out(0)));
    ok("a wait for the slow one ends when it is there", /All connected/.test(t.out(1)) && /slow: connected/.test(t.out(1)), t.out(1));
    ok("and its tool works in the same turn", /echo: 2/.test(t.out(2)), t.out(2));
    ok("timeout_seconds is kept", /Timed out after 1s/.test(t.out(3)) && /never: pending/.test(t.out(3)), t.out(3));
    ok("one that failed is not waited for", /dead: failed/.test(t.out(4)) && !/Timed out/.test(t.out(4)), t.out(4));
    ok("an unknown name, with those there are", /no connector named who/.test(t.out(5)) && /fast/.test(t.out(5)), t.out(5));
    ok("wrong types and an unknown parameter are refused", [6, 7, 8].every((i) => /InputValidationError/.test(t.out(i))), t.out(6));
    ok("none named: every one not connected", /never: pending/.test(t.out(9)) && !/fast/.test(t.out(9)), t.out(9));
    const s = await open({ servers: { slow: { spec: { tools: ["echo"], startMs: 4000 } }, fast: { spec: { tools: ["look"] } } }, env: { ...env, ENABLE_TOOL_SEARCH: "true" } });
    const u = await s.turn([["tool_search", { query: "slow echo" }], ["mcp__slow__echo", { q: 5 }]]);
    ok("with tool search on there is no wait tool", !u.tools().includes(WAIT));
    ok("tool_search waits for a server still connecting", /mcp__slow__echo/.test(u.out(0)), u.out(0));
    ok("and what it found can be called", /echo: 5/.test(u.out(1)), u.out(1));
    const st = await open({ servers: { never: { spec: { noInit: true } } }, env: { ...NOSEARCH, MCP_CONNECT_TIMEOUT_MS: "200", MCP_TIMEOUT: "30000" } });
    let hit = false;
    const x = await st.turn([[WAIT, { timeout_seconds: 60 }]], { during: async (q, me) => { if (!hit && (q.events || []).some((e) => e.type === "bash")) { hit = true; await sleep(300); await me.stop(); } } });
    ok("Stop ends a wait at once", x.ms < 8000, x.ms + " ms");
  } },
  { id: "names", what: "server and tool names: odd, long, the same twice, unusual schemas", run: async (open, ok) => {
    const long = "t".repeat(64), odd = (n, more = {}) => ({ name: n, description: "odd", inputSchema: { type: "object", properties: { q: { type: "string" } } }, ...more });
    const c = await open({ servers: { "My Server!": { spec: { tools: ["echo"] } }, "Foo": { spec: { tools: ["echo"] } }, "foo": { spec: { tools: ["look"] } }, constructor: { spec: { tools: ["echo"] } }, "日本": { spec: { tools: ["echo"] } }, ["s".repeat(80)]: { spec: { tools: ["echo"] } },
      odd: { spec: { tools: [], extraTools: [odd("with.dot"), odd("with space"), odd(long), odd("CamelCase"), odd("dup"), odd("dup"), { name: "bad_name_in", inputSchema: { type: "object", properties: { "a b": { type: "string" } } } }, { name: "either", description: "Finds", inputSchema: { type: "object", anyOf: [{ properties: { x: { type: "string" } }, required: ["x"] }, { properties: { y: { type: "string" } }, required: ["y"] }] } }, { name: "untyped", inputSchema: { properties: { z: { type: "string" } } } }, { name: "noschema" }] } },
      many: { spec: { manyTools: 250, pageTools: 40, tools: [] } } }, env: NOSEARCH });
    const t0 = await c.turn([]);
    const names = t0.tools().filter((n) => n.startsWith("mcp__")), of = (p) => names.filter((n) => n.startsWith(p));
    const by = (n) => t0.reqs[0].tools.find((x) => x.name === n) || {};
    ok("every name is one a model may be given, and there once", names.every((n) => /^[a-zA-Z0-9_-]{1,64}$/.test(n)) && new Set(names).size === names.length, names.filter((n) => !/^[a-zA-Z0-9_-]{1,64}$/.test(n)).join(","));
    ok("250 tools of one server, all of them", of("mcp__many__").length === 250, String(of("mcp__many__").length));
    ok("Foo and foo: both servers' tools", of("mcp__foo").length === 2, of("mcp__foo").join(","));
    const calls = names.filter((n) => !n.startsWith("mcp__many__")).map((n) => [n, { q: "me" }]);
    const t = await c.turn(calls);
    const bad = calls.filter((_, i) => !/echo: |looked: /.test(t.out(i)));
    ok("each of them answers (" + calls.length + ")", calls.length >= 14 && bad.length === 0, bad.map((x) => x[0]).join(","));
    ok("a parameter's name that can't be sent: the tool is left out", !names.some((n) => /bad_name_in/.test(n)));
    ok("one of two sets of arguments: both parameters, and which go together said", !!by("mcp__odd__either").parameters && !by("mcp__odd__either").parameters.anyOf && ["x", "y"].every((k) => by("mcp__odd__either").parameters.properties[k]) && /\(x\) or \(y\)/.test(by("mcp__odd__either").description), JSON.stringify(by("mcp__odd__either")));
    ok("a schema that forgot its type keeps its parameters", !!(by("mcp__odd__untyped").parameters || {}).properties?.z, JSON.stringify(by("mcp__odd__untyped")));
  } },
  { id: "modes", what: "cards in Manual, Accept edits, Auto and Plan; own allow, ask and deny rules", run: async (open, ok) => {
    const c = await open({ servers: { a: { spec: { tools: ["echo", "look"] } }, a__b: { spec: { tools: ["echo"] } } }, env: NOSEARCH });
    const E = ["mcp__a__echo", { q: 1 }], K = ["mcp__a__look", { q: 1 }], B = ["mcp__a__b__echo", { q: 1 }];
    const ran = (s) => /echo: |looked: /.test(s);
    for (const [mode, cards] of [["manual", 1], ["acceptEdits", 1], ["auto", 0], ["bypassPermissions", 0]]) { const t = await c.turn([E], { mode: mode === "manual" ? "ask" : mode }); ok(mode + ": " + (cards ? "one card" : "no card") + ", then it runs", t.cards.length === cards && ran(t.out(0)), t.cards.length + " cards | " + t.out(0)); }
    const no = await c.turn([E], { mode: "acceptEdits", answer: "no" });
    ok("No: not run, and the turn ends", !ran(no.out(0)) && no.reqs.length === 1, no.out(0));
    const plan = await c.turn([K, E], { mode: "plan", allow: ["mcp__a"], answer: "no" });
    ok("Plan: an allowed tool that only reads runs with no card", ran(plan.out(0)) && plan.cards.length === 1, plan.out(0));
    ok("Plan: an allowed one that may change something still asks, and No stops it", !ran(plan.out(1)), plan.out(1));
    const read = await c.turn([K], { mode: "plan" });
    ok("Plan: a tool that only reads, not allowed, asks as in Manual", read.cards.length === 1 && ran(read.out(0)), read.cards.length + " cards");
    const rule = async (r, calls, o = {}) => c.turn(calls, { mode: "acceptEdits", ...r, ...o });
    for (const r of ["mcp__a__echo", "mcp__a", "mcp__a__*", "mcp__a__e*"]) { const t = await rule({ allow: [r] }, [E]); ok("allow " + r + ": no card", t.cards.length === 0 && ran(t.out(0)), t.cards.length + " cards"); }
    for (const r of ["mcp__a", "mcp__*", "mcp__a__echo(x)", "mcp__a__look"]) { const t = await rule({ allow: [r] }, [B]); ok("allow " + r + ": a__b still asks", t.cards.length === 1, t.cards.length + " cards"); }
    { const t = await rule({ allow: ["mcp__a__b__*"] }, [B]); ok("allow mcp__a__b__*: a__b runs", t.cards.length === 0 && ran(t.out(0)), t.cards.length + " cards"); }
    { const t = await c.turn([E], { mode: "auto", ask: ["mcp__a__echo"] }); ok("ask mcp__a__echo in Auto: a card", t.cards.length === 1 && ran(t.out(0)), t.cards.length + " cards"); }
    { const t = await c.turn([E], { mode: "bypassPermissions", ask: ["mcp__a"] }); ok("ask mcp__a in Bypass: a card", t.cards.length === 1, t.cards.length + " cards"); }
    for (const r of ["mcp__a__echo", "mcp__a", "mcp__a__*", "mcp__*"]) { const t = await c.turn([E], { mode: "bypassPermissions", deny: [r], allow: ["mcp__a__echo"] }); ok("deny " + r + ": not offered, not run, even in Bypass and allowed", !t.tools().includes("mcp__a__echo") && !ran(t.out(0)), t.out(0)); }
    { const t = await c.turn([K], { mode: "bypassPermissions", deny: ["mcp__a__echo"] }); ok("deny one tool: the others stay", ran(t.out(0)), t.out(0)); }
    ok("a card names the connector's tool", /echo/i.test(JSON.stringify(no.cards[0] || {})), JSON.stringify(no.cards[0] || {}).slice(0, 300));
  } },
  { id: "hookask", what: "a hook that asks about a connector's tool, in Bypass", run: async (open, ok) => {
    const c = await open({ servers: { a: { spec: { tools: ["echo", "look"] } } }, env: NOSEARCH, settings: { hooks: { PreToolUse: [{ matcher: "mcp__a__echo", hooks: [{ type: "command", command: "echo '" + JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: "checked by the hook" } }) + "'" }] }] } } });
    const t = await c.turn([["mcp__a__echo", { q: 1 }], ["mcp__a__look", { q: 1 }]], { mode: "bypassPermissions" });
    ok("it asks, and the other tool does not", t.cards.length === 1 && /checked by the hook/.test(JSON.stringify(t.cards)) && /echo: 1/.test(t.out(0)) && /looked/.test(t.out(1)), t.cards.length + " cards");
  } },
  { id: "background", what: "a call that moves to the background: its long answer and its file", run: async (open, ok) => {
    const c = await open({ servers: { a: { spec: { tools: ["slow_long", "slow"] } } }, env: { ...NOSEARCH, CODER_MCP_AUTO_BACKGROUND_MS: "300" } });
    const t = await c.turn([["mcp__a__slow_long", { ms: 1500, n: 70_000 }], ["tool_search", { query: "x" }]], { mode: "bypassPermissions" });
    const last = t.reqs.length ? t.reqs[t.reqs.length - 1].text : "";
    ok("the turn goes on without it, and is told after how long", /after 1 seconds?, so it was moved to the background/.test(t.out(0)), t.out(0));
    const f = (/whole answer was saved to (.+?\.txt)/.exec(last) || [])[1] || "", pdf = (/saved at (\S+?\.pdf)/.exec(last) || [])[1] || "";
    let whole = ""; try { whole = readFileSync(f.replace(/\\\\/g, "\\"), "utf8"); } catch { /* said below */ }
    ok("its answer comes when it ends, the long text whole in a file", /START/.test(whole) && /END/.test(whole) && whole.length > 70_000, f + " " + last.slice(-400));
    ok("and the PDF that came with it is saved", /\.pdf/.test(whole) || !!pdf, pdf);
  } },
  { id: "catalog", what: "a very long list of tools with tool search on", run: async (open, ok) => {
    const c = await open({ servers: { many: { spec: { manyTools: 2000, pageTools: 100, tools: [] } } }, env: { ENABLE_TOOL_SEARCH: "true" } });
    const t = await c.turn([["tool_search", { query: "select:mcp__many__many_1999" }], ["mcp__many__many_1999", { q: 1 }]], { mode: "bypassPermissions" });
    ok("the 2,000th is found and called", /echo: 1/.test(t.out(1)), t.out(0).slice(0, 200) + " | " + t.out(1));
  } },
  { id: "helpers", what: "a helper's use of connectors; tool_search loading them; several at once", run: async (open, ok) => {
    const c = await open({ servers: { a: { spec: { tools: ["echo", "look", "slow"], resources: [{ uri: "a://1", name: "x" }], instructions: "Use look to look things up." } } }, env: NOSEARCH });
    const ag = (more = {}) => ["agent", { description: "Look", prompt: "look", subagent_type: "general-purpose", run_in_background: false, ...more }];
    const t = await c.turn([ag()], { sub: [["mcp__a__echo", { q: "h" }], [LIST, {}], [READ, { server: "a", uri: "a://1" }]] });
    ok("a helper calls a connector's tool", /echo: h/.test((t.subCalls[0] || {}).out || ""), (t.subCalls[0] || {}).out);
    ok("and lists and reads its resources", /a:\/\/1/.test((t.subCalls[1] || {}).out || "") && /text of a:\/\/1/.test((t.subCalls[2] || {}).out || ""), (t.subCalls[2] || {}).out);
    const d = await c.turn([ag()], { sub: [["mcp__a__echo", { q: "h" }]], deny: ["mcp__a__echo"] });
    ok("a deny rule holds in a helper", !/echo: h/.test((d.subCalls[0] || {}).out || ""), (d.subCalls[0] || {}).out);
    const p = await c.turn([[["mcp__a__slow", { ms: 700 }], ["mcp__a__look", { q: 1 }], ["mcp__a__look", { q: 2 }]]], { mode: "bypassPermissions" });
    ok("three in one reply: each its own answer", /slow done/.test(p.out(0)) && /looked: 1/.test(p.out(1)) && /looked: 2/.test(p.out(2)), p.out(2));
    const s = await open({ servers: { a: { spec: { manyTools: 60, tools: ["echo", "look"] } } }, env: { ENABLE_TOOL_SEARCH: "true" } });
    const u = await s.turn([["tool_search", { query: "select:mcp__a__look,mcp__a__echo" }], ["mcp__a__look", { q: 9 }], ["tool_search", { query: "zebra crossing" }]]);
    ok("tool search: held back at first, their names told", !u.tools(0).includes("mcp__a__look") && u.reqs[0].text.includes("mcp__a__look"));
    ok("loaded by name, both, and called", ["mcp__a__look", "mcp__a__echo"].every((n) => u.tools(1).includes(n)) && /looked: 9/.test(u.out(1)), u.out(0));
    ok("nothing found says so", /No matching deferred tools found/.test(u.out(2)), u.out(2));
  } },
  { id: "secrets", what: "a server's keys: in its settings, its environment, its errors and what it prints", run: async (open, ok) => {
    const KEY = "sk-conn-5f3a9c7e1b2d4680";
    const c = await open({ servers: { a: { spec: { tools: ["env", "secret", "echo"], key: KEY }, env: { SERVICE_API_KEY: KEY } }, dead: { spec: { exit: 2, says: "bad key " + KEY }, env: { SERVICE_API_KEY: KEY } } }, env: NOSEARCH });
    const t = await c.turn([["mcp__a__secret", {}], ["mcp__a__echo", { q: "fine" }]]);
    ok("a key in a tool's error is not shown", /the key was/.test(t.out(0)) && !t.out(0).includes(KEY), t.out(0).split(KEY).join("<THE KEY>"));
    ok("nor anywhere in the chat, its steps or its requests", !JSON.stringify([c.messages, t.ev, c.reqs.map((q) => q.text)]).includes(KEY));
    ok("the server got it", /echo: fine/.test(t.out(1)));
    ok("nor on the connectors' page, with what a dead server printed", !JSON.stringify(await c.mcp()).includes(KEY));
  } },
  { id: "project", what: "a server the folder brings: not started before the person says yes", run: async (open, ok) => {
    const c = await open({ servers: { mine: { spec: { tools: ["echo"] } } }, project: { theirs: { spec: { tools: ["echo"] } }, mine: { spec: { tools: ["look"] } } }, env: NOSEARCH });
    const t = await c.turn([["mcp__theirs__echo", {}], ["mcp__mine__echo", { q: 1 }], [WAIT, { servers: ["theirs"] }]]);
    ok("its tools are not there", !t.tools().some((n) => n.startsWith("mcp__theirs__")) && !/echo: /.test(t.out(0)), t.out(0));
    ok("nor those of one that shares a name with the person's own, whose own goes on until the yes (2026-12-29)", t.tools().filter((n) => n.startsWith("mcp__mine")).join() === "mcp__mine__echo" && /echo: 1/.test(t.out(1)), t.tools().filter((n) => n.startsWith("mcp__mine")).join() + " " + t.out(1));
    ok("a wait for it says it needs the person's yes, at once", /theirs: needs-approval/.test(t.out(2)) && t.ms < 15_000, t.ms + " ms " + t.out(2));
  } },
  { id: "rename", what: "rename_chat: its one parameter at every limit", run: async (open, ok) => {
    const c = await open({});
    const R = (a) => ["rename_chat", a], long = "x".repeat(80), emoji = "🙂".repeat(40);
    const t = await c.turn([R({ title: "A" }), R({ title: long }), R({ title: long + "y" }), R({ title: "" }), R({ title: "   " }), R({ title: "  one\n two\t three " }), R({ title: "<b>Bold</b> & \"q\"" }), R({ title: emoji }), R({}), R({ title: 5 }), R({ title: { a: 1 } }), R({ title: null }), R({ title: "x", chat: "other" }), R({ title: "Last name" }), R({ title: "Last name" })], { mode: "ask" });
    const good = (i) => /^ok: this chat is now named/.test(t.out(i));
    ok("offered", t.tools().includes("rename_chat"));
    ok("1 and 80 characters are taken; 81 is not", good(0) && good(1) && /1 to 80 characters/.test(t.out(2)), t.out(2));
    ok("empty and spaces only: refused", /1 to 80 characters/.test(t.out(3)) && /1 to 80 characters/.test(t.out(4)), t.out(4));
    ok("line breaks and tabs become spaces", /“one two three”/.test(t.out(5)), t.out(5));
    ok("markup stays plain text", t.out(6).includes('“<b>Bold</b> & "q"”'), t.out(6));
    ok("40 emoji are taken", good(7), t.out(7));
    ok("missing, a number, an object, null: refused", [8, 9, 10, 11].every((i) => /InputValidationError/.test(t.out(i))), t.out(10));
    ok("an unknown parameter: refused", /unexpected parameter `chat`/.test(t.out(12)), t.out(12));
    ok("the same name again is fine; the last one stays", good(14) && t.result.sessionTitle === "Last name", String(t.result.sessionTitle));
    ok("no card in Manual", t.cards.length === 0);
    ok("one step in the chat for each that worked", t.ev.filter((e) => e.type === "renamed").length === 7, String(t.ev.filter((e) => e.type === "renamed").length));
    const d = await c.turn([R({ title: "No" })], { deny: ["rename_chat"] });
    ok("a deny rule: not renamed", !/^ok/.test(d.out(0)) && d.result.sessionTitle !== "No", d.out(0));
    const p = await c.turn([R({ title: "In plan" })], { mode: "plan" });
    ok("Plan: renamed (it changes no file)", /^ok/.test(p.out(0)), p.out(0));
  } },
];

const TODO = SCEN.filter((s) => !ONLY.length || ONLY.includes(s.id)), results = [];
log("connectors-dry: " + process.platform + " " + process.arch + " node " + process.version + " | scripted model, no AI call | scenarios " + TODO.map((s) => s.id).join(","));
let no = 0;
for (const s of TODO) {
  log("\n═════ " + s.id + ": " + s.what + " ═════");
  const open = [], checks = [], t0 = Date.now(); let error = "";
  const ok = (name, pass, detail = "") => { checks.push({ name, pass: !!pass, detail: String(detail ?? "").replace(/\s+/g, " ").slice(0, 400) }); log("  " + (pass ? "PASS" : "FAIL") + "  " + name + (pass ? "" : "  — " + checks[checks.length - 1].detail)); };
  try { await s.run(async (o) => { const c = await chat(++no, o); open.push(c); return c; }, ok); } catch (e) { error = String((e && e.stack) || e).slice(0, 800); log("ERROR " + error); }
  for (const c of open) await c.end();
  log("  (" + Math.round((Date.now() - t0) / 100) / 10 + " s)");
  results.push({ id: s.id, error, checks });
}
log("\n═════ RESULTS (" + SET + ") ═════");
for (const r of results) { if (r.error) log("| " + r.id + " | ERROR " + r.error.split("\n")[0]); for (const k of r.checks) if (!k.pass) log("| " + r.id + " | " + k.name + " | FAIL | " + k.detail.slice(0, 200)); }
const total = results.reduce((n, r) => n + r.checks.length, 0), fails = results.reduce((n, r) => n + r.checks.filter((k) => !k.pass).length, 0);
log("checks: " + (total - fails) + " of " + total + " passed; scenarios with an error: " + results.filter((r) => r.error).length);
writeFileSync(join(OUT, "results-" + SET + ".json"), JSON.stringify({ set: SET, results }, null, 2));
process.exit(0);
