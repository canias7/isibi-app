// The phone app's settings (owner, 2026-11-06: the phone apps).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const png = (f) => { const b = readFileSync(new URL("../" + f, import.meta.url)); assert.equal(b.toString("latin1", 1, 4), "PNG", f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test("M1 the app opens gofarther.dev, says it is the app, loads no other site inside it, and has an offline page", () => {
  const c = JSON.parse(read("capacitor.config.json"));
  assert.equal(c.appId, "dev.gofarther.app"); assert.equal(c.appName, "Go Farther");
  assert.equal(c.server.url, "https://gofarther.dev");
  // (2026-12-25: sign-in pages open in the browser sheet and come back as gofarther://, so no other site ever loads inside the app.)
  assert.equal(c.server.allowNavigation, undefined);
  assert.equal(c.server.errorPath, "offline.html"); assert.ok(existsSync(new URL("../www/offline.html", import.meta.url)));
  assert.match(c.appendUserAgent, /^GoFartherApp\/\d+\.\d+\.\d+$/, "the page hides its download buttons and handles links");
  assert.equal(c.server.cleartext, undefined, "never plain http");
  const pkg = JSON.parse(read("package.json"));
  for (const v of Object.values({ ...pkg.dependencies, ...pkg.devDependencies })) assert.match(v, /^\d+\.\d+\.\d+$/, "exact versions");
});

test("M2 the Android and iPhone projects are named Go Farther and use the </_ icons (2026-12-12; GF before)", () => {
  assert.match(read("android/app/src/main/res/values/strings.xml"), /<string name="app_name">Go Farther<\/string>/);
  assert.match(read("ios/App/App/Info.plist"), /<key>CFBundleDisplayName<\/key>\s*<string>Go Farther<\/string>/);
  assert.match(read("android/app/src/main/res/values/ic_launcher_background.xml"), /#1F1E1C/);
  assert.deepEqual(png("ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png"), [1024, 1024]);
  assert.deepEqual(png("android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png"), [192, 192]);
  // The iPhone icon has no see-through parts (Apple refuses those).
  const b = readFileSync(new URL("../ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png", import.meta.url));
  assert.equal(b[25], 2, "RGB, no transparency");
});

test("M3 TestFlight: the app answers Apple's encryption question once (standard HTTPS only), and the build button signs with an App Store Connect key, never storing it", () => {
  assert.match(read("ios/App/App/Info.plist"), /<key>ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/);
  const wf = readFileSync(new URL("../../../.github/workflows/build-mobile.yml", import.meta.url), "utf8");
  for (const s of ["APPLE_TEAM_ID", "APPLE_API_KEY_ID", "APPLE_API_ISSUER_ID", "APPLE_API_KEY_P8"]) assert.match(wf, new RegExp("secrets\\." + s));
  assert.match(wf, /-allowProvisioningUpdates -authenticationKeyPath/);
  assert.match(wf, /plutil -insert method -string app-store-connect "\$P"/);
  assert.match(wf, /- name: Remove the key\n\s+if: always\(\)/);
  assert.doesNotMatch(wf, /echo "\$P8"|cat .*AuthKey/, "the key is never printed");
});


test("M4 the Apple check: a real ES256 token Apple can verify; registers the app ID only when missing; says plainly when the app is not in App Store Connect", async () => {
  const { generateKeyPairSync, verify } = await import("node:crypto");
  const { appleToken, appleCheck } = await import("../scripts/apple-check.mjs");
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const key = privateKey.export({ type: "pkcs8", format: "pem" });
  const tok = appleToken({ kid: "KID123", iss: "ISS-UUID", key, now: 1_800_000_000_000 });
  const [h, p, s] = tok.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(h, "base64url")), { alg: "ES256", kid: "KID123", typ: "JWT" });
  assert.deepEqual(JSON.parse(Buffer.from(p, "base64url")), { iss: "ISS-UUID", iat: 1_800_000_000, exp: 1_800_000_900, aud: "appstoreconnect-v1" });
  assert.ok(verify("sha256", Buffer.from(h + "." + p), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url")), "the signature checks out");
  // Not registered, no app yet
  const calls = [];
  const fake = (state) => async (url, init) => {
    calls.push([init.method, url.replace("https://api.appstoreconnect.apple.com/v1", ""), init.body ? JSON.parse(init.body) : null]);
    assert.match(init.headers.authorization, /^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
    if (url.includes("/bundleIds?")) return new Response(JSON.stringify({ data: state.ids }));
    if (url.endsWith("/bundleIds")) return new Response(JSON.stringify({ data: { id: "B1" } }), { status: 201 });
    if (url.includes("/apps?")) return new Response(JSON.stringify({ data: state.apps }));
    return new Response("{}", { status: 404 });
  };
  const r1 = await appleCheck({ kid: "K", iss: "I", key, bundleId: "dev.gofarther.app", appName: "Go Farther", fetchFn: fake({ ids: [{ attributes: { identifier: "dev.gofarther.app.other" } }], apps: [] }), log: () => {} });
  assert.deepEqual(r1, { registered: true, appExists: false, created: false, createError: "" });
  assert.deepEqual(calls[1], ["POST", "/bundleIds", { data: { type: "bundleIds", attributes: { identifier: "dev.gofarther.app", name: "Go Farther", platform: "IOS" } } }]);
  // Already registered, app exists: nothing is created
  calls.length = 0;
  const r2 = await appleCheck({ kid: "K", iss: "I", key, bundleId: "dev.gofarther.app", appName: "Go Farther", fetchFn: fake({ ids: [{ attributes: { identifier: "dev.gofarther.app" } }], apps: [{ id: "A1" }] }), log: () => {} });
  assert.deepEqual(r2, { registered: false, appExists: true, created: false, createError: "" });
  assert.equal(calls.some(([m]) => m === "POST"), false);
  // With create: Apple allows it → the app is made; Apple refuses → its words are kept, nothing breaks
  const withApps = (allow) => async (url, init) => {
    if (url.includes("/bundleIds?")) return new Response(JSON.stringify({ data: [{ id: "BID9", attributes: { identifier: "dev.gofarther.app" } }] }));
    if (url.includes("/apps?")) return new Response(JSON.stringify({ data: [] }));
    if (url.endsWith("/apps") && init.method === "POST") {
      const b = JSON.parse(init.body);
      assert.deepEqual(b, { data: { type: "apps", attributes: { name: "Go Farther", sku: "gofarther", primaryLocale: "en-US", bundleId: "dev.gofarther.app" }, relationships: { bundleId: { data: { type: "bundleIds", id: "BID9" } } } } });
      return allow ? new Response(JSON.stringify({ data: { id: "APP1" } }), { status: 201 }) : new Response(JSON.stringify({ errors: [{ detail: "The resource 'apps' does not allow 'CREATE'. Allowed operations are: GET_COLLECTION, GET_INSTANCE, UPDATE" }] }), { status: 403 });
    }
    return new Response("{}", { status: 404 });
  };
  assert.deepEqual(await appleCheck({ kid: "K", iss: "I", key, bundleId: "dev.gofarther.app", appName: "Go Farther", create: true, fetchFn: withApps(true), log: () => {} }), { registered: false, appExists: true, created: true, createError: "" });
  const refused = await appleCheck({ kid: "K", iss: "I", key, bundleId: "dev.gofarther.app", appName: "Go Farther", create: true, fetchFn: withApps(false), log: () => {} });
  assert.equal(refused.appExists, false); assert.match(refused.createError, /does not allow 'CREATE'/);
  assert.doesNotMatch(refused.createError, /Admin or App Manager/, "not blamed on the key's role (live run, 2026-11-06)");
  // A wrong key: a plain message naming the secrets to check
  await assert.rejects(appleCheck({ kid: "K", iss: "I", key, bundleId: "x.y", appName: "n", fetchFn: async () => new Response(JSON.stringify({ errors: [{ title: "Authentication credentials are missing or invalid." }] }), { status: 401 }), log: () => {} }), /check APPLE_API_KEY_ID, APPLE_API_ISSUER_ID and APPLE_API_KEY_P8/);
});

test("M5 (live run, 2026-11-06) the Apple check runs before the code is there, names a missing secret, drops a stray new line, and says plainly when a value looks wrong", async () => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, readFileSync: rf } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const wf = readFileSync(new URL("../../../.github/workflows/build-mobile.yml", import.meta.url), "utf8");
  const block = wf.split("      - name: Check the Apple secrets are there\n")[1].split("      - uses: actions/checkout@v4")[0];
  assert.match(block, /working-directory: \$\{\{ runner\.temp \}\}/, "not in coder/mobile (not checked out yet)");
  const script = block.split("        run: |\n")[1].split("\n").map((l) => l.replace(/^ {10}/, "")).join("\n");
  const run = (env) => { const dir = mkdtempSync(join(tmpdir(), "apple-")); const ge = join(dir, "env"); try { const out = execFileSync("bash", ["-e", "-c", script], { env: { PATH: process.env.PATH, GITHUB_ENV: ge, ...env }, cwd: dir }).toString(); return { code: 0, out, env: rf(ge, "utf8") }; } catch (e) { return { code: e.status, out: String(e.stdout) }; } };
  const good = { A: "ABCDE12345\n", B: "LTWQLJ0000", C: "70ce51ce-0000-4f97-a56d-000000000000", D: "-----BEGIN PRIVATE KEY-----\nAAA\n-----END PRIVATE KEY-----" };
  const ok = run(good);
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.env, /^TEAM=ABCDE12345\nKID=LTWQLJ0000\nISS=70ce51ce-0000-4f97-a56d-000000000000\n$/, "the stray new line is dropped");
  assert.match(ok.out, /::add-mask::ABCDE12345/);
  const miss = run({ ...good, B: "" });
  assert.notEqual(miss.code, 0); assert.match(miss.out, /::error::Missing GitHub secrets: APPLE_API_KEY_ID/);
  const bad = run({ ...good, A: "my team", D: "not a key" });
  assert.notEqual(bad.code, 0); assert.match(bad.out, /APPLE_TEAM_ID \(10 letters and numbers[\s\S]*APPLE_API_KEY_P8 \(the whole \.p8 file/);
});

test("M6 build status: Apple's view of the latest builds (version, processing state), read with the key", async () => {
  const { generateKeyPairSync } = await import("node:crypto");
  const { buildStatus } = await import("../scripts/apple-check.mjs");
  const key = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" });
  const seen = []; const lines = [];
  const fetchFn = async (url) => {
    seen.push(url.replace("https://api.appstoreconnect.apple.com/v1", ""));
    if (url.includes("/apps?")) return new Response(JSON.stringify({ data: [{ id: "APP1", attributes: { name: "GOFARTHER" } }] }));
    if (url.includes("/builds?")) return new Response(JSON.stringify({ data: [{ attributes: { version: "12", processingState: "PROCESSING", uploadedDate: "2026-11-06T05:07:59Z", expired: false } }] }));
    return new Response("{}", { status: 404 });
  };
  const rows = await buildStatus({ kid: "K", iss: "I", key, bundleId: "dev.gofarther.app", fetchFn, log: (l) => lines.push(l) });
  assert.deepEqual(rows, [{ build: "12", state: "PROCESSING", uploaded: "2026-11-06T05:07:59Z", expired: false }]);
  assert.match(seen[1], /^\/builds\?filter\[app\]=APP1&sort=-uploadedDate/);
  assert.match(lines.join("\n"), /App GOFARTHER: 1 recent build\(s\)\n  build 12: PROCESSING, uploaded 2026-11-06T05:07:59Z/);
});


test("M7 (2026-12-25) one version everywhere, and each Android build newer than the last", () => {
  const v = JSON.parse(read("package.json")).version;
  assert.equal(JSON.parse(read("capacitor.config.json")).appendUserAgent, "GoFartherApp/" + v);
  assert.match(read("android/app/build.gradle"), new RegExp('versionName "' + v.replace(/\./g, "\\.") + '"'));
  assert.deepEqual([...read("ios/App/App.xcodeproj/project.pbxproj").matchAll(/MARKETING_VERSION = ([\d.]+);/g)].map((m) => m[1]), [v, v]);
  assert.match(read("android/app/build.gradle"), /versionCode\(\(project\.findProperty\("gfBuild"\)/);
  assert.match(WF(), /assembleDebug/); assert.match(WF(), /gradlew --no-daemon -PgfBuild=\$\{\{ github\.run_number \}\} assembleDebug/);
});

const WF = () => readFileSync(new URL("../../../.github/workflows/build-mobile.yml", import.meta.url), "utf8");
test("M8 (2026-12-25) the phone's side: gofarther:// comes back to the app on both; the words iPhones show before the camera, the microphone and saving a picture; the privacy file is in the app", () => {
  const plist = read("ios/App/App/Info.plist"), droid = read("android/app/src/main/AndroidManifest.xml"), proj = read("ios/App/App.xcodeproj/project.pbxproj");
  assert.match(plist, /<key>CFBundleURLSchemes<\/key>\s*<array>\s*<string>gofarther<\/string>/);
  assert.match(droid, /android:scheme="gofarther"/); assert.match(droid, /android:launchMode="singleTask"/, "the same app comes back, not a second one");
  for (const k of ["NSCameraUsageDescription", "NSMicrophoneUsageDescription", "NSPhotoLibraryAddUsageDescription"]) assert.match(plist, new RegExp("<key>" + k + "</key>\\s*<string>Go Farther [^<]{20,}</string>"));
  assert.match(droid, /android\.media\.action\.IMAGE_CAPTURE/); assert.doesNotMatch(droid, /android\.permission\.CAMERA/, "the camera app takes the photo, so the app itself asks for no camera");
  assert.match(read("ios/App/App/PrivacyInfo.xcprivacy"), /NSPrivacyAccessedAPICategoryFileTimestamp[\s\S]*C617\.1/);
  assert.equal((proj.match(/PrivacyInfo\.xcprivacy in Resources/g) || []).length, 2);
  assert.match(read("android/app/src/main/java/dev/gofarther/app/MainActivity.java"), /registerPlugin\(GoFartherPlugin\.class\)/);
});

test("M9 (2026-12-25) notifications are optional in both builds: Android's Firebase file only from its secret and only the right one; the iPhone asks for them only when Apple allowed the app ID", async () => {
  const { execFileSync } = await import("node:child_process"), { mkdtempSync, mkdirSync, existsSync: ex } = await import("node:fs"), { join } = await import("node:path"), { tmpdir } = await import("node:os");
  const wf = WF(), script = wf.split("- name: Put the Firebase settings in place, if there are any (notifications)\n")[1].split("        run: |\n")[1].split("      - name:")[0].split("\n").map((l) => l.replace(/^ {10}/, "")).join("\n");
  const run = (G) => { const dir = mkdtempSync(join(tmpdir(), "fire-")); mkdirSync(join(dir, "android/app"), { recursive: true }); const file = join(dir, "android/app/google-services.json"); try { return { code: 0, out: execFileSync("bash", ["-e", "-c", script], { cwd: dir, env: { PATH: process.env.PATH, G } }).toString(), file: ex(file) }; } catch (e) { return { code: e.status, out: String(e.stdout), file: ex(file) }; } };
  const good = (n) => JSON.stringify({ client: [{ client_info: { android_client_info: { package_name: n } } }] });
  assert.deepEqual([run("").code, run("").file], [0, false]); assert.deepEqual([run(good("dev.gofarther.app")).code, run(good("dev.gofarther.app")).file], [0, true]);
  for (const bad of ["nonsense", good("com.other")]) { const r = run(bad); assert.equal(r.code, 1); assert.match(r.out, /::error::GOOGLE_SERVICES_JSON is not/); assert.ok(!r.out.includes(bad), "never printed"); }
  assert.match(read(".gitignore"), /google-services\.json/);
  assert.match(read("ios/App/App/App.entitlements"), /<key>aps-environment<\/key>/);
  assert.equal((read("ios/App/App.xcodeproj/project.pbxproj").match(/CODE_SIGN_ENTITLEMENTS = "\$\(GF_ENTITLEMENTS\)";/g) || []).length, 2, "empty unless the build says so");
  assert.match(wf, /GF_ENTITLEMENTS="\$\{GF_ENTITLEMENTS:-\}"/); assert.match(wf, /run: PUSH=1 CREATE_APP=1 KEY_PATH/);
});

test("M10 (2026-12-25) the Apple check switches notifications on for the app ID once; a refusal never stops the build", async () => {
  const { generateKeyPairSync } = await import("node:crypto"), { appleCheck } = await import("../scripts/apple-check.mjs");
  const key = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" });
  const go = async (has, allow) => {
    const posts = [], log = [];
    const fetchFn = async (url, init) => {
      if (init.method === "POST") posts.push([url.split("/v1")[1], JSON.parse(init.body)]);
      if (url.includes("/bundleIds?")) return Response.json({ data: [{ id: "BID9", attributes: { identifier: "dev.gofarther.app" } }] });
      if (url.includes("/apps?")) return Response.json({ data: [{ id: "A1" }] });
      if (url.endsWith("/bundleIds/BID9/bundleIdCapabilities")) return Response.json({ data: has ? [{ attributes: { capabilityType: "PUSH_NOTIFICATIONS" } }] : [] });
      return allow ? Response.json({ data: {} }, { status: 201 }) : Response.json({ errors: [{ detail: "Not allowed." }] }, { status: 403 });
    };
    const r = await appleCheck({ kid: "K", iss: "I", key, bundleId: "dev.gofarther.app", appName: "Go Farther", push: true, fetchFn, log: (l) => log.push(l) });
    return { r, posts, log: log.join("\n") };
  };
  const first = await go(false, true); assert.equal(first.r.push, true);
  assert.deepEqual(first.posts, [["/bundleIdCapabilities", { data: { type: "bundleIdCapabilities", attributes: { capabilityType: "PUSH_NOTIFICATIONS" }, relationships: { bundleId: { data: { type: "bundleIds", id: "BID9" } } } } }]]);
  const again = await go(true, true); assert.equal(again.r.push, true); assert.deepEqual(again.posts, []);
  const no = await go(false, false); assert.equal(no.r.push, false); assert.equal(no.r.appExists, true); assert.match(no.log, /::warning::Notifications could not be switched on/);
});
