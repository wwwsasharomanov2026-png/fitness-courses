-- Keep Mini App history and weekly volume compatible with both diary link columns.
-- New writes use workout_session_id; older set-by-set rows may only have session_id.

create or replace function public.sasha_up_miniapp_stats(p_user_id uuid)
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $body$
  select jsonb_build_object(
    'sessions', (
      select count(*)
      from public.workout_sessions
      where user_id = p_user_id and finished_at is not null
    ),
    'sets', (
      select coalesce(sum(coalesce(sets, 1)), 0)
      from public.workout_logs
      where user_id = p_user_id
    ),
    'week_sessions', (
      select count(*)
      from public.workout_sessions
      where user_id = p_user_id
        and finished_at is not null
        and finished_at >= now() - interval '7 days'
    ),
    'week_volume_kg', (
      select coalesce(round(sum(coalesce(l.weight_kg, 0) * l.reps * coalesce(l.sets, 1)), 1), 0)
      from public.workout_logs l
      join public.workout_sessions s
        on s.id = coalesce(l.workout_session_id, l.session_id)
       and s.user_id = l.user_id
      where l.user_id = p_user_id
        and s.finished_at is not null
        and s.finished_at >= now() - interval '7 days'
    )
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
    'duration_minutes', greatest(0, floor(extract(epoch from (s.finished_at - s.started_at)) / 60))::integer,
    'set_count', coalesce(x.set_count, 0),
    'volume_kg', coalesce(x.volume_kg, 0),
    'exercises', coalesce(x.exercises, '[]'::jsonb)
  ) order by s.started_at desc), '[]'::jsonb)
  from public.workout_sessions s
  left join lateral (
    select
      coalesce(sum(e.set_count), 0)::integer as set_count,
      coalesce(round(sum(e.volume_kg), 1), 0) as volume_kg,
      coalesce(jsonb_agg(jsonb_build_object(
        'exercise', e.exercise,
        'sets', e.set_count,
        'reps', e.reps_total,
        'best_weight_kg', e.best_weight_kg,
        'volume_kg', e.volume_kg
      ) order by e.exercise), '[]'::jsonb) as exercises
    from (
      select
        exercise,
        sum(coalesce(sets, 1))::integer as set_count,
        sum(reps * coalesce(sets, 1))::integer as reps_total,
        max(weight_kg) as best_weight_kg,
        round(sum(coalesce(weight_kg, 0) * reps * coalesce(sets, 1)), 1) as volume_kg
      from public.workout_logs
      where user_id = p_user_id
        and coalesce(workout_session_id, session_id) = s.id
      group by exercise
    ) e
  ) x on true
  where s.user_id = p_user_id
    and s.finished_at is not null;
$body$;

revoke all on function public.sasha_up_miniapp_stats(uuid) from public, anon, authenticated;
revoke all on function public.sasha_up_miniapp_history(uuid) from public, anon, authenticated;
grant execute on function public.sasha_up_miniapp_stats(uuid) to service_role;
grant execute on function public.sasha_up_miniapp_history(uuid) to service_role;
