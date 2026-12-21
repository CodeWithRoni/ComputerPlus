#!/usr/bin/env bash
# Sets up Computer Plus on a fresh Ubuntu 22.04 or 24.04 server. Run as root:
#   sudo bash setup-ubuntu.sh shop.example.com you@example.com
# The domain must already point at this server (DNS A record), so HTTPS can be issued.
# Safe to run again: it keeps the existing database, password and settings.
set -euo pipefail

DOMAIN="${1:-}"
CERT_EMAIL="${2:-}"
REPO="${REPO:-https://github.com/CodeWithRoni/ComputerPlus.git}"
BRANCH="${BRANCH:-main}"
HOME_DIR=/opt/geargrid
APP_DIR="$HOME_DIR/app"
ENV_FILE=/etc/geargrid/geargrid.env

say() { printf '\n==> %s\n' "$*"; }
die() { printf 'Error: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "run this script with sudo"
[[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || die "usage: sudo bash setup-ubuntu.sh shop.example.com you@example.com"
[[ "$CERT_EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || die "give an email address for HTTPS certificate notices"
# shellcheck disable=SC1091
. /etc/os-release
[ "${ID:-}" = ubuntu ] || die "this script is for Ubuntu (found ${ID:-unknown})"

say "Installing system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl gnupg git openssl nginx postgresql ufw certbot python3-certbot-nginx

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  say "Installing Node.js 22"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

say "Creating the geargrid system user"
id geargrid >/dev/null 2>&1 || useradd --system --create-home --home-dir "$HOME_DIR" --shell /usr/sbin/nologin geargrid
chmod 750 "$HOME_DIR"

say "Preparing PostgreSQL"
systemctl enable --now postgresql
mkdir -p /etc/geargrid
if [ ! -f "$ENV_FILE" ]; then
  DB_PASSWORD="$(openssl rand -hex 24)"
  if sudo -u postgres psql -tAc "select 1 from pg_roles where rolname = 'geargrid'" | grep -q 1; then
    sudo -u postgres psql -q -c "alter role geargrid with login password '$DB_PASSWORD'"
  else
    sudo -u postgres psql -q -c "create role geargrid with login password '$DB_PASSWORD'"
  fi
  sudo -u postgres psql -tAc "select 1 from pg_database where datname = 'geargrid'" | grep -q 1 \
    || sudo -u postgres createdb -O geargrid geargrid
  umask 027
  cat > "$ENV_FILE" <<EOF
DATABASE_URL=postgres://geargrid:$DB_PASSWORD@127.0.0.1:5432/geargrid
STORE_URL=https://$DOMAIN/
HOST=127.0.0.1
PORT=3001
TRUST_PROXY=1
# Store email (optional) — see deploy/geargrid.env.example
# SMTP_URL=
# MAIL_FROM=
EOF
  umask 022
fi
chown root:geargrid "$ENV_FILE"
chmod 640 "$ENV_FILE"

say "Getting the Computer Plus code ($BRANCH)"
if [ -d "$APP_DIR/.git" ]; then
  sudo -u geargrid git -C "$APP_DIR" fetch --quiet origin "$BRANCH"
  sudo -u geargrid git -C "$APP_DIR" checkout --quiet "$BRANCH"
  sudo -u geargrid git -C "$APP_DIR" merge --ff-only --quiet "origin/$BRANCH"
else
  sudo -u geargrid git clone --quiet --branch "$BRANCH" "$REPO" "$APP_DIR"
fi

say "Building the storefront and admin panel"
sudo -u geargrid bash -c "cd '$APP_DIR' && npm ci --no-audit --no-fund && npm run build"

say "Creating the database tables"
sudo -u geargrid bash -c "set -a; . '$ENV_FILE'; set +a; cd '$APP_DIR' && node backend/postgres/manage.js migrate"

say "Adding the starting categories, brands, filters and draft pages"
sudo -u geargrid bash -c "set -a; . '$ENV_FILE'; set +a; cd '$APP_DIR' && node backend/postgres/manage.js seed"

say "Starting the geargrid service"
install -m 644 "$APP_DIR/deploy/geargrid.service" /etc/systemd/system/geargrid.service
systemctl daemon-reload
systemctl enable geargrid
systemctl restart geargrid

say "Configuring nginx for $DOMAIN"
sed "s/DOMAIN_NAME/$DOMAIN/g" "$APP_DIR/deploy/nginx-geargrid.conf" > /etc/nginx/sites-available/geargrid
ln -sf /etc/nginx/sites-available/geargrid /etc/nginx/sites-enabled/geargrid
rm -f /etc/nginx/sites-enabled/default
CERT_DOMAINS=(-d "$DOMAIN")
if [[ "$DOMAIN" != www.* ]]; then
  # Visitors who type www. are sent to the main address.
  cat >> /etc/nginx/sites-available/geargrid <<NGINX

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

say "Scheduling a daily database backup (kept for 14 days)"
install -m 755 "$APP_DIR/deploy/backup.sh" /usr/local/sbin/geargrid-backup
echo '30 3 * * * root /usr/local/sbin/geargrid-backup' > /etc/cron.d/geargrid-backup

say "Checking the store"
for _ in 1 2 3 4 5; do
  if curl -fsS http://127.0.0.1:3001/health >/dev/null; then break; fi
  sleep 2
done
curl -fsS http://127.0.0.1:3001/health >/dev/null || die "the store did not start. See: journalctl -u geargrid -n 50"

cat <<EOF

Computer Plus is running at https://$DOMAIN/

Next: create your administrator account (you will be asked for a username, email and password):
  sudo -u geargrid bash -c "set -a; . $ENV_FILE; set +a; cd $APP_DIR && node backend/postgres/manage.js create-admin"

Then sign in at https://$DOMAIN/admin.html
Logs: journalctl -u geargrid -f
Update later: sudo bash $APP_DIR/deploy/update.sh
EOF
