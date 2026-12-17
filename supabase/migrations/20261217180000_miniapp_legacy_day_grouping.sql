-- Group pre-session website diary rows by workout date and program.
-- Historical session_id values were per-exercise idempotency keys, not workout IDs.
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
        select distinct l.workout_date, coalesce(l.program_name, 'Личный дневник') as program_name
        from public.workout_logs l
        where l.user_id = p_user_id and l.workout_session_id is null
          and not exists (
            select 1 from public.workout_sessions s
            where s.id = l.session_id and s.user_id = l.user_id
          )
      ) legacy
    ),
    'sets', (
      select coalesce(sum(coalesce(sets, 1)), 0)
      from public.workout_logs where user_id = p_user_id
    ),
    'week_sessions', (
      select count(*) from public.workout_sessions
      where user_id = p_user_id and finished_at is not null
        and workout_date >= current_date - 6
    ) + (
      select count(*) from (
        select distinct l.workout_date, coalesce(l.program_name, 'Личный дневник') as program_name
        from public.workout_logs l
        where l.user_id = p_user_id and l.workout_session_id is null
          and l.workout_date >= current_date - 6
          and not exists (
            select 1 from public.workout_sessions s
            where s.id = l.session_id and s.user_id = l.user_id
          )
      ) legacy
    ),
    'week_volume_kg', (
      select coalesce(round(sum(coalesce(l.weight_kg, 0) * l.reps * coalesce(l.sets, 1)), 1), 0)
      from public.workout_logs l
      where l.user_id = p_user_id
        and l.workout_date >= current_date - 6
        and (
          (l.workout_session_id is null and not exists (
            select 1 from public.workout_sessions s
            where s.id = l.session_id and s.user_id = l.user_id
          ))
          or exists (
            select 1 from public.workout_sessions s
            where s.id = coalesce(l.workout_session_id, l.session_id)
              and s.user_id = l.user_id and s.finished_at is not null
              and s.workout_date >= current_date - 6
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

    -- Old website rows used session_id as an exercise-batch retry key.
    -- Without a canonical workout_session_id, the safest useful approximation
    -- is one legacy history block per calendar day and program.
    select
      'legacy:' || l.workout_date::text || ':' || coalesce(l.program_name, 'Личный дневник'),
      null::uuid, 'legacy_day'::text,
      coalesce(l.program_name, 'Личный дневник'), l.workout_date,
      min(l.created_at), max(l.created_at)
    from public.workout_logs l
    where l.user_id = p_user_id and l.workout_session_id is null
      and not exists (
        select 1 from public.workout_sessions s
        where s.id = l.session_id and s.user_id = l.user_id
      )
    group by l.workout_date, coalesce(l.program_name, 'Личный дневник')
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
      coalesce(jsonb_agg(jsonb_build_object(
        'exercise', e.exercise, 'sets', e.set_count, 'reps', e.reps_total,
        'best_weight_kg', e.best_weight_kg, 'volume_kg', e.volume_kg
      ) order by e.exercise), '[]'::jsonb) as exercises
    from (
      select l.exercise, sum(coalesce(l.sets, 1))::integer as set_count,
        sum(l.reps * coalesce(l.sets, 1))::integer as reps_total,
        max(l.weight_kg) as best_weight_kg,
        round(sum(coalesce(l.weight_kg, 0) * l.reps * coalesce(l.sets, 1)), 1) as volume_kg
      from public.workout_logs l
      where l.user_id = p_user_id and (
        (h.group_type = 'session' and (
          l.workout_session_id = h.session_id
          or (l.workout_session_id is null and l.session_id = h.session_id)
        ))
        or (h.group_type = 'legacy_day' and l.workout_session_id is null
          and l.workout_date = h.workout_date
          and coalesce(l.program_name, 'Личный дневник') = coalesce(h.program_name, ''))
      )
      group by l.exercise
    ) e
  ) x on true;
$body$;

revoke all on function public.sasha_up_miniapp_stats(uuid) from public, anon, authenticated;
revoke all on function public.sasha_up_miniapp_history(uuid) from public, anon, authenticated;
grant execute on function public.sasha_up_miniapp_stats(uuid) to service_role;
grant execute on function public.sasha_up_miniapp_history(uuid) to service_role;
