-- Draft only: shared workout-set deletion tombstones.
-- Do not apply to production until reviewed and explicitly approved.
--
-- A deleted Mini App set must not be recreated by a delayed retry using the
-- original client_set_id. Website deletes also pass through this trigger.

alter table public.sasha_up_miniapp_set_events
  add column if not exists deleted_at timestamptz;

create or replace function public.sasha_up_mark_deleted_miniapp_set()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  update public.sasha_up_miniapp_set_events
  set deleted_at = coalesce(deleted_at, now()),
      workout_log_id = null
  where workout_log_id = old.id;

  return old;
end;
$function$;

revoke all on function public.sasha_up_mark_deleted_miniapp_set() from public, anon, authenticated;

drop trigger if exists workout_logs_mark_miniapp_set_deleted on public.workout_logs;
create trigger workout_logs_mark_miniapp_set_deleted
before delete on public.workout_logs
for each row execute function public.sasha_up_mark_deleted_miniapp_set();

-- Extend the idempotent save RPC: a tombstoned client_set_id is permanently
-- consumed and can never recreate a deleted workout_logs row.
create or replace function public.sasha_up_miniapp_save_set(
  p_user_id uuid,
  p_client_set_id uuid,
  p_workout_session_id uuid,
  p_exercise text,
  p_set_number integer,
  p_reps integer,
  p_weight_kg numeric
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_log_id uuid;
  v_event_id uuid;
  v_event_session_id uuid;
  v_deleted_at timestamptz;
  v_session public.workout_sessions%rowtype;
  v_log public.workout_logs%rowtype;
begin
  if p_user_id is null or p_client_set_id is null or p_workout_session_id is null
     or p_exercise is null or length(trim(p_exercise)) not between 1 and 120
     or p_set_number is null or p_set_number not between 1 and 30
     or p_reps is null or p_reps not between 1 and 100
     or (p_weight_kg is not null and (p_weight_kg < 0 or p_weight_kg > 2000)) then
    raise exception 'Invalid set data';
  end if;

  select * into v_session
  from public.workout_sessions
  where id = p_workout_session_id and user_id = p_user_id and finished_at is null
  for update;
  if not found then raise exception 'Active workout session not found'; end if;

  insert into public.sasha_up_miniapp_set_events(user_id, client_set_id, workout_session_id)
  values (p_user_id, p_client_set_id, p_workout_session_id)
  on conflict (user_id, client_set_id) do nothing;

  select id, workout_log_id, workout_session_id, deleted_at
    into v_event_id, v_log_id, v_event_session_id, v_deleted_at
  from public.sasha_up_miniapp_set_events
  where user_id = p_user_id and client_set_id = p_client_set_id
  for update;

  if v_event_session_id <> p_workout_session_id then
    raise exception 'Client set id was already used for another workout session';
  end if;
  if v_deleted_at is not null then
    raise exception 'This workout set was deleted and cannot be restored by retry';
  end if;

  if v_log_id is not null then
    select * into v_log from public.workout_logs
    where id = v_log_id and user_id = p_user_id;
    if found then
      return jsonb_build_object('id', v_log.id, 'exercise', v_log.exercise,
        'set_number', v_log.set_number, 'reps', v_log.reps, 'weight_kg', v_log.weight_kg);
    end if;
  end if;

  insert into public.workout_logs(
    user_id, program_name, exercise, sets, reps, weight_kg,
    workout_date, session_id, set_number, workout_session_id
  ) values (
    p_user_id, v_session.program_name, trim(p_exercise), 1, p_reps, p_weight_kg,
    v_session.workout_date, p_client_set_id, p_set_number, p_workout_session_id
  ) returning * into v_log;

  update public.sasha_up_miniapp_set_events
  set workout_log_id = v_log.id
  where id = v_event_id;

  return jsonb_build_object('id', v_log.id, 'exercise', v_log.exercise,
    'set_number', v_log.set_number, 'reps', v_log.reps, 'weight_kg', v_log.weight_kg);
end;
$function$;

revoke all on function public.sasha_up_miniapp_save_set(uuid,uuid,uuid,text,integer,integer,numeric)
  from public, anon, authenticated;
grant execute on function public.sasha_up_miniapp_save_set(uuid,uuid,uuid,text,integer,integer,numeric)
  to service_role;
