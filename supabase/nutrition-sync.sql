-- Account-scoped nutrition profile and meal history sync for SASHA ROMANOV × FORM
create table if not exists public.nutrition_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nutrition_data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(nutrition_data) = 'object')
    check (octet_length(nutrition_data::text) <= 1000000),
  updated_at timestamptz not null default now()
);

create or replace function public.set_nutrition_data_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists nutrition_data_set_updated_at on public.nutrition_data;
create trigger nutrition_data_set_updated_at
before update on public.nutrition_data
for each row execute function public.set_nutrition_data_updated_at();

alter table public.nutrition_data enable row level security;

drop policy if exists "Users can read own nutrition data" on public.nutrition_data;
create policy "Users can read own nutrition data"
on public.nutrition_data for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own nutrition data" on public.nutrition_data;
create policy "Users can insert own nutrition data"
on public.nutrition_data for insert to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own nutrition data" on public.nutrition_data;
create policy "Users can update own nutrition data"
on public.nutrition_data for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

revoke all on table public.nutrition_data from public, anon;
grant select, insert, update on table public.nutrition_data to authenticated;
revoke all on function public.set_nutrition_data_updated_at() from public, anon, authenticated;
