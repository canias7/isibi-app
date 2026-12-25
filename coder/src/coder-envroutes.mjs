// CLOUD ENVIRONMENTS, FOR THE PAGE (2026-12-24, with the cloud chats back on the host): an account's named settings for its
// cloud chats, as Claude Code's cloud environments. The records are coder-environments.mjs's; each is the account's own.
//
//   GET    /environments                 the list, Default first: { environments: [{ id, name, isDefault }] }
//   GET    /environments?chat=<id>       { envId }: the one that chat uses
//   POST   /environments {name, …}       a new one, with any of the settings below
//   GET    /environments/:id             one's settings: { environment: { id, name, isDefault, script, varsText, varsDropped, network, secrets } }
//   POST   /environments/:id {…}         changes only what is sent: name, network {mode, defaults, hosts, denied?}, varsText, script, archive
//   POST   /environments/:id/secret      a key for some websites (its value is never given back)
//   DELETE /environments/:id/secret?id=  takes one away
//
// A network or key change reaches this environment's chats that are working now (reachRunning); variables go with a chat's
// next message; a setup script only runs in chats started after.
import { listEnvs, changeEnvs, readEnvData, writeEnvData, changeEnvData, envIdFor, envIdOf, envListOut, nameHolder, nameTakenText, ENV_NAME, MAX_ENVS, DEFAULT_ENV } from "./coder-environments.mjs";
import { okPattern, HEADER_RE, KEY_RE, PREFIXES, PATH_RE, SECRET_KINDS, normSecret, normNetwork, normConfig, credentialHeader, credentialPrefix, parseEnv, toEnv, varsDropped, notSentWhy } from "../container/coder-secrets.mjs";
import { egressPass, machineKeyRules, EGRESS_PATH } from "./coder-egress.mjs";
import { PROJECT_ID } from "../container/coder-checks.mjs";

/** The setup script's size (as the machine takes it: SETUP_SCRIPT_MAX in container/coder-agent.mjs). */
export const SCRIPT_MAX = 64 * 1024;
export const VARS_MAX = 50, HOSTS_MAX = 100, SECRETS_MAX = 20, VAR_VALUE_MAX = 4000;
const json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const bad = (error, status = 400, more = {}) => ({ error, status, ...more });
const notASite = (h) => "This is not a website like api.example.com or *.example.com: " + String(h).slice(0, 60);

/** What the page may see of the saved keys: never a value. */
const KIND_LABEL = { headers: "", body: "body parameter", oauth: "OAuth 2.0 client credentials", gcp: "Google Cloud service account", aws: "AWS SigV4" };
// (A key that is never sent says so, and why: notSentWhy, Bash docs pass 9, part F.)
export const secretList = (secrets) => { const list = (secrets || []).map(normSecret).filter(Boolean); return list.map((s, i) => ({ id: s.id, name: s.name, kind: s.kind, hosts: s.hosts, host: s.hosts[0], paths: s.paths,
  headers: s.kind === "headers" ? s.headers.map((h) => ({ name: h.name, prefix: h.prefix })) : [{ name: KIND_LABEL[s.kind] + (s.kind === "body" ? " " + s.config.param : s.kind === "aws" ? " " + s.config.service + " " + s.config.region : ""), prefix: "" }],
  header: s.kind === "headers" ? s.headers[0].name : KIND_LABEL[s.kind], at: s.at, ...(notSentWhy(list, i) ? { notSent: notSentWhy(list, i) } : {}) })); };

/** The variables as typed: { vars } or { error }. A line that is no variable is said, not dropped without a word. */
export function readVars(text) {
  const src = String(text).replace(/\r/g, "");
  if (src.length > 100_000) return bad("The variables are too long.", 413);
  const vars = parseEnv(src, VAR_VALUE_MAX + 1);
  // (Several lines in quotes are one value; what is left once the quoted values are out must be NAME=value, a comment or empty.)
  for (const line of src.replace(/=[ \t]*("(?:[^"\\]|\\.)*"|'[^']*')/g, "=q").split("\n")) if (line.trim() && !/^\s*#/.test(line) && !/^\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*[ \t]*=/.test(line)) return bad("Each variable is one line like NAME=value. This one is not: " + line.trim().slice(0, 40));
  const names = Object.keys(vars);
  if (names.length > VARS_MAX) return bad("An environment can have at most " + VARS_MAX + " variables.");
  const wrong = names.find((k) => k.length > 64); if (wrong) return bad("That variable's name is too long: " + wrong.slice(0, 40));
  const long = names.find((k) => vars[k].length > VAR_VALUE_MAX); if (long) return bad("The value of " + long + " is too long (at most " + VAR_VALUE_MAX + " characters).");
  return { vars };
}
/** The network as the page sends it, on top of what is saved: { network } or { error }. */
export function readNetwork(nb, was) {
  const cur = normNetwork(was), n = { ...cur, hosts: [...cur.hosts] };
  if (!["none", "trusted", "full", "custom", "limited"].includes(nb.mode)) return bad("Pick None, Limited or Full.");
  n.mode = nb.mode === "limited" ? "custom" : nb.mode;
  if (typeof nb.defaults === "boolean") n.defaults = nb.defaults;
  for (const [key, what] of [["hosts", "allowed"], ["denied", "blocked"]]) {
    if (!Array.isArray(nb[key])) continue;
    const list = [];
    for (const h of nb[key]) {
      const t = String(h == null ? "" : h).trim(); if (!t) continue;
      // (A web address pasted whole: its site is meant.)
      const ok = okPattern(t.toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, ""));
      if (!ok) return bad(notASite(t));
      if (!list.includes(ok)) list.push(ok);
    }
    if (list.length > HOSTS_MAX) return bad("An environment can have at most " + HOSTS_MAX + " " + what + " websites.");
    if (key === "denied" && !list.length) delete n.denied; else n[key] = list;
  }
  // (Limited with only the package managers is the Default's own setting, by its older name.)
  if (n.mode === "custom" && n.defaults && !n.hosts.length) n.mode = "trusted";
  return { network: normNetwork(n) };
}
/** The settings in a request, on top of what is saved: { data } or { error }. */
function changed(cur, body) {
  const data = { ...cur };
  if (body.script !== undefined) {
    const s = String(body.script == null ? "" : body.script).replace(/\r/g, "");
    if (new TextEncoder().encode(s).length > SCRIPT_MAX) return bad("The setup script is over 64 KB.", 413);
    if (s !== cur.script) delete data.scriptIn;
    data.script = s;
  }
  if (body.varsText !== undefined) { const r = readVars(body.varsText == null ? "" : body.varsText); if (r.error) return r; data.vars = r.vars; }
  if (body.network !== undefined) { const r = readNetwork(body.network && typeof body.network === "object" ? body.network : {}, cur.network); if (r.error) return r; data.network = r.network; }
  return { data };
}

/**
 * A KEY FROM THE PAGE (moved from coder-routes.mjs, 2026-12-24): from the AI's card ({ host, value, header?, prefix? }) or the
 * environment's own form ({ name, hosts, paths, headers: [{ name, prefix, value }] }), checked against the ones there
 * (`secrets`). Answers { sec } or { error, status, existing? }. `replace`: Gloopy's card, which has no screen to remove one.
 */
export function secretFrom(body, secrets, { replace = false } = {}) {
  const form = Array.isArray(body.hosts);
  const hosts = (form ? body.hosts : [body.host]).map((h) => String(h || "").trim()).filter(Boolean);
  if (!hosts.length) return bad("add at least one website, like api.example.com");
  for (const h of hosts) if (!okPattern(h)) return bad("not a site like api.example.com or *.example.com: " + h.slice(0, 60));
  const kind = SECRET_KINDS.includes(body.kind) ? body.kind : "headers";
  const config = kind === "headers" ? null : normConfig(kind, body.config);
  if (kind !== "headers" && !config) return bad({ body: "give the parameter name and its value", oauth: "give an https token URL, the client ID and the client secret", gcp: "paste the service account's JSON key file (type service_account)", aws: "give the access key ID, the secret access key, the region (like us-east-1) and the service (like s3)" }[kind]);
  let headers = kind !== "headers" ? [] : form ? (Array.isArray(body.headers) ? body.headers : []) : [{ name: body.header || "Authorization", prefix: body.prefix === undefined ? "Bearer" : body.prefix, value: body.value }];
  // THE CARD, AS CLAUDE CODE'S request_credential FORM (2026-11-14; its inputs: suggested_type "basic" for "username and
  // password"; header_name and prefix "Prefills the form; the user can change it", by its rules): a username and password go
  // as Authorization: Basic; a token, in the header and after the word left on the card, as that form takes them
  // (credentialHeader, credentialPrefix; "Basic" and none as before).
  if (kind === "headers" && !form) {
    if (body.basic === true) {
      const user = typeof body.username === "string" ? body.username.trim() : "", pass = typeof body.password === "string" ? body.password.trim() : "";
      if (!user) return bad("type the username first");
      if (user.includes(":")) return bad("a username can't have a colon (:) in it");
      headers = [{ name: "Authorization", prefix: "Basic", value: user + ":" + pass }];
    } else {
      const name = body.header === undefined ? "Authorization" : String(body.header || "").trim();
      if (!credentialHeader(name)) return bad("that header can't carry a key: one word of letters, digits, hyphens and underscores, at most 40 characters, in at most 5 hyphen-separated parts of at most 16 characters each, the last one key, apikey, token, auth, authorization, secret, credential or credentials (like X-Api-Key)");
      const p = body.prefix === undefined ? (name.toLowerCase() === "authorization" ? "Bearer" : "") : String(body.prefix || "");
      const prefix = p === "" || p === "Basic" ? p : credentialPrefix(p);
      if (prefix === null) return bad("the word before the key is one of Bearer, Token, Key, ApiKey, Api-Key, Bot, SSWS, Splunk or GenieKey, or none");
      headers = [{ name, prefix, value: body.value }];
    }
  }
  // ONE KEY FOR A WEBSITE (Claude Code's changelog: "Fixed adding a network secret for a host that already has one silently
  // replacing it; the Add secret form now refuses and points you to the existing secret"; its docs: "To change a secret's
  // hosts or value, delete it and add it again").
  const lower = hosts.map((h) => h.toLowerCase());
  const had = replace ? null : secrets.find((s) => s.hosts.some((h) => lower.includes(String(h).toLowerCase())));
  if (had) {
    const h = had.hosts.find((x) => lower.includes(String(x).toLowerCase()));
    return bad("This environment already has a key for " + h + (had.name ? " (" + had.name + ")" : "") + ". To change it, delete it " + (form ? "" : "under Edit environment, Saved keys, ") + "and add it again.", 409, { existing: had.id });
  }
  if (kind === "headers" && !headers.length) return bad("add a header with the key");
  for (const h of headers) {
    const name = String((h && h.name) || "").trim(), value = String((h && h.value) || "").trim(), prefix = String((h && h.prefix) || "");
    if (!value) return bad("paste the key first");
    if (!KEY_RE.test(value)) return bad("that does not look like a key: one line of plain letters, digits and symbols, no spaces");
    if (!HEADER_RE.test(name)) return bad("that header cannot carry a key (use Authorization, or a name ending in -Key or -Token)");
    if (!PREFIXES.includes(prefix)) return bad("the prefix is Bearer, Token, Key, Basic or empty");
  }
  const paths = (Array.isArray(body.paths) ? body.paths : []).map((x) => String(x).trim()).filter(Boolean);
  for (const x of paths) if (!PATH_RE.test(x)) return bad("a path prefix starts with / (like /api/v1/): " + x.slice(0, 60));
  const sec = normSecret({ id: form ? "s" + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36) : okPattern(hosts[0]), name: String(body.name || "").slice(0, 60), kind, config, hosts, paths, headers: headers.map((h) => ({ name: String(h.name).trim(), prefix: String(h.prefix || ""), value: String(h.value).trim() })), at: Date.now() });
  return sec ? { sec } : bad("that secret is not complete");
}
/** The keys without the one named (its id, or its only website). */
export const secretsWithout = (secrets, id) => { const x = String(id || "").toLowerCase(); return secrets.filter((s) => s.id.toLowerCase() !== x && !(s.hosts.length === 1 && s.hosts[0] === x)); };

/**
 * NETWORK AND KEY CHANGES REACH JOBS THAT ARE RUNNING (as Claude Code's, "within about a minute"): every chat of this
 * environment that is working now gets the new setting on its machine at once. A job started from GitHub gets the network but
 * never the keys. `container`: a chat's machine by its name, for the chats that have one now; how many were reached.
 */
export async function reachRunning({ env, bucket, uid, envId, cur, container, own = null }) {
  let reached = 0, cursor; const seen = new Set();
  do {
    const page = await bucket.list({ prefix: "coder/" + uid + "/", cursor }).catch(() => ({ objects: [] }));
    for (const o of page.objects || []) {
      const mm = /^coder\/[^/]+\/([^/]+)\/(meta|term)\.json$/.exec(o.key);
      if (!mm || !PROJECT_ID.test(mm[1]) || seen.has(mm[1])) continue;
      // (A chat with an open terminal has a record of it, coder-termkeys.mjs: the terminal's network changes too.)
      const termOn = mm[2] === "term";
      const m = own && mm[1] === own.id ? own : await bucket.get("coder/" + uid + "/" + mm[1] + "/meta.json").then(async (x) => (x ? JSON.parse(await x.text()) : null)).catch(() => null);
      // (A running job, or a chat whose background commands still run: Bash docs pass 8. A local chat has no environment here.)
      const bgOn = !!m && Array.isArray(m.background) && m.background.length > 0;
      if (!m || m.where === "local" || (m.status !== "running" && !bgOn && !termOn) || (m.envId || (await envIdOf(bucket, uid, m))) !== envId) continue;
      seen.add(mm[1]);
      try {
        const chat = uid + "/" + mm[1];
        const r = await container(uid + "-" + mm[1]).fetch(new Request("http://coder/network", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project: mm[1], setup: { network: cur.network }, secrets: m.jobFromGithub ? [] : machineKeyRules(cur.secrets), egress: { url: String(env.CODER_PUBLIC_URL || "https://gofarther.dev").replace(/\/+$/, "") + EGRESS_PATH, chat, turn: m.turn, pass: await egressPass(env, chat, m.turn) } }) }));
        const said = r.ok && termOn ? await r.clone().json().catch(() => ({})) : null;
        if (r.ok && !(said && said.applied === false)) reached++;
      } catch { /* that job's next message gets it anyway */ }
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return reached;
}

const TOO_MANY_ENVS = bad("You have " + MAX_ENVS + " environments, the most an account can have. Archive one first.", 409);

/** The routes under /environments, for the signed-in account `uid`. `parts` is the path, "environments" first. */
export async function environmentRoutes({ request, url, env, bucket, uid, parts, container }) {
  const list = await listEnvs(bucket, uid);
  const shown = (e, d) => ({ id: e.id, name: e.name, isDefault: e.id === DEFAULT_ENV, ...(e.archived ? { archived: true } : {}), script: d.script, varsText: toEnv(d.vars), varsDropped: varsDropped(d.vars), network: d.network, secrets: secretList(d.secrets), ...(d.unreadable ? { unreadable: true } : {}) });
  const no = (r) => json({ error: r.error, ...(r.existing ? { existing: r.existing } : {}) }, r.status);
  const naming = (raw, except, list) => { const name = String(raw == null ? "" : raw).trim(); if (!ENV_NAME.test(name)) return bad("Give it a name (up to 64 characters, no < or >)."); const h = nameHolder(list, name, except); return h ? bad(nameTakenText(h), 409) : { name }; };
  if (request.method !== "GET" && request.method !== "POST" && request.method !== "DELETE") return json({ error: "method" }, 405);
  let body = {}; if (request.method === "POST") { try { body = (await request.json()) || {}; } catch { body = {}; } if (typeof body !== "object" || Array.isArray(body)) body = {}; }
  if (parts.length === 1) {
    // (?chat=: which one that chat of this account uses, for Edit environment in its menu.)
    const chat = request.method === "GET" ? url.searchParams.get("chat") : null;
    if (chat !== null) {
      const m = PROJECT_ID.test(chat) ? await bucket.get("coder/" + uid + "/" + chat + "/meta.json").then(async (x) => (x ? JSON.parse(await x.text()) : null)) : null;
      if (!m || m.where === "local" || m.kind === "gloopy") return json({ error: "There is no such cloud chat." }, 404);
      return json({ ok: true, envId: await envIdOf(bucket, uid, m) });
    }
    if (request.method === "GET") return json({ ok: true, environments: envListOut(list) });
    if (request.method !== "POST") return json({ error: "method" }, 405);
    // (Checked against the list as it is when it is added: two made at the same moment are two, never the same name twice.)
    let e = null, wrong = null, c = null;
    const now = await changeEnvs(bucket, uid, async (l) => {
      e = null; wrong = l.filter((x) => !x.archived).length >= MAX_ENVS ? TOO_MANY_ENVS : null; if (wrong) return false;
      const n = naming(body.name, null, l); if (n.error) { wrong = n; return false; }
      c = changed({ script: "", vars: {}, secrets: [], network: normNetwork(null) }, body); if (c.error) { wrong = c; return false; }
      e = { id: envIdFor(n.name, l), name: n.name, at: Date.now(), repos: [] };
      await writeEnvData(env, bucket, uid, e.id, c.data);
      l.push(e);
    });
    if (wrong) return no(wrong);
    return json({ ok: true, environment: shown(e, c.data), environments: envListOut(now) });
  }
  // (Only in this account's own list: another's id is simply not there.)
  let e = list.find((x) => x.id === parts[1]);
  if (!e || parts.length > 3) return json({ error: "There is no such environment." }, 404);
  let cur = await readEnvData(env, bucket, uid, e.id);
  const reach = (d) => reachRunning({ env, bucket, uid, envId: e.id, cur: d, container });
  if (parts.length === 3) {
    if (parts[2] !== "secret" || request.method === "GET") return json({ error: "not found" }, 404);
    let wrong = null;
    await changeEnvData(env, bucket, uid, e.id, (d) => {
      wrong = d.unreadable ? bad(UNREADABLE, 409) : null; if (wrong) return null;
      if (request.method === "DELETE") return (cur = { ...d, secrets: secretsWithout(d.secrets, url.searchParams.get("id")) });
      const r = secretFrom({ ...body, hosts: Array.isArray(body.hosts) ? body.hosts : [] }, d.secrets); if (r.error) { wrong = r; return null; }
      if (d.secrets.length >= SECRETS_MAX) { wrong = bad("An environment can have at most " + SECRETS_MAX + " saved keys."); return null; }
      return (cur = { ...d, secrets: [...d.secrets, r.sec] });
    });
    if (wrong) return no(wrong);
    return json({ ok: true, secrets: secretList(cur.secrets), reached: await reach(cur) });
  }
  if (request.method === "GET") return json({ ok: true, environment: shown(e, cur) });
  if (request.method !== "POST") return json({ error: "method" }, 405);
  if (e.id === DEFAULT_ENV && (body.archive !== undefined || (body.name !== undefined && String(body.name).trim() !== e.name))) return json({ error: "The Default environment keeps its name and can't be archived." }, 400);
  let c = changed(cur, body), wrong = c.error ? c : null, now = list; if (wrong) return no(wrong);
  if (body.name !== undefined || typeof body.archive === "boolean") {
    now = await changeEnvs(bucket, uid, (l) => {
      wrong = null; const at = l.find((x) => x.id === e.id); if (!at) return false;
      if (body.name !== undefined && at.id !== DEFAULT_ENV) { const n = naming(body.name, at, l); if (n.error) { wrong = n; return false; } at.name = n.name; }
      // (Archived: no longer offered; the chats that use it go on with it. Taken back: only while there is room and its name is free.)
      if (body.archive === true) at.archived = true;
      if (body.archive === false && at.archived) {
        if (l.filter((x) => !x.archived).length >= MAX_ENVS) { wrong = TOO_MANY_ENVS; return false; }
        const n = naming(at.name, at, l); if (n.error) { wrong = n; return false; }
        delete at.archived;
      }
      e = at;
    });
    if (wrong) return no(wrong);
  }
  let reached = 0;
  if (["script", "varsText", "network"].some((k) => body[k] !== undefined)) {
    let was = cur.network;
    await changeEnvData(env, bucket, uid, e.id, (d) => { was = d.network; c = changed(d, body); if (c.error) { wrong = c; return null; } delete c.data.unreadable; return c.data; });
    if (wrong) return no(wrong);
    if (JSON.stringify(c.data.network) !== JSON.stringify(was)) reached = await reach(c.data);
  }
  return json({ ok: true, environment: shown(e, c.data), environments: envListOut(now), reached });
}
/** Said when an environment's settings can't be opened (its record is damaged, or was sealed with another key). */
export const UNREADABLE = "This environment's saved settings can't be read any more. Fill them in again and save, then add its keys again.";
