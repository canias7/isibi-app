// SECRETS KEPT OUT OF CONNECTOR PROCESSES (2026-12-19; Claude Code's mcp.md "Which variables a helper can read" and env-vars.md
// CLAUDE_CODE_MCP_ALLOWLIST_ENV and "What the subprocess environment scrub removes"):
//   - A HEADERS HELPER THAT A REPOSITORY OR PLUGIN SUPPLIES "is a command you didn't write, so Claude Code runs it without the
//     credential variables from your environment": "Apart from Git's GIT_CONFIG_KEY_<n> variables, Claude Code removes every
//     variable from your environment whose name looks like a credential, such as a name with TOKEN, SECRET, PASSWORD, KEY, or
//     AUTH in it in either letter case", and "a fixed list of credential variables whose names don't follow that pattern, such
//     as ANTHROPIC_CUSTOM_HEADERS". Removed for a project's .mcp.json, a plugin and a helper agent's own server; not for the
//     person's own scopes (user, local) or the account's connectors. The URL it is given has a removed value cut to REDACTED.
//   - A CONNECTOR ON THIS COMPUTER (a stdio server), with Settings' "Hide my secret keys from connectors" on (the default):
//     "spawn stdio MCP servers with only a safe baseline environment plus the server's configured `env`, instead of inheriting
//     your shell environment" (Claude Code's CLAUDE_CODE_MCP_ALLOWLIST_ENV, off by default there; on by default here, the
//     owner's choice). The baseline is the MCP SDK's own default for stdio servers (getDefaultEnvironment: HOME, LOGNAME, PATH,
//     SHELL, TERM, USER; on Windows APPDATA, HOMEDRIVE, HOMEPATH, LOCALAPPDATA, PATH, PROCESSOR_ARCHITECTURE, SYSTEMDRIVE,
//     SYSTEMROOT, TEMP, USERNAME, USERPROFILE, PROGRAMFILES), plus what npx, uvx, node and python need to start and reach the
//     network on Mac, Linux and Windows (temp folders, language, XDG folders, proxy and certificate settings, ComSpec, PATHEXT
//     and the other Windows folders). Claude Code's docs don't list its baseline. A name that looks like a secret is left out of
//     the baseline even when listed; the connector's own `env` is always given, whatever its names.
//   - Off: the person's whole environment, as before.
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** A name that looks like a credential: TOKEN, SECRET, PASSWORD, KEY or AUTH anywhere in it, in either letter case. */
export const SECRET_NAME = /TOKEN|SECRET|PASSWORD|KEY|AUTH/i;
/** Git's own configuration pairs, kept whatever they hold ("Apart from Git's GIT_CONFIG_KEY_<n> variables"). */
const GIT_CONFIG = /^GIT_CONFIG_(?:COUNT|KEY_\d+|VALUE_\d+)$/;
/** Credentials whose names don't follow the pattern. */
export const SECRET_NAMES_FIXED = Object.freeze(["ANTHROPIC_CUSTOM_HEADERS", "HTTPS_PROXY"]);

/** Does this variable's name look like a secret? */
export function looksSecret(name) {
  const n = String(name || "");
  if (GIT_CONFIG.test(n)) return false;
  return SECRET_NAME.test(n) || SECRET_NAMES_FIXED.includes(n);
}

/** `env` without the names that look like secrets; `keep`: names given anyway (a connector's own configured ones). */
export function scrubSecrets(env, keep = []) {
  const k = new Set(keep);
  const out = {};
  for (const [n, v] of Object.entries(env || {})) if (k.has(n) || !looksSecret(n)) out[n] = v;
  return out;
}

/** The MCP SDK's default for stdio servers (getDefaultEnvironment), then what common connectors need, per system. */
export const BASE_POSIX = Object.freeze([
  "HOME", "LOGNAME", "PATH", "SHELL", "TERM", "USER",
  "LANG", "LANGUAGE", "LC_ALL", "LC_CTYPE", "LC_MESSAGES", "TZ", "TMPDIR", "TMP", "TEMP",
  "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME", "XDG_RUNTIME_DIR",
  "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "no_proxy", "all_proxy",
  "SSL_CERT_FILE", "SSL_CERT_DIR", "NODE_EXTRA_CA_CERTS", "REQUESTS_CA_BUNDLE",
  "npm_config_registry", "NPM_CONFIG_REGISTRY", "npm_config_prefix", "NPM_CONFIG_PREFIX", "PIP_INDEX_URL", "UV_INDEX_URL", "UV_DEFAULT_INDEX",
]);
export const BASE_WIN = Object.freeze([
  "APPDATA", "HOMEDRIVE", "HOMEPATH", "LOCALAPPDATA", "PATH", "PROCESSOR_ARCHITECTURE", "SYSTEMDRIVE", "SYSTEMROOT", "TEMP",
  "USERNAME", "USERPROFILE", "PROGRAMFILES",
  "TMP", "WINDIR", "COMSPEC", "PATHEXT", "PROGRAMDATA", "PROGRAMFILES(X86)", "PROGRAMW6432", "COMMONPROGRAMFILES",
  "COMMONPROGRAMFILES(X86)", "COMMONPROGRAMW6432", "ALLUSERSPROFILE", "PUBLIC", "USERDOMAIN", "COMPUTERNAME", "OS",
  "NUMBER_OF_PROCESSORS", "PROCESSOR_IDENTIFIER", "LANG", "TZ",
  "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY", "SSL_CERT_FILE", "SSL_CERT_DIR", "NODE_EXTRA_CA_CERTS", "REQUESTS_CA_BUNDLE",
  "NPM_CONFIG_REGISTRY", "NPM_CONFIG_PREFIX", "PIP_INDEX_URL", "UV_INDEX_URL", "UV_DEFAULT_INDEX",
]);
/** Package-index addresses: kept, with a username and password in them cut out ("Keeps the URL and cuts the username and password from it"). */
const INDEX_URL = /^(?:NPM_CONFIG_REGISTRY|PIP_INDEX_URL|UV_INDEX_URL|UV_DEFAULT_INDEX)$/i;
export function withoutLogin(value) {
  return String(value).replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@\s]*@/i, "$1");
}

/**
 * THE SAFE BASELINE from `env`: the listed names only (on Windows in any letter case, as Windows reads them, kept under the
 * spelling this computer uses), values that start with "()" (shell functions) left out, as the MCP SDK does. Proxy and
 * certificate settings are kept, as Claude Code's scrub keeps them; any other name that looks like a secret is not.
 */
export function baseEnv(env, platform = process.platform) {
  const win = platform === "win32";
  const want = new Set((win ? BASE_WIN : BASE_POSIX).map((n) => (win ? n.toUpperCase() : n)));
  const out = {};
  for (const [n, v] of Object.entries(env || {})) {
    if (typeof v !== "string" || v.startsWith("()")) continue;
    if (!want.has(win ? n.toUpperCase() : n)) continue;
    if (looksSecret(n) && !/PROXY$/i.test(n)) continue;
    out[n] = INDEX_URL.test(n) ? withoutLogin(v) : v;
  }
  return out;
}

/**
 * THE ENVIRONMENT A CONNECTOR ON THIS COMPUTER STARTS WITH. `hide` on: the safe baseline plus `configured` (its own `env`);
 * off: `env` whole plus `configured`.
 */
export function connectorProcessEnv(env, { hide = true, configured = {}, platform = process.platform } = {}) {
  const own = configured && typeof configured === "object" ? configured : {};
  return hide ? { ...baseEnv(env, platform), ...own } : { ...(env || {}), ...own };
}

/** The scopes whose headersHelper is a command the person didn't write: a project's .mcp.json, a plugin, a helper agent's own server. */
export const SCRUBBED_HELPER_SCOPES = Object.freeze(["project", "plugin", "agent"]);

/**
 * THE ENVIRONMENT A HEADERS HELPER RUNS WITH (rows from local-mcp.mjs). From a project, a plugin or a helper agent: every
 * secret-looking name removed, the server's own `env` added back, and any removed value found in the server's URL replaced with
 * REDACTED in the URL it is given. From the person's own scopes: only `fixed` (the credentials local-mcp.mjs always hides) removed.
 */
export function helperProcessEnv(env, row, { fixed = [] } = {}) {
  const r = row || {}, cfg = (r.config && typeof r.config === "object") ? r.config : {};
  const own = cfg.env && typeof cfg.env === "object" ? Object.fromEntries(Object.entries(cfg.env).filter(([, v]) => typeof v === "string")) : {};
  let url = String(cfg.url || "");
  let base;
  if (SCRUBBED_HELPER_SCOPES.includes(r.scope)) {
    base = scrubSecrets(env);
    for (const [n, v] of Object.entries(env || {})) if (!(n in base) && !(n in own) && typeof v === "string" && v.length >= 4 && url.includes(v)) url = url.split(v).join("REDACTED");
  } else {
    base = { ...(env || {}) };
    for (const n of fixed) delete base[n];
  }
  const name = String(r.name || "");
  return { ...base, ...own, CODER_MCP_SERVER_NAME: name, CODER_MCP_SERVER_URL: url, CLAUDE_CODE_MCP_SERVER_NAME: name, CLAUDE_CODE_MCP_SERVER_URL: url };
}

/**
 * IS "Hide my secret keys from connectors" ON? Read from the person's own ~/.coder/settings.json each time a connector starts:
 * `hideSecretsFromConnectors: false` turns it off; anything else (missing, unreadable) leaves it on. A folder's settings can't
 * turn it off.
 */
export const HIDE_SETTING = "hideSecretsFromConnectors";
export function hideSecretsOn(home) {
  if (!home) return true;
  try {
    const f = join(home, ".coder", "settings.json");
    const st = statSync(f);
    if (!st.isFile() || st.size > 5_000_000) return true;
    const j = JSON.parse(readFileSync(f, "utf8").replace(/^\uFEFF/, ""));
    return !(j && typeof j === "object" && j[HIDE_SETTING] === false);
  } catch { return true; }
}
