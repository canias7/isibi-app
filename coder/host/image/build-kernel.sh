#!/usr/bin/env bash
# The computers' kernel: Linux 6.1 from kernel.org, with the Firecracker project's own guest configuration
# (kernel/firecracker-guest-6.1.config, from its version 1.12.0) and the few options it leaves out and a chat needs
# (kernel/gofarther.config). The ready-made kernel in Firecracker's test bucket has no TUN device, so a chat with Full internet
# could run nothing.
#   build-rootfs.sh runs this. By itself: ./build-kernel.sh FILE     (about 10 minutes on 8 cores; about 4 GB while it works)
# It is compiled in a container of its own, from a source taken only when it is exactly the one expected. Set KERNEL_HERE=1 to
# compile without Docker (gcc, make, flex, bison, bc, perl, xz-utils, libelf-dev and libssl-dev must be there).
set -euo pipefail
out=${1:?say where the kernel goes}
here=$(cd "$(dirname "$0")" && pwd)
version=6.1.196
sha=b344a808ebdd09b5fe3395c21f26b11db7579f3d424e2688e49b75d93d202e5c   # kernel.org's sha256sums.asc
[ "$(uname -m)" = x86_64 ] || { echo "only for x86_64 processors" >&2; exit 1; }
# What this kernel is made of: with the same recipe, it is not built again.
recipe=$(cat "$here/build-kernel.sh" "$here/kernel/firecracker-guest-6.1.config" "$here/kernel/gofarther.config" | sha256sum | cut -c1-64)
if [ -s "$out" ] && [ "$(sed -n 1p "$out.recipe" 2>/dev/null)" = "$recipe" ] && [ "$(sed -n 2p "$out.recipe")" = "$(sha256sum < "$out" | cut -c1-64)" ]; then
  echo "The kernel is already built (Linux $version)."; exit 0
fi
work=$(mktemp -d "${TMPDIR:-/var/tmp}/kernel.XXXXXX"); trap 'rm -rf "$work"' EXIT
echo "Building the computers' kernel (Linux $version): this takes a while, the first time only."
curl -fsSL "https://cdn.kernel.org/pub/linux/kernel/v6.x/linux-$version.tar.xz" -o "$work/linux.tar.xz"
echo "$sha  $work/linux.tar.xz" | sha256sum -c --status || { echo "the kernel's source is not the file expected: stopped" >&2; exit 1; }
cp "$here/kernel/firecracker-guest-6.1.config" "$work/base.config"; cp "$here/kernel/gofarther.config" "$work/more.config"
cat > "$work/make.sh" <<'S'
set -eu
cd "$1"; mkdir linux; tar -xJf linux.tar.xz -C linux --strip-components=1; cd linux
cat ../base.config ../more.config > .config
export KBUILD_BUILD_USER=gofarther KBUILD_BUILD_HOST=host KBUILD_BUILD_TIMESTAMP=1970-01-01
make -s olddefconfig
# (An option that needs one which is off would go without a word: each is looked for.)
grep '^CONFIG_' ../more.config | while read -r want; do grep -qx "$want" .config || { echo "the kernel did not take $want" >&2; exit 1; }; done
make -s -j"${JOBS:-$(nproc)}" vmlinux
strip --strip-debug vmlinux; cp vmlinux .config ..
S
if [ "${KERNEL_HERE:-}" = 1 ]; then sh "$work/make.sh" "$work"
else
  docker build -q -t gofarther-kernel-tools - <<'D' >/dev/null
FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends gcc make flex bison bc perl xz-utils libelf-dev libssl-dev && rm -rf /var/lib/apt/lists/*
D
  docker run --rm --network none -e JOBS="${JOBS:-$(nproc)}" -v "$work:/work" gofarther-kernel-tools sh /work/make.sh /work
fi
install -m 644 "$work/.config" "$out.config"
install -m 644 "$work/vmlinux" "$out.new"
{ echo "$recipe"; sha256sum < "$out.new" | cut -c1-64; } > "$out.recipe"; chmod 644 "$out.recipe"
mv "$out.new" "$out"
echo "The kernel is ready: $out"
