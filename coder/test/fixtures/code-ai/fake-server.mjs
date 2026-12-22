// A SMALL LANGUAGE SERVER FOR THE TESTS (test/code-ai-live.mjs): it reads the project's *.fk files for `fn NAME`, `class NAME` and
// `impl NAME` lines and answers every request the lsp tool makes; each line with BAD is reported as a problem. FAKE_MODE gives it
// one bad habit (crash, hang, noise on stdout, …). It writes what it was sent to FAKE_LOG, so a test can see it start and end.
import { readdirSync, readFileSync, statSync, appendFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
const MODE = process.env.FAKE_MODE || "";
const LOG = process.env.FAKE_LOG || "";
const note = (s) => { if (LOG) { try { appendFileSync(LOG, s + "\n"); } catch { /* gone */ } } };
note("start " + MODE + " " + process.pid);
if (MODE === "noisy") process.stdout.write("Fake server 1.0 is starting up\r\n\r\n");
let buf = Buffer.alloc(0), root = process.cwd(), modified = 0;
const docs = new Map();
const send = (m) => { const b = Buffer.from(JSON.stringify({ jsonrpc: "2.0", ...m })); process.stdout.write("Content-Length: " + b.length + "\r\n\r\n"); process.stdout.write(b); };
const ok = (id, result) => send({ id, result });
const enc = (u) => (process.env.FAKE_ENC === "1" ? u.replace(/^file:\/\/\/([A-Za-z]):/, (a, d) => "file:///" + d.toLowerCase() + "%3A") : u);
const files = (d, out = []) => { let xs = []; try { xs = readdirSync(d); } catch { return out; } for (const n of xs) { if (n === ".git") continue; const f = join(d, n); let st; try { st = statSync(f); } catch { continue; } if (st.isDirectory()) files(f, out); else if (/\.fk$/.test(n)) out.push(f); } return out; };
const textOf = (f) => { const d = [...docs].find(([u]) => { try { return fileURLToPath(u) === f; } catch { return false; } }); return d ? d[1] : readFileSync(f, "utf8"); };
const linesOf = (t) => t.split(/\r?\n/);
const rng = (l, a, b) => ({ start: { line: l, character: a }, end: { line: l, character: b } });
/** Every `<word> NAME` line: { name, uri, sel (the name), range (from an annotation line above it), kind, inside }. */
function decls(word) {
  const out = [];
  for (const f of files(root)) {
    const L = linesOf(textOf(f)); let cls = "";
    L.forEach((l, i) => {
      const c = /^class (\w+)/.exec(l); if (c) cls = c[1]; else if (/^\S/.test(l) && !/^@/.test(l)) cls = "";
      const m = new RegExp("^(\\s*)" + word + " (\\w+)").exec(l);
      if (!m) return;
      const at = m[1].length + word.length + 1, noted = i > 0 && /^\s*@/.test(L[i - 1]);
      out.push({ name: m[2], uri: enc(pathToFileURL(f).href), sel: rng(i, at, at + m[2].length), range: { start: { line: noted ? i - 1 : i, character: 0 }, end: { line: i, character: l.length } }, kind: word === "class" ? 5 : 12, inside: m[1] ? cls : "" });
    });
  }
  return out;
}
function uses(name) {
  const out = [];
  for (const f of files(root)) linesOf(textOf(f)).forEach((l, i) => { for (const m of l.matchAll(new RegExp("\\b" + name + "\\b", "g"))) out.push({ uri: enc(pathToFileURL(f).href), range: rng(i, m.index, m.index + name.length), decl: /^\s*(fn|class|impl) $/.test(l.slice(0, m.index)) }); });
  return out;
}
function wordAt(p) {
  const l = linesOf(docs.get(p.textDocument.uri) ?? readFileSync(fileURLToPath(p.textDocument.uri), "utf8"))[p.position.line];
  if (l === undefined) return "";
  for (const m of l.matchAll(/\w+/g)) if (p.position.character >= m.index && p.position.character < m.index + m[0].length) return ["fn", "class", "impl"].includes(m[0]) ? "" : m[0];
  return "";
}
const item = (d) => ({ name: d.name, kind: d.kind, uri: d.uri, range: d.range, selectionRange: d.sel, detail: "fake" });
const diag = (uri, text) => send({ method: "textDocument/publishDiagnostics", params: { uri, diagnostics: linesOf(text).flatMap((l, i) => (l.includes("BAD") ? [{ range: rng(i, l.indexOf("BAD"), l.indexOf("BAD") + 3), severity: 1, message: "bad: " + l.trim().slice(0, 200), source: "Fake", code: "F1" }] : l.includes("WARN") ? [{ range: rng(i, 0, 4), severity: 2, message: "warn: " + l.trim(), source: "Fake" }] : [])) } });
function habit(m) {
  if (MODE === "crash") { process.exit(3); }
  if (MODE === "once" && !existsSync(process.env.FAKE_FLAG)) { writeFileSync(process.env.FAKE_FLAG, "1"); process.exit(3); }
  if (MODE === "hang") return true;
  if (MODE === "modified" && modified++ < 2) { send({ id: m.id, error: { code: -32801, message: "content modified" } }); return true; }
  if (MODE === "error") { send({ id: m.id, error: { code: -32603, message: "the fake server cannot do that" } }); return true; }
  if (MODE === "big") { ok(m.id, { contents: "B".repeat(150000) }); return true; }
  return false;
}
process.stdin.on("end", () => { note("stdin end " + process.pid); process.exit(0); });
process.stdin.on("data", (d) => {
  buf = Buffer.concat([buf, d]);
  for (;;) {
    const h = buf.indexOf("\r\n\r\n"); if (h < 0) return;
    const n = Number(/Content-Length: (\d+)/i.exec(buf.slice(0, h).toString())[1]);
    if (buf.length < h + 4 + n) return;
    const m = JSON.parse(buf.slice(h + 4, h + 4 + n).toString()); buf = buf.slice(h + 4 + n);
    note((m.method || "answer") + (m.params && m.params.query !== undefined ? " query=" + m.params.query : ""));
    const p = m.params || {};
    if (m.method === "initialize") {
      if (MODE === "silent") continue;
      if (MODE === "bye") process.exit(0);
      if (MODE === "die") process.exit(4);
      if (p.rootUri) root = fileURLToPath(p.rootUri);
      const answer = () => ok(m.id, { capabilities: { textDocumentSync: 1, hoverProvider: true } });
      if (MODE === "slow") setTimeout(answer, 2500); else answer();
    } else if (m.method === "textDocument/didOpen") { docs.set(p.textDocument.uri, p.textDocument.text); note("lang " + p.textDocument.languageId); diag(p.textDocument.uri, p.textDocument.text); }
    else if (m.method === "textDocument/didChange") { docs.set(p.textDocument.uri, p.contentChanges[0].text); diag(p.textDocument.uri, p.contentChanges[0].text); }
    else if (m.method === "shutdown") ok(m.id, null);
    else if (m.method === "exit") process.exit(0);
    else if (m.id !== undefined && m.method) {
      if (habit(m)) continue;
      const w = p.textDocument && p.position ? wordAt(p) : "";
      const loc = (x) => ({ uri: x.uri, range: x.sel || x.range });
      if (m.method === "textDocument/hover") ok(m.id, w ? { contents: { kind: "markdown", value: "```fake\nfn " + w + "\n```" }, range: rng(p.position.line, p.position.character, p.position.character + 1) } : null);
      else if (m.method === "textDocument/definition") ok(m.id, w ? [...decls("fn"), ...decls("class")].filter((x) => x.name === w).map(loc) : null);
      else if (m.method === "textDocument/implementation") ok(m.id, w ? decls("impl").filter((x) => x.name === w).map(loc) : null);
      else if (m.method === "textDocument/references") ok(m.id, w ? uses(w).map(loc) : null);
      else if (m.method === "textDocument/documentSymbol") {
        const here = (x) => { try { return fileURLToPath(x.uri) === fileURLToPath(p.textDocument.uri); } catch { return false; } };
        const fns = decls("fn").filter(here);
        ok(m.id, [...decls("class").filter(here).map((c) => ({ name: c.name, kind: 5, range: c.range, selectionRange: c.sel, children: fns.filter((f) => f.inside === c.name).map((f) => ({ name: f.name, kind: 6, range: f.range, selectionRange: f.sel })) })), ...fns.filter((f) => !f.inside).map((f) => ({ name: f.name, kind: 12, range: f.range, selectionRange: f.sel }))]);
      } else if (m.method === "workspace/symbol") ok(m.id, p.query ? [...decls("fn"), ...decls("class")].filter((x) => x.name.toLowerCase().includes(p.query.toLowerCase())).map((x) => ({ name: x.name, kind: x.kind, location: { uri: x.uri, range: x.sel }, ...(x.inside ? { containerName: x.inside } : {}) })) : []);
      else if (m.method === "textDocument/prepareCallHierarchy") ok(m.id, w ? decls("fn").filter((x) => x.name === w).slice(0, 1).map(item) : null);
      else if (m.method === "callHierarchy/incomingCalls") { const fns = decls("fn"); ok(m.id, uses(p.item.name).filter((u) => !u.decl).map((u) => { const f = fns.filter((x) => x.uri === u.uri && x.sel.start.line <= u.range.start.line).pop(); return f ? { from: item(f), fromRanges: [u.range] } : null; }).filter(Boolean)); }
      else if (m.method === "callHierarchy/outgoingCalls") { const fns = decls("fn"); const me = fns.find((x) => x.name === p.item.name); const next = fns.filter((x) => x.uri === me.uri && x.sel.start.line > me.sel.start.line)[0]; ok(m.id, fns.filter((f) => f.name !== me.name).flatMap((f) => { const us = uses(f.name).filter((u) => !u.decl && u.uri === me.uri && u.range.start.line >= me.sel.start.line && (!next || u.range.start.line < next.range.start.line)); return us.length ? [{ to: item(f), fromRanges: us.map((u) => u.range) }] : []; })); }
      else ok(m.id, null);
    }
  }
});
