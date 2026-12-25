// THIRD-PARTY NOTICES FOR EVERYTHING CODER SHIPS (owner, 2026-12-14; docs/licenses.md has the inventory and the why).
//
//   node make-notices.mjs           writes the three notices files from the lockfiles, the installed packages' own licence
//                                   files and the list of bundled programs below (run `npm ci` in desktop/ and mobile/
//                                   first: the licence texts are read from their node_modules)
//   node make-notices.mjs --check   only checks that each committed file still names every package in its lockfile and
//                                   every bundled program below (the desktop and Coder test suites run this check)
//
// The files:
//   desktop/THIRD-PARTY-NOTICES.txt       shipped in both desktop apps (package.json build.extraResources)
//   mobile/www/THIRD-PARTY-NOTICES.txt    copied into both phone apps by `cap sync` (www/ is the apps' bundled folder)
//   public/third-party-notices.txt        served at gofarther.dev/third-party-notices.txt for the page's own vendored files
// Options: --desktop-modules=DIR, --mobile-modules=DIR (default desktop/node_modules, mobile/node_modules).
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SOURCE_URL = "https://gofarther.dev/download/git-source";
export const CONTACT = "support@gofarther.dev";

const MIT = (who) => `Copyright (c) ${who}

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

const ISC = (who) => `Copyright (c) ${who}

Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted,
provided that the above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.`;

const APACHE_NOTE = "Licensed under the Apache License, Version 2.0; the full text is at the end of this file.";

/** Programs and files Coder ships that are not in a lockfile. `text` is a licence text, or a file under coder/. */
export const BUNDLED = Object.freeze({
  desktop: [
    { name: "Electron", version: "44.10.2", license: "MIT", where: "the app itself (both systems)", text: MIT("Electron contributors; Copyright (c) 2013-2020 GitHub Inc."),
      note: "Electron includes Chromium (BSD-3-Clause and many others), Node.js (MIT) and FFmpeg (LGPL-2.1-or-later, as the separate library ffmpeg.dll / libffmpeg.dylib, which you may replace). Their full notices are in the files LICENSE.electron.txt and LICENSES.chromium.html that ship next to the app. Source: https://github.com/electron/electron/tree/v44.10.2 and https://source.chromium.org/chromium" },
    { name: "ripgrep", version: "14.1.1", license: "MIT OR Unlicense", where: "resources/ripgrep (both systems)", text: MIT("2015 Andrew Gallant"),
      note: "The rg program is built from Rust crates under MIT and/or Apache-2.0. Source: https://github.com/BurntSushi/ripgrep/tree/14.1.1" },
    { name: "winpty (inside node-pty)", version: "node-pty 1.1.0", license: "MIT", where: "node-pty's Windows files", text: { module: "node-pty/deps/winpty/LICENSE" } },
    { name: "ConPTY / OpenConsole (inside node-pty)", version: "node-pty 1.1.0", license: "MIT", where: "node-pty's Windows files (conpty.dll, OpenConsole.exe)", text: MIT("Microsoft Corporation"),
      note: "From Windows Terminal, https://github.com/microsoft/terminal" },
    { name: "pdf.js (pdfjs-dist)", version: "6.5.438", license: "Apache-2.0", where: "resources/coder-agent/vendor/pdfjs, and the agent code the app downloads", text: APACHE_NOTE,
      note: "The character maps in cmaps/ are Adobe's (BSD-3-Clause), licence in cmaps/LICENSE next to them." },
    { name: "xterm.js web-links addon", version: "not recorded in the file", license: "MIT", where: "vendor/xterm-addon-web-links.js", text: MIT("2017-2019, The xterm.js authors") },
    { name: "npm", version: "11.21.3", license: "Artistic-2.0", where: "resources/node (both systems; run by the app's own Node for computer connectors)", text: { file: "desktop/licenses/npm-LICENSE.txt" }, packages: "desktop/licenses/npm-packages.json",
      note: "npm includes the packages listed below, each under its own licence; each one's licence file ships with it inside resources/node/lib/node_modules/npm/node_modules. Source: https://github.com/npm/cli/tree/v11.21.3" },
    { name: "uv (with uvx)", version: "0.13.12", license: "MIT OR Apache-2.0", where: "resources/uv (both systems)", text: MIT("2025 Astral Software Inc.") + "\n\n" + APACHE_NOTE,
      note: "uv is built from Rust crates under MIT and/or Apache-2.0 and other permissive licences. Source: https://github.com/astral-sh/uv/tree/0.13.12" },
    { name: "MinGit (Git for Windows)", version: "2.56.1.2", license: "GPL-2.0 (Git) with GPL/LGPL/MIT/BSD/Apache parts", where: "resources/git (Windows app only)", text: "MINGIT" },
    { name: "DM Sans font (Fontsource build)", version: "5.3.1", license: "OFL-1.1", where: "vendor/dm-sans.woff2", text: { file: "public/landing/dm-sans-LICENSE.txt" } },
  ],
  mobile: [
    { name: "Capacitor for iOS (capacitor-swift-pm, includes Capacitor's Cordova layer)", version: "8.5.3", license: "MIT (Cordova parts Apache-2.0)", where: "the iPhone app", text: MIT("2017-present Drifty Co.") + "\n\n" + APACHE_NOTE },
    { name: "Apache Cordova for Android", version: "14.0.1", license: "Apache-2.0", where: "the Android app", text: APACHE_NOTE },
    { name: "AndroidX (appcompat 1.7.1, coordinatorlayout 1.3.0, core 1.17.0, core-splashscreen 1.2.0, activity 1.11.0, fragment 1.8.9, webkit 1.14.0) and the Kotlin standard library they use", version: "see names", license: "Apache-2.0", where: "the Android app", text: "Copyright The Android Open Source Project. " + APACHE_NOTE },
    { name: "Firebase Cloud Messaging for Android (firebase-messaging) and the Google Play services libraries it uses", version: "25.0.1", license: "Apache-2.0", where: "the Android app (notifications)", text: APACHE_NOTE },
    { name: "Ionic's filesystem libraries for Android and iOS (ion-android-filesystem, ion-ios-filesystem)", version: "with @capacitor/filesystem 8.1.7", license: "MIT", where: "the phone apps", text: MIT("2025 Ionic") },
    { name: "DM Sans font (Fontsource build)", version: "5.3.1", license: "OFL-1.1", where: "dm-sans.woff2 (the page shown without a connection)", text: { file: "public/landing/dm-sans-LICENSE.txt" } },
  ],
  page: [
    { name: "xterm.js and its fit, web-links and search addons", version: "not recorded in the files", license: "MIT", where: "/vendor/xterm*.js, /vendor/xterm.css", text: MIT("2017-2019, The xterm.js authors; Copyright (c) 2014-2016, SourceLair Private Company; Copyright (c) 2012-2013, Christopher Jeffrey") },
    { name: "pdf.js (pdfjs-dist, legacy build)", version: "4.10.38", license: "Apache-2.0", where: "/vendor/pdfjs/", text: "Copyright Mozilla Foundation. " + APACHE_NOTE },
    { name: "Simple Icons (company logos)", version: "-", license: "CC0-1.0", where: "/logos/", text: "Public domain (CC0 1.0). The brands' trademarks belong to their owners." },
    { name: "DM Sans font (Fontsource build)", version: "5.3.1", license: "OFL-1.1", where: "/landing/dm-sans.woff2", text: { file: "public/landing/dm-sans-LICENSE.txt" } },
    { name: "Geist Mono font", version: "-", license: "OFL-1.1", where: "loaded from Google Fonts, not hosted here", text: "SIL Open Font License 1.1; served by Google Fonts." },
  ],
});

/** The packages a lockfile installs at run time (not devDependencies), sorted. */
export function lockPackages(lock) {
  return Object.entries(lock.packages || {}).filter(([k, v]) => k && !v.dev && !v.devOptional)
    .map(([key, v]) => ({ key, name: key.replace(/^.*node_modules\//, ""), version: v.version || "", license: v.license || "UNKNOWN" }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
}

const LICENSE_FILE = /^(licen[cs]e|copying)(\.(md|txt|markdown))?$/i;

/** A package's own licence text from its folder, else a standard text with its author, else "". */
export function licenseText(dir, license) {
  if (dir && existsSync(dir)) {
    const f = readdirSync(dir).find((n) => LICENSE_FILE.test(n));
    if (f) return readFileSync(path.join(dir, f), "utf8").trim();
    let who = "";
    try { const p = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")); who = typeof p.author === "string" ? p.author : (p.author && p.author.name) || ""; } catch { /* none */ }
    if (who && license === "MIT") return MIT(who);
    if (who && license === "ISC") return ISC(who);
  }
  return "";
}

function mingitSection(manifest) {
  const m = manifest.mingit;
  return `Windows app only. The Windows app includes an unmodified copy of MinGit ${m.version}, the minimal distribution of Git
for Windows made for other applications to include (release ${m.tag}, file ${m.file}, SHA-256
${m.sha256}). It is installed inside the app's own folder (resources\\git) and is used only when the computer has no Git of
its own. It is not added to the system PATH.

Git and Git for Windows are free software, licensed under the GNU General Public License, version 2 (GPLv2). MinGit also
contains other free software (the MSYS2 runtime, GNU coreutils, bash, curl, OpenSSL, OpenSSH, and others), each under its
own licence: GPL-2.0, GPL-3.0, LGPL-2.1, LGPL-3.0, MIT, BSD, Apache-2.0, Zlib and others, listed per package below. Git's
licence text is in resources\\git\\LICENSE.txt and the other packages' licence texts are in resources\\git\\usr\\share\\licenses
and resources\\git\\ucrt64\\share\\licenses, as Git for Windows ships them. The exact versions are in
resources\\git\\etc\\package-versions.txt.

Copyright (C) Linus Torvalds, Junio C Hamano and the Git contributors; Git for Windows is maintained by Johannes
Schindelin and the Git for Windows contributors.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied
warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for more details.

Source code. We host the complete corresponding source code for this exact copy ourselves, one source package for every
package in it:

  ${SOURCE_URL}

Written offer. For at least three years after we last distribute this version of the app, Go Farther will give any third
party, on request, a complete machine-readable copy of the corresponding source code of the GPL- and LGPL-licensed
software in MinGit, on a medium customarily used for software interchange, for a charge no more than our cost of
physically performing the distribution. Write to ${CONTACT} and name the app version and "MinGit ${m.version}".

Git for Windows' own copies of the source: https://github.com/git-for-windows/git/releases/tag/${m.tag} and
https://github.com/git-for-windows/git/tree/${m.tag}

Packages in this copy (source package, licence):
${manifest.sources.map((s) => "  " + s.packages.join(", ") + "\n      from " + s.file.replace(/\.src\.tar\.(zst|gz|xz)$/, "") + " (" + s.license + ")").join("\n")}`;
}

const RULE = "-".repeat(78);

/** One notices file. `packages` are lockPackages(); `modulesRoot` holds node_modules; `manifest` is mingit-sources.json. */
export function buildNotices({ title, intro, packages = [], bundled = [], modulesRoot = "", manifest = null, apache = "" }) {
  const parts = [title, "=".repeat(title.length), "", intro, ""];
  const missing = [];
  const add = (head, where, text, note) => {
    parts.push(RULE, head, where ? "Used in: " + where : "", note || "", "", text, "");
  };
  for (const p of packages) {
    const text = licenseText(modulesRoot ? path.join(modulesRoot, p.key) : "", p.license);
    if (!text) missing.push(p.name);
    add(`${p.name} ${p.version} (${p.license})`, "", text || `Licence: ${p.license}. Its text is in the package itself (https://www.npmjs.com/package/${p.name}/v/${p.version}).`);
  }
  for (const b of bundled) {
    let text = b.text;
    if (text === "MINGIT") text = mingitSection(manifest);
    else if (text && typeof text === "object" && text.module) text = licenseText(path.dirname(path.join(modulesRoot, "node_modules", text.module)), b.license) || `Licence: ${b.license}.`;
    else if (text && typeof text === "object" && text.file) text = readFileSync(path.join(HERE, text.file), "utf8").trim();
    // (A program's own bundled packages, by name, version and licence: npm's, 2026-12-14.)
    if (b.packages) text += "\n\nPackages included in " + b.name + " " + b.version + " (name version, licence):\n" + bundledPackages(b).map((p) => "  " + p.name + " " + p.version + " (" + p.license + ")").join("\n");
    add(`${b.name} ${b.version} (${b.license})`, b.where, text, b.note);
  }
  if (apache) parts.push(RULE, "The Apache License, Version 2.0", "", apache.trim(), "");
  return { text: parts.filter((x, i, a) => !(x === "" && a[i - 1] === "")).join("\n").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n") + "\n", missing };
}

/** The packages a bundled program carries inside it (its `packages` file under coder/), [] when it lists none. */
export function bundledPackages(b) {
  if (!b || !b.packages) return [];
  const j = JSON.parse(readFileSync(path.join(HERE, b.packages), "utf8"));
  return Array.isArray(j.packages) ? j.packages : [];
}

/** Every name a notices file must contain: each runtime package "name version", each bundled program's name and the packages it carries. */
export function requiredNames(packages, bundled) {
  return [...packages.map((p) => `${p.name} ${p.version}`), ...bundled.map((b) => b.name), ...bundled.flatMap((b) => bundledPackages(b).map((p) => `${p.name} ${p.version}`))];
}

export const TARGETS = Object.freeze({
  desktop: { out: "desktop/THIRD-PARTY-NOTICES.txt", lock: "desktop/package-lock.json", modules: "desktop",
    title: "Go Farther for Mac and Windows: third-party software notices",
    intro: "The Go Farther desktop app includes the following third-party software, each under its own licence. Go Farther's own code is not covered by these licences." },
  mobile: { out: "mobile/www/THIRD-PARTY-NOTICES.txt", lock: "mobile/package-lock.json", modules: "mobile",
    title: "Go Farther for iPhone and Android: third-party software notices",
    intro: "The Go Farther phone app includes the following third-party software, each under its own licence. Go Farther's own code is not covered by these licences." },
  page: { out: "public/third-party-notices.txt", lock: null, modules: null,
    title: "gofarther.dev: third-party software notices",
    intro: "The gofarther.dev page sends the following third-party files to your browser, each under its own licence. Go Farther's own code is not covered by these licences." },
});

function run(argv) {
  const opt = Object.fromEntries(argv.filter((a) => a.startsWith("--") && a.includes("=")).map((a) => a.slice(2).split("=")));
  const check = argv.includes("--check");
  const manifest = JSON.parse(readFileSync(path.join(HERE, "desktop/mingit-sources.json"), "utf8"));
  const apache = readFileSync(path.join(HERE, "public/vendor/pdfjs/LICENSE.txt"), "utf8");
  let bad = 0;
  for (const [kind, t] of Object.entries(TARGETS)) {
    const packages = t.lock ? lockPackages(JSON.parse(readFileSync(path.join(HERE, t.lock), "utf8"))) : [];
    const bundled = BUNDLED[kind];
    const out = path.join(HERE, t.out);
    if (check) {
      const have = existsSync(out) ? readFileSync(out, "utf8") : "";
      const gone = requiredNames(packages, bundled).filter((n) => !have.includes(n));
      if (gone.length) { bad++; console.error(`${t.out}: missing ${gone.join(", ")} (run node make-notices.mjs)`); } else console.log(`${t.out}: complete`);
      continue;
    }
    const modulesRoot = t.modules ? path.resolve(HERE, opt[kind + "-modules"] ? path.dirname(opt[kind + "-modules"]) : t.modules) : "";
    if (packages.length && !existsSync(path.join(modulesRoot, "node_modules"))) throw new Error(`${kind}: no node_modules in ${modulesRoot} (run npm ci there first)`);
    const { text, missing } = buildNotices({ title: t.title, intro: t.intro, packages, bundled, modulesRoot, manifest, apache: kind === "page" || kind === "desktop" || kind === "mobile" ? apache : "" });
    writeFileSync(out, text);
    console.log(`${t.out}: ${packages.length} packages, ${bundled.length} bundled${missing.length ? "; no licence file for " + missing.join(", ") : ""}`);
  }
  if (bad) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) run(process.argv.slice(2));
