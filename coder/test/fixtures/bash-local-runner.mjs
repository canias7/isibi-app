// A LOCAL RUNNER IN A PROCESS OF ITS OWN, for coder/test/bash-local-1204.test.mjs: started the way the desktop app starts
// coder-local.mjs (a child with an IPC channel, in its own process group), with a scripted model in place of Coder's server.
// Told over IPC: { type: "init", folder, home, steps } then { type: "turn", body }; it answers { type: "ready" } and
// { type: "done", state, sent }. It ends as the real runner does (endOnExit).
import { makeLocalRunner, endOnExit } from "../../container/coder-local.mjs";
import { SCRATCH } from "../../container/coder-tools.mjs";

let runner = null;
endOnExit(() => runner);
const sent = [];
process.on("message", async (m) => {
  if (!m || typeof m !== "object") return;
  if (m.type === "init") {
    let i = 0;
    const steps = m.steps;
    const send = async (req) => {
      if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) return { message: { role: "assistant", content: '{"decision":"allow"}' }, usage: { in: 1, out: 1 } };
      sent.push(JSON.stringify(req));
      return steps[Math.min(i++, steps.length - 1)];
    };
    runner = await makeLocalRunner({ folder: m.folder, send, home: m.home, login: {}, env: { ...(process.platform === "win32" ? { ...process.env, USERPROFILE: m.home, CODER_LOCAL_RUNNER: "" } : {}), PATH: process.env.PATH, HOME: m.home, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false", ...(process.env.CODER_SCRATCH ? { CODER_SCRATCH: process.env.CODER_SCRATCH } : {}) }, platform: process.platform });
    process.send({ type: "ready", scratch: SCRATCH });
    return;
  }
  if (m.type === "turn") {
    const project = m.body.project;
    const t = await runner.call("POST", "/turn", { messages: [], rules: { allow: [] }, mode: "bypassPermissions", allowBypass: true, ...m.body });
    let st = null;
    for (let k = 0; k < 400 && !(st && st.result); k++) { st = (await runner.call("GET", "/state?project=" + project + "&since=0")).body; await new Promise((ok) => setTimeout(ok, 25)); }
    process.send({ type: "done", status: t.status, state: st, sent });
  }
});
