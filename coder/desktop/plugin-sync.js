// THE ACCOUNT'S PLUGINS ON THIS COMPUTER (2026-12-09): Settings' switch for them in local chats, all at once or one at a time,
// as Claude Code's syncClaudeAiPlugins and "<name>@synced": false in enabledPlugins. Kept in ~/.coder/settings.json as
// `syncAccountPlugins: false` and enabledPlugins["<name>@synced"]: false; the runner reads them before each message
// (container/local-plugins.mjs pluginSyncFor, the same rules). Everything else in the file is kept as it is.
"use strict";
const fs = require("fs");
const path = require("path");

const NAME = /^[a-z0-9][a-z0-9_.-]{0,63}$/;
const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});

function makePluginSync({ home }) {
  const file = path.join(home, ".coder", "settings.json");
  const read = () => {
    if (!fs.existsSync(file)) return {};
    let j = null;
    try { j = JSON.parse(fs.readFileSync(file, "utf8")); } catch { j = null; }
    if (!j || typeof j !== "object" || Array.isArray(j)) throw new Error("~/.coder/settings.json could not be read as settings: fix it first, so nothing in it is lost.");
    return j;
  };
  const view = (j) => {
    const off = [];
    for (const [k, v] of Object.entries(obj(j.enabledPlugins))) if (v === false && /^[a-z0-9][a-z0-9_.-]{0,63}@synced$/i.test(k)) off.push(k.slice(0, -7).toLowerCase());
    return { all: j.syncAccountPlugins !== false, skills: j.syncAccountSkills !== false, off: [...new Set(off)].sort() };
  };
  return {
    /** → { all, off: [names] } */
    get() { try { return view(read()); } catch (e) { return { all: true, skills: true, off: [], error: String(e.message || e) }; } },
    /** `{ all: boolean }` or `{ name, on: boolean }` → the switches now. */
    set(change) {
      const c = obj(change), j = read();
      if (typeof c.all === "boolean") { if (c.all) delete j.syncAccountPlugins; else j.syncAccountPlugins = false; }
      // (The account's saved skills on this computer: `syncAccountSkills: false` stops them. 2026-12-09.)
      if (typeof c.skills === "boolean") { if (c.skills) delete j.syncAccountSkills; else j.syncAccountSkills = false; }
      if (typeof c.name === "string" && typeof c.on === "boolean") {
        const n = c.name.trim().toLowerCase().replace(/@synced$/, "");
        if (!NAME.test(n)) throw new Error("That is not a plugin name.");
        const e = { ...obj(j.enabledPlugins) };
        for (const k of Object.keys(e)) if (k.toLowerCase() === n + "@synced") delete e[k];
        if (!c.on) e[n + "@synced"] = false;
        if (Object.keys(e).length) j.enabledPlugins = e; else delete j.enabledPlugins;
      }
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(j, null, 2) + "\n");
      return view(j);
    },
  };
}
module.exports = { makePluginSync };
