-- Subscriptions that keep themselves current from bank charges.
-- Run this in the Supabase SQL editor after 20261215_plaid.sql.
-- Safe to run more than once. Nothing existing is changed or deleted.

alter table public.subscriptions
  add column if not exists bank_name text,    -- how the bank names this charge
  add column if not exists last_charged date; -- newest bank charge matched to it

-- Moves past renewal dates forward and logs each charge, as before, except:
--   * on a card connected to a bank (Money on Automatic) nothing is logged,
--     because the bank brings in the real charge;
--   * each subscription is locked while it's handled, so two screens opening
--     at once can't log the same charge twice.
create or replace function public.catch_up_subscriptions()
returns integer
language plpgsql
security invoker
as $$
declare
  sub record;
  cursor_date date;
  method text;
  from_bank boolean;
  auto boolean;
  advanced integer := 0;
begin
  select coalesce(app_prefs ->> 'moneyMode' = 'auto', false) into auto
  from public.user_settings
  where user_id = auth.uid();

  for sub in
    select id, user_id, account_id, name, amount, billing_cycle,
           category, due_date, workspace
    from public.subscriptions
    where is_active
      and due_date is not null
      and due_date <= current_date
      and user_id = auth.uid()
    order by id
    for update
  loop
    -- Inherit the payment method from the account when we can.
    method := null;
    from_bank := false;
    select account_type, plaid_item_id is not null and coalesce(auto, false)
    into method, from_bank
    from public.accounts
    where id = sub.account_id;

    cursor_date := sub.due_date;

    while cursor_date <= current_date loop
      if not coalesce(from_bank, false) and not exists (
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

grant execute on function public.catch_up_subscriptions() to authenticated;

-- The old dashboard calls this name; keep both doing the same thing.
create or replace function public.advance_due_subscriptions()
returns integer
language sql
security invoker
as $$ select public.catch_up_subscriptions() $$;
