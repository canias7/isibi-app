// THE LANGUAGE SETTING (owner, 2026-12-17: "add like the 50 most used languages for now, translating the app coder speaks
// about and how coder talks both, that doesnt mean it cant speak other languages, but that is gonna set the default in it").
// One choice in Settings ▸ General ▸ Language: the page's words (public/i18n.js and public/i18n/<code>.json) and the
// language Coder answers in by default (container/coder-languages.mjs → the agent's instructions). No model is called here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import vm from "node:vm";
import { LANGUAGES, LANGUAGE_CODES, languageCode, languageFromAccept, languageSetting, languageName, languageRtl, languageNote } from "../container/coder-languages.mjs";
import { prefsOf, prefsChange, machinePrefs, replyLanguageFor, LOCAL_ACCOUNT_PREFS } from "../src/coder-routes.mjs";
import { withAccount, ACCOUNT_PREFS } from "../container/coder-local.mjs";
import { prefsIn } from "../container/server.mjs";
import { isAppPath } from "../src/coder-page.mjs";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";

const PUB = new URL("../public/", import.meta.url).pathname;
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const I18N = path.join(PUB, "i18n");
const ph = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(",");

// The page's own list, read from public/i18n.js in a bare sandbox (no page needed).
function pageLangs() {
  const store = new Map();
  const win = { navigator: { languages: ["en-US"], language: "en-US" }, localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } };
  const doc = { documentElement: { lang: "", dir: "" }, body: null, head: null, querySelector: () => null };
  const ctx = { window: win, navigator: win.navigator, localStorage: win.localStorage, document: doc, fetch: async () => ({ ok: false }), CustomEvent: class {}, MutationObserver: undefined };
  win.dispatchEvent = () => true;
  vm.runInNewContext(read("public/i18n.js"), ctx);
  return win.GF_I18N;
}

test("languages: 50, each once, the same list on the page and in the agent, four right to left", () => {
  assert.equal(LANGUAGES.length, 50);
  assert.equal(new Set(LANGUAGE_CODES).size, 50);
  const page = pageLangs();
  assert.deepEqual(JSON.parse(JSON.stringify(page.LANGS)), LANGUAGES.map((l) => [l[0], l[1], l[2], l[3]]));
  assert.deepEqual(LANGUAGES.filter((l) => l[3]).map((l) => l[0]).sort(), ["ar", "fa", "he", "ur"]);
  assert.equal(LANGUAGE_CODES[0], "en");
  for (const c of ["en", "es", "zh-CN", "zh-TW", "hi", "ar", "pt", "uz", "ja", "de", "fil", "nb"]) assert.ok(LANGUAGE_CODES.includes(c), c);
});

test("languages: a computer's or browser's language tag finds its language, or none", () => {
  assert.equal(languageCode("es-MX"), "es");
  assert.equal(languageCode("zh"), "zh-CN");
  assert.equal(languageCode("zh-Hant-HK"), "zh-TW");
  // (One Portuguese since the owner's "just portuguesse", 2026-12-17: every pt-* computer language is it, and the
  // two settings saved earlier that day, pt-BR and pt-PT, read as it.)
  for (const t of ["pt", "pt-BR", "pt-PT", "pt_AO"]) assert.equal(languageCode(t), "pt", t);
  assert.equal(languageFromAccept("pt-PT,pt;q=0.9"), "pt");
  assert.equal(languageSetting("pt-BR"), "pt");
  assert.equal(languageSetting("pt-PT"), "pt");
  assert.ok(!LANGUAGE_CODES.includes("pt-BR") && !LANGUAGE_CODES.includes("pt-PT"));
  assert.equal(languageCode("uz-Latn-UZ"), "uz");
  assert.equal(languageCode("tl"), "fil");
  assert.equal(languageCode("no"), "nb");
  assert.equal(languageCode("iw"), "he");
  assert.equal(languageCode("xx-YY"), "");
  assert.equal(languageFromAccept("fr-CA,fr;q=0.9,en;q=0.8"), "fr");
  assert.equal(languageFromAccept("xx,de;q=0.5"), "de");
  assert.equal(languageFromAccept(""), "en");
  assert.equal(languageFromAccept("tlh"), "en");
  assert.equal(languageSetting("ja"), "ja");
  assert.equal(languageSetting("JA"), "");
  assert.equal(languageSetting("klingon"), "");
  assert.equal(languageName("de"), "German");
  assert.ok(languageRtl("ar") && !languageRtl("es"));
  const page = pageLangs();
  assert.equal(page.codeOf("es-MX"), "es");
  assert.equal(page.codeOf("zh-Hant-TW"), "zh-TW");
  assert.equal(page.codeOf("nn"), "nb");
  assert.equal(page.codeOf("xx"), "");
  assert.equal(page.computerLang(), "en");
});

test("languages: every language file is valid JSON with the English file's keys, placeholders and product names", () => {
  const files = readdirSync(I18N).filter((f) => f.endsWith(".json"));
  assert.deepEqual(files.map((f) => f.slice(0, -5)).sort(), [...LANGUAGE_CODES].sort(), "one file for each of the 50");
  const en = JSON.parse(readFileSync(path.join(I18N, "en.json"), "utf8"));
  const keys = Object.keys(en);
  assert.ok(keys.length >= 300, "the everyday screens' words");
  for (const k of keys) assert.equal(en[k], k);
  for (const k of ["New chat", "Settings", "Language", "Permissions", "Ask", "Always allow", "Block", "{n}m ago"]) assert.ok(keys.includes(k), k);
  const NAMES = ["Coder", "GitHub", "Grok", "Go Farther", "CODER.md", "AGENTS.md"];
  for (const f of files) {
    const code = f.slice(0, -5), tr = JSON.parse(readFileSync(path.join(I18N, f), "utf8"));
    assert.deepEqual(Object.keys(tr).sort(), [...keys].sort(), code + ": the same keys");
    for (const k of keys) {
      assert.ok(typeof tr[k] === "string" && tr[k].trim(), code + ": " + k);
      assert.equal(ph(tr[k]), ph(k), code + ": the same {placeholders} in " + JSON.stringify(k));
      for (const n of NAMES) if (k.includes(n)) assert.ok(tr[k].includes(n), code + ": keeps " + n + " in " + JSON.stringify(k));
      assert.doesNotMatch(tr[k], /Claude|Anthropic/, code);
    }
  }
  // (A real translation, not English copied: most of each language's words differ from the English.)
  for (const f of files.filter((x) => x !== "en.json")) {
    const tr = JSON.parse(readFileSync(path.join(I18N, f), "utf8"));
    const same = keys.filter((k) => tr[k] === k).length;
    assert.ok(same < keys.length * 0.25, f + ": " + same + " left in English");
  }
});

test("languages: the setting is saved with the account (any of the 50, or Automatic) and goes to the desktop runner", () => {
  assert.equal(prefsOf({}).language, "");
  assert.equal(prefsOf({ language: "es" }).language, "es");
  assert.equal(prefsOf({ language: "xx" }).language, "");
  const ok = prefsChange({}, { language: "ja" });
  assert.ok(!ok.error, JSON.stringify(ok));
  assert.equal(ok.prefs.language, "ja");
  assert.equal(prefsChange({ language: "ja" }, { language: "" }).prefs.language, "");
  assert.match(prefsChange({}, { language: "xx" }).error, /Language/);
  assert.match(prefsChange({}, { language: 5 }).error, /Language/);
  assert.equal(prefsChange({}, { language: "pt-BR" }).prefs.language, "pt", "an old Portuguese setting is saved as the one Portuguese");
  assert.equal(prefsOf({ language: "pt-PT" }).language, "pt");
  assert.match(languageNote({ account: "pt-BR" }), /respond in Portuguese \(Português\)/);
  // (Coder's default reply language: the saved one, else Automatic = the browser's, English = none.)
  assert.equal(machinePrefs({ language: "de" }).replyLanguage, "de");
  assert.equal(machinePrefs({ language: "en" }).replyLanguage, undefined);
  assert.equal(machinePrefs({}).replyLanguage, undefined);
  const req = (h) => new Request("https://gofarther.dev/", { headers: h ? { "accept-language": h } : {} });
  assert.equal(replyLanguageFor({ language: "ko" }, req("fr")), "ko");
  assert.equal(replyLanguageFor({}, req("fr-CA,en;q=0.5")), "fr");
  assert.equal(replyLanguageFor({}, req("en-US")), "");
  assert.equal(replyLanguageFor({ language: "en" }, req("fr")), "");
  assert.ok(LOCAL_ACCOUNT_PREFS.includes("replyLanguage") && ACCOUNT_PREFS.includes("replyLanguage"));
  // (The runner takes it from the account, only when it is one of the 50; the agent's own reader keeps it the same way.)
  assert.equal(withAccount({ prefs: { replyLanguage: "ar" } }, {}).prefs.replyLanguage, "ar");
  assert.equal(withAccount({ prefs: { replyLanguage: "xx" } }, {}).prefs.replyLanguage, undefined);
  assert.equal(prefsIn({ replyLanguage: "es" }).replyLanguage, "es");
  assert.equal(prefsIn({ replyLanguage: "en" }).replyLanguage, undefined);
  assert.equal(prefsIn({ replyLanguage: "xx" }).replyLanguage, undefined);
  // (The local-setup route sends it with the account's prefs.)
  assert.match(read("src/coder-routes.mjs"), /const rl = replyLanguageFor\(saved, request\); if \(rl\) prefs\.replyLanguage = rl; else delete prefs\.replyLanguage;/);
});

test("languages: Coder's instructions get the language line for a language other than English, and none for English", () => {
  const es = languageNote({ account: "es" });
  assert.match(es, /by default, respond in Spanish \(Español\)/);
  assert.match(es, /If the person writes to you in another language, or asks you to use one, answer in that language instead/);
  assert.match(es, /Keep code, commands, file names, paths, identifiers and quoted output exactly as they are/);
  assert.match(languageNote({ account: "ar" }), /Arabic \(العربية\)/);
  assert.equal(languageNote({ account: "en" }), "");
  assert.equal(languageNote({ account: "" }), "");
  assert.equal(languageNote({ account: "xx" }), "");
  assert.equal(languageNote({}), "");
  // (A repository's own language setting still wins, as before.)
  assert.equal(languageNote({ repo: "French", account: "ja" }), "\n\nAlways respond in French.");
  const agent = read("container/coder-agent.mjs"), server = read("container/server.mjs");
  assert.match(agent, /import \{ languageNote \} from "\.\/coder-languages\.mjs";/);
  assert.match(agent, /languageNote\(\{ repo: language, account: replyLanguage \}\)/);
  assert.match(agent, /replyLanguage = "",/);
  assert.match(server, /replyLanguage: gloopy \? "" : PREFS\.replyLanguage \|\| "",/);
  assert.doesNotMatch(agent, /\(language \? "\\n\\nAlways respond in "/, "the old line is replaced, not doubled");
  // (The paused cloud image carries the new file too.)
  assert.match(read("container/Dockerfile"), /coder-languages\.mjs/);
});

test("languages: the page loads i18n.js first; Settings ▸ General has the Language row; dates use the chosen language", () => {
  const html = read("public/index.html"), js = read("public/coder.js"), css = read("public/coder.css");
  assert.match(html, /<script src="\/theme-boot\.js"><\/script>\s*<script src="\/i18n\.js"><\/script>/);
  assert.match(js, /function langRowHTML\(\)/);
  assert.match(js, /langRowHTML\(\) \+ \(nst \? notifyRowsHTML\(nst\) : ''\) \+ appearRowsHTML\(\)/);
  assert.match(js, /window\.GF_I18N\.setChoice\(typeof r\.data\.prefs\.language === 'string' \? r\.data\.prefs\.language : ''\)/);
  assert.match(js, /await save\('language', code\)/);
  assert.doesNotMatch(js, /toLocale(?:Time|Date)String\(\[\]/, "every date the page writes follows the chosen language");
  assert.match(css, /\.gf-langpop\s*\{/);
  assert.match(css, /html\[dir="rtl"\] :is\(#gfApp, #gfSideWrap\) :is\([^)]*\bp\b[^)]*select\) \{ unicode-bidi: plaintext; \}/, "an English sentence in a right-to-left page keeps its full stop at its end");
  assert.match(css, /\[dir="rtl"\]/);
  assert.match(read("public/coder-dark.css"), /gf-langpop/, "the dark style sheet is made again");
});

// ---- In the browser ----
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }

async function openApp(browser, { start = "/", prefs = {}, locale = "en-US" } = {}) {
  const projects = [{ id: "c1", title: "Fix the cart total", repo: "ana/shop", branch: "coder/c1", base: "main", at: Date.now() - 60000 }];
  const st = { prefs: { ...prefs }, posts: [] };
  const API = () => ({
    "GET /api/coder/github": { connected: true, login: "ana" },
    "GET /api/coder/projects": { projects },
    "GET /api/coder/projects/c1": { project: projects[0], events: [{ type: "user", text: "Fix the cart total" }, { type: "text", text: "Done. The total now adds tax." }], queue: [] },
    "GET /api/coder/settings": { prefs: st.prefs },
    "GET /api/coder/connectors": { connectors: [] },
    "GET /api/coder/push": { configured: true, subs: [] },
    "GET /api/coder/memory": { personal: "", personalRules: {}, memoryFiles: {} },
    "GET /api/coder/tool-choices": { ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, choices: {} },
    "GET /api/coder/permissions": { rules: { allow: ["Bash(npm test *)"], ask: [], deny: ["Read(./.env)"], dirs: [] }, notices: {} },
  });
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', name: () => 'Ana Silva', provider: () => 'google', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => true, verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", deviceScaleFactor: 1, locale });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      if (m === "POST" && u.pathname === "/api/coder/settings") { const b = JSON.parse(req.postData() || "{}"); st.posts.push(b); Object.assign(st.prefs, b.prefs || {}); return route.fulfill({ contentType: "application/json", body: JSON.stringify({ prefs: st.prefs }) }); }
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(API()[m + " " + u.pathname] || {}) });
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) || /^\/c\//.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test" + start, { waitUntil: "domcontentloaded" });
  return { page, errors, ctx, st };
}
const sideText = (page) => page.evaluate(() => document.querySelector("#gfSideWrap").innerText);

test("languages (browser): t() falls back to English; English needs no file and leaves the page as it is", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await openApp(browser);
    await page.waitForSelector("#gfRecents .gf-item", { timeout: 15000 });
    assert.equal(await page.evaluate(() => document.documentElement.lang), "en");
    assert.equal(await page.evaluate(() => document.documentElement.dir), "ltr");
    assert.equal(await page.evaluate(() => window.GF_I18N.t("New chat")), "New chat");
    // (Counts: tn() picks the plural form by Intl.PluralRules, never by adding an "s"; English's own two forms here.)
    assert.deepEqual(await page.evaluate(() => [1, 2, 1234].map((n) => window.GF_I18N.tn("{n} files", n, null, "{n} file"))), ["1 file", "2 files", "1,234 files"]);
    await page.evaluate(() => window.GF_I18N.setChoice("es"));
    await page.waitForFunction(() => document.documentElement.lang === "es");
    assert.equal(await page.evaluate(() => window.GF_I18N.t("New chat")), "Nuevo chat");
    assert.equal(await page.evaluate(() => window.GF_I18N.t("A sentence no file has.")), "A sentence no file has.", "falls back to English");
    assert.equal(await page.evaluate(() => window.GF_I18N.t("Connected as {name}", { name: "ana" })), "Conectado como ana");
    assert.deepEqual(await page.evaluate(() => window.GF_I18N.locale()), ["es"]);
    // (Back to English: the page's own words come back.)
    await page.evaluate(() => window.GF_I18N.setChoice("en"));
    await page.waitForFunction(() => document.documentElement.lang === "en");
    assert.match(await sideText(page), /^New chat$/m);
    assert.doesNotMatch(await sideText(page), /Nuevo chat/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("languages (browser): Automatic follows the computer; the saved choice wins; Arabic turns the page right to left", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    { // A Spanish computer, nothing chosen: the page is in Spanish.
      const { page, errors, ctx } = await openApp(browser, { locale: "es-ES" });
      await page.waitForFunction(() => document.documentElement.lang === "es", null, { timeout: 15000 });
      await page.waitForFunction(() => /^Nuevo chat$/m.test(document.querySelector("#gfSideWrap").innerText), null, { timeout: 15000 });
      assert.deepEqual(errors, []);
      await ctx.close();
    }
    { // The account says Arabic: right to left, Arabic words, the chat's own words left alone.
      const { page, errors, ctx } = await openApp(browser, { prefs: { language: "ar" }, start: "/c/c1" });
      await page.waitForFunction(() => document.documentElement.dir === "rtl" && document.documentElement.lang === "ar", null, { timeout: 15000 });
      await page.waitForFunction(() => /^محادثة جديدة$/m.test(document.querySelector("#gfSideWrap").innerText), null, { timeout: 15000 });
      await page.waitForFunction(() => document.body.textContent.includes("Done. The total now adds tax."), null, { timeout: 15000 });
      assert.ok(await page.evaluate(() => window.GF_I18N.rtl()));
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); }
});

test("languages (browser): Settings ▸ General ▸ Language saves the choice with the account; the list can be searched", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors, st } = await openApp(browser, { start: "/settings/general" });
    await page.waitForSelector("#cdSetLang", { timeout: 15000 });
    assert.match(await page.textContent("#cdSetLang"), /Automatic · English/);
    await page.click("#cdSetLang");
    await page.waitForSelector(".gf-langpop .gf-langopt");
    assert.equal(await page.locator(".gf-langpop .gf-langopt").count(), 51, "Automatic and the 50");
    assert.equal(await page.textContent(".gf-langpop .gf-langopt[data-lang='ja'] .gf-lang-n"), "日本語");
    assert.equal(await page.textContent(".gf-langpop .gf-langopt[data-lang='ja'] .gf-lang-e"), "Japanese");
    await page.fill(".gf-langq", "germ");
    assert.deepEqual(await page.$$eval(".gf-langpop .gf-langopt", (x) => x.map((y) => y.dataset.lang)), ["de"]);
    await page.fill(".gf-langq", "zzzz");
    assert.match(await page.textContent(".gf-langpop"), /No language matches\./);
    await page.fill(".gf-langq", "deu");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.documentElement.lang === "de", null, { timeout: 15000 });
    assert.ok(st.posts.some((b) => b.prefs && b.prefs.language === "de"), JSON.stringify(st.posts));
    assert.equal(st.prefs.language, "de");
    await page.waitForFunction(() => (document.querySelector("#cdSetLangHead") || {}).textContent === "Sprache", null, { timeout: 15000 });
    assert.equal(await page.textContent("#cdSetLang"), "Deutsch");
    // (Back to Automatic.)
    await page.click("#cdSetLang");
    await page.click(".gf-langpop .gf-langopt[data-lang='']");
    await page.waitForFunction(() => document.documentElement.lang === "en", null, { timeout: 15000 });
    assert.equal(st.prefs.language, "");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
