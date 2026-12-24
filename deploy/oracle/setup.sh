#!/usr/bin/env bash
# Sets up Travel With Share on one Ubuntu server (made for an Oracle Always Free Ampere A1).
# Safe to run again, for example to change the domain or a key: press Enter to keep a value.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run it with sudo: sudo bash setup.sh"; exit 1; }
trap 'echo "Setup stopped at line $LINENO. Nothing is lost: fix the problem shown above and run it again."' ERR
. /etc/os-release
[ "$ID" = ubuntu ] && dpkg --compare-versions "$VERSION_ID" ge 24.04 || { echo "This needs Ubuntu 24.04 or newer."; exit 1; }

BASE=/opt/travel-with-share
ENV=/etc/travel-with-share.env
REPO=${TWS_REPO:-https://github.com/srohitspawar-ai/travel-with-share.git}
BRANCH=${1:-$(cat $BASE/branch 2>/dev/null || echo development)}

saved() { [ -f "$ENV" ] && sed -n "s/^$1=//p" "$ENV" | head -1 || true; }
# ask NAME "question" default [secret]   -> sets the variable NAME
ask() {
  local old answer; old=$(saved "$1")
  if [ "${4:-}" = secret ]; then
    read -r -s -p "$2${old:+ [Enter keeps the saved one]}: " answer; echo
  else
    read -r -p "$2 [${old:-$3}]: " answer
  fi
  printf -v "$1" '%s' "${answer:-${old:-$3}}"
}

# The server's own public address
ip=$(curl -4 -fsS -m 10 https://api.ipify.org || true)
echo "Server address: ${ip:-unknown}"
echo
echo "Domain: type yours, or press Enter for a free test address."
ask SITE_ADDRESS "Domain" "${ip:+${ip//./-}.sslip.io}"
ask MONGO_URL "MongoDB address (hidden while you type)" "" secret
ask DB_NAME "Database name (use a test one until you go live)" travel_with_share_test
ask CLERK_PUBLISHABLE_KEY "Clerk publishable key (pk_...)" ""
ask CLERK_SECRET_KEY "Clerk secret key (sk_..., hidden)" "" secret
ask GEOAPIFY_API_KEY "Geoapify server key (optional, hidden)" "" secret
ask VITE_GEOAPIFY_API_KEY "Geoapify website map key (optional)" ""

[[ "$SITE_ADDRESS" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]+$ ]] || { echo "The domain should look like example.in, without https://"; exit 1; }
[[ "$MONGO_URL" =~ ^mongodb(\+srv)?:// ]] || { echo "The MongoDB address must start with mongodb:// or mongodb+srv://"; exit 1; }
[ -n "$CLERK_PUBLISHABLE_KEY" ] && [ -n "$CLERK_SECRET_KEY" ] || { echo "Both Clerk keys are needed for sign-in."; exit 1; }
if [ -n "$ip" ] && ! getent ahostsv4 "$SITE_ADDRESS" | grep -q "^$ip "; then
  echo "NOTE: $SITE_ADDRESS does not point to $ip yet. HTTPS starts working once it does."
fi

echo; echo "Installing programs"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q >/dev/null
apt-get install -y -q caddy python3-venv git npm curl unattended-upgrades >/dev/null
id tws >/dev/null 2>&1 || useradd --system --create-home --home-dir /var/lib/tws --shell /usr/sbin/nologin tws
mkdir -p "$BASE/releases" "$BASE/tools"
chown tws:tws "$BASE/releases" "$BASE/tools"
# Ubuntu's Node.js is too old to build the website, so a newer one is kept in its own folder.
sudo -u tws -H npm install --loglevel=error --no-audit --no-fund --prefix "$BASE/tools" node@22 yarn@1

# Settings: readable by root only. Lines you added yourself are kept.
known='SITE_ADDRESS|MONGO_URL|DB_NAME|CLERK_PUBLISHABLE_KEY|CLERK_SECRET_KEY|GEOAPIFY_API_KEY|VITE_GEOAPIFY_API_KEY|CORS_ORIGINS'
extra=$( [ -f "$ENV" ] && grep -vE "^($known)=" "$ENV" || true )
umask 077
{
  for name in SITE_ADDRESS MONGO_URL DB_NAME CLERK_PUBLISHABLE_KEY CLERK_SECRET_KEY GEOAPIFY_API_KEY VITE_GEOAPIFY_API_KEY; do
    printf '%s=%s\n' "$name" "${!name}"
  done
  printf 'CORS_ORIGINS=https://%s\n' "$SITE_ADDRESS"
  [ -z "$extra" ] || printf '%s\n' "$extra"
} > "$ENV.new"
mv "$ENV.new" "$ENV"
umask 022

files=$(mktemp -d); trap 'rm -rf "$files"' EXIT
git clone -q --depth 1 --branch "$BRANCH" "$REPO" "$files/app"
install -m 755 "$files/app/deploy/oracle/update.sh" /usr/local/bin/tws-update
install -m 644 "$files/app/deploy/oracle/travel-with-share.service" /etc/systemd/system/travel-with-share.service
sed "s/__SITE_ADDRESS__/$SITE_ADDRESS/" "$files/app/deploy/oracle/Caddyfile" > "$files/Caddyfile"
caddy validate --adapter caddyfile --config "$files/Caddyfile" >/dev/null 2>&1 || { echo "The web server settings are not valid."; exit 1; }
install -m 644 "$files/Caddyfile" /etc/caddy/Caddyfile

# Oracle's Ubuntu image blocks everything except SSH in the server's own firewall.
if command -v iptables >/dev/null; then
  iptables -C INPUT -p tcp -m multiport --dports 80,443 -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p tcp -m multiport --dports 80,443 -j ACCEPT
  if command -v netfilter-persistent >/dev/null; then netfilter-persistent save >/dev/null 2>&1; fi
fi

systemctl daemon-reload
systemctl enable -q travel-with-share caddy
tws-update "$BRANCH"
systemctl reload-or-restart caddy

echo
echo "Ready: https://$SITE_ADDRESS"
echo "If it does not open, check that ports 80 and 443 are open in the Oracle security list (see the guide)."
