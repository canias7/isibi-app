// THE BROWSER PANE, TOLD TO CODER (2026-12-03; the reference app's desktop docs, "Preview your app" and "Configure preview
// servers"): in a local chat in the desktop app, Coder can start the project's dev server and look at it in the Browser pane
// beside the chat, with its browser tools; the servers are in .claude/launch.json at the folder's root, which Coder creates
// when there is none; and with autoVerify on (the default) it checks its own changes there before it finishes.
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** .claude/launch.json's autoVerify and configuration names: { found, autoVerify, names }. JSON with comments, as the app reads it. */
export function launchFacts(folder, read = (f) => readFileSync(f, "utf8")) {
  let text;
  try { text = read(join(folder, ".coder", "launch.json")); } catch { return { found: false, autoVerify: true, names: [], bad: false }; }
  let out = "", i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"') { let j = i + 1; while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1; out += text.slice(i, j + 1); i = j + 1; }
    else if (c === "/" && text[i + 1] === "/") { while (i < text.length && text[i] !== "\n") i++; }
    else if (c === "/" && text[i + 1] === "*") { const e = text.indexOf("*/", i + 2); i = e < 0 ? text.length : e + 2; }
    else { out += c; i++; }
  }
  try {
    const j = JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
    const list = Array.isArray(j && j.configurations) ? j.configurations : [];
    return { found: true, autoVerify: !(j && j.autoVerify === false), names: list.map((c) => (c && typeof c === "object" ? String(c.name || "") + (c.port ? " (port " + c.port + ")" : c.url ? " (" + c.url + ")" : "") : "")).filter(Boolean).slice(0, 20), bad: false };
  } catch { return { found: true, autoVerify: true, names: [], bad: true }; }
}

/** `ready`: the browser's tools are the chat's from the start ("Use the browser by default"): not told to load them first, which cost a
 *  step each time (seen with real Grok, 2026-12-22). */
export function previewNote(folder, read, ready = false) {
  const f = launchFacts(folder, read);
  return "\n\nTHE BROWSER PANE (this chat runs in the desktop app on the owner's computer): you can start this project's dev server and open it in the Browser pane beside the chat, to check your changes. This works for frontend web apps and for backend servers (test their endpoints, read their logs). Use the browser tools (" + (ready ? "you already have them" : "load them with tool_search") + "): navigate to the server's address (http://localhost:<port>), then read_page, find, computer (screenshot, click, type, scroll), form_input, javascript_tool and read_console_messages. The Browser pane has tabs (tabs_context_mcp lists them, tabs_create_mcp opens one beside the others, tabs_close_mcp closes one you opened; the tools act on the selected tab when you leave tabId out), and the owner can open and close tabs too. The owner watches the pane while you work." +
    "\nDEV SERVERS are set in .coder/launch.json at the root of the folder (JSON with comments): {\"version\": \"0.0.1\", \"configurations\": [{\"name\": \"my-app\", \"runtimeExecutable\": \"npm\", \"runtimeArgs\": [\"run\", \"dev\"], \"port\": 3000}]}. Each entry: name, runtimeExecutable and runtimeArgs (a command such as npm run dev), or program and args (a script run with node), port (3000 when left out), cwd (relative to the folder), env (never secrets: the file is committed), autoPort (true: a free port when it is taken; false: fail), url (open this address instead of http://localhost:<port>; with no command, the preview attaches to a server the owner already runs). Have servers read their port from the PORT variable. Navigating to a configuration's localhost address starts its server when it is not running. preview_list lists the servers that run, preview_logs reads what one printed, preview_stop stops one you started." +
    (f.bad ? "\nThe folder's .coder/launch.json is not valid JSON: fix it before you preview." : f.found ? "\nThis folder's .coder/launch.json has: " + (f.names.length ? f.names.join(", ") : "no configurations") + "." : "\nThis folder has no .coder/launch.json yet: when you need a preview, create one for this project's dev command (look at package.json and the like), then edit it if the app uses a custom command or port.") +
    (f.autoVerify ? "\nAUTO-VERIFY is on: after you edit files of an app that runs, verify the change in the Browser pane before you finish your answer: take a screenshot, check the console for errors, and fix the problems you find." : "\nAuto-verify is off (\"autoVerify\": false in .coder/launch.json): the preview tools are still there, so verify in the pane when the owner asks.");
}
