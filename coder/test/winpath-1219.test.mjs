// Windows path spellings (owner, 2026-12-19; Claude Code's permissions docs "Network paths", its security docs' WebDAV
// warning, changelog 2.1.233, 2.1.234 and 2.1.292): the device prefixes \\?\ \\.\ \??\ //?/ and WebDAV's host@SSL forms,
// in the file tools and in Bash and PowerShell commands (coder-winpath.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { winPathKind, plainWinPath, winNetworkOrDevice, deviceDriveMsys } from "../container/coder-winpath.mjs";
import { networkPath, networkPathOf, toolFullPath, protectedFile } from "../container/coder-agent.mjs";
import { bashDecision, bashUncWhy, BASH_UNC_WHY, BASH_DEVICE_WHY, psDecision } from "../container/coder-perms.mjs";
import { dangerousRm } from "../container/coder-bashcheck.mjs";
import { psProviderWhy } from "../container/coder-psparse.mjs";
import { fullPath } from "../container/coder-search.mjs";
import { fakeParse } from "./ps-fake.mjs";

const r = String.raw;
// Network places, as written in a tool call or a command.
const NETWORK = [
  r`\\server\share\f`, "//server/share/f",
  r`\\?\UNC\server\share\f`, r`\??\UNC\server\share\f`, r`\\.\UNC\server\share`, "//?/UNC/server/share", "//./UNC/server/share",
  r`\\?\unc\server\share`, r`\\?\GLOBALROOT\Device\Mup\server\share`, r`\Device\Mup\server\share`,
  r`\\host@SSL\DavWWWRoot\f`, r`\\host@SSL@443\DavWWWRoot\f`, r`\\host@80\f`, "//host@SSL/f", r`\\?\UNC\host@SSL\DavWWWRoot\f`,
];
const DRIVE = [[r`\\?\C:\x`, r`C:\x`], [r`\??\C:\x`, r`C:\x`], [r`\\.\C:\x`, r`C:\x`], ["//?/C:/x", "C:/x"], ["\\\\?\\d:\\", "d:\\"]];
const DEVICE = [r`\\.\pipe\x`, r`\\?\Volume{0b1c}\x`, r`\??\PhysicalDrive0`, r`\\.\COM1`];
const PLAIN = ["/home/me/x", "src/a.js", "**/*.js", "/", "//", r`C:\x`, "C:/x", "/netx/a", "https://example.com/a", "./a", r`.\a`];

test("each spelling is told for what it is", () => {
  for (const p of NETWORK) assert.equal(winPathKind(p).kind, "network", p);
  for (const [p, plain] of DRIVE) assert.deepEqual(winPathKind(p), { kind: "drive", path: plain }, p);
  for (const p of DEVICE) assert.equal(winPathKind(p).kind, "device", p);
  for (const p of PLAIN) assert.equal(winPathKind(p).kind, "", p);
  assert.equal(winPathKind(r`\\?\UNC\server\share\f`).path, r`\\server\share\f`);
  assert.equal(winPathKind(r`\??\UNC\server\share`).path, r`\\server\share`);
  assert.equal(plainWinPath(r`\\?\C:\repo\a.txt`), r`C:\repo\a.txt`);
  assert.equal(plainWinPath(r`\\server\share`), r`\\server\share`, "only drive paths are rewritten");
  assert.equal(deviceDriveMsys(r`\\?\C:\Users\me`), "/c/Users/me");
  assert.equal(deviceDriveMsys("\\??\\D:\\"), "/d");
  assert.equal(deviceDriveMsys(r`C:\x`), "", "a plain drive path is left to the other checks");
});

test("file tools: every network and device spelling is a network path (asked first); drive paths and normal paths are not", () => {
  for (const p of [...NETWORK, ...DEVICE]) { assert.equal(networkPath(p), true, p); assert.equal(winNetworkOrDevice(p), true, p); }
  for (const [p] of DRIVE) assert.equal(networkPath(p), false, p);
  for (const p of PLAIN) assert.equal(networkPath(p), false, p);
  assert.equal(networkPath("/net/fileserver/notes.txt"), true, "the /net automount still counts");
  for (const tool of ["read", "grep", "glob"]) {
    for (const p of [r`\??\UNC\srv\s\f`, r`\\?\UNC\srv\s\f`, r`\\.\UNC\srv\s`, "//?/UNC/srv/s", r`\\srv@SSL\DavWWWRoot\f`, r`\\srv@SSL@443\f`, r`\\srv@80\f`, "//srv@SSL/f"]) {
      assert.equal(networkPathOf(tool, tool === "read" ? { file_path: p } : { path: p }), p, tool + " " + p);
    }
  }
  assert.equal(networkPathOf("glob", { pattern: r`\??\UNC\srv\s\*.md` }), r`\??\UNC\srv\s\*.md`);
  assert.equal(networkPathOf("read", { file_path: r`\\?\C:\x` }), "");
});

test("file tools: a device-prefixed drive path is read as the plain drive path, so a protected file stays protected", () => {
  assert.equal(toolFullPath({}, r`\\?\C:\repo\a.txt`), r`C:\repo\a.txt`);
  assert.equal(toolFullPath({}, r` \??\C:\repo\a.txt `), r`C:\repo\a.txt`);
  assert.equal(toolFullPath({ where: (p) => "W:" + p }, "//?/C:/repo/a"), "W:C:/repo/a", "the plain path goes on to the folder lookup");
  assert.equal(toolFullPath({}, "src/a.js"), "src/a.js", "normal paths unchanged");
  assert.equal(fullPath(r`\\?\C:\repo\a.txt`, "/base"), fullPath(r`C:\repo\a.txt`, "/base"));
  for (const pre of ["\\\\?\\", "\\??\\", "\\\\.\\"]) {
    assert.equal(protectedFile(pre + r`C:\repo\.bashrc`), ".bashrc", pre);
    assert.equal(protectedFile(pre + r`C:\repo\.git\config`), ".git/", pre);
    assert.equal(protectedFile(pre + r`C:\repo\.coder\settings.json`), ".coder/", pre);
  }
  assert.equal(protectedFile("//?/C:/repo/.husky/pre-commit"), ".husky/");
  assert.equal(protectedFile(r`\\?\C:\repo\src\a.js`), "");
});

const win = (cmd, o = {}) => bashDecision(cmd, { mode: "default", cwd: "/c/proj", workdirs: ["/c/proj"], home: "/c/Users/me", platform: "win32", ...o });

test("Bash on Windows: every network spelling asks as a network path, in Manual and Auto", () => {
  for (const p of NETWORK) {
    for (const mode of ["default", "acceptEdits", "auto"]) {
      const d = win("cat '" + p + "'", { mode });
      assert.deepEqual([d.verdict, d.why], ["ask", BASH_UNC_WHY], mode + " " + p);
    }
    assert.equal(win("echo hi > '" + p + "'").why, BASH_UNC_WHY, "a redirection to " + p);
  }
});

test("Bash on Windows: \\??\\C:\\x and the other device-prefixed paths ask too (they were allowed)", () => {
  for (const p of [...DRIVE.map((x) => x[0]), ...DEVICE]) {
    for (const mode of ["default", "auto"]) {
      const d = win("cat '" + p + "'", { mode });
      assert.deepEqual([d.verdict, d.why], ["ask", BASH_DEVICE_WHY], mode + " " + p);
    }
  }
  // A network path wins over a device path in the same command.
  assert.equal(win(r`cat '\\?\C:\x' '\??\UNC\srv\s'`).why, BASH_UNC_WHY);
  // A protected file behind a device prefix is not let through.
  for (const pre of ["\\\\?\\", "\\??\\"]) assert.equal(win("echo x > '" + pre + r`C:\proj\.bashrc'`, { mode: "acceptEdits" }).verdict, "ask", pre);
});

test("Bash: normal paths are not affected, and the check is Windows only", () => {
  for (const cmd of ["cat /c/proj/a.txt", "cat a.txt", "echo https://example.com", "ls ./src"]) assert.equal(win(cmd).verdict, "allow", cmd);
  assert.equal(bashUncWhy([{ words: [{ text: "/c/a", raw: "/c/a" }] }], "win32"), "");
  assert.equal(bashUncWhy([{ words: [{ text: r`\??\UNC\s\x`, raw: r`'\??\UNC\s\x'` }] }], "linux"), "");
  assert.equal(bashUncWhy([{ words: [{ text: r`\??\UNC\s\x`, raw: r`'\??\UNC\s\x'` }] }], "win32"), BASH_UNC_WHY);
  assert.equal(bashUncWhy([{ words: [{ text: r`\??\C:\x`, raw: r`'\??\C:\x'` }] }], "win32"), BASH_DEVICE_WHY);
});

test("Bash: rm on a drive root or a folder at its top, behind a device prefix, is a dangerous removal", () => {
  const o = { cwd: "/c/proj", home: "/c/Users/me", workdirs: ["/c/proj"] };
  for (const t of [r`'\\?\C:\'`, r`'\??\C:\'`, r`'\\.\C:\'`, "//?/C:/", r`'\??\C:\Users\me'`, r`'\\?\C:\proj'`]) {
    assert.match(dangerousRm("rm -rf " + t, o), /Dangerous rm operation/, t);
  }
  assert.equal(dangerousRm(r`rm -rf '\\?\C:\proj\build\out'`, o), "", "a folder deep in the project is not");
  assert.equal(dangerousRm("rm -rf build", o), "");
});

test("PowerShell: network spellings ask as UNC paths, other device paths ask, normal paths do not", () => {
  for (const p of NETWORK) assert.equal(psProviderWhy(fakeParse("Get-Content " + p)), "Command argument '" + p + "' contains a UNC path that could trigger network requests", p);
  for (const p of [...DRIVE.map((x) => x[0]), ...DEVICE]) assert.equal(psProviderWhy(fakeParse("Get-Content " + p)), "Command argument '" + p + "' uses a Windows device path and requires approval", p);
  for (const p of ["a.txt", r`C:\proj\a.txt`, "./src", "https://example.com"]) assert.equal(psProviderWhy(fakeParse("Get-Content " + p)), "", p);
  assert.equal(psProviderWhy(fakeParse(r`Get-Content -Path:\??\UNC\srv\s\f`)), r`Command argument '-Path:\??\UNC\srv\s\f' contains a UNC path that could trigger network requests`);
});

test("PowerShell: Remove-Item on a drive root behind a device prefix is refused as a system path", () => {
  const where = { cwd: "/c/proj", home: "/c/Users/me", pathAbs: (p) => (p.startsWith("/") ? p.replace(/\/+$/, "") || "/" : "/c/proj/" + p), inside: (p) => !p.startsWith("/") || p.startsWith("/c/proj") };
  for (const t of ["\\\\?\\C:\\", "\\??\\C:\\", r`\\?\C:\Users\me`]) {
    const cmd = "Remove-Item -Recurse " + t;
    const d = psDecision(cmd, { mode: "auto", parsed: fakeParse(cmd), ...where });
    assert.deepEqual([d.verdict, d.why], ["deny", "Remove-Item on system path '" + t + "' is blocked. This path is protected from removal."], t);
  }
  const ok = "Remove-Item -Recurse " + r`\\?\C:\proj\build\out`;
  assert.notEqual(psDecision(ok, { mode: "auto", parsed: fakeParse(ok), ...where }).verdict, "deny");
});

test("PowerShell: an allow rule for a command PowerShell could not read does not cover one naming \\??\\", () => {
  const cmd = r`Get-Content \??\UNC\srv\s\f (`;
  const d = psDecision(cmd, { mode: "default", rules: { allow: ["PowerShell(" + cmd + ")"] }, parsed: { valid: false, statements: [], variables: [], errors: [{ message: "x" }] } });
  assert.notEqual(d.verdict, "allow");
});
