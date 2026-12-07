/**
 * /DESIGN-SYNC ON CODER'S MACHINE (2026-12-01; owner approved building Claude Code's /design-sync for Coder). Claude
 * Code's docs: "`/design-sync` publishes the components in a React design system's repository to claude.ai as a Design
 * System artifact, so your designs use your real components." Here it publishes them as a Coder page made from the
 * Design System type (coder:type/design-system).
 *
 * The /design-sync command (coder-page-skills.mjs) runs this file with the chat's shell, in the repository, as the
 * unprivileged user, so the repository's own code it renders runs where Coder's commands do:
 *   node /app/coder-design-sync.mjs scan [--name "Acme DS"]   finds the components and tokens, renders every component
 *                                                            (each story, or once with its name as children), writes
 *                                                            .design-sync/design-system.json and prints a report
 *   node /app/coder-design-sync.mjs diff <page.json>          what this sync adds, replaces and removes on the page
 *   node /app/coder-design-sync.mjs link <url> --name "…"     records the page in .design-sync/artifact.json
 * It renders with the React (and esbuild or TypeScript, for JSX and TS) installed in the project, never one it downloads
 * (Claude Code's changelog: "Changed `/design-sync`'s fallback build of the reference Storybook to use only a Storybook
 * installed in the project").
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync, rmSync } from "node:fs";
import { join, relative, dirname, basename, extname, resolve } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";

export const LINK_FILE = ".design-sync/artifact.json";
export const DATA_FILE = ".design-sync/design-system.json";
const BUILD_DIR = ".design-sync/build";
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "out", "coverage", ".next", "storybook-static", ".design-sync"]);
const CODE = /\.(jsx|tsx|js|mjs|ts)$/;
const NOT_COMPONENT = /\.(stories|story|test|spec)\.|\.d\.ts$/;
// THE SIZE LIMITS (2026-12-07): Claude Code's "At most 4,080 published files and 256 MiB in total. Count up to two files per
// component ... To fit, tell Claude which components to exclude". A sync over either is refused with a clear message (it
// used to stop reading the repository at 400 files without saying so). WALK_LIMIT only guards the walk itself.
export const MAX_PUBLISHED_FILES = 4080;
export const MAX_TOTAL_BYTES = 256 * 1024 * 1024;
export const FILES_PER_COMPONENT = 2;
const WALK_LIMIT = 200000;
/** A refusal when a sync is over Claude Code's limits, or "". */
export function overLimits({ components = 0, bytes = 0 } = {}) {
  const files = components * FILES_PER_COMPONENT;
  if (files > MAX_PUBLISHED_FILES) return "Too big to sync: " + components + " components make up to " + files + " published files, over the limit of " + MAX_PUBLISHED_FILES.toLocaleString("en-US") + " (two per component). Nothing was published. Tell Coder which components to leave out and sync again.";
  if (bytes > MAX_TOTAL_BYTES) return "Too big to sync: the design system is " + (bytes / 1048576).toFixed(1) + " MiB, over the limit of 256 MiB. Nothing was published. Tell Coder which components to leave out and sync again.";
  return "";
}

/** The link from an earlier sync ({ url, name, type, synced }), or null. */
export function readLink(dir) {
  try { const j = JSON.parse(readFileSync(join(dir, LINK_FILE), "utf8")); return j && typeof j.url === "string" && j.url ? j : null; } catch { return null; }
}
/** Records the page this repository syncs to (to be committed, so teammates update the same page). */
export function writeLink(dir, { url, name, now = new Date() }) {
  mkdirSync(join(dir, ".design-sync"), { recursive: true });
  const j = { url: String(url), name: String(name || "Design system"), type: "coder:type/design-system", synced: now.toISOString() };
  writeFileSync(join(dir, LINK_FILE), JSON.stringify(j, null, 2) + "\n");
  return j;
}

function walk(dir, root, out) {
  let names = [];
  try { names = readdirSync(dir).sort(); } catch { return out; }
  for (const n of names) {
    if (out.length >= WALK_LIMIT) { out.truncated = true; break; }
    if (n.startsWith(".") || SKIP_DIRS.has(n)) continue;
    const p = join(dir, n);
    let st; try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) walk(p, root, out); else out.push(relative(root, p));
  }
  return out;
}
/** Every file worth reading (paths relative to the repository; node_modules, builds and hidden folders left out). */
export const repoFiles = (dir) => walk(dir, dir, []);
/** The files that hold components: a capitalized name, code, not a story or test. */
export function componentFiles(files) {
  return files.filter((f) => CODE.test(f) && !NOT_COMPONENT.test(f) && /^[A-Z]/.test(basename(f)));
}
/** A component's stories file beside it (Button.stories.jsx …), or "". */
export function storiesFor(files, f) {
  const stem = join(dirname(f), basename(f, extname(f)));
  return files.find((x) => x.startsWith(stem + ".stories.") || x.startsWith(stem + ".story.")) || "";
}

// THE TOKENS: custom properties on :root (light) and under a dark scheme or [data-theme="dark"] / .dark (dark), mapped to
// the Design System type's names where the name says which it is; every other color is kept under its own name.
const ROLE = [["accentText", /(on-?(primary|accent)|(primary|accent)-?(fg|foreground|text|contrast))$/], ["accent", /(primary|accent|brand)$/], ["bg", /(^|-)(bg|background)$/], ["surface", /(surface|card|panel)$/], ["text", /(^|-)(text|fg|foreground)$/], ["muted", /muted|subtle|secondary-?text/], ["border", /border|outline|divider/]];
const camel = (s) => s.replace(/-+([a-z0-9])/g, (_, c) => c.toUpperCase()).replace(/^[^a-zA-Z]+/, "");
const isColor = (v) => /^(#[0-9a-f]{3,8}|rgba?\(|hsla?\(|oklch\(|oklab\(|lab\(|lch\(|color-mix\()/i.test(v.trim());
function declsOf(block) { const out = {}; for (const m of block.matchAll(/--([\w-]+)\s*:\s*([^;}]+)/g)) out[m[1]] = m[2].trim(); return out; }
export function tokensFrom(css) {
  const light = {}, dark = {}, font = {}, radius = [];
  const put = (into, vars, all) => {
    for (const [k, v] of Object.entries(vars)) {
      const key = k.toLowerCase();
      if (/font|family/.test(key) && !isColor(v)) { if (/head|display/.test(key)) font.heading = v; else if (/body|sans|base|^font$/.test(key)) font.body = font.body || v; continue; }
      if (/radius|rounded/.test(key)) { radius.push(v); continue; }
      if (!isColor(v)) continue;
      const role = ROLE.find(([, re]) => re.test(key));
      const name = role ? role[0] : camel(key.replace(/^(color|colour|c)-/, ""));
      if (name && /^[a-zA-Z][a-zA-Z0-9]{0,30}$/.test(name) && (all || !(name in into))) into[name] = v;
    }
  };
  const darkCss = [];
  for (const m of css.matchAll(/@media[^{]*prefers-color-scheme\s*:\s*dark[^{]*\{([\s\S]*?\})\s*\}/g)) darkCss.push(m[1]);
  for (const m of css.matchAll(/(?:\[data-theme=["']?dark["']?\]|\.dark|\.theme-dark)[^{,]*\{([^}]*)\}/g)) darkCss.push(m[1]);
  const lightCss = css.replace(/@media[^{]*prefers-color-scheme\s*:\s*dark[^{]*\{[\s\S]*?\}\s*\}/g, "");
  for (const m of lightCss.matchAll(/(^|[},\s]):root\s*\{([^}]*)\}/g)) put(light, declsOf(m[2]), false);
  for (const b of darkCss) put(dark, declsOf(b), true);
  return { light, dark, font, radius: radius[0] || "" };
}

// THE BUILD: each code file copied to .design-sync/build as .mjs, JSX and TypeScript compiled with the project's own
// esbuild or TypeScript, its CSS imports taken out (their files go in the page's CSS) and its relative imports pointed at
// the copies. Node then imports the copies, and react resolves from the project's node_modules.
function projectRequire(dir) { return createRequire(join(dir, "package.json")); }
/** A compiler from the project (esbuild, else TypeScript), or null. */
export function projectCompiler(dir) {
  const req = projectRequire(dir);
  try { const es = req("esbuild"); return { name: "esbuild", run: (src, f) => es.transformSync(src, { loader: /\.tsx$/.test(f) ? "tsx" : /\.ts$/.test(f) ? "ts" : "jsx", format: "esm", jsx: "automatic", sourcefile: f }).code }; } catch { /* none */ }
  try { const ts = req("typescript"); return { name: "typescript", run: (src, f) => ts.transpileModule(src, { fileName: f, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText }; } catch { /* none */ }
  return null;
}
function buildFile(dir, f, compiler, cssFiles) {
  let src = readFileSync(join(dir, f), "utf8");
  src = src.replace(/^\s*import\s+(?:[\w*{}\s,]+from\s+)?["']([^"']+\.(?:css|scss|sass|less))["'];?\s*$/gm, (_, spec) => { cssFiles.add(join(dirname(f), spec)); return ""; });
  if (/\.(tsx|ts|jsx)$/.test(f) && !compiler) throw new Error("needs esbuild or typescript installed in the project to compile " + extname(f) + " files");
  if (compiler) src = compiler.run(src, f); // (plain .js may hold JSX too)
  src = src.replace(/(from\s+|import\s*\(\s*|import\s+)(["'])(\.{1,2}\/[^"']+)\2/g, (m, pre, q, spec) => {
    const base = spec.replace(CODE, "");
    const tries = (CODE.test(spec) ? [spec] : []).concat([".jsx", ".tsx", ".js", ".mjs", ".ts", "/index.jsx", "/index.tsx", "/index.js", "/index.ts"].map((e) => base + e));
    for (const t of tries) {
      const real = join(dir, dirname(f), t);
      if (existsSync(real) && statSync(real).isFile()) return pre + q + relative(dirname(join(dir, f)), real).replace(/^(?!\.)/, "./").replace(CODE, ".mjs") + q;
    }
    return m;
  });
  const out = join(dir, BUILD_DIR, f.replace(CODE, ".mjs"));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, src);
  return out;
}

// HTML TO A TREE: React's static markup turned into the element trees the Design System page draws.
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const unent = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|#39|apos|nbsp);/gi, (m, e) => (e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }[e.toLowerCase()]));
export function htmlToTree(html) {
  const root = ["div", {}], stack = [root];
  const re = /<!--[\s\S]*?-->|<\/([\w:-]+)\s*>|<([\w:-]+)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1];
    if (m[1]) { const i = stack.map((n) => n[0]).lastIndexOf(m[1].toLowerCase()); if (i > 0) stack.length = i; }
    else if (m[2]) {
      const attrs = {};
      for (const a of (m[3] || "").matchAll(/([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[a[1]] = unent(a[2] ?? a[3] ?? a[4] ?? "");
      const el = [m[2].toLowerCase(), attrs];
      top.push(el);
      if (!m[4] && !VOID.has(el[0])) stack.push(el);
    } else if (m[5]) top.push(unent(m[5]));
  }
  return root.length === 3 && Array.isArray(root[2]) ? root[2] : root;
}

const isComponent = (k, v) => /^[A-Z]/.test(k) && (typeof v === "function" || (v && typeof v === "object" && v.$$typeof));
/** The stories in a CSF stories module: [{ label, component?, args }]. */
function storiesOf(mod) {
  const meta = mod.default && typeof mod.default === "object" ? mod.default : {};
  const out = [];
  for (const [k, v] of Object.entries(mod)) {
    if (k === "default" || !/^[A-Z]/.test(k) || !v) continue;
    const args = { ...(meta.args || {}), ...((v && v.args) || {}) };
    out.push({ label: (v && v.name) || k.replace(/([a-z])([A-Z])/g, "$1 $2"), component: meta.component || null, args, render: typeof v === "function" ? v : typeof v.render === "function" ? v.render : null });
  }
  return { meta, stories: out.slice(0, 8) };
}

/**
 * The sync's scan: every component found and rendered. Answers { data, report } where data is the Design System page's
 * data file and report says, for each component, whether it rendered (Claude Code: "A first-time sync verifies every
 * component").
 */
export async function scan(dir, { name = "", now = new Date(), compiler } = {}) {
  dir = resolve(dir);
  const pkg = (() => { try { return JSON.parse(readFileSync(join(dir, "package.json"), "utf8")); } catch { return {}; } })();
  const link = readLink(dir);
  const dsName = String(name || "").trim() || (link && link.name) || String(pkg.name || basename(dir)).replace(/^@[^/]+\//, "");
  const report = { folder: dir, name: dsName, link: link ? link.url : null, compiler: null, components: [], tokens: 0, problems: [] };
  const req = projectRequire(dir);
  let React, Server;
  try { React = req("react"); Server = req("react-dom/server"); } catch { report.problems.push("React isn't installed in the project: install its dependencies first (react and react-dom). Nothing was rendered."); return { data: null, report }; }
  if (compiler === undefined) compiler = projectCompiler(dir);
  report.compiler = compiler ? compiler.name : null;
  const files = repoFiles(dir), comps = componentFiles(files), cssFiles = new Set();
  if (files.truncated) { report.problems.push("Too big to sync: the repository has more than " + WALK_LIMIT.toLocaleString("en-US") + " files outside node_modules and builds. Nothing was published. Run /design-sync in the folder that holds the components."); return { data: null, report }; }
  const early = overLimits({ components: comps.length });
  if (early) { report.problems.push(early); return { data: null, report }; }
  rmSync(join(dir, BUILD_DIR), { recursive: true, force: true });
  const built = new Map();
  for (const f of files.filter((x) => CODE.test(x))) { try { built.set(f, buildFile(dir, f, compiler, cssFiles)); } catch (e) { built.set(f, e); } }
  const seen = new Set(), components = [];
  const render = (C, props) => Server.renderToStaticMarkup(React.createElement(C, props));
  for (const f of comps) {
    const out = built.get(f);
    if (out instanceof Error) { report.components.push({ file: f, ok: false, error: out.message }); continue; }
    let mod;
    try { mod = await import(pathToFileURL(out).href); } catch (e) { report.components.push({ file: f, ok: false, error: "could not load: " + String(e && e.message || e).split("\n")[0] }); continue; }
    const st = storiesFor(files, f); let stories = null;
    if (st && !(built.get(st) instanceof Error)) { try { stories = storiesOf(await import(pathToFileURL(built.get(st)).href)); } catch (e) { report.components.push({ file: st, ok: false, error: "stories could not load: " + String(e && e.message || e).split("\n")[0] }); } }
    for (const [k, C] of Object.entries(mod)) {
      const cname = k === "default" ? basename(f, extname(f)) : k;
      if (!isComponent(cname, C) || seen.has(cname)) continue;
      // (Names are the key, so a component found twice is kept once: the page never loses one to a rename.)
      seen.add(cname);
      const mine = stories && stories.stories.filter((s) => !s.component || s.component === C);
      const variants = mine && mine.length ? mine : [{ label: "Default", args: { children: cname } }];
      const examples = [], errors = [];
      for (const v of variants) {
        try {
          const html = v.render ? Server.renderToStaticMarkup(v.render(v.args, {})) : render(C, v.args);
          examples.push({ label: v.label, tree: htmlToTree(html) });
        } catch (e) { errors.push(v.label + ": " + String(e && e.message || e).split("\n")[0]); }
      }
      const doc = (stories && stories.meta && stories.meta.parameters && stories.meta.parameters.docs && stories.meta.parameters.docs.description && stories.meta.parameters.docs.description.component) || "";
      report.components.push({ name: cname, file: f, ok: examples.length > 0 && !errors.length, examples: examples.length, ...(errors.length ? { error: errors.join("; ") } : {}) });
      if (examples.length) components.push({ name: cname, file: f, description: String(doc).slice(0, 400), examples });
    }
  }
  rmSync(join(dir, BUILD_DIR), { recursive: true, force: true });
  const allCss = files.filter((f) => /\.css$/.test(f)).map((f) => readFileSync(join(dir, f), "utf8"));
  const tokens = tokensFrom(allCss.join("\n"));
  const css = [...new Set([...cssFiles].filter((f) => existsSync(join(dir, f))))].map((f) => readFileSync(join(dir, f), "utf8"));
  // (The page's CSS: the CSS the components import, and the files holding the tokens they use.)
  const tokenFiles = files.filter((f) => /\.css$/.test(f) && /:root\s*\{[^}]*--/.test(readFileSync(join(dir, f), "utf8")) && !cssFiles.has(f)).map((f) => readFileSync(join(dir, f), "utf8"));
  report.tokens = Object.keys(tokens.light).length;
  if (!components.length) report.problems.push("No React components rendered: looked for code files with a capitalized name (Button.jsx …) outside node_modules.");
  const light = Object.keys(tokens.light).length ? tokens.light : { bg: "#ffffff", text: "#111111", accent: "#2f6fdf", accentText: "#ffffff" };
  const data = {
    name: dsName, description: String(pkg.description || "").slice(0, 600),
    tokens: { light, dark: tokens.dark },
    font: { ...(tokens.font.body ? { body: tokens.font.body } : {}), ...(tokens.font.heading ? { heading: tokens.font.heading } : {}) },
    ...(tokens.radius ? { radius: tokens.radius } : {}),
    components, css: [...tokenFiles, ...css].join("\n").slice(0, 200000),
    source: { repo: String((pkg.repository && (pkg.repository.url || pkg.repository)) || pkg.name || basename(dir)).slice(0, 200), synced: now.toISOString() },
  };
  const late = overLimits({ components: components.length, bytes: Buffer.byteLength(JSON.stringify(data)) });
  if (late) { report.problems.push(late); return { data: null, report }; }
  return { data, report };
}

/** What this sync changes on the page: { add, replace, remove } (component names), from the page's current data. */
export function diff(current, next) {
  const was = new Map(((current && current.components) || []).map((c) => [c.name, JSON.stringify(c)]));
  const now = new Map(((next && next.components) || []).map((c) => [c.name, JSON.stringify(c)]));
  return { add: [...now.keys()].filter((k) => !was.has(k)), replace: [...now.keys()].filter((k) => was.has(k) && was.get(k) !== now.get(k)), remove: [...was.keys()].filter((k) => !now.has(k)) };
}

function argOf(argv, flag) { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] || "" : ""; }
export async function main(argv, { cwd = process.cwd(), log = (s) => process.stdout.write(s + "\n") } = {}) {
  const [cmd, ...rest] = argv;
  if (cmd === "scan") {
    const { data, report } = await scan(cwd, { name: argOf(rest, "--name") });
    if (data) { mkdirSync(join(cwd, ".design-sync"), { recursive: true }); writeFileSync(join(cwd, DATA_FILE), JSON.stringify(data, null, 1) + "\n"); report.dataFile = DATA_FILE; }
    log(JSON.stringify(report, null, 1));
    return data ? 0 : 1;
  }
  if (cmd === "diff") {
    const cur = rest[0] ? JSON.parse(readFileSync(resolve(cwd, rest[0]), "utf8")) : null;
    const next = JSON.parse(readFileSync(join(cwd, DATA_FILE), "utf8"));
    log(JSON.stringify(diff(cur && cur.data ? cur.data : cur, next), null, 1));
    return 0;
  }
  if (cmd === "link") {
    if (!rest[0] || rest[0].startsWith("--")) { log("usage: link <page url> --name \"…\""); return 2; }
    log(JSON.stringify(writeLink(cwd, { url: rest[0], name: argOf(rest, "--name") }), null, 1));
    return 0;
  }
  log("usage: coder-design-sync.mjs scan [--name \"…\"] | diff <page.json> | link <url> --name \"…\"");
  return 2;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { process.stderr.write(String(e && e.stack || e) + "\n"); process.exitCode = 1; });
