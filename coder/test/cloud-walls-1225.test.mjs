// A CLOUD CHAT'S TERMINAL AND PREVIEW STAY BEHIND THE CHAT'S OWN WALLS (2026-12-25): two chats on one computer with the real hub, users,
// mounts and networks. Needs Linux and root; where walls can't be made it is skipped.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
const RUN = new URL("./fixtures/cloud-walls-run.mjs", import.meta.url).pathname, can = process.platform === "linux" && process.getuid() === 0 && existsSync("/data") && spawnSync("unshare", ["--mount", "--pid", "--fork", "--mount-proc", "true"]).status === 0;
test("a terminal sees its own chat only, its network is the chat's, and a preview opens only that chat's port", { skip: !can && "needs root, /data and walls", timeout: 150000 }, (t) => {
  const r = spawnSync("unshare", ["--mount", "--pid", "--fork", "--kill-child", "--mount-proc", "--propagation", "private", "sh", "-c", 'mount -t tmpfs t /data && mount -t tmpfs t /run && mount -t tmpfs t /mnt && exec "$0" "$1"', process.execPath, RUN], { encoding: "utf8", timeout: 140000 });
  const l = r.stdout.split("\n").find((x) => x.startsWith("SEEN ")); assert.ok(l, r.stdout.slice(-1500) + r.stderr.slice(-1500)); const s = JSON.parse(l.slice(5)); if (s.skip) return t.skip(s.skip);
  assert.equal(s["chat-aaa"].ok, true, l); assert.match(s.said, /file-of-chat-aaa/); assert.match(s.said, /var-of-chat-aaa/); assert.doesNotMatch(s.said, /file-of-chat-bbb|var-of-chat-bbb|\r\nroot\r\n/); assert.doesNotMatch(s.said, /Example Domain/);
  assert.deepEqual([s.mine, s.theirs], [[3000], []]); assert.match(s.got, /"status":200[\s\S]*file-of-chat-aaa/); assert.doesNotMatch(s.not, /file-of/);
});
