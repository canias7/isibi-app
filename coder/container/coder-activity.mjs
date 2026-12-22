// THE ACTIVITY LOG ON THIS COMPUTER (2026-12-19, the owner approved it; Claude Code's "Audit security events", its
// monitoring-usage docs: the `tool_decision` event with its `decision` and `source` (config, hook, user_temporary,
// user_permanent, user_reject, user_abort) and the auto mode checker's `classifier_verdict`; `permission_mode_changed` with
// `from_mode`, `to_mode` and `trigger`; `hook_execution_complete` with `num_blocking`; MCP calls as `tool_decision`s; and
// blocked calls).
//
//   - Coder's own name: ~/.coder/activity.jsonl, one JSON line per event, on the person's computer only. Coder never sends it
//     anywhere; the desktop app reads it for Settings, Activity (desktop/main.js "local:activity").
//   - A line: { at, chat, title, kind, what, decision, answer?, by, tool? }.
//       kind     command, edit (a file edit), read (a file read outside the chat's folder), web (a web fetch or search),
//                connector (a connector's tool), hook (a hook ran), mode (the chat's mode changed)
//       decision allowed, asked (with answer yes or no) or blocked
//       by       you, rule (your rules, your settings or the mode: Claude Code's "config"), checker (Auto's safety checker),
//                hook, safety (one of Coder's built-in safety rules)
//   - Never secrets: `what` goes through coder-mcperr.mjs's redact (key-shaped values, credential headers and fields, a web
//     address's login) and any values the turn knows are secret; no command output, no file contents. Each line is short.
//   - Kept small: lines older than the "Keep chats for" time (cleanupPeriodDays in ~/.coder/settings.json; 30 days when it is
//     not set) are dropped, and past ACTIVITY_MAX_BYTES the oldest lines go first.
//   - Never costs the turn: every write is in a try, and a failure is dropped.
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { redact } from "./coder-mcperr.mjs";

export const ACTIVITY_FILE = ".coder/activity.jsonl";
export const ACTIVITY_MAX_BYTES = 10_000_000;
export const ACTIVITY_DAYS = 30;
export const WHAT_MAX = 240, TITLE_MAX = 80, LINE_MAX = 800;
export const KINDS = ["command", "edit", "read", "web", "connector", "hook", "mode"];
export const DECISIONS = ["allowed", "asked", "blocked"];
export const DECIDERS = ["you", "rule", "checker", "hook", "safety"];
const DAY = 86_400_000;

/** The "Keep chats for" time in days: cleanupPeriodDays (1 to 3650) in ~/.coder/settings.json, else ACTIVITY_DAYS. */
export function activityDays(home) {
  try {
    if (!home) return ACTIVITY_DAYS;
    const f = join(String(home), ".coder", "settings.json");
    if (!existsSync(f) || statSync(f).size > 1_000_000) return ACTIVITY_DAYS;
    const j = JSON.parse(readFileSync(f, "utf8"));
    return j && Number.isInteger(j.cleanupPeriodDays) && j.cleanupPeriodDays >= 1 && j.cleanupPeriodDays <= 3650 ? j.cleanupPeriodDays : ACTIVITY_DAYS;
  } catch { return ACTIVITY_DAYS; }
}

/** ~/.coder/activity.jsonl under `home`, or "" with no home. */
export const activityPath = (home) => (home ? join(String(home), ACTIVITY_FILE) : "");

const oneLine = (s, max, secrets) => { const t = redact(String(s == null ? "" : s), secrets).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim(); return t.length > max ? t.slice(0, max - 1) + "…" : t; };

/** One entry as its JSON line: fields checked, `what` and `title` redacted and cut; null for an entry that can't be one. */
export function activityLine(e, secrets = []) {
  if (!e || typeof e !== "object" || !KINDS.includes(e.kind) || !DECISIONS.includes(e.decision)) return null;
  const at = Number.isFinite(Number(e.at)) && Number(e.at) > 0 ? new Date(Number(e.at)).toISOString() : typeof e.at === "string" && !isNaN(Date.parse(e.at)) ? new Date(e.at).toISOString() : new Date().toISOString();
  const o = { at, chat: String(e.chat || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80), title: oneLine(e.title, TITLE_MAX, secrets), kind: e.kind, what: oneLine(e.what, WHAT_MAX, secrets), decision: e.decision };
  if (e.decision === "asked") o.answer = e.answer === "yes" ? "yes" : "no";
  o.by = DECIDERS.includes(e.by) ? e.by : "rule";
  if (e.tool) o.tool = String(e.tool).replace(/[^\w.:-]/g, "").slice(0, 60);
  let line = JSON.stringify(o);
  if (line.length > LINE_MAX) { o.what = o.what.slice(0, Math.max(20, WHAT_MAX - (line.length - LINE_MAX))) + "…"; line = JSON.stringify(o); }
  return line;
}

/** The time of a line (ms), or 0 when it can't be read. */
const lineTime = (l) => { try { const t = Date.parse(JSON.parse(l).at); return Number.isFinite(t) ? t : 0; } catch { return 0; } };

/**
 * Drops lines older than `days` and, past `maxBytes`, the oldest until the file is under about 80% of it. Rewrites the file
 * (through a temporary file) only when something goes. → how many lines went. Never throws.
 */
export function pruneActivity(file, { days = ACTIVITY_DAYS, maxBytes = ACTIVITY_MAX_BYTES, now = Date.now() } = {}) {
  try {
    if (!file || !existsSync(file)) return 0;
    const d = Number.isFinite(Number(days)) && Number(days) >= 1 ? Number(days) : ACTIVITY_DAYS;
    const cut = now - d * DAY;
    const lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
    let keep = lines.filter((l) => lineTime(l) >= cut);
    let size = keep.reduce((n, l) => n + Buffer.byteLength(l) + 1, 0);
    if (size > maxBytes) { const goal = Math.floor(maxBytes * 0.8); let i = 0; while (i < keep.length && size > goal) { size -= Buffer.byteLength(keep[i]) + 1; i++; } keep = keep.slice(i); }
    const gone = lines.length - keep.length;
    if (!gone) return 0;
    const tmp = file + ".tmp";
    writeFileSync(tmp, keep.length ? keep.join("\n") + "\n" : "", { mode: 0o600 });
    renameSync(tmp, file);
    return gone;
  } catch { return 0; }
}

/** Whether the file needs pruning: bigger than `maxBytes`, or its first (oldest) line older than `days`. Reads only its start. */
export function activityStale(file, { days = ACTIVITY_DAYS, maxBytes = ACTIVITY_MAX_BYTES, now = Date.now() } = {}) {
  try {
    if (!file || !existsSync(file)) return false;
    if (statSync(file).size > maxBytes) return true;
    const fd = openSync(file, "r"); const buf = Buffer.alloc(600); let n = 0;
    try { n = readSync(fd, buf, 0, buf.length, 0); } finally { closeSync(fd); }
    const first = buf.subarray(0, n).toString("utf8").split("\n")[0];
    const t = lineTime(first);
    return !t || t < now - (Number(days) >= 1 ? Number(days) : ACTIVITY_DAYS) * DAY;
  } catch { return false; }
}

/** Adds entries to the file (made, private, when missing); prunes when it grows past `maxBytes`. → lines written. Never throws. */
export function appendActivity(file, entries, { secrets = [], days = ACTIVITY_DAYS, maxBytes = ACTIVITY_MAX_BYTES, now = Date.now() } = {}) {
  try {
    if (!file) return 0;
    const lines = (Array.isArray(entries) ? entries : [entries]).map((e) => activityLine(e, secrets)).filter(Boolean);
    if (!lines.length) return 0;
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    appendFileSync(file, lines.join("\n") + "\n", { mode: 0o600 });
    try { if (statSync(file).size > maxBytes) pruneActivity(file, { days, maxBytes, now }); } catch { /* next time */ }
    return lines.length;
  } catch { return 0; }
}

/**
 * The lines for the Activity page, newest first: `days` old at most, `limit` of them. Lines that can't be read are skipped.
 * Prunes the file first when it is stale (the desktop app reads it with no chat running). → { ok, items, days } or { ok: false }.
 * Past `limit` (2026-12-22: a blocked step older than the newest 2,000 lines was in the file and "Nothing matches" was said):
 * `more` true, and `older` the blocked and asked lines further back, `limit` of them.
 */
export function readActivity(file, { days = ACTIVITY_DAYS, limit = 2000, now = Date.now(), prune = true } = {}) {
  try {
    if (!file || !existsSync(file)) return { ok: true, items: [], days };
    if (prune && activityStale(file, { days, now })) pruneActivity(file, { days, now });
    const cut = now - (Number(days) >= 1 ? Number(days) : ACTIVITY_DAYS) * DAY;
    const items = [], older = [];
    let more = false;
    const lines = readFileSync(file, "utf8").split("\n");
    for (let i = lines.length - 1; i >= 0 && older.length < limit; i--) {
      if (!lines[i]) continue;
      if (items.length >= limit && more && !/"decision":"(?:blocked|asked)"/.test(lines[i])) continue;
      let o; try { o = JSON.parse(lines[i]); } catch { continue; }
      if (!o || typeof o !== "object" || !KINDS.includes(o.kind) || !DECISIONS.includes(o.decision)) continue;
      const t = Date.parse(o.at);
      if (!Number.isFinite(t) || t < cut) continue;
      if (items.length < limit) items.push(o);
      else { more = true; if (o.decision !== "allowed") older.push(o); }
    }
    return { ok: true, items, days, ...(more ? { more, older } : {}) };
  } catch (e) { return { ok: false, error: String((e && e.message) || e).slice(0, 200) }; }
}

// ── WHAT A TURN'S EVENTS SAY ─────────────────────────────────────────────────────────────────────────────────────────────
const EDIT_TOOLS = new Set(["write", "edit", "multi_edit", "notebook_edit"]);
const READ_TOOLS = new Set(["read", "glob", "grep"]);
const WEB_TOOLS = new Set(["web_fetch", "web_search"]);
const CMD_TOOLS = new Set(["bash", "powershell", "monitor"]);
const YES = new Set(["yes", "always", "forever", "auto", "acceptEdits", "claudeDir"]);
export const MODE_SHOWN = { default: "Manual", plan: "Plan", auto: "Auto", acceptEdits: "Accept edits", bypassPermissions: "Bypass permissions" };

/** A path outside the chat's folder: an absolute one (or ~) not under `root`. A relative path is inside. */
export function outsidePath(p, root) {
  const s = String(p || "").trim().replace(/\s+(pages|from line)\s.*$/, "").replace(/\\/g, "/");
  if (!s) return false;
  const abs = s.startsWith("/") || s.startsWith("~") || /^[A-Za-z]:\//.test(s);
  if (!abs) return /^\.\.(\/|$)/.test(s);
  const r = String(root || "").replace(/\\/g, "/").replace(/\/+$/, "");
  if (!r) return true;
  const low = (x) => (/^[A-Za-z]:\//.test(x) ? x.toLowerCase() : x);
  return !(low(s) === low(r) || low(s).startsWith(low(r) + "/"));
}

/** The kind of a step (`bash` event) or a card's tool, or "" for steps the log leaves out. */
export function stepKind(e, root) {
  if (!e || typeof e !== "object") return "";
  if (e.by === "owner") return ""; // (a "!" command the person ran themselves)
  const tool = String(e.tool || "");
  if (!tool || CMD_TOOLS.has(tool) || e.monitor || e.shell === "powershell") return "command";
  if (EDIT_TOOLS.has(tool)) return "edit";
  if (READ_TOOLS.has(tool)) return outsidePath(e.command != null ? e.command : e.path || e.what, root) ? "read" : "";
  if (WEB_TOOLS.has(tool)) return "web";
  if (tool === "sandbox_host") return "web";
  if (tool === "connector" || /^mcp__/.test(tool)) return e.verb === "Searched" ? "" : "connector";
  return "";
}

const stepWhat = (e) => {
  const t = String(e.command || "").trim() || String(e.what || "").trim() || (Array.isArray(e.lines) ? e.lines.join(" ") : "") || String(e.path || e.url || e.host || "");
  const tool = String(e.tool || "");
  if (tool === "web_search") return "Searched the web: " + t;
  if (tool === "web_fetch") return "Fetched " + t;
  if (tool === "sandbox_host") return "Network: " + t;
  if (EDIT_TOOLS.has(tool)) return (e.verb && e.verb !== "Blocked" ? e.verb : tool === "write" ? "Write" : "Edit") + " " + t;
  if (READ_TOOLS.has(tool)) return (tool === "read" ? "Read " : tool === "grep" ? "Search " : "Find ") + t;
  if (tool === "connector" || /^mcp__/.test(tool)) return t.replace(/^Use\s+/, "");
  return t;
};

// (Who refused a step that never ran, from Coder's own words in its result: the checker's ("Blocked by auto mode", "denied by
// the Coder auto mode classifier", no verdict), a hook's, a rule's or setting's; anything else is one of Coder's built-in checks.)
const CHECKER_SAID = /^Blocked by (?:auto mode|the safety check)|auto mode classifier|Auto mode could not evaluate|auto mode cannot determine|Auto mode needs your confirmation|safety checker/i;
const HOOK_SAID = /\bhook\b/i;
const RULE_SAID = /permission rule|deny rule|your rules?\b|Never on (the|your) Permissions|Permissions page|settings say|refuse instead of asking|no approval surface|Permission to use .* has been denied|denied by your/i;
export function refusedBy(text) {
  const t = String(text || "");
  if (CHECKER_SAID.test(t)) return "checker";
  if (HOOK_SAID.test(t)) return "hook";
  if (RULE_SAID.test(t)) return "rule";
  return "safety";
}
const modeBy = (by) => (by === "hook" ? "hook" : by === "settings" || by === "autoOff" || by === "enterPlan" ? "rule" : "you");

/**
 * A TURN'S ACTIVITY RECORDER, or null without a home or a chat. `event(e)`: the turn's events as the page gets them (steps,
 * results, permission cards and answers, mode changes); `hint(h)`: what the agent knows and the events don't say (the
 * checker's verdict on a call, a hook's run and its decision); `mode(from, to, by)`: a mode change between turns.
 * `write(entries)` is where lines go (tests; by default appendActivity on ~/.coder/activity.jsonl). Never throws.
 */
export function turnActivity({ home = "", chat = "", title = "", root = "", mode: startMode = "", secrets = [], days = ACTIVITY_DAYS, now = () => Date.now(), write = null } = {}) {
  if (!chat || (!home && typeof write !== "function")) return null;
  const file = activityPath(home);
  const d = Number.isFinite(Number(days)) && Number(days) >= 1 ? Number(days) : ACTIVITY_DAYS;
  let name = String(title || ""), modeNow = String(startMode || "");
  const put = (x) => { try { const e = { at: now(), chat, title: name, ...x }; if (typeof write === "function") write([e]); else appendActivity(file, [e], { secrets, days: d }); } catch { /* the log never costs the turn */ } };
  const steps = new Map(), cards = new Map(), byPid = new Map(), checker = new Map(), hooks = new Map(), done = new Set();
  // (A card can come before its step's event, as a connector's does; its tool and words make the step then.)
  const stepOf = (id) => steps.get(id) || null;
  const finish = (id, s, ran, output) => {
    if (done.has(id)) return; done.add(id); steps.delete(id);
    const c = cards.get(id);
    if (c && c.answer) { put({ kind: s.kind, what: s.what, tool: s.tool, decision: "asked", answer: c.answer, by: c.by || "you" }); return; }
    if (ran === false) {
      const h = hooks.get(id), v = checker.get(id);
      const by = h && (h === "deny" || h === "block") ? "hook" : v === "block" || v === "none" ? "checker" : refusedBy(output);
      put({ kind: s.kind, what: s.what, tool: s.tool, decision: "blocked", by });
      return;
    }
    const h = hooks.get(id), v = checker.get(id);
    put({ kind: s.kind, what: s.what, tool: s.tool, decision: "allowed", by: h === "allow" ? "hook" : v === "allow" ? "checker" : "rule" });
  };
  return {
    file,
    event(e) {
      try {
        if (!e || typeof e !== "object") return;
        if (e.type === "renamed" && typeof e.text === "string" && e.text.trim()) { name = e.text; return; }
        if (e.type === "bash" && e.id) {
          const id = String(e.id); if (done.has(id)) return;
          const kind = stepKind(e, root) || (cards.has(id) ? cards.get(id).kind : "");
          if (!kind) return;
          steps.set(id, { kind, what: stepWhat(e) || (cards.get(id) || {}).what || "", tool: String(e.tool || (kind === "command" ? (e.shell === "powershell" ? "powershell" : e.monitor ? "monitor" : "bash") : "")) });
          return;
        }
        if (e.type === "permission" && e.pid) {
          const id = String(e.id || e.pid);
          byPid.set(String(e.pid), id);
          const kind = stepKind({ ...e, command: e.path || e.url || e.what }, root) || (CMD_TOOLS.has(String(e.tool)) ? "command" : "");
          if (!kind && !steps.has(id)) return;
          cards.set(id, { kind: kind || steps.get(id).kind, what: stepWhat({ ...e, command: "" }), tool: String(e.hookTool || e.tool || "") });
          return;
        }
        if (e.type === "permanswer" && e.pid) {
          const id = byPid.get(String(e.pid)); if (!id) return;
          const c = cards.get(id); if (!c) return;
          c.answer = YES.has(String(e.choice)) ? "yes" : "no";
          c.by = e.hook ? "hook" : e.setting ? "rule" : "you";
          // (A No ends the call with no result of its own, as a connector's does: its line now.)
          if (c.answer === "no" && !done.has(id)) { const s = stepOf(id) || c; finish(id, s, false, ""); }
          return;
        }
        if (e.type === "result" && e.id) {
          const id = String(e.id); const s = stepOf(id); if (!s) return;
          finish(id, s, e.ran === false ? false : true, e.output);
          return;
        }
        if (e.type === "mode" && e.mode) { const from = modeNow; modeNow = String(e.mode); if (from !== modeNow) put({ kind: "mode", what: (from ? (MODE_SHOWN[from] || from) + " → " : "Mode changed to ") + (MODE_SHOWN[modeNow] || modeNow), decision: "allowed", by: modeBy(e.by) }); return; }
      } catch { /* the log never costs the turn */ }
    },
    hint(h) {
      try {
        if (!h || typeof h !== "object") return;
        if (h.type === "checker" && h.id) { checker.set(String(h.id), h.decision === "allow" ? "allow" : h.decision === "block" ? "block" : "none"); return; }
        if (h.type === "hook") {
          const dec = String(h.decision || "");
          if (h.id) hooks.set(String(h.id), dec === "approve" ? "allow" : dec);
          const blocked = dec === "deny" || dec === "block";
          put({ kind: "hook", what: String(h.event || "Hook") + " hook" + (h.value ? " (" + String(h.value) + ")" : "") + (h.n > 1 ? ", " + h.n + " hooks" : "") + (blocked && h.reason ? ": " + String(h.reason) : ""), decision: blocked ? "blocked" : "allowed", by: "hook" });
        }
      } catch { /* the log never costs the turn */ }
    },
    mode(from, to, by = "you") {
      try { if (!to || from === to) return; put({ kind: "mode", what: (from ? (MODE_SHOWN[from] || from) + " → " : "Mode changed to ") + (MODE_SHOWN[to] || to), decision: "allowed", by }); } catch { /* never costs the turn */ }
    },
  };
}
