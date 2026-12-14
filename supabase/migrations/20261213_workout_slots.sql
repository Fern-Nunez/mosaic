-- Training program slots. The program itself (which exercises each slot
-- holds) lives in code, lib/app/program.ts. This table only records which
-- slot was done or skipped on which day, so the logger knows what's next.
--
-- Run this in the Supabase SQL editor before using the slot logger.

create table if not exists public.workout_slot_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workspace text not null default 'personal',

  date date not null,
  -- Which program, so switching programs later starts the new one at slot 1.
  program text not null,
  -- 1-based position in the rotation.
  slot smallint not null check (slot >= 1),
  -- done = trained it (or took the rest slot); skipped = moved past it on purpose.
  status text not null default 'done' check (status in ('done', 'skipped')),

  created_at timestamptz not null default now()
);

create index if not exists workout_slot_logs_user_idx
  on public.workout_slot_logs (user_id, workspace, program, date desc, created_at desc);

alter table public.workout_slot_logs enable row level security;

drop policy if exists "Users manage their own slot logs" on public.workout_slot_logs;
create policy "Users manage their own slot logs" on public.workout_slot_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
