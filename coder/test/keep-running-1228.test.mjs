// The Windows helper that keeps the host's Linux on (host/windows/keep-running.ps1): read as text, since it only runs on Windows.
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
const s = fs.readFileSync(new URL("../host/windows/keep-running.ps1", import.meta.url), "utf8");
test("KR1: it finds the Linux that is there, and says so when there is none", () => {
  assert.match(s, /\[string\]\$Distro = ""/); assert.match(s, /-notcontains \$Distro/);
  assert.ok(s.indexOf("-notcontains $Distro") < s.indexOf("Register-ScheduledTask -TaskName"), "looked at before anything is made");
});
test("KR2: no window to close, and Done only when it really runs", () => {
  assert.match(s, /conhost\.exe" -Argument "--headless wsl\.exe -d \$Distro/);
  assert.ok(s.indexOf('State -ne "Running"') > 0 && s.indexOf('State -ne "Running"') < s.indexOf('"Done.'));
});
