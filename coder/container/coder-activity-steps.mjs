// WHAT A TURN'S EVENTS SAY, FOR ACTIVITY (2026-12-24, out of coder-activity.mjs): the steps, results, permission cards, answers and mode
// changes as Activity's lines, each with its decision and who made it. A local chat's are written to the computer's log as they
// happen (coder-activity.mjs); a cloud chat's are read back from its saved steps by the Worker (src/coder-cloudactivity.mjs).
// No node: modules here: the Worker loads it.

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
 * THE LINES OF ONE TURN, OR OF A WHOLE CHAT'S SAVED STEPS: `put(line)` is given each. `event`, `hint` and `mode` are turnActivity's
 * (coder-activity.mjs). Never throws.
 */
export function stepLines({ title = "", root = "", mode: startMode = "", put: give } = {}) {
  let name = String(title || ""), modeNow = String(startMode || "");
  const put = (x) => { try { give({ title: name, ...x }); } catch { /* the log never costs the turn */ } };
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
