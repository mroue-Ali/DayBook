# One Plan, expected income, and kept money

2026-12-30

## Why

Before the new year Ali wants the app to manage his money, not only show it. Three things are in
the way:

- Plan and Payments are two pages, and his one question is "how much should I pay and save?".
- Payments shows a twelfth of each yearly payment, but only as a number. There is no way to say
  "I put this month's part aside", so that money still looks free to spend.
- He is paid every week and most payments are monthly. Nothing tells him how much of each salary
  to keep, because the app has no expected income.

## What Ali decided

- Plan and Payments become one page.
- Expected income works like expected payments: he chooses a pattern (he is usually paid at the
  end of each week, and it may vary), and when he is paid he says so.
- Money he keeps for a payment must stop counting as free for everyday life.
- A pot per payment (approach A below).

## Goals

- One page answers: what do I pay and put away, what comes in, how much of this salary do I keep.
- Left to spend is true between two salaries, not only over a month.

## Not goals

- Budgets per category.
- Business money: expected income and kept money are personal only in this version. The business
  side of Plan keeps its month list and its fixed payments.
- Moving kept money to a real separate account. It stays where it is; the app only stops counting it.

## What would make it fail

- Keeping takes more than one click on a payday.
- Kept money and Left to spend disagree anywhere.

## Approaches

| | For | Against |
|---|---|---|
| **A. A pot per payment (picked)** | Fixes itself: what is still missing is divided over the paydays left, so a short week is made up later and a yearly payment due soon asks for more. Shows what is covered. | More to build |
| B. One pot, the same amount every week | Simple | Doesn't know what is covered; short in January for yearly payments already close |
| C. A separate "Kept" account and transfers | Uses what exists | The app can't say how much to keep |

Ali picked A.

## How it works

### Expected income

- An expected income has a name, an amount, how often it comes (every week, month...), the next
  day, and optionally the account and the income category it usually goes to. Personal only.
  There can be more than one.
- **I got paid** records an ordinary income entry with the real amount and day (both can be
  changed in the dialog), then moves the expected income to its next date, one period at a time,
  exactly as paying a fixed payment does. **Skip** moves it on without recording anything.
- One that is past its day and not marked shows as "expected, was due ...". It is never counted
  as money he has.

### Pots

- Each fixed payment, each loan he owes with a plan, and each saving with a plan has a pot: how
  much is kept for its **next** one. A pot is a number Ali declares; it isn't derived from entries.
- The I got paid dialog lists what to keep from this salary and the total. Confirming records the
  income and adds each share to its pot, in one click. He can lower or raise the total before
  confirming; the amount he enters fills the pots soonest due first, each up to what it is missing.
  He can also set it to zero.
- **A share**: for each item, what is missing (its amount minus its pot) times this salary's
  expected amount, divided by all expected income from this payday up to the item's day,
  counting this payday. With one weekly salary that is simply "what is missing divided by the
  paydays left". Rounded up to a cent, never more than what is missing. An item due before this
  payday, or late, asks for all that is missing.
- A pot can be changed by hand from the item's row in the Plan ("Kept $50 of $200"): this is how
  he starts in January with money already aside, and how he takes kept money back.
- Paying a fixed payment empties its pot. A loan payment or a deposit into a saving lowers the
  pot by what was paid, not below zero. Skipping a fixed payment leaves its pot for the next one.

### Left to spend

- **Left to spend** = the balance of all personal accounts, minus everything kept, minus what is
  due before the next expected salary and isn't kept yet (late ones count).
- The amount per day runs until the day before the next expected salary, counting today. If the
  salary is due today or is late, it is one day.
- With no expected income set up, it stays as today: what is due this month, per day until the
  end of the month. Kept money is still subtracted, and an item counts only for what its pot
  doesn't cover.
- The card on Today shows balance, kept, due before the next salary, and the result. The warning
  in the entry dialog uses the same number.

### The Plan page

- Top, personal only: the next expected salary with **I got paid**, what to keep from it and
  what is free from it. Every other expected income is listed below it with its own buttons.
- The month strip and month list stay. Each month also shows the expected income and what is
  over after everything planned. Rows show their pot ("Kept $50 of $200").
  For this month, "expected" is only the income still to come, and "over" subtracts only what
  the pots don't cover yet, so a month that is fully kept never looks short.
- The side holds what Payments had: fixed payments grouped by how often, with add and edit, and
  "on average each month". Under it, expected income with add and edit.
- The "Spread yearly" view and the month-by-month bars go away: pots replace them.
- Payments leaves the navigation. `/payments` opens Plan.

## For the builder

- New table `incomes`, shaped like `bills` (name, amount, repeat, due_on, anchor_on, account_id,
  category_id with an income category, note). No area column: personal.
- New column `kept` (whole cents, default 0, never negative) on `bills`, `loans` and `savings`.
  A bill's pot is at most its amount. One migration.
- New router `incomes` with `require_user`: list, create, patch, delete, `received`, `skip`.
  `received` takes the amount, the day, the account, the `due_on` it answers (refused if it is no
  longer the next, like `pay_bill`), and a list of keeps `{bill_id | loan_id | saving_id, amount}`.
  It does everything in one transaction.
- One endpoint per kind to set a pot by hand, or `kept` in the existing patch bodies. Builder's
  choice.
- The pot goes to zero when a loan is settled or a saving's plan is removed. A loan's pot is at
  most what remains on it, and a bill's pot is lowered with its amount. Deleting a loan payment
  or a saving move doesn't put money back in a pot. Keeps on business items are refused.
- "Before the next salary" is strict: an item due on the payday itself isn't counted, since that
  salary pays its last share.
- The total to keep isn't capped at the salary received.
- Shares are computed in the frontend, next to the plan (`lib/keep.ts`), from `planItems`: the
  first item of each bill, loan and saving. `planItems` stays the only place that lists the plan,
  and `leftToSpend` in `lib/spend.ts` stays the only place that reaches Left to spend.
- "The next expected salary" is the earliest `due_on` among the incomes; a past one counts as today.
- The income entry is ordinary, as a fixed payment's expense is: it doesn't belong to the
  expected income and can be edited or deleted like any entry.
- Tests: shares (one salary, two salaries, an item due before the payday, a pot already full, a
  lowered total filling soonest first), Left to spend with and without an expected income, and
  the backend routes including the refused double "I got paid".
- CLAUDE.md gets the new rules: pots are declared, Left to spend's new definition, where shares
  are computed.

## My calls, not Ali's

- Keeping happens inside the I got paid dialog instead of a second "Kept" button.
- A lowered total fills the soonest due first.
- Loan payments and planned savings have pots too, not only fixed payments.
- Expected income is personal only.
- How this month's "over" is counted (above).
- The layout Ali saw as a mockup on 2026-12-30: salary block on top, month strip, month list
  with pots, fixed payments and expected income on the side.
- If a weekly salary is really a freelance project's payment, it should be recorded on the
  project, and the expected income skipped that week. Linking the two is not in this version.

## Changed after the review

- A loan without a due date has no pot: it is in no plan, so no row could show it.
- Kept in all is summed from the plan's rows, so it is never more than the rows show.
- While a salary is late, what is due today counts in Left to spend.
- A salary that was never marked counts once in this month's expected income, not once for
  every week missed.
- Ali asked to say for each one whether he kept it: the I got paid dialog has a tick per line
  instead of one total to change. What is left unticked is asked for again next time.
- Plan shows, at the top, what is in his accounts, what is kept, and what is really free.

## Not in this version

A history of what was kept when, business pots, and expected income counted ahead of its arrival.
