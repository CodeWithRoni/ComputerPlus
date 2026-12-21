#!/usr/bin/env bash
# Updates Computer Plus from GitHub. Installed as /usr/local/sbin/computerplus-update; run as root:
#   sudo computerplus-update             the newest main
#   sudo computerplus-update <commit>    exactly that commit (what the "Deploy to VPS" button on GitHub sends)
# Builds the new version in its own folder (/opt/computerplus/releases/…). If the build fails, the running
# store is not touched. Then it backs up the database, updates the tables, switches over and restarts.
# If the new version does not start, it switches straight back to the previous one.
set -euo pipefail
export HOME=/root
HOME_DIR=/opt/computerplus
SRC="$HOME_DIR/src"
ENV_FILE=/etc/computerplus/computerplus.env
REF="${1:-main}"

[ "$(id -u)" -eq 0 ] || { echo "Run with sudo." >&2; exit 1; }
if [ ! -f "$ENV_FILE" ] || [ ! -d "$SRC/.git" ]; then echo "Run setup-ubuntu.sh first." >&2; exit 1; fi
[[ "$REF" =~ ^([0-9a-f]{7,40}|[A-Za-z0-9._/-]{1,100})$ ]] || { echo "Bad commit or branch: $REF" >&2; exit 1; }
# One update at a time.
exec 9>/run/computerplus-update.lock
flock -n 9 || { echo "Another update is running. Try again when it finishes." >&2; exit 1; }

as_store() { sudo -u computerplus -H bash -c "$1"; }
healthy() {
  for _ in $(seq 1 20); do curl -fsS http://127.0.0.1:3001/health >/dev/null 2>&1 && return 0; sleep 1; done
  return 1
}

echo "==> Getting $REF"
as_store "git -C '$SRC' fetch -q --depth 1 origin '$REF' && git -C '$SRC' reset -q --hard FETCH_HEAD"
REL="$(date -u +%Y%m%d%H%M%S)-$(sudo -u computerplus git -C "$SRC" rev-parse --short HEAD)"
R="$HOME_DIR/releases/$REL"

echo "==> Building $REL"
as_store "mkdir -p '$R' && rsync -a --exclude .git --exclude node_modules --exclude dist '$SRC/' '$R/' && git -C '$SRC' rev-parse HEAD > '$R/REVISION'"
if ! as_store "cd '$R' && export NODE_OPTIONS=--max-old-space-size=768 PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 \
    && npm ci --no-audit --no-fund --loglevel=error && npm run build && npm prune --omit=dev --no-audit --no-fund --loglevel=error"; then
  rm -rf "$R"
  echo "The build failed. The store keeps running the previous version." >&2
  exit 1
fi

# Helper commands from this release.
install -m 755 "$R/deploy/update.sh" /usr/local/sbin/computerplus-update
install -m 755 "$R/deploy/rollback.sh" /usr/local/sbin/computerplus-rollback
install -m 755 "$R/deploy/backup.sh" /usr/local/sbin/computerplus-backup
cat > /usr/local/sbin/computerplus-manage <<'CLI'
#!/usr/bin/env bash
# Store commands: sudo computerplus-manage create-admin | migrate | seed
exec sudo -u computerplus -H bash -c 'set -a; . /etc/computerplus/computerplus.env; set +a; cd /opt/computerplus/current && exec node backend/postgres/manage.js "$@"' computerplus-manage "$@"
CLI
chmod 755 /usr/local/sbin/computerplus-manage

if sudo -u postgres psql -tAc "select 1 from pg_tables where tablename = 'products'" computerplus | grep -q 1; then
  echo "==> Backing up the database"
  /usr/local/sbin/computerplus-backup "pre-update-$REL"
fi
echo "==> Updating the database tables"
as_store "set -a; . '$ENV_FILE'; set +a; cd '$R' && node backend/postgres/manage.js migrate"

echo "==> Switching to $REL"
PREVIOUS="$(readlink -f "$HOME_DIR/current" 2>/dev/null || true)"
ln -sfn "$R" "$HOME_DIR/current"
if ! cmp -s "$R/deploy/computerplus.service" /etc/systemd/system/computerplus.service; then
  install -m 644 "$R/deploy/computerplus.service" /etc/systemd/system/computerplus.service
  systemctl daemon-reload
fi
systemctl enable --quiet computerplus
systemctl restart computerplus 9>&-
if ! healthy; then
  echo "The new version did not start (journalctl -u computerplus -n 50)." >&2
  if [ -n "$PREVIOUS" ] && [ -d "$PREVIOUS" ] && [ "$PREVIOUS" != "$R" ]; then
    ln -sfn "$PREVIOUS" "$HOME_DIR/current"
    systemctl restart computerplus 9>&-
    healthy && echo "Switched back to $(basename "$PREVIOUS"); the store is running." >&2
  fi
  exit 1
fi

# Registered for Karvio's whole-server Google Drive backup (installs written before this existed get it here).
if [ ! -f /etc/server-apps.d/computerplus.app ]; then
  DOMAIN="$(sed -n 's#^STORE_URL=https\?://\([^/]*\)/.*#\1#p' "$ENV_FILE")"
  [ -n "$DOMAIN" ] && bash "$R/deploy/register-app.sh" "$DOMAIN" && echo "==> Registered for the whole-server backup"
fi

# Keep the last five versions for computerplus-rollback.
find "$HOME_DIR/releases" -mindepth 1 -maxdepth 1 -type d | sort | head -n -5 | xargs -r rm -rf
echo "==> Computer Plus $REL is live"
