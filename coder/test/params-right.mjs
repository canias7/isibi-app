// THE VALUES NO OTHER SCENARIO GIVES (2026-12-22): what the list of every tool's parameters and values (test/tool-coverage.mjs)
// showed the suites and the tests never tried, each with what it must do. Made by test/params-live.mjs after its wrong calls, in
// the same chat with the same stand-ins; the ones that need a real page, a real browser or the Schedule page are in the suites
// for those (scenarios "every-value", "every-value" and "sched-tasks").
//
// Each: { tool, args, name, want(out, x) → [pass, detail], need?, first? }. `x.sent`: what Coder's server was asked, `x.model`: the
// calls the tool made to the model (a helper's, a search's), `x.reached`. `first`: calls made before it.
const all8 = ["one", "two", "three", "four", "five", "six", "seven", "eight"];
const said = (re) => (out) => [re.test(out), ""];
const sentTo = (action, f) => (out, x) => { const b = x.sent.find((s) => s.action === action); return [!!b && f(b), b ? "asked the server " + JSON.stringify(b).slice(0, 200) : "the server was not asked"]; };
/** A helper started with these, and what the helper's own model call says. */
const helper = (args, name, f = () => true, more = {}) => ({ tool: "agent", args: { description: "a helper", prompt: "Say hi.", run_in_background: false, ...args }, name, want: (out, x) => { const m = x.model.find((q) => q.helper); return [!!m && /delivered its report through SubagentHandback|done/.test(out) && f(m, out), m ? "the helper ran on " + m.model + " at effort " + m.effort : "no helper ran"]; }, ...more });

export const RIGHT = [
  helper({ model: "grok-4.7" }, "model grok-4.7: the helper runs on it", (m) => m.model === undefined || /grok-4\.7/.test(m.model)),
  ...["low", "medium", "high", "xhigh"].map((effort) => helper({ effort }, "effort " + effort + ": the helper runs at it", (m) => m.effort === effort)),
  ...["acceptEdits", "auto", "bypassPermissions", "default", "dontAsk", "plan"].map((mode) => helper({ mode }, "mode " + mode + ": ignored, as its definition says; the helper runs in the chat's own", // (Only auto mode gives a helper that way to report.)
    (m, out) => /SubagentHandback/.test(out))),
  { tool: "bash", args: { command: "echo in-front", run_in_background: false }, name: "run_in_background false: the output comes with the answer", want: said(/in-front/) },
  { tool: "bash", args: { command: "echo as-text", run_in_background: "false" }, name: "run_in_background \"false\" as text: the same", want: said(/as-text/) },
  // (dangerouslyDisableSandbox with the sandbox off, a local chat's default: it changes nothing. On, strict and with its card:
  // test/sandbox-flows-1205.test.mjs and test/planretry-1216.test.mjs.)
  { tool: "bash", args: { command: "echo no-sandbox", dangerouslyDisableSandbox: true }, name: "dangerouslyDisableSandbox true with the sandbox off: it runs", want: said(/no-sandbox/) },
  { tool: "bash", args: { command: "echo keep-sandbox", dangerouslyDisableSandbox: false }, name: "dangerouslyDisableSandbox false: it runs", want: said(/keep-sandbox/) },
  { tool: "bash", args: { command: "echo all-of-them", description: "Say all", timeout: "5000", run_in_background: false, dangerouslyDisableSandbox: "true" }, name: "with every other parameter, a number and true as text: it runs", want: said(/all-of-them/) },
  ...[true, false].map((v) => ({ tool: "bash", args: { command: "node -e \"require('fs').writeFileSync('made.txt','x')\"", dangerouslyDisableSandbox: v }, name: "dangerouslyDisableSandbox " + v + " in Manual: the command's usual card, one; No: it does not run", need: { mode: "default" }, want: (out, x) => [x.reached.filter((r) => r === "a card").length === 1 && !x.exists("made.txt"), x.reached.join(", ")] })),
  { tool: "read", args: { path: "a.txt", allow_large: false }, name: "allow_large false: the file, as without it", want: said(/WORD/) },
  { tool: "edit", args: { path: "a.txt", old_string: "W", new_string: "V", replace_all: false }, name: "replace_all false: one place only, so the one W changes", need: { pre: ["read", { path: "a.txt" }] }, want: said(/has been updated/) },
  { tool: "edit", args: { path: "a.txt", old_string: "V", new_string: "W", replace_all: false }, name: "and back", need: { pre: ["read", { path: "a.txt" }] }, want: said(/has been updated/) },
  { tool: "cron_create", args: { cron: "0 5 1 1 *", prompt: "Say hi.", recurring: true }, name: "recurring true: again and again, as without it", want: said(/^Scheduled[\s\S]*Recurring: auto-expires/) },
  { tool: "cron_create", args: { cron: "0 5 1 1 *", prompt: "Say hi.", durable: false }, name: "durable false: for this session only, as without it", want: said(/^Scheduled/) },
  { tool: "enter_worktree", args: { name: "wt-values" }, name: "a worktree to leave", want: said(/wt-values/) },
  { tool: "exit_worktree", args: { action: "remove", discard_changes: false }, name: "discard_changes false: a clean one is removed", want: said(/^(?!error)[\s\S]*(removed|Exited)/i) },
  { tool: "grep", args: { pattern: "WORD", output_mode: "files_with_matches", "-n": true, "-i": false, "-o": false, multiline: false }, name: "files_with_matches said, -n true, -i, -o and multiline false: the file's name", need: { deny: ["Bash", "PowerShell"] }, want: said(/a\.txt/) },
  { tool: "grep", args: { pattern: "word", output_mode: "content", "-n": true, "-i": false }, name: "-i false: capitals count", need: { deny: ["Bash", "PowerShell"] }, want: said(/No (matches|files)/i) },
  { tool: "grep", args: { pattern: "WORD", output_mode: "content", "-n": true, "-o": false }, name: "-n true: the line's number, the whole line", need: { deny: ["Bash", "PowerShell"] }, want: said(/a\.txt:1:WORD/) },
  { tool: "list_plugins", args: { keywords: all8 }, name: "eight words (the most)", want: (out) => [!!out && !/InputValidationError/.test(out), out] },
  { tool: "list_skills", args: { keywords: all8 }, name: "eight words (the most)", want: (out) => [!!out && !/InputValidationError/.test(out), out] },
  { tool: "search_skills", args: { keywords: all8 }, name: "eight words (the most)", want: (out) => [!!out && !/InputValidationError/.test(out), out] },
  { tool: "search_plugins", args: { keywords: all8 }, name: "eight words (the most): all asked for", want: sentTo("plugins_search", (b) => JSON.stringify(b.keywords) === JSON.stringify(all8)) },
  { tool: "suggest_plugin_install", args: { plugins: ["one", "two", "three"], reason: "They fit." }, name: "three plugins (the most): all looked up", want: sentTo("plugins_search", (b) => JSON.stringify(b.names) === '["one","two","three"]') },
  { tool: "suggest_skills", args: { skills: ["one", "two", "three", "four"], reason: "They fit." }, name: "four skills (the most): looked up", want: sentTo("skills_catalog", () => true) },
  { tool: "propose_skills", args: { skills: ["one", "two", "three", "four"].map((name) => ({ name, description: "Does " + name, instructions: "Do " + name + "." })) }, name: "four skills (the most): the card holds all four", want: (out, x) => { const e = x.events.find((v) => /skill/.test(v.type) && Array.isArray(v.skills)); return [!!e && e.skills.length === 4, e ? e.skills.map((s) => s.name).join(",") : out]; } },
  { tool: "propose_skills", args: { delete: ["one", "two", "three", "four"] }, name: "delete, four names (the most): the server is asked which are theirs, and one that isn't is said", want: (out, x) => [/no saved skill called one/.test(out) && x.sent.some((s) => s.action === "skills_owner"), ""] },
  { tool: "propose_skills", args: { skills: [{ name: "one", description: "One", instructions: "Do it.", replaces: "zero" }] }, name: "replaces: a new name for one they don't have is refused", want: said(/no saved skill called zero/) },
  { tool: "list_skills", args: { read: "one" }, name: "read: one saved skill, asked of the server", want: (out, x) => [/no saved skill called one/.test(out) && x.sent.some((s) => s.action === "skills_owner"), ""] },
  { tool: "notebook_edit", args: { notebook_path: "n.ipynb", cell_id: "c1", new_source: "x = 5", edit_mode: "replace", cell_type: "code" }, name: "edit_mode replace said: the cell changed", need: { pre: ["read", { file_path: "n.ipynb" }] }, want: (out, x) => [/^Updated cell c1/.test(out) && /x = 5/.test(x.read("n.ipynb")), out] },
  { tool: "pr_comments", args: { pr: "1", repo: "ana/other", summary: "One", comments: [{ path: "a.txt", line: 1, body: "why" }] }, name: "another repository, answered Yes: asked of the server by its name", need: { answer: "yes" }, want: (out, x) => [x.sent.length === 1 && x.sent[0].repo === "ana/other", JSON.stringify(x.sent).slice(0, 200)] },
  { tool: "pr_update", args: { op: "ready", pr: "1", repo: "ana/other" }, name: "another repository, answered Yes: asked of the server by its name", need: { answer: "yes" }, want: (out, x) => [x.sent.length === 1 && x.sent[0].repo === "ana/other", JSON.stringify(x.sent).slice(0, 200)] },
  ...["low", "medium", "high", "xhigh", "max"].map((level) => ({ tool: "report_findings", args: { level, findings: [{ file: "a.txt", line: 1, summary: "One", failure_scenario: "Two", short_summary: "s".repeat(60), category: "correctness", severity: "nit", verdict: "PLAUSIBLE", outcome: "skipped" }] }, name: "level " + level + ", a short summary of 60 characters (the longest), outcome skipped: on the card as given", want: (out) => { let o = {}; try { o = JSON.parse(out.split("\n")[0]); } catch { /* not its answer */ } const f = (o.findings || [])[0] || {}; return [o.level === level && f.short_summary === "s".repeat(60) && f.outcome === "skipped", out]; } })),
  { tool: "schedule_wakeup", args: { delaySeconds: 600, reason: "to look again", prompt: "Go on.", stop: false }, name: "stop false: the wake-up is set", want: said(/^(?!error)/) },
  { tool: "send_user_file", args: { files: ["a.txt"], status: "normal", display: "attach" }, name: "display attach: sent, and the card says so", want: (out, x) => { const e = x.events.filter((v) => v.type === "sent_files").pop(); return [!!e && e.display === "attach", e ? "display " + e.display : out]; } },
  { tool: "web_search", args: { query: "shop", mode: "extended" }, name: "mode extended: searched", want: (out, x) => [/^Web search results/.test(out) && x.model.length > 0, out] },
  { tool: "workflow", args: { script: "export const meta = { name: 'values', description: 'd' }\nreturn 'WF-DONE'", title: "Not this", description: "Nor this" }, name: "title and description: ignored, the script's own used", want: (out) => [/values/.test(out) && !/Not this|Nor this/.test(out), out] },
  { tool: "repl", args: { code: "return 6 * 7", description: "Six sevens" }, name: "code and its description: what it gives comes back", need: { env: { CODER_EXPERIMENTAL_CODE_MODE: "1" } }, want: said(/42/) },
];
