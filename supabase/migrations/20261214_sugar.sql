-- Sugar tracking: grams of sugar on each logged meal, and a daily sugar
-- goal (a limit to stay under) alongside the other nutrition goals.

alter table public.nutrition
  add column if not exists sugar numeric;

alter table public.user_settings
  add column if not exists sugar_goal integer not null default 50;
