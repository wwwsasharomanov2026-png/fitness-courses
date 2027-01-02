-- Coordinated atomic sync rollout: website + Telegram Mini App.
-- Prevent stale website snapshots from overwriting Mini App body measurements.
-- The website writes its own progress while preserving the database-owned
-- sashaUpMeasurements array. The Telegram Edge Function appends measurements
-- under a row lock so concurrent writes are serialized.

create or replace function public.form_save_workout_progress(p_progress_data jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_saved jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_progress_data is null or jsonb_typeof(p_progress_data) <> 'object' then
    raise exception 'Progress data must be a JSON object';
  end if;

  insert into public.workout_progress as current_row
    (user_id, progress_data, updated_at)
  values
    (v_user_id, p_progress_data - 'sashaUpMeasurements', now())
  on conflict (user_id) do update
  set progress_data =
        (excluded.progress_data - 'sashaUpMeasurements')
        || jsonb_build_object(
          'sashaUpMeasurements',
          case
            when jsonb_typeof(current_row.progress_data -> 'sashaUpMeasurements') = 'array'
              then current_row.progress_data -> 'sashaUpMeasurements'
            else '[]'::jsonb
          end
        ),
      updated_at = now()
  returning current_row.progress_data into v_saved;

  return v_saved;
end;
$function$;

revoke all on function public.form_save_workout_progress(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.form_save_workout_progress(jsonb) to authenticated;

create or replace function public.form_preserve_measurements()
returns trigger language plpgsql security invoker set search_path = ''
as $function$
begin
  if current_user = 'authenticated' then
    new.progress_data := new.progress_data - 'sashaUpMeasurements';
    if tg_op = 'UPDATE' then
      if jsonb_typeof(old.progress_data -> 'sashaUpMeasurements') = 'array' then
        new.progress_data := jsonb_set(new.progress_data, '{sashaUpMeasurements}', old.progress_data -> 'sashaUpMeasurements', true);
      end if;
    end if;
  end if;
  return new;
end;
$function$;
revoke all on function public.form_preserve_measurements() from public, anon, authenticated, service_role;
create trigger workout_progress_preserve_measurements
before insert or update of progress_data on public.workout_progress
for each row execute function public.form_preserve_measurements();

create table if not exists public.sasha_up_measurement_operations (
  user_id uuid not null references auth.users(id) on delete cascade,
  client_operation_id uuid not null,
  weight_kg numeric not null,
  height_cm numeric,
  created_at timestamptz not null default now(),
  primary key (user_id, client_operation_id)
);

alter table public.sasha_up_measurement_operations enable row level security;
revoke all on table public.sasha_up_measurement_operations from public, anon, authenticated, service_role;
grant select, insert on table public.sasha_up_measurement_operations to service_role;

create or replace function public.sasha_up_miniapp_append_measurement(
  p_user_id uuid,
  p_weight_kg numeric,
  p_height_cm numeric,
  p_client_operation_id uuid
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_progress jsonb;
  v_history jsonb;
  v_entry jsonb;
  v_existing public.sasha_up_measurement_operations%rowtype;
begin
  if p_user_id is null then
    raise exception 'User is required';
  end if;
  if p_client_operation_id is null then
    raise exception 'Measurement operation ID is required';
  end if;
  if p_weight_kg is null or p_weight_kg::text in ('NaN','Infinity','-Infinity') or p_weight_kg < 25 or p_weight_kg > 350 then
    raise exception 'Weight must be between 25 and 350 kg';
  end if;
  if p_height_cm is not null and (p_height_cm::text in ('NaN','Infinity','-Infinity') or p_height_cm < 100 or p_height_cm > 250) then
    raise exception 'Height must be between 100 and 250 cm';
  end if;

  -- Ensure the row exists, then serialize all appends and website merges
  -- against the same user row.
  insert into public.workout_progress (user_id, progress_data, updated_at)
  values (p_user_id, '{}'::jsonb, now())
  on conflict (user_id) do nothing;

  select progress_data
    into v_progress
  from public.workout_progress
  where user_id = p_user_id
  for update;

  -- The progress-row lock serializes duplicate operation retries for this user.
  select * into v_existing
  from public.sasha_up_measurement_operations
  where user_id = p_user_id and client_operation_id = p_client_operation_id;

  if found then
    if v_existing.weight_kg <> round(p_weight_kg, 1)
      or v_existing.height_cm is distinct from (case when p_height_cm is null then null else round(p_height_cm, 1) end) then
      raise exception 'Measurement operation ID was reused with different values';
    end if;
    return case
      when jsonb_typeof(v_progress -> 'sashaUpMeasurements') = 'array'
        then v_progress -> 'sashaUpMeasurements'
      else '[]'::jsonb
    end;
  end if;

  v_history := case
    when jsonb_typeof(v_progress -> 'sashaUpMeasurements') = 'array'
      then v_progress -> 'sashaUpMeasurements'
    else '[]'::jsonb
  end;

  v_entry := jsonb_build_object(
    'date', (now() at time zone 'UTC')::date::text,
    'weight_kg', round(p_weight_kg, 1),
    'height_cm', case when p_height_cm is null then null else round(p_height_cm, 1) end
  );
  v_history := v_history || jsonb_build_array(v_entry);

  if jsonb_array_length(v_history) > 100 then
    select coalesce(jsonb_agg(item.value order by item.ordinality), '[]'::jsonb)
      into v_history
    from jsonb_array_elements(v_history) with ordinality as item(value, ordinality)
    where item.ordinality > jsonb_array_length(v_history) - 100;
  end if;

  update public.workout_progress
  set progress_data =
        jsonb_set(coalesce(v_progress, '{}'::jsonb), '{sashaUpMeasurements}', v_history, true)
        || jsonb_build_object('updatedAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
      updated_at = now()
  where user_id = p_user_id;

  insert into public.sasha_up_measurement_operations
    (user_id, client_operation_id, weight_kg, height_cm)
  values
    (p_user_id, p_client_operation_id, round(p_weight_kg, 1),
     case when p_height_cm is null then null else round(p_height_cm, 1) end);

  return v_history;
end;
$function$;

revoke all on function public.sasha_up_miniapp_append_measurement(uuid, numeric, numeric, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.sasha_up_miniapp_append_measurement(uuid, numeric, numeric, uuid)
  to service_role;

notify pgrst,'reload schema';
