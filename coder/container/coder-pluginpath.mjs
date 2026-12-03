// WHERE A PLUGIN'S FOLDER MAY BE (2026-12-02). On Coder's cloud machine every plugin is unpacked under /opt/coder-plugins
// (coder-pluginfiles.mjs). In a local chat, on the person's computer, the plugins are the ones they installed there, in their
// own plugin folders (local-plugins.mjs): the runner names those folders once (setLocalPluginHomes), and only they are accepted
// besides /opt/coder-plugins.
import { isAbsolute } from "node:path";

const LOCAL_HOMES = [];
/** The person's plugin folders, for a local chat's runner: absolute paths only. */
export function setLocalPluginHomes(list) {
  LOCAL_HOMES.length = 0;
  for (const d of Array.isArray(list) ? list : []) if (typeof d === "string" && isAbsolute(d) && !d.includes("\0")) LOCAL_HOMES.push(d.replace(/[\\/]+$/, ""));
}
/** Whether `p` is a plugin folder (or a file in one) Coder may use. */
export function pluginPathOk(p) {
  if (typeof p !== "string" || p.includes("\0") || /(^|[\\/])\.\.([\\/]|$)/.test(p)) return false;
  if (p.startsWith("/opt/coder-plugins/")) return true;
  return LOCAL_HOMES.some((h) => p === h || p.startsWith(h + "/") || p.startsWith(h + "\\"));
}
