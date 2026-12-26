#!/usr/bin/env bash
# Sets up this Linux machine as Gloopy's host. Run again after an update or a change of maxComputers or a computer's size:
#   sudo ./install.sh
# It makes the users, the folders and the services, and copies this program to /opt/gloopy. It starts nothing and types no
# secret. For the microvm driver (the default).
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "run this with sudo" >&2; exit 1; }
here=$(cd "$(dirname "$0")" && pwd); coder=$(dirname "$here")
for c in node nft ip systemctl fallocate curl; do command -v "$c" >/dev/null || { echo "$c is missing: see README.md, step 2" >&2; exit 1; }; done
[ -d /run/systemd/system ] || { echo "systemd is not running (on WSL: README.md, step 1)" >&2; exit 1; }
# (From an older folder than the one the updates use, the program here would become an old one.)
from=$(cat /etc/gloopy/source 2>/dev/null || true); root=$(dirname "$coder")
if [ "${GLOOPY_FROM_HERE:-}" != 1 ] && [ -n "$from" ] && [ "$from" != "$root" ] && [ -e "$from/coder/host/install.sh" ]; then
  case "$here" in /opt/*) ;; *) echo "This host is kept up to date from $from, not from here. After a change of settings: sudo gloopy-host install. To install this folder's code all the same: sudo GLOOPY_FROM_HERE=1 ./install.sh" >&2; exit 1 ;; esac
fi
id gloopy >/dev/null 2>&1 || useradd --system --home-dir /var/lib/gloopy --no-create-home --shell /usr/sbin/nologin gloopy
getent group kvm >/dev/null || groupadd --system kvm
# The program, owned by root: what runs can't change it.
rm -rf /opt/gloopy.new; mkdir -p /opt/gloopy.new/coder/container
cp -r "$here" /opt/gloopy.new/coder/host; cp -r "$coder/src" /opt/gloopy.new/coder/src; cp "$coder"/container/*.mjs /opt/gloopy.new/coder/container/
# (The public key newer code is checked with: only so that `health` can say whether there is one.)
mkdir -p /opt/gloopy.new/coder/desktop; cp "$coder/desktop/agent-signing-key.js" /opt/gloopy.new/coder/desktop/
printf '{"type":"module","private":true}\n' > /opt/gloopy.new/coder/package.json
chown -R root:root /opt/gloopy.new; chmod -R u=rwX,go=rX /opt/gloopy.new
# (The settings read by the new program before it takes the old one's place: a wrong one stops here, with nothing changed.
# Any kind of computer can get any slot, so each slot's limit is the biggest kind's.)
sizes=$(cd /opt/gloopy.new/coder/host && node --input-type=module -e 'import { loadConfig } from "/opt/gloopy.new/coder/host/config.mjs"; const c = loadConfig(), m = Object.values(c.machines); console.log(c.maxComputers + 1, Math.max(...m.map((x) => x.memoryMb)) + c.overheadMb, Math.max(...m.map((x) => x.cpus)), c.logsMb)')
read -r slots memory cpus logs <<< "$sizes"
[ -n "$logs" ] || { echo "the settings could not be read: nothing was changed" >&2; exit 1; }
# (The program before stays beside it: `gloopy-host update` goes back to it when the new one doesn't work.)
rm -rf /opt/gloopy.before; [ ! -d /opt/gloopy ] || mv /opt/gloopy /opt/gloopy.before; mv /opt/gloopy.new /opt/gloopy
printf '#!/bin/sh\nexec node /opt/gloopy/coder/host/main.mjs "$@"\n' > /usr/local/bin/gloopy-host; chmod 755 /usr/local/bin/gloopy-host
# Settings and secrets. (Never overwritten.)
install -d -m 755 /etc/gloopy
# (Where the project's folder is, for `gloopy-host update`.)
case "$here" in /opt/*) ;; *) dirname "$coder" > /etc/gloopy/source; chmod 644 /etc/gloopy/source ;; esac
[ -e /etc/gloopy/host.json ] || { printf '{\n}\n' > /etc/gloopy/host.json; chmod 644 /etc/gloopy/host.json; }
[ -e /etc/gloopy/secrets.env ] || { (umask 077; printf 'GLOOPY_HOST_SECRET=\nGLOOPY_BACKUP_KEY=\n' > /etc/gloopy/secrets.env); }
chown root:root /etc/gloopy/secrets.env; chmod 600 /etc/gloopy/secrets.env
# A user, a folder and a socket's place for each computer (one more than maxComputers: the self-check's).
install -d -m 755 -o gloopy -g gloopy /var/lib/gloopy /var/lib/gloopy/system
install -d -m 755 -o root -g root /var/lib/gloopy/vm
# (/dev/kvm for the kvm group: on WSL it is root's alone.)
# (/run/gloopy is root's, and the host's group may add its socket there: systemd refuses to make root's folder inside another user's.)
{ echo "z /dev/kvm 0660 root kvm -"; echo "d /run/gloopy 1775 root gloopy -"; echo "d /run/gloopy/vm 0755 root root -"; } > /etc/tmpfiles.d/gloopy.conf
# (Also of those made before maxComputers was made smaller: somebody's computer may be in one.)
for n in $({ seq 1 "$slots"; ls /var/lib/gloopy/vm; } | grep -E '^[0-9]{1,3}$' | sort -nu); do
  id "gloopy-vm$n" >/dev/null 2>&1 || useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "gloopy-vm$n"
  usermod -aG "gloopy-vm$n" gloopy
  install -d -m 2770 -o root -g "gloopy-vm$n" "/var/lib/gloopy/vm/$n"
  echo "d /run/gloopy/vm/$n 2770 root gloopy-vm$n -" >> /etc/tmpfiles.d/gloopy.conf
done
chown root:root /var/lib/gloopy/system
cp "$here"/systemd/gloopy-host.service "$here"/systemd/gloopy-net.service "$here"/systemd/gloopy-home.service "$here"/systemd/gloopy-home.timer "$here"/systemd/gloopy-tidy.service "$here"/systemd/gloopy-tidy.timer "$here/systemd/gloopy-vm@.service" /etc/systemd/system/
# (All logs of this machine together never take more than this.)
install -d /etc/systemd/journald.conf.d; printf '[Journal]\nSystemMaxUse=%sM\n' "$logs" > /etc/systemd/journald.conf.d/gloopy.conf; systemctl try-restart systemd-journald || true
install -d "/etc/systemd/system/gloopy-vm@.service.d"
# (Going to sleep writes the whole memory to a file, and what is on its way to the disk counts here too: without room for it
# Linux ends the computer half way. It is given back at once when anything else needs it, so no more memory is promised.)
printf '[Service]\nMemoryHigh=%sM\nMemoryMax=%sM\nCPUQuota=%s%%\n' $((memory + 1024)) $((memory + 3072)) $((cpus * 100 + 50)) > "/etc/systemd/system/gloopy-vm@.service.d/size.conf"
# (No computer may make computers of its own: Firecracker's own guide says so. Counts from the next start of this Linux.)
printf 'options kvm_intel nested=0\noptions kvm_amd nested=0\n' > /etc/modprobe.d/gloopy-kvm.conf
install -d /etc/polkit-1/rules.d; cp "$here/systemd/50-gloopy.rules" /etc/polkit-1/rules.d/50-gloopy.rules
systemd-tmpfiles --create /etc/tmpfiles.d/gloopy.conf
systemctl daemon-reload; systemctl enable gloopy-net.service gloopy-home.service gloopy-home.timer gloopy-tidy.timer gloopy-host.service >/dev/null
echo "Installed for $((slots - 1)) computers."
echo "Next: type the secrets into /etc/gloopy/secrets.env (sudo nano), then README.md step 5."
