// A monitor in a chat on the person's computer is read every 200 ms, as on the cloud machine: each batch of lines is an event of
// its own (read only at Coder's next step, they came as one, cut at 3,000 characters, and a flood was never stopped).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const RUN = await import("../container/coder-local.mjs");
const SV = await import("../container/server.mjs");

test("a local chat's monitor gives its lines as they come", { timeout: 60000 }, async (t) => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "h7m-"))), home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(home); mkdirSync(proj);
  t.after(() => rmSync(top, { recursive: true, force: true }));
  const steps = [["tool_search", { query: "select:monitor" }], ["monitor", { command: "for i in 1 2 3 4 5 6 7 8; do echo n$i; sleep 0.7; done", description: "lines" }], ["bash", { command: "sleep 7" }]];
  let i = 0;
  const send = async (req) => {
    if (/do not answer/.test(String((req.messages || []).at(-1)?.content || "").slice(0, 90))) return { message: { role: "assistant", content: "NONE" }, usage: { in: 1, out: 1 } };
    const s = steps[i++];
    return { message: s ? { role: "assistant", content: "", tool_calls: [{ id: "c" + i, type: "function", function: { name: s[0], arguments: JSON.stringify(s[1]) } }] } : { role: "assistant", content: "done" }, usage: { in: 1, out: 1 } };
  };
  const r = await RUN.makeLocalRunner({ folder: proj, send, home, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  t.after(async () => { try { SV.endAllCommands(); } catch { /* none */ } await r.close?.(); });
  const st0 = await r.call("POST", "/turn", { messages: [], rules: { allow: [] }, mode: "bypassPermissions", allowBypass: true, project: "h7m", text: "go" });
  assert.equal(st0.status, 200);
  let st = null;
  for (let k = 0; k < 1000 && !(st && st.result); k++) { st = (await r.call("GET", "/state?project=h7m&since=0")).body; await new Promise((ok) => setTimeout(ok, 30)); }
  const said = JSON.stringify(st.result.messages);
  assert.ok((said.match(/Monitor event: \\"lines\\"/g) || []).length >= 3, "several events, not one: " + said.slice(-900));
  for (const n of ["n1", "n4", "n8"]) assert.ok(said.includes(n), n);
});
