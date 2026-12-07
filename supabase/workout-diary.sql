-- Account-backed workout diary for SASHA ROMANOV × FORM
-- Each row is visible only to its owner through Supabase Row Level Security.
begin;

create table if not exists public.workout_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  program_name text not null,
  exercise text not null check (char_length(exercise) between 1 and 120),
  sets integer not null check (sets between 1 and 30),
  reps integer not null check (reps between 1 and 100),
  weight_kg numeric(7,2) check (weight_kg is null or weight_kg between 0 and 2000),
  workout_date date not null default current_date,
  notes text check (notes is null or char_length(notes) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists workout_logs_user_date_idx
  on public.workout_logs (user_id, workout_date desc, created_at desc);

alter table public.workout_logs enable row level security;

drop policy if exists "Users can read their own workout logs" on public.workout_logs;
create policy "Users can read their own workout logs"
  on public.workout_logs for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own workout logs" on public.workout_logs;
create policy "Users can insert their own workout logs"
  on public.workout_logs for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own workout logs" on public.workout_logs;
create policy "Users can delete their own workout logs"
  on public.workout_logs for delete
  to authenticated
  using (auth.uid() = user_id);

grant select, insert, delete on public.workout_logs to authenticated;

commit;
