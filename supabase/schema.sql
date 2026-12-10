-- my-money :: database schema
-- Paste this whole file into the Supabase SQL Editor and run it once.
--
-- Money is stored as BIGINT in minor units (cents). 12.50 -> 1250.
-- Never use floats for money.

-- ---------------------------------------------------------------
-- 1. Households  (you + your wife share one)
-- ---------------------------------------------------------------

create table if not exists households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  invite_code text not null unique default upper(substr(md5(random()::text), 1, 6)),
  created_at  timestamptz not null default now()
);

create table if not exists household_members (
  household_id uuid not null references households (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  display_name text,
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id)
);

-- Membership check used by every RLS policy below.
-- SECURITY DEFINER so it bypasses RLS on household_members and cannot recurse.
create or replace function is_member(hid uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from household_members
    where household_id = hid and user_id = auth.uid()
  );
$$;

-- ---------------------------------------------------------------
-- 2. Accounts  ("actual having" = sum of these balances)
-- ---------------------------------------------------------------

create table if not exists accounts (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references households (id) on delete cascade,
  name            text not null,
  type            text not null default 'cash'
                    check (type in ('cash', 'bank', 'wallet', 'card', 'other')),
  opening_balance bigint not null default 0,
  archived        boolean not null default false,
  created_at      timestamptz not null default now()
);

create index if not exists accounts_household_idx on accounts (household_id);

-- ---------------------------------------------------------------
-- 3. Categories
-- ---------------------------------------------------------------

create table if not exists categories (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  name         text not null,
  kind         text not null check (kind in ('income', 'expense')),
  icon         text,
  archived     boolean not null default false,
  created_at   timestamptz not null default now(),
  unique (household_id, name, kind)
);

create index if not exists categories_household_idx on categories (household_id);

-- ---------------------------------------------------------------
-- 4. Transactions
-- ---------------------------------------------------------------

create table if not exists transactions (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null references households (id) on delete cascade,
  account_id          uuid not null references accounts (id) on delete restrict,
  category_id         uuid references categories (id) on delete set null,
  kind                text not null check (kind in ('income', 'expense', 'transfer')),
  amount              bigint not null check (amount > 0),
  occurred_on         date not null default current_date,
  note                text,
  -- destination account, transfers only
  transfer_account_id uuid references accounts (id) on delete restrict,
  created_by          uuid not null default auth.uid() references auth.users (id),
  created_at          timestamptz not null default now(),

  constraint transfer_needs_destination check (
    (kind = 'transfer' and transfer_account_id is not null
                       and transfer_account_id <> account_id)
    or
    (kind <> 'transfer' and transfer_account_id is null)
  )
);

create index if not exists transactions_household_date_idx
  on transactions (household_id, occurred_on desc);
create index if not exists transactions_account_idx on transactions (account_id);

-- ---------------------------------------------------------------
-- 5. Debts  (due to pay / due to get)
-- ---------------------------------------------------------------

create table if not exists debts (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  direction    text not null check (direction in ('i_owe', 'owed_to_me')),
  counterparty text not null,
  amount       bigint not null check (amount > 0),
  due_date     date,
  note         text,
  settled_at   timestamptz,
  created_by   uuid not null default auth.uid() references auth.users (id),
  created_at   timestamptz not null default now()
);

create index if not exists debts_household_idx on debts (household_id, direction);

-- Partial repayments, so a debt can be paid down over time.
create table if not exists debt_payments (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references households (id) on delete cascade,
  debt_id        uuid not null references debts (id) on delete cascade,
  amount         bigint not null check (amount > 0),
  paid_on        date not null default current_date,
  -- set when the repayment actually moved money in/out of an account
  transaction_id uuid references transactions (id) on delete set null,
  created_at     timestamptz not null default now()
);

create index if not exists debt_payments_debt_idx on debt_payments (debt_id);

-- ---------------------------------------------------------------
-- 6. Recurring payments  (bills and subscriptions: 4G, VPS, a yearly domain)
-- ---------------------------------------------------------------

create table if not exists recurring_payments (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  name         text not null,
  amount       bigint not null check (amount > 0),
  frequency    text not null check (frequency in ('weekly', 'monthly', 'yearly')),
  next_due     date not null,
  -- The date the schedule hangs off. Rolling forward from here rather than
  -- from next_due keeps "the 31st" from drifting to the 28th after February.
  anchor_date  date not null,
  -- defaults for the expense recorded when it is paid
  account_id   uuid references accounts (id) on delete set null,
  category_id  uuid references categories (id) on delete set null,
  note         text,
  created_by   uuid not null default auth.uid() references auth.users (id),
  created_at   timestamptz not null default now()
);

create index if not exists recurring_payments_household_idx
  on recurring_payments (household_id, next_due);

-- ---------------------------------------------------------------
-- 7. Views  (security_invoker = the caller's RLS applies)
-- ---------------------------------------------------------------

-- Live balance per account.
--
-- Money out and transfers in are summed in separate subqueries on purpose.
-- Joining transactions twice and grouping once pairs every row of one join
-- with every row of the other, so an account with several top-ups and
-- several expenses had both totals multiplied.
create or replace view account_balances
with (security_invoker = on) as
select
  a.id,
  a.household_id,
  a.name,
  a.type,
  a.archived,
  a.opening_balance
    -- its own transactions: income in, expenses and outgoing transfers out
    + coalesce((select sum(case when t.kind = 'income' then t.amount else -t.amount end)
                from transactions t
                where t.account_id = a.id), 0)
    -- transfers arriving from another account
    + coalesce((select sum(t.amount)
                from transactions t
                where t.transfer_account_id = a.id and t.kind = 'transfer'), 0)
    as balance
from accounts a;

-- Outstanding amount per debt.
create or replace view debt_balances
with (security_invoker = on) as
select
  d.*,
  coalesce(sum(p.amount), 0)             as paid,
  d.amount - coalesce(sum(p.amount), 0)  as remaining
from debts d
left join debt_payments p on p.debt_id = d.id
group by d.id;

-- One-row summary: what you actually have, what you owe, what you're owed.
create or replace view household_summary
with (security_invoker = on) as
select
  h.id as household_id,
  coalesce((select sum(balance) from account_balances b
            where b.household_id = h.id and not b.archived), 0) as net_cash,
  coalesce((select sum(remaining) from debt_balances d
            where d.household_id = h.id and d.direction = 'i_owe'
              and d.settled_at is null), 0) as total_i_owe,
  coalesce((select sum(remaining) from debt_balances d
            where d.household_id = h.id and d.direction = 'owed_to_me'
              and d.settled_at is null), 0) as total_owed_to_me
from households h;

-- ---------------------------------------------------------------
-- 8. Row Level Security
--    The app ships a public anon key, so THIS is the real lock.
-- ---------------------------------------------------------------

alter table households        enable row level security;
alter table household_members enable row level security;
alter table accounts          enable row level security;
alter table categories        enable row level security;
alter table transactions      enable row level security;
alter table debts             enable row level security;
alter table debt_payments     enable row level security;
alter table recurring_payments enable row level security;

-- Households: members can read and rename theirs.
drop policy if exists households_select on households;
create policy households_select on households
  for select using (is_member(id));

drop policy if exists households_update on households;
create policy households_update on households
  for update using (is_member(id));

-- Members: you can see who else is in your household, and leave it.
drop policy if exists members_select on household_members;
create policy members_select on household_members
  for select using (is_member(household_id));

drop policy if exists members_delete on household_members;
create policy members_delete on household_members
  for delete using (user_id = auth.uid());

-- Everything else: full access if you belong to the household.
do $$
declare t text;
begin
  foreach t in array array['accounts', 'categories', 'transactions', 'debts', 'debt_payments',
                           'recurring_payments']
  loop
    execute format('drop policy if exists %I_all on %I', t, t);
    execute format(
      'create policy %I_all on %I for all
         using (is_member(household_id))
         with check (is_member(household_id))', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------
-- 9. RPCs  (households are created/joined through these, not INSERT,
--            so a user can never add themselves to someone else's)
-- ---------------------------------------------------------------

create or replace function create_household(household_name text, member_name text default null)
returns households
language plpgsql
security definer
set search_path = public
as $$
declare h households;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  insert into households (name) values (household_name) returning * into h;

  insert into household_members (household_id, user_id, display_name)
  values (h.id, auth.uid(), member_name);

  -- starter data so the app isn't empty on first run
  insert into accounts (household_id, name, type) values (h.id, 'Cash', 'cash');

  insert into categories (household_id, name, kind) values
    (h.id, 'Salary',        'income'),
    (h.id, 'Other income',  'income'),
    (h.id, 'Groceries',     'expense'),
    (h.id, 'Rent',          'expense'),
    (h.id, 'Utilities',     'expense'),
    (h.id, 'Transport',     'expense'),
    (h.id, 'Eating out',    'expense'),
    (h.id, 'Health',        'expense'),
    (h.id, 'Other',         'expense');

  return h;
end $$;

create or replace function join_household(code text, member_name text default null)
returns households
language plpgsql
security definer
set search_path = public
as $$
declare h households;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select * into h from households where invite_code = upper(trim(code));

  if h.id is null then
    raise exception 'invalid invite code';
  end if;

  insert into household_members (household_id, user_id, display_name)
  values (h.id, auth.uid(), member_name)
  on conflict do nothing;

  return h;
end $$;

-- Settle a debt in one step: record the payment and, if an account is
-- given, move the real money too.
create or replace function settle_debt(
  p_debt_id    uuid,
  p_amount     bigint,
  p_account_id uuid default null,
  p_paid_on    date default current_date
)
returns debt_payments
language plpgsql
security definer
set search_path = public
as $$
declare
  d   debts;
  tx  transactions;
  pay debt_payments;
begin
  select * into d from debts where id = p_debt_id;

  if d.id is null or not is_member(d.household_id) then
    raise exception 'debt not found';
  end if;

  if p_account_id is not null then
    insert into transactions (household_id, account_id, kind, amount, occurred_on, note)
    values (
      d.household_id,
      p_account_id,
      case when d.direction = 'i_owe' then 'expense' else 'income' end,
      p_amount,
      p_paid_on,
      case when d.direction = 'i_owe' then 'Paid ' else 'Received from ' end || d.counterparty
    )
    returning * into tx;
  end if;

  insert into debt_payments (household_id, debt_id, amount, paid_on, transaction_id)
  values (d.household_id, p_debt_id, p_amount, p_paid_on, tx.id)
  returning * into pay;

  -- close the debt once it is fully covered
  update debts set settled_at = now()
  where id = p_debt_id
    and settled_at is null
    and (select coalesce(sum(amount), 0) from debt_payments where debt_id = p_debt_id) >= amount;

  return pay;
end $$;

-- The due date after `p_due`, one period on. Months and years are counted
-- from the anchor and added in one step, because Postgres clamps a month add
-- to the last day: Jan 31 -> Feb 28 is right, but Feb 28 -> Mar 28 is not.
-- Mirrored for display by nextDue() in mobile/src/lib/money.ts.
create or replace function next_recurring_due(p_frequency text, p_anchor date, p_due date)
returns date
language sql
immutable
set search_path = public
as $$
  select case p_frequency
    when 'weekly' then p_due + 7
    when 'monthly' then (p_anchor + make_interval(months =>
      ((extract(year from p_due) - extract(year from p_anchor)) * 12
        + extract(month from p_due) - extract(month from p_anchor))::int + 1))::date
    when 'yearly' then (p_anchor + make_interval(years =>
      (extract(year from p_due) - extract(year from p_anchor))::int + 1))::date
  end
$$;

-- Pay one occurrence of a recurring payment: record the expense if an account
-- is given, then roll next_due forward one period.
--
-- p_due is the occurrence being paid. If both of you tap Pay on the same bill,
-- the second call finds next_due has already moved and fails instead of
-- paying it twice. Runs as the caller, so RLS still applies throughout.
create or replace function pay_recurring(
  p_recurring_id uuid,
  p_due          date,
  p_amount       bigint,
  p_account_id   uuid default null,
  p_paid_on      date default current_date
)
returns recurring_payments
language plpgsql
set search_path = public
as $$
declare
  r recurring_payments;
begin
  select * into r from recurring_payments where id = p_recurring_id for update;

  if r.id is null then
    raise exception 'recurring payment not found';
  end if;

  if r.next_due <> p_due then
    raise exception 'This one was already marked paid. Go back and refresh.';
  end if;

  if p_account_id is not null then
    if not exists (select 1 from accounts
                   where id = p_account_id and household_id = r.household_id) then
      raise exception 'account not found';
    end if;

    insert into transactions (household_id, account_id, category_id, kind, amount, occurred_on, note)
    values (r.household_id, p_account_id, r.category_id, 'expense', p_amount, p_paid_on, r.name);
  end if;

  update recurring_payments
     set next_due = next_recurring_due(frequency, anchor_date, next_due)
   where id = r.id
  returning * into r;

  return r;
end $$;

-- ---------------------------------------------------------------
-- 10. Tell the API about any new tables/functions right away, instead of
--     failing with "could not find the table ... in the schema cache".
-- ---------------------------------------------------------------

notify pgrst, 'reload schema';
