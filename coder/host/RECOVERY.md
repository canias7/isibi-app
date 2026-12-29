# When the PC breaks, is lost or is stolen

Written so that somebody who has never touched this machine can follow it. How everything works: `README.md`.

**What goes on without the PC:** the website, signing in, settings, plans, pages, every chat's history, and all local chats in the desktop app.
**What stops:** cloud chats with Mates and Coder. A message typed meanwhile is kept and goes out when a machine is back.
**What is only on the PC:** the files in each account's cloud computers, the sign-ins in their browsers, and the programs installed there.
They come back only from a backup on *another* disk, opened with `GLOOPY_BACKUP_KEY`.

## Keep these ready now, away from the PC

A password manager is right for it; never a chat, an email or this repository.

- The sign-ins (with their second step and recovery codes) for GitHub, Cloudflare, Supabase, the domain's seller and the AI provider.
- `GLOOPY_BACKUP_KEY`, from `/etc/gloopy/secrets.env`. Without it no backup can be opened, by anybody.
- The Windows disk's BitLocker recovery key.
- One more person who can get to these if you can't.

## It is broken

1. Another PC, or a rented Linux server that has KVM. Do steps 1 to 5 of `README.md`. Put the **old** `GLOOPY_BACKUP_KEY` in
   `/etc/gloopy/secrets.env`, and a new `GLOOPY_HOST_SECRET`.
2. Make sure the old PC's host is off for good: two at once would each make a computer for the same account.
   On it, if it still starts: `sudo systemctl disable --now gloopy-host cloudflared`.
3. Connect the backup disk and put each copy back: `sudo gloopy-host restore <file>`.
4. The tunnel (step 6), then the new `GLOOPY_HOST_SECRET` on the Worker (step 7).
5. `sudo gloopy-host check --boot`, then `sudo gloopy-host health`. Send one message to a Mate.

## It is stolen, or somebody else got into it

Do these first, in this order. None needs the PC.

1. **Cut it off.** Cloudflare's dashboard, Zero Trust, Networks, Tunnels: delete the tunnel. On the Worker, delete `GLOOPY_ON` and `CODER_CLOUD_ON`.
   Cloud chats say they are off; nothing is deleted.
2. **New secret.** Put a new `GLOOPY_HOST_SECRET` on the Worker (`openssl rand -hex 32`). The old PC can't speak for the website any more.
3. **End the sign-ins that were on that PC:** Windows' own account, and in GitHub and Cloudflare every session and token used from it.
4. **Was the disk locked (BitLocker)?** Then what is on it can't be read, unless the PC was running and signed in when it was taken.
   If it was not locked, or you don't know, think of the files and browser sign-ins in the cloud computers as seen: tell the people
   whose computers were there to change the passwords they used in them. The law may ask you to tell them within a few days: ask a lawyer that same day.
5. Then go on as in "It is broken". Make a new `GLOOPY_BACKUP_KEY` once every old copy is restored, and delete the old copies.

## A planned stop

`sudo gloopy-host status` shows who is working. Tell people the day before, wait until nobody works, then pause it (`keep-running.ps1 -Pause`, `README.md`
step 1). Messages sent meanwhile wait.

## Try it once

A backup nobody has restored is only a hope. Twice a year: `sudo gloopy-host backup --to <the other disk>`, then `restore` one copy of your own
account, and look whether your files are there. It replaces what that computer has now, so do it right after the backup.
