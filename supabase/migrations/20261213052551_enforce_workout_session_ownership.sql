begin;

drop policy if exists "Users can insert their own workout logs" on public.workout_logs;

create policy "Users can insert their own workout logs"
  on public.workout_logs
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      workout_session_id is null
      or exists (
        select 1
        from public.workout_sessions ws
        where ws.id = workout_logs.workout_session_id
          and ws.user_id = (select auth.uid())
      )
    )
  );

create index if not exists workout_logs_workout_session_id_idx
  on public.workout_logs (workout_session_id)
  where workout_session_id is not null;

commit;
