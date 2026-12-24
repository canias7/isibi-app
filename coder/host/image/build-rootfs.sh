#!/usr/bin/env bash
# The microVMs' system, made from the Docker image build.sh built: one read-only disk every computer shares, and the kernel
# (build-kernel.sh: built here the first time, about 10 minutes on 8 cores).
#   sudo ./build-rootfs.sh        (needs Docker, about 20 GB free for the full image while it works)
# Computers take the new system the next time they start; their files and browser sign-ins are on their own disks.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "run this with sudo" >&2; exit 1; }
image=${GLOOPY_IMAGE:-gloopy-computer:latest}
to=${GLOOPY_DATA:-/var/lib/gloopy}/system
ci=https://s3.amazonaws.com/spec.ccfc.min/firecracker-ci/v1.13/x86_64
[ "$(uname -m)" = x86_64 ] || { echo "only for x86_64 processors (the checksums below are for it)" >&2; exit 1; }
mkdir -p "$to"
"$(cd "$(dirname "$0")" && pwd)/build-kernel.sh" "$to/vmlinux"
# Firecracker, from the Firecracker project's own test bucket, taken only when it is exactly this one.
fetch() { # address sha256 file mode
  if ! echo "$2  $3" | sha256sum -c --status 2>/dev/null; then
    curl -fsSL "$1" -o "$3.new"; echo "$2  $3.new" | sha256sum -c --status || { rm -f "$3.new"; echo "$1 is not the file expected: stopped" >&2; exit 1; }
    mv "$3.new" "$3"
  fi
  chmod "$4" "$3"
}
fetch "$ci/firecracker/firecracker-v1.12.0" 6ba205fa2f1ccad95848515deaee59e7750d38b7a0a49c5c805cd3097ab9f368 /usr/local/bin/firecracker 755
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
  chmod 644 "$work/system.ext4"; mv "$work/system.ext4" "$to/$id.ext4"
fi
printf '%s' "$id" > "$to/current.new"; chmod 644 "$to/current.new"; mv "$to/current.new" "$to/current"
echo "The computers' system is $id. Old ones in $to can be deleted once every computer has started again."
