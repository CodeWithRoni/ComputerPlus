#!/usr/bin/env bash
# Puts Computer Plus's data back from a whole-server backup. karvio-restore-server runs it on a new VPS,
# right after setup-ubuntu.sh has installed a fresh Computer Plus:
#   /opt/computerplus/current/deploy/restore-from-backup.sh <backup's server folder>
# The folder holds databases/computerplus.dump and apps/computerplus.files.tar (settings, Caddy site and
# the GitHub deploy key). The fresh database is replaced; a copy of it is taken first.
set -euo pipefail
DIR="${1:-}"
[ "$(id -u)" -eq 0 ] || { echo "Run as root." >&2; exit 1; }
[ -d "$DIR" ] || { echo "Usage: restore-from-backup.sh <folder>" >&2; exit 1; }
DUMP="$DIR/databases/computerplus.dump"
FILES="$DIR/apps/computerplus.files.tar"
ENV_FILE=/etc/computerplus/computerplus.env

healthy() {
  for _ in $(seq 1 20); do curl -fsS http://127.0.0.1:3001/health >/dev/null 2>&1 && return 0; sleep 1; done
  return 1
}

/usr/local/sbin/computerplus-backup "before-restore-$(date +%Y%m%d-%H%M%S)" >/dev/null || true
systemctl stop computerplus

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
if [ -f "$FILES" ]; then
  tar -xf "$FILES" -C "$TMP"
  # Settings: the same database password, email and shop address as before.
  if [ -f "$TMP/etc/computerplus/computerplus.env" ]; then
    install -o root -g computerplus -m 640 "$TMP/etc/computerplus/computerplus.env" "$ENV_FILE"
    echo "  settings restored"
  fi
fi

# The database user's password must match the restored settings.
PW="$(sed -n 's#^DATABASE_URL=postgres://computerplus:\([A-Za-z0-9]*\)@.*#\1#p' "$ENV_FILE")"
[[ "$PW" =~ ^[A-Za-z0-9]{16,200}$ ]] || { echo "The database password in the settings looks wrong; stopped." >&2; systemctl start computerplus; exit 1; }
printf "alter role computerplus with login password '%s';\n" "$PW" | sudo -u postgres psql -q
unset PW

if [ -f "$DUMP" ]; then
  sudo -u postgres dropdb --if-exists --force computerplus
  sudo -u postgres createdb -O computerplus computerplus
  # root reads the file; the objects are owned by computerplus as before.
  # shellcheck disable=SC2024
  sudo -u postgres pg_restore --no-owner --role=computerplus -d computerplus < "$DUMP"
  echo "  database restored (products, orders, customers, settings and images)"
else
  echo "  (no Computer Plus database in this backup; keeping the new, empty store)"
fi

# Bring the tables up to the code on this server.
/usr/local/sbin/computerplus-manage migrate >/dev/null

if [ -f "$TMP/etc/caddy/sites/computerplus.caddy" ] && [ -d /etc/caddy/sites ]; then
  install -m 644 "$TMP/etc/caddy/sites/computerplus.caddy" /etc/caddy/sites/computerplus.caddy
  systemctl reload caddy 2>/dev/null || true
fi

if [ -f "$TMP/home/computerplus-deploy/.ssh/authorized_keys" ]; then
  DEPLOY_AUTHORIZED_KEYS="$TMP/home/computerplus-deploy/.ssh/authorized_keys" \
    bash /opt/computerplus/src/deploy/enable-github-deploy.sh "$(hostname -I | awk '{print $1}')"
fi

systemctl start computerplus
healthy || { echo "Computer Plus did not start after the restore. See: journalctl -u computerplus -n 50" >&2; exit 1; }
echo "  Computer Plus is running with the restored data"
