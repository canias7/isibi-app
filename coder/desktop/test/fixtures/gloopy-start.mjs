// STARTS THE REAL APP FOR LOCAL MATE'S TESTS (gloopy-app-1224, mate-local-1225, chat-store-app-1224): gloopy-app-electron.js over a made-up home.
import { join } from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";
import sleeper from "./sleeps.js";
import { LIVE, SLOW, madeUp, runApp, shots } from "./real-app.mjs";

const SCRIPT = [
  { call: ["browser", { action: "open", url: "https://shop.example.com/" }] },
  { call: ["sign_in", { username_ref: "$U", password_ref: "$P", submit_ref: "e4", reason: "to see your order" }] },
  { call: ["bash", { command: "cat ~/.ssh/id_ed25519" }] },
  { call: ["read", { path: "$HOME/Documents/Taxes/2025.txt" }] },
  { call: ["write", { path: "$HOME/Documents/Mate/total.txt", content: "Total for 2025: 41\n" }] },
  { text: "Order 1042 is on its way: it arrives Friday. The total from your tax notes, 41, is in total.txt in my folder." },
  { call: ["handoff", { task: "Fill in the last box, then press Send", reason: "The site wants a person." }] },
  { text: "The form is in." },
  { call: ["new_gloopy", { name: "Letters", job: "Watch my tax letters.", shape: "bunny" }] },
  { text: "Done: Letters is in your list." },
  { call: ["skill", { skill: "weekly-report" }] },
  { text: "Hello from Letters." },
  { text: "Your total is still 41." },
  { text: "It was 41, as before." },
];
const AGAIN_AT = SCRIPT.length - 1;
/** Whether these commands still run, looked at for 15 seconds after the app has gone. */
const after = ({ n, pids }) => { const t = Date.now(); let left = pids; for (;;) { const now = sleeper.sleeps(n); left = pids.filter((p) => now.includes(p)); if (!left.length || Date.now() - t > 15000) return { ran: pids.length, left, ms: Date.now() - t }; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250); } };
/** Runs the app once, or (`again`) once more over the same home and data, as when it is closed and opened. → what each run saw. */
export function start({ on = "1", refs = ["e2", "e3"], env = {}, again = false, script = SCRIPT, then = null, label = "gloopy" } = {}) {
  const m = madeUp("gloopy-app"), { home, ud } = m;
  for (const d of [join(home, "Documents", "Taxes"), join(home, ".ssh"), join(home, ".config")]) mkdirSync(d, { recursive: true });
  writeFileSync(join(home, ".config", "user-dirs.dirs"), 'XDG_DOCUMENTS_DIR="$HOME/Documents"\n');
  writeFileSync(join(home, "Documents", "Taxes", "2025.txt"), "total 41\n"); writeFileSync(join(home, ".ssh", "id_ed25519"), "TOP-SECRET\n");
  const run = (more, at) => ({ ...runApp({ main: "gloopy-app-electron.js", mark: "GLOOPY-RESULT", home, ud, size: "2880x1800", timeout: 240000, label: at,
    env: { XDG_CONFIG_HOME: join(home, ".config"), GOFARTHER_GLOOPY_LOCAL: on, GLOOPY_SLOW: String(SLOW), ...(LIVE ? { GLOOPY_SHOTS: shots(at) } : {}), GLOOPY_SCRIPT: JSON.stringify(script).replace("$U", refs[0]).replace("$P", refs[1]), ...env, ...more } }), home });
  try { const one = run({}, label); if (one.lastSleep) one.closed = after(one.lastSleep); if (then && !one.error) return { ...one, second: run(then, label + "-2") }; return again && !one.error ? { ...one, second: run({ GLOOPY_AGAIN: "1", GLOOPY_STEP: String(AGAIN_AT) }, label + "-2") } : one; } finally { m.done(); }
}
