// GLOOPY'S HOST: WHAT A COMPUTER MAY REACH (2026-12-24): the public internet, and nothing else. Not this machine, not
// another computer, not the home network, not a cloud's own service addresses. Made here as text and loaded once by root
// (gloopy-net.service, `gloopy-host net`), before any computer can start: without the mark that service leaves, no driver
// starts one.
//
// Every computer's link begins with "gl-": gl-t<slot> for a microVM's, gl-c<slot> for a container's. IPv6 is not given to
// them at all, and is dropped too.
import { createHash } from "node:crypto";

/** Addresses that are not the public internet (IANA's special-purpose list), with the home and cloud ranges. */
export const PRIVATE4 = Object.freeze(["0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12", "192.0.0.0/24", "192.0.2.0/24", "192.88.99.0/24", "192.168.0.0/16", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "224.0.0.0/4", "240.0.0.0/4"]);
/** Each microVM's own small network (4 addresses): 10.201.<slot>.1 is this machine's end, .2 the computer. */
export const vmNet = (slot) => {
  if (!Number.isInteger(slot) || slot < 1 || slot > 250) throw new Error("no such slot: " + slot);
  return { tap: "gl-t" + slot, host: "10.201." + slot + ".1", guest: "10.201." + slot + ".2", mask: "255.255.255.252", bits: 30, mac: "02:67:6c:00:00:" + slot.toString(16).padStart(2, "0") };
};
/** Containers' networks: 10.202.<slot>.0/24. */
export const boxNet = (slot) => ({ bridge: "gl-c" + slot, name: "gloopy-net-" + slot, subnet: "10.202." + slot + ".0/24" });

/**
 * The rules (nftables). They sit before Docker's own and any other firewall's (priority -150 and -10), and a drop there is
 * final. `publicHost`: this machine's own public addresses, when it has any (a rented server), also refused.
 */
export function rules({ publicHost = [] } = {}) {
  const extra = publicHost.filter((x) => /^\d{1,3}(\.\d{1,3}){3}$/.test(x));
  return `table inet gloopy
delete table inet gloopy
table inet gloopy {
  # The home's own address on the internet, put in by 'gloopy-host home': many routers answer there from inside, with their
  # settings page.
  set home { type ipv4_addr; }
  set not_public { type ipv4_addr; flags interval; elements = { ${[...PRIVATE4, ...extra].join(", ")} } }

  # A computer answers this machine; it never starts anything with it (its services, its tunnel, its other programs).
  chain in { type filter hook input priority -10; policy accept;
    iifname "gl-*" ct state established,related accept
    iifname "gl-*" counter drop
  }
  # From a computer: only out to public addresses. Not to another computer's link, no IPv6, no mail port (spam).
  chain across { type filter hook forward priority -10; policy accept;
    iifname "gl-*" meta nfproto ipv6 counter drop
    iifname "gl-*" oifname "gl-*" counter drop
    iifname "gl-*" ip daddr @not_public counter drop
    iifname "gl-*" ip daddr @home counter drop
    iifname "gl-*" tcp dport 25 counter drop
    iifname "gl-*" accept
    # To a computer: only answers. Nothing outside reaches one.
    oifname "gl-*" ct state established,related accept
    oifname "gl-*" counter drop
  }
  # A computer can't pretend to be another address.
  chain first { type filter hook prerouting priority -150; policy accept;
    iifname "gl-t*" ip saddr != 10.201.0.0/16 counter drop
    iifname "gl-t*" ip6 version 6 counter drop
    iifname "gl-*" fib saddr . iif oif missing counter drop
  }
  chain out { type nat hook postrouting priority 100; policy accept;
    ip saddr 10.201.0.0/16 oifname != "gl-*" masquerade
  }
}
`;
}
/**
 * LIMITS (2026-12-24), in a table of their own, so that a kernel without the parts they need still gets every wall above.
 * For each computer: how many connections it has open at once and how many new ones it makes a second (scans, floods; and this
 * machine's one table of connections, which all computers share). Nothing with a normal life on the internet uses the
 * ports refused here: they are Windows' file sharing and old remote control, what worms look for from home addresses.
 */
export const ABUSE_TCP = Object.freeze(["23", "135", "137-139", "445", "2323", "3389", "7547", "37215", "52869"]), ABUSE_UDP = Object.freeze(["19", "137-138", "1900", "3702"]);
export function limitRules({ openConnections = 4000, newConnections = 100 } = {}) {
  return `table inet gloopy_limits
delete table inet gloopy_limits
table inet gloopy_limits {
  set open4 { type ipv4_addr; size 1024; flags dynamic; }
  set fresh4 { type ipv4_addr; size 1024; flags dynamic,timeout; timeout 1m; }
  chain across { type filter hook forward priority -9; policy accept;
    iifname != "gl-*" accept
    ct state established,related accept
    ct state invalid counter drop
    tcp dport { ${ABUSE_TCP.join(", ")} } counter drop
    udp dport { ${ABUSE_UDP.join(", ")} } counter drop
${newConnections ? "    update @fresh4 { ip saddr limit rate over " + newConnections + "/second burst " + newConnections * 10 + " packets } counter drop\n" : ""}${openConnections ? "    add @open4 { ip saddr ct count over " + openConnections + " } counter drop\n" : ""}  }
}
`;
}
/** The home's address on the internet, or "" when it can't be told. (Cloudflare's own page on the website's address says it.) */
export function homeAddress(text) {
  const a = (/^ip=(\d{1,3}(?:\.\d{1,3}){3})$/m.exec(String(text)) || [])[1] || "";
  return a && a.split(".").every((n) => Number(n) < 256) && !PRIVATE4.some((c) => inside(a, c)) ? a : "";
}
const num4 = (a) => a.split(".").reduce((n, x) => n * 256 + Number(x), 0);
const inside = (a, cidr) => { const [b, bits] = cidr.split("/"), size = 2 ** (32 - Number(bits)); return Math.floor(num4(a) / size) === Math.floor(num4(b) / size); };
/** The home's address put in the rules, in place of the one before. */
export const homeRules = (address) => "flush set inet gloopy home\nadd element inet gloopy home { " + address + " }\n";
/**
 * The home's address put in, every ten minutes. When the rules themselves are gone from this machine (another program that reloads
 * its firewall empties everybody's), all of them are loaded again with it. → true when they were. (2026-12-29)
 */
export async function putHome(address, { run, limits = limitRules(), nft = NFT } = {}) {
  try { await run(...nft, { input: homeRules(address) }); return false; } catch { /* no such table: the rules are gone */ }
  await run(...nft, { input: rules() + homeRules(address) });
  await run(...nft, { input: limits }).catch(() => {});
  return true;
}
export const rulesId = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16);

/**
 * Rules given to nft. (Through 'cat': Node hands a program its input by a socket, and Ubuntu 24.04's nft 1.0.9 refuses to read
 * from anything but a file or a pipe: "Not a regular file". Found 2026-12-24; without the rules no computer starts.)
 */
export const NFT = Object.freeze(["sh", Object.freeze(["-c", "cat | nft -f -"])]);
/** What root runs once at every start of the machine: [command, args, stdin?, { soft: true } when the rest goes on without it]. `user(slot)`: who owns a microVM's link. */
export function setupSteps({ slots, driver, runDir, user = (n) => "gloopy-vm" + n, text = rules(), limits = limitRules() }) {
  const steps = [[...NFT, text], ["sh", ["-c", `rm -f ${runDir}/net-limits; ${NFT[1][1]} && mkdir -p ${runDir} && printf %s ${rulesId(limits)} > ${runDir}/net-limits && chmod 644 ${runDir}/net-limits`], limits, { soft: true }], ["sysctl", ["-qw", "net.ipv4.ip_forward=1"]]];
  if (driver === "microvm") for (let n = 1; n <= slots; n++) {
    const v = vmNet(n);
    steps.push(["sh", ["-c", `ip link show ${v.tap} >/dev/null 2>&1 || ip tuntap add dev ${v.tap} mode tap user ${user(n)}`]]);
    steps.push(["sysctl", ["-qw", `net.ipv6.conf.${v.tap}.disable_ipv6=1`]]);
    steps.push(["ip", ["addr", "replace", v.host + "/" + v.bits, "dev", v.tap]]);
    steps.push(["ip", ["link", "set", v.tap, "up"]]);
  }
  // (Docker on the same machine refuses everything it didn't set up itself: the microVMs' links are let through its rules. The
  // rules above were read first, and what they drop stays dropped.)
  if (driver === "microvm") steps.push(["sh", ["-c", "if iptables -nL DOCKER-USER >/dev/null 2>&1; then for r in '-i gl-t+' '-o gl-t+ -m conntrack --ctstate RELATED,ESTABLISHED'; do iptables -C DOCKER-USER $r -j ACCEPT 2>/dev/null || iptables -I DOCKER-USER $r -j ACCEPT; done; fi"]]);
  // (The mark last: it says all of the above worked.)
  steps.push(["sh", ["-c", `mkdir -p ${runDir} && printf %s ${rulesId(text)} > ${runDir}/net-ready && chmod 644 ${runDir}/net-ready`]]);
  return steps;
}
