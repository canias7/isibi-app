// THE WORKFLOWS' AUDIT (2026-12-18): publishing and deploying only from main, least access, no unpinned third-party action
// with the live keys, a live deploy that never answers fails, and the release notes say what was really signed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = (p) => readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const job = (y, name) => { const from = y.indexOf("\n  " + name + ":\n"); assert.ok(from > 0, name); const rest = y.slice(from + 1); const next = rest.slice(1).search(/\n  [a-z][a-z-]*:\n/); return next > 0 ? rest.slice(0, next + 1) : rest; };

test("WA1 the desktop publish runs only from main: the job's own condition and a first step that stops any other ref", () => {
  const y = read(".github/workflows/build-desktop.yml");
  const p = job(y, "publish");
  assert.match(p, /\n    if: \$\{\{ inputs\.publish && github\.ref == 'refs\/heads\/main' \}\}\n/);
  const first = p.slice(p.indexOf("    steps:\n"));
  assert.match(first, /^    steps:\n      - name: Publish only from main\n        if: github\.ref != 'refs\/heads\/main'\n[\s\S]*?exit 1\n/);
  assert.ok(p.indexOf("Publish only from main") < p.indexOf("gh release create"), "the check comes before any release");
  assert.ok(p.indexOf("Publish only from main") < p.indexOf("desktop/latest.json"), "and before the download links change");
});

test("WA2 least access: read only at the top of each changed workflow; write only on the job that makes the release", () => {
  for (const f of ["build-desktop", "deploy-coder", "list-old-stuff", "delete-accounts", "delete-cloud-chats", "delete-cloud-memory", "delete-local-chats"]) {
    const y = read(".github/workflows/" + f + ".yml");
    const top = y.slice(0, y.indexOf("\njobs:\n"));
    assert.match(top, /\npermissions:\n  contents: read\n/, f);
  }
  const d = read(".github/workflows/build-desktop.yml");
  assert.equal((d.match(/contents: write/g) || []).length, 2);
  assert.match(job(d, "publish"), /\n    permissions:\n      contents: write\n/);
  assert.match(job(d, "publish-mac"), /\n    if: \$\{\{ inputs\.publish && github\.ref == 'refs\/heads\/main' \}\}\n[\s\S]*\n    permissions:\n      contents: write\n/);
  for (const b of ["build-windows", "build-mac"]) assert.doesNotMatch(job(d, b), /contents: write/);
});

test("WA3 the signing secrets go into GITHUB_ENV in the NAME<<END form with line breaks taken out; the notes say what was signed", () => {
  const y = read(".github/workflows/build-desktop.yml");
  assert.doesNotMatch(y, /echo "(WIN_)?CSC_LINK=\$/, "no one-line NAME=value for the certificates");
  assert.match(y, /env_put\(\) \{ \{ echo "\$1<<GOFARTHER_ENV_END"; printf '%s\\n' "\$2"; echo "GOFARTHER_ENV_END"; \} >> "\$GITHUB_ENV"; \}/);
  assert.match(y, /env_put CSC_LINK "\$\(printf '%s' "\$A" \| tr -d '\\r\\n '\)"/);
  assert.match(y, /env_put WIN_CSC_LINK "\$\(printf '%s' "\$C" \| tr -d '\\r\\n '\)"/);
  // Each build says what it signed; the publish reads both into the notes, never a fixed "Not signed yet".
  assert.match(y, /coder\/desktop\/dist\/signed-mac\.txt/);
  assert.match(y, /coder\/desktop\/dist\/signed-windows\.txt/);
  assert.match(y, /cp "\$RUNNER_TEMP\/signed\.txt" "dist\/signed-\$\{\{ matrix\.name \}\}\.txt"/);
  const pub = job(y, "publish");
  assert.match(pub, /SIGNING="\$\(cat out\/signed-windows\.txt/);
  assert.match(pub, /--notes "Go Farther \(Coder\) desktop app\. \$SIGNING /);
  assert.match(job(y, "publish-mac"), /MAC="\$\(cat out\/signed-mac\.txt/);
  assert.doesNotMatch(pub, /--notes "[^"]*Not signed yet/);
  // The four outcomes are all written.
  for (const s of ["Mac: signed with a Developer ID certificate", "and notarized by Apple.", "Windows: signed with a code-signing certificate.", "Mac: not signed yet", "Windows: not signed yet"]) assert.ok(y.includes(s), s);
});

test("WA4 the deploy: live only from refs/heads/main (a tag named main does not pass); no third-party action; a live deploy that never answers fails", () => {
  const y = read(".github/workflows/deploy-coder.yml");
  assert.match(job(y, "allowed"), /if: env\.TARGET == 'live' && github\.ref != 'refs\/heads\/main'\n/);
  assert.doesNotMatch(y, /ref_name/);
  // Every action in every workflow is GitHub's own (actions/...) or pinned to a full commit.
  for (const f of readdirSync(new URL("../../.github/workflows/", import.meta.url))) {
    const w = read(".github/workflows/" + f);
    for (const m of w.matchAll(/^\s*-?\s*uses: ([^\s]+)/gm)) assert.ok(m[1].startsWith("actions/") || /@[0-9a-f]{40}$/.test(m[1]), f + ": " + m[1]);
  }
  const d = job(y, "deploy");
  assert.match(d, /- name: "Live: its keys"\n\s+if: env\.TARGET == 'live'\n[\s\S]*?npx --yes wrangler@4\.107\.0 secret bulk "\$f"\n\s+rm -f "\$f"/);
  assert.match(d, /- name: Deploy Coder\n\s+if: env\.TARGET == 'live'\n\s+env:\n\s+CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}\n\s+CLOUDFLARE_ACCOUNT_ID: \$\{\{ secrets\.CLOUDFLARE_ACCOUNT_ID \}\}\n[\s\S]*?\n\s+npx --yes wrangler@4\.107\.0 deploy\n/);
  // The live keys' file holds the same five keys the action sent, and the two optional addresses of the feedback email (2026-12-22); since 2026-12-29 the admins' addresses, optional too.
  assert.match(d, /const n = \["XAI_API_KEY", "GITHUB_APP_CLIENT_SECRET", "CODER_TOKEN_KEY", "CODER_GITHUB_WEBHOOK_SECRET", "CODER_GITHUB_APP_PRIVATE_KEY", "FEEDBACK_EMAIL_TO", "FEEDBACK_EMAIL_FROM", "APNS_KEY_ID", "APNS_KEY_P8", "APNS_TEAM_ID", "FCM_SERVICE_ACCOUNT", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICES", "STRIPE_PUBLISHABLE_KEY", "ADMIN_EMAILS", "MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET"\];[^\n]*"\$f"\n\s+npx --yes wrangler@4\.107\.0 secret bulk "\$f"\n/);
  const check = d.slice(d.indexOf("- name: Check it answers"));
  assert.match(check, /if \[ "\$TARGET" = live \]; then echo "::error::\$SITE did not answer after 6 tries\."; exit 1; fi\n/);
});

test("WA5 the test copies can have keys of their own: a separate token seed and Grok key when those secrets exist, the live ones otherwise", () => {
  const y = read(".github/workflows/deploy-coder.yml");
  assert.match(y, /TEST_SEED: \$\{\{ secrets\.CODER_TEST_TOKEN_SEED \}\}\n\s+run: \|\n\s+if \[ "\$TARGET" = test \] && \[ -n "\$TEST_SEED" \]; then SEED="\$TEST_SEED"; fi\n/);
  assert.match(y, /XAI_API_KEY: \$\{\{ secrets\.CODER_TEST_XAI_API_KEY \|\| secrets\.XAI_API_KEY \}\}/);
  // The live keys step never reads the test secrets, but for Stripe's two test keys, and those only while the main site's trial with fake
  // money is on (2026-12-30: MADE_STRIPE_TRIAL comes from `stripe-test-setup.mjs live`; plan-trial-1230.test.mjs).
  const live = y.slice(y.indexOf('- name: "Live: its keys"'), y.indexOf("- name: Deploy Coder"));
  assert.deepEqual(live.match(/.*CODER_TEST_.*/g).map((l) => l.trim()), ["SECRET", "PUBLISHABLE"].map((k) => "STRIPE_" + k + "_KEY: ${{ env.MADE_STRIPE_TRIAL && secrets.CODER_TEST_STRIPE_" + k + "_KEY || !env.MADE_STRIPE_TRIAL && secrets.STRIPE_" + k + "_KEY || '' }}"));
});

test("WA6 every delete button deletes only when pressed on main", () => {
  for (const f of ["delete-accounts", "delete-cloud-chats", "delete-cloud-memory", "delete-local-chats"]) {
    const y = read(".github/workflows/" + f + ".yml");
    assert.match(y, /- name: "Delete runs only from main"\n\s+if: github\.event\.inputs\.mode == 'delete' && github\.ref != 'refs\/heads\/main'\n[\s\S]*?exit 1\n/, f);
    assert.match(y, /- name: "Delete it"\n\s+if: github\.event\.inputs\.mode == 'delete' && github\.event\.inputs\.confirm == 'DELETE' && github\.ref == 'refs\/heads\/main'\n\s+env:\n\s+CONFIRM: \$\{\{ github\.event\.inputs\.confirm \}\}\n/, f);
  }
  const old = read(".github/workflows/delete-old-stuff.yml");
  for (const j of ["delete", "model-server"]) assert.match(job(old, j), /github\.ref == 'refs\/heads\/main' \}\}\n/, j);
});

test("build-desktop: our own Mac only when its label is given, no label in the file, and the key's file is always removed", () => {
  const y = read(".github/workflows/build-desktop.yml"), b = job(y, "build-windows");
  assert.match(job(y, "build-mac"), /- os: \$\{\{ inputs\.mac_runner \|\| 'macos-latest' \}\}\n/);
  assert.match(y, /mac_runner:\n[^\n]*\n        type: string\n        default: ""\n/);
  assert.doesNotMatch(y, /self-hosted/);
  assert.match(b, /if: \$\{\{ always\(\) && matrix\.name == 'mac' \}\}\n        shell: bash\n        working-directory: \$\{\{ runner\.temp \}\}\n        run: rm -rf \.\/keys/);
});

test("build-desktop: Electron is unpacked once, before the tests that use it side by side", () => {
  const b = job(read(".github/workflows/build-desktop.yml"), "build-windows");
  const ci = b.indexOf("run: npm ci"), un = b.indexOf("run: node node_modules/electron/install.js"), t = b.indexOf("run: npm test");
  assert.ok(ci > 0 && ci < un && un < t);
});
