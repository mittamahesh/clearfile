# 0012: Free hosting on an Oracle Always Free VM

Status: accepted

The owner wants to show the demo online without paying for hosting. ADR 0010 fixed the shape of the app (one long-lived container, in-memory store, sign-in on); this picks the free place to run it.

## Decision

Run the one container on an **Oracle Cloud Always Free Ampere A1 VM** (Ubuntu 24.04, arm64; the guide uses 2 OCPU and 12 GB of the free 4 OCPU and 24 GB), with **Caddy** in the same Docker Compose project for HTTPS. The kit is in `deploy/oracle/` and the guide is `docs/deploy-oracle.md`.

- **One container, still.** `compose.yaml` has one `app` service with no published port. Only Caddy reaches it. The root file system is read-only (`/tmp` is a tmpfs), all capabilities are dropped, and memory is capped at 6 GB.
- **Free HTTPS without a domain.** The host name is `<public-ip-with-dashes>.sslip.io`, which resolves to that IP, and Caddy gets a Let's Encrypt certificate for it automatically. An own domain works by changing `SITE_ADDRESS`.
- **The repo stays private and the VM holds no GitHub credential.** The image is built on the owner's Apple-silicon Mac (native `linux/arm64`) and streamed with `docker save | gzip | ssh ... docker load`. No registry. The previous image is kept as `clearfile-web:oracle-prev` so a deploy can be rolled back.
- **One proxy hop.** Caddy is the only proxy, so the app runs with `TRUST_PROXY=1` (ADR 0011). Caddy does not trust an incoming `X-Forwarded-For` (no `trusted_proxies`): it replaces it with the address it saw, so the entry the app reads from the end is one the visitor cannot choose. Checked locally by sending a made-up header through the real Caddyfile to an echo server.
- **Secrets only on the VM.** `make-env.sh` asks for them at hidden prompts and writes `/opt/clearfile/app.env` (mode 600). Values are single-quoted because Docker Compose reads `$` in an `env_file`, and the password hashes contain several.
- **Caddy's log is safe to read.** It drops query strings, cookies, `Authorization`, `Referer` and `Location`, and replaces the path of `/status/<token>` (a client's secret link) with `/status/<redacted>`.
- **Body limit 30 MiB** in Caddy, the same as the app's server-action limit, so an oversize upload is refused before it reaches the app.

## Rejected

- **Vercel:** serverless functions run many short-lived copies, so the in-memory store, the sign-in throttle and the upload counters would split and reset (ADR 0010), and the request body limit is small compared with a 25 MB PDF.
- **Render free:** 512 MB of memory is too little for drawing a scanned page and reading a 25 MB PDF, and a free service sleeps after a quiet spell, which empties the memory.
- **Fly.io and Railway:** no longer free. They stay as paid templates in `deploy/`.
- **Pulling the image on the VM** from GitHub's registry: needs a credential on the VM for a private repo. Sending the image from the Mac avoids it.

## Consequences and limits

- Free only inside Always Free; Oracle can reclaim idle free machines. Free ARM capacity is often "out of capacity".
- One VM, no failover, no backups, and the store is in memory, so every restart and deploy resets the demo data. Still a demo host (`docs/deploy.md`, "What is not production ready").
- The kit was written from the documentation of Oracle, Docker, Caddy and sslip.io and checked locally without a cloud account. The owner's first real run is the test; the guide lists what was and was not exercised.
