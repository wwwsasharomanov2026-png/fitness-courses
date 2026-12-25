-- Keep Mini App history bounded and include legacy website diary entries.
-- This migration only changes the RPC definition and adds supporting indexes.
create index if not exists workout_sessions_history_user_started_idx
  on public.workout_sessions(user_id, started_at desc)
  where finished_at is not null;

create index if not exists workout_logs_legacy_history_user_date_idx
  on public.workout_logs(user_id, workout_date desc, created_at desc)
  where workout_session_id is null;

create or replace function public.sasha_up_miniapp_history(p_user_id uuid)
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $body$
  with session_items as (
    select
      s.started_at,
      jsonb_build_object(
        'id', s.id,
        'program_name', s.program_name,
        'workout_date', s.workout_date,
        'started_at', s.started_at,
        'finished_at', s.finished_at,
        'duration_minutes', greatest(0, floor(extract(epoch from (s.finished_at-s.started_at))/60))::integer,
        'set_count', coalesce(x.set_count, 0),
        'volume_kg', coalesce(x.volume_kg,0),
        'exercises', coalesce(x.exercises,'[]'::jsonb)
      ) as item
    from (
      select id, program_name, workout_date, started_at, finished_at
      from public.workout_sessions
      where user_id = p_user_id and finished_at is not null
      order by started_at desc
      limit 50
    ) s
    left join lateral (
      select
        coalesce(sum(e.set_count),0)::integer as set_count,
        coalesce(round(sum(e.volume_kg),1),0) as volume_kg,
        coalesce(jsonb_agg(jsonb_build_object(
          'exercise', e.exercise,
          'sets', e.set_count,
          'reps', e.reps_total,
          'best_weight_kg', e.best_weight_kg,
          'volume_kg', e.volume_kg
        ) order by e.exercise),'[]'::jsonb) as exercises
      from (
        select
          exercise,
          sum(coalesce(sets,1))::integer as set_count,
          sum(coalesce(reps,0)*coalesce(sets,1))::integer as reps_total,
          max(weight_kg) as best_weight_kg,
          round(sum(coalesce(weight_kg,0)*coalesce(reps,0)*coalesce(sets,1)),1) as volume_kg
        from public.workout_logs
        where workout_session_id = s.id and user_id = p_user_id
        group by exercise
      ) e
    ) x on true
  ),
  legacy_groups as (
    select
      coalesce(l.session_id::text, l.id::text) as legacy_group_id,
      l.program_name,
      l.workout_date,
      min(l.created_at) as started_at,
      max(l.created_at) as finished_at
    from public.workout_logs l
    where l.user_id = p_user_id and l.workout_session_id is null
    group by coalesce(l.session_id::text, l.id::text), l.program_name, l.workout_date
  ),
  legacy_items as (
    select
      g.started_at,
      jsonb_build_object(
        'id', 'legacy:' || g.legacy_group_id,
        'program_name', coalesce(g.program_name, 'Старая запись'),
        'workout_date', g.workout_date,
        'started_at', g.started_at,
        'finished_at', g.finished_at,
        'duration_minutes', 0,
        'set_count', coalesce(x.set_count, 0),
        'volume_kg', coalesce(x.volume_kg, 0),
        'exercises', coalesce(x.exercises, '[]'::jsonb),
        'legacy', true
      ) as item
    from legacy_groups g
    left join lateral (
      select
        coalesce(sum(e.set_count),0)::integer as set_count,
        coalesce(round(sum(e.volume_kg),1),0) as volume_kg,
        coalesce(jsonb_agg(jsonb_build_object(
          'exercise', e.exercise,
          'sets', e.set_count,
          'reps', e.reps_total,
          'best_weight_kg', e.best_weight_kg,
          'volume_kg', e.volume_kg
        ) order by e.exercise),'[]'::jsonb) as exercises
      from (
        select
          l.exercise,
          sum(coalesce(l.sets,1))::integer as set_count,
          sum(coalesce(l.reps,0)*coalesce(l.sets,1))::integer as reps_total,
          max(l.weight_kg) as best_weight_kg,
          round(sum(coalesce(l.weight_kg,0)*coalesce(l.reps,0)*coalesce(l.sets,1)),1) as volume_kg
        from public.workout_logs l
        where l.user_id = p_user_id
          and l.workout_session_id is null
          and coalesce(l.session_id::text, l.id::text) = g.legacy_group_id
          and l.program_name is not distinct from g.program_name
          and l.workout_date is not distinct from g.workout_date
        group by l.exercise
      ) e
    ) x on true
  ),
  combined as (
    select started_at, item from session_items
    union all
    select started_at, item from legacy_items
  ),
  limited as (
    select started_at, item
    from combined
    order by started_at desc
    limit 50
  )
  select coalesce(jsonb_agg(item order by started_at desc), '[]'::jsonb)
  from limited;
$body$;

revoke all on function public.sasha_up_miniapp_history(uuid) from public, anon, authenticated;
grant execute on function public.sasha_up_miniapp_history(uuid) to service_role;
