#!/usr/bin/env bash
# Goes back to an earlier Computer Plus version. Installed as /usr/local/sbin/computerplus-rollback; run as root:
#   sudo computerplus-rollback            the version before the current one
#   sudo computerplus-rollback <release>  a release folder name from: ls /opt/computerplus/releases
# Only the code changes. Database changes are additive, so an older version keeps working with them;
# to undo data as well, restore the backup taken before the update (see /var/backups/computerplus).
set -euo pipefail
RELEASES=/opt/computerplus/releases
[ "$(id -u)" -eq 0 ] || { echo "Run with sudo." >&2; exit 1; }
exec 9>/run/computerplus-update.lock
flock -n 9 || { echo "An update is running. Try again when it finishes." >&2; exit 1; }

CURRENT="$(basename "$(readlink -f /opt/computerplus/current)")"
if [ -n "${1:-}" ]; then
  TARGET="$1"
else
  TARGET="$(find "$RELEASES" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort | awk -v cur="$CURRENT" '$0 == cur { print prev; exit } { prev = $0 }')"
fi
if ! [[ "$TARGET" =~ ^[0-9]{14}-[0-9a-f]{7,40}$ ]] || [ ! -d "$RELEASES/$TARGET" ]; then
  echo "No earlier version to go back to. Versions on this server:" >&2
  ls -1 "$RELEASES" >&2
  exit 1
fi
ln -sfn "$RELEASES/$TARGET" /opt/computerplus/current
systemctl restart computerplus 9>&-
for _ in $(seq 1 20); do curl -fsS http://127.0.0.1:3001/health >/dev/null 2>&1 && { echo "Computer Plus is back on $TARGET (was $CURRENT)."; exit 0; }; sleep 1; done
echo "Switched to $TARGET, but the store did not start. See: journalctl -u computerplus -n 50" >&2
exit 1
