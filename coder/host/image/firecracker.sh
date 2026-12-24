#!/usr/bin/env bash
# Firecracker, the program that runs each computer: this version, from the project's own release, taken only when it is exactly
# this file. The one before is kept beside it.
#   sudo ./firecracker.sh           puts it in place (build-rootfs.sh does too); computers use it from their next start
#   sudo ./firecracker.sh --back    puts the one before in its place again
# After either: sudo gloopy-host check --boot tries it with a practice computer.
set -euo pipefail
version=1.19.0 # (2026-12-24; supported until 2027-06-16: docs/RELEASE_POLICY.md in its repository)
pack=400ed33374acad0ab938d0462bfcc4b86a972ea0ae36c8caaab2cf9dc9df5d4a
file=2f356bb4eeb6b2a2d7985825f68d88025a15d61b3018143c641c692de9da7c7a
at=${FIRECRACKER_AT:-/usr/local/bin/firecracker}
is() { echo "$1  $2" | sha256sum -c --status 2>/dev/null; }
if [ "${1:-}" = --back ]; then
  [ -s "$at.before" ] || { echo "there is no earlier Firecracker here" >&2; exit 1; }
  mv "$at.before" "$at"; "$at" --version | head -1; exit 0
fi
[ "$(uname -m)" = x86_64 ] || { echo "only for x86_64 processors (the checksums are for it)" >&2; exit 1; }
if is "$file" "$at"; then chmod 755 "$at"; echo "Firecracker $version is here already."; exit 0; fi
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
curl -fsSL "https://github.com/firecracker-microvm/firecracker/releases/download/v$version/firecracker-v$version-x86_64.tgz" -o "$work/pack.tgz"
is "$pack" "$work/pack.tgz" || { echo "the download is not the file expected: stopped, nothing changed" >&2; exit 1; }
tar -xzf "$work/pack.tgz" -C "$work" --no-same-owner "release-v$version-x86_64/firecracker-v$version-x86_64"
new="$work/release-v$version-x86_64/firecracker-v$version-x86_64"
is "$file" "$new" || { echo "the program in it is not the one expected: stopped, nothing changed" >&2; exit 1; }
[ ! -s "$at" ] || cp -p "$at" "$at.before"
# (Beside it, then in its place: a computer that is running keeps the file it started with.)
install -m 755 "$new" "$at.new"; mv "$at.new" "$at"
echo "$("$at" --version | head -1) is in place."
