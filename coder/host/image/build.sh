#!/usr/bin/env bash
# Builds Gloopy's computer: ./build.sh [full|small]   (full: about 7 GB and half an hour the first time)
# Needs Docker. For the microvm driver, run ./build-rootfs.sh after it.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
kind=${1:-full}
case "$kind" in full) base=full ;; small) base=core ;; *) echo "say full or small" >&2; exit 2 ;; esac
image=${GLOOPY_IMAGE:-gloopy-computer:latest}
# (Ubuntu's docker.io comes without it, and the build stopped half way, at the first COPY --chmod.)
docker buildx version >/dev/null 2>&1 || { echo "Docker's builder is missing: sudo apt install -y docker-buildx" >&2; exit 1; }
docker build --build-arg CODER_IMAGE="$base" -t gofarther-computer-base:latest "$here/../../container"
docker build --build-arg BASE=gofarther-computer-base:latest -t "$image" "$here"
echo "Built $image ($kind)."
