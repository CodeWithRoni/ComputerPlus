# GearGrid

GearGrid is a Bangladesh electronics storefront and admin console. The app uses
a React/Vite frontend, a Node.js API and a MySQL database.

## Local setup

Use Node.js 22.9+ and MySQL 8.4. Create an empty database named `geargrid` and a
MySQL account with access to it. Copy `.env.example` to `.env` and fill in the
database credentials. Set `ADMIN_EMAIL`, `ADMIN_USERNAME` and `ADMIN_PASSWORD` to
create the first admin. The bootstrap password can be removed from `.env` after
initialization.

```sh
npm ci
npm run db:init
npm run build
npm start
```

Open `http://localhost:3001/` for the storefront and
`http://localhost:3001/admin.html` for administration. The API is at `/api`.
`GET /health` checks the database connection and schema. For Vite hot reload,
keep the API running, set `STORE_URL=http://localhost:5173/` before starting it,
and run `npm run dev` in a second terminal.

Customer registration, password recovery and email changes use SMTP. Set
`SMTP_URL` and `MAIL_FROM` to enable them. The account email template can be
updated in the admin console. `STORE_URL` controls where email links land.

## Deployment

The Node server serves the compiled storefront and admin UI from `dist/`.
Deploy behind HTTPS and set `STORE_URL` and `PUBLIC_API_URL` to the public
addresses. Set `HOST=0.0.0.0` where a hosting platform requires it. Keep MySQL
credentials and SMTP settings in the server environment. The API's database
account needs read and write access. Schema initialization also needs DDL access.

For GitHub Pages, set the GitHub Actions repository variable `VITE_API_URL` to the
public HTTPS Node API endpoint including `/api`. The Pages workflow uses that
value when building and publishing `docs/`. Set `STORE_URL` on the Node server
to the Pages storefront URL so browser requests and account links use that
origin. GitHub Pages serves static files, so the Node process and MySQL require
a separate host.

## Repository layout

| Path | Purpose |
| --- | --- |
| `src/` | Storefront, customer accounts, admin console and PC builder |
| `backend/mysql/` | Node API, MySQL schema, authentication and database operations |
| `android/` | Android WebView app |
| `branding/` | Logos and platform icons |
| `docs/` | GitHub Pages build output |
| `supabase/` and `backend/src/` | Previous API implementations and schema history |

`npm run db:init` creates tables and can be rerun. It initializes a fresh MySQL
database. Existing Supabase products, orders, media and Auth users require a
separate migration before switching a live store. The checked-in Android app
loads the existing GitHub Pages URL.
