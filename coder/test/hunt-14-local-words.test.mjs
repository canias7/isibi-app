// On the person's own computer: everyday commands were refused because a word in them is also the name of a disk tool or of a browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { wipeWhy, handsWhy } from "../container/gloopy-local.mjs";

test("an ordinary word is not a disk tool; the disk tools are still refused", () => {
  for (const c of ["grep gpt notes.md", "echo we parted ways", "pip install asr toolkit", "python ask.py gpt 4", "ls gpt models", "grep -rn nvme docs", "parted --version"]) assert.equal(wipeWhy(c), "", c);
  for (const c of ["gpt destroy disk2", "gpt -f destroy /dev/disk2", "sudo parted /dev/sda mklabel gpt", "parted -s $DISK mklabel gpt", "D=/dev/sda; parted ${D} rm 1", "/usr/sbin/asr restore x", "asr --source a.dmg --target /Volumes/X --erase", "nvme format /dev/nvme0n1", "nvme sanitize x", "bash -c 'gpt destroy x'", "echo y | sgdisk -Z /dev/sda", "sudo -n fdisk /dev/sda", "wipefs -a x", "xargs parted -s"]) assert.ok(wipeWhy(c), c);
});

test("a name that ends in a browser's, or a port, is not the person's browser; their browser is still left alone", () => {
  for (const c of ["docker run --name media -p 8080:80 nginx", "docker run --name knowledge -p 3000:3000 app", "docker run --name edge -p 80:80 nginx", "node media.mjs --profile fast"]) assert.equal(handsWhy(c), "", c);
  for (const c of ["google-chrome --profile-directory=Default", "firefox -P work", "firefox --profile /home/me/p", "open -a 'Google Chrome' --args --user-data-dir=/x", "msedge.exe --profile-directory=x", "/usr/bin/chromium --remote-debugging-port=9222"]) assert.ok(handsWhy(c), c);
});
