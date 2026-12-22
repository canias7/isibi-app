import { updateJson } from "./coder-store.mjs";

/**
 * THE OWNER'S PERSONAL WORKFLOWS (2026-12-02; the reference workflows docs, "Save the workflow for reuse": a personal location
 * "available in every project, visible only to you", and "If a project workflow and a personal workflow share a name, the
 * project one runs"). In the cloud they are kept on the owner's account, the way personal rules are (coder-memory.mjs), as one
 * JSON file { name: script }, and every Coder job gets them (personalWorkflows) so they run as /<name> in any repository.
 *
 * Also: the saved workflow runs of a chat (its "wfrun" steps), sent back to the next job so a run can be relaunched on a fresh
 * machine ("In a cloud session ... saves the run's results with the session's conversation history").
 */
export const personalWorkflowsKey = (uid) => ["coder", uid, "workflows", "personal.json"].join("/");
export const WORKFLOW_NAME = /^[A-Za-z0-9][\w-]{0,79}$/;
export const WORKFLOW_SCRIPT_MAX = 200_000;
export const WORKFLOWS_MAX = 50;
export const WORKFLOWS_TOTAL_MAX = 1_000_000;
export const BUILTIN_NAMES = Object.freeze(["deep-research"]);
const RUN_SAVE_MAX = 90_000;

/** Good names and scripts only, within the caps (the first ones kept, in name order). */
export function cleanPersonalWorkflows(map) {
  const out = {};
  let total = 0, n = 0;
  if (!map || typeof map !== "object" || Array.isArray(map)) return out;
  for (const name of Object.keys(map).sort()) {
    const v = map[name];
    if (!WORKFLOW_NAME.test(name) || BUILTIN_NAMES.includes(name) || typeof v !== "string" || !v.trim() || v.length > WORKFLOW_SCRIPT_MAX) continue;
    if (n >= WORKFLOWS_MAX || total + v.length > WORKFLOWS_TOTAL_MAX) break;
    out[name] = v; total += v.length; n++;
  }
  return out;
}

export async function readPersonalWorkflows(bucket, uid) {
  try { const o = await bucket.get(personalWorkflowsKey(uid)); return o ? cleanPersonalWorkflows(JSON.parse(await o.text())) : {}; } catch { return {}; }
}

/** Saves (or, with "" as the script, removes) one personal workflow. → { ok, workflows } or { error }. */
export async function savePersonalWorkflow(bucket, uid, name, script) {
  if (!WORKFLOW_NAME.test(String(name || ""))) return { error: "A workflow's name is letters, digits, - and _ (at most 80)." };
  if (BUILTIN_NAMES.includes(name)) return { error: "/" + name + " is a built-in workflow's name." };
  if (typeof script !== "string") return { error: "A workflow is a script (text)." };
  if (script.length > WORKFLOW_SCRIPT_MAX) return { error: "A workflow's script can be up to " + WORKFLOW_SCRIPT_MAX.toLocaleString("en-US") + " characters." };
  // (Changed on the list as it is at the moment of writing, and never when it could not be read: a failed read was taken for
  // "none yet" and the save wrote only the new one over the rest. 2026-12-22.)
  let kept = {}, error = "";
  await updateJson(bucket, personalWorkflowsKey(uid), (v) => {
  const all = cleanPersonalWorkflows(v);
  if (script.trim()) all[name] = script; else delete all[name];
  kept = cleanPersonalWorkflows(all);
  if (script.trim() && kept[name] !== script) { error = "Your personal workflows are full (at most " + WORKFLOWS_MAX + ", " + WORKFLOWS_TOTAL_MAX.toLocaleString("en-US") + " characters in all)."; return undefined; }
  error = "";
  return kept;
  }, { fallback: {}, tries: 10 });
  if (error) return { error };
  if (!Object.keys(kept).length) await bucket.delete(personalWorkflowsKey(uid));
  return { ok: true, workflows: kept };
}

/** GET → { ok, workflows }; POST { name, script } saves one ("" removes it). */
export async function personalWorkflowsRoute(request, bucket, uid) {
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  if (request.method === "GET") return json({ ok: true, workflows: await readPersonalWorkflows(bucket, uid) });
  if (request.method !== "POST") return json({ error: "Personal workflows take GET or POST" }, 405);
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") return json({ error: "Send JSON." }, 400);
  const r = await savePersonalWorkflow(bucket, uid, b.name, b.script);
  return r.error ? json({ error: r.error }, 400) : json(r);
}

/** A chat's saved workflow runs from its steps, the newest of each run: [{ run, data }], at most 20. */
export function wfRunsFrom(events) {
  const by = new Map();
  for (const e of Array.isArray(events) ? events : []) if (e && e.type === "wfrun" && /^wf[-_]\d{1,6}$/.test(String(e.run)) && typeof e.data === "string" && e.data.length <= RUN_SAVE_MAX) { by.delete(e.run); by.set(e.run, e.data); }
  return [...by].slice(-20).map(([run, data]) => ({ run, data }));
}
