// THE KEY THE AGENT'S CODE IS SIGNED WITH (2026-12-19; owner: only our own signed code runs, as Claude Code's releases are
// signed). Each deploy signs the agent's code over the air (make-agent-bundle.mjs) with a private key kept only as the
// GitHub secret AGENT_SIGNING_KEY. The app carries the matching PUBLIC key here and installs an update only when its
// signature checks out with it (agent-ota.js). Nobody can sign with the public key, so it is fine in a public repository.
//
// While AGENT_PUBLIC_KEY is empty (before the owner has made the key), updates are installed as before (hash and size
// only). Once it is filled in, an update with no signature, or a wrong one, is refused and the agent already here is kept.
// How to make the key: "Signed agent updates" in coder/README.md.
"use strict";

/** Ed25519 public key, PEM ("-----BEGIN PUBLIC KEY-----..."). Empty: not made yet. */
const AGENT_PUBLIC_KEY = "";

/**
 * The exact text that is signed: what the manifest says about the bundle. The bundle's SHA-256 ties the signature to its
 * every byte; the version, file name and size to the rest of the manifest. Change one and the signature no longer fits.
 */
function signedText(m) {
  return ["gofarther-agent-v1", String(m.version), String(m.file), String(m.sha256), String(m.size)].join("\n");
}

module.exports = { AGENT_PUBLIC_KEY, signedText };
