-- Preserve legacy aggregate workout rows while enabling set-by-set session history.
alter table public.workout_logs
  add column if not exists session_id uuid,
  add column if not exists set_number smallint;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.workout_logs'::regclass
      and conname = 'workout_logs_set_number_check'
  ) then
    alter table public.workout_logs
      add constraint workout_logs_set_number_check
      check (set_number is null or set_number between 1 and 30);
  end if;
end
$$;

create index if not exists workout_logs_owner_session_set_idx
  on public.workout_logs (user_id, session_id, set_number)
  where session_id is not null;
