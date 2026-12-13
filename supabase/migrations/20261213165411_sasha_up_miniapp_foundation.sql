-- Draft migration for SASHA UP Telegram Mini App.
-- Not applied to the live database.

-- Keep the selected program day attached to the existing diary session.
alter table public.workout_sessions
  add column if not exists program_slug text,
  add column if not exists program_week integer,
  add column if not exists program_day text;

-- Prevent two concurrent active sessions for the same account.
-- The live project already has this unique index; keep the same name to avoid a duplicate index.
create unique index if not exists workout_sessions_one_active_per_user_idx
  on public.workout_sessions(user_id)
  where finished_at is null;
create table if not exists public.sasha_up_miniapp_set_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_set_id uuid not null,
  workout_session_id uuid not null references public.workout_sessions(id) on delete cascade,
  workout_log_id uuid references public.workout_logs(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, client_set_id)
);
alter table public.sasha_up_miniapp_set_events enable row level security;

create table if not exists public.sasha_up_notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  training boolean not null default true,
  achievements boolean not null default true,
  habits boolean not null default true,
  messages boolean not null default true,
  quiet_hours_start time,
  quiet_hours_end time,
  timezone text not null default 'Europe/Madrid',
  updated_at timestamptz not null default now()
);
alter table public.sasha_up_notification_preferences enable row level security;

-- Access is intended only through the Telegram-validated server-side Edge Function.
-- No anon/authenticated table policies are created in this migration.


-- Idempotent per-set write. The browser may retry after a network timeout without
-- creating a duplicate row in the existing website diary.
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
as $$
declare
  v_log_id uuid;
  v_event_id uuid;
  v_event_session_id uuid;
  v_session public.workout_sessions%rowtype;
  v_log public.workout_logs%rowtype;
begin
  if p_exercise is null or length(trim(p_exercise)) not between 1 and 120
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

  select id, workout_log_id, workout_session_id into v_event_id, v_log_id, v_event_session_id
  from public.sasha_up_miniapp_set_events
  where user_id = p_user_id and client_set_id = p_client_set_id
  for update;

  if v_event_session_id <> p_workout_session_id then
    raise exception 'Client set id was already used for another workout session';
  end if;

  if v_log_id is not null then
    select * into v_log from public.workout_logs where id = v_log_id;
    return jsonb_build_object('id', v_log.id, 'exercise', v_log.exercise, 'set_number', v_log.set_number, 'reps', v_log.reps, 'weight_kg', v_log.weight_kg);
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

  return jsonb_build_object('id', v_log.id, 'exercise', v_log.exercise, 'set_number', v_log.set_number, 'reps', v_log.reps, 'weight_kg', v_log.weight_kg);
end;
$$;

create or replace function public.sasha_up_miniapp_stats(p_user_id uuid)
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $body$
  select jsonb_build_object(
    'sessions', (select count(*) from public.workout_sessions where user_id = p_user_id and finished_at is not null),
    'sets', (select coalesce(sum(coalesce(sets,1)),0) from public.workout_logs where user_id = p_user_id),
    'week_sessions', (select count(*) from public.workout_sessions where user_id = p_user_id and finished_at is not null and finished_at >= now() - interval '7 days'),
    'week_volume_kg', (select coalesce(round(sum(coalesce(l.weight_kg,0) * l.reps * coalesce(l.sets,1)),1),0) from public.workout_logs l join public.workout_sessions s on s.id=l.workout_session_id where l.user_id=p_user_id and s.finished_at >= now() - interval '7 days')
  );
$body$;

create or replace function public.sasha_up_miniapp_history(p_user_id uuid)
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $body$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id,
    'program_name', s.program_name,
    'workout_date', s.workout_date,
    'started_at', s.started_at,
    'finished_at', s.finished_at,
    'duration_minutes', greatest(0, floor(extract(epoch from (s.finished_at-s.started_at))/60))::integer,
    'set_count', coalesce(x.set_count, 0),
    'volume_kg', coalesce(x.volume_kg,0),
    'exercises', coalesce(x.exercises,'[]'::jsonb)
  ) order by s.started_at desc), '[]'::jsonb)
  from public.workout_sessions s
  left join lateral (
    select coalesce(sum(e.set_count),0)::integer as set_count,
      coalesce(round(sum(e.volume_kg),1),0) as volume_kg,
      coalesce(jsonb_agg(jsonb_build_object(
        'exercise', e.exercise, 'sets', e.set_count, 'reps', e.reps_total,
        'best_weight_kg', e.best_weight_kg, 'volume_kg', e.volume_kg
      ) order by e.exercise),'[]'::jsonb) as exercises
    from (
      select exercise, sum(coalesce(sets,1))::integer as set_count,
        sum(reps*coalesce(sets,1))::integer as reps_total,
        max(weight_kg) as best_weight_kg,
        round(sum(coalesce(weight_kg,0)*reps*coalesce(sets,1)),1) as volume_kg
      from public.workout_logs
      where workout_session_id=s.id and user_id=p_user_id
      group by exercise
    ) e
  ) x on true
  where s.user_id = p_user_id and s.finished_at is not null;
$body$;

revoke all on function public.sasha_up_miniapp_save_set(uuid,uuid,uuid,text,integer,integer,numeric) from public, anon, authenticated;
revoke all on function public.sasha_up_miniapp_stats(uuid) from public, anon, authenticated;
revoke all on function public.sasha_up_miniapp_history(uuid) from public, anon, authenticated;
grant execute on function public.sasha_up_miniapp_save_set(uuid,uuid,uuid,text,integer,integer,numeric) to service_role;
grant execute on function public.sasha_up_miniapp_stats(uuid) to service_role;
grant execute on function public.sasha_up_miniapp_history(uuid) to service_role;
