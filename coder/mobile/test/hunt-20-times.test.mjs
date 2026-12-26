// ANDROID'S CALENDAR TIMES (2026-12-26): the app's own Java for them, taken out of its plugin and run in three time zones. A whole-day
// event given only an end time starts at midnight of its own day, not the evening before.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const SRC = readFileSync(new URL("../android/app/src/main/java/dev/gofarther/app/PhoneToolsPlugin.java", import.meta.url), "utf8");
const method = (name) => { const m = new RegExp("    private static [\\w.]+ " + name + "\\([^)]*\\)[^{]*\\{\\n[\\s\\S]*?\\n    \\}\\n").exec(SRC); assert.ok(m, name); return m[0]; };
test("H20-17 only an end for an event: a whole day starts at its own midnight in every time zone, one with a time when it did", { skip: spawnSync("javac", ["-version"]).status !== 0 && "javac not installed", timeout: 90000 }, () => {
  assert.match(SRC, /String began = startWords\(was\[0\], was\[2\] == 1\);/);
  const dir = mkdtempSync(path.join(os.tmpdir(), "gf-times-"));
  try {
    writeFileSync(path.join(dir, "T.java"), "import java.text.*; import java.util.*;\npublic class T {\n" + ["format", "wholeDay", "millis", "words", "startWords"].map(method).join("\n") +
      '    public static void main(String[] a) throws Exception { long d = millis("2026-12-26", true); System.out.print(startWords(d, true) + " " + startWords(millis("2026-12-26T09:30", false), false) + " " + words(d, true)); }\n}\n');
    execFileSync("javac", ["T.java"], { cwd: dir, stdio: "pipe" });
    for (const tz of ["America/Los_Angeles", "UTC", "Asia/Tokyo"]) assert.equal(execFileSync("java", ["-Duser.timezone=" + tz, "-cp", dir, "T"], { stdio: ["ignore", "pipe", "ignore"] }).toString(), "2026-12-26T00:00 2026-12-26T09:30 2026-12-26", tz);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
