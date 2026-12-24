#!/usr/bin/env bash
# Puts the newest code live. Usage: sudo tws-update [branch]
# Each version is built in its own folder first; if anything fails, the old one keeps running.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run it with sudo."; exit 1; }

BASE=/opt/travel-with-share
REPO=${TWS_REPO:-https://github.com/srohitspawar-ai/travel-with-share.git}
BRANCH=${1:-$(cat $BASE/branch 2>/dev/null || echo development)}
exec 9>"$BASE/.lock"; flock -n 9 || { echo "Another update is running."; exit 1; }

as_app() { sudo -u tws -H env PATH="$BASE/tools/node_modules/.bin:/usr/bin:/bin" "$@"; }
healthy() {
  for _ in $(seq 30); do
    curl -fsS -m 3 http://127.0.0.1:8001/api/clerk/config >/dev/null 2>&1 && return 0
    sleep 2
  done
  return 1
}

old=$(readlink -f "$BASE/current" 2>/dev/null || true)
new="$BASE/releases/$(date +%Y%m%d-%H%M%S)"
trap 'echo "Update FAILED. The version that was running is unchanged."; rm -rf "$new"' ERR

echo "1/4 Downloading branch $BRANCH"
as_app git clone -q --depth 1 --branch "$BRANCH" "$REPO" "$new"
echo "2/4 Installing the backend (a few minutes the first time)"
as_app python3 -m venv "$new/venv"
as_app "$new/venv/bin/pip" install -q --disable-pip-version-check -r "$new/backend/requirements.txt"
"$new/venv/bin/python" - <<'PY'
import sys
from pymongo import MongoClient
url = next(l.split("=", 1)[1].strip() for l in open("/etc/travel-with-share.env") if l.startswith("MONGO_URL="))
try:
    MongoClient(url, serverSelectionTimeoutMS=15000).admin.command("ping")
except Exception as exc:  # the message can hold the address, so only the kind of error is shown
    sys.exit(f"Cannot reach MongoDB ({type(exc).__name__}). Check the address and password, and allow this server's IP in Atlas > Network Access.")
PY
echo "3/4 Building the website"
# Only the VITE_ values go to the website build: they are public. Secrets are not passed on.
mapfile -t public < <(grep -E '^VITE_[A-Z_]+=.' /etc/travel-with-share.env || true)
as_app env "${public[@]}" sh -c 'cd "$1/frontend" && yarn install --silent --frozen-lockfile && yarn -s build && rm -rf node_modules' _ "$new"
test -s "$new/frontend/dist/index.html"
chmod -R a+rX "$new/frontend/dist"

echo "4/4 Switching over"
trap - ERR
ln -sfn "$new" "$BASE/current"
systemctl restart travel-with-share
if ! healthy; then
  echo "The new version did not start. Its last messages:"
  journalctl -u travel-with-share -n 25 --no-pager || true
  if [ -n "$old" ] && [ -d "$old" ]; then
    ln -sfn "$old" "$BASE/current"; systemctl restart travel-with-share
    echo "Went back to the previous version."
    rm -rf "$new"
  fi
  exit 1
fi
echo "$BRANCH" > "$BASE/branch"
# Keep this version and the one before it.
for d in "$BASE"/releases/*/; do d=${d%/}; [ "$d" = "$new" ] || [ "$d" = "$old" ] || rm -rf "$d"; done
echo "Done. Running $(as_app git -C "$new" log -1 --format='%h %s')"
