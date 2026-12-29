# The host: cloud computers for Gloopy and Coder

This program runs **cloud computers** on your own Linux machine: for each account one for Gloopy and, apart from it, one for
Coder's cloud chats. They work while the person's laptop is closed. It is off until you do the steps below. gofarther.dev stays
as it is until step 7, where Gloopy and Coder each have a switch of their own.

> **What is tried and what is not.** The line, sleep and wake, the signed link, backups, and a whole run with a real
> computer as a Docker container were tried. **The Firecracker computers were not**: the machine this was written on has no
> KVM. Neither were putting a computer away and bringing it back, `gloopy-host update` and `tidy` on a real machine, nor the Windows
> script: they were tried with pretend computers and programs. Step 5 tries the computers on your PC. Let nobody but yourself use Gloopy until every line there says ok.

## How it works

- **A computer** has 4 processors and a disk of up to 50 GB (it takes only what it uses). Gloopy's has 8 GB of memory, Coder's 16. It is a small
  virtual machine (Firecracker) with a kernel of its own. The container driver (Docker) shares this machine's kernel, so it
  serves only the accounts in `ownerAccounts`: tests and your own trials.
- **Memory** is never promised twice. All awake computers together get 24 GB: three of Gloopy's, or one of 16 GB and one of
  8 GB. Each also costs about 0.4 GB, counted on top. At its start the host looks at what is really free, and gives out less
  if the PC doesn't have it (it says so in its log).
- **The line.** When all are in use, the next person sees their number in the line ("Number 2 of 5 in line") and their message is
  kept. It goes out by itself. First come, first served. An idle computer makes way after a minute.
- **Turns.** While somebody waits, a computer that has been awake for 30 minutes sleeps as soon as its job is done, and its owner's next
  message goes to the end of the line. A running job is never cut short.
- **More people than places.** Ten computers have their disk ready here (`maxComputers`). When an eleventh is needed, the one unused
  for longest is **put away**: an encrypted copy of its whole disk is made on this machine, read back and compared, and only then is
  its place freed. When its owner writes again, it comes back with everything on it, in a few minutes. Never put away: one that runs, one with work not
  saved, and one used within the last hour (unless somebody has waited for a place for half an hour). Without `GLOOPY_BACKUP_KEY` none is
  put away, and the eleventh waits.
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

**Keep it running.** Windows stops Ubuntu when nobody uses it, also with the lines above. After step 3, once, in PowerShell:

```
Copy-Item "\\wsl.localhost\Ubuntu-24.04\home\YOUR-UBUNTU-NAME\isibi-app\coder\host\windows\keep-running.ps1" $env:TEMP
powershell -ExecutionPolicy Bypass -File $env:TEMP\keep-running.ps1
```

It makes one task in Windows' Task Scheduler that starts Ubuntu when you sign in and looks every five minutes that it is on, and sets the PC never to
sleep while plugged in. `-Remove` at the end of the second line takes the task away. After a Windows restart everything comes back by itself once
somebody signs in to Windows. `-Pause` there turns the cloud off, to play a game say: first look with `sudo gloopy-host status` that nobody is working, for a
job that runs then ends as at a power cut. Messages wait until the second line, without `-Pause`, turns it on again. (By hand instead: a task at log on that runs `wsl.exe -d Ubuntu-24.04 --exec sleep infinity`.)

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
`maxComputers`, run `sudo gloopy-host install`. After making `maxComputers` smaller, computers that were made already keep their place.

Two secrets go into `/etc/gloopy/secrets.env` (`sudo nano /etc/gloopy/secrets.env`). Make each with
`openssl rand -hex 32`. Never send them to anybody, in a chat either.

| Name | What for |
|---|---|
| `GLOOPY_HOST_SECRET` | The website and this machine know each other by it. The same value goes to the website in step 7 |
| `GLOOPY_BACKUP_KEY` | Locks the backups and the computers that are put away. **Keep a copy somewhere else, and never change it:** without it none of them can be opened |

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
| `sudo gloopy-host health` | How it all is, in plain words. When something is not right: what, and what to type |
| `sudo gloopy-host update` | Brings **everything** up to date, safely (see below) |

The rest is seldom needed:

| Command | What it does |
|---|---|
| `sudo gloopy-host status` | Each computer: awake, asleep, put away or waiting, and the memory used |
| `sudo gloopy-host check` | Every part, one line each (`--boot`: with practice computers too) |
| `sudo gloopy-host backup` | Encrypted copies of every computer's files and sign-ins (`--to <folder>` for another place). One that is working is left out: run it again |
| `sudo gloopy-host restore <file>` | Puts a copy back. **It replaces what that computer has now** |
| `sudo gloopy-host update <account>` | That computer gets the newest system now; files and sign-ins stay |
| `sudo gloopy-host recover <account>` | A fresh start when it is stuck; files and sign-ins stay |
| `sudo gloopy-host reset <account>` | A clean system; the work folder and the browser's sign-ins stay |
| `sudo gloopy-host tidy` | Old systems, build leftovers and logs over their size. Runs each night by itself |

**After a power cut or a restart** nothing needs to be typed. The host starts again, takes over the computers that still run, puts right what was half
written, and `health` says why it started and how long it was off. A nightly backup that was missed is made as soon as the PC is on again.

**You get an email when it is off.** When this machine has not been heard for 15 minutes, the website sends one email, and one when it is
back (at most six a day), to the address the feedback reports go to: `coder/README.md`, "An email for each feedback report". Where that
is not set up nothing is sent. What is wrong while the machine is on is in `health`.

**When the disk gets full:** what counts is the smaller of what is free here and on Windows' own disk (`windowsDisk`), for this Ubuntu's disk is a file there. Below 60 GB free no new computer is made; below 10 GB none is started, and those that run go on. `health` says so.
Everything goes on by itself once there is room.

**Backups on another disk.** Until this is done there are none. The chats are kept by the website, and so is a copy of Mate's work folder (up to 25 MB) and its
browser's sign-ins; but one broken disk takes the rest: Coder's work that was not pushed to GitHub, chats started from scratch, bigger files, installed programs. Put
`"backupDir": "/mnt/d/gloopy-backups"` in `host.json` for a copy each night at 4 (`backupHour`; seven are kept). Then let the program write there:
`sudo systemctl edit gloopy-host`, and add `[Service]` and `ReadWritePaths=-/mnt/d/gloopy-backups`, then `sudo systemctl restart gloopy-host`. (Make the folder first: `mkdir -p`. Keep the `-`:
without it the host does not start when that disk is not connected.) Try it at once: `sudo gloopy-host backup`. It must be another disk in the PC or on
a cable: a folder on Windows' own disk (`/mnt/c`) or a second part of the same disk goes when it goes. A copy on the same disk doesn't help when that disk breaks. It is made only while
twice `diskHardFloorGb` stays free, so that it never fills the disk the computers are on. The copies of computers that are put
away (`/var/lib/gloopy/away`) are their only ones on this machine; the nightly backup copies them too.
When the disk is not connected, no copy is made (never into its empty folder), and `health` says so.

**When an account is deleted** its computers go, with every copy of them: those put away, and the backups in each folder this host ever wrote them to
(`backupDir`, and what was named with `--to`). A disk that is not connected then is remembered and done once it is back; until then `health` names it.
The host knows its disks by a small file it leaves in the folder (`.gloopy-copies`: leave it there). Copies you moved somewhere else yourself
are yours to delete.

### Limits you can change

In `host.json`, then `sudo systemctl restart gloopy-host` (for `logsMb` and `maxComputers`: `sudo gloopy-host install` first).

| Setting | Default | What it is |
|---|---|---|
| `maxComputers` | 10 | Computers with a disk ready here |
| `turnMinutes` | 30 | How long one is awake before it makes way after its job, while somebody waits. With several chats at work, the next job then waits in line too; those running go on |
| `awayAfterMinutes` | 60 | One used less than this ago is not put away |
| `awayAfterDays` | 14 | One unused this long is put away before anybody needs its place. `0`: only when somebody does |
| `awayDir` | `/var/lib/gloopy/away` | Where those copies are. Another disk must always be connected |
| `logsMb` | 500 | This Ubuntu's logs, all together |
| `buildCacheGb` | 20 | What Docker keeps so that the next build is quick |

### New versions

**One line for everything:**

```
sudo gloopy-host update
```

It gets the newest code, builds the computers' system, tries it with a practice computer that is nobody's, puts everything in place, starts the host
again and looks whether it works. It says each step in plain words; the long log is `/var/log/gloopy-update.log`. A few minutes, or half an hour
when much is new (up to an hour the first time). It needs 45 GB of free disk here, and 35 GB on Windows' own disk (`windowsDisk` in `host.json` when this Ubuntu is
not on C:). It says so and stops when there is less, when Docker is not running, or when everybody's computers leave no memory for it.

- **The window can be closed.** From step 2 on it goes on by itself. The same line again shows how far it is. If Windows or the power stops it in
  the middle, nothing is lost: everything runs as before, and the same line starts over.
- **The project's folder is only read.** When files in it were changed by hand, they stay as they are: the update keeps a copy of its own in
  `/usr/local/src/gofarther`, without those changes, and uses that one from then on.

- **No job is stopped.** Computers that run go on, and each takes the new system by itself once it is idle.
- **When something is wrong, everything goes back** to how it was: the program, the system, the kernel and Firecracker.
- A computer that doesn't start with the new system starts with the one it had. When two don't and none did, nobody gets it, and `health` says so.

**Coming from a version without this command**, paste this once, as one line. It is the same update, and can be pasted again at any time:

```
sudo sh -c 'd=/usr/local/src/gofarther; [ -d $d ] || { rm -rf $d.new && git clone -b main --depth 1 https://github.com/canias7/isibi-app $d.new && mv $d.new $d; } && exec node $d/coder/host/update.mjs'
```

**New code by itself.** Each deploy of the website also publishes the code Coder and Gloopy run, signed. The computers look for it when they
start, soon after they wake, and once an hour, and check the signature with the public key in their system. After one practice start it is used:
in Coder's, by the next jobs; in Gloopy's, once it has been idle for four minutes. A job is never cut short. Code that is tampered with, older, or
doesn't start is not used, and the code that works stays. `sudo gloopy-host status` shows for each computer:

- `image`: the system it last started with; `newerImage` when a newer one waits for its next start;
- `code.version`: what the next job runs; `code.image`: the code its system came with; `code.running`: how many run which;
- `code.note`: why the website's newest is not used, when it isn't. The host's log says it too.

**What is left to do for this, once:** the signing key. Without it the computers take nothing, `health` says "not yet", and only the one line above
brings new code.

1. On GitHub: Actions, "make signing key", Run workflow (`coder/README.md`, "Signed agent updates"). Its page shows the public half.
2. The public half goes into `AGENT_PUBLIC_KEY` in `coder/desktop/agent-signing-key.js`, on `main`, and the website is deployed.
3. On this machine: `sudo gloopy-host update`.

**What the one line is still needed for** after that: the system's own programs (`container/Dockerfile`, `image/Dockerfile`), how a computer
starts (`image/guest/`), the program that starts each chat (`container/coder-hub.mjs`), the signing key, and this host program itself. When new code needs a newer
system, `code.note` says so. Programs that were installed with `apt` inside a chat are not kept over a new system.

## Later: Linux on its own disk

Install Ubuntu Server 24.04 on that disk and do steps 2 to 7; step 1 is not needed, and nothing depends on a Windows sign-in
any more. To move: `sudo gloopy-host backup --to <a USB disk>` on the old one (its folder needs the same `ReadWritePaths` line as a nightly copy's), then on the
new one `sudo chown gloopy <file>` and `sudo gloopy-host restore <file>` for each, with the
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

**After an update of Firecracker** the computers that run keep the old one until they next start. To move all at once: in PowerShell `wsl --shutdown`, open
Ubuntu again, and `sudo gloopy-host check --boot`. What runs in the computers stops; their files stay.

**Room on Windows' disk.** What is deleted in a computer is free again in Ubuntu by the time it sleeps (Firecracker's `discard`). Ubuntu's own disk is a file on
Windows' disk that grows and does not shrink by itself. When `health` says that disk is short: `sudo fstrim -av` in Ubuntu, then in PowerShell `wsl --shutdown` and
`wsl --manage Ubuntu-24.04 --compact` (after `wsl --update`, if it doesn't know the word). Not `--set-sparse`: Microsoft still calls it experimental.

**Known limits**

- The computers' kernel is Linux 6.1 from kernel.org with the Firecracker project's guest settings and a few more
  (`image/kernel/gofarther.config`): the TUN device, which a chat's Full internet and Docker need, and the packet rules Docker
  uses. It is built on this machine by `image/build-kernel.sh`, from a source with a fixed checksum. Firecracker's own ready-made
  test kernel has no TUN device: with it, Full internet reaches websites only. Firecracker is version 1.19.0,
  supported until June 2027 (`image/firecracker.sh` holds the version and its checksums; look for a newer one before then).
  The programs in the computers get their fixes with `sudo gloopy-host update`: Ubuntu's newest image is asked for each time, and
  everything on it is built again when there is one. So run it about once a month, also when nothing else is new.
  From an older install `check` says "The computers' kernel: NO" until the update above (it builds the kernel once: about 10 minutes on 8 cores).
  A sleeping computer keeps the kernel it had until `sudo gloopy-host update <account>`.
- The walls between one account's chats need parts of the kernel (user and network namespaces, cgroups). `check --boot` tries them. The walls between accounts don't need them: each account has a computer of its own.
- A sleeping computer's memory is saved on this disk, unencrypted, readable only by root and that computer's user. Encrypt
  the disk (BitLocker, or LUKS on Linux).
- Nested virtualization in WSL is slower than Linux on its own disk.
- Websites see your home's internet address. What people do with Gloopy comes from there.

## For developers

`main.mjs` the commands · `config.mjs` settings · `pool.mjs` who is awake, who waits and whose turn is over · `places.mjs` putting away and bringing back · `disks.mjs` where the copies are, and those of deleted accounts · `health.mjs` · `update.mjs` · `tidy.mjs` · `store.mjs` records ·
`server.mjs` the signed door · `ticker.mjs` the every-minute tick · `net.mjs` the network rules · `backup.mjs` ·
`check.mjs` the self-check · `driver-microvm.mjs`, `driver-container.mjs` · `image/` the computer's system (`image/guest/code-updates.mjs`: the newest signed code; `mate-code.mjs`: when Gloopy's service moves to it) · `systemd/`.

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

Tests: `test/host-many-1225.test.mjs`, `test/host-update-1225.test.mjs`, `test/wait-line-1225.test.mjs`, `test/gloopy-host-1224.test.mjs`, `test/gloopy-cloud-1224.test.mjs`, `test/coder-hub-1224.test.mjs`,
`test/coder-cloud-1224.test.mjs`, `test/cloud-code-updates-1224.test.mjs`. A whole run with a real container and a
scripted stand-in for the model (needs Docker and the image): `node trial.mjs --measure`; `TRIAL_MEMORY_MB=4096` on a small
machine.
