/**
 * A HELPER'S OWN CHAT FROM A CLOUD MACHINE (2026-12-30, "View transcript"; container/coder-helperlog.mjs makes it): only the fields the page
 * draws, each of them cut to a size, before it is handed on. null from a machine whose code is older: the page then has the steps' names.
 */
// (`earlier-<N>`: one kept from before; it runs under that id when Coder goes on with it.)
export const HELPER_ID = /^(?:h\d{1,6}|a[0-9a-f]{16}|agent-[0-9a-z-]{1,40}|earlier-\d{1,6})$/;
/** What GET ?output= takes: a command, a helper in the list, one by the id it runs under, or one kept from earlier. */
export const outputIdOk = (id) => /^job\d{1,6}$/.test(id) || HELPER_ID.test(id);
/** What Stop takes. */
export const stopIdOk = (id) => /^job\d{1,6}$/.test(id) || HELPER_ID.test(id);
const EVENTS_MAX = 800, MSG_MAX = 8_000;
const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : undefined), num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0), yes = (v) => (v === true ? true : undefined);
const KEEP = {
  task: (e) => ({ text: str(e.text, 21_000) || "", from: str(e.from, 80) }),
  user: (e) => ({ text: str(e.text, MSG_MAX) || "", qid: str(e.qid, 24), state: ["waiting", "read", "missed"].includes(e.state) ? e.state : "read" }),
  text: (e) => ({ text: str(e.text, 13_000) || "" }),
  note: (e) => ({ text: str(e.text, 700) || "" }),
  bash: (e) => ({ id: str(e.id, 120) || "", tool: str(e.tool, 60), verb: str(e.verb, 80), command: str(e.command, 4_100) || "", input: str(e.input, 4_100), shell: str(e.shell, 20), desc: str(e.desc, 200), chrome: str(e.chrome, 60), act: str(e.act, 60), monitor: yes(e.monitor) }),
  result: (e) => ({ id: str(e.id, 120) || "", code: Number.isInteger(e.code) ? e.code : 0, output: str(e.output, 4_100) || "", label: str(e.label, 200), ran: e.ran === false ? false : undefined, timedOut: yes(e.timedOut), background: yes(e.background), change: changeOf(e.change) }),
};
const changeOf = (c) => (c && typeof c === "object" && Array.isArray(c.lines) ? { kind: str(c.kind, 20), path: str(c.path, 300), lines: c.lines.slice(0, 200).map((l) => String(l).slice(0, 400)), big: yes(c.big) } : undefined);
export function helperChatOf(c) {
  if (!c || typeof c !== "object") return null;
  const head = { rev: str(c.rev, 20) || "", title: str(c.title, 200) || "", type: str(c.type, 80) || "", state: ["running", "done", "failed", "stopped"].includes(c.state) ? c.state : "done", startedAt: num(c.startedAt), ms: num(c.ms), canMessage: c.canMessage === true, canStop: c.canStop === true };
  if (c.same === true) return { ...head, same: true };
  if (!Array.isArray(c.events)) return null;
  return { ...head, cut: num(c.cut), events: c.events.filter((e) => e && typeof e === "object" && Object.hasOwn(KEEP, e.type)).slice(-EVENTS_MAX).map((e) => ({ type: e.type, ...KEEP[e.type](e), ...(num(e.at) ? { at: num(e.at) } : {}) })) };
}
/** The person's message to a helper, as it came from the page: { helper, message, qid } or { error }. The machine says whether it still runs. */
export function helperMessageOf(body) {
  const helper = String(body.helper || ""), message = typeof body.message === "string" ? body.message.trim() : "", qid = String(body.qid || "");
  if (!HELPER_ID.test(helper)) return { error: "no such helper" };
  if (!message || !/^q[0-9a-z]{6,20}$/.test(qid)) return { error: "Write a message first." };
  if (message.length > MSG_MAX) return { error: "That message is too long. Keep it under " + MSG_MAX.toLocaleString("en-US") + " characters." };
  return { helper, message, qid };
}
