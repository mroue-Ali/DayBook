# my-money

Ali's own web app for his money, loans, savings, freelance work, business money and TODOs.
One user, USD only, self-hosted on his VPS through webos. Decisions, rules and the order of
what comes next are in `docs/superpowers/specs/`: `2026-12-03-web-restructure-design.md`, then
`2026-12-07-everyday-money-design.md` (fixed payments, savings, freelance), then
`2026-12-17-religious-checklist-design.md` (habits), `2026-12-17-work-boards-design.md`,
`2026-12-22-left-to-spend-design.md`, `2026-12-22-religious-day-design.md`,
`2026-12-22-religious-tracking-design.md`, `2026-12-22-diary-design.md`,
`2026-12-24-habits-design.md` and `2026-12-30-plan-and-kept-money-design.md`.

## Layout
- `backend/app/`: FastAPI, sync SQLAlchemy 2, Alembic (`migrations/`, applied on start), uv.
  `models.py` tables, `schemas.py` bodies, `ledger.py` money rules shared by `routers/`,
  `security/` sign-in (same patterns as webos).
- `frontend/src/`: React, TypeScript, Vite, TanStack Query. `api/` client and queries,
  `pages/` one per nav item, `components/` dialogs and shared UI, `lib/` money, dates, labels.
- `compose.yaml` is production (webos). `compose.override.yaml` is local only.
- `mobile/`, `supabase/`: the old Expo app. Reference only; don't extend it.

## Commands
- Backend (in `backend/`): `uv run pytest` (needs Docker, starts its own Postgres),
  `uv run ruff check .`, `uv run ruff format .`, `uv run mypy`
- Frontend (in `frontend/`): `npm test`, `npm run lint`, `npm run build`
- Full stack: `run.bat`, then http://localhost:8090. Login is in `.env`.

## Rules
- **Money is whole cents**, as integers, in the database, the API and the frontend. Convert
  only on screen, with `formatMoney`/`parseMoney` in `frontend/src/lib/money.ts`. No floats.
- **Balances and what is left of a loan are computed, never stored.** `ledger.balances()` is
  the only place that sums entries.
- Personal and business never mix in a total. An entry's area is its account's area.
- Cash loans are never income or expense; unpaid bills are, when paid (`payment_kind` in
  `routers/loans.py`). Money put into a saving or taken back isn't either: it stays Ali's.
- Entries made by a loan, a saving or a freelance payment change only through it
  (`Transaction.owner`). A fixed payment (`Bill`) records an ordinary expense instead.
- Left to spend is the personal balance, minus what is kept, minus what the Plan has before the
  next expected income that isn't kept yet (`leftToSpend` in `frontend/src/lib/spend.ts`). It and
  the Plan read `planItems` in `frontend/src/lib/plan.ts`; never list the plan anywhere else.
- Kept money is declared, not computed: `kept` on a bill, a loan or a saving is what is put
  aside for its next one, personal only, never more than that one needs (`app/pots.py`). The
  money stays in the account. What to keep from a salary is computed in `lib/keep.ts`.
- An expected income (`Income`, `routers/incomes.py`) records an ordinary income entry when it is
  received, as a `Bill` records an expense. It is never counted before it arrives.
- Freelance time is whole seconds. A session keeps the price it was worked at, and cents are
  rounded once per project (`earned` in `routers/projects.py`). Pending is computed.
- Hijri dates come from `app/hijri.py` only; the frontend shows what the API sends. A moved date
  applies from its day on. A repeating fast never shows on the Eids or Ashura (`_can_fast`).
- Religious is habits (`routers/habits.py`), not tasks. Only today and yesterday can be ticked
  and older days never change: changing a habit that has some ends its row and starts a new one. What was
  missed is computed, and is never called late.
- Habits to gain or stop are `Aim` (`routers/aims.py`); "habit" in code means a religious act.
  At most three are in Now. Where one is and its counts are computed from `started_on`, `kept_on`
  and its marks, and only today and yesterday can be marked.
- Work is cards on boards (`routers/work.py`), not tasks. A card belongs to exactly one freelance
  project or work list, and every project is a board. `done_on` is set exactly while a card is
  in Done. `Task` is personal only.
- The diary (`routers/diary.py`) is one text per day, saved while writing (`lib/autosave.ts`). A
  save names the version it started from, so an older copy never overwrites a newer one.
- Days are `YYYY-MM-DD`. "Today" is `ctx.today()` in the backend (the `TIMEZONE` setting) and
  `today()` from `lib/dates.ts` in the frontend, never UTC.
- Every router except `auth` has `dependencies=[Depends(require_user)]`. New ones must too.
- Requests that change data are refused unless `Origin` is `APP_URL`. Keep the check: other
  `*.mroueali.com` projects count as the same site for cookies.
- Don't trust `X-Forwarded-For`: webos's nginx appends to it. Use `X-Real-IP`.
- The CSP allows no inline scripts or styles and nothing from other hosts, so bundle assets.
- Text that Ali types may be Arabic: show it with `dir="auto"`.
- A model change needs a migration (README); `test_migrations.py` fails without one.
- Never commit `.env` or `mobile/.env`.
