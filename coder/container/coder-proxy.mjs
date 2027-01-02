// CODER'S SECRETS PROXY (owner, 2026-11-06: "give Coder the same as Claude
// Code"). Like Claude Code's network secrets: the owner saves an API key for one
// host (api.stripe.com); Coder's commands call that host WITHOUT the key, and
// this proxy, running as root beside the service, adds it on the way out. Grok
// never sees the value, and the key is only ever sent to its own host.
//
//   HTTPS_PROXY points the commands here. For a host with a secret, the proxy
//   opens the TLS itself (a certificate from its own small authority, which the
//   commands are told to trust), adds the header, and sends the request on to
//   the real host over real TLS. Every other host is passed straight through
//   (a plain tunnel, nothing read). Plain http:// requests never get a secret.
//
// The authority's private key and the secrets stay root's (files 0600, this
// process's memory); the AI's user (`dev`) can read only the public certificate.
// Each site's certificate files are in a folder only root can open, named by a
// hash, never by the site's name (the audit, 2026-11-06).
import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";
import { spawnSync } from "node:child_process";
import { createHash, generateKeyPairSync } from "node:crypto";
import { mkdirSync, existsSync, readFileSync, writeFileSync, chmodSync, rmSync, unlinkSync, copyFileSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";

import { okHost, okPattern, HEADER_RE, HOST_RE, hostAllowed, hostDenied, hostMatches, normNetwork, PATH_RE, keyAllowed, normConfig, SECRET_KINDS, listCovers, REPO_NOT_ENABLED, REPO_DOCS } from "./coder-secrets.mjs";
import { bearerFor, sigv4, withBodyParam } from "./coder-auth.mjs";
import { lookup as dnsLookup } from "node:dns";
import { isIP } from "node:net";
import { privateAddress } from "./coder-tools.mjs";
import { foreverLook } from "./gloopy-check.mjs";
/** decodeURIComponent that gives the text back as it is when it isn't valid. */
function decodeURIComponentSafe(x) { try { return decodeURIComponent(x); } catch { return String(x); } }
export { okHost, HEADER_RE, PREFIXES, headerValue } from "./coder-secrets.mjs";

/**
 * WHAT KIND OF LOCAL ADDRESS (Claude Code's words: "loopback addresses such as 127.0.0.1, link-local addresses such as the
 * 169.254.169.254 cloud metadata endpoint, and addresses assigned to your own machine"; Coder's machine also has a
 * private network): "" for a public one.
 */
export function localKind(address) {
  const a = String(address || "").toLowerCase().replace(/^\[|\]$/g, "");
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a);
  const x = v4 ? v4[1] : a;
  if (/^127\./.test(x) || x === "::1" || x === "0.0.0.0" || x === "::") return "loopback";
  if (/^169\.254\./.test(x) || /^fe[89ab][0-9a-f]:/.test(x)) return "link-local";
  return privateAddress(x) ? "private" : "";
}
/**
 * CLAUDE CODE'S CLOUD WORDS FOR IT (its network proxy's 403, seen 2026-11-11 in a Claude Code cloud session: "HTTP/1.1 403
 * Forbidden", "x-deny-reason: private_dest_ip", text/plain, "Destination IP is in a private/reserved range", and no note in
 * the command's result; the owner: "use the same claude code wording"). Before, Coder used Claude Code's local sandbox's
 * words ("Connection to … blocked: resolved to a loopback address").
 */
export const LOCAL_REFUSED = () => "Destination IP is in a private/reserved range";
export const LOCAL_DENY_REASON = "private_dest_ip";
/**
 * A lookup that refuses local and private addresses, IN EVERY NETWORK SETTING (pass 8: with Full, a command could reach
 * the machine's own services through the gate; a command still reaches its own localhost directly, NO_PROXY).
 */
function publicLookup(hostname, opts, cb) {
  dnsLookup(hostname, { ...(typeof opts === "object" ? opts : {}), all: true }, (err, list) => {
    if (err) return cb(err);
    const bad = (list || []).find((x) => privateAddress(x.address));
    if (!list.length || bad) return cb(Object.assign(new Error("a private address"), { code: "EPRIVATE", kind: bad ? localKind(bad.address) || "private" : "private" }));
    if (opts && opts.all) return cb(null, list);
    cb(null, list[0].address, list[0].family);
  });
}
// (Since 2026-11-14, the owner: "Fix base on Claude Code docs, please": it names no tool, as Claude Code's proxy's own block,
// "Connection blocked by network allowlist", names none.)
// (In Claude Code's cloud words since E5 of recheck 2, 2026-11-14: its agent proxy's own 403, "request blocked: no rule or
// allowlist entry allows host <host>" (2.1.325 reads it so), where Coder's said "this repo's network list": the list is the
// chat's environment's, not a repository's.)
export const BLOCKED = (host) => "request blocked: no rule or allowlist entry allows host " + host;
/** A Mate's helper's command at a site the owner saved a key for (2027-01-02): saved keys are the Mate's own. */
export const KEY_NOT_HELPERS = (host) => "not sent: " + host + " needs the owner's saved key, and a helper never uses those: leave this step to Mate, and say in your answer exactly what is needed from there";
/** A host a command's own list doesn't name (Claude Code's words: "not in this command's allowed_domains — re-run the command with this host listed if it needs it"). */
export const UNLISTED = (host) => "Blocked: " + host + " is not in this command's allowed_domains \u2014 re-run the command with this host listed if it needs it.";
/** The command a request comes from, by the pass in its proxy address (Proxy-Authorization: Basic cmd:<token>), or "". */
export function passOf(headers) {
  const v = headers && (headers["proxy-authorization"] || headers["Proxy-Authorization"]);
  const m = /^Basic\s+([A-Za-z0-9+/=]{1,200})$/.exec(String(v || "").trim());
  if (!m) return "";
  const t = Buffer.from(m[1], "base64").toString("utf8");
  return /^cmd:[0-9a-f]{32}$/.test(t) ? t.slice(4) : "";
}
/** A site on the environment's blocked list (Claude Code's words: "<host> is in sandbox.network.deniedDomains"), in Coder's. */
/**
 * WHAT A COMMAND IS TOLD AFTER THE GATE REFUSED SITES WHILE IT RAN: each site with its reason, then what can be done
 * about it (live test 32, 2026-11-11: a site on the blocked sites list was followed by "ask the owner to allow it with
 * propose_env (allow_host)", which can never work, since that list wins over anything allowed). `list`: blockedSince's.
 */
export function blockedNote(list) {
  const b = (Array.isArray(list) ? list : []).slice(0, 10);
  if (!b.length) return "";
  const listed = b.filter((x) => x.why === "on the blocked sites list").length;
  return "Blocked by this chat's network list while this command ran: " + b.map((x) => x.host + " (" + x.why + ")").join(", ") + ". " +
    (listed === b.length
      ? "A site on the blocked sites list is refused whatever the network setting allows: don't retry it or propose allowing it; only the owner can take it off that list."
      : "If the task needs one, tell the owner which host it needs" + (listed ? "; one on the blocked sites list stays refused whatever is allowed, and only the owner can take it off that list." : "."));
}
export const DENIED = (host) => "Blocked: " + host + " is on this environment's blocked sites, refused whatever the network setting allows. Don't retry it; only the owner can change that list.";

/**
 * A FAILED COMMAND IS TOLD WHICH CONNECTIONS FAILED WHILE IT RAN, for a reason other than a block (Bash docs pass 9; Claude
 * Code 2.1.322's agent proxy keeps its last 20 failures, and a command that fails gets, after a blank line, its words, seen
 * in a cloud session on 2026-11-11: "[agent-proxy] While this command ran, 1 connection through the agent proxy failed:" /
 * "- no-such-host-q8z1.npmjs.org:443 — connect_unreachable (the host is allowed for this session, but …)" / "For details:
 * curl -sS http://127.0.0.1:38865/__agentproxy/status"). Blocked sites have Coder's own note (blockedNote), as before.
 * `recent`: the gate's kept failures, oldest first; `count`: how many happened since the command started; `statusUrl`: the
 * gate's status page. Up to 3 lines, the newest first, one per host and kind ("×N" when repeated), the host cut at 80.
 */
export const FAIL_KINDS = {
  connect_unreachable: "the host is allowed for this session, but the egress proxy could not connect to it, for example because the name has no public DNS record or the host is down or on a private network; changing the allowed domains does not help",
};
export function failedNote(recent, count, statusUrl) {
  const n = Math.floor(Number(count)) || 0;
  if (!statusUrl || n <= 0) return "";
  const kept = Array.isArray(recent) ? recent : [];
  const s = kept.slice(Math.max(0, kept.length - n));
  const by = new Map();
  for (let i = s.length - 1; i >= 0; i--) {
    const { kind, host } = s[i] || {};
    const k = host + "\u0000" + kind, had = by.get(k);
    if (had) had.count++; else by.set(k, { host: host || "unknown host", kind, count: 1 });
  }
  const cut = (x) => (x.length <= 80 ? x : x.slice(0, 80) + "\u2026 [+" + (x.length - 80) + " chars]");
  const lines = ["[agent-proxy] While this command ran, " + n + " " + (n === 1 ? "connection" : "connections") + " through the agent proxy failed:",
    ...[...by.values()].slice(0, 3).map((x) => "- " + cut(String(x.host)) + " \u2014 " + x.kind + " (" + (FAIL_KINDS[x.kind] || x.kind) + ")" + (x.count > 1 ? " \u00d7" + x.count : ""))];
  if (by.size > 3) lines.push("- and " + (by.size - 3) + " more");
  if (n > s.length) lines.push("(oldest " + (n - s.length) + " not shown)");
  lines.push("For details: curl -sS " + statusUrl);
  return lines.join("\n");
}

// THE HOST A COMMAND ASKS FOR, checked before the network list, the secrets or
// any file (the audit, 2026-11-06): "../../x.example.com" passed as a subdomain
// of "*.example.com", and root then wrote that site's files outside this
// proxy's folder. Allowed: DNS labels only (the rule for saved sites, HOST_RE,
// or one label such as "localhost"; IPv4 addresses are labels too), or an IPv6
// address in brackets with no zone (so no "%"). Never "/", "\", "..", "%", "_"
// or spaces. IP addresses stay reachable only where they are today: on Full,
// since no saved site, list entry or secret can be one.
const ONE_LABEL_RE = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
/** The host as the proxy uses it (lower case; an IPv6 address without its brackets), or null. */
export function proxyHost(h) {
  const s = String(h || "").toLowerCase();
  if (s.startsWith("[")) { const ip = s.slice(1, -1); return s.endsWith("]") && /^[0-9a-f:.]+$/.test(ip) && net.isIPv6(ip) ? ip : null; }
  return HOST_RE.test(s) || ONE_LABEL_RE.test(s) ? s : null;
}
/** A CONNECT target, "host:port" or "[IPv6]:port", with a port from 1 to 65535: { host, port }, or null (answered 400). */
export function connectTarget(target) {
  const m = /^(\[[^\]]*\]|[^:[\]]*):(\d{1,5})$/.exec(String(target || ""));
  const host = m && proxyHost(m[1]), port = m ? Number(m[2]) : 0;
  return host && port >= 1 && port <= 65535 ? { host, port } : null;
}

// A PLAIN PATH, for a secret's path prefixes (the audit, 2026-11-06): websites
// resolve "." and ".." parts, so "/v1/../admin" starts with "/v1/" but is
// "/admin" to them, and a key the owner kept to "/v1/" worked on every path of
// the site. Such a part counts however it is written: "%2e", next to an encoded
// or back slash ("..%2f", "..\"), encoded twice, with dots or spaces some
// servers trim, or ended by ";", "#" or an encoded "?" (Tomcat reads "..;x" as
// ".."). Only the part before "?" counts: a query may hold "../", and websites
// never resolve it.
/** True when the path (before "?") has no "." or ".." part, however it is written. */
export function plainPath(target) {
  let p = String(target || "").split("?")[0];
  for (let i = 0; i < 3; i++) { const d = p.replace(/%([0-9a-f]{2})/gi, (_, x) => String.fromCharCode(parseInt(x, 16))); if (d === p) break; p = d; }
  return !p.split(/[/\\;?#]/).some((part) => part.includes(".") && /^[.\s\0]+$/.test(part));
}

/**
 * THE FIREWALL (Linux, root): the AI's user may only reach this machine itself
 * (its own dev servers, this proxy) and DNS; everything else must go through the
 * proxy, which checks the list. Returns true when it is in place.
 */
export function firewall(limited, uid) {
  if (!Number.isInteger(uid)) return false;
  const run = (cmd, args) => spawnSync(cmd, args, { stdio: "ignore", timeout: 10000 }).status === 0;
  let ok = true;
  for (const cmd of ["iptables", "ip6tables"]) {
    run(cmd, ["-N", "CODER_DEV"]);
    if (!run(cmd, ["-C", "OUTPUT", "-m", "owner", "--uid-owner", String(uid), "-j", "CODER_DEV"])) run(cmd, ["-I", "OUTPUT", "-m", "owner", "--uid-owner", String(uid), "-j", "CODER_DEV"]);
    if (!run(cmd, ["-F", "CODER_DEV"])) { ok = false; continue; }
    if (!limited) continue;
    const rules = [["-o", "lo", "-j", "ACCEPT"], ["-p", "udp", "--dport", "53", "-j", "ACCEPT"], ["-p", "tcp", "--dport", "53", "-j", "ACCEPT"], ["-j", "REJECT"]];
    // All or nothing: a half-made list (say, no loopback) is taken out again.
    if (!rules.every((r) => run(cmd, ["-A", "CODER_DEV", ...r]))) { run(cmd, ["-F", "CODER_DEV"]); ok = false; }
  }
  return ok;
}

const openssl = (args, input) => {
  const r = spawnSync("openssl", args, { input, stdio: ["pipe", "pipe", "pipe"], timeout: 20000 });
  if (r.status !== 0) throw new Error("openssl " + args[0] + " failed: " + String(r.stderr || r.error || "").slice(0, 200));
  return r.stdout;
};

/**
 * THE PROXY AND CERTIFICATE SETTINGS OF EACH TOOL THAT READS ITS OWN (Claude Code's cloud machine's, seen 2026-11-11; its
 * list in 2.1.322): Yarn, npm, global-agent, Electron, Docker, gcloud, fsspec and Java; then the certificate files Python's
 * requests and httplib2, AWS, Deno, cargo, pip, gRPC, Nix, Hex and uv read. `p` the gate's address (with a command's own
 * pass in it), `none` the hosts that skip it, `javaStore` the Java trust store ("" for none).
 */
export function toolProxyEnv(p, port, none, pass, bundle, javaStore) {
  // (And Maven 3.9's own downloader told to use them: round 5 of the live test, 2026-11-12, Maven could download nothing, as
  // its resolver ignores Java's proxy settings unless `aether.connector.http.useSystemProperties` is on, and Coder's sealed
  // network has no other way out. Claude Code's cloud machine lets Maven connect directly instead.)
  const javaOpts = [...(javaStore ? ["-Djavax.net.ssl.trustStore=" + javaStore, "-Djavax.net.ssl.trustStoreType=JKS"] : []), "-Dhttps.proxyHost=127.0.0.1", "-Dhttps.proxyPort=" + port, "-Dhttp.proxyHost=127.0.0.1", "-Dhttp.proxyPort=" + port, "-Dhttp.nonProxyHosts=" + none.split(",").join("|"), "-Daether.connector.http.useSystemProperties=true"];
  return {
    YARN_HTTPS_PROXY: p, YARN_HTTP_PROXY: p,
    npm_config_https_proxy: p, npm_config_proxy: p, npm_config_noproxy: none,
    GLOBAL_AGENT_HTTPS_PROXY: p, GLOBAL_AGENT_HTTP_PROXY: p, GLOBAL_AGENT_NO_PROXY: none,
    ELECTRON_GET_USE_PROXY: "1",
    DOCKER_HTTPS_PROXY: p, DOCKER_HTTP_PROXY: p,
    CLOUDSDK_PROXY_TYPE: "http", CLOUDSDK_PROXY_ADDRESS: "127.0.0.1", CLOUDSDK_PROXY_PORT: String(port),
    ...(pass ? { CLOUDSDK_PROXY_USERNAME: "cmd", CLOUDSDK_PROXY_PASSWORD: pass } : {}),
    FSSPEC_GCS: '{"session_kwargs": {"trust_env": true}}',
    JAVA_TOOL_OPTIONS: javaOpts.join(" "),
    CLOUDSDK_CORE_CUSTOM_CA_CERTS_FILE: bundle, HTTPLIB2_CA_CERTS: bundle, AWS_CA_BUNDLE: bundle, DENO_CERT: bundle, DENO_TLS_CA_STORE: "system,mozilla",
    CARGO_HTTP_CAINFO: bundle, PIP_CERT: bundle, GRPC_DEFAULT_SSL_ROOTS_FILE_PATH: bundle, NIX_SSL_CERT_FILE: bundle, HEX_CACERTS_PATH: bundle, UV_NATIVE_TLS: "true",
  };
}
/** The gate's Java trust store (see startProxy): its path, or "" when there's no Java store or keytool on this machine. */
export function javaTrustStore(dir, caFile, javaCa = [], keytool = []) {
  const store = join(dir, "java-cacerts");
  try { if (existsSync(store) && statSync(store).mtimeMs >= statSync(caFile).mtimeMs) return store; } catch { /* made again */ }
  const from = (Array.isArray(javaCa) ? javaCa : []).find((f) => existsSync(f));
  const kt = (Array.isArray(keytool) ? keytool : []).find((f) => existsSync(f));
  if (!from || !kt) return "";
  const tmp = store + ".new";
  try {
    copyFileSync(from, tmp);
    chmodSync(tmp, 0o644);
    const r = spawnSync(kt, ["-importcert", "-noprompt", "-alias", "coder-gate", "-file", caFile, "-keystore", tmp, "-storepass", "changeit"], { stdio: "ignore", timeout: 30_000 });
    if (r.status !== 0) { rmSync(tmp, { force: true }); return ""; }
    renameSync(tmp, store);
    return store;
  } catch { try { rmSync(tmp, { force: true }); } catch { /* gone */ } return ""; }
}
/**
 * Starts the proxy. `dir` holds the authority (made once). `maxSites`: how many
 * sites' certificates are kept (the most recent). Returns
 * { port, caFile, bundleFile, siteDir, setSecrets(list), env(), close() }.
 */
export async function startProxy({ dir = "/srv/coder-proxy", systemCa = "/etc/ssl/certs/ca-certificates.crt", upstream = {}, maxSites = 200, javaCa = ["/etc/ssl/certs/java/cacerts", "/usr/lib/jvm/java-21-openjdk-amd64/lib/security/cacerts"], keytool = ["/usr/bin/keytool", "/usr/lib/jvm/java-21-openjdk-amd64/bin/keytool"] } = {}) {
  mkdirSync(dir, { recursive: true, mode: 0o755 });
  const caKey = join(dir, "ca.key"), caFile = join(dir, "ca.pem"), bundleFile = join(dir, "bundle.pem");
  if (!existsSync(caKey) || !existsSync(caFile)) {
    openssl(["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", caKey, "-out", caFile, "-days", "3650", "-subj", "/CN=Coder secrets proxy",
      "-addext", "basicConstraints=critical,CA:TRUE", "-addext", "keyUsage=critical,keyCertSign,cRLSign", "-addext", "subjectKeyIdentifier=hash"]);
  }
  chmodSync(caKey, 0o600); chmodSync(caFile, 0o644);
  let sys = ""; try { sys = readFileSync(systemCa, "utf8"); } catch { /* tests */ }
  writeFileSync(bundleFile, sys + (sys.endsWith("\n") || !sys ? "" : "\n") + readFileSync(caFile, "utf8")); chmodSync(bundleFile, 0o644);
  // A JAVA TRUST STORE WITH THE GATE'S CERTIFICATE IN IT (Bash docs pass 9; Claude Code's machine points JAVA_TOOL_OPTIONS
  // at its own, "-Djavax.net.ssl.trustStore=/etc/ssl/certs/java/cacerts", which holds its proxy's): the machine's Java
  // store copied, with the gate's added, made again when the gate's certificate is newer. "" when there's no Java here.
  const javaStore = javaTrustStore(dir, caFile, javaCa, keytool);

  // EACH SITE'S CERTIFICATE (the audit, 2026-11-06). The file names used to be
  // the site's name, so a name like "../../x.example.com" made root write (and
  // follow links) outside this folder. Now the files are named by the sha256 of
  // the name, in a folder only root can open, made fresh when the proxy starts.
  // Each file is created new ("wx"): a file or link already at that name is
  // removed, never followed or written through. openssl only reads them and
  // writes to its output. The 200 most recent sites are kept; older ones are
  // forgotten, files and all, and made again if they come back.
  const siteDir = join(dir, "sites");
  rmSync(siteDir, { recursive: true, force: true });
  mkdirSync(siteDir, { mode: 0o700 });
  chmodSync(siteDir, 0o700);
  const keep = Math.max(1, Math.floor(Number(maxSites)) || 200);
  const siteFiles = (host) => { const h = createHash("sha256").update(host).digest("hex"); return ["key", "csr", "pem", "ext"].map((x) => join(siteDir, h + "." + x)); };
  const forget = (files) => { for (const f of files) { try { unlinkSync(f); } catch { /* gone */ } } };
  const fresh = (file, data) => {
    try { writeFileSync(file, data, { flag: "wx", mode: 0o600 }); return; } catch (e) { if (e.code !== "EEXIST") throw e; }
    unlinkSync(file); // a stale file or a link: removed, not followed
    writeFileSync(file, data, { flag: "wx", mode: 0o600 });
  };
  const leaves = new Map(); // host → TLS context, the least recently used first
  const contextFor = (host) => {
    if (!HOST_RE.test(host)) throw new Error("not a host name"); // only checked names get here (belt and braces)
    const hit = leaves.get(host);
    if (hit) { leaves.delete(host); leaves.set(host, hit); return hit; }
    const files = siteFiles(host), [key, csr, crt, ext] = files;
    let ctx;
    try {
      const pem = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } }).privateKey;
      fresh(key, pem);
      fresh(ext, "subjectAltName=DNS:" + host + "\nbasicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nauthorityKeyIdentifier=keyid\nsubjectKeyIdentifier=hash\n");
      // A NAME OVER 64 CHARACTERS (the audit, 2026-11-06): openssl refuses it as
      // the common name, so such a site got a bare 502 (S3 bucket names under
      // "*.amazonaws.com" are often that long). Clients check the subjectAltName
      // above, so a long name's certificate has no common name.
      fresh(csr, openssl(["req", "-new", "-key", key, "-subj", host.length <= 64 ? "/CN=" + host : "/O=Coder secrets proxy"]));
      const cert = openssl(["x509", "-req", "-in", csr, "-CA", caFile, "-CAkey", caKey, "-CAcreateserial", "-days", "365", "-extfile", ext]);
      fresh(crt, cert);
      ctx = tls.createSecureContext({ key: pem, cert });
    } catch (e) { forget(files); throw e; }
    leaves.set(host, ctx);
    while (leaves.size > keep) { const old = leaves.keys().next().value; leaves.delete(old); forget(siteFiles(old)); }
    return ctx;
  };

  // THE OWNER'S SECRETS (owner, 2026-11-06, like Claude Code's): each covers one
  // or more sites ("*.example.com" too), optionally only some paths, and adds one
  // or more headers.
  let rules = []; // [{ kind, hosts, paths, headers: [{ name, value }], config, raws }]
  let network = normNetwork(null);
  // THE WORKER ADDS THE KEYS (2026-11-06, like Claude Code): a keyed request goes
  // to Coder's server with this job's pass; the key's value never comes here.
  let egress = null; // { url, chat, turn, pass }
  // A CHECK BEFORE A KEYED REQUEST GOES ON (the audit, 2026-11-10; Gloopy's turn sets it): any request but a read is
  // asked about first, its body read here. It answers { go: true }, { go: false, text } (refused here) or
  // { hold: id, step, done } (the Worker keeps it, not sent, for the owner's OK; `done` hears whether it did).
  let writeCheck = null;
  // `body`: the request's body, read here already (a checked request); `hold`: { id, step, done } to have the Worker keep it.
  const toEgress = (req, res, host, target, { body = null, hold = null } = {}) => {
    if (!egress) { if (hold) hold.done(false); res.writeHead(502, { "content-type": "text/plain" }); return res.end("Coder's proxy: the key for " + host + " is added by Coder's server, and this job has no pass for it"); }
    const u = new URL(egress.url);
    const fwd = {};
    for (const [k, v] of Object.entries(req.headers)) if (!/^(host|proxy-.*|connection|keep-alive|transfer-encoding|te|trailer|upgrade|content-length)$/i.test(k)) fwd[k] = Array.isArray(v) ? v.join(", ") : String(v);
    const headers = { "content-type": "application/octet-stream", "x-coder-chat": egress.chat, "x-coder-turn": egress.turn, "x-coder-egress": egress.pass, "x-coder-url": "https://" + host + target, "x-coder-method": String(req.method || "GET"), "x-coder-headers": Buffer.from(JSON.stringify(fwd)).toString("base64url"),
      ...(hold ? { "x-coder-hold": hold.id, "x-coder-step": Buffer.from(String(hold.step || "")).toString("base64url") } : {}), ...(body ? { "content-length": String(body.length) } : {}) };
    const lib = u.protocol === "http:" ? http : https;
    const up = lib.request({ host: u.hostname, port: u.port || (u.protocol === "http:" ? 80 : 443), method: "POST", path: u.pathname, headers }, (r) => {
      if (hold) hold.done(r.statusCode === 202 && String(r.headers["x-coder-held"] || "") === hold.id);
      r.on("error", () => res.destroy()); res.writeHead(r.statusCode || 502, r.headers); r.pipe(res);
    });
    up.on("error", (e) => { if (hold) hold.done(false); if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" }); res.end("Coder's proxy could not reach Coder's server for " + host + ": " + String(e.code || e.message)); });
    if (body) up.end(body); else req.pipe(up);
  };
  /** What a request does, by its method: the change it names in a header, for sites that take the method from there, else its own. */
  const methodOf = (req) => { const h = req.headers, x = [h["x-http-method-override"], h["x-http-method"], h["x-method-override"]].map((v) => String(v || "").trim().toUpperCase()).find((v) => /^(POST|PUT|PATCH|DELETE)$/.test(v)); return x || String(req.method || "GET").toUpperCase(); };
  /** Is it one the check looks at: anything but a read, and a read whose address says it deletes (coder-agent.mjs, deps.writes.check)? */
  const isChecked = (req, url) => { const m = methodOf(req); return !["GET", "HEAD", "OPTIONS"].includes(m) || (m === "GET" && !!foreverLook({ request: { method: m, url } })); };
  /** A keyed request checked first (writeCheck): its body read (at most 10 MB), then sent on, held, or refused. */
  const checkedEgress = async (req, res, host, target) => {
    const chunks = []; let size = 0;
    try { for await (const c of req) { size += c.length; if (size > 10 * 1024 * 1024) throw new Error("the request body is over 10 MB"); chunks.push(c); } }
    catch (e) { res.writeHead(413, { "content-type": "text/plain" }); return res.end("Coder's proxy: " + String((e && e.message) || e)); }
    const body = Buffer.concat(chunks);
    let v;
    try { v = await writeCheck({ method: methodOf(req), url: "https://" + host + target, type: String(req.headers["content-type"] || ""), body: new Uint8Array(body.buffer, body.byteOffset, body.length) }); }
    catch (e) { v = { go: false, text: "Not sent: the check could not be made (" + String((e && e.message) || e).slice(0, 200) + ")." }; }
    if (v && v.hold && typeof v.done === "function") return toEgress(req, res, host, target, { body, hold: { id: String(v.hold), step: String(v.step || ""), done: v.done } });
    if (!v || v.go !== true) { res.writeHead(403, { "content-type": "text/plain", "x-coder-refused": "check" }); return res.end(String((v && v.text) || "Not sent.")); }
    return toEgress(req, res, host, target, { body });
  };
  // GITHUB'S API FOR `gh` (owner, 2026-11-07, item 6; like Claude Code's GitHub proxy: requests "from gh under
  // the proxy-injected placeholder go out with your real credentials substituted", "independent of the
  // environment's access level"): api.github.com goes to Coder's server with this job's pass, which adds the
  // owner's GitHub login for the chat's own repositories only. Never a saved key's rule.
  let github = false;
  const githubHere = (h) => github && h === "api.github.com";
  // SOURCE ARCHIVES ONLY OF THE CHAT'S OWN REPOSITORIES (Bash docs pass 9; Claude Code's cloud docs: "A source archive you
  // fetch over a github.com/{owner}/{repo}/archive/ or codeload.github.com URL gets that same 403 when the repository isn't
  // attached, even a public one", the message starting "GitHub access to" and containing "is not enabled for this
  // session"). Every archive github.com gives is a redirect to codeload.github.com, which serves nothing else: that host is
  // opened here and checked; github.com itself stays a plain tunnel.
  let repos = [];
  const archiveHost = (h) => h === "codeload.github.com";
  const archiveRefused = (target) => {
    const m = /^\/([^/?#]+)\/([^/?#]+)/.exec(String(target || ""));
    if (!m) return "";
    const name = (decodeURIComponentSafe(m[1]) + "/" + decodeURIComponentSafe(m[2]).replace(/\.git$/i, "")).toLowerCase();
    return repos.includes(name) ? "" : REPO_NOT_ENABLED;
  };
  // Never a key for package registries or GitHub (Claude Code's docs), whatever a secret lists.
  const ruleFor = (h) => (keyAllowed(h) ? rules.find((r) => r.hosts.some((p) => hostMatches(h, p))) : undefined);
  const allowed = (h) => hostAllowed(h, network, rules.flatMap((r) => r.hosts).filter(keyAllowed));
  // WHAT THE LIST BLOCKED, AND WHEN (tool 4: Claude Code's command results name the host and the reason when the network
  // proxy stops a connection, 2.1.224 and 2.1.251): the last 50, for the result of the command that tried.
  const blocks = [];
  // EACH COMMAND'S OWN HOSTS (Claude Code's allowed_domains: "An approved list opens those hosts for that one command alone,
  // for as long as it runs"): its pass → its list, opened when it starts, closed when it ends.
  const lists = new Map();
  // COMMANDS THAT NEVER GET A SAVED KEY (a Mate's helper's, 2027-01-02): their passes. A request one of these would have a key added to is refused here.
  const keyless = new Set();
  /** What a request's command may also reach: its list, or null. */
  const listOf = (headers) => { const p = passOf(headers); return p && lists.has(p) ? lists.get(p) : null; };
  const blocked = (host, why) => { blocks.push({ host: String(host).replace(/[^a-z0-9.:-]/gi, "").slice(0, 253), why, at: Date.now() }); if (blocks.length > 50) blocks.shift(); };
  // CONNECTIONS TO ALLOWED SITES THAT FAILED (Bash docs pass 9; Claude Code's agent proxy: its last 20, each with when, the
  // kind, what happened and "host:port"; failedNote). `failCount` counts them all, so a command knows how many were its own.
  const fails = [];
  let failCount = 0;
  const failed = (host, port, detail) => {
    failCount++;
    fails.push({ ts: new Date().toISOString(), kind: "connect_unreachable", detail: String(detail).slice(0, 200), host: String(host).replace(/[^a-z0-9.:\[\]-]/gi, "").slice(0, 253) + ":" + port });
    if (fails.length > 20) fails.shift();
  };
  const cantReach = (e) => "the gate could not connect to it (" + String((e && (e.code || e.message)) || "error").replace(/[^\w .:-]/g, "").slice(0, 60) + ")";
  // THE TLS SIDE: requests for a secret's site, with its key added the way its type says.
  const inner = http.createServer(async (req, res) => {
    const host = req.socket.coderHost;
    if (req.socket.coderKeyless === true && (githubHere(host) || ruleFor(host))) { const b = KEY_NOT_HELPERS(host); res.writeHead(403, { "content-type": "text/plain", "content-length": Buffer.byteLength(b) }); return res.end(b); }
    // ONLY A PATH, NEVER A FULL ADDRESS (the audit, 2026-11-06): inside this
    // site's tunnel, "GET http://other.example/ HTTP/1.1" was sent on to this
    // site with its key, and many front ends (nginx, Go's servers; RFC 9112,
    // 3.2.2) hand such a request, key and all, to "other.example".
    const target = String(req.url || "");
    if (!target.startsWith("/")) { res.writeHead(400, { "content-type": "text/plain" }); return res.end("Coder's proxy: only a path (starting with /) may be sent to " + host + ", not a full address"); }
    if (githubHere(host)) return toEgress(req, res, host, target);
    if (archiveHost(host)) { const why = archiveRefused(target); if (why) { const b = JSON.stringify({ message: why, documentation_url: REPO_DOCS }); res.writeHead(403, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(b) }); return res.end(b); } }
    const rule = ruleFor(host);
    const pathOk = rule && (!rule.paths.length || (plainPath(target) && rule.paths.some((p) => target.startsWith(p))));
    // A path outside the secret's prefixes, or one with a "." or ".." part
    // (plainPath), gets no key, and when the site is reachable only because of
    // that secret, it is not reachable at all.
    if (!pathOk && !hostAllowed(host, network, [])) { blocked(host, "a path outside its saved key's paths"); res.writeHead(403, { "content-type": "text/plain", "x-coder-blocked": host }); return res.end(BLOCKED(host + " (outside the secret's paths)")); }
    const s = pathOk ? rule : null;
    if (s && s.egress) return writeCheck && isChecked(req, "https://" + host + target) ? checkedEgress(req, res, host, target) : toEgress(req, res, host, target);
    const headers = { ...req.headers, host };
    for (const k of Object.keys(headers)) if (/^proxy-/i.test(k)) delete headers[k];
    const set = (name, value) => { for (const k of Object.keys(headers)) if (k.toLowerCase() === name.toLowerCase()) delete headers[k]; headers[name] = value; };
    let body = null; // set when the body is read here (aws, body)
    if (s) {
      try {
        if (s.kind === "headers") for (const h of s.headers) set(h.name, h.value);
        else if (s.kind === "oauth" || s.kind === "gcp") { const tok = await bearerFor(s.kind, s.config, upstream.fetchFn ? { fetchFn: upstream.fetchFn } : {}); s.live = tok; set("Authorization", "Bearer " + tok); }
        else {
          const chunks = []; let size = 0;
          for await (const c of req) { size += c.length; if (size > 10 * 1024 * 1024) throw new Error("the request body is over 10 MB"); chunks.push(c); }
          body = Buffer.concat(chunks);
          if (s.kind === "body" && (body.length || !["GET", "HEAD", "OPTIONS", "DELETE"].includes(String(req.method).toUpperCase()))) { const nb = withBodyParam(headers["content-type"], body, s.config.param, s.config.value); if (nb) { body = nb; if (!headers["content-type"]) headers["content-type"] = "application/x-www-form-urlencoded"; } }
          if (s.kind === "aws") for (const [k, v] of Object.entries(sigv4({ method: req.method, host, path: target, headers, body }, s.config))) set(k, v);
          delete headers["transfer-encoding"]; headers["content-length"] = String(body.length);
        }
      } catch (e) { if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" }); return res.end("Coder's proxy could not add the secret for " + host + ": " + String((e && e.message) || e).slice(0, 200)); }
    }
    let up;
    try {
    up = (upstream.request || https.request)({ host: upstream.host || host, port: upstream.port || 443, servername: host, method: req.method, path: target, headers, ...(!upstream.host ? { lookup: publicLookup } : {}), ...(upstream.ca ? { ca: upstream.ca } : {}) }, (r) => {
      // A website that copies the key into its answer's headers does not hand it back (the audit, 2026-11-06).
      const back = { ...r.headers };
      if (s) { const keys = [...s.headers.map((h) => h.value), ...s.raws, s.live].filter((x) => x && x.length >= 8); for (const [k, v] of Object.entries(back)) { const one = Array.isArray(v) ? v.join(", ") : String(v); if (keys.some((x) => one.includes(x))) delete back[k]; } }
      r.on("error", () => res.destroy());
      res.writeHead(r.statusCode || 502, back);
      r.pipe(res);
    });
    } catch (e) { if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" }); return res.end("Coder's proxy could not send that request (" + String(e.code || "bad request") + ")"); }
    up.on("error", (e) => { if (!res.headersSent) { failed(host, 443, cantReach(e)); res.writeHead(502, { "content-type": "text/plain" }); } res.end("Coder's proxy could not reach " + host + ": " + String(e.code || e.message)); });
    if (body) up.end(body); else req.pipe(up);
  });

  const server = http.createServer((req, res) => {
    // THE GATE'S STATUS PAGE (Bash docs pass 9; Claude Code's "$HTTPS_PROXY/__agentproxy/status", named in its note): what the
    // gate is, its certificates and its recent failures and blocks. No secret, rule or list is on it.
    if (req.method === "GET" && /^\/__agentproxy\/status\/?(?:\?.*)?$/.test(String(req.url || ""))) {
      const page = JSON.stringify({ enabled: true, port: server.address().port, caBundlePath: bundleFile, noProxy: "localhost,127.0.0.1,::1", javaTrustStorePath: javaStore || null, javaTrustStoreType: javaStore ? "JKS" : null,
        recentRelayFailures: fails.map(({ ts, kind, detail, host }) => ({ ts, kind, detail, host })), recentBlocks: blocks.map((b) => ({ ts: new Date(b.at).toISOString(), host: b.host, why: b.why })) }, null, 2) + "\n";
      res.writeHead(200, { "content-type": "application/json", "content-length": Buffer.byteLength(page) });
      return res.end(page);
    }
    // PLAIN http:// THROUGH THE PROXY: passed on as it is, never with a secret.
    let u; try { u = new URL(req.url); } catch { res.writeHead(400); return res.end("bad request"); }
    if (u.protocol !== "http:") { res.writeHead(400); return res.end("bad request"); }
    // The same host rule as CONNECT, before the list (the audit, 2026-11-06): the
    // URL reader lets "a_b.example.com", "x..example.com" and port 0 through.
    const host = proxyHost(u.hostname), port = u.port ? Number(u.port) : 80;
    if (!host || !(port >= 1 && port <= 65535)) { res.writeHead(400); return res.end("bad request"); }
    if (hostDenied(host, network)) { blocked(host, "on the blocked sites list"); res.writeHead(403, { "content-type": "text/plain", "x-coder-blocked": host, "x-deny-reason": "host_not_allowed" }); return res.end(DENIED(host)); }
    const own = listOf(req.headers);
    if (!allowed(host) && !(own && listCovers(own, host, port))) { blocked(host, own ? "not in this command's allowed_domains" : network.mode === "none" ? "network access is None" : "not on the network list"); res.writeHead(403, { "content-type": "text/plain", "x-coder-blocked": host, "x-deny-reason": "host_not_allowed" }); return res.end(own ? UNLISTED(host) : BLOCKED(host)); }
    const headers = { ...req.headers }; for (const k of Object.keys(headers)) if (/^proxy-/i.test(k)) delete headers[k];
    let up;
    if (isIP(host.replace(/^\[|\]$/g, "")) && privateAddress(host)) { const b = LOCAL_REFUSED(); res.writeHead(403, { "x-deny-reason": LOCAL_DENY_REASON, "content-length": Buffer.byteLength(b), "content-type": "text/plain" }); return res.end(b); }
    try { up = http.request({ host, port, method: req.method, path: u.pathname + u.search, headers, lookup: publicLookup }, (r) => { res.writeHead(r.statusCode || 502, r.headers); r.pipe(res); }); }
    catch { res.writeHead(400); return res.end("bad request"); }
    up.on("error", (e) => { if (e && e.code === "EPRIVATE") { const b = LOCAL_REFUSED(); if (!res.headersSent) res.writeHead(403, { "x-deny-reason": LOCAL_DENY_REASON, "content-length": Buffer.byteLength(b), "content-type": "text/plain" }); return res.end(b); } if (!res.headersSent) { failed(host, port, cantReach(e)); res.writeHead(502); } res.end(); });
    req.pipe(up);
  });
  server.on("connect", (req, sock, head) => {
    // First of all: a socket error is never left uncaught (live test, 2026-11-06:
    // a blocked site's connection reset crashed the whole service).
    sock.on("error", () => {});
    // The target is checked before anything else (the audit, 2026-11-06): a bad
    // port must never take the service down, and a host that is not a plain name
    // ("../../x.example.com", "a/b.example.com") never reaches the network list,
    // the secrets or a file name.
    const t = connectTarget(req.url);
    if (!t) { sock.end("HTTP/1.1 400 Bad Request\r\n\r\n"); return; }
    const { host, port } = t;
    if (hostDenied(host, network)) { blocked(host, "on the blocked sites list"); const b = DENIED(host); sock.end("HTTP/1.1 403 Forbidden\r\nX-Coder-Blocked: " + host.replace(/[^a-z0-9.:-]/g, "") + "\r\nX-Deny-Reason: host_not_allowed\r\nContent-Length: " + Buffer.byteLength(b) + "\r\n\r\n" + b); return; }
    const own = listOf(req.headers);
    if (!allowed(host) && !githubHere(host) && !(own && listCovers(own, host, port))) { blocked(host, own ? "not in this command's allowed_domains" : network.mode === "none" ? "network access is None" : "not on the network list"); const b = own ? UNLISTED(host) : BLOCKED(host); sock.end("HTTP/1.1 403 Forbidden\r\nX-Coder-Blocked: " + host.replace(/[^a-z0-9.:-]/g, "") + "\r\nX-Deny-Reason: host_not_allowed\r\nContent-Length: " + Buffer.byteLength(b) + "\r\n\r\n" + b); return; }
    sock.on("error", () => {});
    if (port === 443 && (ruleFor(host) || githubHere(host) || archiveHost(host))) {
      let ctx; try { ctx = contextFor(host); } catch { sock.end("HTTP/1.1 502 Bad Gateway\r\n\r\n"); return; }
      sock.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head && head.length) sock.unshift(head);
      const t = new tls.TLSSocket(sock, { isServer: true, secureContext: ctx, ALPNProtocols: ["http/1.1"] });
      t.coderHost = host; t.coderKeyless = keyless.has(passOf(req.headers));
      t.on("error", () => {});
      inner.emit("connection", t);
      return;
    }
    // ANY OTHER HOST: a plain tunnel; nothing is read or added.
    let out;
    const refuse = () => { const b = LOCAL_REFUSED(); try { sock.end("HTTP/1.1 403 Forbidden\r\nX-Deny-Reason: " + LOCAL_DENY_REASON + "\r\nContent-Length: " + Buffer.byteLength(b) + "\r\nContent-Type: text/plain\r\n\r\n" + b); } catch { /* gone */ } };
    if (isIP(host.replace(/^\[|\]$/g, "")) && privateAddress(host)) return refuse(localKind(host) || "private");
    let open = false;
    try { out = net.connect({ port, host, lookup: publicLookup }, () => { open = true; sock.write("HTTP/1.1 200 Connection Established\r\n\r\n"); if (head && head.length) out.write(head); out.pipe(sock); sock.pipe(out); });
    } catch { sock.end("HTTP/1.1 502 Bad Gateway\r\n\r\n"); return; }
    out.on("error", (e) => {
      if (e && e.code === "EPRIVATE") return refuse(e.kind);
      // (Before the tunnel opened: the site could not be reached. A tunnel that breaks later just closes.)
      if (!open) failed(host, port, cantReach(e));
      try { if (!open) sock.end("HTTP/1.1 502 Bad Gateway\r\n\r\n"); else sock.destroy(); } catch { /* gone */ }
    });
  });
  // Nothing a command sends may crash the service (the audit, 2026-11-06).
  for (const s of [server, inner]) { s.on("clientError", (_e, so) => { try { so.destroy(); } catch { /* gone */ } }); s.on("error", () => {}); }
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  server.unref(); // never what keeps the service (or a test) running
  const port = server.address().port;
  return {
    port, caFile, bundleFile, siteDir,
    /** The hosts the list blocked since `at` (ms), each once, with why. */
    blockedSince: (at) => { const seen = new Map(); for (const b of blocks) if (b.at >= at && !seen.has(b.host)) seen.set(b.host, b.why); return [...seen].map(([host, why]) => ({ host, why })); },
    /** How many connections to allowed sites have failed so far (a command takes it when it starts). */
    failCount: () => failCount,
    /** Claude Code's note on the connections that failed since `count0` (failedNote), or "". */
    failedSince: (count0) => failedNote(fails, failCount - (Math.floor(Number(count0)) || 0), "http://127.0.0.1:" + port + "/__agentproxy/status"),
    /**
     * The owner's secrets for this job: [{ hosts, paths, headers: [{ name, value }], raws }]
     * (header values already have their prefix), or the older [{ host, header, value, raw }].
     */
    setSecrets(list) {
      const next = [];
      for (const s of Array.isArray(list) ? list : []) {
        if (!s || typeof s !== "object") continue;
        const hosts = (Array.isArray(s.hosts) ? s.hosts : [s.host]).map(okPattern).filter(Boolean);
        const kind = SECRET_KINDS.includes(s.kind) ? s.kind : "headers";
        // Where a key applies, without its value: the Worker adds it (2026-11-06).
        if (s.egress === true) { const paths = (Array.isArray(s.paths) ? s.paths : []).filter((x) => PATH_RE.test(String(x))); if (hosts.length) next.push({ kind, hosts, paths, headers: [], config: null, raws: [], egress: true }); continue; }
        const headers = kind !== "headers" ? [] : (Array.isArray(s.headers) ? s.headers : [{ name: s.header || "Authorization", value: s.value }])
          .filter((h) => h && HEADER_RE.test(String(h.name || "")) && typeof h.value === "string" && /^[\x20-\x7e]+$/.test(h.value)).map((h) => ({ name: String(h.name), value: h.value }));
        const config = kind === "headers" ? null : normConfig(kind, s.config);
        if (!hosts.length || (kind === "headers" ? !headers.length : !config)) continue;
        const paths = (Array.isArray(s.paths) ? s.paths : []).filter((x) => PATH_RE.test(String(x)));
        const raws = (Array.isArray(s.raws) ? s.raws : [s.raw]).filter((x) => typeof x === "string" && x.length >= 8);
        next.push({ kind, hosts, paths, headers, config, raws });
      }
      rules = next.slice(0, 20);
    },
    hosts: () => [...new Set(rules.flatMap((r) => r.hosts))],
    /** This job's pass to Coder's server, which adds the keys: { url, chat, turn, pass } (or null). */
    setEgress(e) { egress = e && typeof e.url === "string" && /^https?:\/\//.test(e.url) && typeof e.pass === "string" && e.pass ? { url: e.url, chat: String(e.chat || ""), turn: String(e.turn ?? ""), pass: e.pass } : null; },
    /** `gh` for this job's chat (its own repositories), through Coder's server: on or off. */
    setGithub(on) { github = on === true; },
    /** The chat's own repositories ("owner/name"), whose source archives may be fetched. */
    setRepos(list) { repos = (Array.isArray(list) ? list : []).filter((x) => typeof x === "string" && /^[^/\s]+\/[^/\s]+$/.test(x)).map((x) => x.toLowerCase().replace(/\.git$/, "")).slice(0, 50); },
    /** The check before a keyed request other than a read goes on (Gloopy's turn: the audit, 2026-11-10), or null for none. */
    setWriteCheck(fn) { writeCheck = typeof fn === "function" ? fn : null; },
    /** The chat's environment's network setting: { mode: full | limited | none, hosts }. */
    setNetwork(n) { network = normNetwork(n); },
    /** A command's own hosts, for as long as it runs (its pass: 32 hex characters). */
    openFor(pass, hosts) { if (/^[0-9a-f]{32}$/.test(String(pass)) && Array.isArray(hosts)) lists.set(String(pass), hosts.slice(0, 100).map(String)); },
    closeFor(pass) { lists.delete(String(pass)); keyless.delete(String(pass)); },
    /** A command that never gets a saved key, for as long as it runs. */
    noKeysFor(pass) { if (/^[0-9a-f]{32}$/.test(String(pass))) keyless.add(String(pass)); },
    /** How many commands have a list open (for the tests). */
    openLists: () => lists.size,
    /** What the AI's commands get, so their HTTPS goes through here and trusts it (`pass`: a command's own, in its proxy address). */
    env(pass = "") {
      const own = /^[0-9a-f]{32}$/.test(String(pass)) ? String(pass) : "";
      const p = "http://" + (own ? "cmd:" + own + "@" : "") + "127.0.0.1:" + port;
      const none = "localhost,127.0.0.1,::1";
      return { HTTPS_PROXY: p, https_proxy: p, HTTP_PROXY: p, http_proxy: p, NO_PROXY: none, no_proxy: none, NODE_USE_ENV_PROXY: "1",
        NODE_EXTRA_CA_CERTS: caFile, SSL_CERT_FILE: bundleFile, CURL_CA_BUNDLE: bundleFile, REQUESTS_CA_BUNDLE: bundleFile, GIT_SSL_CAINFO: bundleFile,
        // EACH TOOL'S OWN PROXY AND CERTIFICATE SETTINGS (Bash docs pass 9: those Claude Code's cloud machine gives its
        // commands, seen 2026-11-11; Java ignores the general ones, so Maven and Gradle fetched nothing behind the wall).
        ...toolProxyEnv(p, port, none, own, bundleFile, javaStore),
      };
    },
    close: () => new Promise((ok) => server.close(() => ok())),
  };
}
