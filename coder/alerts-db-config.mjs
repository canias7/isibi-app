// THE ALERTS' DATABASE, MADE AND BROUGHT UP TO DATE AT A DEPLOY (2026-12-27; src/alerts-db.mjs, migrations/alerts/): `node alerts-db-config.mjs
// live` (or `test`, `jessica`), before the settings of that deploy are written. It finds Cloudflare D1's database of that name, makes it when
// it isn't there, applies the migrations it doesn't have yet, and adds the binding ALERTS_DB to the wrangler.jsonc of this checkout, which
// every settings file of the deploy is made from (test-copy.mjs, feedback-mail-config.mjs). Nothing is committed.
//
// A deploy never breaks the alerts:
//   - the token may not use D1, or the database can't be made the first time: no binding, one warning, and the deploy goes on. The alerts are
//     kept in files, as before, and Coder's alerts can't be made.
//   - the database is there (or Cloudflare doesn't say): the deploy stops. Without the binding the new version would go back to files that
//     are out of date; the version that runs now stays as it is.
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { stripJsonc } from "./test-copy.mjs";

export const DATABASES = Object.freeze({ live: "gofarther-alerts", test: "gofarther-alerts-test", jessica: "gofarther-alerts-jessica" });
export const BINDING = "ALERTS_DB", WRANGLER = "wrangler@4.107.0";
export const binding = (name, id) => ({ binding: BINDING, database_name: name, database_id: id, migrations_dir: "migrations/alerts" });
/** wrangler.jsonc's text with the binding in it, its comments as they are. */
export function withBinding(text, b) {
  const at = text.indexOf('"r2_buckets"');
  if (at < 0 || /"d1_databases"/.test(stripJsonc(text))) throw new Error("wrangler.jsonc is not as expected");
  const out = text.slice(0, at) + '"d1_databases": ' + JSON.stringify([b]) + ",\n  " + text.slice(at), c = JSON.parse(stripJsonc(out));
  if (JSON.stringify(c.d1_databases) !== JSON.stringify([b])) throw new Error("the binding did not go in");
  return out;
}
const NOT_ALLOWED = /\b10000\b|authentication error|not authorized|unauthorized|permission|forbidden/i;
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** `run(args)`: one wrangler command, { ok, out }. → { bind: { … } } or { without: why } or { stop: why }. */
export async function setUp(name, run, { migrate, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const find = async () => {
    let r;
    for (const ms of [0, 5000, 15000]) {
      if (ms) await wait(ms);
      r = await run(["d1", "list", "--json"]);
      if (r.ok) try { const l = JSON.parse(r.out.slice(r.out.indexOf("["), r.out.lastIndexOf("]") + 1)), x = l.find((d) => d && d.name === name); return { id: x ? String(x.uuid || x.database_id || "") : "" }; } catch { /* asked again */ }
      if (!r.ok && NOT_ALLOWED.test(r.out)) return { without: "this deploy's Cloudflare token may not use D1 (give it the permission “D1: Edit”)" };
    }
    return { stop: "Cloudflare did not say which D1 databases there are" };
  };
  let at = await find(), made = false; if (at.without || at.stop) return at;
  if (!at.id) {
    const r = await run(["d1", "create", name]); made = true; at = await find();
    if (at.stop || at.without || !at.id) return { without: NOT_ALLOWED.test(r.out) ? "this deploy's Cloudflare token may not make a D1 database (give it the permission “D1: Edit”)" : "the D1 database " + name + " could not be made" };
  }
  if (!ID.test(at.id)) return { stop: "the D1 database " + name + " has no id" };
  const b = binding(name, at.id), m = await migrate(b);
  if (!m.ok) return made ? { without: "the D1 database's tables could not be made" } : { stop: "the D1 database's tables could not be brought up to date" };
  return { bind: b, made };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const which = process.argv[2] || "", name = Object.hasOwn(DATABASES, which) ? DATABASES[which] : "", here = dirname(fileURLToPath(import.meta.url)), file = join(here, "wrangler.jsonc"), only = join(here, "wrangler.alerts.json");
  if (!name) { console.error("say which: " + Object.keys(DATABASES).join(", ")); process.exit(1); }
  const run = (args) => { const r = spawnSync("npx", ["--yes", WRANGLER, ...args], { cwd: here, encoding: "utf8", env: { ...process.env, CI: "1" }, timeout: 300_000 }); return { ok: r.status === 0, out: String(r.stdout || "") + (r.status === 0 ? "" : String(r.stderr || "")) }; };
  // (Settings of its own, with the database alone: the command needs nothing else.)
  const migrate = (b) => { writeFileSync(only, JSON.stringify({ name: "gofarther-alerts-tables", compatibility_date: "2026-07-02", d1_databases: [b] })); try { const r = run(["d1", "migrations", "apply", b.database_name, "--remote", "--config", "wrangler.alerts.json"]); if (!r.ok) console.log(r.out.slice(-1500)); return r; } finally { rmSync(only, { force: true }); } };
  const r = await setUp(name, run, { migrate });
  if (r.stop) { console.log("::error::The alerts' database: " + r.stop + ". Nothing was deployed; run this again."); process.exit(1); }
  if (r.without) console.log("::warning::Deploying without the alerts' database: " + r.without + ". Alerts are kept in files as before, and Coder's alerts can't be made.");
  else { writeFileSync(file, withBinding(readFileSync(file, "utf8"), r.bind)); console.log("The alerts' database: " + name + (r.made ? " (made now)" : "") + ", its tables up to date."); }
}
