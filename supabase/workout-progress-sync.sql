-- SASHA ROMANOV × FORM — облачная синхронизация календаря и отметок тренировок
-- Выполни один раз в Supabase → SQL Editor.
begin;

create table if not exists public.workout_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  progress_data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint workout_progress_data_object check (jsonb_typeof(progress_data) = 'object'),
  constraint workout_progress_data_size check (octet_length(progress_data::text) <= 200000)
);

create or replace function public.set_workout_progress_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists workout_progress_set_updated_at on public.workout_progress;
create trigger workout_progress_set_updated_at
before update on public.workout_progress
for each row execute function public.set_workout_progress_updated_at();

alter table public.workout_progress enable row level security;

drop policy if exists "Users can read own workout progress" on public.workout_progress;
create policy "Users can read own workout progress"
on public.workout_progress for select to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can create own workout progress" on public.workout_progress;
create policy "Users can create own workout progress"
on public.workout_progress for insert to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Users can update own workout progress" on public.workout_progress;
create policy "Users can update own workout progress"
on public.workout_progress for update to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

revoke all on public.workout_progress from public, anon;
grant select, insert, update on public.workout_progress to authenticated;

revoke all on function public.set_workout_progress_updated_at() from public, anon, authenticated;

commit;
