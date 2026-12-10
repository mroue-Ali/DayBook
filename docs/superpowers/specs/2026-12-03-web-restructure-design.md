# Restructure: from a couple's expense app to Ali's own web app

2026-12-03

## Why

The old app is an Expo mobile app talking straight to Supabase, and it only knows household
money. Ali wants one place for his money, his loans, his business's money and his TODOs
(work, personal life, religious life), with room to keep adding things. A real backend and
a web frontend on his own VPS give him that; a phone app on Supabase doesn't.

## What Ali decided

- Web frontend and backend, self-hosted on his VPS. No mobile app, no Supabase.
- Only he uses it: one login, no sharing.
- USD only.
- Start with an empty database. Nothing is imported from Supabase.
- The first version covers every area, kept basic.
- It gets linked to his business system later.

## Approaches

| | For | Against |
|---|---|---|
| **FastAPI serving a React build, with Postgres (picked)** | Same stack and patterns as webos, one container plus a database, one origin so no CORS, and an API the business system can call later | Two languages |
| Django with its admin | Admin screens for free | The admin isn't a good daily screen on a phone, so a frontend is needed anyway |
| Keep Supabase, replace only the app | Least work | Ali asked for a backend on the VPS, and the business link would need one |

## How it works

### Areas

Money is either **personal** or **business**. An account belongs to one of them, and every
entry takes its area from its account, so the two never mix in a total. Moving money between
them (paying yourself, putting money in) is a transfer: it changes both balances and is
neither income nor expense.

TODOs are **work**, **personal** or **religious**.

### Money

- Accounts have an opening balance. The balance shown is always computed from the entries,
  never stored.
- Entries are income, expense or transfer, with a category, a date and a note.
- Amounts are whole cents everywhere.
- An account can be archived only when it is empty. Deleting works only if it was never used.

### Loans

A loan is something I owe or something owed to me, with partial payments and an optional due
date. There are two kinds, because they count differently:

| Kind | Example | When it starts | When it is paid |
|---|---|---|---|
| **Cash loan** | I borrow $500 from a friend | Can move cash in or out of an account | Moves cash, but is **not** income or expense |
| **Unpaid bill** | A customer owes me $80 for an order | Moves nothing | **Is** income or expense, with a category |

Without this split, borrowing $500 and repaying it would show up as a $500 expense.

- What remains is computed from the payments. A loan is settled when nothing remains.
- A payment can't be more than what remains.
- Entries made by a loan can only be changed from the loan. Deleting a loan or a payment also
  removes its entries.

### TODOs

- Title, notes, area, optional due date, "important" flag, and repeat: daily, weekly, monthly
  or yearly.
- Finishing a repeating TODO records that day in its history and moves it to the next date
  after today. Missing three days of a daily TODO leaves one overdue item, not three.
- Repeats are counted from the original date, so "the 31st" doesn't become the 28th after
  February.
- Finishing can be undone.

### Today

The home screen: what is due today or overdue, cash in personal and business, this month's
income and expenses for each, what I owe and am owed, and loans due within a week.

### Sign-in

- One user, created on the first start from `APP_USERNAME` and `APP_PASSWORD`. There is no
  sign-up. The password can then be changed in Settings, and `python -m app.cli
  reset-password` recovers a lost one.
- Argon2 password hash, signed HttpOnly cookie that lasts 30 days from the last visit,
  guesses slowed down per address.
- Requests that change data must come from `APP_URL` exactly. Cookies alone don't protect
  against other `*.mroueali.com` projects, because browsers treat them as the same site.

### Running it

Shaped for webos: `compose.yaml` with `web` (FastAPI plus the built frontend) and `db`
(Postgres 17). Database migrations run when the app starts.

## Not in this version

In the order I'd do them:

1. ~~Bills and subscriptions that repeat.~~ Done, together with savings and freelance work:
   see `2026-12-07-everyday-money-design.md`.
2. Monthly reports by category.
3. The business-system link: an API key for that system, and an outside reference on each
   entry so the same sale is never recorded twice.
4. Reminders (phone notification, email or Telegram).
5. Religious extras beyond repeating TODOs, such as prayer times, Hijri dates or counting
   missed prayers. Needs Ali to say what he wants.
6. Database backups off the VPS.

## Old app

`mobile/` and `supabase/` stay as reference until Ali says to remove them.
