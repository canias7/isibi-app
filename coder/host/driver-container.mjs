// GLOOPY'S HOST: A COMPUTER AS A DOCKER CONTAINER (2026-12-24). FOR TESTS, AND FOR THE HOST'S OWN OWNER, ONLY: containers share
// the machine's kernel, so a hole in it would let one out. Any account that is not in `ownerAccounts` is refused here, before
// anything is made. Everybody else gets driver-microvm.mjs.
//
// Asleep is stopped: the container and its /data volume stay, its memory is all given back, and programs start afresh when
// it wakes (its files, installed things and browser sign-ins are as they were). Docker has no limit on a volume's size, so
// `diskGb` is not enforced here.
import { run as realRun, pipe as realPipe, untilWell } from "./run.mjs";
import { boxNet } from "./net.mjs";
import { existsSync } from "node:fs";
import { join } from "node:path";

/** What the machine's code needs as root: files and programs of its two other users, nothing about the host.
 * SYS_PTRACE: to read which of its own processes belong to the screen's programs, which stay open between turns. */
export const CAPS = Object.freeze(["CHOWN", "DAC_OVERRIDE", "FOWNER", "FSETID", "KILL", "SETGID", "SETUID", "SYS_PTRACE"]);
/** Tries each [address, port] for 3 seconds: [true or false, …]. (guest/agent.mjs has the same for a microVM.) */
export const PROBE = 'const n=require("net");Promise.all(JSON.parse(process.argv[1]).map(([host,port])=>new Promise((ok)=>{const s=n.connect({host,port});const e=(v)=>{s.destroy();ok(v)};s.setTimeout(3000,()=>e(false));s.on("connect",()=>e(true));s.on("error",()=>e(false))}))).then((r)=>console.log(JSON.stringify(r)))';
/** A Coder computer's reset: of each chat, its project's files, git and memory stay. (image/guest/init has the same.) */
export const KEEP_CHATS = 'for d in /data/chats/*/; do rm -rf "$d/srv" "$d/tmp"; find "$d/data" -mindepth 1 -maxdepth 1 ! -name work ! -name git ! -name memory -exec rm -rf {} +; done 2>/dev/null; true';
const LABEL = "gofarther.gloopy=1";

/** `docker create`'s words for a computer. (Its key goes by environment, never in the words, which `ps` shows.) */
export function createArgs(m, { image, dns, workerUrl = "" }) {
  const n = boxNet(m.slot);
  return ["create", "--name", m.name, "--hostname", m.kind === "coder" ? "coder" : "gloopy", "--label", LABEL, "--network", n.name, ...dns.flatMap((d) => ["--dns", d]),
    "--publish", "127.0.0.1::8080", "--cpus", String(m.cpus), "--memory", m.memoryMb + "m", "--memory-swap", m.memoryMb + "m", "--pids-limit", "4096",
    "--cap-drop", "ALL", ...CAPS.flatMap((c) => ["--cap-add", c]), "--security-opt", "no-new-privileges", "--restart", "no", "--stop-timeout", "20",
    "--log-opt", "max-size=5m", "--log-opt", "max-file=2", "--mount", "type=volume,source=" + m.name + "-data,target=/data",
    "--env", "CODER_CONTROL_KEY", "--env", "CODER_DATA=/data", "--env", "GLOOPY_PLAIN_COMMANDS=1", ...(m.kind === "coder" && workerUrl ? ["--env", "CODER_CODE_FROM=" + workerUrl] : []), image, ...(m.kind === "coder" ? ["node", "/app/coder-hub.mjs"] : [])];
}

export function containerDriver(config, { run = realRun, pipe = realPipe, well = untilWell, netReady = () => existsSync(join(config.runDir, "net-ready")) } = {}) {
  const docker = (args, o) => run("docker", args, o);
  let imageId = "";
  const readImage = async () => { imageId = (await docker(["image", "inspect", "--format", "{{.Id}}", config.image])).out.trim(); return imageId; };
  const inspect = async (name) => { try { return JSON.parse((await docker(["container", "inspect", name])).out)[0]; } catch { return null; } };
  const make = async (m, image = config.image) => {
    const n = boxNet(m.slot);
    if (!(await docker(["network", "inspect", n.name], { okCodes: [0, 1] })).out.includes('"Name"')) await docker(["network", "create", "--driver", "bridge", "--subnet", n.subnet, "--opt", "com.docker.network.bridge.name=" + n.bridge, "--opt", "com.docker.network.bridge.enable_icc=false", n.name]);
    await docker(["volume", "create", "--label", LABEL, m.name + "-data"]);
    await docker(createArgs(m, { ...config, image }), { env: { ...process.env, CODER_CONTROL_KEY: m.key } });
  };
  const address = async (m) => {
    const p = (await docker(["port", m.name, "8080/tcp"])).out.trim().split("\n")[0];
    const port = /:(\d+)$/.exec(p);
    if (!port) throw new Error("the container has no port");
    return "http://127.0.0.1:" + port[1];
  };
  const inImage = (m, args) => docker(["run", "--rm", "--network", "none", "--entrypoint", args[0], "--mount", "type=volume,source=" + m.name + "-data,target=/data", config.image, ...args.slice(1)], { timeoutMs: 600_000 });
  return {
    name: "container",
    refuse: (account) => (config.ownerAccounts.includes(account) ? "" : "containers are only for this machine's owner (ownerAccounts in the settings); other accounts need the microvm driver"),
    image: () => imageId,
    ready: readImage,
    async create(m) { if (!(await inspect(m.name))) await make(m); },
    /** `image`: the one it starts with (pool.mjs startIt); the newest when not said. */
    async start(m, { image = "" } = {}) {
      // (Closed when unsure: the rules that keep it off the home network must be loaded first.)
      if (!netReady()) throw new Error("the network rules are not loaded (start gloopy-net.service)");
      await readImage();
      const use = image || imageId;
      let c = await inspect(m.name), how = "woken";
      // A newer image, or other sizes: a new container on the same /data. (Things installed in the system go; files stay.)
      if (!c || c.Image !== use || c.HostConfig.Memory !== m.memoryMb * 1048576 || c.HostConfig.NanoCpus !== m.cpus * 1e9) { if (c) await docker(["rm", "-f", m.name]); await make(m, use); how = c ? "moved to the newest system" : "new"; }
      await docker(["start", m.name]);
      const url = await address(m);
      await well(url, { ms: 60_000, stillThere: async () => { const x = await inspect(m.name); return !!(x && x.State.Running); } });
      return { url, how };
    },
    async sleep(m) { await docker(["stop", "--time", "20", m.name], { timeoutMs: 40_000 }); },
    async close(m) { await this.sleep(m); },
    async kill(m) { await docker(["kill", m.name], { okCodes: [0, 1] }); },
    async alive(m) { const c = await inspect(m.name); return !!(c && c.State.Running); },
    address,
    async list() { return (await docker(["ps", "-a", "--filter", "label=" + LABEL, "--format", "{{.Names}} {{.State}}"])).out.trim().split("\n").filter(Boolean).map((l) => { const [name, st] = l.split(" "); return { name, running: st === "running" }; }); },
    hasImage: () => true, // (one that is gone from Docker can't be started, and that is said)
    async renew(m, how) {
      await docker(["rm", "-f", m.name], { okCodes: [0, 1] });
      if (how === "reset") await inImage(m, ["find", "/data", "-mindepth", "1", "-maxdepth", "1", "!", "-name", "work", "!", "-name", "browser", "!", "-name", "chats", "!", "-name", ".hub.json", "-exec", "rm", "-rf", "{}", "+"]);
      // (Coder's: in each chat's folder too, its project, its git and its memory stay.)
      if (how === "reset" && m.kind === "coder") await inImage(m, ["sh", "-c", KEEP_CHATS]);
      await readImage();
      await make(m);
    },
    async remove(m) {
      await docker(["rm", "-f", m.name], { okCodes: [0, 1] });
      await docker(["volume", "rm", "-f", m.name + "-data"]);
      await docker(["network", "rm", boxNet(m.slot).name], { okCodes: [0, 1] });
    },
    /** Which of these addresses can be opened from inside (the self-check). */
    async probe(m, to) { return JSON.parse((await docker(["exec", m.name, "node", "-e", PROBE, JSON.stringify(to)], { timeoutMs: 60_000 })).out); },
    async copyOut(m, stream) { await pipe("docker", ["run", "--rm", "--network", "none", "--entrypoint", "tar", "--mount", "type=volume,source=" + m.name + "-data,target=/data,readonly", config.image, "-C", "/data", "-cf", "-", "."], { to: stream }); },
    async copyIn(m, stream) {
      if (!(await inspect(m.name))) await make(m);
      await inImage(m, ["find", "/data", "-mindepth", "1", "-delete"]);
      await pipe("docker", ["run", "--rm", "-i", "--network", "none", "--entrypoint", "tar", "--mount", "type=volume,source=" + m.name + "-data,target=/data", config.image, "-C", "/data", "-xpf", "-"], { from: stream });
    },
  };
}
