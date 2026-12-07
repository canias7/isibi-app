// THE SANDBOX PROXY'S CERTIFICATES (2026-12-07, for credential masking; Claude Code's settings-reference.md,
// `sandbox.network.tlsTerminate`: "Set `{}` to generate an ephemeral certificate authority for the session, or set
// `caCertPath` and `caKeyPath` to use your own."). Node can read certificates but not make them, so the few DER structures a
// certificate needs are written here by hand and signed with node:crypto. No new dependency.
//   - The session's own authority: an EC P-256 key made in memory, never written to disk; only its certificate is saved (it
//     is public), for sandboxed commands to trust.
//   - One leaf certificate per host the proxy terminates TLS for, signed by that authority, with the host in its
//     subjectAltName (a name, or an IP address).
import { generateKeyPairSync, createPrivateKey, createPublicKey, sign, randomBytes, createHash, X509Certificate } from "node:crypto";
import { isIP } from "node:net";

// ── DER, the little of it a certificate needs ─────────────────────────────────────────────────────────────────────────────
const len = (n) => { if (n < 0x80) return Buffer.from([n]); const b = []; while (n) { b.unshift(n & 0xff); n >>= 8; } return Buffer.from([0x80 | b.length, ...b]); };
const tlv = (tag, body) => Buffer.concat([Buffer.from([tag]), len(body.length), body]);
const seq = (...xs) => tlv(0x30, Buffer.concat(xs));
const set = (...xs) => tlv(0x31, Buffer.concat(xs));
const ctx = (n, body) => tlv(0xa0 + n, body);
const int = (buf) => { let b = Buffer.from(buf); while (b.length > 1 && b[0] === 0 && !(b[1] & 0x80)) b = b.subarray(1); if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]); return tlv(0x02, b); };
const bool = (v) => tlv(0x01, Buffer.from([v ? 0xff : 0]));
const octets = (b) => tlv(0x04, b);
const bits = (b, unused = 0) => tlv(0x03, Buffer.concat([Buffer.from([unused]), b]));
const utf8 = (s) => tlv(0x0c, Buffer.from(String(s), "utf8"));
const NULL = Buffer.from([0x05, 0x00]);
function oid(s) {
  const p = s.split(".").map(Number), out = [40 * p[0] + p[1]];
  for (const n of p.slice(2)) { const b = [n & 0x7f]; let v = Math.floor(n / 128); while (v) { b.unshift(0x80 | (v & 0x7f)); v = Math.floor(v / 128); } out.push(...b); }
  return tlv(0x06, Buffer.from(out));
}
const time = (d) => {
  const z = (n, w = 2) => String(n).padStart(w, "0");
  const y = d.getUTCFullYear(), t = z(d.getUTCMonth() + 1) + z(d.getUTCDate()) + z(d.getUTCHours()) + z(d.getUTCMinutes()) + z(d.getUTCSeconds()) + "Z";
  return y >= 1950 && y < 2050 ? tlv(0x17, Buffer.from(z(y % 100) + t)) : tlv(0x18, Buffer.from(z(y, 4) + t));
};
const name = (cn) => seq(set(seq(oid("2.5.4.3"), utf8(cn))));
const ext = (id, critical, value) => seq(oid(id), ...(critical ? [bool(true)] : []), octets(value));
const ipBytes = (ip) => {
  if (isIP(ip) === 4) return Buffer.from(ip.split(".").map(Number));
  // (IPv6: expanded to its 16 bytes.)
  const [a, b = ""] = ip.split("::"), hx = (s) => (s ? s.split(":") : []);
  const head = hx(a), tail = hx(b), mid = ip.includes("::") ? Array(8 - head.length - tail.length).fill("0") : [];
  return Buffer.concat([...head, ...mid, ...tail].map((g) => { const x = Buffer.alloc(2); x.writeUInt16BE(parseInt(g, 16) || 0); return x; }));
};

/** A DER reader, enough to find a certificate's subject: → [{ tag, start, end, body }] at one level. */
function readAll(buf, from = 0, to = buf.length) {
  const out = [];
  let i = from;
  while (i < to) {
    const tag = buf[i]; let n = buf[i + 1], h = 2;
    if (n & 0x80) { const k = n & 0x7f; n = 0; for (let j = 0; j < k; j++) n = n * 256 + buf[i + 2 + j]; h = 2 + k; }
    out.push({ tag, start: i, end: i + h + n, body: [i + h, i + h + n] });
    i += h + n;
  }
  return out;
}
/** The subject Name of a certificate (DER), as its own DER bytes. */
export function subjectOf(der) {
  const cert = readAll(der)[0], tbs = readAll(der, ...cert.body)[0];
  const parts = readAll(der, ...tbs.body);
  const k = parts[0].tag === 0xa0 ? 1 : 0; // ([0] version, then serial, signature, issuer, validity, subject)
  const s = parts[k + 4];
  return der.subarray(s.start, s.end);
}

const sigAlgOf = (key) => (key.asymmetricKeyType === "ec" ? { alg: seq(oid("1.2.840.10045.4.3.2")), opts: { dsaEncoding: "der" } }
  : key.asymmetricKeyType === "rsa" ? { alg: seq(oid("1.2.840.113549.1.1.11"), NULL), opts: {} } : null);
const keyId = (spki) => createHash("sha1").update(spki).digest();

function makeCert({ subject, issuer, spki, signKey, issuerSpki, days, ca = false, host = "" }) {
  const s = sigAlgOf(signKey);
  if (!s) throw new Error("the certificate authority's key must be an EC or RSA key");
  const now = Date.now();
  const exts = [];
  if (ca) {
    exts.push(ext("2.5.29.19", true, seq(bool(true))));
    exts.push(ext("2.5.29.15", true, bits(Buffer.from([0x06]), 1))); // keyCertSign, cRLSign
  } else {
    exts.push(ext("2.5.29.19", true, seq()));
    exts.push(ext("2.5.29.15", true, bits(Buffer.from([0xa0]), 5))); // digitalSignature, keyEncipherment
    exts.push(ext("2.5.29.37", false, seq(oid("1.3.6.1.5.5.7.3.1")))); // serverAuth
    exts.push(ext("2.5.29.17", false, seq(isIP(host) ? tlv(0x87, ipBytes(host)) : tlv(0x82, Buffer.from(host, "ascii")))));
  }
  exts.push(ext("2.5.29.14", false, octets(keyId(spki))));
  exts.push(ext("2.5.29.35", false, seq(tlv(0x80, keyId(issuerSpki)))));
  const serial = randomBytes(16); serial[0] &= 0x7f;
  const tbs = seq(ctx(0, int(Buffer.from([2]))), int(serial), s.alg, issuer, seq(time(new Date(now - 3600_000)), time(new Date(now + days * 86400_000))), subject, spki, ctx(3, seq(...exts)));
  const sig = sign("sha256", tbs, { key: signKey, ...s.opts });
  return seq(tbs, s.alg, bits(sig));
}
const pem = (der) => "-----BEGIN CERTIFICATE-----\n" + der.toString("base64").match(/.{1,64}/g).join("\n") + "\n-----END CERTIFICATE-----\n";

/**
 * A CERTIFICATE AUTHORITY for the proxy: a new one for the session (`{}`), or the person's own from `caCertPath` and
 * `caKeyPath` (their PEM text, read by the caller). → { certPem, issue(host) → { cert, key } (PEM), close() } or throws with
 * a sentence when the person's own pair cannot be used.
 */
export function makeAuthority({ certPem = "", keyPem = "" } = {}) {
  let caKey, caSpki, caName, caPem;
  if (certPem || keyPem) {
    let x;
    try { x = new X509Certificate(certPem); } catch { throw new Error("caCertPath is not a PEM certificate"); }
    try { caKey = createPrivateKey(keyPem); } catch { throw new Error("caKeyPath is not a PEM private key (an encrypted key cannot be used)"); }
    if (!x.ca) throw new Error("the certificate in caCertPath is not a certificate authority (its basicConstraints do not say CA:TRUE)");
    if (!x.checkPrivateKey(caKey)) throw new Error("the key in caKeyPath does not belong to the certificate in caCertPath");
    if (!sigAlgOf(caKey)) throw new Error("the key in caKeyPath must be an EC or RSA key");
    caSpki = createPublicKey(caKey).export({ type: "spki", format: "der" });
    caName = subjectOf(x.raw);
    caPem = x.toString();
  } else {
    const kp = generateKeyPairSync("ec", { namedCurve: "P-256" });
    caKey = kp.privateKey;
    caSpki = kp.publicKey.export({ type: "spki", format: "der" });
    caName = name("Coder sandbox proxy CA " + randomBytes(4).toString("hex"));
    caPem = pem(makeCert({ subject: caName, issuer: caName, spki: caSpki, signKey: caKey, issuerSpki: caSpki, days: 30, ca: true }));
  }
  // (One leaf key for every host; one certificate per host, kept.)
  const leaf = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const leafSpki = leaf.publicKey.export({ type: "spki", format: "der" });
  const leafKeyPem = leaf.privateKey.export({ type: "pkcs8", format: "pem" });
  const made = new Map();
  return {
    certPem: caPem,
    issue(host) {
      const h = String(host || "").toLowerCase().replace(/^\[|\]$/g, "");
      if (!made.has(h)) {
        if (made.size > 500) made.clear();
        made.set(h, { cert: pem(makeCert({ subject: name(h.slice(0, 64) || "localhost"), issuer: caName, spki: leafSpki, signKey: caKey, issuerSpki: caSpki, days: 7, host: h })) + caPem, key: leafKeyPem });
      }
      return made.get(h);
    },
  };
}
