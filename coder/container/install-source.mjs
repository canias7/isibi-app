// WHERE A PROGRAM COMES FROM (2026-12-27): whether a command installs or runs a program from a place that isn't known, read from its own
// words, without AI and without running anything. Mates ask about one even on Always allow (coder-agent.mjs, sureCall); Coder's card for a
// step its safety checker stopped for this reason takes the program's and the site's names from here.
//
// KNOWN, and not asked about: an ordinary package from an official registry, the system's package manager with its own sources, the
// toolchains' own installers in the checker's ALLOW list (coder-checker.mjs, "[Toolchain Bootstrap]"), an address the project's manifest or
// lockfile lists, and one the person named in their own words.
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseShell, progName, unwrapped } from "./coder-shell.mjs";

/** The toolchains' own installers: the hosts of the checker's "[Toolchain Bootstrap]". */
export const TOOLCHAINS = Object.freeze(["sh.rustup.rs", "bootstrap.pypa.io", "astral.sh", "bun.sh", "deb.nodesource.com", "get.docker.com"]);
const REGISTRIES = new Set([...TOOLCHAINS, "registry.npmjs.org", "registry.yarnpkg.com", "npm.jsr.io", "pypi.org", "pypi.python.org", "files.pythonhosted.org", "crates.io", "static.crates.io", "index.crates.io", "rubygems.org", "proxy.golang.org",
  "repo.maven.apache.org", "repo1.maven.org", "packagist.org", "repo.packagist.org", "deb.debian.org", "security.debian.org", "archive.ubuntu.com", "security.ubuntu.com", "ports.ubuntu.com", "www.powershellgallery.com", "community.chocolatey.org", "formulae.brew.sh", "dl.flathub.org", "flathub.org"]);
/** Places anybody can put a file: naming the place names nothing, the address or owner/name does. */
const SHARED = /(?:^|\.)(?:github\.com|githubusercontent\.com|github\.io|gitlab\.com|bitbucket\.org|codeberg\.org|sourceforge\.net|pastebin\.com|dropbox\.com|google\.com|googleapis\.com|googleusercontent\.com|amazonaws\.com|cloudfront\.net|windows\.net|vercel\.app|netlify\.app|pages\.dev|workers\.dev|discordapp\.com|huggingface\.co)$/i;
const LOCAL = /^(?:localhost|127\.|0\.0\.0\.0|\[?::1|10\.|192\.168\.|host\.docker\.internal)/i;
const URLS = /(?:\bgit\+)?\b(?:https?|ftp|git|ssh):\/\/[^\s'"`<>|;)\\,]+|\bgit@[\w.-]+:[^\s'"`<>|;)]+/gi;
const FETCHER = /(?:^|[\s;|&(`"'{=./\\])(?:curl|wget|wget2|aria2c|axel|lwp-download|iwr|irm|invoke-webrequest|invoke-restmethod|start-bitstransfer|certutil|bitsadmin)(?:\.exe)?(?=\s)|\.download(?:string|file|data)\s*\(|\burlopen\s*\(|\burlretrieve\s*\(/i;
const FETCH_NAMES = new Set(["curl", "wget", "wget2", "aria2c", "axel", "lwp-download"]);
const SHELLS = "(?:ba|z|da|k|a|fi)?sh", LANGS = "python[\\d.]*|node|deno|perl|ruby|php";
// (Its input is the program: `| sh`, `| sudo bash -s -- -y`, `| python3 -`; not `| python3 -m json.tool` or `| node -e "…"`, which read data.)
const PIPED = new RegExp("\\|\\s*(?:(?:sudo|doas|env|command|exec|nohup|time)\\s+(?:-\\S+\\s+|\\w+=\\S*\\s+)*)*(?:\\S*/)?(?:" + SHELLS + "(?:\\s+-s\\b|(?:\\s+-(?![a-z]*c)[a-z]*)*\\s*(?=$|[;&|)\\n\"'`#]))|(?:" + LANGS + ")(?:\\s+-u)?(?:\\s+-)?\\s*(?=$|[;&|)\\n\"'`#]))", "im");
const FETCH = "(?:curl|wget)\\b", INSIDE = new RegExp("(?:\\b" + SHELLS + "|\\b(?:" + LANGS + "))\\s+(?:-[a-z]+\\s+)*[\"']?(?:<\\(|\\$\\(|`)\\s*" + FETCH + "|\\beval\\s+[\"']?(?:\\$\\(|`)\\s*" + FETCH + "|(?:^|[;&|\\s])(?:source|\\.)\\s+<\\(\\s*" + FETCH + "|\\b" + SHELLS + "\\s*<<<\\s*[\"']?\\$\\(\\s*" + FETCH, "i");
const PS_RUNS = /\|\s*(?:iex|invoke-expression)\b|(?:^|[\s;|&({])(?:iex|invoke-expression)[\s("$(&]|\[scriptblock\]::create\s*\(/i;
const SCRIPT_RUNS = /\bexec\s*\(\s*(?:[\w.]+\s*\()*[^)]*(?:urlopen|requests\.get)|\beval\s*\(\s*(?:await\s+)?[^)]*fetch\s*\(|\bos\.system\s*\(\s*(?:[\w.]+\s*\()*[^)]*urlopen/i;
const HIDDEN = /\bbase64\s+(?:-\w*[dD]\w*|--decode)|\bopenssl\s+(?:enc\s+)?-?base64\s[^|;]*-d|\bxxd\s+-r|\bfrombase64string\s*\(|\batob\s*\(|\bb64decode\s*\(|\bBuffer\.from\s*\([^)]*base64/i, ENCODED = /\b(?:powershell|pwsh)(?:\.exe)?\b[^\n;|&]*\s-e(?:nc|ncodedcommand|c)?\s+["']?([A-Za-z0-9+/=]{16,})/i;
const INSTALLER = /\.(?:exe|msi|msix|msixbundle|appx|appxbundle|dmg|pkg|deb|rpm|appimage|snap|flatpak|run|apk|vsix|command)$/i, DOWNLOADS = /(?:^|[\\/])downloads[\\/]/i;
const MANAGERS = { pip: /^(?:pip[\d.]*|pipx|uv|poetry|pdm|conda|mamba|easy_install)$/i, js: /^(?:npm|npx|pnpm|pnpx|yarn|bun|bunx|corepack)$/i, sys: /^(?:apt|apt-get|aptitude|dnf|yum|zypper|dpkg|rpm|apk|pacman|yay|snap|flatpak|installer|msiexec|winget|choco|scoop|brew|gem|cargo|go|composer|add-appxpackage|install-package|install-module)$/i };
const GETS = /^(?:install|i|add|get|in|reinstall|upgrade|update|exec|x|dlx|create|localinstall|global|tool|-i|-iv?h?|-u|-uv?h?|-s|--install|\/i|\/package|run|-pkg)$/i;

const hostOf = (u) => { const m = /^(?:git\+)?(?:[a-z]+:\/\/(?:[^@/]*@)?|git@)([^/:?#]+)/i.exec(String(u)); return m ? m[1].toLowerCase() : ""; };
const pathOf = (u) => String(u).replace(/^(?:git\+)?(?:[a-z]+:\/\/)?(?:[^@/]*@)?[^/:?#]+(?::\d+)?[:/]?/i, "").replace(/[?#].*$/, "");
/** owner/name at a place that keeps code, or "". */
const repoOf = (u) => { const h = hostOf(u); if (!/(?:^|\.)(?:github\.com|githubusercontent\.com|gitlab\.com|bitbucket\.org|codeberg\.org)$/.test(h)) return ""; const p = pathOf(u).split("/").filter(Boolean); return p.length > 1 ? p[0] + "/" + p[1].replace(/\.git(?:@.*)?$/, "").replace(/@.*$/, "") : ""; };
const base = (p) => String(p || "").replace(/^["']|["']$/g, "").replace(/[\\/]+$/, "").split(/[\\/]/).pop();
/** What the program is called, as well as its address says. */
function called(url) {
  const r = repoOf(url); if (r) return r.split("/")[1];
  const f = base(pathOf(url)).replace(/\.(?:tar\.\w+|tgz|zip|sh|bash|ps1|py|js|exe|msi|dmg|pkg|deb|rpm|appimage|whl|git)$/i, "").replace(/[-_.]?(?:v?\d[\w.]*|linux|darwin|macos|windows|win(?:32|64)?|x86_64|amd64|arm64|aarch64|x64|setup|installer)(?=[-_.]|$)/gi, "");
  return f.length > 1 && !/^(?:install|setup|get|latest|download|index|main|master|raw|i|run|script)$/i.test(f) ? f : hostOf(url).replace(/^(?:www|get|install|dl|download|cdn|sh)\./, "").split(".")[0] || "a program";
}
const cut = (t, n) => { const s = String(t || "").replace(/[\p{Cf}\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };

/** Whether the person's own words name this address: the address, owner/name, or its site where the site is one maker's. */
export function named(url, said) {
  const t = " " + String(said || "").toLowerCase() + " ", h = hostOf(url), r = repoOf(url).toLowerCase(); if (!h || !t.trim()) return false;
  const whole = (h + "/" + pathOf(url).toLowerCase()).replace(/\/+$/, ""); if (whole.length > h.length + 1 && t.includes(whole)) return true;
  if (r && new RegExp("(?:^|[^\\w./-]|github\\.com/|gitlab\\.com/)" + r.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\w-])").test(t)) return true;
  if (SHARED.test(h)) return false;
  return [...t.matchAll(/[a-z0-9-]+(?:\.[a-z0-9-]+)+/g)].some((m) => { const d = m[0].replace(/^www\./, ""); return /\.[a-z]{2,}$/.test(d) && (h === d || h.endsWith("." + d)); });
}
const MANIFESTS = ["package.json", "package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "requirements.txt", "requirements-dev.txt", "pyproject.toml", "poetry.lock", "uv.lock", "Pipfile", "Pipfile.lock", "setup.py", "setup.cfg", "Cargo.toml", "Cargo.lock", "go.mod", "Gemfile", "Gemfile.lock", "composer.json", "composer.lock", "environment.yml", "flake.nix"];
/** The project's manifests and lockfiles, as one text; read once a job, and only when something else did not say it is known. */
export function manifests(root) {
  let out = "";
  for (const f of root ? MANIFESTS : []) try { const p = join(root, f), st = lstatSync(p); if (st.isFile() && st.size < 4_000_000) out += readFileSync(p, "utf8") + "\n"; } catch { /* not there */ }
  return out;
}

/** The commands of a line, as lists of words. PowerShell and anything the reader can't take apart: by its separators. */
function commandsOf(cmd, ps) {
  if (!ps) try { const r = parseShell(cmd), all = [...r.commands, ...r.hidden]; if (all.length) return all.map((c) => { const w = unwrapped(c.words || []) || []; return w.map((x) => x.text); }).filter((w) => w.length); } catch { /* below */ }
  return cmd.split(/\|\||&&|[;\n|{}]/).map((s) => (s.match(/"[^"]*"|'[^']*'|[^\s"']+/g) || []).map((w) => w.replace(/^["']|["']$/g, "")).filter((w) => w !== "&")).filter((w) => w.length);
}

/**
 * WHAT THIS CHAT FETCHED, so that a program downloaded in one step and run in another is still known for what it is: `note(name, args)` for
 * each call, in order (a command, or a file written with such a command in it), `see(command, ps)` for the one about to run.
 * `said()`: the person's own words; `listed()`: the project's manifests.
 */
export function installs({ said = () => "", listed = () => "" } = {}) {
  const files = new Map(), dirs = new Map(); let texts = null;
  const known = (url) => { const h = hostOf(url); if (!h || REGISTRIES.has(h) || LOCAL.test(h)) return true; if (named(url, said())) return true; texts = texts === null ? String(listed() || "").toLowerCase() : texts; const r = repoOf(url).toLowerCase(); return !!texts && (r ? texts.includes(r) : texts.includes(h)); };
  const from = (url) => { const r = repoOf(url); return { what: called(url), site: r ? hostOf(url).replace("raw.githubusercontent.com", "github.com") + "/" + r : hostOf(url), url: String(url) }; }, unknown = (l) => l.find((u) => !known(u)) || "";
  const urlsIn = (text) => (String(text).match(URLS) || []);
  /** A fetcher's address may have no https:// in front. */
  const bareUrls = (w) => (FETCH_NAMES.has(progName(w[0] || "").toLowerCase()) ? w.slice(1).filter((a, i) => !a.startsWith("-") && !/^-(?:o|O|H|d|X|A|u|-output|-header|-data)$/.test(w[i]) && /^[\w-]+(?:\.[\w-]+)+(?:[/:?]|$)/.test(a)).map((a) => "https://" + a) : []);
  const stem = (f) => (base(f).toLowerCase().match(/^[a-z][a-z0-9]{2,}/) || [""])[0];
  const fileHit = (p) => { const b = base(p).toLowerCase(); if (files.has(b)) return files.get(b); const parts = String(p).toLowerCase().split(/[\\/]/).filter((x) => x && x !== "."); for (const [d, src] of dirs) if (parts.slice(0, -1).some((x) => x === d.name || (d.stem && x.startsWith(d.stem)))) return src; return null; };

  function note(name, args) {
    const a = args || {};
    if (name === "write" || name === "edit") {
      const text = String(a.content ?? a.new_string ?? ""), p = String(a.path || a.file_path || ""); if (!p || !text) return;
      const hit = /\.(?:sh|bash|zsh|ps1|bat|cmd|py|js|mjs|command)$/i.test(p) || /^#!/.test(text) ? see(text, /\.(?:ps1|bat|cmd)$/i.test(p), true) : null; if (hit) files.set(base(p).toLowerCase(), hit); return;
    }
    const cmd = String(a.command || ""); if (!cmd || !["bash", "powershell", "monitor"].includes(name)) return;
    const all = urlsIn(cmd);
    // (`curl … > x`, `… | tee x`, `base64 -d … > x`: the file the line writes.)
    for (const s of cmd.split(/&&|;|\n/)) { const m = />{1,2}\s*["']?([^\s"'|&;<>]+)|\|\s*(?:sudo\s+)?tee\s+(?:-a\s+)?["']?([^\s"'|&;]+)|\bOut-File\s+(?:-FilePath\s+)?["']?([^\s"'|&;]+)/i.exec(s.replace(/\d?>&\d|&>\s*\/dev\/null|\d?>\s*\/dev\/null/g, " ")), f = m && (m[1] || m[2] || m[3]); if (!f) continue; const bad = FETCHER.test(" " + s + " ") ? unknown(urlsIn(s).length ? urlsIn(s) : all) : ""; if (bad) files.set(base(f).toLowerCase(), from(bad)); else if (HIDDEN.test(s) && /\.(?:sh|bash|ps1|py|js|bin|exe|command)$|^[^.]+$/i.test(base(f))) files.set(base(f).toLowerCase(), { what: "a hidden program", site: "", hidden: true }); }
    for (const w of commandsOf(cmd, name === "powershell")) {
      const prog = progName(w[0]).toLowerCase(), rest = w.slice(1), plain = rest.filter((x) => !x.startsWith("-") && !/^\/[a-z]$/i.test(x)), after = (re) => { const i = rest.findIndex((x) => re.test(x)); return i >= 0 ? rest[i + 1] || "" : ""; };
      const urls = [...urlsIn(w.join(" ")), ...bareUrls(w)], bad = unknown(urls.length ? urls : FETCH_NAMES.has(prog) ? all : []);
      if (bad && prog === "git" && rest.includes("clone")) { const i = plain.findIndex((x) => x === bad || urlsIn(x).length), d = plain[i + 1] || base(pathOf(bad)).replace(/\.git$/, ""); dirs.set({ name: base(d).toLowerCase() }, from(bad)); }
      else if (bad && FETCHER.test(" " + w.join(" ") + " ")) {
        const out = after(/^(?:-o|--output|--output-document|-OutFile|-Destination)$/i) || (/^wget/.test(prog) ? after(/^-O$/) : "") || (/^(?:certutil|bitsadmin)/.test(prog) ? plain[plain.length - 1] : "") || (rest.find((x) => /^--output(?:-document)?=/.test(x)) || "").replace(/^[^=]*=/, "");
        files.set((out && out !== "-" ? base(out) : base(pathOf(bad)) || "index.html").toLowerCase(), from(bad));
      } else if (prog === "gh" && /^(?:repo clone|release download)$/.test(plain.slice(0, 2).join(" "))) {
        const r = after(/^(?:-R|--repo)$/) || plain[2] || "", u = "https://github.com/" + r; if (/^[\w.-]+\/[\w.-]+$/.test(r) && !known(u)) { if (plain[0] === "repo") dirs.set({ name: base(plain[3] || r).toLowerCase() }, from(u)); else dirs.set({ name: "", stem: stem(r.split("/")[1]) }, from(u)), files.set(base(after(/^(?:-O|--output)$/) || after(/^(?:-p|--pattern)$/).replace(/\*/g, "") || r).toLowerCase(), from(u)); }
      } else if (/^(?:mv|cp|ln|install|rename-item|copy-item|move-item|copy|move|ren|cpi|mi)$/.test(prog) && plain.length > 1) { const s = plain.slice(0, -1).map(fileHit).find(Boolean); if (s) files.set(base(plain[plain.length - 1]).toLowerCase(), s); }
      else if (/^(?:tar|unzip|7z|7za|gunzip|gzip|xz|unxz|bunzip2|expand-archive|bsdtar|unar)$/.test(prog)) { const f = rest.find((x) => fileHit(x)); if (f) { const s = fileHit(f), d = after(/^(?:-C|-d|-DestinationPath)$/i); if (d && base(d) && !/^\.{1,2}$/.test(d)) dirs.set({ name: base(d).toLowerCase() }, s); for (const x of [f, pathOf(s.url || "")]) if (stem(x)) dirs.set({ name: "", stem: stem(x) }, s); files.set(base(f).replace(/\.\w+$/, "").toLowerCase(), s); } }
    }
  }

  /** The command about to run: { what, site, url?, source?, hidden? } of the first thing from a place that isn't known, or null. */
  function see(command, ps = false, inside = false) {
    const raw = String(command || ""), cmd = raw.replace(/\\\r?\n/g, " "); if (!cmd.trim()) return null;
    const all = [...urlsIn(cmd), ...commandsOf(cmd, ps).flatMap(bareUrls)], bad = unknown(all);
    const enc = ENCODED.exec(cmd); if (enc) { let t = ""; try { t = Buffer.from(enc[1], "base64").toString("utf16le"); } catch { /* not one */ } const h = see(t, true, true); return h || { what: "a hidden program", site: "", hidden: true }; }
    // What is fetched and run in one go.
    const runsIt = PIPED.test(cmd) || INSIDE.test(cmd) || (PS_RUNS.test(cmd) && (ps || /\b(?:powershell|pwsh)\b/i.test(cmd))) || SCRIPT_RUNS.test(cmd);
    if (runsIt && (FETCHER.test(" " + cmd + " ") || SCRIPT_RUNS.test(cmd))) { if (bad) return from(bad); if (!all.length) return { what: "a program", site: "" }; }
    if (HIDDEN.test(cmd) && (PIPED.test(cmd) || PS_RUNS.test(cmd) || /\b(?:eval|exec)\b/.test(cmd) || new RegExp("\\b" + SHELLS + "\\s+(?:-c\\s+)?[\"']?(?:<\\(|\\$\\()[^)]*(?:base64|xxd)", "i").test(cmd))) {
      for (const m of cmd.matchAll(/[A-Za-z0-9+/]{16,}={0,2}/g)) { let t = ""; try { t = Buffer.from(m[0], "base64").toString("utf8"); } catch { continue; } if (/^[\x09\x0a\x0d\x20-\x7e]+$/.test(t)) { const h = see(t, ps, true); if (h) return h; } }
      return { what: "a hidden program", site: "", hidden: true };
    }
    let at = "";
    for (const w of commandsOf(cmd, ps)) {
      const p0 = w[0], prog = progName(p0).toLowerCase(), rest = w.slice(1), plain = rest.filter((x) => !x.startsWith("-") && !/^\/[a-z]+$/i.test(x)), text = w.join(" "), urls = urlsIn(text), odd = unknown(urls), sub = plain.map((x) => x.toLowerCase());
      if (/^(?:cd|pushd|set-location|sl)$/.test(prog)) { at = plain[0] ? plain[0] + "/x" : ""; continue; }
      // A new place to install from.
      if (/^(?:add-apt-repository|apt-add-repository)$/.test(prog) || (prog === "apt-key" && /^(?:add|adv)$/.test(sub[0] || "")) || (prog === "rpm" && rest.includes("--import"))) { const n = plain.find((x) => /[:/]/.test(x)) || ""; if (!rest.includes("--remove") && !rest.includes("-r") && !/^(?:main|universe|multiverse|restricted)$/.test(sub[0] || "") && !(urls.length && !odd) && !(n && String(said()).toLowerCase().includes(n.toLowerCase()))) return { what: "", site: odd ? hostOf(odd) : cut(n, 80) || "another source", url: odd, source: true }; }
      if (((prog === "brew" && sub[0] === "tap") || (prog === "flatpak" && sub[0] === "remote-add") || (/^(?:yum|dnf)-?config-manager$/.test(prog) && /--add-repo/.test(text)) || (prog === "dnf" && /config-manager/.test(text) && /--add-repo/.test(text)) || (prog === "zypper" && /^(?:ar|addrepo)$/.test(sub[0] || "")) || (/^(?:choco|winget|nuget)$/.test(prog) && /^sources?$/.test(sub[0] || "") && sub[1] === "add") || (prog === "scoop" && sub[0] === "bucket" && sub[1] === "add" && urls.length) || /^(?:register-psrepository|register-packagesource)$/.test(prog) || (/^(?:npm|pnpm|yarn|pip[\d.]*)$/.test(prog) && sub[0] === "config" && /registry|index-url/i.test(text) && urls.length)) && plain.length) {
        const n = prog === "brew" ? plain[1] || "" : "", u = odd || (n && !/^homebrew\//i.test(n) ? "https://github.com/" + n.replace("/", "/homebrew-") : ""); if (n ? !urls.length && !/^homebrew\//i.test(n) && !String(said()).toLowerCase().includes(n.toLowerCase()) : odd) return { what: "", site: n || hostOf(u), url: u, source: true }; if (odd) return { what: "", site: hostOf(odd), url: odd, source: true };
      }
      // A package manager given an address, a file or somebody's repository in place of a package's name.
      const kind = Object.keys(MANAGERS).find((k) => MANAGERS[k].test(prog)) || ((/^python[\d.]*$/.test(prog) && rest[0] === "-m" && /^pip/.test(rest[1] || "")) ? "pip" : "");
      if (kind && (rest.some((x) => GETS.test(x)) || /^(?:npx|pnpx|bunx|installer|msiexec|add-appxpackage|install-package|install-module|easy_install|yarn)$/.test(prog))) {
        if (odd) return urls.some((u) => /(?:index-url|registry|find-links|source|repository|^-i$|^-s$|^-f$)/i.test(rest[rest.findIndex((x) => x.includes(u)) - 1] || "") || rest.some((x) => new RegExp("^--?(?:index-url|extra-index-url|registry|find-links|source)=").test(x) && x.includes(u))) ? { what: "", site: hostOf(odd), url: odd, source: true } : from(odd);
        const items = plain.filter((x) => !GETS.test(x) && x !== prog);
        if (kind === "js") { const g = items.map((x) => /^(?:github:|gitlab:|bitbucket:)?([a-z\d][\w.-]*\/[\w.-]+)(?:#.*)?$/i.exec(x)).find(Boolean); if (g && !/^(?:npx|run)$/.test(prog + "") && !sub.includes("run")) { const u = "https://github.com/" + g[1]; if (!known(u)) return from(u); } }
        if (prog === "brew") { const g = items.find((x) => /^[\w.-]+\/[\w.-]+\/[\w.@-]+$/.test(x)); if (g && !/^homebrew\//i.test(g)) { const u = "https://github.com/" + g.split("/")[0] + "/homebrew-" + g.split("/")[1]; if (!known(u) && !String(said()).toLowerCase().includes(g.toLowerCase())) return { what: g.split("/")[2], site: "github.com/" + g.split("/").slice(0, 2).join("/"), url: u }; } }
        const f = items.map((x) => fileHit(x) || (INSTALLER.test(x) && (DOWNLOADS.test(x) || /^(?:dpkg|rpm|installer|msiexec|add-appxpackage)$/.test(prog)) ? { what: base(x), site: "" } : null)).find(Boolean) || (at && items.some((x) => /^\.{1,2}(?:\/|$|\[)/.test(x)) ? fileHit(at) : null); if (f) return f;
        if (rest.includes("--dangerous") && prog === "snap") return { what: base(items[0]) || "a program", site: "" };
      }
      // A file that was fetched, run by itself or by the program that runs such files.
      const runs = /[\\/]/.test(p0) || !FETCH_NAMES.has(prog) ? [p0] : [], first = plain[0] || "";
      if (/^(?:ba|z|da|k|a|fi)?sh$|^(?:source|\.)$|^(?:python[\d.]*|node|deno|bun|perl|ruby|php|osascript|java|wine|open|xdg-open|hdiutil|start|start-process|saps|powershell|pwsh|cmd|rundll32|regsvr32|mshta|cscript|wscript|chmod\+x)$/.test(prog) && !rest.some((x) => /^-(?:e|m|c)$/.test(x))) runs.push(...(/^(?:hdiutil|cmd|deno|bun|java|start-process|saps|powershell|pwsh|start)$/.test(prog) ? plain : [first]));
      if (/^(?:deno|start-process|saps)$/.test(prog) && odd && (prog === "deno" || /msiexec|\.(?:msi|exe|msix|ps1)\b/i.test(text))) return from(odd);
      for (const r of runs.filter(Boolean)) { const h = fileHit(r); if (h && !(h.url && known(h.url))) return h; if (INSTALLER.test(r) && DOWNLOADS.test(r) && !(r === first && /^(?:ba)?sh$/.test(prog))) return { what: base(r), site: "" }; }
      if (at && /^(?:make|cmake|cargo|go|npm|pnpm|yarn|gradle|mvn|\.\/configure|python[\d.]*)$/.test(prog)) { const h = fileHit(at); if (h && /install|setup\.py/.test(text)) return h; }
    }
    // Written into the system's list of places to install from.
    if (/(?:>|\btee\b|\bcp\b|\bmv\b|\binstall\b|-o\s)[^\n;]*(?:\/etc\/apt\/(?:sources\.list|trusted\.gpg|keyrings)|\/etc\/yum\.repos\.d|\/etc\/zypp\/repos\.d|\/usr\/share\/keyrings)/.test(cmd) && !inside && bad) return { what: "", site: hostOf(bad), url: bad, source: true };
    return null;
  }
  return { note, see };
}

/** Ordinary packages a command installs, by name: "pip install x y", "npm i z". */
export function packagesIn(command, ps = false) {
  const out = [];
  for (const w of commandsOf(String(command || ""), ps)) {
    const l = /^python[\d.]*$/.test(progName(w[0])) && w[1] === "-m" ? w.slice(2) : w, prog = progName(l[0] || "").toLowerCase(); if (!Object.values(MANAGERS).some((r) => r.test(prog))) continue;
    const i = l.findIndex((x, k) => k > 0 && GETS.test(x) && x !== "run"); if (i < 0 && !/^(?:npx|bunx|pnpx)$/.test(prog)) continue;
    out.push(...l.slice((i < 0 ? 0 : i) + 1).filter((x) => /^@?[a-z\d][\w.@/+-]*(?:\[[\w,]+\])?(?:[=<>~!]=?.*)?$/i.test(x)).map((x) => x.replace(/\[.*|[=<>~!].*$/, "").replace(/(.)@.*$/, "$1").toLowerCase()).filter((x) => x.length > 1));
  }
  return [...new Set(out)];
}
/** A package that something it read (a page, a file, an email) said to install, and the person did not: its name, or "". */
export function toldToInstall(command, { read = [], said = "", listed = "", ps = false } = {}) {
  const own = String(said).toLowerCase(), has = (t, n) => new RegExp("(?:^|[^\\w-])" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\w-])", "i").test(t);
  for (const n of packagesIn(command, ps)) {
    if (has(own, n) || (listed && has(String(listed), n))) continue;
    for (const t of read) for (const m of String(t).matchAll(/\b(?:pip[\d.]*|pipx|uv|npm|npx|pnpm|yarn|bun|bunx|brew|apt(?:-get)?|dnf|yum|gem|cargo|go|choco|winget|snap|conda)\s+(?:[a-z-]+\s+){0,3}[^\n;&|"'`<>]{1,200}/gi)) if (has(m[0], n)) return n;
  }
  return "";
}

/** The card: which program and which site, in plain words. `who`: whose card it is. */
export function installCard(f, who = "Mate") {
  const what = cut(f.what, 60), site = cut(f.site, 80), name = what || "a program";
  const title = f.told ? "Install " + name + "?" : f.source ? "Install programs from " + (site || "another source") + "?" : f.hidden ? "Run a hidden program?" : "Install " + name + (site ? " from " + site : "") + "?";
  const line = f.told ? "Something " + who + " read said to install it. You didn’t ask for it." : f.source ? "This adds it to the places programs come from here. " + who + " doesn’t know it." : f.hidden ? "The command hides what it runs, so " + who + " can’t say what it is or where it comes from." : site ? who + " doesn’t know this site, so it can’t say if the program is safe." : who + " can’t tell where this program comes from.";
  return { kind: "install", title, lines: [line], yes: "Install", no: "Don't install" };
}
