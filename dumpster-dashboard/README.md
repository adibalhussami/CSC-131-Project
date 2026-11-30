# Dumpster Dashboard (CSC 131)

Campus waste-collection dashboard for Sacramento State. Drivers sign in on their phones, scan the
QR code on a bin and log its condition. Supervisors see fullness, contamination, overflow and cost
across campus, and anyone in the field can plan a route on a 3D campus map.

Built with Next.js 15 (React 19, TypeScript) and Prisma, using a PostgreSQL database.
It is hosted on **Vercel** with a **Neon** database. The map uses MapLibre GL with free
OpenStreetMap data (no API keys).

## Contents

- [Pages](#pages)
- [Roles and sign-in](#roles-and-sign-in)
- [Logging a pickup (QR flow)](#logging-a-pickup-qr-flow)
- [Campus map and route planning](#campus-map-and-route-planning)
- [Going live: clearing the demo data](#going-live-clearing-the-demo-data)
- [Run it on your computer](#run-it-on-your-computer)
- [Deploy (Neon + Vercel)](#deploy-neon--vercel)
- [Bin QR codes](#bin-qr-codes)
- [CSV import/export](#csv-importexport)
- [Map data](#map-data)
- [Changing the database schema](#changing-the-database-schema)
- [Project layout](#project-layout)
- [API](#api)
- [Security](#security)
- [Testing and CI](#testing-and-ci)
- [Operations](#operations)

## Pages

| Page | Who | What |
|---|---|---|
| `/` | Employee, Admin | Campus overview: a "Dates" dropdown (presets or custom dates) plus building, driver and stream filters, scorecards with change vs. the previous period, status/trend/building charts, top problem buildings and a needs-attention list. |
| `/records/new` | Driver, Employee, Admin | Pickup form. Scanning a bin's QR code locks in its location, ID, waste stream and container size, so the driver only answers questions about the bin's condition. The driver's name comes from their login. Overflow photos can be attached. |
| `/map` | Driver, Employee, Admin | 3D campus map. Buildings are colored by status; tap one for details. Pick stops, press **Optimize**, and get the shortest walking loop along campus paths. |
| `/records` | Employee, Admin | Every pickup, with search, filters, sorting, paging, CSV export and bulk delete. Click a row for the full record (`/records/{id}`), its photos and follow-up tasks. |
| `/calendar` | Employee, Admin | Month view of pickups, problem pickups, task due dates and invoices. |
| `/tasks` | Employee, Admin | Task list with priority, due dates and assignees. Many tasks are created automatically from pickups (see [Automatic tasks](#automatic-tasks)). |
| `/cost` | Employee, Admin | Scheduled vs. actual pickup cost by building and waste stream, a building filter and compare, and hauler invoices typed in by staff. |
| `/search` | Employee, Admin | Search across buildings, bins, pickups, tasks and invoices, plus people for admins (press `/` anywhere). |
| `/bins` | Employee | View and print existing bin QR codes. |
| `/admin` | Admin | Admin Panel with tabs: Overview, Buildings, Bins & QR Codes, Drivers (add, new PIN, deactivate), Staff (add, edit, reset password, deactivate, delete), Cost Rates, Data (delete demo or all data) and Audit log. |
| `/settings` | Everyone | Personal settings: theme, text size, reduce motion, start page, and for staff: recovery email and password change. |
| `/driver/login` | — | Driver sign-in with username + 6-digit PIN. |
| `/login` | — | Staff (employee/admin) sign-in with username or email + password. |
| `/forgot-password`, `/reset-password` | — | Staff password recovery by email, and the set-password page for invited staff. |

Fullness status: GREEN 0–49%, YELLOW 50–79%, RED 80–100%. Times are shown in campus time (Pacific).

## Roles and sign-in

Three account types, set by each user's `role` column:

| Role | Signs in with | Can use |
|---|---|---|
| **Driver** | Username + 6-digit PIN at `/driver/login` | Pickup form, campus map and their own settings |
| **Employee** | Username (or email) + password at `/login` | Everything except the Admin Panel: dashboard, pickup form, records and CSV import, map, calendar, tasks, cost and invoices, view-only Bins & QR Codes |
| **Admin** | Username (or email) + password at `/login` | Everything, including the Admin Panel |

The first admin (and optionally one employee) is created by `npm run seed` from `.env`. After that,
admins add staff on **Admin Panel → Staff** and drivers on **Admin Panel → Drivers**.

Sessions are checked against the database on every request, so deactivating, deleting or
re-roling someone, or resetting their password or PIN, signs them out on their next click.

### Staff accounts and password recovery

1. An admin opens **Admin Panel → Staff → Add staff member** and enters a full name, username,
   **email** (required) and role. Either:
   - **Email them a link** (recommended): they get an invite email and choose their own password.
     The link works once and expires in 7 days.
   - **Set a temporary password**: the admin gives it to them, and they change it on **Settings**.
2. **Forgot password?** on the sign-in page asks for a username or email and emails a reset link.
   - The page always says "if that account exists, a link is on its way", so it can't be used to
     find out which accounts exist.
   - The link works once, expires in 30 minutes, and only the newest link works.
   - Only a SHA-256 hash of the link's token is stored.
   - Requests are limited to 5 per IP per 15 minutes and 3 per account per hour.
   - Choosing a new password clears any lockout, signs out every other session, and emails a
     "your password was changed" notice.
3. Admins can also press **Reset password** (or **Resend invite**) next to anyone on the Staff tab.
4. Each person can add or change their own email on **Settings**, which needs their current
   password. Accounts created before emails existed show a reminder there until they add one.
5. **Safety rules:** an admin can't delete, deactivate or demote themselves, and the last active
   admin can't be removed or demoted. Every change is in the audit log. Deleting someone leaves
   their tasks unassigned.

Drivers don't use email: a driver who forgets their PIN asks an admin to press **New PIN**.

Emails are sent through a Gmail account (see [Email setup](#email-setup)). Until that's set up, the
Staff tab shows invite and reset links on screen to copy and send by hand, and **Forgot
password?** only prints the link in the server console. On the live site, that means people can't
reset their own password yet.

### Email setup

1. Create a Gmail account for the project, e.g. `sacstate.dumpster@gmail.com`.
2. Turn on **2-Step Verification** for it (Google Account → Security).
3. Create an **app password** (Google Account → Security → 2-Step Verification → App passwords). It's 16
   letters.
4. Set `GMAIL_USER` (the address) and `GMAIL_APP_PASSWORD` (the app password) in `.env` locally, or
   in **Vercel → Project → Settings → Environment Variables**, then redeploy.
5. Optional: `MAIL_FROM_NAME` (default "Sac State Waste Dashboard"), and `APP_URL` if the site uses a
   custom domain. On Vercel, links use the production address automatically.

Gmail allows about 500 emails a day, far more than password resets need.

### Driver accounts

1. An admin types the driver's name on **Admin Panel → Drivers** and presses **Add Driver**.
2. The app creates a username (e.g. `maria.gonzalez`) and a random 6-digit PIN, and shows them
   **once**. Give both to the driver. The PIN is stored only as a bcrypt hash and is never put in a URL.
3. The driver signs in on their phone at `/driver/login` and stays signed in on that phone for
   **30 days**. Staff sessions last 12 hours and end when the browser closes.

Security rules:

- **Lockout:** five wrong PINs in a row lock the account for 15 minutes.
- **New PIN** (Admin Panel → Drivers) replaces the PIN and signs the driver out on every phone right away.
- **Deactivate** blocks the account and signs the driver out everywhere. **Reactivate** undoes it.
- Every pickup stores the signed-in driver's ID and name, so the name can't be typed in or faked.
- A driver who opens a staff page (dashboard, records, bins, cost, admin) is sent back to the
  pickup form.

## Logging a pickup (QR flow)

1. The driver scans the bin's QR code, either with **Scan Bin QR Code** on the pickup form or with
   the phone's normal camera app.
2. If they aren't signed in, they go to `/driver/login` first and then straight back to that bin.
3. The form shows a locked **bin card**: bin ID, building, location, waste stream, container size,
   scheduled pickups per week, and the last pickup at that bin. If it's the wrong bin, **Not this
   bin?** switches to the manual form.
4. The driver answers only the condition questions:
   - How full is it? (0 / 25 / 50 / 75 / 100%)
   - Contamination (none / a little / a lot)
   - Overflowing or waste outside the bin?
   - Was the service completed? (if no, why)
   - Maintenance issue or damaged bin? (if yes, describe it)
   - Comments (optional)
   - Container size, only if the bin record doesn't have one yet
5. On submit, the server takes the location, waste stream and container size from the **bin record
   in the database**, not from the form, so they can't be changed by editing the page.

Without a QR code (or for an unregistered bin), the form asks for location, bin ID, waste stream and
container size by hand.

After saving, the driver sees a summary of the pickup and any follow-up tasks it created.

## Automatic tasks

Each saved pickup is checked by `lib/autoTasks.ts`, which creates tasks the office would otherwise
have to type in:

| Trigger | Task | Priority, due |
|---|---|---|
| Service not completed | Missed pickup | High, same day |
| Overflowing bin | Clean up overflow | High, same day |
| Maintenance issue | Repair or inspect bin | Normal, 2 days |
| Heavy contamination | Outreach or signage | Low, 7 days |
| Comment mentions fire, needles, chemicals, spills, leaks | Safety hazard | High, same day |
| Comment mentions a locked gate, blocked bin, parked car | Access problem | High, 1 day |
| Comment mentions a broken lid or wheel, graffiti | Bin damage | Normal, 3 days |
| Comment mentions rats, pests, smell | Pests or odor | Normal, 2 days |
| Comment mentions a couch, mattress, e-waste | Bulky waste | Normal, 2 days |
| Comment asks for another bin or more pickups | Driver request | Low, 7 days |
| 3 or more overflows at a bin in 14 days | Review the pickup schedule | Normal, 7 days |
| Last 6 pickups at a bin 25% full or less | Consider fewer pickups | Low, 14 days |

- **No duplicates:** while a task for the same problem at the same bin is open, a new report is
  added to its notes, and can raise its priority or bring its due date forward.
- **Closes itself:** a missed-pickup task is closed when a later pickup at that bin is completed.
- **Never blocks a pickup:** if task creation fails, the pickup is still saved and the error is logged.
- **Older pickups:** on **Tasks**, an admin can press **Scan pickups** (last 7, 30 or 90 days) to
  create tasks for pickups logged before this feature, or imported by CSV. Running it again is safe.

Comments are matched by keyword, so routine comments ("all good") create nothing. The Tasks page
can be filtered to automatic or manually added tasks; each automatic task links to its pickup.

## Campus map and route planning

`/map` shows every collection point on a 3D map of campus.

- **Colors:** the real building footprint is extruded in 3D and colored by its worst collection
  point. Status comes from the **most recent pickup of each waste stream** there, so a problem that
  was logged again as fixed no longer shows red.
  - **Red (needs work):** 80%+ full, overflowing, heavily contaminated, not serviced, or a
    maintenance issue.
  - **Yellow (watch):** 50–79% full or some contamination.
  - **Green (OK)**, **gray (no data for the current filters)**.
- **Details:** tap a building or pin to see what needs work, the latest pickup per waste stream
  (fullness, date, driver, comments), the scheduled service, and (for staff) a link to its records.
- **Views:** Map or Satellite basemap, 3D or 2D. Drag to pan, right-click drag (or Ctrl + drag)
  to rotate and tilt, scroll to zoom. Staff also get the usual filter bar (building, driver, waste
  stream, dates).

### Planning a route

1. Pick the buildings to visit: tap one and choose **Add to route**, turn on **Pick stops on map**
   and tap buildings, or use **Add all red** / **Add all yellow**.
2. Press **Optimize route**.
3. The app finds the shortest loop that starts and ends at Facilities Management, numbers the stops
   on the map and in the list, and draws the route **along campus walkways and sidewalks**. It shows
   total distance and an estimated time (walking pace plus 4 minutes per stop).
4. Adding or removing a stop marks the route out of date until you press **Re-optimize**.

How it works: the walkway network (`public/campus-paths.json`) is loaded into the browser. Each stop
is snapped to its nearest path, Dijkstra's algorithm gives real walking distances between every pair
of stops, and the stop order is optimized with a nearest-neighbour tour followed by 2-opt
improvement. Routing runs entirely in the browser and needs no outside service. If the walkway file
can't load, the route falls back to straight lines and says so.

## Going live: clearing the demo data

`npm run seed` creates 50 demo pickups and 4 demo bins, all flagged `isDemo`. Demo data created
before that flag existed (bin IDs `SIM-001`…`SIM-050` and the four seed bins) was flagged
automatically by the `drivers_bin_details_demo_flags` migration.

On **Admin Panel → Data**, an admin chooses what to delete, types `DELETE`, and presses **Delete**:

| Option | Deletes |
|---|---|
| Demo data only | Pickups and bins flagged as demo |
| All pickup records | Every pickup record; bins stay |
| Everything | Every pickup record and every bin |

Logins, drivers and cost rates are never deleted there, and deleting can't be undone. Export the
records to CSV first if you might want them. On a real database, run the seed with
`SEED_DEMO_DATA=false` so the demo data isn't created again.

## Run it on your computer

### 1. Install the requirements

- **Node.js 22** (20 or newer works; on Node 18 the CSV upload fails). Check with `node -v`.
  Get it from [nodejs.org](https://nodejs.org) or with `nvm install 22`.
- **A PostgreSQL database (version 14 or newer).** Pick one:
  - **Neon (nothing to install):** sign up at [neon.tech](https://neon.tech), create a project, and
    copy the connection strings from **Connect**. Create a separate `dev` branch in Neon so your
    test data stays away from the live site.
  - **Your own Postgres:** any local or hosted Postgres server works. Create an empty database and
    use its connection string, e.g. `postgresql://USER:PASSWORD@localhost:5432/dumpster_dashboard`.

Never point a local copy at the live database while testing: `npm run seed` adds demo data.

### 2. Set up the project

From this folder, copy the example settings file:

```bash
cp .env.example .env            # macOS / Linux / Git Bash
Copy-Item .env.example .env     # Windows PowerShell
```

Open `.env` and fill in:

| Variable | What to put |
|---|---|
| `DATABASE_URL` | Database connection string (Neon: the **pooled** one) |
| `DATABASE_URL_UNPOOLED` | Neon: the **direct** connection string. Local Postgres: same as `DATABASE_URL` |
| `AUTH_SECRET` | Any long random string. Generate one with `openssl rand -base64 32` |
| `ADMIN_USERNAME` | Admin login name (default `admin`) |
| `ADMIN_PASSWORD` | Admin password, at least 8 characters |
| `EMPLOYEE_USERNAME` | Optional employee login name |
| `EMPLOYEE_PASSWORD` | Required if `EMPLOYEE_USERNAME` is set, at least 8 characters |
| `DRIVER_USERNAME` | Optional test driver login name (real drivers are added on Admin Panel → Drivers) |
| `DRIVER_NAME` | Name shown on the test driver's pickups (defaults to the username) |
| `DRIVER_PIN` | Required if `DRIVER_USERNAME` is set: exactly 6 digits |
| `DEMO_DRIVER_PIN` | Optional: one 6-digit PIN for the demo drivers (`laura`, `mohd`, `connor`, `ali`, `priya`) |
| `ADMIN_EMAIL` / `EMPLOYEE_EMAIL` | Optional: recovery emails for the seeded logins (others add theirs on Settings) |
| `GMAIL_USER` / `GMAIL_APP_PASSWORD` | Optional: send password reset and invite emails (see [Email setup](#email-setup)) |
| `ADMIN_API_KEY` | Optional: lets scripts use the [API](#api) with full admin access |

`.env` holds passwords, so it is gitignored. Never commit it.

### 3. Install, create the tables, and start

```bash
npm install                # installs packages, generates the Prisma client, copies the map worker
npx prisma migrate deploy  # creates the tables
npm run seed               # creates the logins, 50 demo pickups and 4 demo bins
npm run dev                # starts the app
```

Open **http://localhost:3000**:

- Staff: **http://localhost:3000/login** with `ADMIN_USERNAME` / `ADMIN_PASSWORD`
  (or the employee login).
- Driver: **http://localhost:3000/driver/login** with `DRIVER_USERNAME` / `DRIVER_PIN`, a demo
  driver with `DEMO_DRIVER_PIN`, or a driver you added on Admin Panel → Drivers.
- To see automatic tasks for the demo pickups, sign in as admin, open **Tasks** and press
  **Scan pickups** with 90 days. (Demo pickups are weeks old, so their tasks show as overdue.)
- To test the QR flow without printing a code, open
  `http://localhost:3000/records/new?bin=ALP-LF-01` (one of the demo bins).

### Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the app for development |
| `npm run typecheck` | Check for TypeScript errors |
| `npm test` | Run the unit tests once (`npm run test:watch` re-runs on save) |
| `npm run build` | Production build (stop `npm run dev` first; both use the `.next` folder) |
| `npm run seed` | Create/update logins, cost rates and (unless `SEED_DEMO_DATA=false`) demo data |
| `npm run map:buildings` | Re-download building shapes and heights from OpenStreetMap |
| `npm run map:paths` | Re-download the campus walkway network from OpenStreetMap |

Change a password or test PIN by editing `.env` and running `npm run seed` again.

### Troubleshooting

- **`AUTH_SECRET is not set`**: `.env` is missing or not filled in.
- **`Can't reach database server`**: the database isn't running, or `DATABASE_URL` is wrong.
- **`The table ... does not exist`** or a missing column: run `npx prisma migrate deploy`.
- **`EPERM ... query_engine-windows.dll.node`** when running Prisma: stop `npm run dev` first
  (it locks that file on Windows), then run the command again.
- **Map area is blank**: the basemap and satellite tiles load from the internet. Check your
  connection. If buildings or pins are missing, make sure `public/maplibre-gl-worker.mjs` exists
  (`npm install` creates it).
- **CSV upload fails**: upgrade to Node 20 or newer.
- **QR scanner can't open the camera**: the camera needs HTTPS. It works on `localhost` and on
  the deployed Vercel site, but not from another device at your computer's IP address.
- **Driver says "locked"**: wait 15 minutes, or have an admin press **New PIN** on Admin Panel → Drivers.
- **Staff login keeps failing with the right password**: ten wrong passwords lock the account for
  15 minutes. Wait, use **Forgot password?** (a reset clears the lock), or clear it in the database:
  `UPDATE app_user SET "lockedUntil" = NULL, "failedLogins" = 0 WHERE username = '...';`
- **Console shows "Refused to ... Content Security Policy"**: a new external host or inline script
  was added. Allow it in `middleware.ts` (`csp()`), or set `CSP_REPORT_ONLY=1` while you find it.

## Deploy (Neon + Vercel)

1. **Neon:** create a project at neon.tech. Note both connection strings: pooled and direct ("unpooled").
2. **Vercel:** import the GitHub repo. Set **Root Directory** to this folder, then add these environment variables:
   - `DATABASE_URL`: Neon pooled connection string
   - `DATABASE_URL_UNPOOLED`: Neon direct connection string
   - `AUTH_SECRET`: a long random string (`openssl rand -base64 32`)

   (Or add Neon through Vercel's Storage tab / Neon integration, which sets both database variables for you.)
3. Deploy. The `vercel-build` script runs `prisma migrate deploy`, so tables and new columns are
   created automatically. `npm install` on Vercel also copies the map worker into `public/`.
4. **Create the admin login** (one time, from your machine). Point `.env` at the Neon database, then run:
   ```bash
   npm run seed
   ```
   Use a strong `ADMIN_PASSWORD`: the deployed site is public. Set `SEED_DEMO_DATA=false`, and leave
   `DRIVER_USERNAME` unset for production; add real drivers on the Admin Panel instead.
5. **Staff:** add everyone who needs a login on **Admin Panel → Staff**, and set up email (see
   [Email setup](#email-setup)) so they can reset forgotten passwords.
6. **Before drivers start:** add each driver on **Admin Panel → Drivers** (the pickup form requires
   a login), set container sizes on the bins, and clear any demo data on **Admin Panel → Data**.
7. **After a deploy that adds features:** press **Link drivers to records** (Admin Panel → Drivers)
   once to connect older pickups to driver accounts, and **Scan pickups** on Tasks to create tasks
   for pickups logged before automatic tasks existed.

## Bin QR codes

1. On **Admin Panel → Bins & QR Codes**, add a bin: ID, location, waste stream, and container size. Leave the size
   as "Ask the driver each time" if you don't know it. Its QR code appears right away, ready to
   download as a PNG or print. Any bin's code can be shown again from the table.
2. Stick the printed code on the bin.
3. A signed-in driver scans it and gets the locked bin card described in
   [Logging a pickup](#logging-a-pickup-qr-flow).

QR codes contain the full link (`https://<site>/records/new?bin=<ID>`), so **print them from the
deployed Vercel site, not from localhost**.

## CSV import/export

Columns: `collectionDate, building, location, binId, driverName, wasteStream, fullnessPercent, contamination, overflow, comments`.
Dates use `yyyy-MM-dd HH:mm` in campus time. `wasteStream` is `LANDFILL`, `RECYCLING` or
`ORGANICS`; `contamination` is `NONE`, `A_LITTLE` or `A_LOT`. Rows that don't parse are skipped and
counted. Files are limited to 4 MB. Imported records keep the driver name from the file and aren't
linked to a driver account.

## Map data

All map data comes from [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.

| File | What | Made by |
|---|---|---|
| `lib/geo.ts` | Coordinates for every collection point in `lib/catalog.ts`, which OSM building each belongs to, and the route optimizer | Hand-maintained. Points marked `approx: true` were placed by hand because OSM has no matching building. Check them on the map and correct them here. |
| `public/campus-buildings.geojson` | Building footprints and heights around campus | `npm run map:buildings` (`scripts/fetch-campus-buildings.mjs`) |
| `public/campus-paths.json` | Walkable network (footpaths, sidewalks, service roads) for routing | `npm run map:paths` (`scripts/fetch-campus-paths.mjs`) |
| `public/maplibre-gl-worker.mjs` | MapLibre's rendering worker, copied from `node_modules` | `npm install` (`scripts/copy-maplibre-worker.mjs`); gitignored |

Most campus buildings have no height in OSM, so `scripts/fetch-campus-buildings.mjs` has a table of
estimated floor counts. A real OSM height always wins. The Aquatic Center at Lake Natoma is shown on
the map but left out of routes. Basemaps: [OpenFreeMap](https://openfreemap.org) (street) and Esri
World Imagery (satellite).

## Changing the database schema

Edit `prisma/schema.prisma`, then run `npx prisma migrate dev --name what_changed` and commit the
new folder under `prisma/migrations/`. Vercel applies it on the next deploy.

Main tables: `app_user` (staff and drivers, with `role`; staff also have `email`), `password_reset_token`, `pickup_record` (one row per pickup,
linked to the driver when logged by one), `pickup_photo`, `bin` (registered bins with QR codes),
`cost_rate`, `invoice`, `task`, `custom_building` / `removed_building` (admin changes to the
building list) and `audit_log`.

## Project layout

```
app/                    pages, server actions (actions.ts, opsActions.ts), charts, theme
app/Sidebar.tsx         left nav, filtered by role; app/AppShell.tsx wraps it around every page
app/components/         page header, top bar and user menu
app/login/              staff sign-in (username + password)
app/driver/login/       driver sign-in (username + PIN)
app/records/            records list, record detail, pickup form + bin card + QR scanner, photos, CSV export
app/map/                campus map page and the 3D map / route planner component (CampusMap.tsx)
app/admin/              Admin Panel: buildings, bins + QR codes, drivers, staff, cost rates, data reset, audit log
app/forgot-password/    staff "Forgot password?" form
app/reset-password/     set a new password from an emailed reset or invite link
app/bins/               view-only bin QR codes for employees
app/cost/               scheduled vs. actual cost by building/waste stream, and invoices
app/calendar/           month view of pickups, tasks and invoices
app/tasks/              task list, including automatic tasks
app/search/             site-wide search results
app/settings/           personal settings: theme, text size, start page, recovery email, password
app/api/                JSON API (/api/v1) and health check (/api/health)
lib/auth.ts             sessions (signed cookie), role checks, driver session validation
lib/autoTasks.ts        rules that turn pickup reports into follow-up tasks
lib/tasks.ts            task queries, validation and due-date labels
lib/buildings.ts        built-in building list merged with admin-added and removed buildings
lib/drivers.ts          one-time display of a new driver PIN on the Admin Panel
lib/accounts.ts         email, username and password rules, reset tokens, last-admin safety checks
lib/passwordReset.ts    reset and invite links: create, email, look up
lib/mail.ts             sends email through Gmail (or prints it to the console when not set up)
app/staffActions.ts     Staff tab actions, forgot-password and set-password
lib/catalog.ts          campus building/location list + weekly service levels (from the Service Overview spreadsheet)
lib/geo.ts              map coordinates per location, distance helper, route-order optimizer
lib/mapData.ts          turns pickup records into per-site map status and details
lib/walkRoute.ts        walkway graph, Dijkstra shortest paths, walking route planner
lib/                    db client, filters, metrics, costs, CSV and time helpers
public/                 map data files (see "Map data")
scripts/                OpenStreetMap download scripts and the MapLibre worker copy step
prisma/                 schema, migrations, seed script
middleware.ts           early sign-in redirect, request ids, API rate limit, Content-Security-Policy
instrumentation.ts      startup config check (lib/env.ts)
lib/audit.ts            audit log writer; lib/rateLimit.ts in-memory rate limiter
tests/                  Vitest unit tests
```

## API

Read-only and admin JSON endpoints under `/api/v1/`, for scripts and other dashboards.

**Auth** (`lib/apiAuth.ts`), either:

- a signed-in staff session cookie (same login as the site): employees and admins can read and write; or
- `Authorization: Bearer <ADMIN_API_KEY>`: full admin access. Set `ADMIN_API_KEY` in `.env` / the
  Vercel project settings; if it isn't set, key access is turned off.

Errors are JSON `{ "error": "..." }` with status 400 (bad input), 401 (not signed in / bad key),
403 (drivers, or employees trying to write), 404, 415 (write without a JSON body) or 429 (more
than 120 requests a minute from one IP; see `Retry-After`). Responses
never include password/PIN hashes or photo data. Dates are `YYYY-MM-DD` in campus time.

Filter params (where noted): `building`, `driverName`, `wasteStream` (`LANDFILL`, `RECYCLING`,
`ORGANICS`), `from`, `to` (inclusive days). Same as the dashboard's filter bar.

| Method | Path | What |
|---|---|---|
| GET | `/api/v1/summary` | Dashboard metrics (totals, averages, trends, top problem buildings). Filters. |
| GET | `/api/v1/records` | Pickups, newest first. Filters, plus `limit` (1–500, default 100) and `offset`. Returns `total`. |
| GET | `/api/v1/bins` | Registered bins. |
| GET | `/api/v1/buildings` | Active collection points (built-in + admin-added, minus removed), with map coordinates. |
| GET | `/api/v1/costs` | Cost page numbers: scheduled/actual estimates, per-building ranking, invoiced totals. Filters. |
| GET | `/api/v1/invoices` | Hauler invoices. Filters `building`, `wasteStream`, `from`/`to` (invoice date). |
| POST | `/api/v1/invoices` | Add an invoice. |
| DELETE | `/api/v1/invoices/{id}` | Delete an invoice. |
| GET | `/api/v1/tasks` | Tasks, high priority first. `status=open` (default), `done` or `all`; optional `building`. |
| POST | `/api/v1/tasks` | Create a task. |
| PATCH | `/api/v1/tasks/{id}` | Change any fields. |
| DELETE | `/api/v1/tasks/{id}` | Delete a task. |

Invoice body: `invoiceDate` (required), `amountUsd` (required, > 0), and optional `invoiceNumber`,
`vendor`, `periodStart`, `periodEnd`, `building` (must be a current building name), `wasteStream`,
`notes`. Task body: `title` (required on create), `notes`, `dueDate`, `building`, `priority`
(`LOW`, `NORMAL` or `HIGH`; default `NORMAL`), `assigneeId` (a user id, or `null`), and `done`
(PATCH only).

```bash
KEY="your ADMIN_API_KEY"
BASE="https://your-app.vercel.app"   # or http://localhost:3000

# Dashboard numbers for one building in October
curl -H "Authorization: Bearer $KEY" "$BASE/api/v1/summary?building=Alpine%20Hall&from=2026-10-01&to=2026-10-31"

# Second page of recycling pickups, 50 at a time
curl -H "Authorization: Bearer $KEY" "$BASE/api/v1/records?wasteStream=RECYCLING&limit=50&offset=50"

# Which buildings cost the most this month
curl -H "Authorization: Bearer $KEY" "$BASE/api/v1/costs?from=2026-11-01&to=2026-11-30"

# Add a hauler invoice
curl -X POST -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"invoiceNumber":"R-1042","vendor":"Republic Services","invoiceDate":"2026-11-30","amountUsd":1840.50,"wasteStream":"LANDFILL"}' \
  "$BASE/api/v1/invoices"

# Create a task, then mark it done
curl -X POST -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"title":"Replace broken lid","dueDate":"2026-12-03","building":"Alpine Hall"}' "$BASE/api/v1/tasks"
curl -X PATCH -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"done":true}' "$BASE/api/v1/tasks/1"

# Delete an invoice
curl -X DELETE -H "Authorization: Bearer $KEY" "$BASE/api/v1/invoices/7"
```

## Security

- **Sessions**: signed, HttpOnly, SameSite=Lax cookie (`lib/auth.ts`). Staff sessions last 12 hours
  and end with the browser; driver sessions last 30 days and are revoked by a PIN reset or deactivation.
- **Brute-force protection**: 10 wrong staff passwords or 5 wrong driver PINs lock that account for
  15 minutes (`failedLogins`/`lockedUntil` on `app_user`). Each IP also gets at most 30 failed sign-in
  attempts per 15 minutes, and 120 `/api/v1` requests per minute (`lib/rateLimit.ts`).
  The per-IP limits are kept in memory, so on Vercel each server instance counts separately and
  restarts reset them: they slow down scripted abuse, while the database lockout is the real guard.
  Use a shared store (e.g. Upstash Redis) if a strict global limit is ever needed.
- **Middleware** (`middleware.ts`): sends signed-out visitors on staff pages to `/login` before
  rendering (every page still checks the role itself), adds an `x-request-id` header to each
  request and response, rate-limits the API and sets the Content-Security-Policy.
- **Content-Security-Policy**: scripts must come from this site and carry the per-request nonce
  (Next.js adds it to its own scripts) or match the SHA-256 hash of the theme script in the root
  layout, which middleware computes from `PREFS_INIT_SCRIPT` so it stays in sync. Styles allow
  `'unsafe-inline'` because React style attributes, MapLibre and Chart.js set inline styles (inline
  CSS can't run code). Images, tiles and fetches are limited to this site plus
  `tiles.openfreemap.org` and `server.arcgisonline.com`; workers to this site and `blob:`.
  Framing is blocked. Set `CSP_REPORT_ONLY=1` to report violations in the browser console instead
  of blocking, e.g. while adding a new external service.
- **Other headers** (`next.config.ts`): HSTS, `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Opener-Policy`, and a
  Permissions-Policy that allows only the camera (QR scanning and pickup photos), only for this site.
- **Audit log**: staff and driver sign-ins (success, failure, lockout), sign-outs, password changes,
  reset requests and resets, email changes, staff account changes, bad API keys and API writes are recorded in `audit_log` with the user, IP and details.
  Admins can browse it at **/admin/audit**. Record more events with
  `await audit("thing.done", { target, detail })` from `lib/audit.ts`; it uses the signed-in user
  and never throws.
- **Config check**: `instrumentation.ts` runs `lib/env.ts` when the server starts. A missing or
  malformed `DATABASE_URL` or missing `AUTH_SECRET` stops startup with a clear message; an
  `AUTH_SECRET` shorter than 32 characters in production, or a short `ADMIN_API_KEY`, is logged as an error.

## Testing and CI

Unit tests use [Vitest](https://vitest.dev) and live in `tests/`. They cover the pure logic:
campus-time conversion (`lib/time.ts`), filters and fullness status (`lib/records.ts`), CSV
parsing and export round-trips (`lib/csv.ts`), the route optimizer (`lib/geo.ts`), cost
metrics (`lib/costMetrics.ts`), the automatic task rules (`lib/autoTasks.ts`), the rate limiter
and the config check. They don't need a database.

```bash
npm test              # run once
npm run test:watch    # re-run on save
```

GitHub Actions (`.github/workflows/ci.yml` at the repo root) runs on every pull request and push
to `main`: `npm ci`, `prisma generate` + `prisma validate`, typecheck, tests and `next build`,
with dummy environment variables (nothing connects to a database). The separate `deploy.yml`
workflow triggers the Vercel deploy.

## Operations

- **Health check**: `GET /api/health` (no sign-in) pings the database with a 3-second timeout.
  It returns `200 {"status":"ok", ...}` or `503 {"status":"degraded", ...}`, plus the app
  version and the deployed commit (`VERCEL_GIT_COMMIT_SHA`). Point an uptime monitor at it.
  It never returns connection details or other config.
- **Request ids**: every response has an `x-request-id` header (an incoming one is kept if it
  looks valid). Quote it when reporting a problem to find the matching request in the Vercel logs.
- **Logs**: failed audit writes, health-check failures and config problems are logged with an
  `[audit]`, `[health]` or `[env]` prefix.
- **Database indexes**: pickups are indexed by date, and by building, driver and waste stream
  together with date (the dashboard filters); bins by location; invoices by date and building;
  tasks by due date and done/due date; the audit log by time, action and user.
- **Audit log growth**: rows are small, but a busy year adds up. To trim old rows:
  `DELETE FROM audit_log WHERE at < now() - interval '1 year';`
