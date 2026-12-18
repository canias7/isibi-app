// THE OLD APP'S LEFTOVERS (2026-11-06, the audit): the "list old stuff" button
// must stay read only, and it now also lists DNS records, tunnels and which
// Workers still use the open model server or the old Supabase project.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ROOT = new URL("../../", import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), "utf8");

test("CD98 (2026-11-06, the audit) list old stuff stays read only, and shows DNS records, tunnels and who uses model.gofarther.dev", () => {
  const y = read(".github/workflows/list-old-stuff.yml");
  assert.doesNotMatch(y, /-X\s*(DELETE|POST|PUT|PATCH)\b|--request\s*(DELETE|POST|PUT|PATCH)\b/i, "no request that changes anything");
  assert.doesNotMatch(y, /wrangler[^\n]*\b(delete|deploy|put|create)\b/i, "no wrangler command that changes anything");
  assert.match(y, /\/dns_records\?per_page=500/);
  assert.match(y, /\/cfd_tunnel\?is_deleted=false/);
  assert.match(y, /select\(\.content \| tostring \| endswith\("\.cfargotunnel\.com"\)\)/, "addresses in every zone that point at a tunnel");
  assert.match(y, /\/cfd_tunnel\/\$\{t%%:\*\}\/configurations/, "each tunnel's own routes (counted)");
  assert.match(y, /grep -q 'model\\\.gofarther\\\.dev'/);
  assert.match(y, /grep -q 'lkpfeqrelvziltfwpuxi'/);
  // Yes or no only: never the Worker's code or its variables.
  assert.match(y, /echo "worker \$w: model\.gofarther\.dev=\$m  gofarther-ai-supabase=\$s"/);
  assert.doesNotMatch(y, /echo "\$text"|printf '%s\\n' "\$text"/);
});

test("CD99 (owner 2026-11-06, \"Do 1\") DELETE MODEL SERVER deletes only model.gofarther.dev and its tunnel; DELETE OLD APP does not", () => {
  const y = read(".github/workflows/delete-old-stuff.yml");
  const job = (name) => { const from = y.indexOf("\n  " + name + ":\n"); assert.ok(from > 0, name); const rest = y.slice(from + 1); const next = rest.search(/\n  [a-z][a-z-]*:\n/); return next > 0 ? rest.slice(0, next) : rest; };
  const ms = job("model-server"), old = job("delete"), refused = job("refused");
  assert.match(ms, /if: \$\{\{ github\.event\.inputs\.confirm == 'DELETE MODEL SERVER' && github\.ref == 'refs\/heads\/main' \}\}/);
  assert.match(old, /if: \$\{\{ github\.event\.inputs\.confirm == 'DELETE OLD APP' && github\.ref == 'refs\/heads\/main' \}\}/);
  assert.match(refused, /\(github\.event\.inputs\.confirm != 'DELETE OLD APP' && github\.event\.inputs\.confirm != 'DELETE MODEL SERVER'\) \|\| github\.ref != 'refs\/heads\/main'/);
  // Only the one name, never the zone's other records (mail, the site, coder.gofarther.dev).
  assert.match(ms, /dns_records\?name=model\.gofarther\.dev"/);
  assert.equal((ms.match(/-X DELETE/g) || []).length, 3, "the record, the tunnel's connections, the tunnel");
  assert.match(ms, /-X DELETE -H "\$H" "\$API\/zones\/\$ZONE\/dns_records\/\$id"/);
  assert.doesNotMatch(ms, /wrangler|old-stuff\/|branches|r2\/buckets|neon/i);
  // The tunnel goes only when no other DNS record still points at it.
  assert.match(ms, /if \[ "\$n" != "0" \]; then echo "tunnel \$t: \$n other record\(s\) still use it, so it stays"; continue; fi/);
  assert.ok(ms.indexOf("dns_records/$id") < ms.indexOf("cfd_tunnel/$t\""), "the record goes first, then the tunnel");
});

test("CD100 (2026-12-18) list old stuff prints names and types only: no DNS content, no tunnel id, no tunnel route", () => {
  const y = read(".github/workflows/list-old-stuff.yml");
  assert.match(y, /\npermissions:\n  contents: read\n/);
  assert.doesNotMatch(y, /\.content \| tostring \| \.\[0:80\]/, "no record content");
  assert.doesNotMatch(y, /"tunnel  " \+ \.id/, "no tunnel id");
  assert.doesNotMatch(y, /"to-tunnel  "[^\n]*\+ \.content/, "no tunnel target");
  assert.doesNotMatch(y, /\.service/, "no route's service");
  assert.match(y, /"tunnel-routes  " \+ \$n \+ "  " \+ \(\(\.result\.config\.ingress \/\/ \[\]\) \| length \| tostring\)/);
  const d = read(".github/workflows/delete-old-stuff.yml");
  assert.doesNotMatch(d, /"found  "[^\n]*\.content/, "the model server job prints no record content");
});

test("CD101 (2026-12-18) delete old stuff: its own phrase, main only, named lists, and a red run when anything is left", () => {
  const y = read(".github/workflows/delete-old-stuff.yml");
  const from = y.indexOf("\n  delete:\n"), to = y.indexOf("\n  model-server:\n");
  const old = y.slice(from, to);
  assert.doesNotMatch(old, /gfs-\[a-z0-9-\]\+/, "no bucket picked by a pattern");
  assert.match(old, /\.github\/old-stuff\/r2-buckets\.txt/);
  assert.match(old, /gofarther-coder\|gofarther-coder-\*\) echo "::error::\$b is Coder's own bucket/);
  assert.doesNotMatch(old, /::warning::/, "a failure is an error, not a warning");
  const steps = old.split(/\n      - name: /).slice(1);
  assert.equal(steps.length, 7);
  for (const st of steps) {
    assert.match(st, /set -uo pipefail/, st.slice(0, 40));
    assert.match(st, /exit 1/, st.slice(0, 40));
  }
  for (const st of steps.slice(1)) assert.match(st, /\n        if: \$\{\{ !cancelled\(\) \}\}/, "each item is still tried after an earlier one failed");
  assert.match(old, /no SUPABASE_SERVICE_KEY secret: Supabase storage was not deleted"; exit 1/);
  assert.match(old, /no NEON_API_KEY secret: the Neon projects were not deleted"; exit 1/);
});
