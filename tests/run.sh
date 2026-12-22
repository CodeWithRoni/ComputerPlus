#!/usr/bin/env bash
# Runs every Computer Plus check against a throw-away database:
#   API (admin, catalog, checkout, coupons, stock, roles, reviews, questions, flash deal, pages),
#   the storefront and admin panel in a real browser, and the email links.
# Needs: PostgreSQL, a built site (npm run build) and Chrome or Playwright's Chromium.
#   TEST_DATABASE_URL=postgres://user:pass@127.0.0.1:5432/computerplus_test bash tests/run.sh
# The database name must end in _test: it is emptied first. Optional: CHROME_PATH=/usr/bin/google-chrome
set -uo pipefail
cd "$(dirname "$0")/.." || exit 2
: "${TEST_DATABASE_URL:?set TEST_DATABASE_URL to a database whose name ends in _test}"
[ -f dist/index.html ] || { echo "Build the site first: npm run build" >&2; exit 2; }

node tests/reset-db.mjs || exit 2
export DATABASE_URL="$TEST_DATABASE_URL"
node backend/postgres/manage.js migrate
printf 'admin\nadmin@example.com\nsecret-pass\nsecret-pass\n' | node backend/postgres/manage.js create-admin > /dev/null

LOGS="$(mktemp -d)"
STORE_URL=http://127.0.0.1:3001/ PORT=3001 SSLCOMMERZ_API_BASE=http://127.0.0.1:2527 \
  STEADFAST_API_BASE=http://127.0.0.1:2528/sf PATHAO_API_BASE=http://127.0.0.1:2528/pa node backend/postgres/server.js > "$LOGS/shop.log" 2>&1 &
SHOP=$!
STORE_URL=http://127.0.0.1:3002/ PORT=3002 SMTP_URL='smtp://127.0.0.1:2525?ignoreTLS=true' MAIL_FROM='Computer Plus <shop@example.com>' \
  SHOP_EMAIL=orders@example.com SMS_URL='http://127.0.0.1:2526/send?key=secret&to={to}&msg={message}' SMS_OK='SUBMITTED' SMS_ALLOW_LOCAL=1 \
  node backend/postgres/server.js > "$LOGS/email.log" 2>&1 &
MAIL=$!
trap 'kill $SHOP $MAIL 2>/dev/null; rm -rf "$LOGS"' EXIT
for port in 3001 3002; do
  for _ in $(seq 1 30); do curl -fsS "http://127.0.0.1:$port/health" > /dev/null 2>&1 && break; sleep 0.5; done
done

failed=()
step() {
  local name=$1; shift
  echo "--- $name"
  if ! "$@"; then failed+=("$name"); fi
}
step "API: store, checkout and accounts" node tests/smoke.mjs
step "Starting catalog" node backend/postgres/manage.js seed
step "API: reviews, questions, flash deal and pages" node tests/feature-smoke.mjs
step "Browser: shop and every admin page" node tests/browser-check.mjs
step "Sample products" node tests/demo-data.mjs
step "Browser: compare, filters, reviews, offers, pages" node tests/browser-features.mjs
step "Search engines: titles, product data, sitemap" node tests/seo-check.mjs
step "Online payment (SSLCommerz)" node tests/payment-flow.mjs
step "Couriers (Steadfast, Pathao)" node tests/courier-flow.mjs
# Email arrives through a local test mail server; give a slow delivery one more try.
step "Browser: email links" bash -c 'node tests/browser-email.mjs || { echo "(trying once more)"; node tests/browser-email.mjs; }'
step "API: email flows" node tests/email-flow.mjs

if [ ${#failed[@]} -gt 0 ]; then
  echo; echo "FAILED: ${failed[*]}"
  echo "--- server log"; tail -n 40 "$LOGS/shop.log" "$LOGS/email.log"
  exit 1
fi
echo; echo "All checks passed."
