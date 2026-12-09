-- Improve owner-filtered RLS evaluation and common order lookups.
-- These changes preserve the existing ownership and paid-access predicates.

begin;

drop policy if exists "Users can delete their own workout logs" on public.workout_logs;
create policy "Users can delete their own workout logs"
  on public.workout_logs for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own workout logs" on public.workout_logs;
create policy "Users can insert their own workout logs"
  on public.workout_logs for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can read their own workout logs" on public.workout_logs;
create policy "Users can read their own workout logs"
  on public.workout_logs for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create own workout progress" on public.workout_progress;
create policy "Users can create own workout progress"
  on public.workout_progress for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can read own workout progress" on public.workout_progress;
create policy "Users can read own workout progress"
  on public.workout_progress for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can update own workout progress" on public.workout_progress;
create policy "Users can update own workout progress"
  on public.workout_progress for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create index if not exists orders_user_program_status_idx
  on public.orders (user_id, program_id, status);
create index if not exists orders_user_created_idx
  on public.orders (user_id, created_at desc);
create index if not exists orders_program_id_idx
  on public.orders (program_id);
create index if not exists orders_confirmed_by_idx
  on public.orders (confirmed_by);

commit;
