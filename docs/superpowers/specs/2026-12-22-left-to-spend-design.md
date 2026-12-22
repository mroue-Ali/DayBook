# Left to spend

2026-12-22

## Why

From January 1 Ali wants to know all his expenses, and how much extra he can spend given what he
earns. The app has his balance, his month and his plan, but nothing puts them together.

## What Ali decided

- He approved this design and that it comes first. Then Religious, a place for مذكرات, and a
  clean start on December 31. Work stays as it is.

## Approaches

| | For | Against |
|---|---|---|
| **What he has, minus what is still planned this month (picked)** | True even though his income changes every week. Nothing to set up. | Says nothing about next month |
| A budget per category | Shows where to cut | Needs a forecast of income, and upkeep |
| This month's income minus its expenses | Simple | Ignores money he already had, and payments still to come |

## How it works

- **Left to spend** = the balance of all personal accounts, minus the fixed payments, payments on
  loans he owes, and planned savings still due this month. Late ones count. It is the same list as
  this month in the Plan. Business money is never part of it.
- A card at the top of Today shows it, how it was reached, and the amount per day until the end of
  the month, counting today and rounded down. Below zero it says how much is missing instead.
- A loan he owes without a due date is in no plan. The card says how much of that isn't counted.
- Money owed to him, and freelance money not paid yet, don't count until they arrive.
- When a personal expense is added or edited, the dialog warns if it takes him below zero. It
  never stops him.

## For the builder

- Nothing new is stored and the backend doesn't change. The Plan's schedules are computed in the
  frontend, so its list moves out of `PlanPage` into `lib/plan.ts` and both use it.
- "Hide amounts" on Today covers the card too.

## Not in this version

Budgets per category, forecasts of income, and next month's payments.
