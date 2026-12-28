// A MATE ON THE PERSON'S OWN COMPUTER, for the tests of what always asks (2026-12-27): the real local runner with a scripted model, real
// files and commands in a made-up home (gloopy-local-1224's). It is not in the temporary folder: a file there may go without asking.
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { join } from "node:path";
import * as RUN from "../../container/coder-local.mjs";

export const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
export const call = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

export function computer() {
  const top = realpathSync(mkdtempSync("/var/tmp/mate-here-")), home = join(top, "home"), dir = join(home, "Documents", "Mate");
  for (const d of [dir, join(home, "Documents", "Taxes"), join(home, ".ssh"), join(home, ".config", "google-chrome", "Default"), join(home, "app-data")]) mkdirSync(d, { recursive: true });
  writeFileSync(join(home, ".ssh", "id_ed25519"), "KEY-MATERIAL\n");
  writeFileSync(join(home, ".config", "google-chrome", "Default", "Login Data"), "SAVED-PASSWORDS\n");
  writeFileSync(join(home, "app-data", "signin.json"), "APP-SIGN-IN\n");
  writeFileSync(join(home, "Documents", "Taxes", "2025.txt"), "total 41\n");
  return { top, home, dir, taxes: join(home, "Documents", "Taxes"), done: () => rmSync(top, { recursive: true, force: true }) };
}
/** One turn: `steps` the model's answers; `answers(card)` the person's; `check` the site or command check's verdict. */
export async function run(c, steps, { mode = "auto", answers = () => ({ choice: "yes" }), verdict = '{"decision":"allow"}', gloopyCheck = '{"decision":"allow","kind":"none","why":""}', gloopy = {}, dirs = [], browser = null, body = {}, sched = null, coder = null, conn = null } = {}) {
  const sent = [], cards = [], allowed = [], checks = [];
  let i = 0;
  const send = async (req) => {
    const all = JSON.stringify(req.messages || []);
    if (/safety checker of Coder's auto mode/.test(all)) { checks.push(all); return say(verdict); }
    if (!(req.tools || []).length) { checks.push(all); return say(typeof gloopyCheck === "function" ? gloopyCheck(all) : gloopyCheck); }
    sent.push(JSON.parse(JSON.stringify(req)));
    const s = steps[Math.min(i++, steps.length - 1)]; return typeof s === "function" ? s(req) : s;
  };
  const r = await RUN.makeLocalRunner({ folder: c.dir, home: c.home, send, login: {}, env: { PATH: process.env.PATH, HOME: "/wrong", SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux", gloopy: { dirs, guard: [join(c.home, "app-data")] }, gloopyAllow: (d) => allowed.push(d), ...(browser ? { browser } : {}), ...(sched ? { peer: sched } : {}),
    ...(conn ? { chat: "gloopy-here1", model: { url: "https://gofarther.dev/api/coder/model", token: "t", proof: "p", desktop: "d", chat: "gloopy-here1" }, fetchFn: conn } : {}) });
  try {
    const project = "gloopy-here1";
    const t = await r.call("POST", "/turn", { project, text: "do it", messages: [], mode, gloopy, ownerZone: "Europe/Madrid", rules: { allow: ["Bash(*)"], trust: true }, checker: true, ...body });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    const seen = new Set();
    let st = null;
    for (let k = 0; k < 800; k++) {
      st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
      for (const e of st.events || []) if (e.type === "permission" && !seen.has(e.pid)) { seen.add(e.pid); cards.push(e); const a = await answers(e, cards.length); if (a) { const got = await r.call("POST", "/answer", { project, pid: e.pid, ...a }); assert.equal(got.status, 200, JSON.stringify(got.body)); } }
      if (coder) for (const e of st.events || []) if (e.type === "chatpeer" && !seen.has(e.sid)) { seen.add(e.sid); await r.call("POST", "/answer", { project, pid: e.sid, choice: "chatpeer", value: e.op === "line" ? { line: coder(e) } : { coder: coder(e) } }); }
      if (st.result) break;
      await sleep(20);
    }
    assert.ok(st && st.result, "the turn ended: " + JSON.stringify((st && st.events) || []).slice(-1500));
    assert.ok(sent.length, JSON.stringify([st.result.summary, st.events]).slice(0, 1500));
    const last = sent[sent.length - 1].messages;
    return { r, st, sent, cards, allowed, checks, events: st.events, tools: last.filter((m) => m.role === "tool").map((m) => String(m.content)), system: JSON.stringify(sent[0].messages), names: (sent[0].tools || []).map((x) => x.function.name) };
  } finally { await r.close(); }
}
