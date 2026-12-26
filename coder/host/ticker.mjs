// GLOOPY'S HOST: THE EVERY-MINUTE TICK (2026-12-24). Coder's Worker has no timer of its own; this host tells it, once a
// minute and as soon as something changes (a computer free for somebody in line, a job that ended), to look at what waits:
// messages kept while there was no computer, schedules that are due, jobs to save. One tick at a time; what comes meanwhile
// goes with the next. The Worker takes each tick once, by its time (src/gloopy-cloud.mjs).
import { signAsk, TO_WORKER } from "../src/gloopy-link.mjs";

export const TICK_PATH = "/api/coder/gloopy-host";
export function makeTicker({ url, secret, everyMs, ready = () => [], fetchFn = fetch, now = Date.now, log = () => {}, timeoutMs = 240_000 }) {
  let timer = null, going = null, again = false, stopped = false, last = 0, told = "";
  const out = { ok: 0, failed: 0, lastOk: 0, why: "" };
  async function send() {
    // (Always later than the one before, also when two come in the same millisecond.)
    // (But never of a clock that was ahead and is put right: the Worker takes none from more than a minute ahead.)
    last = last - now() > 60_000 ? now() : Math.max(now(), last + 1);
    const body = JSON.stringify({ ready: ready().slice(0, 500) });
    const headers = { "content-type": "application/json", ...(await signAsk(secret, TO_WORKER, { method: "POST", path: TICK_PATH, body }, { now: last })) };
    const r = await fetchFn(url + TICK_PATH, { method: "POST", headers, body, signal: AbortSignal.timeout(timeoutMs) });
    const d = await r.json().catch(() => ({}));
    if (r.status !== 200) throw new Error("the Worker answered " + r.status + (d.why || d.error ? " (" + String(d.why || d.error).slice(0, 100) + ")" : ""));
    return d;
  }
  function tick() {
    if (stopped) return Promise.resolve();
    if (going) { again = true; return going; }
    going = send().then(
      (d) => { out.ok++; out.lastOk = now(); if (out.why) { out.why = ""; log("the Worker answers again"); } told = ""; return d; },
      (e) => { out.failed++; out.why = String(e.message || e).slice(0, 200); if (told !== out.why) { told = out.why; log("tick: " + out.why); } },
    ).finally(() => { going = null; if (again) { again = false; tick(); } });
    return going;
  }
  return { tick, state: out, start() { tick(); timer = setInterval(tick, everyMs); }, async stop() { stopped = true; clearInterval(timer); await going; } };
}
