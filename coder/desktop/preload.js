// WHAT THE PAGE MAY ASK OF THE APP (2026-11-11: routing Gloopy's browser through this computer; your security key). Only
// this: start, stop or nudge the link, read how it is doing, and have your key sign a sign-in a page in Gloopy's browser
// asked for. The app answers only gofarther.dev's own pages (main.js checks).
"use strict";

const { contextBridge, ipcRenderer } = require("electron");

// (The main frame only: frames inside the page never get the bridge. Electron runs preload only there unless
// nodeIntegrationInSubFrames is on, which this app never sets; this says so again. 2026-11-30.)
// ONLY AT THE APP'S OWN ADDRESSES, BY NAME (the safety audit, 2026-12-13): gofarther.dev also serves pages the AI wrote
// (/api/coder/artifact-page/..., /page/<link>/content...). A document at any address not on this list gets no bridge at all,
// even as the window's top document. The same list as links.js APP_PATHS (this file runs sandboxed and cannot load links.js;
// a test keeps the copies the same). main.js refuses such a document's calls as well (links.js fromAppFrame).
const APP_PATHS = ["/tools", "/permissions", "/vault", "/storage", "/settings", "/notifications", "/pages", "/schedule", "/plugins", "/plugins/skills", "/plugins/connectors", "/plugins/commands", "/plugins/helpers", "/plugins/hooks", "/plugins/installed", "/plugins/discover", "/plugins/marketplaces", "/plugins/github", "/memory", "/connectors", "/permission-rules", "/settings/profile", "/settings/notifications", "/settings/general", "/settings/activity", "/settings/billing", "/settings/plan", "/plans", "/plans/pay", "/team", "/team/people", "/team/person", "/team/usage", "/team/shared", "/team/billing", "/team/settings", "/team/new", "/team/you", "/team-invite", "/messages", "/settings/appearance", "/settings/tools", "/settings/permissions", "/settings/memory", "/settings/github", "/settings/connectors", "/settings/coder", "/settings/voice", "/settings/help", "/settings/team", "/settings/mate", "/settings/two-step", "/settings/delete-account", "/settings/report", "/team/permissions", "/team/security", "/team/activity"];
const MORE_PATHS = ["/remote", "/feedback-write", "/profile"];
const appAddress = (loc) => {
  try {
    if (!loc || loc.protocol !== "https:" || !/^([a-z0-9-]+\.)?gofarther\.dev$/.test(String(loc.hostname)) || loc.port) return false;
    const x = String(loc.pathname || "").replace(/\/+$/, "") || "/";
    const all = [...APP_PATHS, ...MORE_PATHS];
    return x === "/" || x === "/gloopy" || all.includes(x) || all.some((a) => x === "/gloopy" + a);
  } catch { return false; }
};
if (process.isMainFrame !== false && appAddress(typeof location === "undefined" ? null : location)) contextBridge.exposeInMainWorld("gofartherDesktop", {
  // The addresses this version answers at: the page gives a newer page of its own no address here, or nothing on it would reach the app (2026-12-28).
  addresses: [...APP_PATHS],
  route: {
    start: (o) => ipcRenderer.invoke("route:start", { url: String((o && o.url) || ""), ticket: String((o && o.ticket) || "") }),
    stop: () => ipcRenderer.invoke("route:stop"),
    kick: () => ipcRenderer.invoke("route:kick"),
    status: () => ipcRenderer.invoke("route:status"),
  },
  // YOUR SECURITY KEY (2026-11-11): sign a page's request in Gloopy's browser, for that page's site (key.js).
  securityKey: {
    get: (o) => ipcRenderer.invoke("key:get", { origin: String((o && o.origin) || ""), request: o && typeof o.request === "object" ? o.request : {} }),
  },
  // THE COMPUTER'S OWN CHECK THAT IT IS THE PERSON (2026-12-28), before a password is shown: Touch ID on a Mac that has it. → { has, ok }
  personCheck: () => ipcRenderer.invoke("person:check"),
  // A CONNECTOR'S SIGN-IN, back from the computer's browser (2026-12-26; main.js signinBack): what the app's link said, for the page to finish.
  connectorBack: (fn) => { if (typeof fn === "function") ipcRenderer.on("connector:back", (_e, q) => fn(q && typeof q === "object" ? JSON.parse(JSON.stringify(q)) : {})); },
  // ONE SIGN-IN FOR THE WHOLE APP (stage 2, 2026-12-19; account.js): the app signs in from the voice view and hands this page
  // the same session; the page asks here for a renewal (only the app renews) and to sign out (everywhere), and is told of
  // every change. No renewal token is ever handed to the page.
  account: {
    get: () => ipcRenderer.invoke("account:page"),
    refresh: (refused) => ipcRenderer.invoke("account:pageRefresh", String(refused || "")),
    signOut: () => ipcRenderer.invoke("account:pageSignOut"),
    // (Personal or one of the person's teams, for the whole app: 2026-12-25. → { ask: n } when n jobs here would stop; `stop`: let them.)
    setPlace: (id, stop) => ipcRenderer.invoke("account:pagePlace", String(id || ""), stop === true),
    // (Refused for two-factor, 2026-12-19: the app checks, and asks for the code on its card when it is needed.)
    mfa: () => ipcRenderer.invoke("account:pageMfa"),
    onChange: (fn) => { if (typeof fn === "function") ipcRenderer.on("account:changed", (_e, s) => fn(s && typeof s === "object" ? JSON.parse(JSON.stringify(s)) : null)); },
  },
  // (UPDATES moved to the voice view's menu, owner 2026-12-19: they belong to Go Farther, not Coder. With no `update` here the
  //  page's own update item, update-item.js, stays hidden in the app.)
  // (WHAT'S NEW AND ALL UPDATES live only in the voice view since 2026-12-20, owner: "the release notes gotta go in the control
  //  center not coder"; the page gets nothing of them: no /changelog.)
  // (DELETE ALL GO FARTHER DATA ON THIS COMPUTER moved to the voice view, 2026-12-20: voice-preload.js wipe.)
  // THE NEW LAYOUT (2026-12-22, on since 2026-12-23; one-view.js): only when the app opened this page with it on. The three places, the
  // one Settings place's Appearance, Language, two-factor and deletions, and updates back in the sidebar (update-item.js).
  ...(Array.isArray(process.argv) && process.argv.includes("--gf-one-view") ? {
    one: {
      // (SIGNING IN from this page's own card, 2026-12-23: the app does each step and keeps the session; never a token here.)
      signin: (op, o) => ipcRenderer.invoke("one:signin", { op: String(op || ""), email: String((o && o.email) || ""), company: !!o && o.company === true, code: String((o && o.code) || ""), provider: String((o && o.provider) || ""), trust: !!o && o.trust === true }),
      onSignin: (fn) => { if (typeof fn === "function") ipcRenderer.on("one:signin", (_e, v) => fn(v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : {})); },
      place: (start) => ipcRenderer.invoke("one:place", start ? { start: String(start) } : undefined),
      go: (to) => ipcRenderer.invoke("one:go", String(to || "")),
      onPlace: (fn) => { if (typeof fn === "function") ipcRenderer.on("one:place", (_e, p, top) => fn(String(p || ""), Number(top) || 0)); },
      // (Coder's voice: start, stop, mute, sample (a voice's id); and its state, { on, word, muted, bars, who, text, note }, as it changes.)
      voice: (op, on) => ipcRenderer.invoke("one:voice", { op: String(op || ""), on: typeof on === "string" ? on : on === true }),
      onQuiet: (fn) => { if (typeof fn === "function") ipcRenderer.on("one:quiet", () => fn()); },
      onVoice: (fn) => { if (typeof fn === "function") ipcRenderer.on("one:voice", (_e, v) => fn(v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : { on: false })); },
      squares: (o) => ipcRenderer.invoke("one:squares", { x: Number(o && o.x), y: Number(o && o.y), w: Number(o && o.w) || 0, dark: !!o && o.dark === true }),
      setLook: (o) => ipcRenderer.invoke("one:setLook", { ...(o && o.theme !== undefined ? { theme: String(o.theme) } : {}), ...(o && o.language !== undefined ? { language: String(o.language) } : {}) }),
      twoFactor: () => ipcRenderer.invoke("one:twoFactor"),
      twoFactorEnroll: () => ipcRenderer.invoke("one:twoFactorEnroll"),
      twoFactorEnable: (factorId, code) => ipcRenderer.invoke("one:twoFactorEnable", { factorId: String(factorId || ""), code: String(code || "") }),
      twoFactorDisable: (code) => ipcRenderer.invoke("one:twoFactorDisable", { code: String(code || "") }),
      deleteAccount: (confirm) => ipcRenderer.invoke("one:deleteAccount", { confirm: String(confirm || "") }),
      wipe: (confirm) => ipcRenderer.invoke("one:wipe", { confirm: String(confirm || "") }),
    },
    update: {
      status: () => ipcRenderer.invoke("one:update"),
      install: () => ipcRenderer.invoke("one:updateInstall"),
      onStatus: (fn) => { if (typeof fn === "function") ipcRenderer.on("one:update", (_e, s) => fn(s && typeof s === "object" ? JSON.parse(JSON.stringify(s)) : null)); },
    },
  } : {}),
  // LOCAL MODE, PHASE 1 (2026-11-30): which computer, the folders chosen on it, the system folder dialog, trusting one.
  // REMOTE CONTROL (2026-12-10; remote.js): connect a local chat, the settings, and the relay's one call (outbound only).
  remote: {
    list: () => ipcRenderer.invoke("remote:list"),
    connect: (o) => ipcRenderer.invoke("remote:connect", { chat: String((o && o.chat) || ""), name: String((o && o.name) || "") }),
    disconnect: (o) => ipcRenderer.invoke("remote:disconnect", { chat: String((o && o.chat) || "") }),
    settings: () => ipcRenderer.invoke("remote:settings"),
    save: (o) => ipcRenderer.invoke("remote:setSettings", Object.fromEntries(["never", "keepRunning", "openAtLogin", "explained"].filter((k) => o && typeof o[k] === "boolean").map((k) => [k, o[k]]))),
    sync: (o) => ipcRenderer.invoke("remote:sync", o && typeof o === "object" ? JSON.parse(JSON.stringify(o)) : {}),
    // (Let my phone open the app, 2026-12-10: the sign-in goes to the main process; the helper's secret never comes back.)
    launcher: (o) => ipcRenderer.invoke("remote:launcher", { on: !!(o && o.on === true), token: String((o && o.token) || ""), proof: String((o && o.proof) || "") }),
  },
  local: {
    info: () => ipcRenderer.invoke("local:info"),
    recent: () => ipcRenderer.invoke("local:recent"),
    choose: () => ipcRenderer.invoke("local:choose"),
    scratch: () => ipcRenderer.invoke("local:scratch"),
    trust: (p) => ipcRenderer.invoke("local:trust", String(p || "")),
    readOnly: (p) => ipcRenderer.invoke("local:readOnly", String(p || "")),
    forget: (p) => ipcRenderer.invoke("local:forget", String(p || "")),
    inspect: (p) => ipcRenderer.invoke("local:inspect", String(p || "")),
    // A FOLDER'S MEMORIES (2026-12-04; memory.js): what Coder remembers about a trusted folder, for the Memory page.
    memory: (o) => ipcRenderer.invoke("local:memory", { folder: String((o && o.folder) || "") }),
    // THE INSTRUCTION FILES ON THIS COMPUTER (2026-12-16; memory.js instructions): ~/.coder/CODER.md and ~/.coder/rules, and
    // a trusted folder's own, for the Memory page's Instructions / Rules tab.
    // SETTINGS, ACTIVITY (2026-12-19; container/coder-activity.mjs): the activity log on this computer, newest first.
    activity: (o) => ipcRenderer.invoke("local:activity", { days: Number((o && o.days) || 0) || 0 }),
    instructions: (o) => ipcRenderer.invoke("local:instructions", { folder: String((o && o.folder) || "") }),
    memorySave: (o) => ipcRenderer.invoke("local:memorySave", { folder: String((o && o.folder) || ""), name: String((o && o.name) || ""), text: String((o && o.text) || "") }),
    // THE MEMORY PAGE EDITS (2026-12-16; memory.js write / remove): `where` personal, rule, project, prule or auto; `base` the
    // text the page started from (null: not there), so a file changed on disk meanwhile is not saved over unless `check` is false.
    memWrite: (o) => ipcRenderer.invoke("local:memwrite", { folder: String((o && o.folder) || ""), where: String((o && o.where) || ""), name: String((o && o.name) || ""), text: String((o && o.text) || ""), base: o && typeof o.base === "string" ? o.base : null, check: !(o && o.check === false) }),
    memDelete: (o) => ipcRenderer.invoke("local:memdelete", { folder: String((o && o.folder) || ""), where: String((o && o.where) || ""), name: String((o && o.name) || ""), ...(o && typeof o.base === "string" ? { base: o.base } : {}) }),
    // PHASE 2 (2026-11-30): sign the app in for Local (the credential stays in the app), start a chat's runner in a trusted
    // folder, talk to it (a turn, its steps, answers, the mode), and stop it (its whole process tree).
    signin: (o) => ipcRenderer.invoke("local:signin", { token: String((o && o.token) || ""), proof: String((o && o.proof) || "") }),
    start: (o) => ipcRenderer.invoke("local:start", { chat: String((o && o.chat) || ""), folder: String((o && o.folder) || ""), token: String((o && o.token) || ""), proof: String((o && o.proof) || ""), env: String((o && o.env) || ""), ...(o && typeof o.worktree === "boolean" ? { worktree: o.worktree } : {}), ...(o && typeof o.archived === "boolean" ? { archived: o.archived } : {}) }),
    // SAVED LOCAL ENVIRONMENTS (2026-12-02; envs.js): the list, create or edit one ({ id?, name, folders, vars, worktree, description?,
    // network? }; the last two 2026-12-14), delete.
    envs: () => ipcRenderer.invoke("local:envs"),
    envSave: (o) => ipcRenderer.invoke("local:envSave", { id: String((o && o.id) || ""), name: String((o && o.name) || ""), folders: Array.isArray(o && o.folders) ? o.folders.map((x) => String(x)) : [], vars: o && typeof o.vars === "string" ? o.vars : null, worktree: !!(o && o.worktree), ...(o && typeof o.description === "string" ? { description: o.description.slice(0, 1000) } : {}), ...(o && o.network && typeof o.network === "object" ? { network: { mode: String(o.network.mode || ""), sites: Array.isArray(o.network.sites) ? o.network.sites.slice(0, 500).map((x) => String(x).slice(0, 300)) : String(o.network.sites || "").slice(0, 100_000) } } : {}) }),
    // (One environment's variables for its edit form, and whether this computer keeps them encrypted: { vars, encrypted, locked? }.
    // The list itself carries only their names. 2026-12-05.)
    envVars: (id) => ipcRenderer.invoke("local:envVars", String(id || "")),
    envDelete: (id) => ipcRenderer.invoke("local:envDelete", String(id || "")),
    // WORKTREES (2026-12-02): Settings' Worktree location and Branch prefix; a local chat archived (its worktree kept or removed).
    settings: () => ipcRenderer.invoke("local:settings"),
    setSettings: (o) => ipcRenderer.invoke("local:setSettings", { worktreeLocation: String((o && o.worktreeLocation) || ""), branchPrefix: String((o && o.branchPrefix) || "") }),
    // THE ACCOUNT'S PLUGINS ON THIS COMPUTER (2026-12-09): { all, off: [names] }; set { all } or { name, on }.
    pluginSync: () => ipcRenderer.invoke("local:pluginSync"),
    setPluginSync: (o) => ipcRenderer.invoke("local:setPluginSync", { ...(o && typeof o.all === "boolean" ? { all: o.all } : {}), ...(o && typeof o.skills === "boolean" ? { skills: o.skills } : {}), ...(o && typeof o.name === "string" && typeof o.on === "boolean" ? { name: o.name, on: o.on } : {}) }),
    // HIDE MY SECRET KEYS FROM CONNECTORS (2026-12-19): { hide }; set { hide }.
    connectorSecrets: () => ipcRenderer.invoke("local:connectorSecrets"),
    setConnectorSecrets: (o) => ipcRenderer.invoke("local:setConnectorSecrets", { hide: !!(o && o.hide) }),
    // PLUGINS INSTALLED ON THIS COMPUTER (2026-12-09): marketplaces and plugins, installed here with git and downloads.
    plugins: () => ipcRenderer.invoke("local:plugins"),
    pluginMarketAdd: (source) => ipcRenderer.invoke("local:pluginMarketAdd", { source: String(source || "") }),
    pluginMarketRefresh: (name) => ipcRenderer.invoke("local:pluginMarketRefresh", { name: String(name || "") }),
    pluginMarketRemove: (name) => ipcRenderer.invoke("local:pluginMarketRemove", { name: String(name || "") }),
    pluginProjectMarkets: (folder) => ipcRenderer.invoke("local:pluginProjectMarkets", { folder: String(folder || "") }),
    pluginInstall: (id) => ipcRenderer.invoke("local:pluginInstall", { id: String(id || "") }),
    pluginUpdate: (id) => ipcRenderer.invoke("local:pluginUpdate", { id: String(id || "") }),
    pluginRemove: (id) => ipcRenderer.invoke("local:pluginRemove", { id: String(id || "") }),
    pluginEnable: (id, on) => ipcRenderer.invoke("local:pluginEnable", { id: String(id || ""), on: !!on }),
    pluginPrune: () => ipcRenderer.invoke("local:pluginPrune"),
    pluginValidate: (folder) => ipcRenderer.invoke("local:pluginValidate", { folder: String(folder || "") }),
    chatWorktree: (chat) => ipcRenderer.invoke("local:chatWorktree", String(chat || "")),
    dropWorktree: (p) => ipcRenderer.invoke("local:dropWorktree", String(p || "")),
    claimWorktree: (p, chat) => ipcRenderer.invoke("local:claimWorktree", String(p || ""), String(chat || "")),
    worktreeState: (chat) => ipcRenderer.invoke("local:worktreeState", String(chat || "")),
    removeWorktree: (chat) => ipcRenderer.invoke("local:removeWorktree", String(chat || "")),
    // (A local chat's cron_create jobs kept across a restart of the app, 2026-12-21: session-crons.js.)
    // GLOOPY ON THIS COMPUTER (2026-12-24; gloopy-home.js): { on, folder, label, allowed: [{ path, label, missing }] }; { on: false } while it
    // is turned off. A folder is added only by a card's answer, never by the page; the page can take one away.
    gloopy: (o) => ipcRenderer.invoke("local:gloopy", o && typeof o === "object" ? { make: o.make !== false } : undefined),
    background: () => ipcRenderer.invoke("local:background"),
    setBackground: (o) => ipcRenderer.invoke("local:setBackground", Object.fromEntries(["keep", "login"].filter((k) => o && typeof o[k] === "boolean").map((k) => [k, o[k]]))),
    gloopyRemove: (p) => ipcRenderer.invoke("local:gloopyRemove", String(p || "")),
    gloopyFiles: () => ipcRenderer.invoke("local:gloopyFiles"),
    gloopyFile: (o) => ipcRenderer.invoke("local:gloopyFile", { file: String((o && o.file) || ""), show: !!(o && o.show) }),
    // Where its browser here is signed in: { ok, sites: [{ site, at, how }] }, and signing it out of one.
    gloopySignins: () => ipcRenderer.invoke("local:gloopySignins"),
    gloopySignOut: (site) => ipcRenderer.invoke("local:gloopySignOut", String(site || "")),
    gloopyOpen: () => ipcRenderer.invoke("local:gloopyOpen"),
    onGloopyFolders: (fn) => { if (typeof fn !== "function") return () => {}; const h = () => fn(); ipcRenderer.on("local:gloopyFolders", h); return () => ipcRenderer.removeListener("local:gloopyFolders", h); },
    cronsLoad: () => ipcRenderer.invoke("local:cronsLoad"),
    cronsSave: (o) => ipcRenderer.invoke("local:cronsSave", { chat: String((o && o.chat) || ""), jobs: Array.isArray(o && o.jobs) ? JSON.parse(JSON.stringify(o.jobs.slice(0, 50))) : [] }),
    // (The messages that wait while Coder works, kept by the app: a crash loses none. 2026-12-23.)
    waitingGet: () => ipcRenderer.invoke("local:waitingGet"),
    waitingSet: (t) => ipcRenderer.invoke("local:waitingSet", String(t || "[]")),
    // A change of mode, kept by the app at once, with its number: a crash took a chat in Plan back to Auto.
    modesGet: () => ipcRenderer.invoke("local:modesGet"),
    modesSet: (k, v, n) => ipcRenderer.invoke("local:modesSet", String(k), String(v || ""), Number(n) || 0),
    archived: (o) => ipcRenderer.invoke("local:archived", { chat: String((o && o.chat) || ""), archived: !!(o && o.archived) }),
    call: (o) => ipcRenderer.invoke("local:call", { chat: String((o && o.chat) || ""), method: (o && o.method) === "POST" ? "POST" : "GET", path: String((o && o.path) || ""), body: o && o.body && typeof o.body === "object" ? JSON.parse(JSON.stringify(o.body)) : null, token: String((o && o.token) || ""), proof: String((o && o.proof) || "") }),
    stop: (o) => ipcRenderer.invoke("local:stop", { chat: String((o && o.chat) || "") }),
    dropPrivate: () => ipcRenderer.invoke("local:dropPrivate"),
    // (Keep chats for, 2026-12-19: the account's setting and its chats, for this computer's own files of old chats; chat-retention.js.)
    retention: (o) => { const ids = (k) => (Array.isArray(o && o[k]) ? o[k].slice(0, 20000).map((x) => String(x)) : undefined); return ipcRenderer.invoke("local:retention", { keep: o && (o.keep === "forever" ? "forever" : Number(o.keep)), asked: !!(o && o.asked === true), known: ids("known"), deleted: ids("deleted"), pinned: ids("pinned"), ...(o && o.store === true ? { store: true, inUse: ids("inUse") || [] } : {}) }); },
    // (This computer's chats, kept on it: { op, id, … }; chat-store.js. A page that finds this keeps them here. 2026-12-24.)
    chats: (o) => ipcRenderer.invoke("local:chats", o && typeof o === "object" ? JSON.parse(JSON.stringify(o)) : {}),
    // (A chat's runner has news for an idle chat, a background command or helper that ended: the page starts the turn that
    // tells Coder. 2026-12-03.)
    onWake: (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, m) => fn({ chat: String((m && m.chat) || "") }); ipcRenderer.on("local:wake", h); return () => ipcRenderer.removeListener("local:wake", h); },
  },
  // THE DESKTOP APP'S OWN TOOLS FOR A LOCAL CHAT (2026-12-02, 2026-12-03; desk.js, browser-pane.js): Open in, the terminal
  // pane (its tabs, popping one out and docking it back), the Browser pane and its dev servers.
  desk: {
    apps: () => ipcRenderer.invoke("desk:apps"),
    open: (o) => ipcRenderer.invoke("desk:open", { folder: String((o && o.folder) || ""), app: String((o && o.app) || ""), file: String((o && o.file) || "") }),
    // (The Changes and Files panes, 2026-12-11; desk-files.js.)
    filesList: (o) => ipcRenderer.invoke("desk:filesList", { folder: String((o && o.folder) || "") }),
    fileRead: (o) => ipcRenderer.invoke("desk:fileRead", { folder: String((o && o.folder) || ""), file: String((o && o.file) || ""), have: String((o && o.have) || "") }),
    changes: (o) => ipcRenderer.invoke("desk:changes", { folder: String((o && o.folder) || "") }),
    fileWrite: (o) => ipcRenderer.invoke("desk:fileWrite", { folder: String((o && o.folder) || ""), file: String((o && o.file) || ""), text: String((o && o.text) || ""), expect: o && typeof o.expect === "string" ? o.expect : null, force: !!(o && o.force) }),
    reveal: (o) => ipcRenderer.invoke("desk:reveal", { folder: String((o && o.folder) || ""), file: String((o && o.file) || "") }),
    // (Continue in cloud, 2026-12-25; cloud-handoff.js.)
    handoffLook: (o) => ipcRenderer.invoke("desk:handoffLook", { folder: String((o && o.folder) || ""), github: !!(o && o.github === true) }),
    handoffPack: (o) => ipcRenderer.invoke("desk:handoffPack", { token: String((o && o.token) || "") }),
    handoffPart: (o) => ipcRenderer.invoke("desk:handoffPart", { token: String((o && o.token) || ""), n: Number(o && o.n) }),
    handoffDone: (o) => ipcRenderer.invoke("desk:handoffDone", { token: String((o && o.token) || "") }),
    termStart: (o) => ipcRenderer.invoke("desk:termStart", { id: String((o && o.id) || ""), folder: String((o && o.folder) || ""), cols: Number((o && o.cols) || 0), rows: Number((o && o.rows) || 0) }),
    termInput: (o) => ipcRenderer.invoke("desk:termInput", { id: String((o && o.id) || ""), data: String((o && o.data) || "") }),
    termResize: (o) => ipcRenderer.invoke("desk:termResize", { id: String((o && o.id) || ""), cols: Number((o && o.cols) || 0), rows: Number((o && o.rows) || 0) }),
    termBuffer: (o) => ipcRenderer.invoke("desk:termBuffer", { id: String((o && o.id) || "") }),
    termStop: (o) => ipcRenderer.invoke("desk:termStop", { id: String((o && o.id) || "") }),
    termPop: (o) => ipcRenderer.invoke("desk:termPop", { id: String((o && o.id) || "") }),
    termDock: (o) => ipcRenderer.invoke("desk:termDock", { id: String((o && o.id) || "") }),
    onTerm: (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, m) => fn({ id: String((m && m.id) || ""), data: m && typeof m.data === "string" ? m.data : "", exit: m && typeof m.exit === "number" ? m.exit : null }); ipcRenderer.on("desk:term", h); return () => ipcRenderer.removeListener("desk:term", h); },
    onTermDock: (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, m) => fn({ id: String((m && m.id) || "") }); ipcRenderer.on("desk:termDock", h); return () => ipcRenderer.removeListener("desk:termDock", h); },
    previewList: (o) => ipcRenderer.invoke("desk:previewList", { folder: String((o && o.folder) || "") }),
    previewStart: (o) => ipcRenderer.invoke("desk:previewStart", { folder: String((o && o.folder) || ""), name: String((o && o.name) || "") }),
    previewStop: (o) => ipcRenderer.invoke("desk:previewStop", { folder: String((o && o.folder) || ""), name: String((o && o.name) || "") }),
    previewLog: (o) => ipcRenderer.invoke("desk:previewLog", { folder: String((o && o.folder) || ""), name: String((o && o.name) || "") }),
    onPreview: (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, m) => fn({ name: String((m && m.name) || ""), running: !!(m && m.running), url: String((m && m.url) || "") }); ipcRenderer.on("desk:preview", h); return () => ipcRenderer.removeListener("desk:preview", h); },
    paneBounds: (o) => ipcRenderer.invoke("desk:paneBounds", { folder: String((o && o.folder) || ""), chat: String((o && o.chat) || ""), x: Number((o && o.x) || 0), y: Number((o && o.y) || 0), width: Number((o && o.width) || 0), height: Number((o && o.height) || 0) }),
    paneNav: (o) => ipcRenderer.invoke("desk:paneNav", { folder: String((o && o.folder) || ""), chat: String((o && o.chat) || ""), action: String((o && o.action) || ""), url: String((o && o.url) || "") }),
    paneFile: (o) => ipcRenderer.invoke("desk:paneFile", { folder: String((o && o.folder) || ""), chat: String((o && o.chat) || ""), file: String((o && o.file) || "") }),
    // (The pane's tabs, 2026-12-17: action "new", "close" or "select"; each chat has its own.)
    paneTab: (o) => ipcRenderer.invoke("desk:paneTab", { folder: String((o && o.folder) || ""), chat: String((o && o.chat) || ""), action: String((o && o.action) || ""), id: Number((o && o.id) || 0) }),
    paneClear: () => ipcRenderer.invoke("desk:paneClear"),
    panePick: (o) => ipcRenderer.invoke("desk:panePick", { folder: String((o && o.folder) || ""), chat: String((o && o.chat) || ""), cancel: !!(o && o.cancel) }),
    onBrowser: (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, m) => fn({ folder: String((m && m.folder) || ""), chat: String((m && m.chat) || ""), url: String((m && m.url) || ""), title: String((m && m.title) || ""), open: !!(m && m.open), ...(m && typeof m.back === "boolean" ? { back: m.back, forward: m.forward === true } : {}), ...(m && m.broken && m.broken.why ? { broken: { why: String(m.broken.why) } } : {}), ...(m && Array.isArray(m.tabs) ? { tabs: m.tabs.slice(0, 10).map((t) => ({ id: Number(t && t.id) || 0, url: String((t && t.url) || ""), title: String((t && t.title) || "") })), sel: Number(m.sel) || 0 } : {}) }); ipcRenderer.on("desk:browser", h); return () => ipcRenderer.removeListener("desk:browser", h); },
    focus: () => ipcRenderer.invoke("desk:focus"),
  },
  // FILES CODER SENT YOU IN A LOCAL CHAT (2026-12-17; sent-files.js): only the paths that chat's send_user_file sent. read: a
  // picture as a data: address (at most 20 MB); open: in the computer's default app; show: in its folder; check: still there?
  sentFiles: {
    read: (o) => ipcRenderer.invoke("sent:read", { chat: String((o && o.chat) || ""), path: String((o && o.path) || "") }),
    open: (o) => ipcRenderer.invoke("sent:open", { chat: String((o && o.chat) || ""), path: String((o && o.path) || "") }),
    show: (o) => ipcRenderer.invoke("sent:show", { chat: String((o && o.chat) || ""), path: String((o && o.path) || "") }),
    check: (o) => ipcRenderer.invoke("sent:check", { chat: String((o && o.chat) || ""), paths: Array.isArray(o && o.paths) ? o.paths.map((x) => String(x)).slice(0, 100) : [] }),
  },
  // LOCAL SCHEDULED TASKS (2026-12-02; scheduled.js): list, make, edit, pause, delete and run them; the app hands each due run
  // to the page (onRun), which starts it as a new local chat and says so (started, failed), and when its turn ended (ended).
  // KEEP COMPUTER AWAKE (2026-12-15; awake.js): Settings, General, Desktop app.
  awake: {
    get: () => ipcRenderer.invoke("awake:get"),
    set: (on) => ipcRenderer.invoke("awake:set", on === true),
  },
  // VOICE MODE (2026-12-17; voice.js): its settings for Settings, General (on/off, the key, Always connected), and the page's
  // side of the voice's tools: the app asks (onCmd) and the page answers (reply); the page tells the chats' states (event).
  voice: {
    settings: () => ipcRenderer.invoke("voice:settings"),
    save: (o) => ipcRenderer.invoke("voice:setSettings", JSON.parse(JSON.stringify(o || {}))),
    show: () => ipcRenderer.invoke("voice:showWin"),
    reply: (id, value) => ipcRenderer.invoke("voice:reply", { id: String(id || ""), value: JSON.parse(JSON.stringify(value === undefined ? null : value)) }),
    event: (o) => ipcRenderer.invoke("voice:event", JSON.parse(JSON.stringify(o || {}))),
    onCmd: (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, c) => fn(JSON.parse(JSON.stringify(c))); ipcRenderer.on("voice:cmd", h); return () => ipcRenderer.removeListener("voice:cmd", h); },
    // (THE THEME AND THE DICTATION LANGUAGE, chosen in the voice view's Settings since 2026-12-20 (look.js): what was chosen
    //  there, { theme?, language? }, and each change as it is made.)
    look: () => ipcRenderer.invoke("voice:pageLook"),
    onLook: (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, v) => fn(JSON.parse(JSON.stringify(v || {}))); ipcRenderer.on("voice:look", h); return () => ipcRenderer.removeListener("voice:look", h); },
  },
  // COMPUTER CONTROL (2026-12-17; computer.js): Settings, General's section (None, Limited, Full, the apps and the blocked
  // apps, kept with the account and handed to the app, which enforces it), and the Mac's two permissions.
  computer: {
    settings: () => ipcRenderer.invoke("computer:settings"),
    save: (o) => ipcRenderer.invoke("computer:save", JSON.parse(JSON.stringify(o || {}))),
    askAccess: () => ipcRenderer.invoke("computer:askAccess"),
    openSettings: (which) => ipcRenderer.invoke("computer:openSettings", which === "screen" ? "screen" : "access"),
    // (Changed in the voice view's Screen control panel, 2026-12-19: the page keeps it with the account.)
    onChanged: (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, v) => fn(JSON.parse(JSON.stringify(v || {}))); ipcRenderer.on("computer:changed", h); return () => ipcRenderer.removeListener("computer:changed", h); },
  },
  scheduled: {
    // (What a task can be given besides what every version keeps: an app from before says none of it, and the page then doesn't offer it.)
    can: ["connectors", "notify", "title"],
    // (The connectors on this computer that a run in this folder has, by name.)
    connectors: (o) => ipcRenderer.invoke("sched:connectors", { folder: String((o && o.folder) || ""), trusted: !!(o && o.trusted === true) }),
    list: () => ipcRenderer.invoke("sched:list"),
    create: (o) => ipcRenderer.invoke("sched:create", JSON.parse(JSON.stringify(o || {}))),
    edit: (o) => ipcRenderer.invoke("sched:edit", JSON.parse(JSON.stringify(o || {}))),
    setEnabled: (o) => ipcRenderer.invoke("sched:enabled", { name: String((o && o.name) || ""), on: !!(o && o.on) }),
    remove: (name) => ipcRenderer.invoke("sched:remove", String(name || "")),
    runNow: (name) => ipcRenderer.invoke("sched:run", String(name || "")),
    started: (o) => ipcRenderer.invoke("sched:started", { id: String((o && o.id) || ""), chat: String((o && o.chat) || "") }),
    failed: (o) => ipcRenderer.invoke("sched:failed", { id: String((o && o.id) || ""), why: String((o && o.why) || "") }),
    // (A run stopped because it waited on an answer nobody gave: in the History as "Needs your answer". 2026-12-04.)
    needs: (o) => ipcRenderer.invoke("sched:needs", { id: String((o && o.id) || ""), why: String((o && o.why) || "") }),
    // (`skipped`: what a run set to "Skip that step and keep going" left out, for its History. 2026-12-19.)
    ended: (o) => ipcRenderer.invoke("sched:ended", { chat: String((o && o.chat) || ""), skipped: Array.isArray(o && o.skipped) ? o.skipped.slice(0, 50).map((x) => String(x).slice(0, 300)) : [] }),
    ready: () => ipcRenderer.invoke("sched:ready"),
    // (2026-12-15: whether a folder is a Git repository, for the Worktree switch; a task's "Always allowed" list; told when the
    // tasks changed, from a chat too.)
    isGit: (folder) => ipcRenderer.invoke("sched:git", String(folder || "")),
    allow: (o) => ipcRenderer.invoke("sched:allow", { name: String((o && o.name) || ""), rule: String((o && o.rule) || "") }),
    revoke: (o) => ipcRenderer.invoke("sched:revoke", { name: String((o && o.name) || ""), rule: String((o && o.rule) || "") }),
    onChanged: (fn) => { if (typeof fn !== "function") return () => {}; const h = () => fn(); ipcRenderer.on("sched:changed", h); return () => ipcRenderer.removeListener("sched:changed", h); },
    onRun: (fn) => { if (typeof fn !== "function") return () => {}; const h = (_e, r) => fn(JSON.parse(JSON.stringify(r))); ipcRenderer.on("sched:due", h); return () => ipcRenderer.removeListener("sched:due", h); },
  },
});
