# Deploying Clearfile as one container

This guide puts the web app on the internet as a single Docker container, step by step. It assumes
you can use a terminal but have not run a server before. Read "Before you start" first.

## Before you start

**One container, exactly one copy.** The app keeps everything (demo files, uploaded PDFs' text, the
review decisions, the audit trail) in the server's memory (`docs/decisions/0003-persistence.md`).
There is no database in this mode (the demo). That has three consequences:

- A restart, a crash or a new deploy **empties it**. The demo goes back to its starting data and
  every uploaded document is gone. That is fine for a demo. It is not fine for real work.
- A second copy would have its own, different memory. Two people could see two different truths. So
  the host must be told: one machine, no autoscaling, no "scale to zero", no blue-green deploys.
- Serverless hosts (Vercel functions, Lambda and the like) run many short-lived copies. They do not
  fit the demo. See `docs/decisions/0010-one-container.md`.

A **live workspace** (`WORKSPACE_MODE=live`) is different: it saves to Postgres, starts empty, and is
the same on every copy, so it is the mode for a host with many copies. It is set up in
`docs/deploy-vercel.md` ("Live mode"). Everything below describes the demo in one container.

**Sign-in comes first.** The app runs behind its own sign-in (`AUTH_MODE=password`, set in the image;
`docs/decisions/0011-sign-in.md`). With no `SESSION_SECRET` or no valid user it answers every page with
a 503 and never opens up. Make the users with `pnpm --filter @clearfile/web users:hash` (see "Sign-in"
in the README) and do not put the address anywhere public until you have signed in once yourself.

**Real client documents must not be uploaded** until the AI provider's plan is confirmed to not train
on what you send (`docs/decisions/0006-gemini-transport.md`). In live mode the text of an uploaded
PDF, and a picture of each scanned page, go to an outside AI service. Use made-up documents only.

## What is in the image

One image, built from the `Dockerfile` in the repo root:

- Node 26 on Debian (glibc, not Alpine: the native canvas that draws scanned pages needs glibc).
- Only the built server, its static files and the few packages it needs. About 480 MB on disk (112 MB compressed), most of it Node and the base system.
- Runs as the unprivileged `node` user. It writes nothing to disk, so it also runs with a read-only
  filesystem (`docker run --read-only --tmpfs /tmp`). The `/tmp` folder is only there for Node itself.
- Listens on port 3000 on every address. `GET /api/health` answers `{"status":"ok","mode":"demo","database":"not-configured"}` with no
  sign-in and no other detail. The image has a built-in health check that calls it. For an uptime
  monitor use `GET /api/health?deep=1`, which answers 503 when a live office's database is down
  (see `docs/deploy-vercel.md`).
- Needs about 1 GB of memory (drawing a scanned page and reading a 25 MB PDF).

Try it on your own computer first (Docker must be running):

```bash
docker build -t clearfile-web:local .
docker run --rm -p 3000:3000 -e AUTH_MODE=off clearfile-web:local
```

Open http://localhost:3000. `AUTH_MODE=off` is only for this local try-out: it switches the sign-in
off. Never set it on a host. To check PDF reading inside the image, with the container running:

```bash
docker exec -i <container-name> node --input-type=module - /app/apps/web/.next/node_modules \
  < deploy/smoke/pdf-canvas-smoke.mjs
```

## Environment variables

Set these on the host, never in the repo and never in a chat. **Secret** means: anyone who has it can
act as you or spend your money, so it goes only into the host's secret store.

| Variable                                                                                 | Secret  | What it does                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AUTH_MODE`                                                                              | no      | Baked in as `password`. With no `SESSION_SECRET` or `CLEARFILE_USERS` the app refuses every page with a 503 (it fails closed). `off` is for local tests only.                                                                                                                                                                                                                           |
| `SESSION_SECRET`                                                                         | **yes** | Signs the sign-in cookie. Make one with `openssl rand -base64 48`. Changing it signs everyone out.                                                                                                                                                                                                                                                                                      |
| `CLEARFILE_USERS`                                                                        | **yes** | The people who may sign in: names, roles and password hashes. Make each entry with `pnpm --filter @clearfile/web users:hash` (the password is typed, never shown). Never put a plain password here.                                                                                                                                                                                     |
| `TRUST_PROXY`                                                                            | no      | Set `1` on a host that puts one proxy in front of the app (Fly, Render, Railway all do). The app then reads the visitor's address from the END of `X-Forwarded-For`, which that proxy wrote, so the sign-in throttle sees real addresses. Use `2` when two proxies are in front. Leave it unset when nothing is in front: there is then no per-address counter, only the per-email one. |
| `AI_MODE`                                                                                | no      | `live` turns on real model calls. Unset: the demo uses recorded answers, and an uploaded PDF is refused.                                                                                                                                                                                                                                                                                |
| `MODELGATE_API_KEY`                                                                      | **yes** | Key for the ModelGate gateway (the default live path).                                                                                                                                                                                                                                                                                                                                  |
| `GEMINI_API_KEY`                                                                         | **yes** | Key for Google Gemini. Used only when `AI_PROVIDER=gemini`.                                                                                                                                                                                                                                                                                                                             |
| `AI_PROVIDER`                                                                            | no      | `gemini` to call Gemini directly. Unset to use the gateway.                                                                                                                                                                                                                                                                                                                             |
| `AI_BASE_URL`                                                                            | no      | The gateway address. Use your own. Empty means the Anthropic API directly.                                                                                                                                                                                                                                                                                                              |
| `AI_MODEL`, `AI_MODEL_HARD`                                                              | no      | Model names. On the gateway they use dots (`claude-sonnet-5.5`, `claude-fable-5.1`).                                                                                                                                                                                                                                                                                                    |
| `GEMINI_MODEL`, `GEMINI_MODEL_HARD`                                                      | no      | Optional Gemini model names.                                                                                                                                                                                                                                                                                                                                                            |
| `AI_UPLOADS_PER_USER_PER_DAY`                                                            | no      | The most uploads one person may make a day (default 20). A spend cap: every upload is several model calls. Counted in memory per UTC day, so a restart starts the count again.                                                                                                                                                                                                          |
| `AI_UPLOADS_PER_DAY`                                                                     | no      | The most uploads for everyone together a day (default 100). Your overall spend cap.                                                                                                                                                                                                                                                                                                     |
| `CLEARFILE_LINK_SECRET`                                                                  | **yes** | Signs the client status links. A random one is made at start if unset, which breaks old links after every restart.                                                                                                                                                                                                                                                                      |
| `MAIL_PROVIDER`, `MAIL_API_KEY`, `MAIL_FROM`, `MAIL_REPLY_TO`, `MAIL_ALLOWED_RECIPIENTS` | no      | Send follow-up emails from a live workspace (`resend` is the only provider). Unset: approving records the decision and nothing is sent. `MAIL_ALLOWED_RECIPIENTS` is the safe test mode (see `docs/deploy-vercel.md`). Bounces and inbound mail are not handled.                                                                                                                        |
| `PORT`, `HOSTNAME`                                                                       | no      | Already `3000` and `0.0.0.0` in the image. Leave them.                                                                                                                                                                                                                                                                                                                                  |

Also set a spending limit with the AI provider itself. The two upload limits above are a first guard,
not a replacement.

## Free hosting: an Oracle Always Free VM

To host the demo for no money, use the kit in `deploy/oracle/` and the step-by-step guide
[`docs/deploy-oracle.md`](deploy-oracle.md): one ARM VM, Caddy for free HTTPS on an `...sslip.io`
name, and an image built on your Mac and sent over SSH (no GitHub login on the VM). The decision is
`docs/decisions/0012-oracle-free-hosting.md`. The kit has not been run against a real Oracle account
yet (see the guide's "What was tested").

## Deploy to Fly.io

Fly.io is the example because it runs one small machine cheaply and handles HTTPS for you. Other hosts
work the same way: see `deploy/render.yaml` and `deploy/railway.json`.

1. Make a Fly account yourself, add a payment method, and install and log in with the `fly` command
   (`fly auth login`). Nothing in this repo logs in for you.
2. From the repo root, edit `deploy/fly.toml` and change `app` to a name nobody else has.
3. Create the app without deploying. `--ha=false` keeps it to one machine:

   ```bash
   fly launch --no-deploy --copy-config --ha=false --config deploy/fly.toml --dockerfile Dockerfile
   ```

4. Set the secrets. `read -s` asks for each value without showing it, so it never lands in your shell
   history or on screen. Paste the value, press Return:

   ```bash
   read -s -p "SESSION_SECRET: " SESSION_SECRET; echo
   read -s -p "CLEARFILE_USERS: " CLEARFILE_USERS; echo
   fly secrets set --stage SESSION_SECRET="$SESSION_SECRET" CLEARFILE_USERS="$CLEARFILE_USERS"
   unset SESSION_SECRET CLEARFILE_USERS
   ```

   Generate the session secret first in another window with `openssl rand -base64 48` (copy it from
   the terminal, do not paste it into a chat). For live AI, in the same way:

   ```bash
   read -s -p "MODELGATE_API_KEY: " KEY; echo
   fly secrets set --stage MODELGATE_API_KEY="$KEY"; unset KEY
   fly secrets set --stage AI_MODE=live AI_BASE_URL=https://your-gateway.example \
     AI_MODEL=claude-sonnet-5.5 AI_MODEL_HARD=claude-fable-5.1 \
     AI_UPLOADS_PER_USER_PER_DAY=10 AI_UPLOADS_PER_DAY=50
   ```

   (Use `GEMINI_API_KEY` and `AI_PROVIDER=gemini` instead if you use Gemini. The values that are not
   secret may also go in the `[env]` part of `deploy/fly.toml`.)

5. Deploy, then look:

   ```bash
   fly deploy --config deploy/fly.toml --dockerfile Dockerfile
   fly status        # one machine, state "started", checks passing
   fly logs          # watch the start; stop with Ctrl+C
   fly machines list  # confirm there is only one machine
   ```

   Staged secrets (`--stage`) are applied by this deploy. Without `--stage`, `fly secrets set` itself
   restarts the machine and empties the in-memory data.

6. Open the address `fly status` shows (`https://<app>.fly.dev`).

**Update:** run `fly deploy` again. The machine is replaced and **the in-memory data is lost**.

**Roll back:** `fly releases` lists releases. `fly deploy --image <the older image from that list>`
puts an older build back. The data is lost again.

**Stop:** `fly scale count 0` turns it off. Do not leave a demo with real-looking data running.

## Checklist before you share the URL

- [ ] The address starts with `https://` and an `http://` address redirects to it. Share only that.
- [ ] You can sign in with the test user, and without signing in you get the sign-in page (not data).
- [ ] You made exactly **one** test user, with a strong password you keep in a password manager.
- [ ] `https://<app>/api/health` answers `"status":"ok"` (with the mode and the database word) and shows nothing else.
- [ ] You uploaded a **synthetic** PDF (made-up names and numbers) and it was read and reviewed.
- [ ] You read the privacy notice next to the upload control and it says what the data does.
- [ ] The AI provider's plan is confirmed **not to train on inputs**, in writing, for this account.
- [ ] Spending limits are set at the provider, and `AI_UPLOADS_PER_USER_PER_DAY` and
      `AI_UPLOADS_PER_DAY` are set.
- [ ] `fly machines list` shows one machine.
- [ ] Nobody has typed a secret into a chat, an email or a file in the repo.

## What is not production ready

This is a demo host, not a place for client files.

- **No database.** Restart, crash or deploy loses everything, including the audit trail.
- **No backups.** There is nothing to back up, and nothing to restore.
- **No MFA** (second step at sign-in) and **no password reset.** A forgotten password means changing
  `CLEARFILE_USERS` and deploying, which also empties the data.
- **Single tenant.** One company's demo data. Tenant walls exist in the code and are tested, but the
  sign-in does not yet map people to several companies.
- **One machine** with no failover. If it is down, the app is down.
- **No stored original files**, no virus scanning, no retention rules (`docs/decisions/0008-uploaded-documents.md`).
- **AI terms not confirmed.** Do not upload real client documents until the provider plan is
  confirmed not to train on inputs, and the title company has approved it.
- A licensed person still approves every external send, legal field and release of money. Nothing
  here changes that.

The next steps are Postgres behind the existing `Store` interface (`docs/decisions/0003-persistence.md`),
then more than one instance becomes possible.

## What is not checked

The image was built and run on an Apple-silicon laptop and in CI-style checks (health, read-only
filesystem, non-root, PDF reading and page drawing). No host account was used. The Fly, Render and
Railway files were written from each host's documentation and have **not been run**: expect to adjust
a setting on first use.
