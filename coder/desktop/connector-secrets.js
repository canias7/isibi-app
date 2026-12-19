// HIDE MY SECRET KEYS FROM CONNECTORS (2026-12-19): the Connectors page's switch for this computer, kept in
// ~/.coder/settings.json as `hideSecretsFromConnectors: false` when off (on by default: the key is removed). The runner reads it
// each time a connector on this computer starts (container/connector-secret-env.mjs hideSecretsOn, the same rule). Everything
// else in the file is kept as it is.
"use strict";
const fs = require("fs");
const path = require("path");

const KEY = "hideSecretsFromConnectors";

function makeConnectorSecrets({ home }) {
  const file = path.join(home, ".coder", "settings.json");
  const read = () => {
    if (!fs.existsSync(file)) return {};
    let j = null;
    try { j = JSON.parse(fs.readFileSync(file, "utf8")); } catch { j = null; }
    if (!j || typeof j !== "object" || Array.isArray(j)) throw new Error("~/.coder/settings.json could not be read as settings: fix it first, so nothing in it is lost.");
    return j;
  };
  return {
    /** → { hide } */
    get() { try { return { hide: read()[KEY] !== false }; } catch (e) { return { hide: true, error: String(e.message || e) }; } },
    /** `{ hide: boolean }` → { hide } now. */
    set(change) {
      const c = change && typeof change === "object" ? change : {};
      if (typeof c.hide !== "boolean") throw new Error("Say on or off.");
      const j = read();
      if (c.hide) delete j[KEY]; else j[KEY] = false;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(j, null, 2) + "\n");
      return { hide: j[KEY] !== false };
    },
  };
}
module.exports = { makeConnectorSecrets, KEY };
