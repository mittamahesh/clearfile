#!/usr/bin/env bash
# Writes the settings and secrets the app needs. Run it ON the VM, with sudo:
#
#   sudo bash make-env.sh
#
# It makes two files in /opt/clearfile:
#   app.env  every setting of the app, including the secrets. Mode 600, root only. Never in the repo.
#   .env     the one non-secret value Docker Compose itself needs (SITE_ADDRESS).
#
# Every secret is typed or pasted at a hidden prompt (read -s): nothing is echoed, nothing lands in
# shell history, nothing is passed as a command argument (so `ps` cannot see it), and the script
# never prints one. Nothing is sent anywhere. The app is not started.
set -euo pipefail
umask 077

APP_DIR=/opt/clearfile
APP_ENV="$APP_DIR/app.env"
SITE_ENV="$APP_DIR/.env"

say() { printf '%s\n' "$*" >&2; }
die() { printf 'Error: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "run this with sudo: sudo bash $0"
[ -d "$APP_DIR" ] || die "$APP_DIR is missing: run setup-vm.sh first"
command -v python3 >/dev/null || die "python3 is needed (it is on Ubuntu by default)"
command -v openssl >/dev/null || die "openssl is needed (it is on Ubuntu by default)"
[ -t 0 ] || die "this needs a terminal, so hidden prompts work (do not pipe into it)"

if [ -e "$APP_ENV" ]; then
  say "$APP_ENV already exists. Writing a new one replaces ALL its settings, secrets and users."
  read -r -p "Type  overwrite  to continue, anything else stops: " confirm
  [ "$confirm" = "overwrite" ] || die "left the existing file alone"
fi

TMP=$(mktemp "$APP_DIR/.app.env.XXXXXX")
trap 'rm -f "$TMP" "${TMP_SITE:-}"' EXIT
chmod 600 "$TMP"

# Add KEY='value'. Single quotes keep Docker Compose from reading a $ in the value (the password
# hashes contain several). A value may not hold a single quote, a new line or a control character.
put() {
  local key=$1 value=$2
  case $value in
    *"'"*) die "$key: a single quote ' is not allowed in this value" ;;
  esac
  if [[ $value =~ [[:cntrl:]] ]]; then die "$key: control characters are not allowed in this value"; fi
  printf "%s='%s'\n" "$key" "$value" >>"$TMP"
}

# Public settings first, no secret in them.
put AUTH_MODE password
put TRUST_PROXY 1
put NODE_ENV production

# ---- SESSION_SECRET
say ""
say "SESSION_SECRET signs the sign-in cookie. Leave empty to make a random one (it will not be shown)."
read -r -s -p "SESSION_SECRET (hidden, Return for a random one): " SESSION_SECRET
echo >&2
if [ -z "$SESSION_SECRET" ]; then
  SESSION_SECRET=$(openssl rand -base64 48 | tr -d '\n')
  say "A random SESSION_SECRET was made and saved."
fi
[ "${#SESSION_SECRET}" -ge 32 ] || die "SESSION_SECRET must be at least 32 characters"
put SESSION_SECRET "$SESSION_SECRET"
unset SESSION_SECRET

# ---- CLEARFILE_USERS
# users:hash prints ONE entry (an object) per person. The app wants a JSON array of them. So paste
# one entry per prompt (or a whole array) and press Return on an empty prompt when all are in.
say ""
say "Who may sign in. On your Mac, run:  pnpm --filter @clearfile/web users:hash"
say "Paste the one line it prints. Nothing is shown. Paste another person's line, or press Return when done."
USERS_JSON='[]'
while true; do
  NEXT_NUMBER=$(printf '%s' "$USERS_JSON" | python3 -c 'import json,sys; print(len(json.load(sys.stdin))+1)')
  read -r -s -p "User entry #$NEXT_NUMBER (hidden, Return when done): " ENTRY
  echo >&2
  [ -n "$ENTRY" ] || break
  # The list and the new entry reach python on stdin (two lines), never as arguments.
  if UPDATED=$(printf '%s\n%s\n' "$USERS_JSON" "$ENTRY" | python3 -c '
import json, sys
lines = sys.stdin.read().split("\n")
try:
    current = json.loads(lines[0])
    new = json.loads(lines[1])
except ValueError:
    sys.exit("That is not valid JSON.")
items = new if isinstance(new, list) else [new]
for item in items:
    if not isinstance(item, dict) or not all(isinstance(item.get(k), str) and item[k] for k in ("email", "name", "role", "hash")):
        sys.exit("Each entry needs email, name, role and hash.")
    if item["role"] not in ("processor", "closer", "manager"):
        sys.exit("The role must be processor, closer or manager.")
    if not item["hash"].startswith("scrypt$"):
        sys.exit("The hash must be one made by users:hash (it starts with scrypt$).")
    if any(u["email"].lower() == item["email"].lower() for u in current):
        sys.exit("That email is already in the list.")
    current.append(item)
# \u0027 is a single quote written as a JSON escape: the same text once parsed, safe inside quotes.
print(json.dumps(current, separators=(",", ":")).replace("\x27", "\\u0027"))
'); then
    USERS_JSON=$UPDATED
  else
    say "Not added. Paste the line that users:hash printed, as it is."
  fi
  unset ENTRY UPDATED
done
COUNT=$(printf '%s' "$USERS_JSON" | python3 -c 'import json,sys; print(len(json.load(sys.stdin)))')
[ "$COUNT" -ge 1 ] || die "at least one user is needed, or nobody can sign in"
put CLEARFILE_USERS "$USERS_JSON"
unset USERS_JSON
say "$COUNT user(s) saved."

# ---- AI
say ""
say "AI mode:"
say "  1) off     recorded demo answers, no key, uploads of PDFs are refused (safest to start with)"
say "  2) gateway live AI through your ModelGate gateway"
say "  3) gemini  live AI through Google Gemini"
read -r -p "Choose 1, 2 or 3 [1]: " AI_CHOICE
AI_CHOICE=${AI_CHOICE:-1}
case $AI_CHOICE in
  1) say "AI stays off." ;;
  2)
    read -r -p "AI_BASE_URL (your gateway address, https://...): " AI_BASE_URL
    case $AI_BASE_URL in https://*) ;; *) die "AI_BASE_URL must start with https://" ;; esac
    read -r -p "AI_MODEL [claude-sonnet-5.5]: " AI_MODEL
    read -r -p "AI_MODEL_HARD [claude-fable-5.1]: " AI_MODEL_HARD
    read -r -s -p "MODELGATE_API_KEY (hidden): " KEY
    echo >&2
    [ -n "$KEY" ] || die "the key is empty"
    put AI_MODE live
    put AI_BASE_URL "$AI_BASE_URL"
    put AI_MODEL "${AI_MODEL:-claude-sonnet-5.5}"
    put AI_MODEL_HARD "${AI_MODEL_HARD:-claude-fable-5.1}"
    put MODELGATE_API_KEY "$KEY"
    unset KEY
    ;;
  3)
    read -r -s -p "GEMINI_API_KEY (hidden): " KEY
    echo >&2
    [ -n "$KEY" ] || die "the key is empty"
    put AI_MODE live
    put AI_PROVIDER gemini
    put GEMINI_API_KEY "$KEY"
    unset KEY
    ;;
  *) die "choose 1, 2 or 3" ;;
esac

if [ "$AI_CHOICE" != "1" ]; then
  say ""
  say "Spend caps (per UTC day). Every upload is several model calls; the app's defaults are 20 and 100."
  read -r -p "AI_UPLOADS_PER_USER_PER_DAY [20]: " PER_USER
  read -r -p "AI_UPLOADS_PER_DAY [100]: " PER_DAY
  PER_USER=${PER_USER:-20}
  PER_DAY=${PER_DAY:-100}
  [[ $PER_USER =~ ^[0-9]+$ ]] || die "AI_UPLOADS_PER_USER_PER_DAY must be a whole number"
  [[ $PER_DAY =~ ^[0-9]+$ ]] || die "AI_UPLOADS_PER_DAY must be a whole number"
  put AI_UPLOADS_PER_USER_PER_DAY "$PER_USER"
  put AI_UPLOADS_PER_DAY "$PER_DAY"
fi

# ---- Site address (not secret)
DEFAULT_SITE=""
if [ -s "$APP_DIR/public-ip" ]; then
  DEFAULT_SITE="$(tr -d '[:space:]' <"$APP_DIR/public-ip" | tr . -).sslip.io"
fi
say ""
say "The web address, without https:// (a free name from the VM's public IP, or your own domain whose DNS already points here)."
if [ -n "$DEFAULT_SITE" ]; then
  read -r -p "Site address [$DEFAULT_SITE]: " SITE
  SITE=${SITE:-$DEFAULT_SITE}
else
  read -r -p "Site address (for example 203-0-113-10.sslip.io): " SITE
fi
[[ $SITE =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ ]] || die "that is not a plain host name (no https://, no slash, no port)"
[[ $SITE == *.* ]] || die "that is not a plain host name with a dot in it"

# ---- Write both files, then move them into place.
TMP_SITE=$(mktemp "$APP_DIR/.env.XXXXXX")
chmod 644 "$TMP_SITE"
printf 'SITE_ADDRESS=%s\n' "$SITE" >"$TMP_SITE"
chown root:root "$TMP" "$TMP_SITE"
mv -f "$TMP" "$APP_ENV"
mv -f "$TMP_SITE" "$SITE_ENV"
chmod 600 "$APP_ENV"
chmod 644 "$SITE_ENV"

say ""
say "Saved $APP_ENV (mode 600, root only) and $SITE_ENV."
say "Site: https://$SITE"
say "Next, on your Mac: push-image.sh. To change a setting later, run this script again, then:"
say "  sudo docker compose -f $APP_DIR/compose.yaml --env-file $SITE_ENV up -d --force-recreate app"
