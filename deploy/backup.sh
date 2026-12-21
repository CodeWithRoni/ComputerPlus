#!/usr/bin/env bash
# Computer Plus database backup (products, orders, accounts, settings and uploaded images).
# Installed as /usr/local/sbin/geargrid-backup; runs every night from /etc/cron.d/geargrid-backup
# and before every update. Backups older than 14 days are removed.
#   sudo geargrid-backup [label]
# Restore one:  sudo -u postgres pg_restore --clean --if-exists -d geargrid /var/backups/geargrid/FILE.dump
set -euo pipefail

DIR=/var/backups/geargrid
KEEP_DAYS="${KEEP_DAYS:-14}"
LABEL="${1:-$(date +%Y%m%d-%H%M%S)}"
[[ "$LABEL" =~ ^[A-Za-z0-9._-]{1,80}$ ]] || { echo "Bad backup label: $LABEL" >&2; exit 1; }

install -d -m 700 -o postgres -g postgres "$DIR"
FILE="$DIR/geargrid-$LABEL.dump"
sudo -u postgres pg_dump --format=custom --file="$FILE" geargrid
find "$DIR" -name 'geargrid-*.dump' -type f -mtime +"$KEEP_DAYS" -delete
echo "Backup saved: $FILE"
