// CREDENTIAL MASKING FOR THE SANDBOX (2026-12-07, the owner's word: "build Claude Code's sandbox credential masking, matching
// it as exactly as possible"; this reverses the 2026-12-05 "not here"). The reference is Claude Code's sandboxing.md, "Mask
// credentials", and settings-reference.md, `sandbox.credentials.*` and `sandbox.network.tlsTerminate`, read as raw text that
// day. In its words:
//   - "When you mask a credential, Claude Code shows sandboxed commands a per-session placeholder called the sentinel, and the
//     sandbox proxy substitutes the real value on outbound requests to hosts you allow."
//   - "TLS termination: the proxy substitutes the real value inside request contents, so it has to see them ... Without it,
//     masking fails without exposing anything: the command still sees only the sentinel, but the sentinel reaches the server
//     unchanged."
//   - "The proxy injects only on connections the domain allowlist admits"; with `injectHosts` only on those hosts, else "on
//     requests to every host in network.allowedDomains". `injectHosts` match "the connection's bare destination address,
//     ignoring ports".
//   - Environment variables: the whole value, or `extract` (group 1 of each match), or `decode: "jwt"` (a "structurally valid
//     fake token"), `maskClaims`; `onExtractNoMatch` warn / deny / error.
//   - Files: "Linux and WSL2: sandboxed commands read a sentinel copy of the file"; "macOS: sandboxed commands can't read the
//     file at all"; "falls back to deny for a mask entry it can't mask safely: a directory path, a glob pattern, a file larger
//     than 8 MiB, or a file that isn't UTF-8 text".
//   - AWS: "The proxy detects a SigV4 request by the access key's sentinel" and re-signs it with the real pair; the
//     conventional AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY / AWS_SESSION_TOKEN are linked "automatically when you mask their
//     whole values", other names with `awsPairs`; streaming uploads, presigned URLs and SigV4A "the proxy fails ... rather than
//     forward a broken signature", unless `sigv4` says "passthrough".
//   - `allowPlaintextInject`: "Allow mask substitution on plain HTTP requests as well as TLS-terminated HTTPS".
// Never written anywhere, never logged: a real value. On disk there are only the sentinel copies of masked files and the
// proxy's public certificate, in ~/.coder/sandbox-mask/<session> (a folder only this user can open), removed at close().
import { createHmac, createHash, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync, renameSync, rmSync, readFileSync, statSync, realpathSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { rootCertificates } from "node:tls";

export const MAX_MASK_FILE = 8 * 1024 * 1024;
/** How much of a request body the proxy reads to substitute in it; a bigger body goes as it was sent. */
export const MAX_BODY = 8 * 1024 * 1024;
const AWS_TRIO = ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"];
const hasWild = (p) => /[*?[]/.test(String(p || ""));

// ── JWTs ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const b64u = (b) => Buffer.from(b).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const unb64u = (s) => Buffer.from(String(s).replace(/-/g, "+").replace(/_/g, "/"), "base64");
const isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
/** A JWT that "verifies": three base64url parts, a JSON header with an `alg`, a JSON object payload, a signature. */
export function jwtParts(s) {
  const m = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(String(s || ""));
  if (!m) return null;
  try {
    const header = JSON.parse(unb64u(m[1]).toString("utf8")), payload = JSON.parse(unb64u(m[2]).toString("utf8"));
    if (!isObj(header) || typeof header.alg !== "string" || !isObj(payload)) return null;
    return { header, payload, rawHeader: m[1], sigLen: m[3].length };
  } catch { return null; }
}
/**
 * A FAKE TOKEN for a real one: the same header, a payload with the same claim names, a random signature. With `claims`
 * ("maskClaims"), only those top-level claims are replaced, the rest stay readable; without, every text claim is replaced
 * (numbers and true/false, such as `exp`, are kept so code that reads them keeps working). → the fake, or "" when
 * `claims` names none of the token's claims.
 */
export function fakeJwt(real, { claims = null, word }) {
  const p = jwtParts(real);
  if (!p) return "";
  const out = {};
  let hit = false;
  for (const [k, v] of Object.entries(p.payload)) {
    const masked = claims ? claims.includes(k) : typeof v === "string" || isObj(v) || Array.isArray(v);
    if (masked) hit = true;
    out[k] = masked ? word(k) : v;
  }
  if (claims && !hit) return "";
  return p.rawHeader + "." + b64u(JSON.stringify(out)) + "." + b64u(randomBytes(Math.max(16, Math.floor(p.sigLen * 3 / 4))));
}
const JWT_RX = /eyJ[A-Za-z0-9_-]{4,}\.eyJ[A-Za-z0-9_-]{2,}\.[A-Za-z0-9_-]{8,}/g;

// ── Substitution in bytes ────────────────────────────────────────────────────────────────────────────────────────────────
export function bufReplace(buf, from, to) {
  if (!from.length) return buf;
  let i = buf.indexOf(from);
  if (i < 0) return buf;
  const parts = [];
  let at = 0;
  while (i >= 0) { parts.push(buf.subarray(at, i), to); at = i + from.length; i = buf.indexOf(from, at); }
  parts.push(buf.subarray(at));
  return Buffer.concat(parts);
}

// ── SigV4 ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const hmac = (k, s) => createHmac("sha256", k).update(s).digest();
const sha = (b) => createHash("sha256").update(b).digest("hex");
const rfc3986 = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
/**
 * A SigV4 SIGNATURE (AWS's "Create a signed AWS API request"). `target` is the request's origin-form path and query as sent;
 * `headers` [[name, value]]; `signed` the SignedHeaders list; `scope` "date/region/service/aws4_request". The path is
 * "URI-encoded twice (except for Amazon S3 which only gets URI-encoded once)": what is on the wire is encoded once already.
 */
export function sigv4Signature({ method, target, headers, signed, payloadHash, amzDate, scope, secret }) {
  const q = target.indexOf("?"), path = (q < 0 ? target : target.slice(0, q)) || "/", query = q < 0 ? "" : target.slice(q + 1);
  const service = scope.split("/")[2];
  const uri = service === "s3" ? path : path.split("/").map((seg) => rfc3986(seg)).join("/");
  const pairs = query ? query.split("&").filter(Boolean).map((kv) => { const i = kv.indexOf("="); return i < 0 ? [rfc3986(dec(kv)), ""] : [rfc3986(dec(kv.slice(0, i))), rfc3986(dec(kv.slice(i + 1)))]; }) : [];
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  const byName = new Map();
  for (const [n, v] of headers) { const k = n.toLowerCase(); byName.set(k, [...(byName.get(k) || []), String(v).trim().replace(/\s+/g, " ")]); }
  const names = signed.split(";").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const canon = [method, uri, pairs.map((p) => p.join("=")).join("&"), names.map((n) => n + ":" + (byName.get(n) || []).join(",") + "\n").join(""), names.join(";"), payloadHash].join("\n");
  const sts = ["AWS4-HMAC-SHA256", amzDate, scope, sha(canon)].join("\n");
  const [date, region, svc] = scope.split("/");
  const key = hmac(hmac(hmac(hmac("AWS4" + secret, date), region), svc), "aws4_request");
  return createHmac("sha256", key).update(sts).digest("hex");
}

// ── HTTP/1.1 request framing ─────────────────────────────────────────────────────────────────────────────────────────────
/** A chunked body read from `buf` at `at`: → { body, end } when whole, null when more is needed, false when it is malformed. */
function chunked(buf, at) {
  const parts = [];
  let i = at;
  for (;;) {
    const nl = buf.indexOf("\r\n", i);
    if (nl < 0) return null;
    const size = parseInt(buf.subarray(i, nl).toString("latin1").split(";")[0].trim(), 16);
    if (!Number.isFinite(size) || size < 0) return false;
    if (size === 0) { const t = buf.indexOf("\r\n\r\n", nl); if (buf.subarray(nl, nl + 4).toString("latin1") === "\r\n\r\n") return { body: Buffer.concat(parts), end: nl + 4 }; return t < 0 ? null : { body: Buffer.concat(parts), end: t + 4 }; }
    if (buf.length < nl + 2 + size + 2) return null;
    parts.push(buf.subarray(nl + 2, nl + 2 + size));
    i = nl + 2 + size + 2;
  }
}
const REQ_LINE = /^([A-Z]+) (\S+) HTTP\/1\.[01]$/;

/**
 * READS REQUESTS from `from` (the client's side), hands each one, whole, to `onRequest({ method, target, headers, body })`,
 * and writes what it returns (a Buffer, or { refuse }) to `to`. A body over MAX_BODY, an upgrade, or bytes that are not
 * HTTP/1.1 switch the rest of the connection to a plain pipe: nothing is substituted in them, so a sentinel goes as it is.
 */
export function pumpRequests(from, to, onRequest, { refuse, maxBody = MAX_BODY, initial = null } = {}) {
  let buf = initial ? Buffer.from(initial) : Buffer.alloc(0), raw = false, busy = false, again = false;
  const goRaw = () => { raw = true; from.removeListener("data", onData); if (buf.length) to.write(buf); buf = Buffer.alloc(0); from.pipe(to); };
  const step = async () => {
    if (raw) return;
    if (busy) { again = true; return; }
    busy = true; again = false;
    try {
      while (!raw && buf.length) {
        const end = buf.indexOf("\r\n\r\n");
        if (end < 0) { if (buf.length > 65536) goRaw(); break; }
        const lines = buf.subarray(0, end).toString("latin1").split("\r\n");
        const m = REQ_LINE.exec(lines[0]);
        if (!m) { goRaw(); break; }
        let headers = lines.slice(1).map((l) => { const i = l.indexOf(":"); return i < 0 ? [l, ""] : [l.slice(0, i), l.slice(i + 1).trim()]; });
        const get = (n) => { const h = headers.find(([k]) => k.toLowerCase() === n); return h ? h[1] : undefined; };
        // ("Expect: 100-continue": the proxy needs the body before it sends anything on, so it answers the client itself.)
        if (/100-continue/i.test(get("expect") || "")) { headers = headers.filter(([k]) => k.toLowerCase() !== "expect"); try { from.write("HTTP/1.1 100 Continue\r\n\r\n"); } catch { /* gone */ } buf = Buffer.concat([buf.subarray(0, end), Buffer.from("\r\n\r\n"), buf.subarray(end + 4)]); }
        const te = (get("transfer-encoding") || "").toLowerCase(), cl = get("content-length");
        let body = Buffer.alloc(0), used = end + 4;
        if (te.includes("chunked")) {
          const c = chunked(buf, end + 4);
          if (c === false) { goRaw(); break; }
          if (c === null) { if (buf.length > maxBody) goRaw(); break; }
          body = c.body; used = c.end;
          headers = headers.filter(([k]) => k.toLowerCase() !== "transfer-encoding");
        } else if (cl !== undefined) {
          const n = Number(cl);
          if (!Number.isFinite(n) || n < 0 || n > maxBody) { goRaw(); break; }
          if (buf.length < end + 4 + n) break;
          body = buf.subarray(end + 4, end + 4 + n);
          used = end + 4 + n;
        }
        const upgrade = !!get("upgrade") || m[1] === "CONNECT";
        buf = buf.subarray(used);
        const out = await onRequest({ method: m[1], target: m[2], headers, body: Buffer.from(body) });
        if (out && out.refuse) { if (refuse) refuse(out.refuse); raw = true; from.removeListener("data", onData); return; }
        to.write(out);
        if (upgrade) { goRaw(); break; }
      }
    } finally { busy = false; }
    if (again && !raw) step();
  };
  const onData = (d) => { buf = Buffer.concat([buf, d]); step(); };
  from.on("data", onData);
  if (buf.length) step();
  from.on("end", () => { if (!raw) { try { to.end(); } catch { /* gone */ } } });
}

/** A request put back together, with a Content-Length for the body it now has. */
export function requestBytes({ method, target, headers, body }) {
  const hs = headers.filter(([k]) => !/^(content-length|transfer-encoding)$/i.test(k));
  const hasBody = body.length || headers.some(([k]) => /^(content-length|transfer-encoding)$/i.test(k));
  if (hasBody) hs.push(["Content-Length", String(body.length)]);
  return Buffer.concat([Buffer.from(method + " " + target + " HTTP/1.1\r\n" + hs.map(([k, v]) => k + ": " + v).join("\r\n") + "\r\n\r\n", "latin1"), body]);
}

/**
 * ONE REQUEST, REWRITTEN for `host` (the connection's bare destination): every sentinel whose entry may reach this host is
 * swapped for the real value (in the request line, the headers, a Basic login, and the body), and a SigV4 request signed
 * with a masked pair's sentinel is re-signed (or failed, or passed through, per `sigv4`). `view`: { subs: [{ fake, real,
 * hosts }], aws: [...], sigv4, listed(host, port) }. → { method, target, headers, body } or { refuse }.
 */
export function rewriteRequest(req, { host, port, view }) {
  const h = String(host || "").toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  const reaches = (hosts) => view.listed(h, port) && (!hosts || hosts.some((x) => String(x).toLowerCase() === h));
  const subs = (view.subs || []).filter((s) => reaches(s.hosts));
  const swap = (s) => { let o = s; for (const x of subs) if (o.includes(x.fake)) o = o.split(x.fake).join(x.real); return o; };
  let { method, target, headers, body } = req;
  if (subs.length) {
    target = swap(target);
    headers = headers.map(([k, v]) => {
      const basic = /^authorization$/i.test(k) && /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(v);
      if (basic) { const d = Buffer.from(basic[1], "base64").toString("utf8"), s = swap(d); if (s !== d) return [k, "Basic " + Buffer.from(s, "utf8").toString("base64")]; }
      return [k, swap(v)];
    });
    for (const x of subs) body = bufReplace(body, Buffer.from(x.fake), Buffer.from(x.real));
  }
  // AWS: the access key's sentinel marks a request signed with a masked pair.
  for (const pair of view.aws || []) {
    const auth = headers.find(([k]) => /^authorization$/i.test(k));
    const a = auth ? auth[1] : "";
    const qs = target.includes("?") ? target.slice(target.indexOf("?") + 1) : "";
    const inQuery = new RegExp("(^|&)X-Amz-Credential=" + pair.akidFake + "(%2F|/)", "i").test(qs);
    const sigv4a = a.startsWith("AWS4-ECDSA-P256-SHA256") && a.includes("Credential=" + pair.akidFake + "/") || (inQuery && /(^|&)X-Amz-Algorithm=AWS4-ECDSA-P256-SHA256/i.test(qs));
    const form = sigv4a ? "sigv4a" : inQuery ? "presigned" : null;
    const mine = a.startsWith("AWS4-HMAC-SHA256") && a.includes("Credential=" + pair.akidFake + "/");
    if (!form && !mine) continue;
    const hash = headers.find(([k]) => /^x-amz-content-sha256$/i.test(k));
    const kind = form || (hash && /^STREAMING-/i.test(hash[1]) ? "streaming" : null);
    if (kind) {
      if ((view.sigv4 || {})[kind] === "passthrough") return { method, target, headers, body };
      return { refuse: "The sandbox proxy refused this AWS request: it is a " + (kind === "streaming" ? "streaming upload" : kind === "presigned" ? "presigned URL" : "SigV4A request") + " signed with a masked credential's placeholder, which the proxy can't re-sign. Set sandbox.credentials.sigv4." + kind + " to \"passthrough\" to forward it as it is." };
    }
    if (!reaches(pair.hosts)) continue; // (not a host the real pair may reach: the sentinel goes as it is, and AWS refuses it)
    const m = /Credential=([^/,\s]+)\/([^,\s]+),\s*SignedHeaders=([^,\s]+),\s*Signature=[0-9a-f]+/i.exec(a);
    const date = headers.find(([k]) => /^x-amz-date$/i.test(k));
    if (!m || !date) return { refuse: "The sandbox proxy refused this AWS request: it is signed with a masked credential's placeholder but has no X-Amz-Date header, so the proxy can't re-sign it." };
    if (pair.tokenReal !== undefined) headers = headers.map(([k, v]) => (/^x-amz-security-token$/i.test(k) && v === pair.tokenFake ? [k, pair.tokenReal] : [k, v]));
    let payloadHash = hash ? hash[1] : sha(body);
    if (hash && /^[0-9a-f]{64}$/i.test(hash[1]) && hash[1].toLowerCase() !== sha(body)) { payloadHash = sha(body); headers = headers.map(([k, v]) => (/^x-amz-content-sha256$/i.test(k) ? [k, payloadHash] : [k, v])); }
    // (The Content-Length the request will carry is the one that is signed.)
    const withLen = headers.some(([k]) => /^(content-length|transfer-encoding)$/i.test(k)) || body.length ? [...headers.filter(([k]) => !/^(content-length|transfer-encoding)$/i.test(k)), ["Content-Length", String(body.length)]] : headers;
    const sig = sigv4Signature({ method, target, headers: withLen, signed: m[3], payloadHash, amzDate: date[1], scope: m[2], secret: pair.secretReal });
    headers = withLen.map(([k, v]) => (/^authorization$/i.test(k) ? [k, "AWS4-HMAC-SHA256 Credential=" + pair.akidReal + "/" + m[2] + ", SignedHeaders=" + m[3] + ", Signature=" + sig] : [k, v]));
  }
  return { method, target, headers, body };
}

// ── The session's masks ──────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * THE MASKS OF ONE SESSION (one sandbox engine). `dataDir`: Coder's own data folder (~/.coder); this session's files go in
 * dataDir/sandbox-mask/<random>.
 *   prepare(cfg, env) → { set: {NAME: sentinel}, unset: [NAME], binds: [{ copy, path }], deny: [path], refuse: "", notes: [] }
 *   view(cfg, listed) → what the proxy needs: { subs, aws, sigv4, plaintext }
 *   caFiles(certPem) → { ca, bundle }: the proxy's certificate alone, and with the usual public authorities, for the
 *                      sandboxed command to trust (NODE_EXTRA_CA_CERTS; SSL_CERT_FILE and the like replace the list).
 *   close()
 */
export function makeMasker({ dataDir, platform = process.platform, read = (f) => readFileSync(f), stat = (f) => statSync(f), realpath = (f) => realpathSync(f) } = {}) {
  const seed = randomBytes(32);
  const dir = join(dataDir, "sandbox-mask", process.pid + "-" + randomBytes(4).toString("hex"));
  const word = (id, n = 40) => createHmac("sha256", seed).update(id).digest("hex").slice(0, n);
  const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const sentinel = (id, role, real = "") => {
    if (role === "akid") { const h = createHmac("sha256", seed).update(id).digest(); return (/^(AKIA|ASIA)/.test(real) ? real.slice(0, 4) : "AKIA") + [...h.subarray(0, 16)].map((b) => B32[b & 31]).join(""); }
    if (role === "secret") return createHmac("sha256", seed).update(id).digest("base64").replace(/[^A-Za-z0-9]/g, "x").slice(0, 40);
    return "sbxmask_" + word(id);
  };
  let subs = new Map(); // (entry key → [{ fake, real }])
  let aws = [];
  const ensureDir = () => { mkdirSync(dir, { recursive: true, mode: 0o700 }); try { chmodSync(join(dataDir, "sandbox-mask"), 0o700); chmodSync(dir, 0o700); } catch { /* best effort */ } };

  /** Which masked variables form AWS credentials: awsPairs, else the conventional trio when whole-masked. */
  const pairsOf = (cfg) => {
    const whole = new Map(cfg.maskEnv.filter((e) => !e.extract && !e.decode).map((e) => [e.name, e]));
    const given = Array.isArray(cfg.awsPairs) ? cfg.awsPairs : [];
    const out = given.filter((p) => whole.has(p.accessKeyIdVar) && whole.has(p.secretAccessKeyVar) && (!p.sessionTokenVar || whole.has(p.sessionTokenVar)));
    const named = new Set(given.flatMap((p) => [p.accessKeyIdVar, p.secretAccessKeyVar, p.sessionTokenVar].filter(Boolean)));
    // ("Naming any of the conventional variables in a pair replaces the automatic pairing.")
    if (!AWS_TRIO.some((n) => named.has(n)) && whole.has(AWS_TRIO[0]) && whole.has(AWS_TRIO[1])) out.push({ accessKeyIdVar: AWS_TRIO[0], secretAccessKeyVar: AWS_TRIO[1], sessionTokenVar: whole.has(AWS_TRIO[2]) ? AWS_TRIO[2] : undefined });
    return out;
  };

  return {
    dir,
    prepare(cfg, env = {}) {
      const r = { set: {}, unset: [], binds: [], deny: [], refuse: "", notes: [] };
      const nextSubs = new Map();
      const roles = new Map();
      const pairs = pairsOf(cfg);
      for (const p of pairs) { roles.set(p.accessKeyIdVar, "akid"); roles.set(p.secretAccessKeyVar, "secret"); if (p.sessionTokenVar) roles.set(p.sessionTokenVar, "token"); }
      // Environment variables.
      for (const e of cfg.maskEnv || []) {
        if (!Object.hasOwn(env, e.name) || typeof env[e.name] !== "string" || !env[e.name]) continue;
        const v = env[e.name], key = "env:" + e.name;
        if (e.decode === "jwt") {
          const fake = fakeJwt(v, { claims: e.maskClaims || null, word: (c) => sentinel(key + ":" + c) });
          if (!fake) { r.notes.push("Sandbox credentials: " + e.name + " " + (jwtParts(v) ? "has none of the claims in maskClaims" : "is not a JWT") + ", so it passes through unmasked."); continue; }
          r.set[e.name] = fake; nextSubs.set(key, [{ fake, real: v }]);
          continue;
        }
        if (e.extract) {
          let out = "", at = 0, n = 0;
          const found = [];
          for (const m of v.matchAll(new RegExp(e.extract, "gd"))) {
            if (m[1] === undefined || !m[1].length || !m.indices || !m.indices[1]) continue;
            const [s, t] = m.indices[1];
            let f = found.find((x) => x.real === m[1]);
            if (!f) { f = { fake: sentinel(key + ":" + n++), real: m[1] }; found.push(f); }
            out += v.slice(at, s) + f.fake; at = t;
          }
          if (!found.length) {
            const how = e.onExtractNoMatch || "warn";
            if (how === "error") { r.refuse = "Sandbox credentials: the extract pattern for " + e.name + " matched nothing (onExtractNoMatch is \"error\"). Fix the entry in your ~/.claude/settings.json, or set onExtractNoMatch to \"warn\" or \"deny\"."; return r; }
            if (how === "deny") r.unset.push(e.name); else r.notes.push("Sandbox credentials: the extract pattern for " + e.name + " matched nothing, so it passes through unmasked.");
            continue;
          }
          r.set[e.name] = out + v.slice(at); nextSubs.set(key, found);
          continue;
        }
        const role = roles.get(e.name) || "plain";
        const fake = sentinel(key, role, v);
        r.set[e.name] = fake;
        // (A paired AWS variable is not swapped as text: the pair re-signs, and its session token goes in on re-signed requests.)
        if (role === "plain") nextSubs.set(key, [{ fake, real: v }]);
      }
      aws = pairs.filter((p) => r.set[p.accessKeyIdVar] && r.set[p.secretAccessKeyVar]).map((p) => {
        const e = cfg.maskEnv.find((x) => x.name === p.accessKeyIdVar);
        return { akidFake: r.set[p.accessKeyIdVar], akidReal: env[p.accessKeyIdVar], secretReal: env[p.secretAccessKeyVar], hosts: e && e.injectHosts ? e.injectHosts : null,
          ...(p.sessionTokenVar && r.set[p.sessionTokenVar] ? { tokenFake: r.set[p.sessionTokenVar], tokenReal: env[p.sessionTokenVar] } : {}) };
      });
      // Files.
      const mac = platform === "darwin";
      for (const e of cfg.maskFiles || []) {
        const key = "file:" + e.path;
        const fallBack = (why) => { r.deny.push(e.path); r.notes.push("Sandbox credentials: " + e.raw + " is " + why + ", so it is blocked (deny) instead of masked."); };
        if (hasWild(e.raw)) { fallBack("a glob pattern"); continue; }
        let st;
        try { st = stat(e.path); } catch { continue; } // (a credential that is absent: nothing to mask)
        if (st.isDirectory()) { fallBack("a directory"); continue; }
        if (st.size > MAX_MASK_FILE) { fallBack("larger than 8 MiB"); continue; }
        // ("On macOS, Claude Code applies mask entries as deny before the pattern runs whenever filesystem isolation is on.")
        if (mac && (!cfg.fsDisabled || (!e.extract && !e.decode))) { r.deny.push(e.path); continue; }
        let text;
        try { text = new TextDecoder("utf-8", { fatal: true }).decode(read(e.path)); } catch { fallBack("not UTF-8 text"); continue; }
        const found = [];
        let copy = text;
        if (!e.extract && !e.decode) {
          const core = text.trim();
          if (!core) continue;
          const f = { fake: sentinel(key), real: core };
          found.push(f);
          copy = text.replace(core, f.fake);
        } else {
          let n = 0, out = "", at = 0;
          const take = (s, t, val) => {
            let fake;
            if (e.decode === "jwt") { fake = fakeJwt(val, { claims: e.maskClaims || null, word: (c) => sentinel(key + ":" + n + ":" + c) }); if (!fake) return; }
            let f = found.find((x) => x.real === val);
            if (!f) { f = { fake: fake || sentinel(key + ":" + n), real: val }; found.push(f); n++; }
            out += text.slice(at, s) + f.fake; at = t;
          };
          if (e.extract) { for (const m of text.matchAll(new RegExp(e.extract, "gd"))) if (m[1] && m.indices && m.indices[1] && (e.decode !== "jwt" || jwtParts(m[1]))) take(m.indices[1][0], m.indices[1][1], m[1]); }
          else for (const m of text.matchAll(JWT_RX)) if (jwtParts(m[0])) take(m.index, m.index + m[0].length, m[0]);
          copy = out + text.slice(at);
          if (e.maskDuplicates) for (const f of found) copy = copy.split(f.real).join(f.fake);
        }
        if (!found.length) {
          const how = e.onExtractNoMatch || "warn";
          // ("Claude Code treats deny as error when the read block wouldn't be enforced".)
          const unenforced = !mac && (cfg.fsDisabled || (cfg.allowRead || []).some((p) => typeof p === "string" && (e.path === p || e.path.startsWith(p.endsWith("/") ? p : p + "/"))));
          if (how === "error" || (how === "deny" && unenforced)) { r.refuse = "Sandbox credentials: nothing to mask was found in " + e.raw + " (onExtractNoMatch is \"" + how + "\"" + (how === "deny" ? ", and its read block wouldn't be enforced" : "") + "). Fix the entry in your ~/.claude/settings.json."; return r; }
          if (how === "deny") r.deny.push(e.path); else r.notes.push("Sandbox credentials: nothing to mask was found in " + e.raw + ", so sandboxed commands read it as it is.");
          continue;
        }
        if (mac) { r.deny.push(e.path); continue; } // (matched, with filesystem isolation off: the read block holds)
        ensureDir();
        const out = join(dir, createHash("sha256").update(e.path).digest("hex").slice(0, 24));
        writeFileSync(out + ".tmp", copy, { mode: 0o600 }); renameSync(out + ".tmp", out);
        let dest = e.path;
        try { dest = realpath(e.path); } catch { /* as written */ }
        r.binds.push({ copy: out, path: dest });
        nextSubs.set(key, found);
      }
      subs = nextSubs;
      return r;
    },
    view(cfg, listed) {
      const hostsOf = (key) => { const [kind, id] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)]; const e = kind === "env" ? (cfg.maskEnv || []).find((x) => x.name === id) : (cfg.maskFiles || []).find((x) => x.path === id); return e && e.injectHosts ? e.injectHosts : null; };
      const list = [];
      for (const [key, fs] of subs) for (const f of fs) list.push({ ...f, hosts: hostsOf(key) });
      return { subs: list, aws, sigv4: cfg.sigv4 || {}, plaintext: cfg.allowPlaintextInject === true, listed };
    },
    caFiles(certPem) {
      ensureDir();
      const ca = join(dir, "proxy-ca.pem"), bundle = join(dir, "ca-bundle.pem");
      writeFileSync(ca, certPem, { mode: 0o644 });
      writeFileSync(bundle, [...rootCertificates, certPem].join("\n"), { mode: 0o644 });
      return { ca, bundle };
    },
    close() { subs = new Map(); aws = []; try { rmSync(dir, { recursive: true, force: true }); } catch { /* gone */ } },
  };
}

/** The variables a sandboxed command reads to trust the proxy's certificate: Node adds to its list; the others replace theirs with the bundle. */
export const caEnv = ({ ca, bundle }) => ({ NODE_EXTRA_CA_CERTS: ca, SSL_CERT_FILE: bundle, REQUESTS_CA_BUNDLE: bundle, CURL_CA_BUNDLE: bundle, GIT_SSL_CAINFO: bundle, AWS_CA_BUNDLE: bundle, DENO_CERT: bundle });
