# Gloopy's host

This program runs **Gloopy's computers** on your own Linux machine: one for each account, always there, working while the
person's laptop is closed. It is off until you do the steps below. gofarther.dev stays as it is until step 7.

> **What is tried and what is not.** The line, sleep and wake, the signed link, backups, and a whole run with a real
> computer as a Docker container were tried. **The Firecracker computers were not**: the machine this was written on has no
> KVM. Step 5 tries them on your PC. Let nobody but yourself use Gloopy until every line there says ok.

## How it works

- **A computer** has 4 processors, 8 GB of memory and a disk of up to 50 GB (it takes only what it uses). It is a small
  virtual machine (Firecracker) with a kernel of its own. The container driver (Docker) shares this machine's kernel, so it
  serves only the accounts in `ownerAccounts`: tests and your own trials.
- **Memory** is never promised twice. All awake computers together get 24 GB: three of Gloopy's, or one of 16 GB and one of
  8 GB. Each also costs about 0.4 GB, counted on top. At its start the host looks at what is really free, and gives out less
  if the PC doesn't have it (it says so in its log).
- **The line.** When all are in use, the next person sees "waiting for a computer" and their message is kept. First come,
  first served. An idle computer makes way after a minute.
- **Sleep** after 10 idle minutes, never during a job. A message, a schedule or a webhook wakes it.
- **Several chats, one computer.** One chat works at a time; the others wait their turn, first asked first.
- **A whole screen.** Each computer has a small desktop: files, terminal, text editor, office programs, viewers, and Gloopy's
  browser as a window on it. You can watch it live and take control from Gloopy's chat.
- **Schedules** need no timer in the cloud: the host asks the website every minute what is due. If the PC was off, a missed
  schedule runs once when it is back (unless it was off for more than a week). None runs twice.
- **When the PC is off,** chats can still be read, a message is kept, and it goes out when the PC is back.

## Setting it up

You need the PC with Windows 11 (22H2 or later) and virtualization on in its BIOS, and about 100 GB of free disk.
Commands go in the Ubuntu window unless it says PowerShell.

### 1. Ubuntu on Windows (WSL 2)

In PowerShell:

```
wsl --install -d Ubuntu-24.04
```

It asks for a username and a password: make them up and keep them. Then create the file `.wslconfig` in your Windows user
folder (`notepad $env:USERPROFILE\.wslconfig`):

```
[wsl2]
memory=28GB
nestedVirtualization=true
vmIdleTimeout=-1
```

`memory` must be 24 GB, plus each computer's extra, plus 2 GB for Ubuntu itself: 28 GB. **Windows needs at least 4 GB
besides, so the PC must have 32 GB or more.** With less, use a smaller `memory` and a smaller `totalMemoryMb` (step 4).

In Ubuntu, `/etc/wsl.conf` must have (Ubuntu 24.04 has it already):

```
[boot]
systemd=true
```

In PowerShell run `wsl --shutdown`, then open Ubuntu again. `ls /dev/kvm` must print `/dev/kvm`. If it doesn't,
virtualization is off in the BIOS or `nestedVirtualization` was not read.

**Keep it running.** Windows stops Ubuntu when nobody uses it, also with the lines above. In Windows' Task Scheduler make a
task that runs at log on: `wsl.exe -d Ubuntu-24.04 --exec sleep infinity`. In Windows' power settings, set the PC never to
sleep. After a Windows restart, Gloopy is back once somebody signs in to Windows.

### 2. Programs

```
sudo apt update && sudo apt install -y nftables iproute2 util-linux curl git docker.io polkitd
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
node -v     # v22 or later
```

Docker is needed only to build the computers' system. Don't add yourself to the `docker` group: that is the same as being
root. Use `sudo`.

### 3. Build the computer, then install

```
git clone https://github.com/canias7/isibi-app && cd isibi-app/coder/host
sudo ./image/build.sh           # about 7 GB and half an hour the first time
sudo ./image/build-rootfs.sh    # the computers' disk, their kernel and Firecracker, each checked by its checksum
sudo ./install.sh               # users, folders and services; starts nothing
```

### 4. Settings and secrets

`/etc/gloopy/host.json` holds only what you change; `config.mjs` lists every setting. On a PC with 16 GB, for example:

```
{ "totalMemoryMb": 8192 }
```

Sizes are kept by kind of computer: `{ "machines": { "gloopy": { "memoryMb": 6144 } } }`. After changing a size or
`maxComputers`, run `sudo ./install.sh` again.

Two secrets go into `/etc/gloopy/secrets.env` (`sudo nano /etc/gloopy/secrets.env`). Make each with
`openssl rand -hex 32`. Never send them to anybody, in a chat either.

| Name | What for |
|---|---|
| `GLOOPY_HOST_SECRET` | The website and this machine know each other by it. The same value goes to the website in step 7 |
| `GLOOPY_BACKUP_KEY` | Locks the backups. **Keep a copy somewhere else:** without it no backup can be opened |

### 5. Check it, then start it

```
sudo systemctl start gloopy-net
sudo gloopy-host check --boot
```

This makes one practice computer, and tries: starting it, the internet from inside, that it can **not** reach this PC, your
home network or other private addresses, sleep, and wake. Every line must say ok. Then:

```
sudo systemctl start gloopy-host
sudo gloopy-host status
journalctl -u gloopy-host -f     # what it is doing; never what is in a chat
```

### 6. The tunnel

The website reaches the PC through a Cloudflare tunnel. The PC connects out; no port is opened on your router.

1. Install `cloudflared` (Cloudflare's page "Downloads", the Ubuntu package).
2. `cloudflared tunnel login`, then `cloudflared tunnel create gloopy-host`.
3. `cloudflared tunnel route dns gloopy-host gloopy-host.YOUR-DOMAIN`.
4. Copy `systemd/cloudflared.example.yml` to `/etc/cloudflared/config.yml`, put in the tunnel's id and the address, and move
   the credentials file (`~/.cloudflared/<id>.json`) to `/etc/cloudflared/`.
5. `sudo cloudflared service install`.

Opening that address in a browser must say "not found": without a signed request the host answers nothing else.

### 7. Turn it on

On the website's Worker (`gofarther-coder`), in Cloudflare's dashboard under Settings, Variables and Secrets, add these, all
as type **Secret** (a deploy keeps secrets and removes plain variables added there):

| Name | Value |
|---|---|
| `GLOOPY_HOST_URL` | `https://gloopy-host.YOUR-DOMAIN` |
| `GLOOPY_HOST_SECRET` | the same value as on the PC |
| `GLOOPY_USERS` | the emails that may use it, with commas. Start with only yours |
| `GLOOPY_ON` | `on`. Any other value, or none: Gloopy is off, as today |

The newest website must have been deployed first. To turn Gloopy off, delete `GLOOPY_ON`.

## Every day

| Command | What it does |
|---|---|
| `sudo gloopy-host status` | Which computers are awake, asleep or waiting, and the memory used |
| `sudo gloopy-host backup` | Encrypted copies of every computer's files and sign-ins (`--to <folder>` for another place). One that is working is left out: run it again |
| `sudo gloopy-host restore <file>` | Puts a copy back. **It replaces what that computer has now** |
| `sudo gloopy-host update <account>` | The newest system; files and sign-ins stay |
| `sudo gloopy-host recover <account>` | A fresh start when it is stuck; files and sign-ins stay |
| `sudo gloopy-host reset <account>` | A clean system; the work folder and the browser's sign-ins stay |

**Backups on another disk.** Put `"backupDir": "/mnt/d/gloopy-backups"` and `"backupHour": 4` in `host.json` for a copy each
night (seven are kept). Then let the program write there: `sudo systemctl edit gloopy-host`, and add `[Service]` and
`ReadWritePaths=/mnt/d/gloopy-backups`. A copy on the same disk doesn't help when that disk breaks.

**A new version:** `git pull`, then step 3 again and `sudo systemctl restart gloopy-host`. Computers take the new system the
next time they start.

## Later: Linux on its own disk

Install Ubuntu Server 24.04 on that disk and do steps 2 to 7; step 1 is not needed, and nothing depends on a Windows sign-in
any more. To move: `sudo gloopy-host backup --to <a USB disk>` on the old one, `restore` each file on the new one, with the
same two secrets. Stop the old host first (`sudo systemctl disable --now gloopy-host cloudflared`): two hosts at once would
each have a computer for the same account.

## Safety

- The computers reach only the public internet. This PC, other computers, the home network, private and link-local
  addresses, cloud metadata addresses, mail port 25 and all of IPv6 are refused. If the rules can't be loaded, no computer
  starts.
- No account key, AI key or Vault secret is kept in a computer. A job gets passes that end with it. A password or card the
  person approves goes straight into the page's field.
- Requests between the website and the host are signed, last two minutes and work once. So are the answers.
- The host runs as its own user without admin rights, and each computer as another. Only the network rules are loaded by root.

**Known limits**

- The kernel used by the computers is the Firecracker project's test kernel, and Firecracker is version 1.12.0. Look for
  newer ones before other people use it (`image/build-rootfs.sh` holds the addresses and checksums).
- That kernel lacks a few parts Coder's own walls use inside a computer. The walls around it don't need them.
- A sleeping computer's memory is saved on this disk, unencrypted, readable only by root and that computer's user. Encrypt
  the disk (BitLocker, or LUKS on Linux).
- Nested virtualization in WSL is slower than Linux on its own disk.
- Websites see your home's internet address. What people do with Gloopy comes from there.

## For developers

`main.mjs` the commands · `config.mjs` settings · `pool.mjs` who is awake and who waits · `store.mjs` records ·
`server.mjs` the signed door · `ticker.mjs` the every-minute tick · `net.mjs` the network rules · `backup.mjs` ·
`check.mjs` the self-check · `driver-microvm.mjs`, `driver-container.mjs` · `image/` the computer's system · `systemd/`.

Two trials without any AI call, run from `coder/` after `image/build.sh`:

```
node host/trial.mjs --measure        # a whole run with a real container and a scripted stand-in; prints what it uses
docker run --rm --shm-size=1g -v "$PWD":/src:ro gloopy-computer:latest bash -c 'mkdir /t && cd /src &&
  cp -r container src test public host package.json worker.js /t && cd /t && export NODE_PATH="$(npm root -g)" &&
  node --test --test-force-exit test/gloopy-screen-1224.test.mjs'    # the screen's real tests, which need its desktop
```

An account may have computers of several kinds (`machines` in the settings), each with its own size, disk and link. Only
Gloopy's kind is made today.

Tests: `test/gloopy-host-1224.test.mjs`, `test/gloopy-cloud-1224.test.mjs`. A whole run with a real container and a
scripted stand-in for the model (needs Docker and the image): `node trial.mjs --measure`; `TRIAL_MEMORY_MB=4096` on a small
machine.
