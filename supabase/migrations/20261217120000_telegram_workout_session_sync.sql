-- SASHA UP: make Telegram /log writes transactional and idempotent.
-- This migration is staged on a feature branch and has been applied only to the isolated test project; it has NOT been applied to production.

create table if not exists public.sasha_up_telegram_workout_events (
  id uuid primary key default gen_random_uuid(),
  chat_id bigint not null,
  telegram_update_id bigint not null,
  user_id uuid references auth.users(id) on delete set null,
  workout_session_id uuid references public.workout_sessions(id) on delete set null,
  result jsonb,
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  constraint sasha_up_telegram_workout_events_chat_update_key
    unique (chat_id, telegram_update_id),
  constraint sasha_up_telegram_workout_events_positive_ids_check
    check (chat_id <> 0 and telegram_update_id > 0)
);

alter table public.sasha_up_telegram_workout_events enable row level security;

revoke all on table public.sasha_up_telegram_workout_events from public, anon, authenticated;
grant select, insert, update, delete on table public.sasha_up_telegram_workout_events to service_role;

create or replace function public.sasha_up_bot_log_workout(
  p_chat_id bigint,
  p_telegram_update_id bigint,
  p_exercise text,
  p_sets integer,
  p_reps integer,
  p_weight_kg numeric,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_event_id uuid;
  v_user_id uuid;
  v_session_id uuid;
  v_session public.workout_sessions%rowtype;
  v_batch_id uuid := gen_random_uuid();
  v_created_session boolean := false;
  v_result jsonb;
begin
  if p_chat_id is null or p_chat_id = 0
     or p_telegram_update_id is null or p_telegram_update_id <= 0 then
    raise exception 'Invalid Telegram event identifiers';
  end if;

  if p_exercise is null or length(trim(p_exercise)) not between 1 and 120
     or p_sets is null or p_sets not between 1 and 30
     or p_reps is null or p_reps not between 1 and 100
     or (p_weight_kg is not null and (p_weight_kg < 0 or p_weight_kg > 2000))
     or (p_notes is not null and length(p_notes) > 500) then
    raise exception 'Invalid workout data';
  end if;

  -- Claim this Telegram update. Concurrent retries wait on the unique key;
  -- once the first transaction commits, the duplicate returns its stored result.
  insert into public.sasha_up_telegram_workout_events(chat_id, telegram_update_id)
  values (p_chat_id, p_telegram_update_id)
  on conflict (chat_id, telegram_update_id) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    select result into v_result
    from public.sasha_up_telegram_workout_events
    where chat_id = p_chat_id and telegram_update_id = p_telegram_update_id;

    if v_result is null then
      raise exception 'Telegram update was already claimed but has no result';
    end if;
    return v_result || jsonb_build_object('duplicate', true);
  end if;

  select user_id into v_user_id
  from public.sasha_up_telegram_accounts
  where chat_id = p_chat_id;

  if v_user_id is null then
    -- Preserve the legacy path for people who have not linked a site account.
    insert into public.sasha_up_bot_workouts(
      chat_id, workout_date, exercise, sets, reps, weight_kg, notes
    )
    values (
      p_chat_id, current_date, trim(p_exercise), p_sets, p_reps, p_weight_kg, p_notes
    );

    v_result := jsonb_build_object(
      'ok', true,
      'linked', false,
      'exercise', trim(p_exercise),
      'sets', p_sets,
      'reps', p_reps,
      'weight_kg', p_weight_kg
    );
  else
    -- Reuse the active workout started in Telegram or Mini App.
    select * into v_session
    from public.workout_sessions
    where user_id = v_user_id and finished_at is null
    order by started_at desc
    limit 1
    for update;

    if v_session.id is null then
      -- A standalone /log becomes one completed workout. Multiple exercises
      -- can be grouped by first using /startworkout.
      begin
        insert into public.workout_sessions(
          user_id, program_name, workout_date, started_at
        )
        values (
          v_user_id, 'Личный дневник', current_date, now()
        )
        returning * into v_session;
        v_created_session := true;
      exception when unique_violation then
        -- A concurrent Mini App or Telegram request may have started it first.
        select * into v_session
        from public.workout_sessions
        where user_id = v_user_id and finished_at is null
        order by started_at desc
        limit 1
        for update;
        if v_session.id is null then
          raise;
        end if;
      end;
    end if;

    v_session_id := v_session.id;

    -- All sets from one /log message share a batch session_id and the
    -- canonical workout_session_id used by website and Mini App history.
    insert into public.workout_logs(
      user_id, program_name, exercise, sets, reps, weight_kg,
      workout_date, notes, session_id, set_number, workout_session_id
    )
    select
      v_user_id, v_session.program_name, trim(p_exercise), 1, p_reps, p_weight_kg,
      v_session.workout_date, case when n = 1 then p_notes else null end,
      v_batch_id, n, v_session_id
    from generate_series(1, p_sets) as gs(n);

    if v_created_session then
      update public.workout_sessions
      set finished_at = now()
      where id = v_session_id and user_id = v_user_id and finished_at is null;
    end if;

    v_result := jsonb_build_object(
      'ok', true,
      'linked', true,
      'workout_session_id', v_session_id,
      'session_created', v_created_session,
      'exercise', trim(p_exercise),
      'sets', p_sets,
      'reps', p_reps,
      'weight_kg', p_weight_kg
    );
  end if;

  update public.sasha_up_telegram_workout_events
  set user_id = v_user_id,
      workout_session_id = v_session_id,
      result = v_result,
      processed_at = now()
  where id = v_event_id;

  return v_result;
end;
$function$;

revoke all on function public.sasha_up_bot_log_workout(bigint, bigint, text, integer, integer, numeric, text)
  from public, anon, authenticated;
grant execute on function public.sasha_up_bot_log_workout(bigint, bigint, text, integer, integer, numeric, text)
  to service_role;

comment on function public.sasha_up_bot_log_workout(bigint, bigint, text, integer, integer, numeric, text)
is 'Transactional, idempotent Telegram workout logging; uses active workout_sessions when available and preserves legacy unlinked storage.';
