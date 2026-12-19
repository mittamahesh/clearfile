# Free hosting on an Oracle Always Free VM

This guide puts Clearfile on the internet for free, behind HTTPS and the app's own sign-in, on one
small virtual machine (VM) from Oracle Cloud's "Always Free" tier. It assumes you can use a terminal
but have not run a server before. Go in order; each step says what to check before moving on.

How it fits together (decision: `docs/decisions/0012-oracle-free-hosting.md`):

```
your Mac ──(builds the image, sends it over SSH)──▶ Oracle VM (Ubuntu, ARM)
browser ──https──▶ Caddy (free certificate) ──▶ the Clearfile container (one copy, in memory)
```

The VM never gets a GitHub login. The repo stays private: your Mac builds the app image and streams
it to the VM with `docker save | ssh ... docker load`. The only secret that travels is your own SSH
key, which stays on your Mac.

> **What was and was not tested.** This kit was written from the documentation of Oracle, Docker,
> Caddy and sslip.io. The person who wrote it had **no Oracle account**, so nothing was run against a
> real Oracle VM. What was run, on a Mac with only local Docker, is listed in "What was tested" at the
> end. **Your first run is the real test.** If a step below does not match what you see, stop and
> report which step and what you saw. Oracle changes its console often.

## (a) What you get, and the limits

- A web address like `https://203-0-113-10.sslip.io` with a real certificate (or your own domain), the
  sign-in page, and the demo app. No monthly bill.
- **Free only while you stay inside Always Free.** The size used here (1 VM, 2 cores, 12 GB memory,
  50 GB disk, one public IP) is inside the free limit (up to 4 cores, 24 GB and 200 GB of disk in
  total). Anything labelled paid is not free.
- **Oracle can take back idle free machines.** Oracle's published rule has been that an Always Free
  VM left almost unused for about a week can be stopped or reclaimed, and an account that is not used
  for a long time (about 30 days) can be closed. Check Oracle's current "Always Free" page for the
  exact wording, and log in and use the demo now and then.
- **One machine, no failover.** If it is down, the app is down. Free capacity of the ARM (Ampere A1)
  shape is often "out of capacity" in busy regions, so creating the VM can take retries.
- **The store is in memory** (`docs/decisions/0003-persistence.md`). A restart, a crash, a reboot or a
  redeploy resets the demo data and throws away uploaded documents.
- **No backups.** There is nothing worth backing up: the VM holds no data you cannot recreate.
- It is a demo host, not a place for client files. Read "What is not production ready" in
  `docs/deploy.md`.

## (b) Create the Oracle account

1. Go to Oracle Cloud's free-tier sign-up and create an account with your own email.
2. Oracle asks for a **phone number** (a code is texted to you) and a **credit or debit card** to prove
   you are a real person. The card is **not charged** unless you upgrade the account yourself. A small
   temporary authorisation hold can appear and disappear.
3. **Choose the home region carefully.** Always Free ARM machines can only be created in your home
   region, and you cannot change it later. Pick a region near you.
4. **Never upgrade to "Pay As You Go" by accident.** Stay on the free account. When you create
   anything, use only shapes marked "Always Free eligible" and do not tick anything marked paid. If
   the console offers an upgrade, you can say no and carry on.
5. If "Out of capacity for shape VM.Standard.A1.Flex" appears when you create the VM: try again later
   (early morning and late night often work), or try another **availability domain** in the same
   region if the region has more than one. Do not switch to a paid shape.

## (c) Create the VM

First make an SSH key on your Mac. The **private** key never leaves the Mac; Oracle only ever gets the
**public** one.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/clearfile_oracle -C "clearfile-oracle"
cat ~/.ssh/clearfile_oracle.pub      # the one-line PUBLIC key, safe to paste into the console
```

Give it a passphrase when asked. Never paste or send the file without `.pub`.

In the Oracle console: **Compute > Instances > Create instance**, then:

| Setting     | Value                                                                                                     |
| ----------- | --------------------------------------------------------------------------------------------------------- |
| Name        | `clearfile`                                                                                               |
| Image       | **Canonical Ubuntu 24.04** (the aarch64 / ARM build)                                                      |
| Shape       | Change shape > Ampere > **VM.Standard.A1.Flex**, **2 OCPU** and **12 GB** memory ("Always Free eligible") |
| Networking  | Use the default VCN and public subnet, and **assign a public IPv4 address**                               |
| SSH keys    | Paste the public key from above                                                                           |
| Boot volume | **50 GB**                                                                                                 |

Create it, wait until the state is **Running**, and write down the **Public IP address** from the
instance page. Check that the page shows "Always Free eligible" and no price.

## (d) Open ports 80 and 443 in Oracle's network

The VM is behind Oracle's own firewall (the "security list"). Port 22 (SSH) is already open.

1. On the instance page, click the **subnet** link, then the **default security list**.
2. **Add Ingress Rules**, three times:
   - Source CIDR `0.0.0.0/0`, IP protocol **TCP**, destination port **80**
   - Source CIDR `0.0.0.0/0`, IP protocol **TCP**, destination port **443**
   - Source CIDR `0.0.0.0/0`, IP protocol **UDP**, destination port **443** (HTTP/3, optional)
3. Leave the SSH rule (22) alone. If your home IP address stays the same, you can change its source
   from `0.0.0.0/0` to `<your address>/32` so only you can reach SSH. Do not do this if your address
   changes often: you would lock yourself out (you can undo it in the console).

(`setup-vm.sh` below opens the same ports in the VM's own firewall. Both layers must be open.)

## (e) First SSH, then run `setup-vm.sh`

On your Mac, from the repo root (replace the address with your public IP):

```bash
ssh -i ~/.ssh/clearfile_oracle ubuntu@203.0.113.10
```

Say `yes` to the host fingerprint question the first time. You are now on the VM. Leave this window,
open a second terminal on the Mac, and copy the two scripts (again from the repo root):

```bash
scp -i ~/.ssh/clearfile_oracle deploy/oracle/setup-vm.sh deploy/oracle/make-env.sh ubuntu@203.0.113.10:
```

Back in the VM window:

```bash
sudo bash setup-vm.sh
```

It installs Docker, opens ports 80/tcp, 443/tcp and 443/udp in the VM's firewall, turns on automatic
security updates, adds 2 GB of swap, limits the size of Docker's logs, and ends by printing your
public IP and the free web name, for example `203-0-113-10.sslip.io`. It does not start the app. It
is safe to run again. If it cannot find the public IP, it tells you how to pass it in.

## (f) Make the first user, on the Mac

The app has no sign-up page. Each person is one line you make with a helper. On the Mac, in the repo:

```bash
pnpm install
pnpm --filter @clearfile/web users:hash
```

It asks for an email, a name, a role (`processor`, `closer` or `manager`) and a password of at least
12 characters. **The password is typed and never shown**, and is never stored in the repo. It prints
one line of JSON. Copy that line, and keep the password in a password manager. Make one user to
start. Do not paste the line into a chat or an email: it holds a password hash.

## (g) Make the settings file, on the VM

In the VM window:

```bash
sudo bash make-env.sh
```

It asks, one at a time. Hidden prompts show nothing while you type or paste; that is normal.

1. **SESSION_SECRET**: press Return to have a random one made and saved (it is never shown).
2. **User entry**: paste the line from step (f), press Return. Paste another person's line, or press
   Return on an empty prompt to finish. (The script puts the lines into the list the app expects.)
3. **AI mode**: choose **1 (off)** for now. The app then answers with recorded demo data, needs no
   key, and refuses PDF uploads. Choose 2 (gateway) or 3 (Gemini) only when you are ready for live AI.
   Then it asks for the key at a hidden prompt, and the two daily upload caps.
4. **Site address**: press Return to accept the free `...sslip.io` name, or type your own domain
   (its DNS `A` record must already point at the public IP).

It writes `/opt/clearfile/app.env` (mode 600, root only, holds the secrets) and
`/opt/clearfile/.env` (only the site address). It never prints a secret. If `app.env` already exists
it asks you to type `overwrite` first.

## (h) Send the app from the Mac

On the Mac, from the repo root, with Docker Desktop running:

```bash
HOST=203.0.113.10 SSH_KEY=~/.ssh/clearfile_oracle bash deploy/oracle/push-image.sh
```

(`SSH_USER` is `ubuntu` unless you change it. The same options exist as `--host`, `--user`, `--key`.)

It builds the image for ARM (`linux/arm64`, which an Apple-silicon Mac does natively; the first build
takes several minutes), keeps the image that was running as `clearfile-web:oracle-prev`, streams the
new one to the VM, copies `compose.yaml` and `Caddyfile`, starts everything, and then checks:

- `https://<site>/api/health` answers with `"status":"ok"` (it retries for up to 2 minutes while the free
  certificate is issued),
- `http://<site>/` redirects to `https://`,
- `https://<site>/` answers `307` to `/login`, which proves sign-in is on.

All three must say `PASS`.

## (i) Open it

Open `https://203-0-113-10.sslip.io` (your name) in a browser. You should see the sign-in page and a
padlock. Sign in with the email and password from step (f).

If a browser warns about the certificate, wait a minute and reload; if it stays, see the table in
(l).

## (j) Checklist before you share the link

- [ ] You signed in yourself, and without signing in you only get the sign-in page.
- [ ] Only **synthetic** PDFs (made-up names and numbers) are used.
- [ ] Before any **real** client file is uploaded: the AI provider's plan is confirmed, in writing, not
      to train on inputs (`docs/decisions/0006-gemini-transport.md`), and the title company approved it.
- [ ] Spend caps are set at the AI provider, and `AI_UPLOADS_PER_USER_PER_DAY` and `AI_UPLOADS_PER_DAY`
      are set (make-env.sh asks for them in live mode).
- [ ] You used one user with a strong password from a password manager, not a shared one.
- [ ] Nobody typed a secret into a chat, an email or a file in the repo.
- [ ] When the demo ends: run `make-env.sh` again with a **new** `SESSION_SECRET` (this signs everyone
      out) and without the users who should lose access, or stop or delete everything (below).

## (k) Update, roll back, stop, delete

Run these on the Mac from the repo root unless it says VM. On the VM, `cd /opt/clearfile` first so
`docker compose` finds the files.

- **Update:** pull the new code, then run the same `push-image.sh` command as in (h). It replaces the
  app and **empties the in-memory data**.
- **Roll back one deploy:**

  ```bash
  HOST=203.0.113.10 SSH_KEY=~/.ssh/clearfile_oracle bash deploy/oracle/push-image.sh --rollback
  ```

  It swaps `clearfile-web:oracle` and `clearfile-web:oracle-prev` on the VM and restarts. Running it
  again swaps back.
- **Change a setting** (a key, a user, the site): on the VM run `sudo bash make-env.sh`, then
  `cd /opt/clearfile && sudo docker compose up -d --force-recreate app`.
- **See what is happening (VM):** `cd /opt/clearfile && sudo docker compose ps` and
  `sudo docker compose logs -f caddy app` (stop with Ctrl+C). The Caddy log does not contain query
  strings, cookies, or the secret part of a client's `/status/...` link.
- **Stop (VM):** `cd /opt/clearfile && sudo docker compose down`. The certificate is kept. Start
  again with `sudo docker compose up -d`.
- **Delete everything:** in the Oracle console, **Compute > Instances > clearfile > More actions >
  Terminate**, and tick **Permanently delete the attached boot volume**. Then delete the instance's
  public IP if it is listed separately, optionally the VCN, and the `clearfile_oracle` key files on
  your Mac. Nothing keeps costing money after that.

## (l) Troubleshooting

| What you see                                               | Likely cause and fix                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Certificate not issued; `push-image.sh` health check fails | Port 80 or 443 is closed. Check the security list rules in (d), then on the VM `sudo iptables -S INPUT` (you should see `--dport 80`, `--dport 443` before a REJECT) and `sudo docker compose logs caddy`. Let's Encrypt must reach port 80 and 443 from the internet. |
| Caddy log says "rate limit" for sslip.io                   | Many people share sslip.io's certificate quota. Caddy tries a second authority by itself. If it still fails, wait and retry, or use your own domain.                                                                                                                   |
| `503 Sign-in is not set up.`                               | `app.env` is missing `SESSION_SECRET` (32+ characters) or `CLEARFILE_USERS` (a valid user). Run `sudo bash make-env.sh`, then `sudo docker compose up -d --force-recreate app`.                                                                                        |
| Sign-in says "did not match" for a right password          | The user line was changed on the way, or `users:hash` was run on another machine for another password. Make the line again and rerun `make-env.sh`.                                                                                                                    |
| `exec format error` in the app log                         | An amd64 (Intel) image was sent to the ARM VM. Always use `push-image.sh`, which builds with `--platform linux/arm64`. Do not build another way.                                                                                                                       |
| The app restarts, `Killed` or "out of memory" in the log   | Check `free -h` on the VM. The container is capped at 6 GB. Reading a big scanned PDF needs about 1 GB. Check nothing else is running; if it keeps happening, lower the PDF size you use.                                                                              |
| `push-image.sh`: "the VM is not ready"                     | `make-env.sh` was not run, or SSH points to the wrong machine. Do steps (e) and (g).                                                                                                                                                                                   |
| `Permission denied (publickey)`                            | Wrong `--key`, wrong `SSH_USER`, or the key pasted into the console was not the `.pub` of that key.                                                                                                                                                                    |
| `ssh: connect ... timed out`                               | The instance is not running, the IP is wrong, or you restricted port 22 to another address in (d).                                                                                                                                                                     |
| `Out of capacity` creating the VM                          | See (b) point 5.                                                                                                                                                                                                                                                       |
| Page loads but is very slow                                | A first request after a deploy warms up. If it stays slow, check `sudo docker stats --no-stream` for memory pressure.                                                                                                                                                  |

## What was tested

Tested on an Apple-silicon Mac with only local Docker (no cloud account, no SSH, no live model call):

- The image built with `docker buildx build --platform linux/arm64`, and started by `compose.yaml`
  behind Caddy with a throwaway settings file (read-only filesystem, tmpfs `/tmp`, user `node`,
  6 GB memory limit, no published app port).
- `https://localhost/api/health` answered 200, `/` answered 307 to `/login`, `/login` answered 200,
  `http://` redirected to `https://`, a wrong password gave the generic error, and the right password
  reached the home page.
- The Caddy log held no query strings, cookies, `Authorization` or `Referer`, and replaced a
  `/status/<token>` path with `/status/<redacted>`.
- Caddy refused a 31 MiB body (413) and passed a 29 MiB one; the app limit is 30 MiB.
- Caddy replaced a made-up `X-Forwarded-For: 1.2.3.4, 5.6.7.8` with one address (the one it saw), so
  the app, started with `TRUST_PROXY=1`, which reads the last entry (`apps/web/src/lib/auth/throttle.ts`),
  gets an address the visitor cannot choose.
- `make-env.sh` ran in an Ubuntu container: hidden prompts, user lines wrapped into the array,
  refusing to overwrite without typing `overwrite`, file mode 600; a name with a quote and a `$` in
  the password hash survived Docker Compose.
- The firewall edit in `setup-vm.sh` ran twice against a copy of Oracle's default rule set in a
  container: ACCEPT rules landed before the REJECT, nothing else opened, second run changed nothing.
  The IP check, the log-rotation merge, `bash -n` and `shellcheck` also passed.

**Not tested** (needs the real thing): creating the Oracle account and VM, the console steps above,
the Docker install from Docker's apt repository on a real VM, free-certificate issuance from Let's
Encrypt for an `sslip.io` name (the local run used Caddy's own test certificate), how the VM reports
its public IP, the SSH and `scp` parts of `push-image.sh` and the rollback, and Oracle's reclaim
rules. **Please report back** any step that differed: especially (c) and (d) wording, whether
`setup-vm.sh` printed the right public IP, and whether the certificate was issued on the first try.
