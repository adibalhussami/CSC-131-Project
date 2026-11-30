# Dumpster Dashboard (CSC 131)

Campus waste-collection dashboard for Sacramento State. Drivers sign in on their phones, scan the
QR code on a bin and log its condition. Staff see fullness, contamination, overflow and cost across
campus, follow up on problems with tasks, and plan pickup routes on a 3D campus map.

Built with Next.js 15, TypeScript and Prisma on PostgreSQL. Hosted on **Vercel** with a **Neon**
database. Every push to `main` deploys automatically.

**Full documentation, setup and deploy steps: [dumpster-dashboard/README.md](dumpster-dashboard/README.md)**

## Features

| Area | What it does |
|---|---|
| **Pickup logging** | Drivers scan a bin's QR code, answer a short survey and can attach overflow photos. |
| **Dashboard** | Scorecards, trends, problem buildings and a needs-attention list, with filters. |
| **Automatic tasks** | Pickups create follow-up tasks on their own: missed pickups, overflow, maintenance, contamination, and problems mentioned in driver comments. |
| **Tasks and calendar** | Priorities, due dates and assignees; a month view of pickups, tasks and invoices. |
| **Campus map** | 3D map colored by bin status, with shortest walking routes between stops. |
| **Pickup records** | Search, filter, sort, CSV import/export and a detail page per pickup. |
| **Cost and invoices** | Scheduled vs. actual cost by building, building compare, and hauler invoices. |
| **Admin Panel** | Buildings, bins and QR codes, staff accounts, driver accounts and PINs, cost rates, data reset and audit log. |
| **Settings** | Themes, text size, start page, recovery email and password change. |
| **Password recovery** | Staff reset a forgotten password by email; drivers get a new PIN from an admin. |
| **API** | JSON endpoints under `/api/v1` and a health check at `/api/health`. |

## Accounts

| Role | Signs in with | Uses |
|---|---|---|
| Driver | Username + 6-digit PIN | Pickup form and campus map |
| Employee | Username or email + password | Everything except the Admin Panel |
| Admin | Username or email + password | Everything, including the Admin Panel (staff, drivers, buildings, bins) |

## Repository layout

```
dumpster-dashboard/   the web app (code, database schema and migrations, tests)
.github/workflows/    CI checks and the Vercel deploy trigger
*.docx, *.xlsx        project documents and source data
```

## Quick start

```bash
cd dumpster-dashboard
cp .env.example .env        # fill in the database URL and logins
npm install
npx prisma migrate deploy
npm run seed
npm run dev                 # http://localhost:3000
```

See [Run it on your computer](dumpster-dashboard/README.md#run-it-on-your-computer) for details.
