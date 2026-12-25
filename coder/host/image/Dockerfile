# GLOOPY'S COMPUTER ON YOUR OWN MACHINE (2026-12-24): Coder's machine image (coder/container/Dockerfile) with what it needs to
# be one of the host's computers. Built by image/build.sh, which builds the base first:
#
#   small  the base's "core" and a browser: enough for Gloopy to browse, write and run scripts
#   full   the base's "full": languages, databases, Office and PDF tools, a browser. The one for real use.
ARG BASE=gofarther-computer-base:latest
FROM ${BASE}
USER root
# tini: the first process of the microVM. The rest: its disk, its network and a clean end.
RUN apt-get update && apt-get install -y --no-install-recommends tini e2fsprogs iproute2 util-linux uidmap slirp4netns && rm -rf /var/lib/apt/lists/*
# The browser, when the base has none (small).
RUN set -eu; if ! [ -d /opt/pw-browsers ]; then \
      npm install -g --no-fund --no-audit playwright && npm cache clean --force; \
      PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers playwright install --with-deps chromium; rm -rf /var/lib/apt/lists/*; \
    fi
# ITS DESKTOP (2026-12-24, /app/gloopy-screen.mjs): a virtual screen, a light window manager and panel, and the everyday
# programs: files, terminal, text editor, Writer, Calc and Impress, a PDF viewer and a picture viewer. ffmpeg makes the screen's pictures.
RUN apt-get update && apt-get install -y --no-install-recommends \
      xvfb xauth x11-utils x11-xserver-utils xdotool wmctrl xsel openbox tint2 ffmpeg \
      pcmanfm lxterminal mousepad mupdf gpicview adwaita-icon-theme fonts-dejavu-core fonts-liberation \
      libreoffice-writer libreoffice-calc libreoffice-impress libreoffice-gtk3 \
    && rm -rf /var/lib/apt/lists/*
# (What X refuses its programs must not end them: guest/x-quiet.c. The small base has no compiler of its own.)
COPY guest/x-quiet.c /tmp/x-quiet.c
RUN set -eu; had=1; command -v gcc >/dev/null || { had=0; apt-get update; apt-get install -y --no-install-recommends gcc libc6-dev; }; \
    gcc -shared -fPIC -O2 -Wall -o /usr/local/lib/gloopy-x-quiet.so /tmp/x-quiet.c -ldl; rm /tmp/x-quiet.c; \
    if [ "$had" = 0 ]; then apt-get purge -y --auto-remove gcc libc6-dev; rm -rf /var/lib/apt/lists/*; fi
# ("full" here means: this machine has a browser. The machine's code asks nothing else of it.)
ENV CODER_IMAGE=full GLOOPY_SCREEN=on NODE_ENV=production
COPY --chmod=0755 guest/init /sbin/gloopy-init
COPY guest/agent.mjs guest/code-updates.mjs guest/mate-code.mjs /opt/gloopy/
# WHAT CHECKS NEWER CODE (code-updates.mjs) with the desktop app's own checks and the public key it carries: root's, and only ever from here.
COPY --from=desktop agent-ota.js agent-signing-key.js /opt/gloopy/
# (Firecracker's kernels know the older iptables only.)
RUN mkdir -p /data && update-alternatives --set iptables /usr/sbin/iptables-legacy && update-alternatives --set ip6tables /usr/sbin/ip6tables-legacy
# Which code this image has, and its date: newer code from the website must be later than it.
ARG CODE_VERSION=unknown
ARG CODE_MADE=0
RUN printf '{"version":"%s","made":%s}\n' "$CODE_VERSION" "$CODE_MADE" > /opt/gloopy/code.json && chown -R root:root /opt/gloopy && chmod -R u=rwX,go=rX /opt/gloopy
# As a container (the owner's own trials) it runs the machine's code directly; as a microVM, /sbin/gloopy-init starts it.
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "/app/server.mjs"]
