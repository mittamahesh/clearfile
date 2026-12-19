#!/usr/bin/env bash
# Runs the live smoke test against a real, deployed Clearfile site, from your own Terminal.
#
#   apps/web/scripts/smoke.sh
#
# It asks for the address (Enter keeps the default), your email, and your password. The password is
# typed hidden. The three values are exported for this one run only: they are never written to a
# file, never put on a command line, and are removed again when the run ends. Works in bash and zsh.
#
# It adds a few new files clearly marked "SMOKE TEST", and tells you which. Nothing already in the
# workspace is changed or deleted. See docs/deploy-vercel.md, "Smoke test the live site".

set -u

DEFAULT_URL="https://clearfile-title.vercel.app"
HERE="$(cd "$(dirname "$0")" && pwd)"
WEB_DIR="$(cd "$HERE/.." && pwd)"

forget() {
  unset SMOKE_BASE_URL SMOKE_EMAIL SMOKE_PASSWORD
}
trap forget EXIT
trap 'forget; exit 130' INT TERM

if [ ! -t 0 ]; then
  echo "Run this in an interactive Terminal: it asks for your password with a hidden prompt." >&2
  exit 2
fi

printf 'Site address [%s]: ' "$DEFAULT_URL"
read -r url
SMOKE_BASE_URL="${url:-$DEFAULT_URL}"

printf 'Email: '
read -r SMOKE_EMAIL

printf 'Password (hidden): '
read -r -s SMOKE_PASSWORD
printf '\n'

export SMOKE_BASE_URL SMOKE_EMAIL SMOKE_PASSWORD

cd "$WEB_DIR" || exit 2
pnpm run smoke
status=$?

forget
exit "$status"
