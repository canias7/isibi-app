// /security-scan: A WHOLE-PROJECT SECURITY SCAN, READ-ONLY (owner-approved, 2026-12-19).
//
// Copied from the reference's security scan plugin (its docs page "Scan your codebase for vulnerabilities", read in full
// 2026-12-19) and its security-review command (the commands reference: "Analyze the changes on your current branch for
// security vulnerabilities … identifying risks like injection, auth issues, and data exposure", and that command's public
// prompt): the plugin's steps (it "map[s] your architecture, hunt[s] for vulnerabilities, and independently review[s] every
// finding before writing the report"), its limits (on a large repository it scans one area at a time and "the report's
// coverage section states what was and wasn't examined"; findings are kept short by independent verification), and the
// review prompt's structure: objective, high-confidence only, the exclusions, the focus categories, the three methodology
// phases, the HIGH / MEDIUM / LOW severity scale and confidence scoring.
//
// What differs, on purpose: one chat, the chat's own model, in a few rounds (no helper agents: Grok has no multi-agent
// plugin here); the report is the chat's answer, in normal message style, not a folder of files; and nothing is patched:
// the report ends with "Which should I fix?" and Coder changes nothing until the person says what to fix.
//
// READ-ONLY, ENFORCED IN CODE (runCoder's `secScan`): only SECSCAN_TOOLS are offered, a call to any other tool is refused
// before it runs (no edits, no commands, no web, no connectors, no helpers), and the caps below are counted per scan.
import { readdirSync, statSync, openSync, readSync, closeSync } from "node:fs";
import { join, relative, basename, extname } from "node:path";
import { readOnlyKeeps } from "./coder-readonly.mjs";

export const SECSCAN_CMD = "security-scan";
/**
 * The scan's only tools: reading and searching files. The read-only chat's own filter (coder-readonly.mjs, a folder opened
 * read only) is the base, narrowed further: its questions, task list and plan-mode tools are left out too, since the scan
 * only reads. (The LSP tool was never in it: it starts a language server.)
 */
export const SECSCAN_TOOLS = Object.freeze(["read", "grep", "glob"]);
export const secScanTool = (name) => readOnlyKeeps(name) && SECSCAN_TOOLS.includes(String(name || ""));

/**
 * THE CAPS. walk: files listed while mapping; fileBytes: a file bigger than this is not suggested; files and bytes: what is
 * suggested for review; sniff: bytes read while mapping, to spot risky code by its words; reads: different files the scan may
 * read; searches: grep and glob calls; rounds: model rounds for the whole scan.
 */
export const SCAN_CAPS = Object.freeze({ walk: 20000, fileBytes: 256 * 1024, files: 60, bytes: 800 * 1024, sniff: 4 * 1024 * 1024, sniffEach: 16 * 1024, reads: 80, searches: 40, rounds: 30 });

/** Folders never mapped: other people's code, build output and caches. */
export const SKIP_DIRS = Object.freeze(["node_modules", ".git", "dist", "build", "out", "vendor", ".next", ".nuxt", "coverage", "__pycache__", ".venv", "venv", "env", "target", ".cache", "bower_components", ".idea", ".vscode", ".gradle", "Pods", ".terraform", ".turbo", ".parcel-cache", "tmp", ".tox", ".mypy_cache", ".pytest_cache", "site-packages"]);
const SKIP_DIR_SET = new Set(SKIP_DIRS.map((d) => d.toLowerCase()));
/** Files never suggested: lock files, minified and generated files, pictures, fonts, archives and other binaries, docs. */
const LOCK_FILES = new Set(["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "cargo.lock", "poetry.lock", "gemfile.lock", "composer.lock", "go.sum", "pipfile.lock", "bun.lockb", "npm-shrinkwrap.json"]);
const BINARY_EXT = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp", ".tiff", ".svg", ".mp4", ".mov", ".webm", ".mp3", ".wav", ".ogg", ".woff", ".woff2", ".ttf", ".otf", ".eot", ".zip", ".gz", ".tgz", ".bz2", ".xz", ".7z", ".rar", ".jar", ".war", ".pdf", ".exe", ".dll", ".so", ".dylib", ".a", ".o", ".class", ".pyc", ".wasm", ".bin", ".dat", ".db", ".sqlite", ".psd", ".ai", ".sketch", ".dmg", ".iso", ".node"]);
const DOC_EXT = new Set([".md", ".mdx", ".rst", ".txt", ".adoc"]);
const CODE_EXT = new Set([".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx", ".py", ".rb", ".go", ".rs", ".java", ".kt", ".kts", ".scala", ".php", ".cs", ".c", ".cc", ".cpp", ".h", ".hpp", ".swift", ".m", ".sh", ".bash", ".zsh", ".ps1", ".pl", ".lua", ".ex", ".exs", ".erl", ".clj", ".dart", ".vue", ".svelte", ".html", ".htm", ".sql", ".graphql", ".gql"]);
const CONFIG_EXT = new Set([".json", ".yaml", ".yml", ".toml", ".ini", ".cfg", ".conf", ".env", ".xml", ".properties", ".tf", ".hcl"]);
const DEP_FILES = /^(package\.json|requirements[\w.-]*\.txt|pyproject\.toml|setup\.py|setup\.cfg|pipfile|go\.mod|cargo\.toml|gemfile|composer\.json|pom\.xml|build\.gradle(\.kts)?|dockerfile|docker-compose\.ya?ml)$/i;
const TEST_PATH = /(^|\/)(tests?|__tests__|spec|specs|fixtures|e2e|cypress|mocks?)(\/|$)|[._-](test|spec)\.[a-z]+$/i;

/**
 * THE RISKY AREAS the scan looks at first (the owner's list: auth, input handling, file and command execution, secrets,
 * network, dependencies), each found by a file's path and, in code, by its words.
 */
export const SCAN_AREAS = Object.freeze([
  { id: "auth", label: "Sign-in and permissions", path: /auth|login|logout|signin|signup|session|token|jwt|oauth|passw|permission|acl|rbac|role|guard|middleware|account|user/i, text: /\bjwt\b|bcrypt|argon2|session\b|password|authori[sz]|isAdmin|is_admin|requireAuth|verify(Token|Signature)|cookie/i },
  { id: "input", label: "Input handling", path: /route|controller|handler|api|endpoint|view|form|graphql|resolver|server|app\.|main\.|index\./i, text: /req\.(body|query|params|headers)|request\.(form|args|json|get_json|body|query)|\$_(GET|POST|REQUEST)|innerHTML|dangerouslySetInnerHTML|v-html|\.query\(|\.raw\(|execute\(|format\(.*SELECT|SELECT .* \+/i },
  { id: "exec", label: "File and command execution", path: /exec|shell|spawn|command|upload|download|file|storage|template|render|eval|deserial|pickle/i, text: /child_process|\bexec(Sync|File)?\(|\bspawn(Sync)?\(|subprocess|os\.system|os\.popen|\beval\(|new Function\(|pickle\.loads?|yaml\.load\(|unserialize\(|Runtime\.getRuntime|readFile|writeFile|createReadStream|sendFile|path\.join\(.*req|open\(.*request/i },
  { id: "secrets", label: "Secrets and config", path: /secret|config|settings|credential|\.env|keys?\b|cert/i, text: /api[_-]?key|secret[_-]?key|client[_-]?secret|private[_-]?key|BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY|password\s*[:=]\s*["'][^"']+["']|aws_access_key_id|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}/i },
  { id: "network", label: "Network and outbound calls", path: /http|client|fetch|proxy|webhook|socket|request|cors|url|redirect/i, text: /\bfetch\(|axios|requests\.(get|post|put)|http\.request|https\.request|urllib|net\/http|redirect\(|Access-Control-Allow-Origin|cors\(|WebSocket|rejectUnauthorized\s*:\s*false|verify\s*=\s*False/i },
  { id: "deps", label: "Dependencies", path: DEP_FILES, text: null },
]);

const kb = (n) => (n >= 1024 * 1024 ? (n / (1024 * 1024)).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
const posix = (p) => p.split("\\").join("/");

/** Why a file is never suggested, or "" when it may be. */
export function fileSkipWhy(rel, size) {
  const name = basename(rel).toLowerCase(), ext = extname(name);
  if (LOCK_FILES.has(name)) return "lock file";
  if (/\.min\.(js|css)$/.test(name) || ext === ".map") return "minified or generated";
  if (BINARY_EXT.has(ext)) return "binary";
  if (DOC_EXT.has(ext) && !DEP_FILES.test(name)) return "docs";
  if (!CODE_EXT.has(ext) && !CONFIG_EXT.has(ext) && !DEP_FILES.test(name) && !/^\.env/.test(name)) return "not code";
  if (size > SCAN_CAPS.fileBytes) return "too big";
  return "";
}

function sniff(fs, file, n) {
  let fd = null;
  try { fd = fs.openSync(file, "r"); const buf = Buffer.alloc(n); const got = fs.readSync(fd, buf, 0, n, 0); return buf.subarray(0, got).toString("utf8"); } catch { return ""; } finally { if (fd !== null) try { fs.closeSync(fd); } catch { /* closed */ } }
}

/**
 * THE PROJECT MAP (step 1, scope): the folder walked (SKIP_DIRS left out, at most SCAN_CAPS.walk files), each code file
 * matched to the risky areas by its path and its first words, and the files to review picked, riskiest first, within the
 * caps. Everything left out is counted, so the report can say what was not examined. `fs` can be swapped in tests.
 */
export function scanMap(root, { fs = { readdirSync, statSync, openSync, readSync, closeSync }, caps = SCAN_CAPS } = {}) {
  const out = { root, total: 0, code: 0, walkCut: false, skippedDirs: {}, skipped: { "too big": [], "lock file": 0, "minified or generated": 0, binary: 0, docs: 0, "not code": 0 }, tests: 0, areas: Object.fromEntries(SCAN_AREAS.map((a) => [a.id, 0])), picked: [], left: [], bytes: 0, error: "" };
  const files = [];
  const stack = [root];
  try { fs.statSync(root); } catch (e) { out.error = "the folder could not be read"; return out; }
  while (stack.length) {
    const dir = stack.pop();
    let list = [];
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    list.sort((a, b) => (a.name < b.name ? 1 : a.name > b.name ? -1 : 0));
    for (const d of list) {
      const full = join(dir, d.name);
      if (d.isSymbolicLink && d.isSymbolicLink()) continue;
      if (d.isDirectory()) {
        if (SKIP_DIR_SET.has(d.name.toLowerCase())) { out.skippedDirs[d.name] = (out.skippedDirs[d.name] || 0) + 1; continue; }
        stack.push(full);
        continue;
      }
      if (!d.isFile()) continue;
      if (out.total >= caps.walk) { out.walkCut = true; break; }
      out.total++;
      let size = 0;
      try { size = fs.statSync(full).size; } catch { continue; }
      files.push({ path: posix(relative(root, full)), full, size });
    }
    if (out.walkCut) break;
  }
  let sniffed = 0;
  const cands = [];
  for (const f of files) {
    const why = fileSkipWhy(f.path, f.size);
    if (why === "too big") { out.skipped["too big"].push(f.path); continue; }
    if (why) { out.skipped[why]++; continue; }
    out.code++;
    const isTest = TEST_PATH.test(f.path);
    if (isTest) { out.tests++; continue; }
    let text = "";
    if (sniffed < caps.sniff && CODE_EXT.has(extname(f.path).toLowerCase())) { text = sniff(fs, f.full, Math.min(caps.sniffEach, f.size)); sniffed += text.length; }
    const hits = [];
    let score = 0;
    for (const a of SCAN_AREAS) {
      const byPath = a.path.test(a.id === "deps" ? basename(f.path) : f.path);
      const byText = !!(a.text && text && a.text.test(text));
      if (byPath || byText) { hits.push(a.id); score += (byPath ? 1 : 0) + (byText ? 2 : 0); }
    }
    if (/^\.env/.test(basename(f.path))) { if (!hits.includes("secrets")) hits.push("secrets"); score += 3; }
    if (!hits.length) continue;
    for (const h of hits) out.areas[h]++;
    if (hits.includes("deps") && !f.path.includes("/")) score += 5;
    cands.push({ path: f.path, size: f.size, areas: hits, score });
  }
  cands.sort((a, b) => b.score - a.score || a.path.length - b.path.length || (a.path < b.path ? -1 : 1));
  for (const c of cands) {
    if (out.picked.length < caps.files && out.bytes + c.size <= caps.bytes) { out.picked.push(c); out.bytes += c.size; }
    else out.left.push(c);
  }
  return out;
}

/** What the map gives the model: the facts, the picked files, and what was left out (the report's coverage). */
export function mapNote(m, caps = SCAN_CAPS) {
  if (!m || m.error) return "(Note from Coder's app, for /security-scan: the project map could not be made (" + ((m && m.error) || "no folder") + "). Map the project yourself with glob and grep, within " + caps.reads + " file reads and " + caps.searches + " searches.)";
  const L = [];
  L.push("(Note from Coder's app, for /security-scan: the project map.)");
  L.push("Files in the folder: " + m.total + (m.walkCut ? " (the walk stopped at " + caps.walk + " files: the rest was not mapped)" : "") + "; code and config files: " + m.code + "; test files left out: " + m.tests + ".");
  const areas = SCAN_AREAS.filter((a) => m.areas[a.id]).map((a) => a.label + " " + m.areas[a.id]);
  L.push("Risky areas found (files): " + (areas.length ? areas.join(", ") : "none by name or by their words") + ".");
  L.push("Picked for review, riskiest first (" + m.picked.length + " files, " + kb(m.bytes) + "; caps " + caps.files + " files, " + kb(caps.bytes) + "):");
  for (const p of m.picked) L.push("- " + p.path + " [" + p.areas.join(", ") + "]");
  const skip = [];
  const dirs = Object.keys(m.skippedDirs);
  if (dirs.length) skip.push("folders not mapped: " + dirs.slice(0, 12).join(", ") + (dirs.length > 12 ? " and " + (dirs.length - 12) + " more" : ""));
  if (m.skipped["too big"].length) skip.push("files over " + kb(caps.fileBytes) + ": " + m.skipped["too big"].slice(0, 10).join(", ") + (m.skipped["too big"].length > 10 ? " and " + (m.skipped["too big"].length - 10) + " more" : ""));
  for (const k of ["lock file", "minified or generated", "binary", "docs"]) if (m.skipped[k]) skip.push(m.skipped[k] + " " + k + (m.skipped[k] === 1 ? "" : k === "binary" || k === "docs" ? "" : "s"));
  if (m.left.length) skip.push(m.left.length + " more risky files past the cap: " + m.left.slice(0, 15).map((x) => x.path).join(", ") + (m.left.length > 15 ? " …" : ""));
  if (m.walkCut) skip.push("everything past the first " + caps.walk + " files");
  L.push("Skipped: " + (skip.length ? skip.join("; ") : "nothing") + ".");
  L.push("Your limits for this scan: " + caps.reads + " different files read, " + caps.searches + " grep or glob searches. Name in the report's Coverage what you did not examine.");
  return L.join("\n");
}

/**
 * THE SCAN'S ASK (the security-review prompt's structure, reworded for a whole project in a chat). The report's format is
 * the owner's: a summary line, findings by severity with file:line, what is wrong, why it matters and the fix, then
 * "Which should I fix?".
 */
export const SECSCAN_TEXT = [
  "Run a security scan of this whole project, as a senior security engineer would. You may ONLY read and search files (read, grep, glob). Do NOT change any file, run any command or use the web: any other tool is refused during the scan.",
  "",
  "OBJECTIVE: find HIGH-CONFIDENCE security vulnerabilities that could really be exploited. This is not a general code review: report only issues you are more than 80% sure are exploitable, with a concrete way in. Better to miss a theoretical issue than to report a false positive.",
  "",
  "STEPS:",
  "1. Scope: start from the project map below. Read the README and any SECURITY.md first for what is trusted and what is intended behavior.",
  "2. Threat model and attack surface: who can reach the code (people on the internet, signed-in users, admins, only the local machine), the entry points (routes, handlers, command-line arguments, files read, messages received) and where trust changes.",
  "3. Scanning: read the risky files and trace data from each input to sensitive operations (database queries, commands, file paths, HTML output, outbound requests, sign-in and permission checks). Look for these categories:",
  "   - Input validation: SQL, command, NoSQL, template and XXE injection; path traversal.",
  "   - Authentication and authorization: sign-in bypass, privilege escalation, broken session or JWT handling, missing permission checks.",
  "   - Crypto and secrets: hardcoded keys, tokens or passwords; weak algorithms; poor key handling; weak randomness; certificate checks turned off.",
  "   - Injection and code execution: unsafe deserialization (pickle, YAML), eval, cross-site scripting.",
  "   - Data exposure: sensitive data in logs, personal data handling, API responses that leak data, debug information.",
  "   - Network: server-side request forgery to internal hosts, permissive CORS with credentials.",
  "   - Dependencies: how they are pulled in (install scripts, packages from URLs or git, unpinned security-critical packages). Do not report a package only for being old.",
  "4. Verify each candidate on its own: read the code path again, end to end, and check that nothing upstream already blocks it (validation, escaping, a framework default, a permission check). Drop it if confidence is below 0.8.",
  "5. Rank what survives by severity: HIGH = directly exploitable, leading to remote code execution, a data breach or a sign-in bypass; MEDIUM = needs specific conditions but has significant impact; LOW = defense in depth, lower impact.",
  "6. Suggest a fix for each: the smallest change that closes it.",
  "",
  "DO NOT REPORT: denial of service or resource exhaustion; missing rate limits; memory safety in memory-safe languages; regular expression denial of service; open redirects; secrets in files that are not committed and are otherwise protected; issues only in tests, docs or Markdown files; missing hardening with no concrete vulnerability; outdated libraries with no exploitable path; input validation gaps on fields that are not security critical.",
  "",
  "REPORT, as your answer in the chat, in normal message style:",
  "- First line, a one-sentence summary: what you scanned and how many findings of each severity (for example: Scanned 42 files across sign-in, routes and uploads: 1 high, 2 medium, 0 low.).",
  "- Then \"## Findings\", most severe first, numbered. Each finding: a heading line \"### 1. HIGH: <short title>\", then the place as `path/to/file.ext:LINE`, then three short lines: **What's wrong:** … **Why it matters:** (how an attacker would use it) … **Fix:** … and one last line: Confidence: 0.9.",
  "- Then \"## Coverage\": the areas you examined, and what you skipped or could not reach (from the map's Skipped line and your own limits).",
  "- If nothing survives, say \"No high-confidence vulnerabilities found.\" after the summary, then the Coverage.",
  "- End with the line: Which should I fix?",
  "",
  "Change nothing now. Fix only what the person picks, after they answer.",
].join("\n");

/** The refusal of a tool the scan does not offer, said to the model. */
export const secScanRefusal = (name) => "error: the security scan is read-only: " + String(name || "this tool").slice(0, 40) + " is not available during it (only read, grep and glob). Change nothing; finish the scan and write the report.";
/** The refusals once a cap is reached. */
export const SCAN_READS_DONE = "error: the scan's limit of " + SCAN_CAPS.reads + " different files is reached. Read nothing more: write the report now, and name what you did not examine under Coverage.";
export const SCAN_SEARCHES_DONE = "error: the scan's limit of " + SCAN_CAPS.searches + " searches is reached. Search no more: write the report now, and name what you did not examine under Coverage.";

/**
 * THE SCAN'S COUNTER: whether a call may run, or the refusal to give instead. Reads count different files (reading the same
 * file again, for another part, is free); grep and glob count each call.
 */
export function scanBudget(caps = SCAN_CAPS) {
  const read = new Set();
  let searches = 0;
  const peek = (name, args) => {
    if (!secScanTool(name)) return secScanRefusal(name);
    if (name === "read") { const p = String((args && (args.path || args.file_path)) || ""); return read.has(p) || read.size < caps.reads ? "" : SCAN_READS_DONE; }
    return searches < caps.searches ? "" : SCAN_SEARCHES_DONE;
  };
  return {
    /** The refusal a call would get now, without counting it. */
    peek,
    check(name, args) {
      if (!secScanTool(name)) return secScanRefusal(name);
      if (name === "read") {
        const p = String((args && (args.path || args.file_path)) || "");
        if (read.has(p)) return "";
        if (read.size >= caps.reads) return SCAN_READS_DONE;
        read.add(p);
        return "";
      }
      if (searches >= caps.searches) return SCAN_SEARCHES_DONE;
      searches++;
      return "";
    },
    get reads() { return read.size; },
    get searches() { return searches; },
  };
}

/** The turn's text for `/security-scan [what to focus on]`. */
export function secScanTurn(more) {
  const m = String(more || "").trim().slice(0, 2000);
  return SECSCAN_TEXT + (m ? "\n\nThe person added (an area to focus on, or something about the system): " + m : "");
}
