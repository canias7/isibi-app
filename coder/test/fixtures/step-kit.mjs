// The agent's loop with a stand-in model, for the tests of what the tool line is drawn from: each step and its result.
const A = await import("../../container/coder-agent.mjs");
export const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 3, out: 2 } });
export const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: typeof args === "string" ? args : JSON.stringify(args) } });
export const ROOT = "/data/coder/projects/steps";
/** Runs `turns` (each a list of calls, or words) → { evs, steps, results, out, asked }. `answer(pid, card)`: the person at a card. */
export async function runSteps(turns, { deps = {}, opts = {}, answer = null } = {}) {
  const evs = [], asked = [];
  let n = 0;
  const cards = [];
  const all = {
    send: async (req) => { asked.push(req); const t = turns[n++]; return typeof t === "function" ? t(req) : Array.isArray(t) ? say("", t) : say(t || "Done."); },
    exec: async () => ({ code: 0, output: "" }), emit: (e) => { evs.push(e); if (e.type === "permission") cards.push(e); },
    here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "steps", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p), toolSearch: "false",
    ...(answer ? { ask: async (pid) => answer(pid, cards.at(-1)) } : {}),
    ...deps,
  };
  const out = await A.runCoder(all, { text: "go", mode: "auto", rules: { allow: [], ask: [], deny: [] }, ...opts });
  return { evs, out, asked, steps: evs.filter((e) => e.type === "bash"), results: evs.filter((e) => e.type === "result") };
}
/** What is wrong with the record: a step without its end, an end without its step, two of either. */
export function wrongSteps(evs) {
  const steps = new Map(), ends = new Map(), bad = [];
  for (const e of evs) {
    if (e.type === "bash") { if (steps.has(e.id)) bad.push("two steps " + e.id); if (!e.id) bad.push("a step with no id"); steps.set(e.id, e); }
    if (e.type === "result") { if (!steps.has(e.id)) bad.push("an end with no step " + e.id + ": " + e.output); if (ends.has(e.id)) bad.push("two ends " + e.id + ": " + ends.get(e.id).output + " | " + e.output); if (!Number.isInteger(e.code)) bad.push("no code " + e.id); ends.set(e.id, e); }
  }
  for (const id of steps.keys()) if (!ends.has(id)) bad.push("no end " + id);
  return bad;
}
