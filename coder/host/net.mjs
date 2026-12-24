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
export const rulesId = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16);

/** What root runs once at every start of the machine: [command, args, stdin?]. `user(slot)`: who owns a microVM's link. */
export function setupSteps({ slots, driver, runDir, user = (n) => "gloopy-vm" + n, text = rules() }) {
  const steps = [["nft", ["-f", "-"], text], ["sysctl", ["-qw", "net.ipv4.ip_forward=1"]]];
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
