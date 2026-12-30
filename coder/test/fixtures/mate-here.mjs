// A Mate's (or, with gloopy: null, Coder's) turn on the real local runner, with a scripted model, for the ask cards' tests: real files and
// real commands in a made-up home folder, no network and no AI. `answers(card, r)` gives each card's answer; `r` is the runner.
import { mkdtempSync, mkdirSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../../container/coder-local.mjs";

export const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
export const call = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

export function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "ask-here-"))), home = join(top, "home"), dir = join(home, "Documents", "Work");
  mkdirSync(dir, { recursive: true }); mkdirSync(join(home, ".ssh"), { recursive: true });
  return { top, home, dir, done: () => rmSync(top, { recursive: true, force: true }) };
}
export async function turnHere(c, steps, { mate = true, permissions = {}, rules = { allow: [], ask: [], deny: [] }, mode = "default", answers = () => ({ choice: "yes" }), verdict = '{"decision":"allow"}', body = {}, runner = {} } = {}) {
  const cards = [], sent = []; let i = 0;
  const send = async (req) => {
    const all = JSON.stringify(req.messages || []);
    if (/safety checker of Coder's auto mode/.test(all)) return typeof verdict === "function" ? verdict() : say(verdict);
    if (!(req.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}');
    sent.push(req); const s = steps[Math.min(i++, steps.length - 1)]; return typeof s === "function" ? s() : s;
  };
  const r = await RUN.makeLocalRunner({ folder: c.dir, home: c.home, send, login: {}, env: { PATH: process.env.PATH, HOME: c.home, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux", ...(mate ? { gloopy: { dirs: [], guard: [] }, gloopyAllow: () => {} } : {}), ...runner });
  const project = mate ? "gloopy-here1" : "askhere1";
  try {
    const t = await r.call("POST", "/turn", { project, text: "do it", messages: [], mode, ...(mate ? { gloopy: { permissions } } : {}), ownerZone: "UTC", rules, checker: true, ...body });
    if (t.status !== 200) throw new Error(JSON.stringify(t.body));
    const seen = new Set(); let st = null;
    for (let k = 0; k < 900; k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      for (const e of st.events || []) if (e.type === "permission" && !seen.has(e.pid)) { seen.add(e.pid); cards.push(e); const a = await answers(e, { r, project, n: cards.length }); if (a) await r.call("POST", "/answer", { project, pid: e.pid, ...a }); }
      if (st.result) break;
      await sleep(15);
    }
    const last = sent[sent.length - 1].messages;
    return { cards, events: st.events, result: st.result, tools: last.filter((m) => m.role === "tool").map((m) => String(m.content)) };
  } finally { await r.close(); }
}
