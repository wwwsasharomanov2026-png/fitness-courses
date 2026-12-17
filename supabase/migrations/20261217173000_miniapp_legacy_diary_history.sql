-- Correct legacy history handling: website session_id was an idempotency key
-- for an exercise batch, not necessarily a workout_sessions.id.
create or replace function public.sasha_up_miniapp_stats(p_user_id uuid)
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $body$
  select jsonb_build_object(
    'sessions', (
      select count(*) from public.workout_sessions
      where user_id = p_user_id and finished_at is not null
    ) + (
      select count(*) from (
        select distinct coalesce(l.session_id::text, l.workout_date::text || '|' || coalesce(l.program_name, '')) as legacy_group
        from public.workout_logs l
        where l.user_id = p_user_id and l.workout_session_id is null
          and not exists (select 1 from public.workout_sessions s where s.id = l.session_id and s.user_id = l.user_id)
      ) legacy
    ),
    'sets', (select coalesce(sum(coalesce(sets, 1)), 0) from public.workout_logs where user_id = p_user_id),
    'week_sessions', (
      select count(*) from public.workout_sessions
      where user_id = p_user_id and finished_at is not null and finished_at >= now() - interval '7 days'
    ) + (
      select count(*) from (
        select distinct coalesce(l.session_id::text, l.workout_date::text || '|' || coalesce(l.program_name, '')) as legacy_group
        from public.workout_logs l
        where l.user_id = p_user_id and l.workout_session_id is null
          and l.workout_date >= current_date - 6
          and not exists (select 1 from public.workout_sessions s where s.id = l.session_id and s.user_id = l.user_id)
      ) legacy
    ),
    'week_volume_kg', (
      select coalesce(round(sum(coalesce(l.weight_kg, 0) * l.reps * coalesce(l.sets, 1)), 1), 0)
      from public.workout_logs l
      where l.user_id = p_user_id and l.workout_date >= current_date - 6
        and (
          (l.workout_session_id is null and not exists (
            select 1 from public.workout_sessions s where s.id = l.session_id and s.user_id = l.user_id
          ))
          or exists (
            select 1 from public.workout_sessions s
            where s.id = coalesce(l.workout_session_id, l.session_id)
              and s.user_id = l.user_id and s.finished_at is not null
              and s.finished_at >= now() - interval '7 days'
          )
        )
    )
  );
$body$;

create or replace function public.sasha_up_miniapp_history(p_user_id uuid)
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $body$
  with history_groups as (
    select s.id::text as id, s.id as session_id, 'session'::text as group_type,
      s.program_name, s.workout_date, s.started_at, s.finished_at
    from public.workout_sessions s
    where s.user_id = p_user_id and s.finished_at is not null
    union all
    select coalesce(l.session_id::text, 'legacy:' || l.workout_date::text || ':' || coalesce(l.program_name, '')),
      l.session_id, case when l.session_id is null then 'legacy_day' else 'legacy_batch' end,
      l.program_name, l.workout_date, min(l.created_at), max(l.created_at)
    from public.workout_logs l
    where l.user_id = p_user_id and l.workout_session_id is null
      and not exists (select 1 from public.workout_sessions s where s.id = l.session_id and s.user_id = l.user_id)
    group by l.session_id, l.program_name, l.workout_date
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', h.id, 'program_name', h.program_name, 'workout_date', h.workout_date,
    'started_at', h.started_at, 'finished_at', h.finished_at,
    'duration_minutes', case when h.group_type = 'session'
      then greatest(0, floor(extract(epoch from (h.finished_at - h.started_at)) / 60))::integer else 0 end,
    'set_count', coalesce(x.set_count, 0), 'volume_kg', coalesce(x.volume_kg, 0),
    'exercises', coalesce(x.exercises, '[]'::jsonb)
  ) order by h.started_at desc nulls last), '[]'::jsonb)
  from history_groups h
  left join lateral (
    select coalesce(sum(e.set_count), 0)::integer as set_count,
      coalesce(round(sum(e.volume_kg), 1), 0) as volume_kg,
      coalesce(jsonb_agg(jsonb_build_object('exercise', e.exercise, 'sets', e.set_count,
        'reps', e.reps_total, 'best_weight_kg', e.best_weight_kg, 'volume_kg', e.volume_kg)
        order by e.exercise), '[]'::jsonb) as exercises
    from (
      select l.exercise, sum(coalesce(l.sets, 1))::integer as set_count,
        sum(l.reps * coalesce(l.sets, 1))::integer as reps_total,
        max(l.weight_kg) as best_weight_kg,
        round(sum(coalesce(l.weight_kg, 0) * l.reps * coalesce(l.sets, 1)), 1) as volume_kg
      from public.workout_logs l
      where l.user_id = p_user_id and (
        (h.group_type = 'session' and coalesce(l.workout_session_id,
          case when l.session_id = h.session_id then h.session_id else null end) = h.session_id)
        or (h.group_type = 'legacy_batch' and l.workout_session_id is null and l.session_id = h.session_id)
        or (h.group_type = 'legacy_day' and l.workout_session_id is null and l.session_id is null
          and l.workout_date = h.workout_date and coalesce(l.program_name, '') = coalesce(h.program_name, ''))
      )
      group by l.exercise
    ) e
  ) x on true;
$body$;

revoke all on function public.sasha_up_miniapp_stats(uuid) from public, anon, authenticated;
revoke all on function public.sasha_up_miniapp_history(uuid) from public, anon, authenticated;
grant execute on function public.sasha_up_miniapp_stats(uuid) to service_role;
grant execute on function public.sasha_up_miniapp_history(uuid) to service_role;