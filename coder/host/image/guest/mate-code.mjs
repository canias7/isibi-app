// THE NEWEST CODE FOR MATE'S COMPUTER TOO (2026-12-25). Coder's computers take the website's signed code by themselves
// (code-updates.mjs, through container/coder-hub.mjs); Mate's had to wait for a new image. Its service is one program, started by
// agent.mjs, so this says which code that runs: the image's own, or the newest that was checked and started once here.
//
// A JOB IS NEVER CUT SHORT: the service moves to newer code only when it says that nothing runs, nothing is unsaved, and nobody
// asked it for anything for `idleMs`. Newer code that ends twice right after its start is not used again, and the one before it is.
import { spawn as realSpawn } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const SWAP_IDLE_MS = 4 * 60_000, QUICK_MS = 10_000;
/** `code`: codeUpdates(…). `says`: the file the service's /busy shows (container/server.mjs), for `gloopy-host status`. */
export function mateCode({ code, key, url = "http://127.0.0.1:8080", env, says = "", tryPort = 18190, tryMs = 60_000, spawnFn = realSpawn, fetchFn = fetch, node = process.execPath, log = () => {} }) {
  const not = new Set(), quick = new Map();
  let runs = code.image, release = () => {}, told = "";
  const ask = (at, k) => fetchFn(at + "/busy", { headers: { "x-coder-key": k }, signal: AbortSignal.timeout(4000) }).then((r) => (r.ok ? r.json() : null), () => null);
  function say() {
    const text = JSON.stringify({ ...code.status(), running: { [runs]: 1 } });
    if (!says || text === told) return;
    try { writeFileSync(says + ".new", text, { mode: 0o644 }); renameSync(says + ".new", says); told = text; } catch { /* only not shown */ }
  }
  /** Does it start? One practice service with folders and a key of its own, which go with it. */
  async function practice(use) {
    const at = mkdtempSync(join(tmpdir(), "mate-try-")), own = randomBytes(24).toString("hex"), e = { ...env, CODER_CONTROL_KEY: own, CODER_PORT: String(tryPort), CODER_DATA: join(at, "data"), CODER_STATE: join(at, "state"), CODER_AGENT_DIR: join(at, "agents"), CODER_CODE_AT: use ? use.dir : "" };
    delete e.GLOOPY_SCREEN; delete e.CODER_CODE_SAYS;
    for (const d of ["data", "state", "agents"]) mkdirSync(join(at, d));
    const child = spawnFn(node, [use ? use.server : env.MATE_OWN], { cwd: at, env: e, stdio: "ignore" });
    let over = false; const gone = new Promise((ok) => { const end = () => { over = true; ok(); }; child.once("exit", end); child.once("error", end); });
    try {
      for (const until = Date.now() + tryMs; !over && Date.now() < until;) { if (await ask("http://127.0.0.1:" + tryPort, own)) return true; await new Promise((ok) => setTimeout(ok, 250)); }
      return false;
    } finally { if (!over) child.kill("SIGKILL"); await gone; rmSync(at, { recursive: true, force: true }); }
  }
  code.onTry(async (use) => {
    if ((await practice(use)) || (await practice(use))) return true;
    // (Does the code that works start now? If not either, this computer is too busy to tell.)
    if (await practice(code.pick(not))) return false;
    throw new Error("this machine could start nothing");
  });
  return {
    /** What the service starts with now: { version, dir, server }, or null for the image's own. */
    next() { const use = code.pick(not); release(); release = use ? code.hold(use.version) : () => {}; runs = use ? use.version : code.image; say(); return use; },
    /** The service ended after `ms`. */
    ended(ms) {
      if (runs === code.image || ms >= QUICK_MS) return void quick.delete(runs);
      const n = (quick.get(runs) || 0) + 1; quick.set(runs, n);
      if (n >= 2) { const v = runs; not.add(v); log("the new code " + v + " ends right after its start: back to the one before"); code.failed(v, "a"); code.failed(v, "b"); }
    },
    /** Every half minute: is there newer code, and may the service move to it? true: end it now, it starts on the newest. */
    async look() {
      await code.tick(); say();
      if (code.version === runs || not.has(code.version)) return false;
      const b = await ask(url, key);
      return !!b && b.busy === false && !(b.unsaved > 0) && !(b.background > 0) && !(b.untold > 0) && Number(b.idleMs) >= SWAP_IDLE_MS;
    },
  };
}
