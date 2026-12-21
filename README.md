# Computer Plus

> Code name and repository: `geargrid`. The server, database, system user and folders on the VPS keep the technical name `geargrid`; customers only see **Computer Plus**.

Independent Bangladesh electronics retail website with an original visual identity, familiar marketplace navigation and **no Karvio ERP connection**.

## Hosting
Computer Plus runs on a VPS: a Node.js app with PostgreSQL behind Caddy (beside Karvio) or nginx (on its own server), serving the storefront, the admin panel (`/admin.html`), the API (`/api`) and uploaded images (`/media`) from one domain. **[Deploy on an Ubuntu VPS](deploy/README.md)** — one setup script, then `create-admin`.

Every push to `main` and every pull request runs **Test Computer Plus** (`tests/run.sh`: API, browser and email checks against a fresh PostgreSQL). **Deploy to VPS** (Actions, run by hand) sends only commits that passed it; the VPS builds the new version beside the running one, backs up the database and switches back by itself if the new version does not start.

Run the checks locally: `npm run build && TEST_DATABASE_URL=postgres://user:pass@127.0.0.1:5432/computerplus_test bash tests/run.sh` (the database name must end in `_test`; it is emptied first).

The earlier GitHub Pages + Supabase deployment is no longer updated automatically.

## Repository structure
```
src/
  App.jsx                Storefront navigation and routes
  admin-main.jsx         Admin panel entry (admin.html)
  components/            Header, footer, product cards, PC build export
  pages/                 Storefront pages, customer account and Admin* console pages
  lib/                   API client, cart/catalog store, auth, PC builder rules
backend/postgres/        Production server: API, accounts, orders, admin, images (PostgreSQL)
deploy/                  VPS setup, update, rollback, backup and GitHub-deploy scripts; Caddy, nginx and systemd files
tests/                   Full check suite (tests/run.sh), run by GitHub Actions
supabase/
  functions/geargrid-api Request handler and validation shared with backend/postgres (also the old Supabase Edge API)
  migrations/            Schema of the old Supabase deployment
android/                 WebView Android app for the storefront
branding/                Logo and icon pack
backend/mysql, backend/src  Earlier MySQL and Cloudflare Worker backends (not used in production)
docs/                    Old GitHub Pages build — do not edit by hand
.github/workflows/       Test Computer Plus, Deploy to VPS, Android build, GitHub Pages build (manual only)
```

## Setup
```sh
npm ci
npm run dev
npm run build
```
For local development with the real API, create a PostgreSQL database, then:
```sh
export DATABASE_URL=postgres://user:pass@127.0.0.1:5432/geargrid STORE_URL=http://127.0.0.1:3001/
node backend/postgres/manage.js migrate
node backend/postgres/manage.js create-admin
npm run build && node backend/postgres/server.js   # open http://127.0.0.1:3001/
```
The site calls `/api` on its own domain; set `VITE_API_URL` only if the API lives elsewhere.

## Admin
At `/admin.html`, sign in with your Computer Plus admin username or email and password. Create the first administrator with `node backend/postgres/manage.js create-admin`; add more under Settings → Administrators, with roles (admin, viewer, orders, inventory, finance).

## Features and limitations
Implemented: responsive catalog with category, brand, price, offer and specification filters (RAM, processor, screen size and more); search and sorting; mega menu; product comparison (up to 4 products, "show only differences"); customer reviews with star ratings and product questions, both moderated in the admin panel; offers page with a flash deal countdown; all-brands page; information pages and blog written in the admin panel; wishlist; cart; checkout with cash on delivery or a manual bKash reference; order tracking; customer accounts (email confirmation and password reset when SMTP is set) with order history, address book and saved PCs; PC Builder with socket/RAM compatibility checks and image/print export; coupons and a VAT/tax rule shown at checkout; stock returned when an order is cancelled; and an admin panel for products, inventory and purchase costs, categories/brands (Excel import/export), attributes, orders, courier and COD tracking, banners, flash deals, reviews and questions, footer, shipping, bKash, registration email, invoices, sales and profit reports, returns, tickets, pages, administrators with roles, activity log and backups.

Starting catalog: `node backend/postgres/manage.js seed` (run by the setup script) adds 14 categories with their subcategories, 85 brands, 23 specification filters and 7 draft information pages (warranty, refund, delivery, privacy, terms, about, contact). Existing entries are never changed.

Not yet implemented: automated payment verification and EMI. Admin reports and customer lists cover the latest 200 orders. Do not accept real orders until checkout and stock handling have been tested.

The layout is independently authored; no Star Tech logos, images, or brand identity are used.
