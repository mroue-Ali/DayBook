# Fixed payments, savings and freelance work

2026-12-07

## Why

Ali described his everyday money, and three parts of it had no place in the first version:

- Payments that come back on a fixed day, like $10 for the phone on the 6th of each month.
- Money he saves with another person: $30 a week now, sometimes more, sometimes on no schedule.
- Freelance work paid by the hour, where each project has its own price.

Two other parts already fit. His weekly work pay and contracts are not predictable, so they are
plain income entries on the day the money arrives. A loan with an end date is a loan with a due
date.

## What Ali decided

- The saving is his own money that the other person keeps for him. He can take it back.
- Freelance: a timer per project, shown by month and by day. Each project has its own price per
  hour. What the project owes him grows as the timer runs and goes down when he records that he
  got paid.

Everything else below is my call.

## Approaches

**Savings**

| | For | Against |
|---|---|---|
| **Its own table, with entries of a new kind (picked)** | Same shape as loans, which the code already has. Nothing else has to learn about it. | Two new entry kinds |
| A new type of account, filled by transfers | Reuses balances and transfers | Every account list, picker and total would need to leave it out, and the plan still needs its own table |
| A loan "owed to me" that can grow | No new tables | Ali said it is not a loan, and a loan has a fixed amount |

**Freelance time**

| | For | Against |
|---|---|---|
| **Sessions with a day and a length; a running one also has a start time (picked)** | The timer, typing hours by hand and fixing a forgotten timer are all the same row | A session that crosses midnight counts for the day it started |
| Start and end timestamps only | Exact times | Typing "2 hours on Monday" needs made-up times |

## How it works

### Fixed payments

- A fixed payment has a name, an amount, how often it repeats (week, month or year), its next
  date, and optionally the account and category it is usually paid from. It belongs to personal
  or business.
- **Pay** records an ordinary expense with the payment's name as its note, then moves the next
  date forward by one period. The amount, account and day can be changed while paying.
- **Skip** moves the next date forward without recording anything.
- The date moves one period at a time, so a payment missed in November is still shown as late
  in December. A missed payment is still owed, unlike a missed TODO.
- The expense it records is a normal entry: it can be edited or deleted in Money. To take back
  a payment made by mistake, delete the entry and set the date back.

### Savings

- A saving has a name and, optionally, a plan: an amount and how often (week, month, or no
  schedule).
- Putting money in is **not an expense** and taking it back is **not income**. The money leaves
  or returns to a personal account, and the saving has its own total, shown apart from the
  account balances.
- Any amount can be added at any time. Adding "the planned one" moves the plan's next date to
  the first one after today, so missed weeks do not pile up. An extra amount leaves the plan's
  date alone.
- No more can be taken back than is saved.
- Like loans, money can be added "outside my accounts" for what was already saved before the
  app, and the entries a saving makes change only through the saving.

### Freelance

- A project has a name and a price per hour.
- Time is kept in sessions. Starting the timer opens a session for today; stopping it closes it.
  Only one timer runs at a time: starting another project's timer stops the first. Time can
  also be typed in by hand, and any finished session can be corrected or removed.
- Each session keeps the price it was worked at. Changing a project's price applies to time
  recorded from then on.
- Earned is the sum of time times price, rounded to the cent once for the whole project.
  Pending is earned minus what was paid. It can go below zero when a client pays ahead.
- A payment is income on the day it is paid, in whichever account it lands in, with an optional
  category. Like loan payments, it changes only through the project.
- A finished project can be archived, which hides it and stops new time.

### Today

Today also shows fixed payments due within a week, planned savings that are due, the total
saved, what freelance projects owe, and the running timer.

## Where it lives

- Fixed payments and savings are on the Money page, beside the month's entries. Savings show
  under Personal only.
- Freelance is its own page.

## Not included

- Weekly work pay as something planned: Ali doesn't know a week ahead whether he works.
- Invoices or reports for freelance clients.
- Reminders outside the app.
