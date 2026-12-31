// THE CONNECTORS ON THIS COMPUTER A CHAT IN A FOLDER WOULD HAVE, by name (2026-12-27; the Schedule page's New task lists them): the
// person's own, the folder's and the ones a plugin brings, read as a chat's runner reads them (local-mcp.mjs readServers, with the same
// trust and approvals) without starting any. Only one that is ready to start is given: not one switched off, rejected or still waiting
// for approval. No address, command or key leaves here.
import { existsSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { readChoices, readServers } from "./local-mcp.mjs";
import { localPlugins, pluginSyncFor, readPlugin, syncedLspIndex, syncedName, syncedOn, unpackedServers } from "./local-plugins.mjs";

/** The account's plugins whose files are on this computer: what a chat last unpacked. */
function synced(home, taken) {
  const sync = pluginSyncFor(home), out = [];
  for (const f of syncedLspIndex(home)) {
    const n = syncedName(f.id); if (!syncedOn(n, sync) || taken.has(n) || !existsSync(f.root)) continue;
    try { const p = readPlugin(home, f.id, f.root, { dataDir: f.data || "", starts: f.starts || null }), servers = Object.fromEntries(Object.entries(unpackedServers(p)).filter(([, v]) => typeof v.url !== "string" || v.filledHere === true)); if (Object.keys(servers).length) out.push({ id: f.id, plugin: p.plugin || n, root: f.root, data: p.data, servers }); } catch { /* a chat could not read it either */ }
  }
  return out;
}

/** → [{ name, title, plugin? }]: `name` is what a run is held to (local-mcp.mjs onlyOf), `title` what the page shows. */
export function connectorNames({ home, folder, env = process.env, choicesFile = "", trusted = false }) {
  let real = folder; try { real = realpathSync(folder); } catch { return []; }
  let mine = { plugins: [] }; try { mine = localPlugins(home, real); } catch { /* none of them */ }
  const own = new Set(mine.plugins.flatMap((p) => [String(p.plugin || "").toLowerCase(), String(p.id || "").split("@")[0].toLowerCase()]));
  const rows = readServers({ home, folder: real, env, plugins: [...mine.plugins, ...synced(home, own)], choices: readChoices(choicesFile), trusted: trusted === true }).filter((r) => r.status === "ready");
  const short = (r) => (r.plugin ? r.name.slice(("plugin:" + r.plugin + ":").length) : r.name), many = (t) => rows.filter((r) => short(r).toLowerCase() === t.toLowerCase()).length > 1;
  return rows.map((r) => ({ name: r.name, title: r.plugin && many(short(r)) ? short(r) + " (" + r.plugin + ")" : short(r), ...(r.plugin ? { plugin: r.plugin } : {}) }));
}
