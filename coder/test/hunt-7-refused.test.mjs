// Everyday commands that were refused by mistake, and what must stay refused. (Text only: nothing here is run.)
import { test } from "node:test";
import assert from "node:assert/strict";
const { ghWriteBlocked } = await import("../container/coder-bashcheck.mjs");
const { commandProblem } = await import("../container/coder-checks.mjs");

test("a file's text that names gh is no change to GitHub; a shell given it is", () => {
  assert.equal(ghWriteBlocked("cat > notes.md <<'EOF'\nrun:\ngh pr create --fill\nEOF"), "");
  for (const c of ["gh pr create", "cat > n <<'EOF'\ngh pr create\nEOF\ngh pr create", "bash <<EOF\ngh pr create\nEOF", "cat <<EOF | bash\ngh pr create\nEOF", "cat <<E > x; . ./x\ngh pr create\nE"]) assert.notEqual(ghWriteBlocked(c), "", c);
});

test("dd to /dev/null and kill -1 with a process number may run; a device and every process may not", () => {
  for (const c of ["dd if=big of=/dev/null bs=1M", "dd if=a of=/dev/null", "kill -1 1234", "kill -HUP 1234", "kill -9 1234"]) assert.equal(commandProblem(c), "", c);
  for (const c of ["dd if=a of=/dev/sda", "dd if=a of=/dev/zero/../sda", "dd if=a of=/dev/nullx", "kill -9 -1", "kill -TERM -1", "kill -- -1", "kill -s KILL -1", "kill -1 -1", "kill -9 1"]) assert.match(commandProblem(c), /^refused/, c);
});

test("a removal written after a variable, as scripts write $SUDO, is still seen; an ordinary one is not flagged", async () => {
  const { dangerousRm } = await import("../container/coder-bashcheck.mjs");
  const at = { cwd: "/w", home: "/home/me", workdirs: ["/w"] };
  for (const c of ["$SUDO rm -rf ~", "${SUDO:-} rm -rf /", "env $X rm -rf ~", "$A $B sudo rm -rf ~"]) assert.ok(dangerousRm(c, at), c);
  for (const c of ["$SUDO rm -rf build", "$SUDO apt-get install -y jq", "$PY -m pip install x", "$CC"]) assert.equal(dangerousRm(c, at), "", c);
});
