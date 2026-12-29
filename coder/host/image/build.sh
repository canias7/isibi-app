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
# (Ubuntu renews its image about each month. Asked for first, so a new one builds the programs on it again, with their fixes: Docker
# would go on using what it built before for as long as our own recipe stays the same.)
docker pull -q ubuntu:24.04 >/dev/null || echo "Ubuntu's newest image could not be fetched: built on the one from before."
docker build --build-arg CODER_IMAGE="$base" -t gofarther-computer-base:latest "$here/../../container"
# (The commit of this code and its date, in ms. Under sudo the folder is another user's, which git refuses unless told.)
code() { git -c safe.directory='*' -C "$here" log -1 --abbrev=12 --format="$1" 2>/dev/null || true; }
version=$(code %h); made=$(code %ct)
docker build --build-arg BASE=gofarther-computer-base:latest --build-arg CODE_VERSION="${version:-unknown}" --build-arg CODE_MADE="${made:-0}000" \
  --build-context desktop="$here/../../desktop" -t "$image" "$here"
echo "Built $image ($kind), with the code ${version:-unknown}."
grep -q '^const AGENT_PUBLIC_KEY = ""' "$here/../../desktop/agent-signing-key.js" && echo "NOTE: there is no signing key in this code yet, so its computers will not take newer code by themselves (coder/README.md, \"Signed agent updates\"). Build again once it is there."
exit 0
