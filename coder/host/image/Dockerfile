# GLOOPY'S COMPUTER ON YOUR OWN MACHINE (2026-12-24): Coder's machine image (coder/container/Dockerfile) with what it needs to
# be one of the host's computers. Built by image/build.sh, which builds the base first:
#
#   small  the base's "core" and a browser: enough for Gloopy to browse, write and run scripts
#   full   the base's "full": languages, databases, Office and PDF tools, a browser. The one for real use.
ARG BASE=gofarther-computer-base:latest
FROM ${BASE}
USER root
# tini: the first process of the microVM. The rest: its disk, its network and a clean end.
RUN apt-get update && apt-get install -y --no-install-recommends tini e2fsprogs iproute2 util-linux uidmap && rm -rf /var/lib/apt/lists/*
# The browser, when the base has none (small).
RUN set -eu; if ! [ -d /opt/pw-browsers ]; then \
      npm install -g --no-fund --no-audit playwright && npm cache clean --force; \
      PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers playwright install --with-deps chromium; rm -rf /var/lib/apt/lists/*; \
    fi
# ("full" here means: this machine has a browser. The machine's code asks nothing else of it.)
ENV CODER_IMAGE=full NODE_ENV=production
COPY --chmod=0755 guest/init /sbin/gloopy-init
COPY guest/agent.mjs /opt/gloopy/agent.mjs
# (Firecracker's kernels know the older iptables only.)
RUN mkdir -p /data && update-alternatives --set iptables /usr/sbin/iptables-legacy && update-alternatives --set ip6tables /usr/sbin/ip6tables-legacy
# As a container (the owner's own trials) it runs the machine's code directly; as a microVM, /sbin/gloopy-init starts it.
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "/app/server.mjs"]
