/**
 * THE SOURCE OF THE GIT THE WINDOWS APP CARRIES, FROM OUR OWN ADDRESS (owner, 2026-12-14; docs/licenses.md says why).
 * The Windows app ships MinGit (GPLv2, with GPL/LGPL parts inside). To sell Coder we must offer the complete corresponding
 * source ourselves, not only link to someone else's copy.
 *   GET /download/git-source          a small page: the MinGit release, every source package (version, licence, size,
 *                                     SHA-256), and the written offer
 *   GET /download/git-source/<file>   302 to that file in our own GitHub release (the manifest's "release"), only for the
 *                                     exact names in coder/desktop/mingit-sources.json plus SHA256SUMS.txt and README.txt
 * The files are put there by the publish job of .github/workflows/build-desktop.yml (fetch-mingit-source.js: pinned
 * addresses, SHA-256 checked), once per MinGit version. The page also names each file's original upstream address.
 */
import { FONT, FONT_FACE } from "./page-font.mjs";
import MANIFEST from "../desktop/mingit-sources.json" with { type: "json" };

export const GIT_SOURCE_PATH = "/download/git-source";
export const SOURCE_CONTACT = "support@gofarther.dev";
const RELEASES = "https://github.com/canias7/isibi-app/releases/download/";

/** The release asset name (the same rule as coder/desktop/fetch-mingit-source.js). */
export function assetName(file) { return String(file).replace(/[^A-Za-z0-9._-]/g, "."); }

const EXTRA = ["SHA256SUMS.txt", "README.txt"];
export function sourceFiles(manifest = MANIFEST) { return [...manifest.sources.map((s) => assetName(s.file)), ...EXTRA]; }

export function isGitSource(pathname) { return pathname === GIT_SOURCE_PATH || pathname.startsWith(GIT_SOURCE_PATH + "/"); }

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const mb = (n) => (n / 1048576).toFixed(n < 1048576 ? 2 : 1) + " MB";

export function sourcePage(manifest = MANIFEST) {
  const m = manifest.mingit;
  const rows = manifest.sources.map((s) => {
    const a = assetName(s.file);
    return `<tr><td><a href="${GIT_SOURCE_PATH}/${esc(a)}">${esc(a)}</a><div class="pk">${esc(s.packages.join(", "))}</div></td>` +
      `<td>${esc(s.license)}</td><td>${esc(s.builtBy)}</td><td class="n">${mb(s.size)}</td>` +
      `<td><code>${esc(s.sha256)}</code><div class="pk">original: <a href="${esc(s.from)}" rel="noopener">${esc(s.from)}</a></div></td></tr>`;
  }).join("\n");
  const total = manifest.sources.reduce((n, s) => n + s.size, 0);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Source code for Git in Go Farther for Windows</title><link rel="icon" href="/icons/icon-192.png">
<style>${FONT_FACE}body{margin:0;background:#fbfbfb;color:#1e1e1e;font:15px/1.5 ${FONT}}main{max-width:1100px;margin:0 auto;padding:32px 16px}
h1{font-size:24px;margin:0 0 8px}h2{font-size:18px;margin:28px 0 8px}p{margin:0 0 12px}table{border-collapse:collapse;width:100%;font-size:13px}
th,td{text-align:left;vertical-align:top;border-top:1px solid #e8e8e8;padding:8px 6px}td.n{white-space:nowrap}code{font-size:11px;word-break:break-all}
.pk{color:#727272;font-size:12px;word-break:break-all}.wrap{overflow-x:auto}a{color:inherit}
@media (prefers-color-scheme:dark){body{background:#1b1b1b;color:#f6f6f6}th,td{border-color:#3d3d3d}.pk{color:#a2a2a2}}</style></head>
<body><main>
<h1>Source code for Git in Go Farther for Windows</h1>
<p>The Go Farther app for Windows includes an unmodified copy of MinGit ${esc(m.version)} (Git for Windows, release
<code>${esc(m.tag)}</code>; file <code>${esc(m.file)}</code>, SHA-256 <code>${esc(m.sha256)}</code>). Git is licensed under the
GNU General Public License, version 2; MinGit also contains other free software, each under its own licence (listed below).</p>
<p>Below is the complete corresponding source code for that copy: one source package (build recipe, patches and the upstream
source archives) for every package in MinGit's own <code>etc/package-versions.txt</code>, exactly the versions we ship.
Git's own source is inside the <code>mingw-w64-git</code> package. Total ${mb(total)}.
Checksums: <a href="${GIT_SOURCE_PATH}/SHA256SUMS.txt">SHA256SUMS.txt</a>. Overview: <a href="${GIT_SOURCE_PATH}/README.txt">README.txt</a>.</p>
<h2>Written offer</h2>
<p>For at least three years after we last distribute this version of the Windows app, Go Farther will give any third party,
on request, a complete machine-readable copy of the corresponding source code of the GPL- and LGPL-licensed software above,
on a medium customarily used for software interchange, for a charge no more than our cost of physically performing the
distribution. Write to <a href="mailto:${SOURCE_CONTACT}">${SOURCE_CONTACT}</a> and name the app version and "MinGit ${esc(m.version)}".</p>
<h2>Files</h2>
<div class="wrap"><table><thead><tr><th>Source package (and the packages built from it)</th><th>Licence</th><th>Built by</th><th>Size</th><th>SHA-256 / original address</th></tr></thead>
<tbody>
${rows}
</tbody></table></div>
</main></body></html>`;
}

const HTML_HEADERS = {
  "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300",
  "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
};

/** Answers /download/git-source and its files. */
export function handleGitSource(request, manifest = MANIFEST) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  const path = new URL(request.url).pathname;
  if (path === GIT_SOURCE_PATH || path === GIT_SOURCE_PATH + "/") {
    return new Response(request.method === "HEAD" ? null : sourcePage(manifest), { status: 200, headers: HTML_HEADERS });
  }
  let name = "";
  try { name = decodeURIComponent(path.slice(GIT_SOURCE_PATH.length + 1)); } catch { name = ""; }
  if (!sourceFiles(manifest).includes(name)) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  return new Response(null, { status: 302, headers: { location: RELEASES + encodeURIComponent(manifest.release) + "/" + encodeURIComponent(name), "cache-control": "public, max-age=3600" } });
}
