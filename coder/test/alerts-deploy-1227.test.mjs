// THE ALERTS' DATABASE AT A DEPLOY (2026-12-27; alerts-db-config.mjs): made the first time, its tables brought up to date, its binding put into
// this run's settings, each deploy target with its own; and a token that may not use D1 never stops a deploy. No Cloudflare is asked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DATABASES, binding, withBinding, setUp } from "../alerts-db-config.mjs";
import { stripJsonc, testConfig, COPIES } from "../test-copy.mjs";
import { mailConfig } from "../feedback-mail-config.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8"), RAW = read("../wrangler.jsonc"), ID = "0b1c2d3e-1111-4222-8333-444455556666";
/** Wrangler, played: `there`: the databases Cloudflare has. */
const cloudflare = ({ there = [], list = null, create = null, migrate = true } = {}) => {
  const asked = [], run = async (a) => {
    asked.push(a.join(" "));
    if (a[1] === "list") return list ? list(asked) : { ok: true, out: "▲ a warning first\n" + JSON.stringify(there.map((name) => ({ uuid: ID, name })), null, 2) + "\n" };
    if (a[1] === "create") { if (create) return create; there.push(a[2]); return { ok: true, out: "made" }; }
    throw new Error("asked for " + a.join(" "));
  };
  return { asked, run, o: { wait: async () => {}, migrate: async (b) => { asked.push("migrate " + b.database_name); return { ok: migrate }; } } };
};

test("AC1 there already: found by its name, its tables brought up to date, never made again", async () => {
  const c = cloudflare({ there: ["other", DATABASES.live] }), r = await setUp(DATABASES.live, c.run, c.o);
  assert.deepEqual(r, { bind: { binding: "ALERTS_DB", database_name: "gofarther-alerts", database_id: ID, migrations_dir: "migrations/alerts" }, made: false }); assert.deepEqual(c.asked, ["d1 list --json", "migrate gofarther-alerts"]);
});

test("AC2 not there: made once, then the same", async () => {
  const c = cloudflare(), r = await setUp(DATABASES.test, c.run, c.o);
  assert.equal(r.made, true); assert.equal(r.bind.database_name, "gofarther-alerts-test"); assert.deepEqual(c.asked, ["d1 list --json", "d1 create gofarther-alerts-test", "d1 list --json", "migrate gofarther-alerts-test"]);
});

test("AC3 a token that may not use D1, or may not make one, or a first time that fails: the deploy goes on without it, and says why in one line", async () => {
  const no = { ok: false, out: "✘ [ERROR] A request to the Cloudflare API failed.\n  Authentication error [code: 10000]" };
  for (const [o, why] of [[{ list: () => no }, /may not use D1.*D1: Edit/], [{ create: no }, /may not make a D1 database/], [{ create: { ok: false, out: "limit reached" } }, /could not be made/], [{ migrate: false }, /tables could not be made/]]) { const c = cloudflare(o), r = await setUp(DATABASES.live, c.run, c.o); assert.match(r.without, why); assert.ok(!r.bind && !/\n/.test(r.without)); }
});

test("AC4 the database is there but can't be reached or brought up to date: the deploy stops, rather than go back to old files", async () => {
  const c = cloudflare({ there: [DATABASES.live], migrate: false }); assert.match((await setUp(DATABASES.live, c.run, c.o)).stop, /brought up to date/);
  const d = cloudflare({ list: () => ({ ok: false, out: "fetch failed" }) }); assert.match((await setUp(DATABASES.live, d.run, d.o)).stop, /did not say/); assert.equal(d.asked.length, 3, "asked three times");
  let n = 0; const e = cloudflare({ there: [DATABASES.live], list: () => (n++ ? { ok: true, out: JSON.stringify([{ uuid: ID, name: DATABASES.live }]) } : { ok: false, out: "502" }) }); assert.ok((await setUp(DATABASES.live, e.run, e.o)).bind);
});

test("AC5 the binding goes into wrangler.jsonc with its notes as they are, and from there into the feedback email's settings and each copy's; a copy never gets another's database", () => {
  const live = withBinding(RAW, binding(DATABASES.live, ID)), c = JSON.parse(stripJsonc(live)), { d1_databases, ...rest } = c;
  assert.equal(d1_databases[0].database_id, ID); assert.deepEqual(rest, JSON.parse(stripJsonc(RAW))); assert.match(live, /THE ALERTS' TIMER/); assert.throws(() => withBinding(live, binding("x", ID)), /not as expected/);
  assert.deepEqual(mailConfig(c, { FEEDBACK_EMAIL_TO: "a@example.com", FEEDBACK_EMAIL_FROM: "b@example.com" }).d1_databases, d1_databases);
  for (const [k, copy] of Object.entries(COPIES)) {
    assert.equal(copy.alerts, DATABASES[k]); assert.equal(testConfig(JSON.parse(stripJsonc(withBinding(RAW, binding(DATABASES[k], ID)))), copy).d1_databases[0].database_name, copy.alerts);
    assert.throws(() => testConfig(c, copy), /share the live Worker's alerts' database/); assert.equal(testConfig(rest, copy).d1_databases, undefined, "without one it is as before");
  }
  assert.equal(new Set(Object.values(DATABASES)).size, 3); assert.equal(rest.d1_databases, undefined, "no database is named in the repository");
});

test("AC6 the deploy does it before the settings are written, for the target that was picked", () => {
  const f = read("../../.github/workflows/deploy-coder.yml"), at = f.indexOf("node alerts-db-config.mjs live; else node alerts-db-config.mjs \"$COPY\"");
  assert.ok(at > 0 && at < f.indexOf("node feedback-mail-config.mjs") && at < f.indexOf("node test-copy.mjs")); assert.match(read("../alerts-db-config.mjs"), /WRANGLER = "wrangler@4\.107\.0"/);
});
