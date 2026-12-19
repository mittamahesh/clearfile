# Oracle Always Free kit

Everything needed to run Clearfile for free on one Oracle Cloud Always Free ARM VM, behind free
HTTPS. The step-by-step guide for a non-expert is [`docs/deploy-oracle.md`](../../docs/deploy-oracle.md).
None of these files holds a secret.

| File            | Runs on | What it does                                                                                                                         |
| --------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `setup-vm.sh`   | the VM  | Once, with sudo: Docker, host firewall for 80 and 443, security updates, swap, log rotation. Prints the free `...sslip.io` name.     |
| `make-env.sh`   | the VM  | Asks for the secrets at hidden prompts and writes `/opt/clearfile/app.env` (mode 600) and `/opt/clearfile/.env`.                     |
| `push-image.sh` | the Mac | Builds the `linux/arm64` image, streams it over SSH, copies the files below, starts it, checks it. `--rollback` goes back one build. |
| `compose.yaml`  | the VM  | The app (one copy, read-only, 6 GB cap, no published port) and Caddy (ports 80 and 443, certificates in a volume).                   |
| `Caddyfile`     | the VM  | HTTPS, HSTS, a 30 MiB body limit, and an access log with no query strings, cookies or `/status/` tokens.                             |

No registry and no GitHub login is used on the VM; the repo can stay private.
