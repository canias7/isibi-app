# The host: cloud computers for Gloopy and Coder

This program runs **cloud computers** on your own Linux machine: for each account one for Gloopy and, apart from it, one for
Coder's cloud chats. They work while the person's laptop is closed. It is off until you do the steps below. gofarther.dev stays
as it is until step 7, where Gloopy and Coder each have a switch of their own.

> **What is tried and what is not.** The line, sleep and wake, the signed link, backups, and a whole run with a real
> computer as a Docker container were tried. **The Firecracker computers were not**: the machine this was written on has no
> KVM. Step 5 tries them on your PC. Let nobody but yourself use Gloopy until every line there says ok.

## How it works

- **A computer** has 4 processors and a disk of up to 50 GB (it takes only what it uses). Gloopy's has 8 GB of memory, Coder's 16. It is a small
  virtual machine (Firecracker) with a kernel of its own. The container driver (Docker) shares this machine's kernel, so it
  serves only the accounts in `ownerAccounts`: tests and your own trials.
- **Memory** is never promised twice. All awake computers together get 24 GB: three of Gloopy's, or one of 16 GB and one of
  8 GB. Each also costs about 0.4 GB, counted on top. At its start the host looks at what is really free, and gives out less
  if the PC doesn't have it (it says so in its log).
- **The line.** When all are in use, the next person sees "waiting for a computer" and their message is kept. First come,
  first served. An idle computer makes way after a minute.
- **Sleep** after 10 idle minutes, never during a job. A message, a schedule or a webhook wakes it.
- **Coder's cloud chats share their account's one computer,** each in a folder of its own with its own copy of the project, and
  behind walls of its own: it can't see another chat's files or programs, and two chats can each run a server on port 3000. A chat
  that fills the memory is the one that is stopped. When the disk is full, the chat says so and asks to delete one. Deleting a
  chat deletes its folder. The GitHub sign-in stays with the website: the computer gets a pass for one job and one project.
- **Several Gloopys, one computer.** One works at a time; the others wait their turn, first asked first.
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

(`nestedVirtualization` lets this Ubuntu make computers. `install.sh` sees to it that the computers can't make any of their own.)

`memory` must be 24 GB, plus each computer's extra, plus 2 GB for Ubuntu itself: 28 GB. **Windows needs at least 4 GB
besides, so the PC must have 32 GB or more.** With less, use a smaller `memory` and a smaller `totalMemoryMb` (step 4).

In Ubuntu, `/etc/wsl.conf` must have (Ubuntu 24.04 has it already):

```
[boot]
systemd=true

[interop]
enabled=false
appendWindowsPath=false
```

The second part keeps everything in Ubuntu from starting programs of Windows. The computers can't reach that either way, nor
Windows' disks (`/mnt`); this is one wall more.

In PowerShell run `wsl --shutdown`, then open Ubuntu again. `ls /dev/kvm` must print `/dev/kvm`. If it doesn't,
virtualization is off in the BIOS or `nestedVirtualization` was not read.

**Keep it running.** Windows stops Ubuntu when nobody uses it, also with the lines above. In Windows' Task Scheduler make a
task that runs at log on: `wsl.exe -d Ubuntu-24.04 --exec sleep infinity`. In Windows' power settings, set the PC never to
sleep. After a Windows restart, Gloopy is back once somebody signs in to Windows.

### 2. Programs

```
sudo apt update && sudo apt install -y nftables iproute2 util-linux curl git docker.io docker-buildx polkitd
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
node -v     # v22 or later
```

Docker is needed only to build the computers' system. Don't add yourself to the `docker` group: that is the same as being
root. Use `sudo`.

### 3. Build the computer, then install

```
git clone https://github.com/canias7/isibi-app && cd isibi-app/coder/host
sudo ./image/build.sh           # about 7 GB and half an hour the first time
sudo ./image/build-rootfs.sh    # the computers' disk, Firecracker and their kernel (built from kernel.org's source, the first time)
sudo ./install.sh               # users, folders and services; starts nothing
```

### 4. Settings and secrets

`/etc/gloopy/host.json` holds only what you change; `config.mjs` lists every setting. On a PC with 16 GB, for example:

```
{ "totalMemoryMb": 8192 }
```

Sizes are kept by kind of computer: `{ "machines": { "gloopy": { "memoryMb": 6144 }, "coder": { "memoryMb": 12288 } } }`. A kind
that is `false` is not made here: `{ "machines": { "coder": false } }`. A total smaller than one computer of a kind also means none. After changing a size or
`maxComputers`, run `sudo ./install.sh` again.

Two secrets go into `/etc/gloopy/secrets.env` (`sudo nano /etc/gloopy/secrets.env`). Make each with
`openssl rand -hex 32`. Never send them to anybody, in a chat either.

| Name | What for |
|---|---|
| `GLOOPY_HOST_SECRET` | The website and this machine know each other by it. The same value goes to the website in step 7 |
| `GLOOPY_BACKUP_KEY` | Locks the backups. **Keep a copy somewhere else:** without it no backup can be opened |

### 5. Check it, then start it

```
sudo systemctl start gloopy-net gloopy-home.timer
sudo gloopy-host check --boot
```

This makes one practice computer, and tries: starting it, the internet from inside, that it can **not** reach this PC, your
home network or other private addresses, sleep, and wake. Then the same with one of Coder's, with the walls between its chats
(files, programs, ports) tried from inside. Every line must say ok; if a line about Coder's walls does not, leave
`CODER_CLOUD_ON` out in step 7. Then:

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

Opening that address in a browser must say `"not allowed"`: without a signed request the host answers nothing else (only `/health`
says that it is up).

### 7. Turn it on

On the website's Worker (`gofarther-coder`), in Cloudflare's dashboard under Settings, Variables and Secrets, add these, all
as type **Secret** (a deploy keeps secrets and removes plain variables added there):

| Name | Value |
|---|---|
| `GLOOPY_HOST_URL` | `https://gloopy-host.YOUR-DOMAIN` |
| `GLOOPY_HOST_SECRET` | the same value as on the PC |
| `GLOOPY_USERS` | the emails that may use it, with commas. `everyone`: all who may use Coder |
| `GLOOPY_ON` | `on`. Any other value, or none: Gloopy is off, as today |
| `CODER_CLOUD_USERS` | the emails that may use Coder's cloud chats, with commas. `everyone`: all who may use Coder |
| `CODER_CLOUD_ON` | `on`. Any other value, or none: Coder's cloud chats are off, as today |

The newest website must have been deployed first. To turn Gloopy off, delete `GLOOPY_ON`; for Coder's cloud chats, `CODER_CLOUD_ON`. Nothing is
deleted by that. Both use the same address and the same secret.

### Mate's phone calls and meetings (optional)

Off until all of a row's names are there, in the same place and also as type **Secret**.

| For | Names |
|---|---|
| Phone calls | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_NUMBER` (a number with voice, like `+14155550132`) from a Twilio account that has left its trial; `CALLS_USERS` (emails, or `everyone`); last, `CALLS_ON` = `on`. The voice uses `XAI_API_KEY`, already there |
| Meetings | `RECALL_API_KEY`, `RECALL_WEBHOOK_SECRET` (the workspace's verification secret, `whsec_…`) and `RECALL_REGION` (`us-east-1`, `us-west-2`, `eu-central-1` or `ap-northeast-1`: where the account was made) from Recall.ai; `MEETINGS_USERS`; last, `MEETINGS_ON` = `on` |
| Optional | `CALL_COUNTRIES` (`US,CA` unless said), `CALL_MAX_MINUTES`, `CALLS_PER_DAY`, `CALLS_PER_DAY_ALL`, `MEETING_MAX_MINUTES`, `MEETINGS_PER_DAY`, `MEETINGS_PER_DAY_ALL` |

In Twilio, Voice, Settings, Geo permissions: allow only the same countries. Both use `CODER_PUBLIC_URL` for the services' way back.

### Limits for each computer

In `host.json`; `0` is no limit. After changing one of the last two: `sudo gloopy-host net && sudo gloopy-host home`. After any: `sudo systemctl restart gloopy-host`.

| Setting | Default | What it is |
|---|---|---|
| `uploadMbps` | 50 | Megabits a second a computer may send. **Set it to at most half of what your line can send** |
| `downloadMbps` | 400 | …and receive |
| `openConnections` | 4000 | Connections it has open at once |
| `newConnections` | 100 | New ones a second, after ten times as many at once |

A computer that says it is busy for more than 26 hours, without the website asking it anything, is put to sleep. When this machine's disk has
less than twice `diskHardFloorGb` free, the computer that took the most since it woke is closed, until there is room again.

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

### New versions

**Coder's code comes by itself.** Each deploy of the website also publishes Coder's code, signed. Coder's computers look for it when they
start, soon after they wake, and once an hour, and check the signature with the public key in their image. One practice start later, the next jobs
use it. A job that runs is never cut short: its chat moves to the new code once it is idle. Code that is tampered with, older, or
doesn't start is not used, and the code that works stays. `sudo gloopy-host status` shows for each computer:

- `image`: the system it last started with; `newerImage` when a newer one waits for its next start;
- `code.version`: what the next job runs; `code.image`: the code its image came with; `code.running`: how many chats run which;
- `code.note`: why the website's newest is not used, when it isn't. The host's log says it too.

**To get this, once.** The code you build from must have a signing key in it (`AGENT_PUBLIC_KEY` in
`coder/desktop/agent-signing-key.js` is not empty; `coder/README.md`, "Signed agent updates", says how it is made). **Without it the
computers take nothing**, and `build.sh` says so at its end. Then:

```
cd isibi-app && git pull && cd coder/host
sudo ./image/build.sh
sudo ./image/build-rootfs.sh
sudo ./install.sh
sudo systemctl restart gloopy-host
sudo gloopy-host status                    # each computer's "id": Coder's ends in :coder
sudo gloopy-host update <account>:coder    # only for one that is awake; the others take it when they next start
```

`update` answers `busy` while a job runs: do it again later. Each chat keeps its project, its git and its memory. Programs that were
installed with `apt` inside a chat are not kept over a new image.

**What still needs these commands again:** the system's own programs (`container/Dockerfile`, `image/Dockerfile`), how a computer starts
(`image/guest/`), the program that starts each chat (`container/coder-hub.mjs`), the signing key, Gloopy's computers, and this host
program itself (for that alone: `git pull`, `install.sh` and the restart). When new code needs a newer image, `code.note` says to
build it again.

## Later: Linux on its own disk

Install Ubuntu Server 24.04 on that disk and do steps 2 to 7; step 1 is not needed, and nothing depends on a Windows sign-in
any more. To move: `sudo gloopy-host backup --to <a USB disk>` on the old one, `restore` each file on the new one, with the
same two secrets. Stop the old host first (`sudo systemctl disable --now gloopy-host cloudflared`): two hosts at once would
each have a computer for the same account.

## Safety

- The computers reach only the public internet. This PC, other computers, the home network, private and link-local
  addresses, cloud metadata addresses, mail port 25 and all of IPv6 are refused. If the rules can't be loaded, no computer
  starts. Your home's own address on the internet is refused too, where many routers show their settings page: it is looked up
  every ten minutes (`gloopy-home.timer`), from Cloudflare's page on the website's address. So are the ports of Windows' file
  sharing and old remote control.
- Name lookups go to servers that don't answer for sites known for malware (`dns` in `host.json`).
- Whatever answers inside a computer is not trusted: this program follows it nowhere and reads only so much of it.
- No account key, AI key or Vault secret is kept in a computer. A job gets passes that end with it. A password or card the
  person approves goes straight into the page's field.
- Newer code is checked by the image's own programs, which newer code never replaces. It belongs to the computer's root, and a chat's commands
  can't write it.
- Requests between the website and the host are signed, last two minutes and work once. So are the answers.
- The host runs as its own user without admin rights, and each computer as another. Only the network rules are loaded by root.

**An update of the walls and Firecracker alone** (no new system for the computers), in `isibi-app/coder/host` after `git pull`:

1. `sudo ./install.sh`
2. `sudo ./image/firecracker.sh` (keeps the one before; `sudo ./image/firecracker.sh --back` puts it back)
3. In PowerShell `wsl --shutdown`, then open Ubuntu again. What runs in the computers stops; their files stay.
4. `sudo gloopy-host check --boot`: every line must say ok. A computer that slept starts afresh from its disk the next time.

**Known limits**

- The computers' kernel is Linux 6.1 from kernel.org with the Firecracker project's guest settings and a few more
  (`image/kernel/gofarther.config`): the TUN device, which a chat's Full internet and Docker need, and the packet rules Docker
  uses. It is built on this machine by `image/build-kernel.sh`, from a source with a fixed checksum. Firecracker's own ready-made
  test kernel has no TUN device: with it, Full internet reaches websites only. Firecracker is version 1.19.0,
  supported until June 2027 (`image/firecracker.sh` holds the version and its checksums; look for a newer one before then).
  **From an older install**, in `isibi-app/coder/host` after `git pull` (`check` says "The computers' kernel: NO" until then):
  1. `sudo ./image/build.sh`
  2. `sudo ./image/build-rootfs.sh` (builds the kernel too, once: about 10 minutes on 8 cores)
  3. `sudo ./install.sh && sudo systemctl restart gloopy-host`
  4. `sudo gloopy-host update <account>` for each account, else a sleeping computer may wake with the kernel it had
  5. `sudo gloopy-host check --boot`
- The walls between one account's chats need parts of the kernel (user and network namespaces, cgroups). `check --boot` tries them. The walls between accounts don't need them: each account has a computer of its own.
- A sleeping computer's memory is saved on this disk, unencrypted, readable only by root and that computer's user. Encrypt
  the disk (BitLocker, or LUKS on Linux).
- Nested virtualization in WSL is slower than Linux on its own disk.
- Websites see your home's internet address. What people do with Gloopy comes from there.

## For developers

`main.mjs` the commands · `config.mjs` settings · `pool.mjs` who is awake and who waits · `store.mjs` records ·
`server.mjs` the signed door · `ticker.mjs` the every-minute tick · `net.mjs` the network rules · `backup.mjs` ·
`check.mjs` the self-check · `driver-microvm.mjs`, `driver-container.mjs` · `image/` the computer's system (`image/guest/code-updates.mjs`: Coder's newest code) · `systemd/`.

Two trials without any AI call, run from `coder/` after `image/build.sh`:

```
node host/trial.mjs --measure        # a whole run with a real container and a scripted stand-in; prints what it uses
docker run --rm --shm-size=1g -v "$PWD":/src:ro gloopy-computer:latest bash -c 'mkdir /t && cd /src &&
  cp -r container src test public host package.json worker.js /t && cd /t && export NODE_PATH="$(npm root -g)" &&
  node --test --test-force-exit test/gloopy-screen-1224.test.mjs'    # the screen's real tests, which need its desktop
```

An account may have computers of several kinds (`machines` in the settings), each with its own size, disk and link: `gloopy` and `coder`. Inside Coder's, `container/coder-hub.mjs` starts a service for each chat behind its
walls and `container/coder-boxcheck.mjs` tries them.

`node host/trial-coder.mjs` is Coder's whole run: a practice GitHub, two chats at once, sleep, newer code, delete. With `--here` it needs no
Docker (as root, on a computer you can throw away).

Tests: `test/gloopy-host-1224.test.mjs`, `test/gloopy-cloud-1224.test.mjs`, `test/coder-hub-1224.test.mjs`,
`test/coder-cloud-1224.test.mjs`, `test/cloud-code-updates-1224.test.mjs`. A whole run with a real container and a
scripted stand-in for the model (needs Docker and the image): `node trial.mjs --measure`; `TRIAL_MEMORY_MB=4096` on a small
machine.
