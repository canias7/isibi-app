// LIVE RE-TEST FIXES, 2026-12-03: a finished workflow's block in the chat has its Save buttons while folded; the account's
// personal workflows in the / menu before the machine is up; the coder-guide helper reads Coder's guide from the copy on the
// machine (no network to gofarther.dev needed); a failed helper's note no longer invites send_message.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import * as A from "../container/coder-agent.mjs";
import { coderDocsFor, CODER_DOCS_URL, AGENT_TYPES } from "../container/coder-agents.mjs";
import { docsTextNow } from "../make-docs-text.mjs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const agents = readFileSync(new URL("../container/coder-agents.mjs", import.meta.url), "utf8");
const docker = readFileSync(new URL("../container/Dockerfile", import.meta.url), "utf8");
const VENDOR = /(?<!\.)claude(?!\.md|_)|anthropic/i;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function wfHTMLOf(S) {
  const a = page.indexOf("  const wfTok = "), b = page.indexOf("  async function wfControl", a);
  return new Function("S", "esc", page.slice(a, b) + "\nreturn wfHTML;")(S, esc);
}

test("LF3-1 a finished workflow's block in the chat (drawn folded) shows Save as command and Save as personal command", () => {
  const wfHTML = wfHTMLOf({ wfOpen: new Set(), wfShut: new Set() });
  const done = wfHTML({ runId: "wf-1", name: "tiny-ab", status: "done", agents: [{ n: 1, label: "a", status: "done", ms: 500 }, { n: 2, label: "b", status: "done", ms: 600 }] });
  assert.doesNotMatch(done, /cd-wf-body/, "folded");
  assert.match(done, /data-wf-save="wf-1" data-wf-where="project"[^>]*>Save as command/);
  assert.match(done, /data-wf-save="wf-1" data-wf-where="personal"[^>]*>Save as personal command/);
  const running = wfHTML({ runId: "wf-2", name: "x", status: "running", agents: [{ n: 1, label: "a", status: "running", at: Date.now() }] });
  assert.doesNotMatch(running, /data-wf-save/);
});

test("LF3-2 saving takes the workflow's own name, as the docs' save dialog (locations only, no name field)", () => {
  const wf = readFileSync(new URL("../container/coder-workflow-skills.mjs", import.meta.url), "utf8");
  assert.ok(wf.length > 0);
  assert.match(page, /'Saved to this repository\\'s workflows\. It runs as \/' \+ r\.data\.name/);
});

test("LF3-3 the account's personal workflows come from the Worker at load and are in the / menu before the machine names any", () => {
  const i = page.indexOf("  async function load() {");
  const body = page.slice(i, page.indexOf("const g = await call('/github');", i));
  assert.match(body, /loadPersonalWorkflows\(\);/);
  assert.match(page, /async function loadPersonalWorkflows\(\) \{\n    const r = await call\('\/personal-workflows'\)/);
  const a = page.indexOf("  const SLASH = ["), b = page.indexOf("  function slashMatches()", a);
  const S = { events: [], wfPersonal: ["my-review"] };
  const fns = new Function("S", page.slice(a, b) + "\nreturn { workflowsSlash };")(S);
  const rows = fns.workflowsSlash();
  assert.deepEqual(rows.find((r) => r[0] === "/my-review"), ["/my-review", "Workflow · personal"]);
  assert.ok(rows.some((r) => r[0] === "/deep-research"));
});

test("LF3-4 coder-guide: a web_fetch of Coder's guide is answered from the copy on the machine, with no network", async () => {
  const docs = coderDocsFor(CODER_DOCS_URL);
  assert.ok(docs.length > 5000 && /# Coder docs/.test(docs));
  assert.equal(coderDocsFor("https://gofarther.dev/other"), "");
  assert.equal(coderDocsFor("https://evil.example/docs"), "");
  assert.equal(readFileSync(new URL("../container/coder-docs.txt", import.meta.url), "utf8"), docsTextNow(), "run node make-docs-text.mjs");
  assert.match(docker, / coder-docs\.txt memory-files\.mjs(?: [\w.-]+)* \.\//);
  let execs = 0, seen = "";
  const deps = {
    exec: async () => { execs++; return { code: 1, output: "error: getaddrinfo ENOTFOUND gofarther.dev" }; },
    send: async (req) => { seen = req.messages.map((m) => m.content).join("\n"); return { message: { role: "assistant", content: "Read opens a file." }, usage: {} }; },
  };
  const r = await A.webFetchRun(deps, { args: { url: CODER_DOCS_URL, prompt: "How does read work?" }, chat: "lf3-4" });
  assert.equal(execs, 0, "no network");
  assert.equal(r.code, 0);
  assert.match(r.out, /Read opens a file/);
  assert.match(seen, /Read opens a file in your project/);
  assert.match(AGENT_TYPES["coder-guide"].note, /a copy is kept on this machine/);
  assert.doesNotMatch(AGENT_TYPES["coder-guide"].note, VENDOR);
});

test("LF3-5 a failed or stopped helper's note says its end and no more: send_message continues only a completed one", () => {
  assert.match(agents, /" · " \+ entry\.status \+ \(entry\.status === "completed" \? " · send_message continues it" : ""\)/);
  assert.doesNotMatch(agents, /" · " \+ entry\.status \+ " · send_message continues it"/);
});

test("LF3-6 make-docs-text --check passes", () => {
  const r = spawnSync(process.execPath, [new URL("../make-docs-text.mjs", import.meta.url).pathname, "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
});
