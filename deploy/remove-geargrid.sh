#!/usr/bin/env bash
# One-time clean-up: removes the earlier Computer Plus install that used the name "geargrid"
# (service, database, user, /opt/geargrid, commands, GitHub deploy user). Run as root, then run
# setup-ubuntu.sh again to install it under the name "computerplus":
#   sudo bash remove-geargrid.sh
# The old database is saved first to /root/geargrid-before-rename-<time>.dump, and the old nightly
# backups in /var/backups/geargrid are kept. Karvio, Caddy and PostgreSQL itself are not touched.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run with sudo." >&2; exit 1; }

echo "This removes the old 'geargrid' install of Computer Plus from this server:"
echo "  service geargrid, database and user geargrid, /opt/geargrid, /etc/geargrid,"
echo "  the geargrid-* commands, the geargrid-deploy user and its GitHub key."
read -r -p "Type yes to continue: " answer
[ "$answer" = yes ] || { echo "Nothing was changed."; exit 1; }

if sudo -u postgres psql -tAc "select 1 from pg_database where datname = 'geargrid'" | grep -q 1; then
  umask 077
  FILE="/root/geargrid-before-rename-$(date +%Y%m%d-%H%M%S).dump"
  # root writes the file; postgres only reads the database.
  # shellcheck disable=SC2024
  sudo -u postgres pg_dump --format=custom geargrid > "$FILE"
  chmod 600 "$FILE"
  echo "==> Old database saved to $FILE"
fi

echo "==> Stopping the old service"
systemctl disable --now geargrid 2>/dev/null || true
rm -f /etc/systemd/system/geargrid.service
systemctl daemon-reload

echo "==> Removing the old commands, schedule and GitHub deploy access"
rm -f /usr/local/sbin/geargrid-update /usr/local/sbin/geargrid-rollback /usr/local/sbin/geargrid-backup \
  /usr/local/sbin/geargrid-manage /usr/local/sbin/geargrid-ci-gate /etc/cron.d/geargrid-backup /etc/sudoers.d/geargrid-deploy
if id geargrid-deploy >/dev/null 2>&1; then userdel -r geargrid-deploy 2>/dev/null || userdel geargrid-deploy; fi

echo "==> Removing the old database and its user"
sudo -u postgres psql -q -c "drop database if exists geargrid"
sudo -u postgres psql -q -c "drop role if exists geargrid" \
  || echo "Note: the database user geargrid still owns something else, so it was kept. It does no harm."

echo "==> Removing the old files"
if id geargrid >/dev/null 2>&1; then userdel geargrid; fi
rm -rf /opt/geargrid /etc/geargrid
# The nginx install (own-server mode) had its own site file; Caddy's computerplus.caddy is rewritten by setup.
if [ -e /etc/nginx/sites-available/geargrid ]; then
  rm -f /etc/nginx/sites-enabled/geargrid /etc/nginx/sites-available/geargrid
  systemctl reload nginx 2>/dev/null || true
fi

cat <<'EOF'

The old install is removed. Old nightly backups (if any) are still in /var/backups/geargrid.
Now install Computer Plus again under its new name:
  curl -fsSL https://raw.githubusercontent.com/CodeWithRoni/ComputerPlus/main/deploy/setup-ubuntu.sh -o setup-ubuntu.sh
  sudo bash setup-ubuntu.sh computerplus.com.bd
EOF
