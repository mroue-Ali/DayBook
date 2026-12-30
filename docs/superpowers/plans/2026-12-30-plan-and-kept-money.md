# One Plan, Expected Income and Kept Money Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One Plan page with expected income, a pot of kept money per payment, and a Left to spend that runs from salary to salary.

**Architecture:** The backend stores expected incomes (a table shaped like `bills`) and a declared `kept` amount on bills, loans and savings; "I got paid" records the income and fills pots in one request. The frontend keeps computing the plan: `planItems` carries each item's pot, `lib/keep.ts` computes the shares, `lib/spend.ts` computes Left to spend.

**Tech Stack:** FastAPI, SQLAlchemy 2, Alembic, pytest; React, TypeScript, TanStack Query, vitest.

**Spec:** `docs/superpowers/specs/2026-12-30-plan-and-kept-money-design.md`

## Global Constraints

- Money is whole cents, integers everywhere. No floats: shares use integer `Math.ceil(a * b / c)`.
- Expected income and pots are personal only. Keeps on business items are refused.
- `planItems` is the only place that lists the plan; `leftToSpend` the only place that reaches Left to spend.
- Every new router has `dependencies=[Depends(require_user)]`.
- Text Ali types is shown with `dir="auto"`. No inline styles (CSP).
- A model change needs a migration (`0015`); `test_migrations.py` must pass.

## Review Focus

- A double "I got paid" must record one income and fill pots once (409 on the second).
- A pot above what the item needs (bill amount lowered, loan nearly paid) is clamped, never negative.
- No expected income at all: Left to spend still works by the month, with pots subtracted.
- A salary that is late (its day has passed): the per-day amount is for one day, nothing divides by zero.
- Kept more than the balance (he spent kept money): Left to spend goes below zero and says how much is missing.

---

### Task 1: Backend pots and expected income

**Files:**
- Modify: `backend/app/models.py`, `backend/app/schemas.py`, `backend/app/routers/bills.py`, `loans.py`, `savings.py`, `backend/app/main.py`
- Create: `backend/app/pots.py`, `backend/app/routers/incomes.py`, `backend/app/migrations/versions/0015_incomes_and_kept.py`
- Test: `backend/tests/test_incomes.py`, `backend/tests/test_pots.py`

**Interfaces (produced):**
- `Income` model, table `incomes`: `id, name, amount (>0), repeat (<>'none'), due_on, anchor_on, account_id, category_id, note, created_at`.
- `kept: BigInteger NOT NULL DEFAULT 0, CHECK kept >= 0` on `bills`, `loans`, `savings`; `kept: int` in `BillOut`, `LoanOut`, `SavingOut`.
- `app/pots.py`: `bill_cap(bill) -> int` (amount; 0 for business), `loan_cap(loan, paid) -> int` (remaining; 0 unless personal and `i_owe`), `saving_cap(saving) -> int` (`plan_amount or 0`), `clamp(value, cap) -> int`.
- `PUT /api/bills/{id}/kept`, `/api/loans/{id}/kept`, `/api/savings/{id}/kept`, body `{"kept": int >= 0}`: sets the pot, clamped to the cap; 400 "Only personal money is kept" for a business item. Returns the row.
- `GET/POST /api/incomes`, `PATCH/DELETE /api/incomes/{id}`, `POST /api/incomes/{id}/skip` body `{due_on}`.
- `POST /api/incomes/{id}/received` body `{due_on, amount?, received_on?, account_id?, keeps: [{bill_id | loan_id | saving_id, amount}]}`: 409 "That one is already done" unless `due_on` is still the next; records an income `Transaction` (note = name, category if not archived, personal account required: 400 "Choose the account it goes to"), adds each keep to its pot (clamped), moves `due_on` on one period. A keep must name exactly one target (422), which must exist (404) and be personal (400).
- Pot changes elsewhere: paying a bill sets `kept = 0`; a loan payment and any deposit into a saving lower it by the amount, not below zero; patches re-clamp; removing a saving's plan zeroes it.

- [ ] **Step 1:** Write `test_incomes.py`: received records income and moves a weekly income 7 days; real amount/day/account override; double tap 409 with one entry; skip records nothing; needs an account; keeps fill a bill, a loan and a saving pot; keep on a business bill 400 and nothing recorded; keep clamped at the bill amount.
- [ ] **Step 2:** Write `test_pots.py`: set by hand and clamp; business refused; paying a bill empties; skipping keeps; loan payment lowers; deposit lowers; lowering a bill's amount clamps; removing a saving plan zeroes.
- [ ] **Step 3:** Run `uv run pytest tests/test_incomes.py tests/test_pots.py` — FAIL.
- [ ] **Step 4:** Implement models, migration `0015`, schemas, `pots.py`, routers; register `incomes` in `main.py`.
- [ ] **Step 5:** `uv run pytest`, `uv run ruff check .`, `uv run ruff format .`, `uv run mypy` — all pass. Commit.

### Task 2: Frontend rules: pots in the plan, shares, Left to spend

**Files:**
- Modify: `frontend/src/api/types.ts`, `frontend/src/lib/fixed.ts`, `lib/plan.ts`, `lib/spend.ts`, `api/queries.ts` and their tests
- Create: `frontend/src/lib/keep.ts`, `frontend/src/lib/keep.test.ts`

**Interfaces (produced):**
- `types.ts`: `Income = { id, name, amount, repeat: BillRepeat, due_on, account_id, category_id, note }`; `kept: number` on `Bill`, `Loan`, `Saving`.
- `fixed.ts`: `occurrences(r: Repeating, end: string): string[]` — every day it comes back from `due_on` up to and including `end`; `monthsAhead` uses it.
- `plan.ts`: `PlanItem.kept: number` — the pot when the item is its target's next one (`payable`, `loan` or `saving` set), else 0. `PLAN_MONTHS = 13`.
- `keep.ts`:
  - `type Share = { item: PlanItem; missing: number; amount: number; parts: number }`
  - `shares(data: PlanData, incomes: Income[], income: Income, now?): Share[]` — personal items that have a pot target and `missing > 0`, soonest first. `amount = min(missing, ceil(missing * income.amount / expected))` where `expected` sums every income occurrence with `income.due_on <= day <= item.day`; when that is 0 (item due before the payday), `amount = missing`. `parts` counts those occurrences.
  - `fill(shares: Share[], total: number): number[]` — soonest first up to each `amount`, then what is left of `total` soonest first up to each `missing`.
  - `keptTotal(data: PlanData): number` — personal bills, personal loans I owe, savings.
  - `nextPay(incomes: Income[], now?): string | null` — the earliest `due_on`, never before `now`.
- `spend.ts`: `leftToSpend(balance, data, incomes, now?)` returns `{ left, balance, kept, planned, days, perDay, undated, until: string | null }`. With incomes: `planned` = Σ `amount - kept` of items with `day < until`; `days` = days from `now` to `until`, at least 1. Without: this month's items, `daysLeftInMonth`. `left = balance - kept - planned`.
- `queries.ts`: `useIncomes()`; `useLeftToSpend` passes incomes.

- [ ] **Step 1:** Write `keep.test.ts`: one weekly salary of 25000, a 20000 bill due after 4 paydays → 5000, parts 4; pot already 15000 → 5000 over 1 payday left; item due before the payday → all missing; full pot → no share; two incomes weight by amount; `fill` lowered total goes soonest first, raised total tops up to missing; `nextPay` of a late income is `now`.
- [ ] **Step 2:** Extend `spend.test.ts`: with an income, only items before the payday count and pots are subtracted; without, the month rule minus pots; late salary → `days` 1; kept above balance → negative `left`. Extend `plan.test.ts`: `kept` is on the next item only.
- [ ] **Step 3:** `npm test` — FAIL. Implement. `npm test` — PASS. Commit.

### Task 3: The Plan page

**Files:**
- Create: `frontend/src/components/Incomes.tsx` (`IncomeDialog`, `ReceivedDialog`, `IncomeRows`, `NextSalary`), `frontend/src/components/Kept.tsx` (`KeptDialog`)
- Modify: `frontend/src/pages/PlanPage.tsx`, `components/LeftToSpend.tsx`, `components/Navigation.tsx`, `App.tsx`, the stylesheet
- Delete: `frontend/src/pages/PaymentsPage.tsx`

- [ ] **Step 1:** `NextSalary` (personal only): the next expected income, I got paid, Skip, the keep list ("last share" / "1 of N"), "Free from this salary". Other incomes listed below. `ReceivedDialog`: amount, day, account, the amount to keep (default Σ shares; `fill` decides the keeps sent).
- [ ] **Step 2:** `PlanPage`: `NextSalary` on top; month strip shows to pay, expected and over (this month: income still to come minus what pots don't cover); rows show "Kept $X of $Y" as a button opening `KeptDialog`; the side column gets "On average each month", the fixed payment groups with Add, and Expected income with Add.
- [ ] **Step 3:** `LeftToSpend`: title "until {day}" when there is a next salary; the line under it names balance, kept and what is due before the salary.
- [ ] **Step 4:** Remove Payments from the navigation; `/payments` redirects to `/plan`; delete `PaymentsPage.tsx`.
- [ ] **Step 5:** `npm test`, `npm run lint`, `npm run build` — pass. Commit.

### Task 4: Check in the running app, and the rules

- [ ] **Step 1:** `run.bat`; in the browser at http://localhost:8090: add a weekly income, a monthly and a yearly payment; I got paid with the default keep; check pots, Left to spend on Today, Pay empties a pot, change a pot by hand, the business side.
- [ ] **Step 2:** Add the new rules to `CLAUDE.md` and the spec to its list. Commit.
