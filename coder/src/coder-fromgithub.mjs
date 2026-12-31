// THE PLUGINS PAGE'S FROM GITHUB (2026-12-27; the page is public/from-github.js): the plugins a person has, Go Farther's own list
// (Discover), a plugin's page with what is inside it, adding one from a GitHub link, and new versions, which are only ever
// installed by the person's press. plugin-github.mjs reads the links and the files; coder-plugins.mjs keeps what is installed.
//
//   GET  /plugins/from-github                    { installed: [row], list: [row] }
//   GET  /plugins/from-github/inside?id=|name=   one of theirs, or one of the list's: the row, and what is inside
//   POST /plugins/from-github/look { link }      the plugins at a link, each with what is inside and the `target` that installs it
//   POST /plugins/from-github/look { target }    one kept in another repository than the list it was in
//   POST /plugins/from-github/install { name } | { target } | { id }   `id`: name@marketplace, one of a marketplace they added
//   POST /plugins/from-github/check              { newer: [ids] }: asked by the page after it has drawn, at most now and then
//
// A PERSON'S GITHUB SIGN-IN is used here only, for a repository that isn't public, and never leaves for the page.
// Storage: coder/<uid>/plugins-newer.json { at, new: { id: version } }.
import { getJson, updateJson } from "./coder-store.mjs";
import { githubReady, userToken } from "./coder-github.mjs";
import { MARKETPLACE, MARKETPLACE_PATH } from "./gofarther-marketplace.mjs";
import { readMarketplace, downloadPlugin, fetchMarketplace, fetchLimited, sourceText, zipCommit, ghRepoOf } from "./coder-marketplace.mjs";
import { SAY, parseLink, refsOf, splitRest, shaAt, repoZip, pluginsIn, insideOf, marketOfRepo, cleanRepo, cleanFolder, isSha } from "./plugin-github.mjs";
import { readPlugins, readPluginSecrets, readMarketplaces, marketFor, installFromMarketplace, pluginId, nsOf, isEnabled, pluginOut, findPlugin, changePlugin, loadOrder, dependenciesOf } from "./coder-plugins.mjs";

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

// ── GO FARTHER'S OWN LIST ─────────────────────────────────────────────────────────────────────────────────────────────────
let OUR = null;
/** Our list as a marketplace, with each plugin's maker: always there, added by the person or not. */
export function ourMarket() {
  if (OUR) return OUR;
  const by = new Map(MARKETPLACE.plugins.map((p) => [String(p.name).toLowerCase(), (p.author && p.author.name) || ""]));
  const mk = readMarketplace(JSON.stringify(MARKETPLACE));
  return (OUR = { ...mk, plugins: mk.plugins.map((p) => ({ ...p, by: by.get(p.name) || "" })), ours: true, source: { kind: "url", url: "https://gofarther.dev" + MARKETPLACE_PATH } });
}
/** Whether a marketplace the person added is our own list. */
export function isOurList(mk) {
  try { const u = new URL(mk.source.url); return mk.source.kind === "url" && u.protocol === "https:" && !u.port && /^(?:[a-z0-9-]+\.)?gofarther\.dev$/.test(u.hostname) && u.pathname === MARKETPLACE_PATH; } catch { return false; }
}

// ── ROWS ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const treeUrl = (repo, ref, path) => (repo ? "https://github.com/" + repo + (path || ref ? "/tree/" + [ref || "HEAD", path].filter(Boolean).join("/").split("/").map(encodeURIComponent).join("/") : "") : "");
/** Where one list's entry is on GitHub: { repo, ref, path, sha } or null. */
function placeOf(mk, entry) {
  const s = entry && entry.source;
  if (typeof s === "string") return mk.source && mk.source.kind === "github" ? { repo: mk.source.repo, ref: mk.source.ref || "", path: cleanFolder(s.replace(/^\.\/?/, "")) || "", sha: "" } : null;
  if (!s || !["github", "url", "git-subdir"].includes(s.source)) return null;
  const g = s.source === "github" ? { repo: s.repo } : ghRepoOf(s.url, { shorthand: s.source === "git-subdir" }), repo = cleanRepo(g.repo);
  return repo ? { repo, ref: s.ref ? String(s.ref) : "", path: cleanFolder(String(s.path || "").replace(/^\.\/?/, "")) || "", sha: s.sha || "" } : null;
}
const seeOf = (at) => (at ? treeUrl(at.repo, at.ref || at.sha, at.path) : "");
const onGithub = (u) => (/^https:\/\/github\.com\/[\w-]+\/[\w.-]+/.test(String(u || "")) ? String(u) : "");
const listRow = (e, mine) => { const has = mine.find((p) => p.marketplace === "gofarther" && p.name === e.name); return { name: e.name, title: e.displayName || e.name, by: e.by, description: e.description, ...(has ? { id: pluginId(has) } : {}) }; };
/** An installed plugin's row. `markets`: the person's marketplaces. */
function mineRow(p, markets, newer) {
  const id = pluginId(p), mk = p.gh ? null : p.marketplace === "gofarther" && markets.every((m) => m.name !== "gofarther" || isOurList(m)) ? ourMarket() : markets.find((m) => m.name === p.marketplace), e = mk && mk.plugins.find((x) => x.name === p.name);
  const at = p.gh || (e && placeOf(mk, e));
  // (Its maker: our list's own word for it, the owner of the repository a link named, else what the plugin says of itself.)
  const by = p.gh ? p.gh.repo.split("/")[0] : (mk && mk.ours && e && e.by) || p.author || (mk && mk.owner) || (at ? at.repo.split("/")[0] : "");
  const fresh = mk && mk.ours && p.sha ? !!e && e.source.sha !== p.sha : !!(newer[id] && newer[id] !== p.sha && newer[id] !== p.version);
  return { id, name: p.name, title: (mk && mk.ours && e && e.displayName) || p.displayName || p.name, by, description: (mk && mk.ours && e && e.description) || p.description, enabled: isEnabled(p), ...(fresh ? { newer: true } : {}), see: seeOf(at) || onGithub(p.repository) || onGithub(p.homepage), ...(p.notLoaded ? { notLoaded: p.notLoaded } : {}), ...(p.hooksLeftOut ? { hooksLeftOut: p.hooksLeftOut } : {}) };
}
const newerKey = (uid) => "coder/" + uid + "/plugins-newer.json";
const readNewer = async (bucket, uid) => { const v = await getJson(bucket, newerKey(uid), {}); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; };
/** An updated or removed plugin is not marked any more. */
export const forgetNewer = (bucket, uid, id) => updateJson(bucket, newerKey(uid), (v) => { if (!v || !v.new || !(id in v.new)) return undefined; delete v.new[id]; return v; }, { fallback: {} }).catch(() => {});

// ── NEW VERSIONS ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export const CHECK_EVERY = 6 * 60 * 60 * 1000;
/** The person's own GitHub sign-in, asked for only when a repository isn't public. */
const tokenOf = (env, bucket, uid, fetchFn) => { let p = null; return () => (p = p || (env && githubReady(env) ? userToken(env, bucket, uid, { fetchFn }).then((t) => (t && t.token) || "").catch(() => "") : Promise.resolve(""))); };
/** The version one of the person's own marketplaces has of a plugin now, or "" when it can't be told apart from the installed one. */
async function marketNewest(mk, p, ask, fetchFn) {
  const e = mk.plugins.find((x) => x.name === p.name), at = e && placeOf(mk, e);
  if (!e) return "";
  if (at && at.sha) return p.sha && p.sha !== at.sha ? at.sha : "";
  // (Which version an install would have: the plugin's own number, else the list's, else the commit. computeVersion's order.)
  if (p.manifestVersion) {
    if (!at) return "";
    const ref = [at.repo, at.ref || "HEAD", at.path].filter(Boolean).join("/");
    for (const f of [".coder-plugin", ".claude-plugin"]) { const r = await fetchLimited("https://raw.githubusercontent.com/" + ref + "/" + f + "/plugin.json", { maxBytes: 1024 * 1024, timeoutMs: 10_000, what: "the plugin's file", fetchFn }); if (r.bytes) { try { const v = String(JSON.parse(new TextDecoder().decode(r.bytes)).version || "").trim(); return v && v !== p.version ? v : ""; } catch { return ""; } } }
    return "";
  }
  if (e.version) return e.version !== p.version ? e.version : "";
  if (!at || !p.sha) return "";
  const r = await ask(at.repo), sha = r.why ? "" : shaAt(r, at.ref);
  return sha && sha !== p.sha ? sha : "";
}
/** Looks for new versions, at most every CHECK_EVERY; nothing is installed. → { newer: [ids] } */
export async function checkNewer(bucket, uid, { env = null, fetchFn = fetch, now = Date.now() } = {}) {
  const was = await readNewer(bucket, uid);
  if (now - (Number(was.at) || 0) >= CHECK_EVERY) {
    await updateJson(bucket, newerKey(uid), (v) => ({ ...(v || {}), at: now }), { fallback: {} });
    const mine = (await readPlugins(bucket, uid)).filter((p) => p.marketplace), markets = await readMarketplaces(bucket, uid), token = tokenOf(env, bucket, uid, fetchFn), refs = new Map(), lists = new Map(), found = {};
    const ask = (repo) => { const k = repo.toLowerCase(); if (!refs.has(k)) refs.set(k, refsOf(repo, { fetchFn, token })); return refs.get(k); };
    const one = async (p) => {
      const id = pluginId(p);
      // (Installed before its exact version was kept: read from the end of its stored files, once.)
      if (!p.sha && p.zip && p.zip.key) { const o = await bucket.get(p.zip.key, { range: { suffix: 200 } }).catch(() => null), c = o ? zipCommit(new Uint8Array(await o.arrayBuffer())) : ""; if (c) { p.sha = c; await changePlugin(bucket, uid, id, (x) => { if (!x.sha && x.zip && x.zip.key === p.zip.key) x.sha = c; }); } }
      if (p.gh) { const r = await ask(p.gh.repo); if (!r.why) { const s = shaAt(r, p.gh.ref); found[id] = s && s !== p.sha ? s : ""; } return; }
      const mk = markets.find((m) => m.name === p.marketplace);
      if (!mk || (mk.name === "gofarther" && isOurList(mk))) return;
      if (!lists.has(mk.name)) lists.set(mk.name, fetchMarketplace(sourceText(mk.source), { fetchFn }).then((r) => (r.ok && r.marketplace.name === mk.name ? r.marketplace : null)));
      const live = await lists.get(mk.name);
      if (live) found[id] = await marketNewest(live, p, ask, fetchFn);
    };
    for (let i = 0; i < mine.length; i += 6) await Promise.all(mine.slice(i, i + 6).map((p) => one(p).catch(() => {})));
    await updateJson(bucket, newerKey(uid), (v) => { const n = { ...((v && v.new) || {}) }; for (const [k, x] of Object.entries(found)) if (x) n[k] = x; else delete n[k]; return { ...(v || {}), new: n }; }, { fallback: {} });
  }
  const mine = await readPlugins(bucket, uid), markets = await readMarketplaces(bucket, uid), n = (await readNewer(bucket, uid)).new || {};
  return { newer: mine.filter((p) => p.marketplace && mineRow(p, markets, n).newer).map(pluginId) };
}

// ── FROM A LINK ───────────────────────────────────────────────────────────────────────────────────────────────────────────
/** What is at a place in a repository: { found, repo, ref, sha, scope } or { error }. `rest`: a branch and folder as a link has them. */
async function readPlace({ repo, rest = null, file = false, ref = "", scope = "", sha = "" }, { env, bucket, uid, fetchFn }) {
  const token = tokenOf(env, bucket, uid, fetchFn), r = await refsOf(repo, { fetchFn, token });
  if (r.why) return { error: SAY[r.why] || SAY.none };
  if (rest !== null) { const at = splitRest(r.refs, rest); if (!at) return { error: SAY.none }; ref = at.ref; scope = file ? at.path.split("/").slice(0, -1).join("/") : at.path; }
  // (A link to one of a plugin's own files means that plugin.)
  scope = scope.replace(/(^|\/)\.(?:coder|claude)-plugin$/, "");
  const at = sha || shaAt(r, ref);
  if (!at) return { error: SAY.none };
  const z = await repoZip(repo, at, { fetchFn, token: r.token });
  if (z.why) return { error: SAY[z.why] || SAY.none };
  return { repo, ref, sha: at, scope, found: await pluginsIn(z.bytes, { scope, sha: at, repo }) };
}
const targetOf = (at, f) => ({ repo: at.repo, ref: at.ref, scope: at.scope, sha: at.sha, name: f.name, path: f.path });
/** The installed plugin that is this one already, whichever way it came. */
function haveOf(mine, markets, repo, path, name) {
  const same = (at) => !!at && at.repo.toLowerCase() === repo.toLowerCase() && at.path === path;
  return mine.find((p) => { if (!p.marketplace) return false; if (p.gh) return same(p.gh) && p.name === name; const mk = p.marketplace === "gofarther" ? ourMarket() : markets.find((m) => m.name === p.marketplace), e = mk && mk.plugins.find((x) => x.name === p.name); return !!e && same(placeOf(mk, e)); });
}
async function look(b, o) {
  const { bucket, uid } = o;
  let at;
  if (b.target) {
    const repo = cleanRepo(b.target.repo), ref = cleanFolder(b.target.ref), path = cleanFolder(b.target.path);
    if (!repo || ref === null || path === null) return { error: SAY.link };
    at = await readPlace({ repo, ref, scope: path }, o);
  } else { const l = parseLink(b.link); if (!l) return { error: SAY.link }; at = await readPlace(l, o); }
  if (at.error) return at;
  if (!at.found.length) return { error: SAY.none };
  const mine = await readPlugins(bucket, uid), markets = await readMarketplaces(bucket, uid), plugins = [];
  for (const f of at.found) {
    if (f.away) { const h = haveOf(mine, markets, f.away.repo, f.away.path, f.name); plugins.push({ name: f.name, title: f.title || f.name, by: f.away.repo.split("/")[0], description: f.description, away: f.away, see: seeOf(f.away), ...(h ? { id: pluginId(h) } : {}) }); continue; }
    const h = haveOf(mine, markets, at.repo, f.path, f.name), inside = await insideOf(f.bytes, f.base, f.plugin, { entryLsp: f.entry.lspServers, entryParts: f.entry.parts });
    plugins.push({ name: f.name, title: f.plugin.displayName || f.name, by: at.repo.split("/")[0], description: f.plugin.description, see: seeOf({ repo: at.repo, ref: at.ref, path: f.path }), target: targetOf(at, f), inside: inside.items, runs: inside.runs, ...(h ? { id: pluginId(h) } : {}) });
  }
  // (One that brings another plugin along, because it needs it, runs what that one runs. 2026-12-31.)
  const market = await marketOfRepo(at.repo), its = (f) => plugins.find((p) => p.target && p.name === f.name && p.target.path === f.path);
  for (const f of at.found) if (!f.away && its(f) && !its(f).runs) its(f).runs = bringsCode(f.plugin, market, mine, (n) => { const g = at.found.find((x) => !x.away && x.name === n); return g && { plugin: g.plugin, runs: its(g).runs }; });
  return { ok: true, by: at.repo.split("/")[0], repo: at.repo, plugins };
}
/** Whether installing a plugin brings one it needs that runs code. `has`: { plugin, runs } of one at the same place; another one's code can't be told, so it counts. */
function bringsCode(plugin, market, mine, has, chain = []) {
  return dependenciesOf({ ...plugin, marketplace: market }).some((d) => {
    if (chain.includes(d.id) || mine.some((p) => pluginId(p) === d.id && isEnabled(p))) return false;
    const g = d.id.endsWith("@" + market) ? has(d.id.slice(0, -market.length - 1)) : null;
    return !g || g.runs || bringsCode(g.plugin, market, mine, has, [...chain, d.id]);
  });
}
/** Installs one read at a place, with the others there at hand for what it needs. */
async function putIn(at, name, path, { bucket, uid, fetchFn, now, update = false }) {
  const market = await marketOfRepo(at.repo), has = (n) => at.found.find((f) => !f.away && f.name === n), f = has(name);
  if (!f || (path !== undefined && f.path !== path)) return { error: update ? "This plugin isn't in its repository any more." : SAY.none };
  const direct = { mk: { name: market, source: { kind: "github", repo: at.repo, ref: at.ref }, plugins: at.found.filter((x) => !x.away).map((x) => ({ ...x.entry, name: x.name })) }, got: (n) => { const x = has(n); return { ok: true, bytes: x.bytes, base: x.base, version: x.version, commit: at.sha, plugin: x.plugin, gh: { repo: at.repo, ref: at.ref, scope: at.scope, path: x.path } }; } };
  return installFromMarketplace(bucket, uid, name, market, { fetchFn, now, accepted: true, fresh: true, direct, update });
}
export async function updateFromLink(bucket, uid, p, { fetchFn = fetch, now = Date.now(), env = null } = {}) {
  const at = await readPlace({ repo: p.gh.repo, ref: p.gh.ref || "", scope: p.gh.scope || "" }, { env, bucket, uid, fetchFn });
  if (at.error) return { error: at.error === SAY.none ? "This plugin isn't in its repository any more." : at.error };
  if (at.sha === p.sha) { await forgetNewer(bucket, uid, pluginId(p)); return { ok: true, same: true, version: p.version || "", note: pluginId(p) + " is already at the latest version." }; }
  const r = await putIn(at, p.name, p.gh.path, { bucket, uid, fetchFn, now, update: true });
  return r.ok ? { ...r, updated: true, from: p.version || "", note: "Plugin updated: " + pluginId(p) } : r;
}

/** One of a marketplace the person added themselves, by its id (name@marketplace): not in Discover, opened by /plugin install or a card in a chat. */
async function elsewhere(bucket, uid, id) {
  const [name, market] = String(id || "").toLowerCase().split("@"), mk = market && market !== "gofarther" ? await marketFor(bucket, uid, market) : null, e = mk && mk.plugins.find((x) => x.name === name);
  return e ? { mk, e } : null;
}
/** One that isn't installed, with what is inside it. */
async function shown(mk, e, row, fetchFn, mine) {
  const got = await downloadPlugin(mk, e, { fetchFn });
  if (got.error) return json({ error: /\((?:4\d\d)\)/.test(got.error) && !/\(429\)/.test(got.error) ? "This plugin can't be read from GitHub right now." : SAY.down }, 502);
  const inside = await insideOf(got.bytes, got.base, got.plugin, { entryLsp: e.lspServers, entryParts: e.parts });
  return json({ ok: true, plugin: { ...row, see: seeOf(placeOf(mk, e)), inside: inside.items, runs: inside.runs || bringsCode(got.plugin, mk.name, mine, () => null) } });
}

// ── THE ROUTES ────────────────────────────────────────────────────────────────────────────────────────────────────────────
export async function fromGithubRoutes(request, bucket, uid, parts, { fetchFn = fetch, env = null, body }) {
  const m = request.method, what = parts[2] || "", o = { bucket, uid, env, fetchFn };
  if (parts.length > 3) return json({ error: "not found" }, 404);
  if (!what && m === "GET") {
    const mine = await readPlugins(bucket, uid), markets = await readMarketplaces(bucket, uid), n = (await readNewer(bucket, uid)).new || {};
    const abc = (a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base" });
    return json({ ok: true, installed: loadOrder(mine).filter((p) => p.marketplace).map((p) => mineRow(p, markets, n)).sort(abc), list: ourMarket().plugins.map((e) => listRow(e, mine)).sort(abc) });
  }
  if (what === "inside" && m === "GET") {
    const q = new URL(request.url).searchParams, mine = await readPlugins(bucket, uid), id = q.get("id") || "";
    if (id) {
      const p = findPlugin(mine, id), from = p ? null : await elsewhere(bucket, uid, id);
      if (from) return shown(from.mk, from.e, { name: from.e.name, title: from.e.displayName || from.e.name, by: from.mk.owner || "", description: from.e.description || "" }, fetchFn, mine);
      if (!p || !p.marketplace) return json({ error: "This plugin isn't installed any more.", gone: true }, 404);
      const f = p.zip && p.zip.key ? await bucket.get(p.zip.key) : null, secrets = env ? await readPluginSecrets(env, bucket, uid) : {};
      const inside = f ? await insideOf(new Uint8Array(await f.arrayBuffer()), p.zip.base || "", p, { entryLsp: p.entryLsp, entryParts: p.entryParts }) : { items: [], runs: false };
      return json({ ok: true, plugin: { ...mineRow(p, await readMarketplaces(bucket, uid), (await readNewer(bucket, uid)).new || {}), ns: nsOf(p), inside: inside.items, runs: inside.runs, settings: pluginOut(p, true, Object.keys(secrets[pluginId(p)] || {})).userConfig || null } });
    }
    const mk = await marketFor(bucket, uid, "gofarther"), e = mk && mk.ours && mk.plugins.find((x) => x.name === String(q.get("name") || "").toLowerCase());
    if (!e) return json({ error: "This plugin isn't in Discover any more.", gone: true }, 404);
    return shown(mk, e, listRow(e, mine), fetchFn, mine);
  }
  if (m !== "POST") return json({ error: "method" }, 405);
  if (what === "check") return json({ ok: true, ...(await checkNewer(bucket, uid, o)) });
  if (what === "look") { const r = await look(await body(), o); return json(r, r.ok ? 200 : 400); }
  if (what === "install") {
    const b = await body();
    let r;
    if (b.target && typeof b.target === "object") {
      const t = b.target, repo = cleanRepo(t.repo), ref = cleanFolder(t.ref), scope = cleanFolder(t.scope), path = cleanFolder(t.path);
      if (!repo || ref === null || scope === null || path === null || !isSha(t.sha)) return json({ error: SAY.link }, 400);
      const at = await readPlace({ repo, ref, scope, sha: t.sha }, o);
      r = at.error ? at : await putIn(at, String(t.name || "").toLowerCase(), path, o);
    } else if (b.id) { const from = await elsewhere(bucket, uid, b.id); r = from ? await installFromMarketplace(bucket, uid, from.e.name, from.mk.name, { fetchFn, accepted: true }) : { error: "This plugin isn't in its list any more." }; }
    else r = await installFromMarketplace(bucket, uid, b.name, "gofarther", { fetchFn, accepted: true, fresh: true });
    return json(r.ok ? { ok: true, id: r.plugin.id, ...(r.already ? { already: true } : {}), ...(r.dependencies ? { dependencies: r.dependencies } : {}), ...(r.connectorsLeft ? { connectorsLeft: r.connectorsLeft } : {}) } : { error: r.error }, r.ok ? 200 : 400);
  }
  return json({ error: "not found" }, 404);
}
