# my money

One place for my money, loans, savings, freelance work, business money and TODOs. A web app
for one person, hosted on my own server.

- **Today:** what's due, what to pay, cash in personal and business, this month's totals, loans
  due soon, and the freelance timer when it runs.
- **Money:** personal and business kept apart, each with its own accounts, categories, income,
  expenses and transfers. Also here:
  - **Fixed payments** that come back on the same day, like the phone every month.
  - **Savings:** my money that someone else keeps, with an optional weekly or monthly plan.
- **Loans:** what I owe and what I'm owed, with partial payments. Cash loans and unpaid bills
  count differently (see below).
- **Freelance:** a timer per project at its own price per hour. What a project owes me grows
  with the time and goes down when I'm paid.
- **Work:** boards with To do, Doing and Done, one for each freelance project or separate list.
- **Personal:** tasks with dates and repeats.
- **Religious:** a daily checklist of habits, every day, on chosen weekdays or on one date. Only
  today can be ticked; a calendar shows past and coming days.

What's decided and what comes next:
[first design](docs/superpowers/specs/2026-12-03-web-restructure-design.md), then
[fixed payments, savings and freelance](docs/superpowers/specs/2026-12-07-everyday-money-design.md),
then [the religious checklist](docs/superpowers/specs/2026-12-17-religious-checklist-design.md)
and [the work boards](docs/superpowers/specs/2026-12-17-work-boards-design.md).

```
backend/    FastAPI, SQLAlchemy, Alembic, Postgres. Also serves the built frontend.
frontend/   React, TypeScript, Vite
mobile/     the old Expo app (reference only), with supabase/ as its database
```

## Run it locally

Needs Docker Desktop. Copy `.env.example` to `.env`, set `APP_URL=http://localhost:8090` and
fill in every `change-me`. Then:

```
run.bat            build, start and open http://localhost:8090
run.bat logs       follow the logs
run.bat password   set a new password for the login
run.bat stop       stop (the data is kept)
```

The first start creates the login from `APP_USERNAME` and `APP_PASSWORD`. After that those two
are ignored; change the password in Settings.

### Working on the code

Saving a file in `backend/app` restarts the API. For instant frontend changes, also run
`npm install && npm run dev` in `frontend/` and open http://localhost:5173.

| | In `backend/` | In `frontend/` |
|---|---|---|
| Tests | `uv run pytest` (starts its own Postgres in Docker) | `npm test` |
| Lint and types | `uv run ruff check . && uv run mypy` | `npm run lint && npm run build` |

To change the database, edit `backend/app/models.py`, then write a migration. The app applies
new migrations every time it starts, so stop it first, or the file runs before you have read it.
A test fails if the models and the migrations don't match.

```
docker compose stop web
docker compose run --rm -v ./backend:/src -w /src web alembic revision --autogenerate -m "what changed"
```

Read the new file in `backend/app/migrations/versions/`, then start again with `run.bat`.

## Deploy

With webos's "New site" wizard:

| Step | Value |
|---|---|
| Compose file | `compose.yaml` |
| Web service and port | `web`, `8000` |
| Volumes | keep `pgdata` |
| Environment | fill in `.env.example`; `APP_URL` must be the exact `https://` address |

## How money is counted

| | Balance | Income or expense |
|---|---|---|
| Income, expense | changes | yes |
| Transfer, also between personal and business | moves | no |
| Cash loan (money borrowed or lent) and its payments | changes, if an account is chosen | no |
| Unpaid bill (something bought or sold on credit) | changes when paid | yes, when paid |

A payment recorded without an account changes only the loan.
