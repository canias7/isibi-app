// A BROWSER THAT TAKES PUSHES, for the tests: its keys, and how it opens a message (RFC 8291, the receiver's side).
import assert from "node:assert/strict";
import * as P from "../../src/coder-push.mjs";
const te = new TextEncoder();
async function hkdf(salt, ikm, info, n) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, n * 8));
}
/** A browser: its push keys, and how it opens a message (RFC 8291, the receiver's side). */
export async function fakeDevice(endpoint = "https://fcm.googleapis.com/fcm/send/abc123") {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const open = async (body) => {
    const b = new Uint8Array(body);
    const salt = b.slice(0, 16), idlen = b[20], asPub = b.slice(21, 21 + idlen), ct = b.slice(21 + idlen);
    const as = await crypto.subtle.importKey("raw", asPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
    const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: as }, pair.privateKey, 256));
    const ikm = await hkdf(auth, ecdh, new Uint8Array([...te.encode("WebPush: info\u0000"), ...pub, ...asPub]), 32);
    const key = await crypto.subtle.importKey("raw", await hkdf(salt, ikm, te.encode("Content-Encoding: aes128gcm\u0000"), 16), "AES-GCM", false, ["decrypt"]);
    const pt = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: await hkdf(salt, ikm, te.encode("Content-Encoding: nonce\u0000"), 12) }, key, ct));
    assert.equal(pt.at(-1), 2, "the last record's delimiter");
    return JSON.parse(new TextDecoder().decode(pt.slice(0, -1)));
  };
  return { sub: { endpoint, keys: { p256dh: P.b64u(pub), auth: P.b64u(auth) } }, open };
}

