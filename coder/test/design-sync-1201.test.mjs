// /DESIGN-SYNC (2026-12-01): Claude Code's "/design-sync publishes the components in a React design system's repository
// to claude.ai as a Design System artifact", built for Coder: the /design-sync command (container/coder-page-skills.mjs),
// the work on the machine (container/coder-design-sync.mjs) and the Design System type's rendered components
// (src/coder-page-types/design-system.mjs). The fixture is a tiny React design system written to a temp folder with a
// stand-in react and react-dom/server in its node_modules: no installs, no network, no model calls.
//
// A screenshot of the synced page is written to docs/screens/design-sync-1201-page.png when DESIGN_SYNC_SCREENS=1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import * as DS from "../container/coder-design-sync.mjs";
import { PAGE_SKILLS, withPageSkills, DESIGN_SYNC_RUN } from "../container/coder-page-skills.mjs";
import { slashSkill } from "../container/coder-skills.mjs";
import { designSystem, normalizeDesignSystem, cleanTree } from "../src/coder-page-types/design-system.mjs";
import * as ART from "../src/coder-artifacts.mjs";

const FAKE_REACT = `"use strict";
exports.createElement = function (type, props) { var kids = Array.prototype.slice.call(arguments, 2); var p = Object.assign({}, props || {}); if (kids.length) p.children = kids.length === 1 ? kids[0] : kids; return { $$typeof: "el", type: type, props: p }; };`;
const FAKE_SERVER = `"use strict";
var esc = function (s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
function r(n) { if (n == null || n === false || n === true) return ""; if (Array.isArray(n)) return n.map(r).join(""); if (typeof n !== "object") return esc(n);
  if (typeof n.type === "function") return r(n.type(n.props));
  var a = "", p = n.props || {}; Object.keys(p).forEach(function (k) { if (k === "children" || typeof p[k] === "function") return; var name = k === "className" ? "class" : k; if (p[k] === true) a += " " + name; else if (p[k] !== false && p[k] != null) a += " " + name + '="' + esc(p[k]) + '"'; });
  return "<" + n.type + a + ">" + r(p.children) + "</" + n.type + ">"; }
exports.renderToStaticMarkup = r;`;
const FILES = {
  "package.json": JSON.stringify({ name: "@acme/ds", description: "Acme's components.", repository: { url: "https://github.com/acme/ds" } }),
  "node_modules/react/package.json": JSON.stringify({ name: "react", main: "index.js" }),
  "node_modules/react/index.js": FAKE_REACT,
  "node_modules/react-dom/package.json": JSON.stringify({ name: "react-dom" }),
  "node_modules/react-dom/server.js": FAKE_SERVER,
  "src/tokens.css": ":root { --color-bg: #ffffff; --color-text: #111827; --color-primary: #5b3df5; --color-on-primary: #ffffff; --color-border: #e5e7eb; --color-success: #16a34a; --font-body: Inter, sans-serif; --radius: 10px; }\n@media (prefers-color-scheme: dark) { :root { --color-bg: #0b0b12; --color-text: #f3f4f6; --color-primary: #9b87ff; } }",
  "src/Button.css": ".btn { background: var(--color-primary); color: var(--color-on-primary); border-radius: var(--radius); padding: 8px 14px; border: 0 } .btn.ghost { background: transparent; color: var(--color-primary); background-image: url(https://evil.example/x.png) } @import 'https://evil.example/x.css';",
  "src/Button.js": "import React from 'react';\nimport './Button.css';\nexport function Button({ variant = 'solid', children, onClick }) { return React.createElement('button', { className: variant === 'ghost' ? 'btn ghost' : 'btn', onClick }, children); }\n",
  "src/Button.stories.js": "import { Button } from './Button';\nexport default { component: Button, args: { children: 'Save' }, parameters: { docs: { description: { component: 'The main action.' } } } };\nexport const Solid = {};\nexport const Ghost = { args: { variant: 'ghost', children: 'Cancel' } };\n",
  "src/Badge.js": "import React from 'react';\nimport { Icon } from './icons/Icon.js';\nconst Badge = ({ children }) => React.createElement('span', { className: 'badge', 'aria-label': 'status' }, React.createElement(Icon), children);\nexport default Badge;\n",
  "src/icons/Icon.js": "import React from 'react';\nexport function Icon() { return React.createElement('svg', { viewBox: '0 0 8 8', width: 8, height: 8 }, React.createElement('circle', { cx: 4, cy: 4, r: 4, fill: 'currentColor' })); }\n",
  "src/Broken.js": "export function Broken() { throw new Error('needs a ThemeProvider'); }\n",
  "src/Card.jsx": "export const Card = ({ children }) => <div className=\"card\">{children}</div>;\n",
  "src/helpers.js": "export const notAComponent = 1;\n",
};
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "coder-design-sync-"));
  for (const [f, s] of Object.entries(FILES)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), s); }
  return dir;
}

test("DS1 the scan: finds the capitalized component files (not stories, tests or helpers), renders each story, reports the ones that fail", async () => {
  const dir = fixture();
  try {
    assert.deepEqual(DS.componentFiles(DS.repoFiles(dir)).sort(), ["src/Badge.js", "src/Broken.js", "src/Button.js", "src/Card.jsx", "src/icons/Icon.js"]);
    const { data, report } = await DS.scan(dir, { compiler: null, now: new Date("2026-12-01T10:00:00Z") });
    assert.equal(report.name, "ds", "the package's name is the suggestion");
    assert.equal(report.link, null, "no earlier sync");
    const by = Object.fromEntries(report.components.map((c) => [c.name || c.file, c]));
    assert.equal(by.Button.ok, true); assert.equal(by.Button.examples, 2);
    assert.equal(by.Badge.ok, true, "a default export takes its file's name");
    assert.equal(by.Broken.ok, false); assert.match(by.Broken.error, /needs a ThemeProvider/);
    assert.match(by["src/Card.jsx"].error, /needs esbuild or typescript installed in the project/);
    const btn = data.components.find((c) => c.name === "Button");
    assert.equal(btn.description, "The main action.");
    assert.deepEqual(btn.examples.map((x) => x.label), ["Ghost", "Solid"]); // (a module's exports come in name order)
    assert.deepEqual(btn.examples[1].tree, ["button", { class: "btn" }, "Save"]);
    assert.deepEqual(btn.examples[0].tree, ["button", { class: "btn ghost" }, "Cancel"]);
    const badge = data.components.find((c) => c.name === "Badge");
    assert.equal(badge.examples[0].tree[2][0], "svg", "its relative import was built and rendered too");
    assert.equal(data.tokens.light.accent, "#5b3df5"); assert.equal(data.tokens.light.accentText, "#ffffff"); assert.equal(data.tokens.light.success, "#16a34a");
    assert.equal(data.tokens.dark.bg, "#0b0b12"); assert.equal(data.font.body, "Inter, sans-serif"); assert.equal(data.radius, "10px");
    assert.match(data.css, /\.btn \{/); assert.match(data.css, /--color-primary/);
    assert.deepEqual(data.source, { repo: "https://github.com/acme/ds", synced: "2026-12-01T10:00:00.000Z" });
    assert.ok(!existsSync(join(dir, ".design-sync/build")), "the build is cleaned up");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("DS2 the project's compiler builds JSX; with no React installed nothing renders and the report says to install the project's dependencies", async () => {
  const dir = fixture();
  try {
    const fake = { name: "esbuild", run: (src) => src.replace('<div className="card">{children}</div>', "React.createElement('div', { className: 'card' }, children)").replace(/^/, "import React from 'react';\n") };
    const { data, report } = await DS.scan(dir, { compiler: fake, name: "Acme DS" });
    assert.equal(report.compiler, "esbuild"); assert.equal(report.name, "Acme DS");
    assert.deepEqual(data.components.find((c) => c.name === "Card").examples[0].tree, ["div", { class: "card" }, "Card"]);
    const bare = fixture(); rmSync(join(bare, "node_modules"), { recursive: true });
    const none = await DS.scan(bare, { compiler: null });
    rmSync(bare, { recursive: true, force: true });
    assert.equal(none.data, null); assert.match(none.report.problems[0], /React isn't installed in the project/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("DS3 .design-sync/artifact.json links the repository to its page; the next scan finds it and keeps the name; diff says what is added, replaced and removed", async () => {
  const dir = fixture();
  try {
    assert.equal(DS.readLink(dir), null);
    const j = DS.writeLink(dir, { url: "https://gofarther.dev/p/pabcdefghij", name: "Acme DS", now: new Date("2026-12-01T00:00:00Z") });
    assert.deepEqual(JSON.parse(readFileSync(join(dir, DS.LINK_FILE), "utf8")), j);
    assert.equal(j.type, "coder:type/design-system");
    const { data, report } = await DS.scan(dir, { compiler: null });
    assert.equal(report.link, "https://gofarther.dev/p/pabcdefghij"); assert.equal(report.name, "Acme DS");
    const old = { components: [{ name: "Button", examples: [] }, { name: "Gone" }, ...data.components.filter((c) => c.name === "Badge")] };
    assert.deepEqual(DS.diff(old, data), { add: ["Icon"], replace: ["Button"], remove: ["Gone"] });
    const out = []; const code = await DS.main(["scan"], { cwd: dir, log: (s) => out.push(s) });
    assert.equal(code, 0); assert.equal(JSON.parse(out[0]).dataFile, ".design-sync/design-system.json");
    writeFileSync(join(dir, "page.json"), JSON.stringify({ data: old }));
    await DS.main(["diff", "page.json"], { cwd: dir, log: (s) => out.push(s) });
    assert.deepEqual(JSON.parse(out[1]).remove, ["Gone"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("DS4 the page draws only cleaned element trees: no script, no handlers, no outside links or loads", () => {
  assert.deepEqual(cleanTree(["div", { onclick: "x", class: "a", style: "background:url(x)" }, ["script", {}, "alert(1)"], ["a", { href: "javascript:alert(1)" }, "go"], ["iframe", {}], "ok"]), ["div", { class: "a", style: "background:x)" }, ["a", { href: "#" }, "go"], "ok"]);
  assert.equal(cleanTree("text"), null);
  const n = normalizeDesignSystem({ tokens: { light: { bg: "#fff" } }, css: "@import 'x.css'; .b{background:url(https://evil/x.png)}</style><script>", components: [{ name: "B", kind: "button", examples: [{ label: "Solid", tree: ["button", {}, "Go"] }] }], source: { repo: "acme/ds", synced: "2026-12-01" } }).data;
  assert.equal(n.components[0].kind, "custom");
  assert.ok(!/@import|url\(|<\/?style/i.test(n.css), n.css);
  const page = designSystem.render(n);
  assert.ok(!/<script>alert|evil/.test(page));
  assert.match(page, /run \/design-sync again/);
  assert.match(page, /attachShadow/);
  // (A hand-made design system still draws its kinds from the tokens.)
  assert.equal(normalizeDesignSystem(designSystem.sample).data.components[0].kind, "button");
});

test("DS5 /design-sync: the owner's command, step by step as Claude Code's docs say it, in Coder's words; listed in the page's commands; on the machine's image", () => {
  const s = PAGE_SKILLS.find((x) => x.name === "design-sync");
  assert.ok(s.user && !s.model);
  const run = slashSkill("/design-sync Acme DS", withPageSkills([]));
  assert.equal(run.skill.name, "design-sync"); assert.equal(run.args, "Acme DS");
  const b = run.skill.body;
  for (const re of [/run: ELECTRON_RUN_AS_NODE=1 \S+ --no-warnings \S*coder-design-sync\.mjs'? scan/, /ask the owner to confirm the design system's name/, /type_url "coder:type\/design-system"/, /link <the page's url>/, /can't be undone: ask the owner to confirm/, /adds, replaces and removes/, /Commit \.design-sync\/artifact\.json/, /run \/design-sync again/, /Never install anything new just for the sync/]) assert.match(b, re);
  // (Not counting where this code itself is on disk, which the run command names: coder-own.mjs, 2026-12-04.)
  assert.ok(!/claude|anthropic/i.test(b.split(DESIGN_SYNC_RUN).join("") + s.description));
  const root = new URL("../", import.meta.url);
  assert.match(readFileSync(new URL("public/coder.js", root), "utf8"), /\['\/design-sync', 'Publish this repository\\'s React components as a Design System page/);
  assert.match(readFileSync(new URL("container/Dockerfile", root), "utf8"), / coder-page-skills\.mjs coder-design-sync\.mjs /);
});

test("DS6 the server keeps a synced page's components, CSS and source, and an update replaces them", async () => {
  const dir = fixture();
  try {
    const { data } = await DS.scan(dir, { compiler: null });
    const m = new Map(), b = { async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, v); }, async delete(k) { m.delete(k); } };
    const KEY = { CODER_TOKEN_KEY: "k".repeat(40) };
    const p = await ART.artifactNow(KEY, b, "u1", { kind: "coder" }, { op: "publish", type: "design-system", title: "Acme DS", data }, { now: 1000, chat: "c" });
    assert.ok(p.ok, p.error);
    const r = await ART.artifactNow(KEY, b, "u1", { kind: "coder" }, { op: "read", id: p.id });
    assert.equal(r.data.components.find((c) => c.name === "Button").examples.length, 2);
    assert.equal(r.data.source.repo, "https://github.com/acme/ds");
    const less = { ...data, components: data.components.filter((c) => c.name !== "Icon") };
    assert.ok((await ART.artifactNow(KEY, b, "u1", { kind: "coder" }, { op: "publish", id: p.id, base: 1, data: less }, { now: 2000, chat: "c" })).ok);
    assert.deepEqual(DS.diff(r.data, (await ART.artifactNow(KEY, b, "u1", { kind: "coder" }, { op: "read", id: p.id })).data).remove, ["Icon"]);
    if (process.env.DESIGN_SYNC_SCREENS === "1") {
      let chromium = null;
      try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { try { chromium = createRequire("/opt/node-tools/")("playwright").chromium; } catch { chromium = null; } }
      if (chromium) {
        const html = designSystem.render(normalizeDesignSystem(data).data);
        const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 });
        await pg.setContent(html); await pg.evaluate(() => document.getElementById("comps").scrollIntoView());
        await pg.screenshot({ path: new URL("../../docs/screens/design-sync-1201-page.png", import.meta.url).pathname, fullPage: true }); await br.close();
      }
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
