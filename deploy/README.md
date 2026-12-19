# Deploy templates

Settings files for hosts that run a Docker image. None holds a secret. The steps, the full list of
environment variables and the checklist before sharing a link are in [`docs/deploy.md`](../docs/deploy.md).

| File                         | Host                  | Notes                                                                                                                                                |
| ---------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fly.toml`                   | Fly.io                | One machine, 1 GB, no auto-stop, health check on `/api/health`. The guide uses this one.                                                             |
| `render.yaml`                | Render                | A Blueprint. Secrets are marked `sync: false` and typed into the dashboard.                                                                          |
| `railway.json`               | Railway               | Build and health settings. Set the variables in the Railway dashboard.                                                                               |
| `oracle/`                    | Oracle Always Free VM | The free option: Compose with Caddy for HTTPS, plus scripts to set up the VM and send the image. See `oracle/README.md` and `docs/deploy-oracle.md`. |
| `smoke/pdf-canvas-smoke.mjs` | any                   | Checks, inside the finished image, that PDF reading and page drawing work. CI runs it.                                                               |

Rules for every host:

- Exactly **one** instance. The store is in memory (`docs/decisions/0003-persistence.md`), so a
  second copy would hold different data, and a restart empties it.
- At least **1 GB** of memory.
- Send traffic to port 3000 and use `/api/health` as the health check.
- Only the Fly file has been written against the host's documented settings; none of the three has
  been run against a real account yet (see "What is not checked" in `docs/deploy.md`).
