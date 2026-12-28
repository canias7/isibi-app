// THE TRIAL COPY OF THE APP (2026-12-28): a copy of coder/mobile, outside the repository, that opens the page this machine serves
// (server.mjs) in place of gofarther.dev. Only the copy's settings are changed; the real app's are only read. Run after `npm ci`:
//   node trial/copy.mjs <folder>        then, in that folder: npx cap sync android (or ios), and the ordinary build.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PORT } from "./server.mjs";
const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), REPO = path.resolve(HERE, "../..");
export const ADDRESS = "http://localhost:" + PORT;
/** The settings of the trial copy, from the real ones. */
export function trialConfig(c) { return { ...c, server: { ...c.server, url: ADDRESS, cleartext: true } }; }
/** Makes the copy at `to`, an empty or new folder outside the repository. */
export function makeCopy(to, { from = HERE, packages = true } = {}) {
  const at = path.resolve(to), up = path.dirname(at); mkdirSync(up, { recursive: true }); const real = path.join(realpathSync(up), path.basename(at)), repo = realpathSync(REPO);
  if (real === repo || real.startsWith(repo + path.sep) || repo.startsWith(real + path.sep)) throw new Error("The trial copy goes outside the repository: " + at);
  if (existsSync(real) && readdirSync(real).length) throw new Error("That folder is not empty: " + at);
  cpSync(from, real, { recursive: true, verbatimSymlinks: true, filter: (f) => (packages || !f.includes("node_modules")) && (!/[\\/](trial|test|store|build|\.gradle|DerivedData)$/.test(f.slice(from.length)) || f.includes("node_modules")) });
  const edit = (f, fn) => { const p = path.join(real, f), was = readFileSync(p, "utf8"), now = fn(was); if (now === was) throw new Error("Nothing to change in " + f); writeFileSync(p, now); };
  edit("capacitor.config.json", (s) => JSON.stringify(trialConfig(JSON.parse(s)), null, 2) + "\n");
  // (Both phones refuse a plain http address unless the app says it may open one on its own machine.)
  edit("android/app/src/main/AndroidManifest.xml", (s) => s.replace("<application\n", '<application\n        android:usesCleartextTraffic="true"\n'));
  edit("ios/App/App/Info.plist", (s) => s.replace("<dict>\n", "<dict>\n\t<key>NSAppTransportSecurity</key>\n\t<dict>\n\t\t<key>NSAllowsLocalNetworking</key>\n\t\t<true/>\n\t</dict>\n"));
  return real;
}
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) { if (!process.argv[2]) { console.log("Where to? node trial/copy.mjs <folder>"); process.exit(2); } console.log("The trial copy is in " + makeCopy(process.argv[2]) + " and opens " + ADDRESS); }
