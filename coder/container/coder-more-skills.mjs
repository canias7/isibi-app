// /fewer-permission-prompts, /update-config, /debug AND /dataviz, THE REFERENCE APP'S BUNDLED SKILLS (2026-12-15, the owner
// approved them). Its commands reference: "/fewer-permission-prompts: Scan your transcripts for common read-only Bash and MCP
// tool calls, then add a prioritized allowlist to project .claude/settings.json to reduce permission prompts"; "/update-config
// [request]: Describe a settings change, such as allowing a command, setting an environment variable, or adding a hook, and
// Claude edits the matching settings.json file. For options such as theme and model, use /config instead"; "/debug
// [description]: Enable debug logging for the current session and troubleshoot issues by reading the session debug log ...
// Optionally describe the issue to focus the analysis"; "/dataviz [request]: Design guidance for charts, graphs, and
// dashboards. Claude picks the chart form for the data, assigns color by role, validates the palette for colorblind safety and
// contrast with a bundled script, and applies mark, interaction, and accessibility rules. Uses a brand-neutral placeholder
// palette that you replace with your own". Like the reference's bundled skills they are prompts handed to Coder, with
// Coder's own names: .coder/settings.json, .coder/settings.local.json, ~/.coder/settings.json and the transcripts Coder keeps
// under ~/.coder/projects/. /debug turns on the chat's debug log on this computer, ~/.coder/debug/<chat id>.txt (since
// 2026-12-15, coder-debuglog.mjs; the runner makes it when the message is /debug), and reads it with what else Coder keeps (the
// settings files, the chat's transcript, /mcp's facts).
// A repository's skill of the same name replaces the bundled one; disableBundledSkills turns them off with the others.
import { skillFrom } from "./coder-skills.mjs";

const FEWER = `---
name: fewer-permission-prompts
description: Scan your transcripts for common read-only bash and connector tool calls, then add a prioritized allowlist to the project's .coder/settings.json to reduce permission prompts.
---
Cut down the permission cards the owner keeps answering, by allowing the safe, read-only calls they keep approving.

1. Find the transcripts. Coder keeps each chat's conversation as JSON lines at ~/.coder/projects/<this project's folder>/<chat id>.transcript/<chat id>.jsonl (a helper's under subagents/ beside it). List ~/.coder/projects/ and pick the folder for this project (its files name this folder's path); read the newest transcripts first, up to about 20 chats. Read them with grep and head, not whole.
2. Collect the tool calls: bash commands (their first words, such as git status, ls, npm test) and connector tools (mcp__<server>__<tool>). Count how often each one appears.
3. Keep only calls that read and never change anything: listing, reading, searching, status and diff commands (ls, cat, head, git status, git log, git diff, rg, grep, find without -delete or -exec), version checks, and connector tools whose names say they read (get, list, search, read, fetch). Leave out anything that writes, deletes, installs, pushes, sends, spends money or runs arbitrary code (rm, git push, npm install, curl -X POST, bash -c, python -c, node -e), and anything with a pipe into a shell.
4. Turn each kept call into a permission rule in Coder's syntax: Bash(git status *), Bash(ls *), mcp__server__tool. Prefer a narrow rule (Bash(git log *)) over a wide one (Bash(git *)).
5. Order them by how often they appeared, most first, and show the owner the list with the count beside each rule.
6. Add them to "permissions": { "allow": [...] } in the project's .coder/settings.json at the repository root (create it if missing), keeping everything already in the file and leaving rules already there in place. Read the file first; write valid JSON.
7. Say that rules in .coder/settings.json count once "Trust this folder's settings" is on (Permissions, in the sidebar under More, then Rules), and that a rule the owner wants only for themselves belongs in .coder/settings.local.json instead.`;

const UPDATE_CONFIG = `---
name: update-config
description: Change Coder's settings files from a plain request, such as allowing a command, setting an environment variable or adding a hook. For the model and other options on the Settings page, use /config instead.
argument-hint: "[request]"
---
The owner wants a settings change: $ARGUMENTS

Coder reads these settings files, the later over the earlier for the same key:
- ~/.coder/settings.json: the owner's own, for every project on this computer.
- .coder/settings.json at the repository root: the project's, shared with everyone who clones it.
- .coder/settings.local.json at the repository root: the owner's own for this project, not committed.

1. Work out which setting the request needs: permission rules ("permissions": { "allow", "ask", "deny" }, rules such as Bash(npm test *) or mcp__server__tool), environment variables ("env": { "NAME": "value" }), hooks ("hooks": { "<Event>": [ { "matcher": "...", "hooks": [ { "type": "command", "command": "..." } ] } ] }), or another key Coder reads (outputStyle, language, defaultMode and the rest of its settings reference).
2. Choose the file: the owner's own preference goes in ~/.coder/settings.json; something the whole team should share goes in .coder/settings.json; something only for the owner in this project goes in .coder/settings.local.json. Ask with ask_user only when the request leaves the choice truly open.
3. Read the file first, then change only the keys the request needs, keeping everything else; write valid JSON. Never put a secret's value in a settings file: tell the owner to add it themselves.
4. Say what you changed, in which file, and when it takes effect (most settings from the next message; a hook from its next event).
For the model, effort, theme and the other choices on Coder's Settings page, tell the owner to use /config (Settings) instead.`;

const DEBUG = `---
name: debug
description: Turn on this chat's debug log and troubleshoot a problem from it, with the settings files, transcript and connectors. Describe the issue to focus the analysis.
argument-hint: "[description]"
disable-model-invocation: true
---
Troubleshoot what is going wrong in this chat. The owner says: $ARGUMENTS

Debug logging is now on for this chat, from this message on (it is off until /debug). Coder writes this chat's log on this computer at ~/.coder/debug/\${CLAUDE_SESSION_ID}.txt: when each turn starts and ends, each model request's time and tokens, each step's tool, exit code and time, errors, warnings and connector failures. Secrets are hidden in it; it holds no message text, and of a step's output only a failed step's first lines. A long log continues in a new file and its earlier part is in ~/.coder/debug/\${CLAUDE_SESSION_ID}.1.txt. Deleting the file turns logging off again.
1. The log: read it with tail and grep (errors, slow steps, failed connectors, failed model requests). If it only has its first line, logging just started: say what to do to reproduce the problem (send the message or run the step again), then read the log once more after that.
2. The settings that apply, in order: ~/.coder/settings.json, then .coder/settings.json and .coder/settings.local.json at the repository root. Read each that exists; check it is valid JSON and that its keys are ones Coder reads (permissions, env, hooks, outputStyle, language, defaultMode, sandbox and the rest). A misspelled key is ignored without an error, so look for near misses.
3. The instructions: CODER.md in the repository (and in the folders above it), ~/.coder/CODER.md, .coder/rules/, and the skills, helpers and commands in .coder/skills, .coder/agents and .coder/commands (and the same under ~/.coder). Look for broken frontmatter and duplicate names.
4. Connectors: .mcp.json at the repository root and the servers in the settings files. A server that fails to start or lists no tools is shown by /mcp, and its failure is in the log.
5. This chat's transcript is exactly this file: \${CODER_TRANSCRIPT_PATH} (its helpers' are in the subagents/ folder beside it). Use that path as it is: never search or list ~/.coder/projects for it (that folder holds every chat's files and is too big to walk). Search the file with grep for the errors, refused steps and hook messages around the problem; read only the parts you need.
6. Hooks: a hook that blocks or fails says so in the transcript; check its command runs by hand.
Then say what is wrong, the evidence (the log's or the file's lines), and the fix. Change nothing until the owner agrees, unless the fix is plainly what they asked for.`;

const DATAVIZ = `---
name: dataviz
description: Design guidance for charts, graphs and dashboards. Pick the chart form for the data, assign color by role, check the palette for colorblind safety and contrast with a script, and apply mark, interaction and accessibility rules. Uses a brand-neutral placeholder palette to replace with your own.
argument-hint: "[request]"
---
Use this before writing any chart, graph, plot or dashboard, in any library or medium. The request: $ARGUMENTS

FORM: pick the chart from the question the data answers.
- Change over time: line (area only for one stacked total). Comparison of categories: bar, sorted by value, horizontal when the labels are long. Part of a whole: a single stacked bar or a short sorted bar list; a pie only for two or three parts. Distribution: histogram or box plot. Relationship: scatter. One number that matters: a stat tile with its change and a small sparkline.
- One idea per chart. Start bar axes at zero. No 3D, no dual axes, no decorative gradients.

COLOR: assign color by role, not by series order.
- Neutral grey for context, one accent for the thing the reader should look at, a second accent only for a real second group.
- Categories: at most 6 colors; past that, group the rest as "Other" or label directly.
- Sequential data: one hue from light to dark. Diverging data: two hues around a neutral middle at the meaningful zero.
- Placeholder palette (replace with the brand's): accent #2563EB, second #D97706, third #059669, fourth #7C3AED, neutral #6B7280, light-neutral #D1D5DB. Dark backgrounds: lighten each accent until it passes the check below.

CHECK THE PALETTE: write this script to the scratchpad, fill in the colors and the background, and run it with node. Every pair of category colors should stay apart under the simulated color blindness, and every color should reach 3:1 contrast against the background (4.5:1 for text).
\`\`\`js
const bg = "#FFFFFF", colors = ["#2563EB", "#D97706", "#059669", "#7C3AED"];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (h) => { const [r, g, b] = rgb(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const sims = { protan: [[0.567, 0.433, 0], [0.558, 0.442, 0], [0, 0.242, 0.758]], deutan: [[0.625, 0.375, 0], [0.7, 0.3, 0], [0, 0.3, 0.7]], tritan: [[0.95, 0.05, 0], [0, 0.433, 0.567], [0, 0.475, 0.525]] };
const sim = (h, m) => { const c = rgb(h); return m.map((row) => row.reduce((s, v, i) => s + v * c[i], 0)); };
const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
for (const c of colors) console.log(c, "contrast", contrast(c, bg).toFixed(2), contrast(c, bg) >= 3 ? "ok" : "TOO LOW");
for (const [name, m] of Object.entries(sims)) for (let i = 0; i < colors.length; i++) for (let j = i + 1; j < colors.length; j++) { const d = dist(sim(colors[i], m), sim(colors[j], m)); if (d < 0.15) console.log(name, colors[i], colors[j], "too close", d.toFixed(3)); }
\`\`\`
Change a color that fails, run it again, and use the palette only once it passes.

MARKS: lines 2px, points only where there are few of them; bars with a small gap and no outline; gridlines light and few; label lines directly at their ends instead of a legend when there are four or fewer; round numbers sensibly and give units.

INTERACTION: a tooltip shows the exact value and its label; hovering one series dims the others; never hide information only in a tooltip.

ACCESSIBILITY: never rely on color alone (add labels, patterns or position); give each chart a title that states its point and a short text summary; keep text at least 12px; check light and dark backgrounds both.

DASHBOARDS: the most important number top left; group related charts; the same color means the same thing everywhere; leave out any chart nobody acts on.`;

export const MORE_SKILL_TEXTS = Object.freeze({ "fewer-permission-prompts": FEWER, "update-config": UPDATE_CONFIG, debug: DEBUG, dataviz: DATAVIZ });
export const MORE_SKILLS = Object.freeze(Object.keys(MORE_SKILL_TEXTS).map((n) => Object.freeze({ ...skillFrom(MORE_SKILL_TEXTS[n], n, null), builtin: true })));
/** The chat's skills with these four after them (a repository's skill of the same name replaces the bundled one). */
export function withMoreSkills(skills) {
  const out = Array.isArray(skills) ? skills.slice() : [];
  const have = new Set(out.map((s) => String(s && s.name).toLowerCase()));
  for (const s of MORE_SKILLS) if (!have.has(s.name)) out.push({ ...s });
  return out;
}
