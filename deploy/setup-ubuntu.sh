#!/usr/bin/env bash
# Sets up Computer Plus on an Ubuntu 22.04 or 24.04 server. Run as root:
#   sudo bash setup-ubuntu.sh computerplus.com.bd you@example.com
# Works on its own server (installs nginx and gets HTTPS with certbot) and on a server that already
# runs Caddy, such as the Karvio VPS (adds its own Caddy site; nginx, certbot and the firewall are left alone).
# The domain should already point at this server (DNS A records for the domain and www).
# Safe to run again: it keeps the existing database, password and settings.
set -euo pipefail

DOMAIN="${1:-}"
CERT_EMAIL="${2:-}"
REPO="${REPO:-https://github.com/CodeWithRoni/ComputerPlus.git}"
BRANCH="${BRANCH:-main}"
HOME_DIR=/opt/computerplus
SRC="$HOME_DIR/src"
ENV_FILE=/etc/computerplus/computerplus.env

say() { printf '\n==> %s\n' "$*"; }
die() { printf 'Error: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "run this script with sudo"
DOMAIN="$(printf '%s' "$DOMAIN" | tr '[:upper:]' '[:lower:]')"
[[ "$DOMAIN" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || die "usage: sudo bash setup-ubuntu.sh computerplus.com.bd you@example.com"
# shellcheck disable=SC1091
. /etc/os-release
[ "${ID:-}" = ubuntu ] || die "this script is for Ubuntu (found ${ID:-unknown})"

# Which web server answers on ports 80 and 443?
if command -v caddy >/dev/null && [ -f /etc/caddy/Caddyfile ]; then
  WEB=caddy
  grep -Eq '^[[:space:]]*import[[:space:]]+/etc/caddy/sites/\*' /etc/caddy/Caddyfile \
    || die "this server runs Caddy, but /etc/caddy/Caddyfile does not load /etc/caddy/sites/*.caddy.
Update Karvio first (its Caddyfile includes that line from the version that adds it), then run this again."
else
  WEB=nginx
  [[ "$CERT_EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || die "give an email address for HTTPS certificate notices"
fi
say "Web server: $WEB"

say "Installing system packages"
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
apt-get update -y
apt-get install -y ca-certificates curl gnupg git openssl rsync
command -v psql >/dev/null || apt-get install -y postgresql
[ "$WEB" = nginx ] && apt-get install -y nginx ufw certbot python3-certbot-nginx

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  say "Installing Node.js 22"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

say "Creating the computerplus system user"
id computerplus >/dev/null 2>&1 || useradd --system --create-home --home-dir "$HOME_DIR" --shell /usr/sbin/nologin computerplus
chmod 750 "$HOME_DIR"
install -d -o computerplus -g computerplus "$HOME_DIR/releases"

say "Preparing PostgreSQL"
systemctl enable --now postgresql
mkdir -p /etc/computerplus
if [ ! -f "$ENV_FILE" ]; then
  DB_PASSWORD="$(openssl rand -hex 24)"
  if sudo -u postgres psql -tAc "select 1 from pg_roles where rolname = 'computerplus'" | grep -q 1; then
    sudo -u postgres psql -q -c "alter role computerplus with login password '$DB_PASSWORD'"
  else
    sudo -u postgres psql -q -c "create role computerplus with login password '$DB_PASSWORD'"
  fi
  sudo -u postgres psql -tAc "select 1 from pg_database where datname = 'computerplus'" | grep -q 1 \
    || sudo -u postgres createdb -O computerplus computerplus
  umask 027
  cat > "$ENV_FILE" <<EOF
DATABASE_URL=postgres://computerplus:$DB_PASSWORD@127.0.0.1:5432/computerplus
# A small pool: this server may share PostgreSQL with other apps.
DATABASE_POOL_SIZE=5
STORE_URL=https://$DOMAIN/
HOST=127.0.0.1
PORT=3001
TRUST_PROXY=1
# Store email (optional) — see deploy/computerplus.env.example
# SMTP_URL=
# MAIL_FROM=
EOF
  umask 022
  unset DB_PASSWORD
fi
chown root:computerplus "$ENV_FILE"
chmod 640 "$ENV_FILE"

say "Getting the Computer Plus code ($BRANCH)"
if [ ! -d "$SRC/.git" ]; then
  sudo -u computerplus git clone --quiet --depth 1 --branch "$BRANCH" "$REPO" "$SRC"
fi
install -m 755 "$SRC/deploy/update.sh" /usr/local/sbin/computerplus-update

say "Building and starting Computer Plus"
/usr/local/sbin/computerplus-update "$BRANCH"

say "Adding the starting categories, brands, filters and draft pages"
/usr/local/sbin/computerplus-manage seed

if [ "$WEB" = caddy ]; then
  say "Adding the Caddy site for $DOMAIN"
  install -d /etc/caddy/sites
  sed "s/DOMAIN_NAME/$DOMAIN/g" "$SRC/deploy/caddy-computerplus.caddy" > /etc/caddy/sites/computerplus.caddy.new
  mv /etc/caddy/sites/computerplus.caddy.new /etc/caddy/sites/computerplus.caddy
  # Karvio's Caddyfile needs its own environment (certificate email) to validate.
  # shellcheck disable=SC1091
  if (set -a; [ -f /etc/default/caddy ] && . /etc/default/caddy; set +a; caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1); then
    systemctl reload caddy || systemctl restart caddy
  else
    rm -f /etc/caddy/sites/computerplus.caddy
    die "Caddy did not accept the new site, so it was removed again. See: caddy validate --config /etc/caddy/Caddyfile"
  fi
else
  say "Configuring nginx for $DOMAIN"
  sed "s/DOMAIN_NAME/$DOMAIN/g" "$SRC/deploy/nginx-computerplus.conf" > /etc/nginx/sites-available/computerplus
  ln -sf /etc/nginx/sites-available/computerplus /etc/nginx/sites-enabled/computerplus
  rm -f /etc/nginx/sites-enabled/default
  CERT_DOMAINS=(-d "$DOMAIN")
  if [[ "$DOMAIN" != www.* ]]; then
    # Visitors who type www. are sent to the main address.
    cat >> /etc/nginx/sites-available/computerplus <<NGINX

server {
    listen 80;
    listen [::]:80;
    server_name www.$DOMAIN;
    return 301 https://$DOMAIN\$request_uri;
}
NGINX
    if getent ahosts "www.$DOMAIN" >/dev/null; then
      CERT_DOMAINS+=(-d "www.$DOMAIN")
    else
      say "www.$DOMAIN has no DNS record yet, so HTTPS will cover $DOMAIN only"
    fi
  fi
  nginx -t
  systemctl reload nginx

  say "Opening the firewall for SSH, HTTP and HTTPS"
  ufw allow OpenSSH >/dev/null
  ufw allow 'Nginx Full' >/dev/null
  ufw --force enable >/dev/null

  say "Requesting the HTTPS certificate"
  certbot --nginx --non-interactive --agree-tos --redirect -m "$CERT_EMAIL" "${CERT_DOMAINS[@]}" \
    || say "HTTPS could not be set up yet. Check that $DOMAIN points at this server, then run: sudo certbot --nginx ${CERT_DOMAINS[*]}"
fi

say "Scheduling a daily database backup at 03:30 (kept for 14 days)"
echo '30 3 * * * root /usr/local/sbin/computerplus-backup' > /etc/cron.d/computerplus-backup

say "Registering Computer Plus for the whole-server backup"
# Karvio's nightly Google Drive backup (karvio-nightly) includes every app registered here, and
# karvio-restore-server installs it again on a new VPS with its data. Harmless on a server without Karvio.
install -d -m 755 /etc/server-apps.d
SETUP_ARGS="$DOMAIN"
[ "$WEB" = nginx ] && SETUP_ARGS="$DOMAIN $CERT_EMAIL"
WWW=""
[[ "$DOMAIN" != www.* ]] && WWW="www.$DOMAIN"
cat > /etc/server-apps.d/computerplus.app.new <<APP
APP_NAME=computerplus
APP_REPO=CodeWithRoni/ComputerPlus
APP_DOMAINS="$DOMAIN $WWW"
APP_SETUP_URL=https://raw.githubusercontent.com/CodeWithRoni/ComputerPlus/$BRANCH/deploy/setup-ubuntu.sh
APP_SETUP_ARGS="$SETUP_ARGS"
APP_DATABASES="computerplus"
APP_FILES="/etc/computerplus/computerplus.env /etc/caddy/sites/computerplus.caddy /home/computerplus-deploy/.ssh/authorized_keys"
APP_RESTORE=/opt/computerplus/current/deploy/restore-from-backup.sh
APP
chmod 644 /etc/server-apps.d/computerplus.app.new
mv /etc/server-apps.d/computerplus.app.new /etc/server-apps.d/computerplus.app

cat <<EOF

Computer Plus is running at https://$DOMAIN/

Next: create your administrator account (you will be asked for a username, email and password):
  sudo computerplus-manage create-admin

Then sign in at https://$DOMAIN/admin.html
Logs:      journalctl -u computerplus -f
Update:    sudo computerplus-update            (newest main)  or  sudo computerplus-update <commit>
Undo:      sudo computerplus-rollback          (back to the previous version)
GitHub:    sudo bash $SRC/deploy/enable-github-deploy.sh <this server's IP>
EOF
