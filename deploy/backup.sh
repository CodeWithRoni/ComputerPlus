#!/usr/bin/env bash
# Daily Computer Plus database backup (products, orders, accounts, settings and uploaded images).
# Installed as /usr/local/sbin/geargrid-backup; runs from /etc/cron.d/geargrid-backup.
# Restore one:  sudo -u postgres pg_restore --clean --if-exists -d geargrid /var/backups/geargrid/FILE.dump
set -euo pipefail

DIR=/var/backups/geargrid
KEEP_DAYS="${KEEP_DAYS:-14}"

install -d -m 700 -o postgres -g postgres "$DIR"
FILE="$DIR/geargrid-$(date +%Y%m%d-%H%M%S).dump"
sudo -u postgres pg_dump --format=custom --file="$FILE" geargrid
find "$DIR" -name 'geargrid-*.dump' -type f -mtime +"$KEEP_DAYS" -delete
echo "Backup saved: $FILE"
