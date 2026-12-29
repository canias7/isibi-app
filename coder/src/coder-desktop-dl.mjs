/**
 * THE DESKTOP APP'S DOWNLOADS FROM OUR OWN ADDRESS (owner, 2026-12-10): like the reference app's download page, the
 * links and the browser's download bar show gofarther.dev, never GitHub.
 *   GET /download                                         a small page with Download for Windows / Download for macOS
 *   GET /api/desktop/win32/x64/setup/latest/redirect      302 to /download/files/<version>/GoFarther-windows.exe
 *   GET /api/desktop/darwin/universal/dmg/latest/redirect 302 to /download/files/<version>/GoFarther-mac.dmg
 *   GET /download/files/<version>/<file>                  the installer, streamed from storage (Range works)
 * The build's "publish" (.github/workflows/build-desktop.yml) puts the files in the bucket under desktop/<version>/ and
 * writes desktop/latest.json {version, files, now: {windows, mac}, versions}. Public (an installer needs no sign-in), but only these exact
 * paths: the version must look like 0.1.123 and the file name is one of two, so nothing else in the bucket is reachable,
 * and nothing is listed. Until the first publish there is no latest.json, and the links fall back to GitHub's release.
 * The in-app updater is not touched: it keeps reading GitHub's latest.yml.
 */
export const DESKTOP_LATEST_KEY = "desktop/latest.json";
import { FONT, FONT_FACE } from "./page-font.mjs";
const GITHUB_FALLBACK = "https://github.com/canias7/isibi-app/releases/latest/download/";

export const DESKTOP_FILES = Object.freeze({
  windows: { file: "GoFarther-windows.exe", type: "application/vnd.microsoft.portable-executable", saveAs: (v) => `GoFarther-Setup-${v}.exe` },
  mac: { file: "GoFarther-mac.dmg", type: "application/x-apple-diskimage", saveAs: (v) => `GoFarther-${v}.dmg` },
});

export const DESKTOP_REDIRECTS = Object.freeze({
  "/api/desktop/win32/x64/setup/latest/redirect": "windows",
  "/api/desktop/darwin/universal/dmg/latest/redirect": "mac",
});

export const DOWNLOAD_PAGE_PATH = "/download";
export const DESKTOP_FILE_PATH = /^\/download\/files\/(\d{1,6}\.\d{1,6}\.\d{1,9})\/(GoFarther-windows\.exe|GoFarther-mac\.dmg)$/;
const VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,9}$/;

/** True for the paths this module answers (GET/HEAD only). */
export function isDesktopDownload(pathname) {
  return pathname === DOWNLOAD_PAGE_PATH || Object.hasOwn(DESKTOP_REDIRECTS, pathname) || DESKTOP_FILE_PATH.test(pathname);
}

async function latest(bucket) {
  if (!bucket) return null;
  try {
    const o = await bucket.get(DESKTOP_LATEST_KEY);
    if (!o) return null;
    const j = JSON.parse(await o.text());
    return j && typeof j.version === "string" && VERSION.test(j.version) ? j : null;
  } catch { return null; }
}

const notFound = () => new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

/** Parses one "bytes=" range against a size: {offset, length}, null for no/ignored header, or "bad" (416). */
export function parseRange(header, size) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!m || (m[1] === "" && m[2] === "")) return "bad";
  if (m[1] === "") {
    const n = Number(m[2]);
    if (n === 0) return "bad";
    const len = Math.min(n, size);
    return { offset: size - len, length: len };
  }
  const start = Number(m[1]);
  if (start >= size) return "bad";
  const end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  if (end < start) return "bad";
  return { offset: start, length: end - start + 1 };
}

async function serveFile(request, bucket, version, file) {
  const kind = Object.keys(DESKTOP_FILES).find((k) => DESKTOP_FILES[k].file === file);
  if (!kind || !bucket) return notFound();
  const key = `desktop/${version}/${file}`;
  const head = await bucket.head(key);
  if (!head) return notFound();
  const size = head.size;
  const d = DESKTOP_FILES[kind];
  const headers = new Headers({
    "content-type": d.type,
    "content-disposition": `attachment; filename="${d.saveAs(version)}"`,
    "accept-ranges": "bytes",
    "cache-control": "public, max-age=86400, immutable",
    "x-content-type-options": "nosniff",
  });
  if (head.httpEtag) headers.set("etag", head.httpEtag);
  const range = parseRange(request.headers.get("range"), size);
  if (range === "bad") {
    headers.set("content-range", `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  if (range) {
    headers.set("content-range", `bytes ${range.offset}-${range.offset + range.length - 1}/${size}`);
    headers.set("content-length", String(range.length));
    if (request.method === "HEAD") return new Response(null, { status: 206, headers });
    const o = await bucket.get(key, { range: { offset: range.offset, length: range.length } });
    return o ? new Response(o.body, { status: 206, headers }) : notFound();
  }
  headers.set("content-length", String(size));
  if (request.method === "HEAD") return new Response(null, { status: 200, headers });
  const o = await bucket.get(key);
  return o ? new Response(o.body, { status: 200, headers }) : notFound();
}

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Download Go Farther</title><link rel="icon" href="/icons/icon-192.png"><link rel="stylesheet" href="/app.css">
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#fbfbfb;color:#1e1e1e;font-family:${FONT}}
main{text-align:center;padding:24px 16px}h1{font-size:28px;font-weight:600;margin:0 0 8px}p{color:#727272;margin:0 0 24px}.dl-apps{align-items:center;flex-direction:column}.dl-app span{display:inline}
@media (prefers-color-scheme:dark){body{background:#1b1b1b;color:#f6f6f6}p{color:#a4a4a4}main .dl-app,main .dl-app:hover{background:#f3f3f3;border-color:#f3f3f3;color:#151515}}</style></head>
<body><main><h1>Download Go Farther</h1><p>The desktop app for Windows and macOS.</p>
<div class="dl-apps">
<a class="dl-app" href="/api/desktop/win32/x64/setup/latest/redirect" download><span>Download for Windows</span></a>
<a class="dl-app" href="/api/desktop/darwin/universal/dmg/latest/redirect" download><span>Download for macOS</span></a>
</div></main></body></html>`;

// (In the phone app, whose window has no way back of its own on an iPhone: the way back, and where to get it, with no installer. 2026-12-26.)
const PHONE_PAGE = PAGE.replace(/<p>The desktop[\s\S]*<\/main>/, `<p>The desktop app is for Windows and macOS. Open gofarther.dev/download on your computer to get it.</p>
<div class="dl-apps"><a class="dl-app" href="/"><span>Back to Go Farther</span></a></div></main>`);

/** Answers /download, the two latest-redirects and the files. */
export async function handleDesktopDownload(request, env) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  const path = new URL(request.url).pathname;
  if (path === DOWNLOAD_PAGE_PATH) {
    const phone = /GoFartherApp\//.test(request.headers.get("user-agent") || "");
    return new Response(request.method === "HEAD" ? null : phone ? PHONE_PAGE : PAGE, { status: 200, headers: {
      "content-type": "text/html; charset=utf-8", "cache-control": phone ? "private, no-store" : "public, max-age=300", "vary": "User-Agent",
      "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      "x-content-type-options": "nosniff" } });
  }
  const bucket = env && env.CODER_BUCKET;
  const kind = Object.hasOwn(DESKTOP_REDIRECTS, path) ? DESKTOP_REDIRECTS[path] : null;
  if (kind) {
    const l = await latest(bucket);
    const own = l && l.now && l.now[kind]; // each system's own newest: Windows comes out first, the Mac app follows (2026-12-24)
    const to = l ? `/download/files/${typeof own === "string" && VERSION.test(own) ? own : l.version}/${DESKTOP_FILES[kind].file}` : GITHUB_FALLBACK + DESKTOP_FILES[kind].file;
    return new Response(null, { status: 302, headers: { location: to, "cache-control": "no-store" } });
  }
  const m = DESKTOP_FILE_PATH.exec(path);
  return m ? serveFile(request, bucket, m[1], m[2]) : notFound();
}
