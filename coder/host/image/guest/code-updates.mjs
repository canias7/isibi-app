// THE NEWEST CODE, BY ITSELF (2026-12-24). A cloud machine's code comes with its image, so each fix needed the image built
// again by hand on the host. This, in the image, asks the website for the same signed bundle the desktop app takes
// (make-agent-bundle.mjs makes it on each deploy) and hands the newest good version to the hub (container/coder-hub.mjs), which
// starts each chat's service from it. So a deploy reaches the machines without anybody doing anything.
//
// WHAT IS CHECKED, by code of the image only (this file, agent-ota.js and the public key beside it; the hub, the init and
// guest/agent.mjs also always come from the image, never from a bundle):
//   - the signature, then the size and the SHA-256 (agent-ota.js, the desktop app's own checks). No key here: no updates;
//   - it was made later than the image's own code and than anything taken before: an older signed one is refused;
//   - it fits this image (`level`: container/coder-hub.mjs MACHINE_LEVEL);
//   - it starts: the hub starts one practice service with it before any chat gets it;
//   - each time a service starts: every file is still what was signed.
// Anything wrong and the version that works stays. One that turns out bad is never taken again; the one before it, or the
// image's own, is used, and status() says so.
//
// The files are root's (755 and 644), in the machine's own system, not in /data: the commands' user can't write them, a chat's
// service sees them read-only, and a new image, "update", "recover" and "reset" all start again from the image's own.
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const near = (f) => (existsSync(new URL("./" + f, import.meta.url)) ? "./" + f : "../../../desktop/" + f); // (in the image · in the repository)
const { makeAgentOta } = createRequire(import.meta.url)(near("agent-ota.js"));

export const EVERY_MS = 60 * 60_000, AFTER_WAKE_MS = 5 * 60_000, AFTER_FAIL_MS = 10 * 60_000;
/** Longer than this between two looks at the clock, and the machine was asleep. */
const SLEPT_MS = 150_000;
const ENTRY = "server.mjs", OWN = "the image's own";
/** The image's own code: which commit, and when it was made (image/build.sh). */
export const imageCode = (file = fileURLToPath(new URL("./code.json", import.meta.url))) => { try { const j = JSON.parse(readFileSync(file, "utf8")); return { version: String(j.version || "unknown"), made: Number(j.made) || 0 }; } catch { return { version: "unknown", made: 0 }; } };

/**
 * `site`: the website. `level`: this machine's. `onTry(f)`: f({ version, dir, server }) starts a practice service with it; true when it came up, false when it did not.
 * (`publicKey`, `fetchFn`, `now` are for tests; nothing outside this program can set them.)
 */
export function codeUpdates({ dir = "/var/lib/coder-code", site, level, image = imageCode(), publicKey, fetchFn = fetch, now = Date.now, log = () => {} }) {
  mkdirSync(dir, { recursive: true, mode: 0o755 });
  const file = join(dir, "state.json");
  // good: versions that started, the newest first · bad: { version: why } · newest: when the newest one taken was made
  let st = { good: [], bad: {}, newest: 0 };
  try { const j = JSON.parse(readFileSync(file, "utf8")); st = { good: Array.isArray(j.good) ? j.good.map(String) : [], bad: j.bad && typeof j.bad === "object" ? j.bad : {}, newest: Number(j.newest) || 0 }; } catch { /* a new machine */ }
  const save = () => { try { writeFileSync(file + ".new", JSON.stringify(st), { mode: 0o644 }); renameSync(file + ".new", file); } catch (e) { log("the code's record was not saved: " + e.message); } };
  const failedIn = new Map(); // version → the chats that did not start with it
  let alone = "";
  let say = "", tryOut = async () => true;
  const tell = (s) => { if (s && s !== say) log(s); say = s; };
  let refused = false; // (the site answered well; its version is only not for us)
  const no = (why) => { refused = true; throw new Error(why); };

  const ota = makeAgentOta({
    dir, bundled: "", server: site, fetchFn, now, log: () => {}, ...(publicKey === undefined ? {} : { publicKey }), entry: ENTRY, mustSign: true, keepSigned: true,
    keepAlso: () => st.good,
    accept(m, data) {
      if (m.version === image.version) no(OWN);
      if (Object.hasOwn(st.bad, m.version)) no(st.bad[m.version]);
      // (Before the download these are only what the site says; after it, they are from inside the signed bundle.)
      const from = data || m, made = Number(from.made), needs = Number(from.level);
      if (data && !(Number.isSafeInteger(made) && made > 0)) no("it does not say when it was made");
      // (The very same one again is not older: its unpacking may have been cut short.)
      if (made <= image.made || made < st.newest) no("it is older than the code here");
      if (data ? needs !== level : needs > level) no(needs > level ? "it needs a newer image: build the image again" : "it is not for a machine of this kind");
      if (data) { st.newest = made; save(); }
    },
  });

  const drop = (v, why) => {
    st.good = st.good.filter((x) => x !== v); st.bad[v] = why;
    for (const old of Object.keys(st.bad).slice(0, -20)) delete st.bad[old];
    alone = ""; save(); tell("the new code " + v + " is not used (" + why + "); using " + (st.good[0] || "the image's own"));
    if (!ota.inUse().includes(v)) rmSync(join(dir, v), { recursive: true, force: true });
  };
  /** What a service started now runs: { version, dir }, or null for the image's own. `not`: versions passed over. */
  function pick(not = new Set()) {
    for (const v of [...st.good]) {
      if (not.has(v)) continue;
      const why = ota.recheck(v);
      if (!why) return { version: v, dir: join(dir, v), server: join(dir, v, ENTRY) };
      drop(v, "its files are not what was signed: " + why);
    }
    return null;
  }

  let looking = null, lastLook = 0, lastTick = 0, failed = false;
  /** Asks the site now, and tries out what is new. Never throws. */
  const look = () => (looking ||= (async () => {
    lastLook = now(); refused = false;
    const r = await ota.check(), v = ota.script().version; // ("bundled": nothing taken yet)
    failed = !!r.error && !refused;
    if (v !== "bundled" && !st.good.includes(v) && !Object.hasOwn(st.bad, v)) {
      // (Just taken, or the machine stopped while it was tried.)
      // (`tryOut` throws when it can't tell: tried again in ten minutes.)
      const why = ota.recheck(v) || ((await tryOut({ version: v, dir: join(dir, v), server: join(dir, v, ENTRY) })) ? "" : "it does not start");
      if (why) return drop(v, why);
      st.good = [v, ...st.good].slice(0, 2); save();
      say = alone = ""; log("new code " + v + ": the next jobs use it");
      return;
    }
    const bad = Object.hasOwn(st.bad, r.version) ? st.bad[r.version] : Object.values(st.bad).includes(r.error) ? r.error : "";
    if (bad) say = "the site's newest code is not used (" + bad + ")"; // (told in the log when it was found)
    else if (!r.error || r.error === OWN) say = "";
    else tell("no new code: " + r.error.replace("signature: ", "signature "));
  })().catch((e) => { failed = true; tell("no new code: " + e.message); }).finally(() => { looking = null; }));
  /** Called every half minute: asks on starting, soon after waking, and once an hour. */
  function tick() {
    const t = now(), slept = lastTick > 0 && t - lastTick > SLEPT_MS;
    lastTick = t;
    const wait = slept ? AFTER_WAKE_MS : failed ? AFTER_FAIL_MS : EVERY_MS;
    return lastLook && t >= lastLook && t - lastLook < wait ? null : look();
  }

  return {
    pick, look, tick,
    onTry(f) { tryOut = f; },
    image: image.version,
    /** The version the next service gets, without looking at its files. */
    get version() { return st.good[0] || image.version; },
    hold: (v) => ota.hold(join(dir, v, ENTRY)),
    /**
     * `chat`'s service did not start with `v`, and did with the one before it. One chat alone may have something in its own files that
     * does it, and only that chat stays on the older code; a second one, and it is the code.
     */
    failed(v, chat) {
      if (!st.good.includes(v)) return;
      if (!failedIn.has(v)) failedIn.set(v, new Set());
      if (failedIn.get(v).add(chat).size >= 2) return drop(v, "two chats' services did not start with it");
      alone = "one chat stays on older code: its service did not start with " + v; log(alone);
    },
    status: () => { const note = [say, alone].filter(Boolean).join("; "); return { version: st.good[0] || image.version, image: image.version, ...(note ? { note } : {}) }; },
  };
}
