// THE REAL LOCAL RUNNER with a scripted model, in a temp folder: used by the hunt-9-*.test.mjs files. No AI call.
import { mkdtempSync, mkdirSync, writeFileSync, realpathSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
const RUN = await import("../container/coder-local.mjs");
const { startingChoices } = await import("../container/coder-toolchoices.mjs");
export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const say = (content, more = {}) => ({ message: { role: "assistant", content, ...more }, usage: { in: 10, out: 5 } });
let n = 0;
export const call = (...list) => ({ message: { role: "assistant", content: "", tool_calls: list.map(([name, args, id]) => ({ id: id || "c" + ++n, type: "function", function: { name, arguments: typeof args === "string" ? args : JSON.stringify(args) } })) }, usage: { in: 10, out: 5 } });
export const isSub = (req) => JSON.stringify((req.messages || []).filter((m) => m.role === "system")).includes("You are an agent for Coder");
export function computer(files = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "hunt9-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj, { recursive: true });
  for (const [f, t] of Object.entries(files)) { const p = f.startsWith("~/") ? join(home, f.slice(2)) : join(proj, f); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, t); }
  return { top, home, proj };
}
export async function chat({ files = {}, model, env = {}, project = "local-h9a" } = {}) {
  const c = computer(files);
  const e = {}; for (const [k, v] of Object.entries(process.env)) if (!/TOKEN|SECRET|PASSWORD|_KEY$/i.test(k)) e[k] = v;
  Object.assign(e, { HOME: c.home, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, env);
  const reqs = [];
  const send = async (req, opts) => { reqs.push(req); if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) return say('{"decision":"allow"}'); return model(req, { reqs, opts, sub: isSub(req) }); };
  const r = await RUN.makeLocalRunner({ folder: c.proj, home: c.home, send, env: e, platform: process.platform });
  let messages = [];
  const o = { c, r, reqs, project,
    post: (p, b = {}) => r.call("POST", p, { project, ...b }).then((x) => x.body),
    state: () => r.call("GET", "/state?project=" + project + "&since=0").then((x) => x.body),
    async start(text, more = {}) { const res = await r.call("POST", "/turn", { project, text, messages, mode: "auto", allowBypass: true, effort: "low", rules: { allow: [], deny: [], toolsPage: startingChoices(), trust: true }, ...more }); if (res.status !== 200) throw new Error("refused " + JSON.stringify(res.body)); return res.body; },
    async wait(onCard = null, ms = 60000) { const t0 = Date.now(), seen = new Set(); let st; while (Date.now() - t0 < ms) { st = await o.state(); if (st.result) break; const pid = st.asking ? st.asking.pid || st.asking : ""; if (pid && onCard && !seen.has(pid)) { seen.add(pid); const card = st.events.find((x) => x.pid === pid); await o.post("/answer", { pid, ...(await onCard(card, st)) }); } await sleep(60); } if (st && st.result && st.result.messages) messages = st.result.messages; o.st = st; return st; },
    async turn(text, more, onCard) { await o.start(text, more); return o.wait(onCard); },
    get messages() { return messages; }, set messages(m) { messages = m; },
    async end() { try { r.endCommands(); await r.close(); } catch {} await sleep(100); rmSync(c.top, { recursive: true, force: true }); } };
  return o;
}
export const evs = (st, skip = /^(usage|ctx|context|timing|draft)$/) => (st.events || []).filter((e) => !skip.test(e.type)).map((e) => { const { at, ...x } = e; return JSON.stringify(x).slice(0, 400); }).join("\n");
