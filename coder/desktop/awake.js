// KEEP COMPUTER AWAKE (2026-12-15; the reference app's desktop-scheduled-tasks.md: "If your computer sleeps through a scheduled
// time, the run is skipped. To prevent idle-sleep, turn on Keep computer awake in Settings > Desktop app ... Closing the
// laptop lid still puts it to sleep.").
//
// One switch for this computer, kept in the app's data folder (keep-awake.json), off unless turned on. While it is on and the
// app is open, Electron's powerSaveBlocker holds "prevent-app-suspension": the computer doesn't go to sleep when it is idle
// (the screen may still turn off); closing the lid or choosing Sleep still sleeps it, and quitting the app lets it sleep.
"use strict";

const fs = require("node:fs");
const path = require("node:path");

/** `blocker`: Electron's powerSaveBlocker (start(type) → id, stop(id), isStarted(id)). */
function makeAwake({ file, blocker }) {
  let on = false, id = null, saved = true;
  try { on = JSON.parse(fs.readFileSync(file, "utf8")).on === true; } catch { on = false; }
  const holding = () => id !== null && !!blocker && (typeof blocker.isStarted !== "function" || blocker.isStarted(id));
  const apply = () => {
    if (!blocker) return;
    if (on && !holding()) { try { id = blocker.start("prevent-app-suspension"); } catch { id = null; } }
    if (!on && id !== null) { try { blocker.stop(id); } catch { /* already gone */ } id = null; }
  };
  apply();
  // (`holding`: the computer took it. `saved: false`: when the choice could not be written, so it lasts until the app quits.)
  const state = () => ({ on, holding: holding(), ...(saved ? {} : { saved: false }) });
  return {
    get: state,
    set(v) {
      on = v === true;
      try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ on })); saved = true; } catch { saved = false; /* this run only */ }
      apply();
      return state();
    },
    /** The app is quitting: the hold ends with it. */
    stop() { if (id !== null && blocker) { try { blocker.stop(id); } catch { /* gone */ } } id = null; },
  };
}

module.exports = { makeAwake };
