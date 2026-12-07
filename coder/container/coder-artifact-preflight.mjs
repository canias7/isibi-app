/**
 * A PAGE'S preflight.js, AND THE CAPABILITY CARD'S LINES (2026-11-30, pages round 2).
 *
 * Claude Code's Artifact tool: "`preflight.js` at the artifact root is reserved: it runs against open pages when Claude publishes
 * updates, and it must be a JavaScript module of at most 8 KiB whose default export is a function, or the publish is refused."
 * Coder's pages have no open-viewer hook, so Coder runs it here, before the publish is sent, against the page being published:
 * in a worker thread with no environment variables, no fetch or sockets, no imports or require, small memory and a 2 second
 * limit. Its default export is called with { html, title, version }; the publish is refused when it throws, times out, or
 * returns (or resolves to) false, with what it said.
 */
import { Worker } from "node:worker_threads";

export const PREFLIGHT_MAX = 8 * 1024, PREFLIGHT_MS = 2000;
const NO = /\bimport\s*[\s("'{*\w]|\brequire\s*\(|\bprocess\b|\bglobalThis\s*\.\s*process\b/;
const WORKER = `
const { parentPort, workerData } = require("node:worker_threads");
for (const k of ["fetch", "WebSocket", "EventSource", "XMLHttpRequest", "Request", "Response", "Headers", "navigator"]) { try { delete globalThis[k]; } catch {} try { globalThis[k] = undefined; } catch {} }
(async () => {
  try {
    const m = await import("data:text/javascript;base64," + Buffer.from(workerData.src, "utf8").toString("base64"));
    if (typeof m.default !== "function") { parentPort.postMessage({ bad: "must have a default export that is a function" }); return; }
    const out = await m.default(workerData.ctx);
    parentPort.postMessage(out === false ? { no: "it returned false" } : out && typeof out === "object" && out.ok === false ? { no: String(out.message || out.reason || "it returned ok: false").slice(0, 300) } : { ok: true });
  } catch (e) { parentPort.postMessage({ no: "it threw: " + String((e && e.message) || e).slice(0, 300) }); }
})();
`;
/** Run it: -> "" when the publish may go on, or the refusal's line. */
export async function runPreflight(src, ctx, { ms = PREFLIGHT_MS } = {}) {
  const text = String(src || "");
  const refuse = (why) => "error: preflight.js " + why + ". Nothing was published.";
  if (Buffer.byteLength(text, "utf8") > PREFLIGHT_MAX) return refuse("is " + Buffer.byteLength(text, "utf8") + " bytes; it must be a JavaScript module of at most 8 KiB");
  if (!/\bexport\s+default\b/.test(text)) return refuse("must be a JavaScript module whose default export is a function");
  if (NO.test(text)) return refuse("may not import modules, call require or use process");
  return await new Promise((resolve) => {
    let w;
    try { w = new Worker(WORKER, { eval: true, workerData: { src: text, ctx: { html: String(ctx.html || ""), title: String(ctx.title || ""), version: Number(ctx.version) || 0, ...(ctx.open === true ? { open: true, next: String(ctx.next || "") } : {}) } }, env: {}, resourceLimits: { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 16, stackSizeMb: 4 } }); }
    catch (e) { resolve(refuse("could not be run (" + String((e && e.message) || e).slice(0, 200) + ")")); return; }
    const t = setTimeout(() => { w.terminate().catch(() => {}); resolve(refuse("did not finish within " + ms / 1000 + " seconds")); }, ms);
    w.once("message", (m) => { clearTimeout(t); w.terminate().catch(() => {}); resolve(m && m.ok ? "" : m && m.bad ? refuse(m.bad) : refuse("stopped the publish: " + ((m && m.no) || "it failed"))); });
    w.once("error", (e) => { clearTimeout(t); resolve(refuse("stopped the publish: it threw: " + String((e && e.message) || e).slice(0, 300))); });
  });
}

/** What each capability lets the page do, one line each, for the owner's card (the capability skill's meanings). */
export const CAPABILITY_MEANINGS = Object.freeze({
  db: "keeps a small shared database every viewer sees",
  downloads: "hands the viewer a file to save",
  user: "knows who is viewing",
  state: "remembers what people do on it, shared between viewers",
  artifact: "saves new versions of itself when edited in place",
  sample: "asks Coder a question of its own",
  assets: "stores files people add",
  mcp: "calls your connected connectors' tools",
  device: "uses the viewer's camera, microphone, location, screen or motion, after they say yes",
});
/** The card's lines: [{ name, meaning }]. */
export const capabilityLines = (caps) => Object.keys(caps || {}).map((k) => ({ name: k, meaning: CAPABILITY_MEANINGS[k] || "a runtime capability" }));
