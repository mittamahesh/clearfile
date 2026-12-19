#!/usr/bin/env bash
# Prepares a fresh Ubuntu 24.04 Oracle Cloud VM for Clearfile. Run it ON the VM, once, with sudo:
#
#   sudo bash setup-vm.sh
#
# Safe to run twice. It does NOT start the app and asks for no secret. It:
#   1. installs Docker Engine and the compose plugin from Docker's own apt repository
#   2. makes /opt/clearfile (owner root, mode 755)
#   3. opens 80/tcp, 443/tcp and 443/udp in the host firewall (Oracle's Ubuntu image rejects all but 22)
#   4. turns on automatic security updates
#   5. adds a 2 GB swap file
#   6. limits the size of Docker's log files
#   7. prints the public IP and the free https host name it makes (<ip-with-dashes>.sslip.io)
#
# Written from the documentation of Docker, Ubuntu and Oracle; see docs/deploy-oracle.md.
set -euo pipefail

APP_DIR=/opt/clearfile
SWAP_FILE=/swapfile
SWAP_SIZE=2G

say() { printf '\n==> %s\n' "$*"; }
die() { printf 'Error: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "run this with sudo: sudo bash $0"
[ -r /etc/os-release ] || die "cannot read /etc/os-release"
# shellcheck disable=SC1091
. /etc/os-release
[ "${ID:-}" = "ubuntu" ] || die "this script is for Ubuntu (found: ${ID:-unknown})"
if [ "$(uname -m)" != "aarch64" ]; then
  printf 'Note: this machine is %s, not aarch64 (Ampere A1). The image you push must match it.\n' "$(uname -m)"
fi

export DEBIAN_FRONTEND=noninteractive

# ---- 1. Docker Engine + compose plugin (official repository, https://docs.docker.com/engine/install/ubuntu/)
say "Docker Engine and the compose plugin"
if ! docker compose version >/dev/null 2>&1; then
  apt-get update -qq
  apt-get install -y -qq ca-certificates curl gnupg
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu %s stable\n' \
    "$(dpkg --print-architecture)" "${UBUNTU_CODENAME:-$VERSION_CODENAME}" \
    >/etc/apt/sources.list.d/docker.list
  apt-get update -qq
  apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
else
  echo "already installed: $(docker --version)"
fi

# ---- 6 (before Docker starts for real). Docker log rotation. Merges into daemon.json, never replaces it.
say "Docker log rotation (10 MB x 3 files per container)"
mkdir -p /etc/docker
changed=$(python3 - <<'PY'
import json, os
path = "/etc/docker/daemon.json"
conf = {}
if os.path.exists(path) and os.path.getsize(path) > 0:
    with open(path) as f:
        conf = json.load(f)
want_opts = {"max-size": "10m", "max-file": "3"}
before = json.dumps(conf, sort_keys=True)
conf["log-driver"] = "json-file"
conf["log-opts"] = {**conf.get("log-opts", {}), **want_opts}
if json.dumps(conf, sort_keys=True) != before:
    with open(path, "w") as f:
        json.dump(conf, f, indent=2)
        f.write("\n")
    print("changed")
else:
    print("same")
PY
)
systemctl enable docker >/dev/null 2>&1
if [ "$changed" = "changed" ]; then
  systemctl restart docker
  echo "wrote /etc/docker/daemon.json and restarted Docker"
else
  systemctl start docker
  echo "already set"
fi

# ---- 2. The app folder
say "$APP_DIR"
install -d -m 0755 -o root -g root "$APP_DIR"
# app.env (secrets) is made later by make-env.sh with mode 600. Tighten it if it is already there.
[ ! -f "$APP_DIR/app.env" ] || chmod 600 "$APP_DIR/app.env"

# ---- 3. Host firewall
# Oracle's Ubuntu image ships /etc/iptables/rules.v4 with ACCEPT for 22 followed by a REJECT of
# everything else. Rules must sit BEFORE that REJECT. Two things are done:
#   - live: insert the rules into the running firewall now
#   - boot: insert the same lines into /etc/iptables/rules.v4, which netfilter-persistent restores
# The file is edited rather than running "netfilter-persistent save", because "save" would also write
# Docker's own rules into it, and Docker rebuilds those itself every time it starts.
say "Firewall: allow 80/tcp, 443/tcp, 443/udp (22 stays as it is, nothing else is opened)"
apt-get install -y -qq iptables iptables-persistent netfilter-persistent

RULES="-p tcp -m state --state NEW -m tcp --dport 80 -j ACCEPT
-p tcp -m state --state NEW -m tcp --dport 443 -j ACCEPT
-p udp -m state --state NEW -m udp --dport 443 -j ACCEPT"

# Position (1-based) of the first REJECT/DROP rule in INPUT, or nothing when there is none.
reject_position() {
  iptables -S INPUT | awk '/^-A INPUT/ { n++ } /^-A INPUT .*-j (REJECT|DROP)/ { print n; exit }'
}

while IFS= read -r rule; do
  # $rule is a flag list on purpose: let it split into words.
  # shellcheck disable=SC2086
  if iptables -C INPUT $rule 2>/dev/null; then
    echo "live: already open: $rule"
    continue
  fi
  pos=$(reject_position)
  # shellcheck disable=SC2086
  if [ -n "$pos" ]; then iptables -I INPUT "$pos" $rule; else iptables -A INPUT $rule; fi
  echo "live: opened: $rule"
done <<<"$RULES"

V4=/etc/iptables/rules.v4
if [ -f "$V4" ]; then
  while IFS= read -r rule; do
    line="-A INPUT $rule"
    if grep -qxF -- "$line" "$V4"; then
      echo "boot: already in $V4: $rule"
      continue
    fi
    if grep -qE '^-A INPUT .*-j (REJECT|DROP)' "$V4"; then
      # Put it just before the first REJECT/DROP rule of INPUT.
      awk -v line="$line" '
        !done && /^-A INPUT .*-j (REJECT|DROP)/ { print line; done = 1 }
        { print }
      ' "$V4" >"$V4.new"
    else
      # No reject rule: add before COMMIT of the filter table.
      awk -v line="$line" '
        !done && /^COMMIT/ { print line; done = 1 }
        { print }
      ' "$V4" >"$V4.new"
    fi
    chmod --reference="$V4" "$V4.new"
    mv "$V4.new" "$V4"
    echo "boot: added to $V4: $rule"
  done <<<"$RULES"
else
  echo "Note: $V4 does not exist, so there is no saved firewall to change. The rules above are live only."
fi
systemctl enable netfilter-persistent >/dev/null 2>&1 || true

# ---- 4. Automatic security updates
say "Automatic security updates"
apt-get install -y -qq unattended-upgrades
cat >/etc/apt/apt.conf.d/20auto-upgrades <<'CONF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
CONF
echo "on (Ubuntu security updates only; the machine is not rebooted by itself)"

# ---- 5. Swap
say "Swap file ($SWAP_SIZE)"
if grep -qxF "$SWAP_FILE" <<<"$(swapon --show=NAME --noheadings)"; then
  echo "already active"
else
  if [ ! -f "$SWAP_FILE" ]; then
    fallocate -l "$SWAP_SIZE" "$SWAP_FILE" || dd if=/dev/zero of="$SWAP_FILE" bs=1M count=2048 status=none
    chmod 600 "$SWAP_FILE"
    mkswap "$SWAP_FILE" >/dev/null
  fi
  swapon "$SWAP_FILE"
  echo "created and on"
fi
grep -qE "^${SWAP_FILE}[[:space:]]" /etc/fstab || printf '%s none swap sw 0 0\n' "$SWAP_FILE" >>/etc/fstab

# ---- 7. Public IP and the free host name
# Why not ask Oracle? The VM only has a private address; the public one is NAT'd by Oracle's network,
# and the instance metadata service (http://169.254.169.254/opc/v2/vnics/) is not documented to
# show it. So the order is: (1) an external echo service, api.ipify.org (2) the same question to a
# second echo service (3) the OCI metadata service, looked at in case it does report a public IP.
# If all fail, run again with the address you see in the Oracle console:
#   sudo PUBLIC_IP=203.0.113.10 bash setup-vm.sh
say "Public address"
is_public_ipv4() {
  local ip=$1 a b c d
  [[ $ip =~ ^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$ ]] || return 1
  a=${BASH_REMATCH[1]} b=${BASH_REMATCH[2]} c=${BASH_REMATCH[3]} d=${BASH_REMATCH[4]}
  for part in "$a" "$b" "$c" "$d"; do [ $((10#$part)) -le 255 ] || return 1; done
  a=$((10#$a)); b=$((10#$b))
  [ "$a" -ne 0 ] && [ "$a" -ne 10 ] && [ "$a" -ne 127 ] && [ "$a" -lt 224 ] || return 1
  { [ "$a" -eq 172 ] && [ "$b" -ge 16 ] && [ "$b" -le 31 ]; } && return 1
  { [ "$a" -eq 192 ] && [ "$b" -eq 168 ]; } && return 1
  { [ "$a" -eq 169 ] && [ "$b" -eq 254 ]; } && return 1
  { [ "$a" -eq 100 ] && [ "$b" -ge 64 ] && [ "$b" -le 127 ]; } && return 1
  return 0
}

PUBLIC_IP=${PUBLIC_IP:-}
if [ -z "$PUBLIC_IP" ]; then
  for url in https://api.ipify.org https://ipv4.icanhazip.com; do
    candidate=$(curl -4 -fsS --max-time 8 "$url" 2>/dev/null | tr -d '[:space:]' || true)
    if is_public_ipv4 "$candidate"; then PUBLIC_IP=$candidate; break; fi
  done
fi
if [ -z "$PUBLIC_IP" ]; then
  # Best effort: only works if the metadata service reports a public address.
  candidate=$(curl -fsS --max-time 5 -H "Authorization: Bearer Oracle" http://169.254.169.254/opc/v2/vnics/ 2>/dev/null |
    grep -oE '"publicIp"[[:space:]]*:[[:space:]]*"[0-9.]+"' | head -n1 | grep -oE '[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+' || true)
  if is_public_ipv4 "$candidate"; then PUBLIC_IP=$candidate; fi
fi

if is_public_ipv4 "$PUBLIC_IP"; then
  HOST_NAME="${PUBLIC_IP//./-}.sslip.io"
  printf '%s\n' "$PUBLIC_IP" >"$APP_DIR/public-ip"
  chmod 644 "$APP_DIR/public-ip"
  printf 'Public IP:      %s\n' "$PUBLIC_IP"
  printf 'Free HTTPS name: %s\n' "$HOST_NAME"
  printf 'Your site will be: https://%s\n' "$HOST_NAME"
else
  printf 'Could not find the public IP. Look it up in the Oracle console (Instance details), then run:\n'
  printf '  sudo PUBLIC_IP=<that address> bash %s\n' "$0"
  printf 'The name is that address with dashes, then .sslip.io, e.g. 203-0-113-10.sslip.io\n'
fi

say "Done. The app was NOT started."
echo "Next: bash make-env.sh (on this VM), then push-image.sh (on your Mac)."
