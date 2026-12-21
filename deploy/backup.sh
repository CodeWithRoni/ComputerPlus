#!/usr/bin/env bash
# Computer Plus database backup (products, orders, accounts, settings and uploaded images).
# Installed as /usr/local/sbin/computerplus-backup; runs every night from /etc/cron.d/computerplus-backup
# and before every update. Backups older than 14 days are removed.
#   sudo computerplus-backup [label]
# Restore one:  sudo -u postgres pg_restore --clean --if-exists -d computerplus /var/backups/computerplus/FILE.dump
set -euo pipefail

DIR=/var/backups/computerplus
KEEP_DAYS="${KEEP_DAYS:-14}"
LABEL="${1:-$(date +%Y%m%d-%H%M%S)}"
[[ "$LABEL" =~ ^[A-Za-z0-9._-]{1,80}$ ]] || { echo "Bad backup label: $LABEL" >&2; exit 1; }

install -d -m 700 -o postgres -g postgres "$DIR"
FILE="$DIR/computerplus-$LABEL.dump"
sudo -u postgres pg_dump --format=custom --file="$FILE" computerplus
find "$DIR" -name 'computerplus-*.dump' -type f -mtime +"$KEEP_DAYS" -delete
echo "Backup saved: $FILE"
