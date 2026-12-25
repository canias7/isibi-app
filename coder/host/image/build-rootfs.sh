#!/usr/bin/env bash
# The microVMs' system, made from the Docker image build.sh built: one read-only disk every computer shares, and the kernel
# (build-kernel.sh: built here the first time, about 10 minutes on 8 cores).
#   GLOOPY_NEXT=1: only made and named in `next`; `gloopy-host update` tries it before anybody gets it.
#   sudo ./build-rootfs.sh        (needs Docker, about 20 GB free for the full image while it works)
# Computers take the new system the next time they start; their files and browser sign-ins are on their own disks.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "run this with sudo" >&2; exit 1; }
image=${GLOOPY_IMAGE:-gloopy-computer:latest}
to=${GLOOPY_DATA:-/var/lib/gloopy}/system
[ "$(uname -m)" = x86_64 ] || { echo "only for x86_64 processors (the checksums below are for it)" >&2; exit 1; }
mkdir -p "$to"
# (The next one beside the one in use: no computer starts with a kernel the practice computer has not started with.)
kernel="$to/vmlinux"
if [ "${GLOOPY_NEXT:-}" = 1 ]; then
  kernel="$to/next.vmlinux"; rm -f "$kernel" "$kernel.recipe" "$kernel.config"
  for f in "" .recipe .config; do [ ! -s "$to/vmlinux$f" ] || cp -p "$to/vmlinux$f" "$kernel$f"; done
fi
"$(cd "$(dirname "$0")" && pwd)/build-kernel.sh" "$kernel"
"$(cd "$(dirname "$0")" && pwd)/firecracker.sh"
id=$(docker image inspect --format '{{.Id}}' "$image" | sed 's/^sha256://' | cut -c1-16)
[ -n "$id" ] || { echo "$image is not built yet: run build.sh" >&2; exit 1; }
if [ ! -s "$to/$id.ext4" ]; then
  work=$(mktemp -d "$to/build.XXXXXX"); box=""
  trap 'rm -rf "$work"; [ -z "$box" ] || docker rm -f "$box" >/dev/null' EXIT
  box=$(docker create "$image")
  # (Unpacked inside a container of its own, with no network: nothing in it is ever laid out on this machine.)
  docker export "$box" | docker run --rm -i --network none -v "$work:/out" --entrypoint /bin/sh "$image" -euc '
    mkdir /unpacked; tar -x --numeric-owner -C /unpacked
    mkdir -p /unpacked/data /unpacked/proc /unpacked/sys /unpacked/dev /unpacked/run /unpacked/tmp
    truncate -s $(($(du -sm /unpacked | cut -f1) * 115 / 100 + 300))M /out/system.ext4
    mkfs.ext4 -q -m 0 -d /unpacked /out/system.ext4'
  # (On the disk itself before it has its name: a power cut must not leave half a system that looks whole.)
  chmod 644 "$work/system.ext4"; sync "$work/system.ext4"; mv "$work/system.ext4" "$to/$id.ext4"
fi
sync "$to"
name() { printf '%s' "$2" > "$to/$1.new"; chmod 644 "$to/$1.new"; mv "$to/$1.new" "$to/$1"; }
if [ "${GLOOPY_NEXT:-}" = 1 ]; then name next "$id"; echo "The next system is $id."; exit 0; fi
was=$(cat "$to/current" 2>/dev/null || true); { [ -z "$was" ] || [ "$was" = "$id" ]; } || name before "$was"
name current "$id"
echo "The computers' system is $id. Old ones are deleted by themselves (gloopy-host tidy)."
