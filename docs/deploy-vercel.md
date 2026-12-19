# Deploy on Vercel (free Hobby plan)

A quick, free way to put the demo behind sign-in. It works, with limits that come from how Vercel
runs apps. The better home for this app is one long-running container: see `docs/deploy.md` and
`docs/deploy-oracle.md`.

## What you get, and the limits

- A public address `https://<project>.vercel.app`, HTTPS, and the app's own sign-in
  (`docs/decisions/0011-sign-in.md`). Sessions are signed cookies, so sign-in works on Vercel.
- **Data is in memory** (`docs/decisions/0003-persistence.md`) and Vercel runs many short-lived copies
  of the app. A copy that goes idle is dropped, so demo data and uploads reset, and two visitors can
  reach different copies. An approval can look as if it did not stick. This is fine for looking
  around, not for real work.
- **Request bodies are limited to about 4.5 MB**, so PDF uploads of normal size fail. Keep live AI off
  on Vercel (`AI_MODE` unset): then nothing is read by a model and no AI credit is spent.
- The login lockout counts per copy, so it is weaker than on one container.
- The free Hobby plan is for non-commercial use.

## How it was set up

Project root directory `apps/web`, framework Next.js, Node 24, "include source files outside the root
directory" on. `apps/web/next.config.ts` skips `output: "standalone"` when `VERCEL` is set, because
Vercel packs the app itself; the container build is unchanged.

Environment variables (Production), all stored as secrets:

| Name             | Value                                                                         |
| ---------------- | ----------------------------------------------------------------------------- |
| `AUTH_MODE`      | `password` (fails closed with a 503 until the two below are set)              |
| `SESSION_SECRET` | `openssl rand -base64 48`, piped straight in, never printed                   |
| `CLEARFILE_USERS`| a JSON array built from `apps/web/scripts/users-hash.mjs` output              |
| `TRUST_PROXY`    | `1` (Vercel replaces `X-Forwarded-For`, so the last entry is the client)      |

## Commands

```bash
npx vercel login
npx vercel link --yes --project <name> --scope <your-personal-scope>
npx vercel deploy --prod --scope <your-personal-scope>
```

Make a user without printing the hash: run `node apps/web/scripts/users-hash.mjs > <private file>` in
your own terminal (the password prompt is hidden), wrap the entry in `[...]`, pipe the file into
`vercel env add CLEARFILE_USERS production`, then delete the file. Rotate `SESSION_SECRET` to sign
everyone out. `vercel remove <deployment>` takes a deployment down.
