// THE DESKTOP APP FROM OUR OWN ADDRESS (owner, 2026-12-10): src/coder-desktop-dl.mjs and build-desktop.yml's copy step.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../worker.js";
import { handleDesktopDownload, parseRange, DESKTOP_LATEST_KEY } from "../src/coder-desktop-dl.mjs";

const bytes = (n) => { const b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = i % 251; return b; };

function fakeBucket(objects) {
  const asked = [];
  const obj = (data, range) => {
    const slice = range ? data.slice(range.offset, range.offset + range.length) : data;
    return { size: data.length, httpEtag: '"e1"', body: new Blob([slice]).stream(), text: async () => new TextDecoder().decode(slice) };
  };
  return {
    asked,
    head: async (k) => { asked.push(["head", k]); return objects[k] ? { size: objects[k].length, httpEtag: '"e1"' } : null; },
    get: async (k, o) => { asked.push(["get", k]); return objects[k] ? obj(objects[k], o && o.range) : null; },
    list: async () => { throw new Error("never lists"); },
  };
}

const EXE = bytes(1000), DMG = bytes(700);
const latest = new TextEncoder().encode(JSON.stringify({ version: "0.1.42", files: {}, versions: ["0.1.42"] }));
const store = () => fakeBucket({ [DESKTOP_LATEST_KEY]: latest, "desktop/0.1.42/GoFarther-windows.exe": EXE, "desktop/0.1.42/GoFarther-mac.dmg": DMG, "secret/x": bytes(5) });
const env = (b) => ({ CODER_BUCKET: b, CODER_ON: "on" });
const req = (path, init) => new Request("https://gofarther.dev" + path, init);
const call = (path, b, init) => worker.fetch(req(path, init), env(b), { waitUntil() {} });

test("DD1 the two latest-redirects go to same-origin files of the newest version", async () => {
  const b = store();
  let r = await call("/api/desktop/win32/x64/setup/latest/redirect", b);
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), "/download/files/0.1.42/GoFarther-windows.exe");
  r = await call("/api/desktop/darwin/universal/dmg/latest/redirect", b);
  assert.equal(r.headers.get("location"), "/download/files/0.1.42/GoFarther-mac.dmg");
  assert.equal(r.headers.get("cache-control"), "no-store");
  // The short addresses go to the redirects, never to GitHub.
  r = await call("/download/windows", b);
  assert.equal(r.headers.get("location"), "/api/desktop/win32/x64/setup/latest/redirect");
});

test("DD2 before the first publish (no latest.json) the redirect falls back to the GitHub release", async () => {
  const r = await call("/api/desktop/darwin/universal/dmg/latest/redirect", fakeBucket({}));
  assert.equal(r.status, 302);
  assert.match(r.headers.get("location"), /releases\/latest\/download\/GoFarther-mac\.dmg$/);
});

test("DD3 the file is streamed with type, length and a save-as name", async () => {
  let r = await call("/download/files/0.1.42/GoFarther-windows.exe", store());
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "application/vnd.microsoft.portable-executable");
  assert.equal(r.headers.get("content-length"), "1000");
  assert.equal(r.headers.get("content-disposition"), 'attachment; filename="GoFarther-Setup-0.1.42.exe"');
  assert.equal(r.headers.get("accept-ranges"), "bytes");
  assert.deepEqual(new Uint8Array(await r.arrayBuffer()), EXE);
  r = await call("/download/files/0.1.42/GoFarther-mac.dmg", store());
  assert.equal(r.headers.get("content-type"), "application/x-apple-diskimage");
  assert.equal(r.headers.get("content-disposition"), 'attachment; filename="GoFarther-0.1.42.dmg"');
  r = await call("/download/files/0.1.42/GoFarther-mac.dmg", store(), { method: "HEAD" });
  assert.equal(r.status, 200); assert.equal(r.headers.get("content-length"), "700");
});

test("DD4 Range requests: a slice, an open end, a suffix, and 416 for a bad one", async () => {
  let r = await call("/download/files/0.1.42/GoFarther-windows.exe", store(), { headers: { range: "bytes=10-19" } });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get("content-range"), "bytes 10-19/1000");
  assert.equal(r.headers.get("content-length"), "10");
  assert.deepEqual(new Uint8Array(await r.arrayBuffer()), EXE.slice(10, 20));
  r = await call("/download/files/0.1.42/GoFarther-windows.exe", store(), { headers: { range: "bytes=990-" } });
  assert.equal(r.headers.get("content-range"), "bytes 990-999/1000");
  r = await call("/download/files/0.1.42/GoFarther-windows.exe", store(), { headers: { range: "bytes=-5" } });
  assert.deepEqual(new Uint8Array(await r.arrayBuffer()), EXE.slice(995));
  r = await call("/download/files/0.1.42/GoFarther-windows.exe", store(), { headers: { range: "bytes=5000-" } });
  assert.equal(r.status, 416); assert.equal(r.headers.get("content-range"), "bytes */1000");
  assert.equal(parseRange("bytes=1-2,4-5", 10), "bad");
  assert.equal(parseRange(null, 10), null);
});

test("DD5 only the exact paths: other files, traversal and missing versions are 404, nothing is listed", async () => {
  const b = store();
  for (const p of ["/download/files/0.1.42/latest.json", "/download/files/../secret/x", "/download/files/0.1.42/../../secret/x",
    "/download/files/0.1.42%2F..%2Fsecret/GoFarther-mac.dmg", "/download/files/latest/GoFarther-mac.dmg", "/download/files/0.1.41/GoFarther-mac.dmg",
    "/download/files/", "/download/files/0.1.42/", "/api/desktop/linux/x64/setup/latest/redirect"]) {
    const r = await handleDesktopDownload(req(p), env(b));
    assert.equal(r.status, 404, p);
  }
  assert.ok(!b.asked.some(([, k]) => k === "secret/x"));
  const r = await call("/download/files/0.1.42/GoFarther-mac.dmg", store(), { method: "POST" });
  assert.equal(r.status, 405);
});

test("DD6 /download is a small page with both buttons on our own links", async () => {
  const r = await call("/download", store());
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /text\/html/);
  const html = await r.text();
  assert.match(html, /Download for Windows/); assert.match(html, /Download for macOS/);
  assert.match(html, /href="\/api\/desktop\/win32\/x64\/setup\/latest\/redirect"/);
  assert.match(html, /href="\/api\/desktop\/darwin\/universal\/dmg\/latest\/redirect"/);
  assert.doesNotMatch(html, /github|claude|anthropic/i);
});

test("DD7 build-desktop.yml copies the installers to storage on publish and keeps the latest 2", () => {
  const wf = readFileSync(new URL("../../.github/workflows/build-desktop.yml", import.meta.url), "utf8");
  const pub = wf.slice(wf.indexOf("  publish:"));
  assert.match(pub, /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/);
  assert.match(pub, /wrangler@4\.107\.0/);
  assert.match(pub, /r2 object put "\$BUCKET\/desktop\/\$VERSION\/GoFarther-windows\.exe"[^\n]*--remote/);
  assert.match(pub, /r2 object put "\$BUCKET\/desktop\/\$VERSION\/GoFarther-mac\.dmg"[^\n]*--remote/);
  assert.match(pub, /r2 object put "\$BUCKET\/desktop\/latest\.json"[^\n]*--remote/);
  assert.match(pub, /latest-json\.js windows "\$VERSION" prev\.json latest\.json old\.txt/);
  assert.match(pub, /latest-json\.js mac "\$VERSION" prev\.json latest\.json old\.txt/);
  assert.match(pub, /r2 object delete "\$BUCKET\/desktop\/\$old\/\$f" --remote/);
  assert.match(pub, /BUCKET: gofarther-coder/);
  assert.match(pub, /VERSION: "0\.1\.\$\{\{ github\.run_number \}\}"/);
  // After the GitHub release, which the in-app updater keeps reading.
  assert.ok(pub.indexOf("gh release create") < pub.indexOf("r2 object put"));
  assert.match(pub, /out\/latest\.yml/);
});

test("DD8 Windows first (2026-12-24): its part waits for no Mac, the Mac app joins the same release, and its update file goes last", () => {
  const wf = readFileSync(new URL("../../.github/workflows/build-desktop.yml", import.meta.url), "utf8");
  const part = (n) => { const a = wf.indexOf("\n  " + n + ":\n"); assert.ok(a > 0, n); const r = wf.slice(a + 1), e = r.slice(1).search(/\n  [a-z][a-z-]*:\n/); return e > 0 ? r.slice(0, e + 1) : r; };
  assert.match(part("publish"), /\n    needs: build-windows\n/);
  assert.doesNotMatch(part("publish"), /build-mac/);
  assert.match(part("publish-mac"), /\n    needs: \[publish, build-mac\]\n/);
  assert.match(part("build-mac"), /\n    steps: \*build-steps\n/);
  assert.match(part("publish"), /gh release download [^\n]*GoFarther-mac\.\*[^\n]*latest-mac\.yml/, "the Mac files of the release before go along");
  const m = part("publish-mac");
  assert.ok(m.indexOf("out/GoFarther-mac.zip ") > 0 && m.indexOf("out/GoFarther-mac.zip ") < m.indexOf("upload \"$TAG\" out/latest-mac.yml"));
  assert.doesNotMatch(wf.slice(0, wf.indexOf("\njobs:\n")), /\nconcurrency:/, "a build that waits for a Mac holds up no other build");
});

test("DD9 each system has its own newest version; a late Mac never goes back; files in use are kept", async () => {
  const { createRequire } = await import("node:module");
  const { nextLatest } = createRequire(import.meta.url)("../desktop/latest-json.js");
  const a = nextLatest("windows", "0.1.98", { version: "0.1.97", versions: ["0.1.97", "0.1.96"] });
  assert.deepEqual([a.latest.now, a.latest.versions, a.old], [{ windows: "0.1.98", mac: "0.1.97" }, ["0.1.98", "0.1.97"], ["0.1.96"]]);
  const b = nextLatest("windows", "0.1.100", nextLatest("windows", "0.1.99", a.latest).latest);
  assert.deepEqual([b.latest.now, b.latest.versions, b.old], [{ windows: "0.1.100", mac: "0.1.97" }, ["0.1.100", "0.1.99", "0.1.97"], ["0.1.98"]], "Macs still download 0.1.97");
  const c = nextLatest("mac", "0.1.100", b.latest);
  assert.deepEqual([c.latest.now, c.old], [{ windows: "0.1.100", mac: "0.1.100" }, ["0.1.97"]]);
  assert.deepEqual(nextLatest("mac", "0.1.98", c.latest).latest.now, c.latest.now);
  assert.deepEqual(nextLatest("windows", "0.1.1", {}).latest.now, { windows: "0.1.1" });
  assert.throws(() => nextLatest("linux", "0.1.1", {})); assert.throws(() => nextLatest("mac", "../x", {}));
  const where = async (j, p) => (await handleDesktopDownload(req(p), { CODER_BUCKET: { get: async () => ({ text: async () => JSON.stringify(j) }) } })).headers.get("location");
  const W = "/api/desktop/win32/x64/setup/latest/redirect", M = "/api/desktop/darwin/universal/dmg/latest/redirect";
  assert.equal(await where(a.latest, W), "/download/files/0.1.98/GoFarther-windows.exe");
  assert.equal(await where(a.latest, M), "/download/files/0.1.97/GoFarther-mac.dmg");
  assert.equal(await where({ version: "0.1.97" }, M), "/download/files/0.1.97/GoFarther-mac.dmg", "the record from before");
});
