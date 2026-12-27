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

/** A rig's alerts, read and changed the same way whether they are kept in files or in the database (`db`). */
export function alertsOf(r, { db = null, key, due, uid = "u1" }) {
  if (db) r.env.ALERTS_DB = db;
  const file = () => (r.bucket.read(key) || { items: [] });
  return {
    list: () => (db ? db.rows("SELECT id, body FROM alerts WHERE side = 'mates' AND uid = ? ORDER BY rowid", uid).map((x) => { const c = db.rows("SELECT day, n FROM counters WHERE kind = 'read' AND id = ?", x.id)[0]; return { ...JSON.parse(x.body), ...(c ? { reads: { day: c.day, n: c.n } } : {}) }; }) : file().items),
    async set(f) {
      if (!db) { const d = file(); d.items.forEach(f); await r.bucket.put(key, JSON.stringify(d)); return; }
      for (const w of this.list()) { f(w); const { reads, ...x } = w; if (reads) db.sql.prepare("UPDATE counters SET day = ?, n = ? WHERE id = ? AND kind = 'read'").run(reads.day, reads.n, w.id); db.sql.prepare("UPDATE alerts SET body = ?, next = CASE WHEN next IS NULL THEN NULL ELSE ? END WHERE id = ?").run(JSON.stringify(x), Math.min(x.next || x.until, x.until), w.id); }
    },
    /** When the clock looks next, or null. */
    next: () => (db ? db.rows("SELECT MIN(next) AS n FROM alerts WHERE uid = ?", uid)[0].n : (r.bucket.read(due + uid + ".json") || { next: null }).next),
    /** Every one is due now. */
    async now() { await this.set((w) => { w.next = 1; }); if (!db) for (const [q] of [...r.bucket.m].filter(([q]) => q.startsWith(due))) await r.bucket.put(q, JSON.stringify({ ...r.bucket.read(q), next: 1 })); },
  };
}
