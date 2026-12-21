#!/usr/bin/env bash
# Registers Computer Plus for the whole-server backup: writes /etc/server-apps.d/computerplus.app.
# Karvio's nightly Google Drive backup (karvio-nightly) includes every app registered there, and
# karvio-restore-server installs it again on a new VPS with its data. Harmless on a server without Karvio.
# Run by setup-ubuntu.sh and by every update (computerplus-update):
#   register-app.sh <domain> [setup arguments, default: the domain]
set -euo pipefail
DOMAIN="${1:?usage: register-app.sh <domain> [setup arguments]}"
shift
SETUP_ARGS="${*:-$DOMAIN}"
[[ "$DOMAIN" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || { echo "Bad domain: $DOMAIN" >&2; exit 1; }
WWW=""
[[ "$DOMAIN" != www.* ]] && WWW=" www.$DOMAIN"

install -d -m 755 /etc/server-apps.d
cat > /etc/server-apps.d/computerplus.app.new <<APP
APP_NAME=computerplus
APP_REPO=CodeWithRoni/ComputerPlus
APP_DOMAINS="$DOMAIN$WWW"
APP_SETUP_URL=https://raw.githubusercontent.com/CodeWithRoni/ComputerPlus/main/deploy/setup-ubuntu.sh
APP_SETUP_ARGS="$SETUP_ARGS"
APP_DATABASES="computerplus"
APP_FILES="/etc/computerplus/computerplus.env /etc/caddy/sites/computerplus.caddy /home/computerplus-deploy/.ssh/authorized_keys"
APP_RESTORE=/opt/computerplus/current/deploy/restore-from-backup.sh
APP
chown root:root /etc/server-apps.d/computerplus.app.new
chmod 644 /etc/server-apps.d/computerplus.app.new
mv /etc/server-apps.d/computerplus.app.new /etc/server-apps.d/computerplus.app
