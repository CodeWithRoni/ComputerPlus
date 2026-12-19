#!/usr/bin/env bash
# Updates Computer Plus to the newest code on its branch, rebuilds and restarts. Run as root:
#   sudo bash /opt/geargrid/app/deploy/update.sh
set -euo pipefail

APP_DIR=/opt/geargrid/app
ENV_FILE=/etc/geargrid/geargrid.env
BRANCH="$(sudo -u geargrid git -C "$APP_DIR" rev-parse --abbrev-ref HEAD)"

[ "$(id -u)" -eq 0 ] || { echo "Run with sudo" >&2; exit 1; }

echo "==> Backing up the database first"
/usr/local/sbin/geargrid-backup

echo "==> Getting the newest code ($BRANCH)"
sudo -u geargrid git -C "$APP_DIR" fetch --quiet origin "$BRANCH"
sudo -u geargrid git -C "$APP_DIR" merge --ff-only --quiet "origin/$BRANCH"

echo "==> Building"
sudo -u geargrid bash -c "cd '$APP_DIR' && npm ci --no-audit --no-fund && npm run build"

echo "==> Updating the database tables"
sudo -u geargrid bash -c "set -a; . '$ENV_FILE'; set +a; cd '$APP_DIR' && node backend/postgres/manage.js migrate"

echo "==> Restarting"
install -m 644 "$APP_DIR/deploy/geargrid.service" /etc/systemd/system/geargrid.service
install -m 755 "$APP_DIR/deploy/backup.sh" /usr/local/sbin/geargrid-backup
systemctl daemon-reload
systemctl restart geargrid
sleep 2
if curl -fsS http://127.0.0.1:3001/health >/dev/null; then
  echo "Computer Plus is up to date and running."
else
  echo "The store did not start. See: journalctl -u geargrid -n 50" >&2
  exit 1
fi
