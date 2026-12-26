// HIDE MY SECRET KEYS FROM CONNECTORS (2026-12-19): the Connectors page's switch for this computer, kept in
// ~/.coder/settings.json as `hideSecretsFromConnectors: false` when off (on by default: the key is removed). The runner reads it
// each time a connector on this computer starts (container/connector-secret-env.mjs hideSecretsOn, the same rule). Everything
// else in the file is kept as it is.
"use strict";
const path = require("path");
const { readSettings, writeSettings } = require("./keep-file.js");

const KEY = "hideSecretsFromConnectors";

function makeConnectorSecrets({ home }) {
  const file = path.join(home, ".coder", "settings.json");
  const read = () => readSettings(file);
  return {
    /** → { hide } */
    get() { try { return { hide: read()[KEY] !== false }; } catch (e) { return { hide: true, error: String(e.message || e) }; } },
    /** `{ hide: boolean }` → { hide } now. */
    set(change) {
      const c = change && typeof change === "object" ? change : {};
      if (typeof c.hide !== "boolean") throw new Error("Say on or off.");
      const j = read();
      if (c.hide) delete j[KEY]; else j[KEY] = false;
      writeSettings(file, j);
      return { hide: j[KEY] !== false };
    },
  };
}
module.exports = { makeConnectorSecrets, KEY };
