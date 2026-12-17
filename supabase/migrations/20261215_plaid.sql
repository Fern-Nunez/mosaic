-- Automatic money: connect banks and cards through Plaid.
-- Run this in the Supabase SQL editor before switching Money to Automatic.
-- Safe to run more than once. Nothing existing is changed or deleted.

-- Each user's own Plaid keys, like the OpenAI key. The secret is encrypted
-- server-side (AES-256-GCM) before it's stored.
alter table public.user_settings
  add column if not exists plaid_client_id text,
  add column if not exists plaid_secret text,
  add column if not exists plaid_env text;

-- One row per connected bank login.
create table if not exists public.plaid_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workspace text not null default 'personal',
  plaid_item_id text not null unique,
  access_token text not null,        -- encrypted
  institution_id text,
  institution_name text,
  import_since date not null,        -- ignore anything that happened before this
  sync_cursor text,                  -- where the last sync left off
  last_synced_at timestamptz,
  error_code text,                   -- e.g. ITEM_LOGIN_REQUIRED; null when healthy
  created_at timestamptz not null default now()
);

create index if not exists plaid_items_user_idx on public.plaid_items (user_id, workspace);

alter table public.plaid_items enable row level security;

drop policy if exists "Users manage their own bank connections" on public.plaid_items;
create policy "Users manage their own bank connections" on public.plaid_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

alter table public.accounts
  add column if not exists plaid_item_id uuid references public.plaid_items (id) on delete set null,
  add column if not exists plaid_account_id text,
  add column if not exists current_balance numeric(14,2); -- checking, savings, investing

create unique index if not exists accounts_plaid_account_idx
  on public.accounts (user_id, plaid_account_id);

alter table public.transactions
  add column if not exists plaid_transaction_id text,
  -- true = you logged it by hand and the bank's copy was matched to it.
  add column if not exists plaid_matched boolean not null default false;

create unique index if not exists transactions_plaid_transaction_idx
  on public.transactions (user_id, plaid_transaction_id);

-- Same subscription catch-up as before, except it doesn't log a charge the
-- bank already brought in (same amount, within 4 days). The due date still
-- moves forward.
create or replace function public.advance_due_subscriptions()
returns integer
language plpgsql
security invoker
as $$
declare
  sub record;
  cursor_date date;
  method text;
  advanced integer := 0;
begin
  for sub in
    select id, user_id, account_id, name, amount, billing_cycle,
           category, due_date, workspace
    from public.subscriptions
    where is_active
      and due_date is not null
      and due_date <= current_date
      and user_id = auth.uid()
  loop
    -- Inherit the payment method from the account when we can.
    select account_type into method
    from public.accounts
    where id = sub.account_id;

    cursor_date := sub.due_date;

    while cursor_date <= current_date loop
      if not exists (
        select 1 from public.transactions t
        where t.user_id = sub.user_id
          and t.workspace = sub.workspace
          and t.plaid_transaction_id is not null
          and t.transaction_type = 'expense'
          and t.amount = sub.amount
          and t.date between cursor_date - 4 and cursor_date + 4
      ) then
        insert into public.transactions (
          user_id, account_id, date, amount,
          transaction_type, category, payment_method, description, workspace
        )
        values (
          sub.user_id, sub.account_id, cursor_date, sub.amount,
          'expense', sub.category, method, sub.name, sub.workspace
        );
      end if;

      cursor_date := case sub.billing_cycle
        when 'weekly'    then cursor_date + interval '1 week'
        when 'monthly'   then cursor_date + interval '1 month'
        when 'quarterly' then cursor_date + interval '3 months'
        when 'yearly'    then cursor_date + interval '1 year'
      end;

      advanced := advanced + 1;
    end loop;

    update public.subscriptions
    set due_date = cursor_date
    where id = sub.id;
  end loop;

  return advanced;
end;
$$;
