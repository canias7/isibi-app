// A PRETEND GITHUB for From GitHub's tests (2026-12-27): branches (info/refs), archives, private repositories that need the
// person's sign-in, moved ones, and what each request carried. No network.
import { zipOf } from "./features-plugins-scenarios.mjs";
export const sha = (c) => c.repeat(40);
export function hub() {
  const repos = new Map(), g = { seen: [], down: false, status: 0, token: "ghu_secret_token_1" };
  /** g.repo("acme/kit", { files, sha, private, branches: { name: { files, sha } }, movedTo }) */
  g.repo = (name, r) => repos.set(name.toLowerCase(), { name, main: "main", branches: {}, ...r });
  const zip = (r, b) => { const top = r.name.replace("/", "-") + "-" + b.sha.slice(0, 7) + "/"; return new Response(zipOf(Object.fromEntries(Object.entries(b.files).map(([k, v]) => [top + k, v])), { comment: b.sha, modes: Object.fromEntries(Object.entries(b.modes || r.modes || {}).map(([k, v]) => [top + k, v])) })); };
  const byRef = (r, ref) => [r, ...Object.values(r.branches)].find((b) => b.sha === ref || ref === "HEAD");
  g.fetchFn = async (url, init = {}) => {
    const u = new URL(String(url)), h = new Headers(init.headers || {}), auth = h.get("authorization") || "";
    g.seen.push({ url: u.href, host: u.hostname, auth });
    if (g.down) throw new Error("fetch failed");
    if (g.status) return new Response("", { status: g.status });
    const basic = "Basic " + btoa("x-access-token:" + g.token), may = (r) => !r.private || auth === basic || auth === "Bearer " + g.token || u.searchParams.get("token") === "once";
    let m = /^\/([^/]+\/[^/]+?)(?:\.git)?\/info\/refs$/.exec(u.pathname);
    if (u.hostname === "github.com" && m) {
      const r = repos.get(m[1].toLowerCase());
      if (r && r.movedTo) return new Response("", { status: 301, headers: { location: r.movedAway || "https://github.com/" + r.movedTo + ".git/info/refs?service=git-upload-pack" } });
      if (!r || !may(r)) return new Response("", { status: auth ? 404 : 401 });
      const l = (t) => (t.length + 4).toString(16).padStart(4, "0") + t;
      return new Response(l("# service=git-upload-pack\n") + "0000" + l(r.sha + " HEAD\0multi_ack symref=HEAD:refs/heads/" + r.main + "\n") + l(r.sha + " refs/heads/" + r.main + "\n") + Object.entries(r.branches).map(([n, b]) => l(b.sha + " refs/heads/" + n + "\n")).join("") + "0000");
    }
    m = /^\/([^/]+\/[^/]+)\/zip\/(.+)$/.exec(u.pathname);
    if (u.hostname === "codeload.github.com" && m) { const r = repos.get(m[1].toLowerCase()), b = r && !r.movedTo && may(r) && byRef(r, m[2]); return b ? zip(r, b) : new Response("", { status: 404 }); }
    m = /^\/([^/]+\/[^/]+)\/archive\/(.+)\.zip$/.exec(u.pathname);
    if (u.hostname === "github.com" && m) { const r = repos.get(m[1].toLowerCase()); return r && r.movedTo ? new Response("", { status: 301, headers: { location: r.movedAway || "https://github.com/" + r.movedTo + "/archive/" + m[2] + ".zip" } }) : r && may(r) ? new Response("", { status: 302, headers: { location: "https://codeload.github.com/" + m[1] + "/zip/" + m[2] } }) : new Response("", { status: 404 }); }
    m = /^\/repos\/([^/]+\/[^/]+)\/zipball\/(.+)$/.exec(u.pathname);
    if (u.hostname === "api.github.com" && m) { const r = repos.get(m[1].toLowerCase()); return r && may(r) ? new Response("", { status: 302, headers: { location: g.zipTo || "https://codeload.github.com/" + m[1] + "/zip/" + m[2] + "?token=once" } }) : new Response("", { status: 404 }); }
    if (u.hostname === "raw.githubusercontent.com") { const p = u.pathname.slice(1).split("/"), r = repos.get(p.slice(0, 2).join("/").toLowerCase()), f = r && r.files[p.slice(3).join("/")]; return f === undefined || !r ? new Response("", { status: 404 }) : new Response(f); }
    return new Response("", { status: 404 });
  };
  return g;
}
export const plugin = (name, more = {}, files = {}) => ({ ".claude-plugin/plugin.json": JSON.stringify({ name, description: "The " + name + " plugin", ...more }), ...files });
export const skill = (name, about, text = "Do it well.") => "---\nname: " + name + "\ndescription: " + about + "\n---\n" + text;
/** One with every kind of part. */
export const FULL = {
  ...plugin("release-notes", { version: "1.0.0" }),
  "skills/write-release-notes/SKILL.md": skill("write-release-notes", "When you ask for release notes.", "Read the commits since the last version."),
  "skills/write-release-notes/example-notes.md": "# 1.2\n- New",
  "commands/check-notes.md": "---\ndescription: Finds notes that are missing.\n---\nLook at the notes.",
  "agents/note-reader.md": "---\nname: note-reader\ndescription: Reads old notes.\n---\nYou read notes.",
  "hooks/hooks.json": JSON.stringify({ hooks: { PostToolUse: [{ matcher: "Edit|Write", hooks: [{ type: "command", command: "bash ${CLAUDE_PLUGIN_ROOT}/scripts/check-links.sh" }] }] } }),
  "scripts/check-links.sh": "file=\"CHANGELOG.md\"\necho ok",
  ".mcp.json": JSON.stringify({ mcpServers: { "acme-docs": { type: "http", url: "https://mcp.acme.dev/mcp" }, local: { command: "node", args: ["${CLAUDE_PLUGIN_ROOT}/scripts/server.js"] } } }),
  "scripts/server.js": "console.log(1)",
  ".lsp.json": JSON.stringify({ gopls: { command: "gopls", extensionToLanguage: { ".go": "go" } } }),
};
