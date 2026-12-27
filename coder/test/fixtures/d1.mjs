// A D1 DATABASE ON A REAL SQLITE (node:sqlite), in the shape a Worker sees: prepare().bind(), batch() as one step. Made from the real
// migrations. `db.fail(n, how)`: the next n requests break, "before" they are done, or "after" (done, and the answer lost).
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
const DIR = new URL("../../migrations/alerts/", import.meta.url);
export function d1() {
  const sql = new DatabaseSync(":memory:"), log = []; let left = 0, how = "before", gate = Promise.resolve(), down = "";
  for (const f of readdirSync(DIR).filter((x) => x.endsWith(".sql")).sort()) sql.exec(readFileSync(new URL(f, DIR), "utf8"));
  const doIt = (s) => {
    if (s.args.some((a) => a === undefined)) throw new Error("D1_TYPE_ERROR: Type 'undefined' not supported for value 'undefined'");
    if (s.args.length > 100) throw new Error("D1_ERROR: too many SQL variables");
    const most = Math.max(0, ...[...s.text.matchAll(/\?(\d+)/g)].map((m) => +m[1])); if (most !== s.args.length) throw new Error("D1_ERROR: Wrong number of parameter bindings for SQL query. " + s.text);
    const st = sql.prepare(s.text), n = Object.fromEntries(s.args.map((v, i) => ["?" + (i + 1), v]));
    const before = sql.prepare("SELECT total_changes() AS n").get().n, results = s.args.length ? st.all(n) : st.all();
    return { success: true, results: results.map((r) => ({ ...r })), meta: { changes: sql.prepare("SELECT total_changes() AS n").get().n - before } };
  };
  const run = (list) => {
    // (One at a time, as D1 does, and never at once: whoever asks at the same moment really waits.)
    const p = gate.then(async () => {
      await new Promise((r) => setImmediate(r));
      if (down) throw new Error("D1_ERROR: " + down);
      const bad = left > 0 ? (left--, how) : ""; if (bad === "before") throw new Error("D1_ERROR: Network connection lost.");
      log.push(list.map((s) => s.text)); sql.exec("BEGIN");
      let out; try { out = list.map(doIt); sql.exec("COMMIT"); } catch (e) { sql.exec("ROLLBACK"); throw e; }
      if (bad === "after") throw new Error("D1_ERROR: Network connection lost.");
      return out;
    });
    gate = p.catch(() => {}); return p;
  };
  const stmt = (text, args = []) => ({ text, args, bind: (...a) => stmt(text, a), all: async () => (await run([{ text, args }]))[0], run: async () => (await run([{ text, args }]))[0], first: async () => (await run([{ text, args }]))[0].results[0] || null });
  return { prepare: (t) => stmt(t), batch: (l) => run(l), sql, log, fail: (n, h = "before") => { left = n; how = h; }, set down(v) { down = v; }, rows: (q, ...a) => sql.prepare(q).all(...a).map((r) => ({ ...r })) };
}
