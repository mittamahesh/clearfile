# Deploy on Vercel (free Hobby plan)

A quick, free way to put the demo behind sign-in. It works, with limits that come from how Vercel
runs apps. The better home for this app is one long-running container: see `docs/deploy.md` and
`docs/deploy-oracle.md`.

## What you get, and the limits

- A public address `https://<project>.vercel.app`, HTTPS, and the app's own sign-in
  (`docs/decisions/0011-sign-in.md`). Sessions are signed cookies, so sign-in works on Vercel.
- **In demo mode data is in memory** (`docs/decisions/0003-persistence.md`) and Vercel runs many
  short-lived copies of the app. A copy that goes idle is dropped, so demo data and uploads reset, and
  two visitors can reach different copies. An approval can look as if it did not stick. This is fine
  for looking around, not for real work. For real work use **live mode** (below), which saves to
  Postgres.
- **Request bodies are limited to about 4.5 MB**, so PDF uploads of normal size fail. Keep live AI off
  on Vercel (`AI_MODE` unset): then nothing is read by a model and no AI credit is spent.
- The login lockout counts per copy, so it is weaker than on one container.
- The free Hobby plan is for non-commercial use.

## How it was set up

Project root directory `apps/web`, framework Next.js, Node 24, "include source files outside the root
directory" on. `apps/web/next.config.ts` skips `output: "standalone"` when `VERCEL` is set, because
Vercel packs the app itself; the container build is unchanged.

Environment variables (Production), all stored as secrets:

| Name              | Value                                                                    |
| ----------------- | ------------------------------------------------------------------------ |
| `AUTH_MODE`       | `password` (fails closed with a 503 until the two below are set)         |
| `SESSION_SECRET`  | `openssl rand -base64 48`, piped straight in, never printed              |
| `CLEARFILE_USERS` | a JSON array built from `apps/web/scripts/users-hash.mjs` output         |
| `TRUST_PROXY`     | `1` (Vercel replaces `X-Forwarded-For`, so the last entry is the client) |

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

## Live mode (a real office on Neon Postgres)

`WORKSPACE_MODE=live` turns the demo into a workspace that **starts empty, is saved in Postgres and is
the same on every server copy** (`docs/decisions/0014-live-workspace-persistence.md`). With the
variable unset nothing changes: it is the demo above.

### Set it up

1. In the Vercel project, open **Storage**, add **Neon Postgres** and connect it to the project. The
   integration sets `DATABASE_URL` (some versions name it `POSTGRES_URL`; either is read). Do not copy
   the address anywhere else.
2. Set the other variables for Production (as secrets), next to the sign-in ones in the table above:

   | Name                    | Value                                                                                                                                                          |
   | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | `WORKSPACE_MODE`        | `live`                                                                                                                                                         |
   | `OFFICE_NAME`           | The office's name as people should see it. Optional; the default is `My office`.                                                                               |
   | `OFFICE_TIMEZONE`       | Optional. Fallback time zone for "today" (an IANA name such as `America/Chicago`, the default). See below.                                                     |
   | `DATABASE_URL`          | Set by the Neon integration. A `postgres://` address with `sslmode=require`.                                                                                   |
   | `CLEARFILE_LINK_SECRET` | `openssl rand -base64 48`. Needed so client status links work from every server copy.                                                                          |
   | one AI key              | `MODELGATE_API_KEY`, or `AI_PROVIDER=gemini` with `GEMINI_API_KEY`. In live mode the AI is on whenever its key is set; with no key nothing is read by a model. |

3. Redeploy. The first request creates the tables (`workspace_snapshots` and `app_users`) by itself.
   People who can sign in come from `CLEARFILE_USERS` and from the people a manager adds in the app
   (below). Nobody is ever removed from the office's record, because the audit trail still names them.

In live mode "now" is the real time, read in **each person's own time zone**: the browser sets a small
`clearfile-tz` cookie (an IANA zone name, no secret, one year) and the server uses it for "due today",
activity times and the greeting. Until a browser has sent it (a first visit, a client status link),
the server uses `OFFICE_TIMEZONE`, then `America/Chicago`; a value that is not a real zone is ignored.
The demo is unchanged: it always uses its fixed day.

Live mode **needs sign-in** (`AUTH_MODE=password`, set up). It refuses to start without it, so a real
office is never open to anyone who finds the address.

### People: who can sign in

- **`CLEARFILE_USERS` is the first list.** Put at least one **manager** in it (made with
  `apps/web/scripts/users-hash.mjs`, as above). Those people are "set up by admin": the app cannot
  change, remove or re-password them, and if the same email is also added in the app the list wins.
- **Everyone else is added by a manager in the app.** Sign in as a manager and open **Settings >
  People**: add a person (name, email, role). The app makes a temporary password and shows it **once**
  with a Copy button. Give it to them and ask them to change it under **Settings > Your password**
  (at least 12 characters, current password required). The password is never stored or logged in
  plain, only its scrypt hash, in the `app_users` table next to the saved office.
- **Remove or change** a person in the same place. A removed person is signed out on their very next
  request (their cookie is checked against the current list every time), and a changed role applies at
  once. You cannot remove yourself, change your own role, or remove or demote the last manager. Every
  change is written to the audit trail ("added by ..."), and the last five show on that page.
- **A forgotten password** for someone added in the app: remove them and add them again for a new
  temporary password (their old sessions end). For someone in `CLEARFILE_USERS`, make a new hash and
  redeploy.
- **Backups:** `app_users` is in the same database, so Neon's point-in-time restore covers it. A
  restore also brings back anyone removed after that moment.
- Details and limits: `docs/decisions/0015-people-in-the-app.md`.

### Watching it from outside (uptime monitors)

- `GET /api/health` is for **liveness**. It answers 200 whenever the server is running, even if the
  database is down, and says so in a word (`"database":"unreachable"`). Use it for the host's own
  health check, so a database outage does not make the host restart a healthy server.
- `GET /api/health?deep=1` is for **uptime monitors** (UptimeRobot, Better Stack and the like). In a
  live office it answers **503** with `{"status":"unavailable","mode":"live","database":"unreachable"}`
  (or `"not-configured"`) when the database cannot be used, and 200 with `"status":"ok"` when one cheap
  query answers. In the demo there is no database to ask, so it answers 200. Point the monitor at the
  deep address and alert on any non-200. Like the plain check it needs no sign-in, is never cached and
  shows no address, version or driver error. `?deep=true` works too; any other value is the plain check.

### If something is missing

- No usable `DATABASE_URL`: every page and action answers **503** with "Live mode is on but the
  database is not set up." It never falls back to memory. `GET /api/health` still answers 200 and says
  which part: `{"status":"ok","mode":"live","database":"not-configured"}`. `database` is `ok`,
  `unreachable` or `not-configured`, checked with one cheap query. It never shows the address or the
  driver's error.
- The database is set up but cannot be reached right now: pages fail with the framework's plain error
  page, nothing is changed, and the next request tries again. Health says `unreachable`.

### What works in live mode, and what does not

- Works: sign-in and sign-out (both audited, with a retry), people added and removed by a manager, the inbox, files, queue, reviews, follow-up
  drafts and their approval (two people), uploaded PDFs (read and dropped, text kept), reports, and
  the money gate and settlement sign-off. Each money action is saved as the signed-in person, so the
  rule that two different people must approve holds even when two people share a role.
- **Demo tools are off**: the sample contract, the sample inbound mail and "Start the demo over" say so
  and change nothing.
- **Sending is off until you set it up** (next section). Without the `MAIL_` settings, approving a
  follow-up records the decision only: the draft stays "Approved, not sent" and no email leaves.
- **Bounces and replies are not handled.** "Sent" means the mail provider accepted the message.
- Several screens still use the fixed demo date (December 2026) for "today". The real clock is not
  wired through them yet.

### Sending email (optional)

Follow-ups are drafts until a person approves them. To let the approval also send the email
(`docs/decisions/0016-sending-follow-ups.md`), set these in Vercel (Project > Settings > Environment
Variables, as secrets, for Production), then redeploy:

| Name                      | Value                                                                                                                                                                                                                                                                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MAIL_PROVIDER`           | `resend`. Without it nothing is sent and the app says "Sending is not set up: approval records your decision only."                                                                                                                                                                                                                               |
| `MAIL_API_KEY`            | The provider's API key (Resend: an API key with sending access). Never put it in the repository, a screenshot or a chat.                                                                                                                                                                                                                          |
| `MAIL_FROM`               | A sender at a **verified** domain, for example `Your Office <orders@yourdomain.example>`.                                                                                                                                                                                                                                                         |
| `MAIL_REPLY_TO`           | Optional. One address replies should go to.                                                                                                                                                                                                                                                                                                       |
| `MAIL_ALLOWED_RECIPIENTS` | Optional, and the safe way to start. A comma list of addresses and `@domain` entries (`me@yourdomain.example, @yourdomain.example`). While it is set, **every other address is refused**, with "Test mode: only these addresses can be written to". Remove it to write to anyone. A value that is empty or has a typo in it sends nothing at all. |

- **Verify the sending domain at the provider first** (in Resend: Domains, then add the DNS records it
  shows: SPF and DKIM). Until it is verified the provider rejects the sender and the follow-up shows
  "Not sent" with the provider's reason. Use a sub-domain you do not receive mail on if you can.
- **Start in test mode.** Set `MAIL_ALLOWED_RECIPIENTS` to your own address, make a follow-up for a file
  whose contact is you, approve it as a second person, and check the message arrives. Then remove the
  setting. The follow-ups card says "Test mode" while it is on.
- A wrong or half-set configuration says "Sending is set up wrongly, so nothing can be sent" and does
  not send. It never prints a setting.
- If a send shows **Unknown: check the provider**, look at the provider's own log (Resend: Emails). The
  app never sends that message again by itself. If it did not go, ask for the follow-up to be drafted again.
- **Bounces, complaints and inbound mail are not handled yet.** A message the provider accepted can
  still bounce; look at the provider's dashboard.
- `MAIL_BASE_URL` exists only so the automated tests can point the sender at a fake provider on the
  same machine. Do not set it in Vercel.

### Limits to know about

- **Whole-workspace conflicts.** The office is one saved document. If two people save within the same
  moment, even on different files, the second is refused with "Someone else changed this file a moment
  ago. Reload and try again." and none of that change is kept. Work is never overwritten and never
  re-run on its own (an AI read could be spent twice). Fine for a small office; if it hurts, the
  document is split per file.
- **PDFs over about 4 MB cannot be uploaded on Vercel.** A function takes a request of about 4.5 MB.
  Larger files need a later step (a direct upload to storage). Uploaded PDFs are read in memory and
  dropped; only their text is saved.
- **Size.** Each save writes the whole document. A small office's year is a few megabytes.
- The client status links need `CLEARFILE_LINK_SECRET`. Without it each server copy makes its own and
  links fail on the others.
- The free Hobby plan is for **non-commercial** use. A real office needs the Pro plan, and a Neon plan
  with enough history (below).

### Backups

Neon keeps history and can restore the database to a point in time (**Branches > Restore** in the Neon
console; the free plan keeps a short window, paid plans longer). Restoring brings back the whole
workspace as it was, including the audit trail. Test a restore into a new branch before you rely on it.

## Smoke test the live site

A hand-run check of the real, deployed site: live mode, Neon Postgres and the real AI. It is not
part of CI and never runs there (`pnpm test:e2e` only looks in `e2e/`, and the smoke project needs
`SMOKE_BASE_URL`, which CI never sets). Run it in your own Terminal after a deploy:

```bash
apps/web/scripts/smoke.sh
```

It asks for the site address (Enter keeps `https://clearfile-title.vercel.app`), your email, and your
password (typed hidden, with `read -s`). The three values are exported for that one run only: never
written to a file, never on a command line, and unset when it ends. No trace, video, screenshot or
HTML report is kept, no sign-in is saved, and every line it prints has the email and password taken
out. Use a manager or processor account you are happy to use for a check. Without the script, set
`SMOKE_BASE_URL`, `SMOKE_EMAIL` and `SMOKE_PASSWORD` yourself and run
`pnpm --filter @clearfile/web smoke`; with no `SMOKE_BASE_URL` it stops at once with a plain message.

What it checks, one row each in the summary table at the end (step, PASS or FAIL, one-line reason):

- the health check says `mode: live` and `database: ok`;
- sign in; the greeting on Today matches this computer's clock, and another time zone's clock;
- the sidebar, and Today, Files, Inbox, Money gate, Reports, Settings and New file, load with no
  console errors;
- a file made with **Type the details** is still there after a reload and in Files;
- **the real AI**, twice: a fixed made-up contract pasted as text, and the same kind of contract as a
  small PDF made on the fly. For each of the property address, buyer, seller, price, earnest money,
  contract date and closing date it prints PASS or FAIL: the value was accepted, matches what the
  contract says (small differences in wording, case, punctuation or date style are fine), and has a
  quote and page that really are in the document. Each read takes up to a minute or two;
- a client status link opens with no sign-in, shows no staff pages or data, and a changed link is
  refused; sign out; a wrong password shows "That email and password did not match."; a private page
  sends a stranger to sign-in.

The exit code is non-zero if any row fails.

**What it leaves behind.** Three new files, all marked `SMOKE TEST` (a typed one, one from the pasted
contract and one from the PDF), at the intake stage, plus audit entries for the sign-ins. The run
lists them at the end. It never starts them and never changes or deletes anything that was there
before; delete them or ignore them. The real AI is called twice (three reads each), so it costs a few
cents and counts toward the daily AI limit. The wrong-password step is one failed sign-in; five in
15 minutes lock that email out for a while, so do not run it over and over in a row.

The code is in `apps/web/smoke/`; its settings check has a unit test (`guard.test.ts`).
