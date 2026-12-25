// The desktop app's link rules (owner, 2026-11-06: the desktop app).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { isInsideApp, isSafeOutside, HOME, isPageLink } = createRequire(import.meta.url)("../links.js");

test("D1 the app's own pages and GitHub's sign-in stay in the window; everything else goes to the browser", () => {
  assert.equal(HOME, "https://gofarther.dev/");
  for (const u of ["https://gofarther.dev/", "https://gofarther.dev/api/coder/github/callback?code=1&state=2", "https://github.com/login/oauth/authorize?client_id=x", "https://github.com/login", "https://github.com/session", "https://github.com/sessions/two-factor/app", "https://github.com/apps/gofarther-coder/installations/new", "https://github.com/settings/installations/123"])
    assert.equal(isInsideApp(u), true, u);
  for (const u of ["https://github.com/canias7/testingforclaude/pull/7", "https://github.com/", "https://gofarther.dev.evil.com/", "http://gofarther.dev/", "https://evil.com/?https://gofarther.dev/", "https://user:pw@gofarther.dev/", "https://gofarther.dev:8443/", "javascript:alert(1)", "file:///etc/passwd", "not a url"])
    assert.equal(isInsideApp(u), false, u);
  assert.equal(isSafeOutside("https://docs.stripe.com"), true);
  assert.equal(isSafeOutside("mailto:a@b.c"), true);
  for (const u of ["file:///etc/passwd", "javascript:alert(1)", "smb://x/y", "vscode://x"]) assert.equal(isSafeOutside(u), false, u);
});

test("D2 the app is locked down: no Node in the page, sandboxed, single window, only notifications and copying allowed", async () => {
  const { readFileSync } = await import("node:fs");
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.match(main, /contextIsolation: true, sandbox: true, nodeIntegration: false/);
  assert.match(main, /requestSingleInstanceLock\(\)/);
  // (Notifications, copying, and the microphone for voice dictation on gofarther.dev's own page only: links.js mayAllow, test/mic.test.mjs.)
  assert.match(main, /done\(mayAllow\(permission, details, wc/);
  assert.match(readFileSync(new URL("../links.js", import.meta.url), "utf8"), /\["notifications", "clipboard-sanitized-write"\]\.includes\(permission\)/);
  assert.match(main, /\{ role: "editMenu" \}/, "copy and paste work on a Mac");
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.match(pkg.devDependencies.electron, /^\d+\.\d+\.\d+$/, "exact versions");
  assert.equal(pkg.build.mac.artifactName, "GoFarther-mac.${ext}");
  assert.equal(pkg.build.win.artifactName, "GoFarther-windows.${ext}");
  // Unsigned for now: ad-hoc signed so Apple Silicon Macs open it (after "Open Anyway"), and the page knows it is in the app.
  assert.equal(pkg.build.mac.identity, "-"); assert.equal(pkg.build.mac.hardenedRuntime, false);
  assert.match(main, /app\.userAgentFallback = app\.userAgentFallback \+ " GoFartherDesktop\/" \+ app\.getVersion\(\);/);
});

test("a page's own link opens in the computer's browser, not over the chat (2026-11-30)", () => {
  assert.equal(isPageLink("https://gofarther.dev/page/AbCdEfGhIjKlMnOpQrStUv"), true);
  assert.equal(isPageLink("https://gofarther.dev/pages"), false);
  assert.equal(isPageLink("https://gofarther.dev/page/short"), false);
  assert.equal(isPageLink("https://evil.com/page/AbCdEfGhIjKlMnOpQrStUv"), false);
});

test("D1b Connect GitHub's return to coder.gofarther.dev stays in the window (owner, 2026-12-10); nothing else there does", async () => {
  const { isAppPage } = createRequire(import.meta.url)("../links.js");
  for (const u of ["https://coder.gofarther.dev/api/coder/github/callback?code=abc&state=x.1.y", "https://coder.gofarther.dev/api/coder/connectors/callback?code=1&state=2", "https://coder.gofarther.dev/api/coder/gloopy-pay/callback?code=1&state=2", "https://login.link.com/auth?client_id=x", "https://accounts.shop.app/oauth/authorize?client_id=x"])
    assert.equal(isInsideApp(u), true, u);
  for (const u of ["https://coder.gofarther.dev/", "https://coder.gofarther.dev/api/coder/github/start", "https://app.link.com/activity/approve/x", "https://login.link.com.evil.com/auth", "https://coder.gofarther.dev/page/x", "http://coder.gofarther.dev/api/coder/github/callback", "https://coder.gofarther.dev.evil.com/api/coder/github/callback"])
    assert.equal(isInsideApp(u), false, u);
  assert.equal(isAppPage("https://coder.gofarther.dev/api/coder/github/callback?code=1"), false);
  // The Worker's return address must be one the app keeps inside.
  const { readFileSync } = await import("node:fs");
  const w = readFileSync(new URL("../../wrangler.jsonc", import.meta.url), "utf8");
  const pub = /"CODER_PUBLIC_URL":\s*"([^"]+)"/.exec(w)[1];
  assert.equal(isInsideApp(pub.replace(/\/+$/, "") + "/api/coder/github/callback?code=1&state=2"), true, pub);
});
