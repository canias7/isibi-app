// READY FOR THE STORES (2026-12-25): the signed release, and what is typed and uploaded in the Galaxy Store.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { releaseProblems, fingerprint } from "../scripts/release-check.mjs";
const at = (f) => new URL("../" + f, import.meta.url), read = (f) => readFileSync(at(f), "utf8");
const size = (f) => { const b = readFileSync(at(f)); assert.equal(b.toString("latin1", 1, 4), "PNG", f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

const K = "ab".repeat(32), OTHER = "cd".repeat(32);
const badging = "package: name='dev.gofarther.app' versionCode='77' versionName='1.1.0' platformBuildVersionName='16'\nminSdkVersion:'24'\ntargetSdkVersion:'36'\nnative-code: 'arm64-v8a' 'armeabi-v7a' 'x86' 'x86_64'\n";
const certs = "Signer #1 certificate DN: CN=Go Farther\nSigner #1 certificate SHA-256 digest: " + K + "\n";

test("ST1 a signed release passes; a debuggable one, the test key, no key, an old target, 32-bit only, another app and another key are each refused in plain words", () => {
  assert.deepEqual(releaseProblems({ badging, certs, known: K }), { problems: [], key: K, version: "1.1.0", number: "77" });
  assert.deepEqual(releaseProblems({ badging, certs }).problems, [], "the first release: no fingerprint kept yet");
  const why = (o) => releaseProblems({ badging, certs, known: K, ...o }).problems.join(" ");
  assert.match(why({ badging: badging + "application-debuggable\n" }), /can be debugged/);
  assert.match(why({ certs: certs.replace("CN=Go Farther", "C=US, O=Android, CN=Android Debug") }), /test key/);
  assert.match(why({ certs: "" }), /not signed/);
  assert.match(why({ badging: badging.replace("'36'", "'32'") }), /API 32; the Galaxy Store wants 33/);
  assert.match(why({ badging: badging.replace("'arm64-v8a' ", "") }), /no 64-bit half/);
  assert.match(why({ badging: badging.replace("dev.gofarther.app", "x.y") }), /named x\.y/);
  assert.match(why({ known: OTHER }), /another key than the releases before/);
  assert.equal(fingerprint("# the key\nAB:" + "ab:".repeat(30) + "AB\n"), K); assert.equal(fingerprint("none yet"), "");
});

test("ST2 the project: a release can't be debugged and is signed only when the key is given; no key file can be committed; nothing but notifications looks at Google's services", () => {
  const g = read("android/app/build.gradle"), rel = g.split("buildTypes {")[1];
  assert.match(rel, /release \{\s+debuggable false\s+if \(System\.getenv\("GF_KEYSTORE"\)\) signingConfig signingConfigs\.release/);
  assert.doesNotMatch(g, /storePassword\s+["']/, "no password in the file");
  assert.ok(Number(/targetSdkVersion = (\d+)/.exec(read("android/variables.gradle"))[1]) >= 33);
  for (const x of ["*.jks", "*.keystore", "*.p12"]) assert.ok(read("android/.gitignore").split("\n").includes(x), x);
  assert.match(read("android/app/src/main/java/dev/gofarther/app/GoFartherPlugin.java"), /r\.put\("push", id != 0 && hasGoogle\(\)\)/);
  assert.match(read("android/app/src/main/AndroidManifest.xml"), /<package android:name="com\.google\.android\.gms" \/>/);
});

test("ST3 the build button: the signed files only when asked, a plain word when a secret is missing, the key wiped whatever happens and its password never on a command line", () => {
  const wf = readFileSync(new URL("../../../.github/workflows/build-mobile.yml", import.meta.url), "utf8"), job = wf.split("\n  android:\n")[1].split("\n  iphone:\n")[0];
  for (const s of ["ANDROID_KEYSTORE_BASE64", "ANDROID_KEYSTORE_PASSWORD"]) assert.match(job, new RegExp("secrets\\." + s));
  for (const n of ["Check the signing key is there", "Build the signed files for the stores", "Check the signed file"]) assert.match(job, new RegExp("- name: " + n + "\\n\\s+if: \\$\\{\\{ inputs\\.store \\}\\}"), n);
  assert.match(job, /Missing GitHub secrets:\$missing/); assert.match(job, /assembleRelease bundleRelease/); assert.match(job, /- name: Remove the signing key\n\s+if: always\(\)/);
  assert.match(job, /-storepass:env GF_KEYSTORE_PASSWORD/); assert.match(job, /node scripts\/release-check\.mjs GoFarther-galaxy-store\.apk/);
  assert.doesNotMatch(job, /echo[^\n]*"?\$(K|W|GF_KEYSTORE_PASSWORD)\b/);
});

test("ST4 the Galaxy Store's texts fit its boxes and name no other store or phone system; the pictures have its sizes", () => {
  const md = read("store/galaxy-store.md"), box = (n) => new RegExp("```" + n + "\\n([\\s\\S]*?)\\n```").exec(md)[1];
  for (const [n, max] of [["name", 100], ["short", 40], ["description", 4000], ["new", 4000], ["review", 4000]]) { const l = Buffer.byteLength(box(n)); assert.ok(l > 0 && l <= max, n + ": " + l); }
  assert.equal(box("name"), JSON.parse(read("capacitor.config.json")).appName);
  for (const n of ["name", "short", "description", "new"]) assert.doesNotMatch(box(n), /google|play store|iphone|ios\b|apple|android|samsung|galaxy|beta|\btest(ing)? version/i, n);
  assert.deepEqual(size("store/icon-512.png"), [512, 512]); assert.deepEqual(size("store/hero-1200x675.png"), [1200, 675]);
  const shots = [...md.matchAll(/shot-\d-[a-z-]+\.png/g)].map((m) => m[0]); assert.ok(shots.length >= 2);
  for (const f of ["shot-1-mates", "shot-2-mate-at-work", "shot-3-live", "shot-4-coder", "shot-5-coder-chat", "shot-6-new-chat"]) { const [w, h] = size("store/" + f + ".png"); assert.ok(Math.min(w, h) >= 320 && Math.max(w, h) <= 3840 && h <= 2 * w, f + " " + w + "x" + h); }
  for (const f of ["icon-512.png", "hero-1200x675.png"]) assert.ok(statSync(at("store/" + f)).size <= 1024 * 1024, f);
});
