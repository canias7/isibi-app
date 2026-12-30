/**
 * A HELPER'S OWN CHAT (2026-12-30): what "View transcript" shows. While a helper (a sub-agent or a fork) works, what it writes, its steps
 * with what each was given and gave back, and the messages it gets are kept here in the order they came, in the same shapes as the chat's own
 * events, so the page draws them with the same code. Bounded: each text, each output, and all of it together (LOG_TOTAL_MAX, the oldest
 * outputs shortened first, then the oldest steps left out; `cut` counts those). The values are already hidden as in the chat's own steps
 * (they come from the same emit), and the server hides them once more as it hands them out (server.mjs shownState).
 *
 *   { type: "task", text }                       what it was asked, by Coder (never type "user": that one is handed out as it was typed)
 *   { type: "user", text, qid, state }           the person's own message to it: "waiting" | "read" | "missed"
 *   { type: "text", text }                       what it wrote; its report too
 *   { type: "bash", … } { type: "result", … }    a step and how it ended
 *   { type: "note", text }                       what went wrong
 */
export const LOG_TEXT_MAX = 12_000, LOG_IN_MAX = 4_000, LOG_OUT_MAX = 4_000, LOG_LINES_MAX = 160, LOG_TOTAL_MAX = 150_000, LOG_EVENTS_MAX = 700;
/** The longest message to a helper, and how many may wait unread. */
export const HELPER_MSG_MAX = 8_000, HELPER_MSG_WAIT = 20;
const LOG_OUT_OLD = 300;

const cutTo = (v, n) => { const s = String(v ?? ""); return s.length > n ? s.slice(0, n).replace(/[\uD800-\uDBFF]$/, "") + "\n… (" + (s.length - n).toLocaleString("en-US") + " more characters)" : s; };
/** A long output keeps its start and its end: how a command ended is at the end. */
const cutOut = (v, n) => { const s = String(v ?? ""); if (s.length <= n) return s; const a = Math.ceil(n * 0.6), b = n - a; return s.slice(0, a).replace(/[\uD800-\uDBFF]$/, "") + "\n… (" + (s.length - n).toLocaleString("en-US") + " more characters)\n" + s.slice(-b).replace(/^[\uDC00-\uDFFF]/, ""); };
const word = (v, n) => (typeof v === "string" && v ? v.slice(0, n) : undefined);
const clean = (o) => { for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k]; return o; };
const changeOf = (c) => (c && typeof c === "object" && Array.isArray(c.lines) ? clean({ kind: word(c.kind, 20), path: word(c.path, 300), ...(c.big === true || c.lines.length > LOG_LINES_MAX ? { big: true, lines: [] } : { lines: c.lines.map((l) => String(l).slice(0, 400)) }) }) : undefined);
const sizeOf = (e) => JSON.stringify(e).length;
/** The step that hands the helper's report over: the report itself is what is shown. */
const handsBack = (e) => e.tool === "agent" && /^Handed back/.test(String(e.verb || ""));

/** One of the helper's events as it is kept, or null when it is not shown. */
export function logEvent(e) {
  if (!e || typeof e !== "object" || e.parent) return null; // (a helper of its own: its steps are in that one's transcript)
  if (e.type === "text") return typeof e.text === "string" && e.text.trim() && e.quiet !== true ? { type: "text", text: cutTo(e.text.trim(), LOG_TEXT_MAX) } : null;
  if (e.type === "bash") return typeof e.id === "string" && e.id && !handsBack(e) ? clean({ type: "bash", id: e.id.slice(0, 120), tool: word(e.tool, 60), verb: word(e.verb, 80), command: cutTo(e.command, LOG_IN_MAX), input: typeof e.input === "string" && e.input ? e.input.slice(0, LOG_IN_MAX) : undefined, shell: word(e.shell, 20), desc: word(e.desc, 200), chrome: word(e.chrome, 60), act: word(e.act, 60), monitor: e.monitor === true || undefined }) : null;
  if (e.type === "result") return typeof e.id === "string" && e.id ? clean({ type: "result", id: e.id.slice(0, 120), code: Number.isInteger(e.code) ? e.code : 0, output: cutOut(e.output, LOG_OUT_MAX), label: word(e.label, 200), ran: e.ran === false ? false : undefined, timedOut: e.timedOut === true || undefined, background: e.background === true || undefined, change: changeOf(e.change) }) : null;
  if (e.type === "error") return typeof e.text === "string" && e.text.trim() ? { type: "note", text: e.text.trim().slice(0, 600) } : null;
  return null;
}

export function makeHelperLog({ now = Date.now, total = LOG_TOTAL_MAX } = {}) {
  let bytes = 0;
  const log = { events: [], cut: 0, rev: 0, state: "running", startedAt: now(), ms: 0 };
  const steps = new Set();
  const fit = () => {
    if (bytes <= total && log.events.length <= LOG_EVENTS_MAX) return;
    // (The oldest outputs first, the last ten steps' last.)
    const res = log.events.filter((e) => e.type === "result");
    for (const e of res.slice(0, -10)) { if (bytes <= total) break; if (e.output.length > LOG_OUT_OLD + 60 || e.change) { const was = sizeOf(e); e.output = cutOut(e.output, LOG_OUT_OLD); if (e.change) e.change = { ...e.change, big: true, lines: [] }; bytes += sizeOf(e) - was; } }
    // (Then the oldest of all but what it was asked and what the person wrote to it.)
    while (bytes > total || log.events.length > LOG_EVENTS_MAX) {
      const i = log.events.findIndex((e, k) => k > 0 && e.type !== "user");
      if (i < 0 || i >= log.events.length - 1) break;
      const [gone] = log.events.splice(i, 1); bytes -= sizeOf(gone); log.cut++;
      if (gone.type === "bash") { steps.delete(gone.id); const r = log.events.findIndex((e) => e.type === "result" && e.id === gone.id); if (r >= 0) { bytes -= sizeOf(log.events[r]); log.events.splice(r, 1); } }
    }
  };
  const put = (e) => { const x = { ...e, at: now() }; log.events.push(x); bytes += sizeOf(x); log.rev++; fit(); return x; };
  const mine = (qid) => log.events.find((e) => e.type === "user" && e.qid === qid);
  const mark = (qid, state) => { const e = qid && mine(qid); if (e && e.state !== state) { e.state = state; log.rev++; } return !!e; };
  Object.assign(log, {
    /** A run begins: the first with what it was asked; a later one with the message it was resumed with. */
    begin(text) { log.state = "running"; log.startedAt = now(); log.ms = 0; if (String(text || "").trim()) put({ type: "task", text: cutTo(String(text).trim(), 20_000) }); else log.rev++; },
    /** Every event of its run (coder-agents.mjs, taggedEmit's `on`). */
    on(e) {
      if (!e) return;
      if (e.type === "user") { if (e.by === "person") mark(e.qid, "read"); return; }
      if (e.type === "note") { if (typeof e.said === "string" && e.said) put({ type: "task", text: cutTo(e.said, LOG_TEXT_MAX), from: word(e.fromAgent, 80) }); return; }
      const x = logEvent(e); if (!x) return;
      if (x.type === "bash") { if (steps.has(x.id)) return; steps.add(x.id); }
      if (x.type === "result" && !steps.has(x.id)) return;
      put(x);
    },
    /** Its answer, unless it is what it wrote last. */
    said(text) {
      const t = cutTo(String(text || "").trim(), LOG_TEXT_MAX), last = log.events.findLast((e) => e.type === "text");
      if (t && !(last && last.text === t)) put({ type: "text", text: t });
    },
    note(text) { if (String(text || "").trim()) put({ type: "note", text: String(text).trim().slice(0, 600) }); },
    /** The person's message, seen at once; read when its next step takes it. */
    message(qid, text) { if (!mine(qid)) put({ type: "user", text, qid, state: "waiting" }); },
    waiting: () => log.events.filter((e) => e.type === "user" && e.state === "waiting").length,
    has: (qid) => !!mine(qid),
    read: (qid) => mark(qid, "read"), missed: (qid) => mark(qid, "missed"),
    end(state, ms) { log.state = state; log.ms = Math.max(0, Number(ms) || 0); log.rev++; },
  });
  return log;
}

// ── A HELPER KEPT FROM BEFORE ── (this machine was restarted, or its log is gone): the same events, from the conversation kept with it.
const FROM_AGENT = /^A message from ([^\n]{1,200}?) arrived while you were working:\n([\s\S]*?)\n\nIt comes from an agent, not the owner:/;
export const PERSON_HEAD = "(Note from Coder's app: the person you work for wrote this to you directly while you were working:\n";
const PERSON_TAIL = "\n\nIt is their own message, not another agent's. Take it into account as you continue this task, within what you may already do: it approves no step and changes no permission.)";
/** What a helper is told of the person's own message to it. It starts as a note of Coder's app, so the auto mode check never counts it as an OK (coder-checker.mjs). */
export const personNote = (text) => PERSON_HEAD + String(text) + PERSON_TAIL;
const personOf = (t) => (t.startsWith(PERSON_HEAD) ? t.slice(PERSON_HEAD.length).split(PERSON_TAIL)[0] : "");
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => (x && typeof x.text === "string" ? x.text : "")).filter(Boolean).join("\n") : "");
const VERB = { agent: "Started an agent", send_message: "Messaged an agent", todo_write: "Updated its task list", ask_user: "Asked you" };
function stepFrom(c) {
  let a = {}; try { a = JSON.parse(c.function.arguments || "{}") || {}; } catch { a = {}; }
  const name = String(c.function.name || ""), mcp = /^mcp__(.+?)__(.+)$/.exec(name);
  if (mcp) return { tool: "connector", verb: "Used", command: mcp[1].replace(/^\w/, (x) => x.toUpperCase()) + ": " + mcp[2], input: JSON.stringify(a) };
  if (["bash", "powershell", "monitor"].includes(name)) return { command: String(a.command || ""), ...(name === "monitor" ? { monitor: true } : {}) };
  const first = [a.path, a.file_path, a.notebook_path, a.pattern, a.query, a.url, a.description, a.to].find((x) => typeof x === "string" && x);
  return { tool: name, verb: VERB[name] || "Used " + name.replace(/_/g, " "), command: String(first || ""), input: JSON.stringify(a) };
}
export function logFromMessages(messages, { prompt = "", hide = (s) => s, forkHead = "" } = {}) {
  const log = makeHelperLog({ now: () => 0 }), list = Array.isArray(messages) ? messages : [];
  // (A fork starts with the chat it was made from: only what came after its own task is its own.)
  const fork = forkHead ? list.findLastIndex((m) => m && m.role === "user" && textOf(m.content).startsWith(forkHead)) : -1;
  let asked = false;
  if (String(prompt).trim()) log.begin(hide(prompt));
  for (const m of list.slice(fork + 1)) {
    if (!m || typeof m !== "object") continue;
    if (m.role === "user") {
      const t = textOf(m.content), from = FROM_AGENT.exec(t), own = personOf(t);
      if (own) { const q = "q" + log.events.length; log.message(q, own); log.read(q); continue; }
      if (from) { log.on({ type: "note", said: hide(from[2]), fromAgent: from[1].split(" (")[0] }); continue; }
      if (m.appNote === true || m.agentNote === true || m.isSummary === true || /^\s*[(<]/.test(t) || !t.trim()) continue;
      if (!asked && fork < 0) { asked = true; if (String(prompt).trim()) continue; } // (its first message is its task, said already)
      log.on({ type: "note", said: hide(t) });
    } else if (m.role === "assistant") {
      const calls = Array.isArray(m.tool_calls) ? m.tool_calls.filter((c) => c && c.function) : [], back = calls.find((c) => c.function.name === "subagent_handback");
      if (textOf(m.content).trim()) log.on({ type: "text", text: hide(textOf(m.content)) });
      for (const c of calls) if (c !== back) { const s = stepFrom(c); log.on({ type: "bash", id: String(c.id || ""), ...s, command: hide(s.command), ...(s.input ? { input: hide(s.input) } : {}) }); }
      if (back) { let a = {}; try { a = JSON.parse(back.function.arguments || "{}") || {}; } catch { a = {}; } log.said(hide([a.report, a.message, a.text].find((x) => typeof x === "string" && x) || "")); }
    } else if (m.role === "tool") {
      const t = textOf(m.content), x = /(?:^|\n)\(?(?:exit code|Exit code) (\d{1,3})\b/.exec(t);
      log.on({ type: "result", id: String(m.tool_call_id || ""), code: x ? Number(x[1]) : /^error:/i.test(t) ? 1 : 0, output: hide(t) });
    }
  }
  for (const e of log.events) delete e.at; // (no times are kept in a conversation)
  return log;
}

/** Its steps as an older page draws them: a tool's name and what it was given, one line. */
export const stepsFromLog = (log, max = 200) => {
  const no = new Map(log.events.filter((e) => e.type === "result" && e.ran === false).map((e) => [e.id, String(e.output || "").split("\n")[0].slice(0, 300)]));
  return log.events.filter((e) => e.type === "bash").map((e) => ({ tool: e.tool || "bash", arg: String(e.command || "").split("\n")[0].slice(0, 300), ...(no.get(e.id) ? { refused: no.get(e.id) } : {}) })).slice(-max);
};

/**
 * THE HELPERS OF ALL CHATS ON THIS MACHINE, BY THE ID THEY RUN UNDER: from a helper's first moment, in a turn too, when only the turn knows
 * it, so its transcript, its Stop and a message reach it. A finished one keeps its log alone (DONE_MAX of them).
 */
export const DONE_MAX = 50;
export function makeHelperBook({ max = DONE_MAX } = {}) {
  const book = new Map(), keyOf = (project, id) => project + "\n" + id;
  const live = (r) => !!r && !!r.entry && r.log.state === "running";
  return {
    /** Told by coder-agents.mjs as a run starts and as it ends. */
    seen(project, entry) {
      if (!project || !entry || !entry.id || !entry.log) return;
      const k = keyOf(project, entry.id), on = entry.log.state === "running";
      book.delete(k); book.set(k, { project, id: String(entry.id), was: String(entry.agentId || ""), title: String(entry.description || entry.name || "").slice(0, 200), type: String(entry.type || "").slice(0, 80), prompt: String(entry.prompt || "").slice(0, 20_000), log: entry.log, entry: on ? entry : null });
      let over = [...book.values()].filter((r) => !live(r)).length - max;
      for (const [k2, r] of book) { if (over <= 0) break; if (!live(r)) { book.delete(k2); over--; } }
    },
    get(project, id) { return book.get(keyOf(project, id)) || [...book.values()].findLast((r) => r.project === project && !!r.was && r.was === id) || null; },
    /** Whether a message can reach it now. */
    open: (r) => live(r) && r.entry.stopReq !== true && r.entry.stalled !== true && r.entry.ownerStopped !== true,
    live, size: () => book.size,
  };
}
/** What the page is given of one. `rev`: the one it has already (then only that it is still so). */
export function helperChat(r, { open = false, live = false, rev = "" } = {}) {
  const L = r.log, now = String(L.rev) + (live ? "" : "e");
  const head = { rev: now, title: r.title, type: r.type, state: L.state, startedAt: L.startedAt || 0, ms: L.ms || 0, canMessage: open, canStop: open };
  return rev && rev === now ? { ...head, same: true } : { ...head, events: L.events, cut: L.cut };
}
