-- Persist complete workouts while preserving existing per-exercise set sessions.
create table if not exists public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  program_name text not null,
  workout_date date not null default current_date,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  constraint workout_sessions_finish_after_start check (finished_at is null or finished_at >= started_at)
);
alter table public.workout_sessions enable row level security;
revoke all on table public.workout_sessions from public, anon;
grant select, insert, update, delete on table public.workout_sessions to authenticated;
create policy "Users can read their own workout sessions" on public.workout_sessions for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users can create their own workout sessions" on public.workout_sessions for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users can update their own workout sessions" on public.workout_sessions for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users can delete their own workout sessions" on public.workout_sessions for delete to authenticated using ((select auth.uid()) = user_id);
create unique index if not exists workout_sessions_one_active_per_user_idx on public.workout_sessions (user_id) where finished_at is null;
create index if not exists workout_sessions_owner_date_idx on public.workout_sessions (user_id, workout_date desc, started_at desc);
alter table public.workout_logs add column if not exists workout_session_id uuid references public.workout_sessions(id) on delete set null;
create index if not exists workout_logs_owner_workout_session_idx on public.workout_logs (user_id, workout_session_id, workout_date desc) where workout_session_id is not null;
