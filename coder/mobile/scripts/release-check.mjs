// THE SIGNED ANDROID FILE, CHECKED BEFORE ANYBODY GETS IT (2026-12-25; the build button's "store" box). The Galaxy Store refuses an
// app that can be debugged, one signed with a test key, and one whose target is older than Android 13; and a phone refuses an
// update signed with another key. So: the app's own name and number, not debuggable, target 33 or newer, a 64-bit half when it
// has native code, and the same key as every release before (its public fingerprint is in android/release-key.txt once known).
//   node scripts/release-check.mjs <file.apk>      (ANDROID_HOME is the Android SDK)
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The first 64 letters and digits of a fingerprint, however it was written down; '' when it isn't one. */
export const fingerprint = (t) => (String(t || "").replace(/^\s*#.*$/gm, "").replace(/[\s:]/g, "").toLowerCase().match(/[0-9a-f]{64}/) || [""])[0];

/** What is wrong with it, in plain words, from what aapt2 ("badging") and apksigner ("certs") say. */
export function releaseProblems({ badging, certs, known = "" }) {
  const out = [], b = String(badging || ""), key = (String(certs || "").match(/certificate SHA-256 digest: ([0-9a-f]{64})/) || [])[1] || "";
  const name = (b.match(/^package: name='([^']+)'/m) || [])[1];
  if (name !== "dev.gofarther.app") out.push("The app is named " + (name || "nothing") + ", not dev.gofarther.app.");
  if (/^application-debuggable/m.test(b)) out.push("The app can be debugged; the stores refuse that.");
  const target = Number((b.match(/^targetSdkVersion:'(\d+)'/m) || [])[1] || 0);
  if (target < 33) out.push("The app is made for Android API " + target + "; the Galaxy Store wants 33 or newer.");
  if (/^native-code:/m.test(b) && !/^(native-code|alt-native-code):.*'arm64-v8a'/m.test(b)) out.push("The app has no 64-bit half.");
  if (!key) out.push("The app is not signed.");
  if (/CN=Android Debug/.test(certs || "")) out.push("The app is signed with Android's test key.");
  if (key && known && key !== known) out.push("The app is signed with another key than the releases before. Phones would refuse the update. Put the first key back in ANDROID_KEYSTORE_BASE64.");
  return { problems: out, key, version: (b.match(/versionName='([^']*)'/) || [])[1] || "", number: (b.match(/versionCode='([^']*)'/) || [])[1] || "" };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const tools = join(process.env.ANDROID_HOME, "build-tools"), at = join(tools, readdirSync(tools).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop());
  const run = (t, ...a) => { try { return execFileSync(join(at, t), a, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch (e) { return String(e.stdout || ""); } };
  const apk = process.argv[2], kept = new URL("../android/release-key.txt", import.meta.url);
  const known = existsSync(kept) ? fingerprint(readFileSync(kept, "utf8")) : "";
  const r = releaseProblems({ badging: run("aapt2", "dump", "badging", apk), certs: run("apksigner", "verify", "--print-certs", apk), known });
  if (r.problems.length) { for (const p of r.problems) console.log("::error::" + p); process.exit(1); }
  console.log("Signed and ready: Go Farther " + r.version + " (" + r.number + ").");
  console.log("The key's public fingerprint (SHA-256): " + r.key);
  if (!known) console.log("::notice::Write this fingerprint into coder/mobile/android/release-key.txt, so a build with any other key is refused: " + r.key);
}
