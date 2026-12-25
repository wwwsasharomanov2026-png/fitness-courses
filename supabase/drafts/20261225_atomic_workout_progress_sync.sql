-- DRAFT ONLY — do not apply until the client rollout is coordinated.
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

revoke all on function public.form_save_workout_progress(jsonb) from public, anon;
grant execute on function public.form_save_workout_progress(jsonb) to authenticated;

create or replace function public.sasha_up_miniapp_append_measurement(
  p_user_id uuid,
  p_weight_kg numeric,
  p_height_cm numeric
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_progress jsonb;
  v_history jsonb;
  v_entry jsonb;
begin
  if p_user_id is null then
    raise exception 'User is required';
  end if;
  if p_weight_kg is null or p_weight_kg < 25 or p_weight_kg > 350 then
    raise exception 'Weight must be between 25 and 350 kg';
  end if;
  if p_height_cm is not null and (p_height_cm < 100 or p_height_cm > 250) then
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

  v_history := case
    when jsonb_typeof(v_progress -> 'sashaUpMeasurements') = 'array'
      then v_progress -> 'sashaUpMeasurements'
    else '[]'::jsonb
  end;

  v_entry := jsonb_build_object(
    'date', current_date::text,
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
        || jsonb_build_object('updatedAt', now()::text),
      updated_at = now()
  where user_id = p_user_id;

  return v_history;
end;
$function$;

revoke all on function public.sasha_up_miniapp_append_measurement(uuid, numeric, numeric)
  from public, anon, authenticated;
grant execute on function public.sasha_up_miniapp_append_measurement(uuid, numeric, numeric)
  to service_role;
