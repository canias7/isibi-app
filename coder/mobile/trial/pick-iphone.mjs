// The iPhone of a trial run: made new in the simulator, on the newest iOS this Xcode (its SDK's version, $1) can build for. Prints its id.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
const num = (v) => String(v).split(".").map(Number), cmp = (a, b) => { for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0); return 0; };
/** The runtime and the kind of iPhone, from what `simctl list -j` says. */
export function pick(list, sdk) {
  const top = num(sdk), all = (list.runtimes || []).filter((r) => r.isAvailable && /iOS/.test(r.platform || r.name)).sort((a, b) => cmp(num(b.version), num(a.version)));
  const run = all.find((r) => cmp(num(r.version).slice(0, 2), top.slice(0, 2)) <= 0) || all[0]; if (!run) throw new Error("no iOS simulator on this Mac");
  const can = (run.supportedDeviceTypes || []).filter((d) => /^iPhone/.test(d.name)), kind = ["iPhone 17", "iPhone 16", "iPhone 15"].map((n) => can.find((d) => d.name === n)).find(Boolean) || can[0]; if (!kind) throw new Error("no iPhone for " + run.name);
  return { runtime: run.identifier, type: kind.identifier, name: kind.name + ", " + run.name };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const p = pick(JSON.parse(execFileSync("xcrun", ["simctl", "list", "-j"], { encoding: "utf8", maxBuffer: 64e6 })), process.argv[2]); console.error(p.name);
  process.stdout.write(execFileSync("xcrun", ["simctl", "create", "Trial", p.type, p.runtime], { encoding: "utf8" }).trim());
}
