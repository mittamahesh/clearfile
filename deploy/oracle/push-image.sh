#!/usr/bin/env bash
# Builds the app image on YOUR Mac and sends it to the Oracle VM over SSH. Run it from the repo root:
#
#   HOST=203.0.113.10 SSH_KEY=~/.ssh/clearfile_oracle bash deploy/oracle/push-image.sh
#   bash deploy/oracle/push-image.sh --host 203.0.113.10 --key ~/.ssh/clearfile_oracle
#   bash deploy/oracle/push-image.sh --host ... --key ... --rollback     # go back one deploy
#
# Why the Mac builds it: the repo is private and the VM has no GitHub login. The image is built for
# linux/arm64 (the Oracle Ampere A1 CPU; an Apple-silicon Mac builds that natively) and streamed
# with `docker save | gzip | ssh ... docker load`. No registry and no credential is involved; the
# only login used is your SSH key.
#
# Settings (a flag wins over the environment variable):
#   --host / HOST            the VM's public IP or name (required)
#   --user / SSH_USER        the SSH user on the VM (default: ubuntu)
#   --key  / SSH_KEY         path to your PRIVATE key (it is only used by your own ssh, never sent)
#   --site / SITE_ADDRESS    the web address to check at the end (default: read from the VM)
#   --rollback               put the previous image back instead of deploying
#   --verify-only            only run the final web checks against --site (no ssh, no build)
#   --insecure               accept a self-signed certificate in the web checks (local rehearsal only)
set -euo pipefail

IMAGE=clearfile-web:oracle
PREV=clearfile-web:oracle-prev
REMOTE_DIR=/opt/clearfile

HOST=${HOST:-}
SSH_USER=${SSH_USER:-ubuntu}
SSH_KEY=${SSH_KEY:-}
SITE_ADDRESS=${SITE_ADDRESS:-}
ROLLBACK=0
VERIFY_ONLY=0
CURL_TLS=()

say() { printf '\n==> %s\n' "$*"; }
die() { printf 'Error: %s\n' "$*" >&2; exit 1; }
usage() { sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'; }

while [ $# -gt 0 ]; do
  case $1 in
    --host) HOST=${2:?--host needs a value}; shift 2 ;;
    --user) SSH_USER=${2:?--user needs a value}; shift 2 ;;
    --key) SSH_KEY=${2:?--key needs a value}; shift 2 ;;
    --site) SITE_ADDRESS=${2:?--site needs a value}; shift 2 ;;
    --rollback) ROLLBACK=1; shift ;;
    --verify-only) VERIFY_ONLY=1; shift ;;
    --insecure) CURL_TLS=(-k); shift ;;
    -h | --help) usage; exit 0 ;;
    *) die "unknown option: $1 (try --help)" ;;
  esac
done

# ---- The web checks (also used on their own with --verify-only)
verify() {
  local site=$1 body code loc deadline
  say "Checking https://$site (the first certificate can take a minute or two)"
  deadline=$((SECONDS + 120))
  until body=$(curl -sS --max-time 10 ${CURL_TLS[@]+"${CURL_TLS[@]}"} "https://$site/api/health" 2>/dev/null) &&
    [[ "$body" == *'"status":"ok"'* ]]; do
    if [ "$SECONDS" -ge "$deadline" ]; then
      printf 'FAIL  https://%s/api/health did not answer {"status":"ok"} within 2 minutes.\n' "$site"
      printf '      Last answer: %s\n' "${body:-none}"
      printf '      See "Troubleshooting" in docs/deploy-oracle.md (ports 80 and 443, then: sudo docker compose logs caddy).\n'
      return 1
    fi
    sleep 5
  done
  printf 'PASS  https://%s/api/health -> %s\n' "$site" "$body"

  local failed=0
  read -r code loc < <(curl -sS --max-time 10 -o /dev/null -w '%{http_code} %{redirect_url}\n' "http://$site/" || echo "000 -")
  if [ "$code" = "308" ] || [ "$code" = "301" ] || [ "$code" = "302" ] || [ "$code" = "307" ]; then
    case $loc in
      https://"$site"*) printf 'PASS  http://%s/ redirects (%s) to %s\n' "$site" "$code" "$loc" ;;
      *) printf 'FAIL  http://%s/ redirects to %s, not to https\n' "$site" "$loc"; failed=1 ;;
    esac
  else
    printf 'FAIL  http://%s/ answered %s, expected a redirect to https\n' "$site" "$code"; failed=1
  fi

  # A page request, as a browser sends it. Without this Accept header the app answers 401 to non-pages.
  read -r code loc < <(curl -sS --max-time 10 ${CURL_TLS[@]+"${CURL_TLS[@]}"} -H 'Accept: text/html' -o /dev/null -w '%{http_code} %{redirect_url}\n' "https://$site/" || echo "000 -")
  case "$code $loc" in
    "307 https://$site/login"*) printf 'PASS  https://%s/ -> 307 %s (sign-in is on)\n' "$site" "$loc" ;;
    *) printf 'FAIL  https://%s/ answered %s %s, expected 307 to /login\n' "$site" "$code" "$loc"; failed=1 ;;
  esac
  return "$failed"
}

if [ "$VERIFY_ONLY" -eq 1 ]; then
  [ -n "$SITE_ADDRESS" ] || die "--verify-only needs --site"
  verify "$SITE_ADDRESS"
  exit $?
fi

# ---- Preflight on the Mac
[ -n "$HOST" ] || die "set HOST (or --host) to the VM's public IP"
for tool in docker ssh scp gzip curl; do command -v "$tool" >/dev/null || die "$tool is not installed"; done
[ -z "$SSH_KEY" ] || [ -r "$SSH_KEY" ] || die "cannot read the SSH key: $SSH_KEY"
if [ "$ROLLBACK" -eq 0 ]; then
  [ -f Dockerfile ] && [ -f deploy/oracle/compose.yaml ] || die "run this from the repo root"
  docker info >/dev/null 2>&1 || die "Docker is not running on this Mac"
fi

SSH_OPTS=(-o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30)
[ -z "$SSH_KEY" ] || SSH_OPTS+=(-i "$SSH_KEY")
TARGET="$SSH_USER@$HOST"
# The command strings are built on the Mac on purpose; every value in them is checked or fixed.
# shellcheck disable=SC2029
remote() { ssh "${SSH_OPTS[@]}" "$TARGET" "$@"; }
COMPOSE="sudo docker compose -f $REMOTE_DIR/compose.yaml --env-file $REMOTE_DIR/.env"

say "Checking the VM is ready"
remote "sudo test -f $REMOTE_DIR/app.env && test -f $REMOTE_DIR/.env && docker --version >/dev/null" ||
  die "the VM is not ready: run setup-vm.sh and make-env.sh on it first (docs/deploy-oracle.md)"

if [ -z "$SITE_ADDRESS" ]; then
  SITE_ADDRESS=$(remote "sed -n 's/^SITE_ADDRESS=//p' $REMOTE_DIR/.env" | tr -d '[:space:]')
fi
[ -n "$SITE_ADDRESS" ] || die "could not read SITE_ADDRESS from the VM; pass --site"

if [ "$ROLLBACK" -eq 1 ]; then
  say "Rolling back to the previous image"
  remote "set -eu
    sudo docker image inspect $PREV >/dev/null 2>&1 || { echo 'There is no previous image to go back to.' >&2; exit 1; }
    cur=\$(sudo docker image inspect -f '{{.Id}}' $IMAGE)
    prev=\$(sudo docker image inspect -f '{{.Id}}' $PREV)
    sudo docker tag \"\$prev\" $IMAGE
    sudo docker tag \"\$cur\" $PREV
    $COMPOSE up -d --remove-orphans" ||
    die "rollback failed"
  printf 'Swapped: %s now holds the older build, and %s the one you rolled back from.\n' "$IMAGE" "$PREV"
  printf 'The in-memory data was reset by the restart (it always is).\n'
  verify "$SITE_ADDRESS"
  exit $?
fi

# ---- Build for the VM's CPU
say "Building $IMAGE for linux/arm64 (the first build takes several minutes)"
docker buildx build --platform linux/arm64 -t "$IMAGE" --load .
LOCAL_ID=$(docker image inspect -f '{{.Id}}' "$IMAGE")

# ---- Keep the image that is running now as :oracle-prev, then load the new one
say "Keeping the current image on the VM as $PREV"
OLD_ID=$(remote "sudo docker image inspect -f '{{.Id}}' $IMAGE 2>/dev/null || true" | tr -d '[:space:]')
OLDER_PREV_ID=$(remote "sudo docker image inspect -f '{{.Id}}' $PREV 2>/dev/null || true" | tr -d '[:space:]')
if [ -n "$OLD_ID" ]; then remote "sudo docker tag $OLD_ID $PREV"; fi

say "Sending the image over SSH (compressed; a few minutes the first time)"
docker save "$IMAGE" | gzip | ssh "${SSH_OPTS[@]}" "$TARGET" 'gunzip | sudo docker load'
NEW_ID=$(remote "sudo docker image inspect -f '{{.Id}}' $IMAGE" | tr -d '[:space:]')
[ "$NEW_ID" = "$LOCAL_ID" ] || die "the VM holds a different image than the one just built"
if [ "$NEW_ID" = "$OLD_ID" ] && [ -n "$OLDER_PREV_ID" ]; then
  # Same build sent again: do not let it overwrite the real previous build.
  remote "sudo docker tag $OLDER_PREV_ID $PREV"
fi

# ---- Config files. /opt/clearfile belongs to root, so stage them in the user's home and install.
say "Copying compose.yaml and Caddyfile"
remote "mkdir -p ~/clearfile-deploy"
scp "${SSH_OPTS[@]}" deploy/oracle/compose.yaml deploy/oracle/Caddyfile "$TARGET:clearfile-deploy/"
remote "sudo install -m 644 -o root -g root ~/clearfile-deploy/compose.yaml ~/clearfile-deploy/Caddyfile $REMOTE_DIR/"

say "Starting (the in-memory demo data is reset by every deploy)"
remote "$COMPOSE up -d --remove-orphans && sudo docker image prune -f >/dev/null"
remote "$COMPOSE ps"

verify "$SITE_ADDRESS" || {
  printf '\nIf the new build is the problem, go back with:\n  bash deploy/oracle/push-image.sh --host %s --rollback%s\n' \
    "$HOST" "${SSH_KEY:+ --key $SSH_KEY}"
  exit 1
}

printf '\nDone: https://%s\n' "$SITE_ADDRESS"
printf 'Roll back to the previous build with:\n  bash deploy/oracle/push-image.sh --host %s --rollback%s\n' \
  "$HOST" "${SSH_KEY:+ --key $SSH_KEY}"
