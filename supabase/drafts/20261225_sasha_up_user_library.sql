-- SASHA UP per-account Mini App library.
-- Coordinated v2 client rollout; server-only cloud library.

create table if not exists public.sasha_up_user_library (
  user_id uuid primary key references auth.users(id) on delete cascade,
  custom_workout_plans jsonb not null default '[]'::jsonb,
  favorite_exercises jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  revision bigint not null default 1 check (revision >= 1),
  constraint sasha_up_user_library_plans_array
    check (jsonb_typeof(custom_workout_plans) = 'array'),
  constraint sasha_up_user_library_favorites_array
    check (jsonb_typeof(favorite_exercises) = 'array'),
  constraint sasha_up_user_library_payload_size
    check (octet_length(custom_workout_plans::text) + octet_length(favorite_exercises::text) <= 150000),
  constraint sasha_up_user_library_plans_count
    check (case when jsonb_typeof(custom_workout_plans) = 'array' then jsonb_array_length(custom_workout_plans) <= 50 else false end),
  constraint sasha_up_user_library_favorites_count
    check (case when jsonb_typeof(favorite_exercises) = 'array' then jsonb_array_length(favorite_exercises) <= 100 else false end)
);

alter table public.sasha_up_user_library enable row level security;

-- This table is accessed only through the Telegram-authenticated Edge Function.
-- The service role bypasses RLS; no browser role receives table privileges.
revoke all on table public.sasha_up_user_library from public, anon, authenticated, service_role;
grant select, insert, update on table public.sasha_up_user_library to service_role;

comment on table public.sasha_up_user_library is
  'Private per-account Mini App plans and exercise favorites; access via Telegram-validated Edge Function only.';


-- Optimistic revision check prevents one device from silently overwriting a
-- library update made by another device since its last bootstrap.
create or replace function public.sasha_up_save_user_library(
  p_user_id uuid,
  p_expected_revision bigint,
  p_custom_workout_plans jsonb,
  p_favorite_exercises jsonb
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row public.sasha_up_user_library%rowtype;
  v_inserted integer := 0;
begin
  if p_user_id is null or p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'Invalid library revision';
  end if;
  if p_custom_workout_plans is null or p_favorite_exercises is null
     or pg_catalog.jsonb_typeof(p_custom_workout_plans) <> 'array'
     or pg_catalog.jsonb_typeof(p_favorite_exercises) <> 'array'
     or pg_catalog.jsonb_array_length(p_custom_workout_plans) > 50
     or pg_catalog.jsonb_array_length(p_favorite_exercises) > 100
     or pg_catalog.octet_length(p_custom_workout_plans::text) + pg_catalog.octet_length(p_favorite_exercises::text) > 150000 then
    raise exception 'Invalid library payload';
  end if;

  select * into v_row
  from public.sasha_up_user_library
  where user_id = p_user_id
  for update;

  if not found then
    if p_expected_revision <> 0 then
      return pg_catalog.jsonb_build_object('conflict', true, 'revision', 0, 'user_library', pg_catalog.jsonb_build_object('custom_workout_plans', '[]'::jsonb, 'favorite_exercises', '[]'::jsonb));
    end if;
    insert into public.sasha_up_user_library(user_id, custom_workout_plans, favorite_exercises, revision)
    values (p_user_id, p_custom_workout_plans, p_favorite_exercises, 1)
    on conflict (user_id) do nothing;
    get diagnostics v_inserted = row_count;
    if v_inserted = 1 then
      select * into v_row from public.sasha_up_user_library where user_id = p_user_id;
      return pg_catalog.jsonb_build_object('ok', true, 'revision', v_row.revision, 'updated_at', v_row.updated_at, 'user_library', pg_catalog.jsonb_build_object('custom_workout_plans', v_row.custom_workout_plans, 'favorite_exercises', v_row.favorite_exercises));
    end if;
    select * into v_row
    from public.sasha_up_user_library
    where user_id = p_user_id
    for update;
  end if;

  -- A lost success response can be replayed without incrementing revision.
  if found and p_expected_revision <= v_row.revision and v_row.custom_workout_plans = p_custom_workout_plans and v_row.favorite_exercises = p_favorite_exercises then
    return pg_catalog.jsonb_build_object('ok', true, 'revision', v_row.revision, 'updated_at', v_row.updated_at, 'user_library', pg_catalog.jsonb_build_object('custom_workout_plans', v_row.custom_workout_plans, 'favorite_exercises', v_row.favorite_exercises));
  end if;

  if not found or v_row.revision <> p_expected_revision then
    return pg_catalog.jsonb_build_object(
      'conflict', true,
      'revision', coalesce(v_row.revision, 0),
      'user_library', pg_catalog.jsonb_build_object(
        'custom_workout_plans', coalesce(v_row.custom_workout_plans, '[]'::jsonb),
        'favorite_exercises', coalesce(v_row.favorite_exercises, '[]'::jsonb)
      )
    );
  end if;

  update public.sasha_up_user_library
  set custom_workout_plans = p_custom_workout_plans,
      favorite_exercises = p_favorite_exercises,
      revision = revision + 1,
      updated_at = pg_catalog.now()
  where user_id = p_user_id
  returning * into v_row;

  return pg_catalog.jsonb_build_object('ok', true, 'revision', v_row.revision, 'updated_at', v_row.updated_at, 'user_library', pg_catalog.jsonb_build_object('custom_workout_plans', v_row.custom_workout_plans, 'favorite_exercises', v_row.favorite_exercises));
end;
$$;
revoke all on function public.sasha_up_save_user_library(uuid,bigint,jsonb,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.sasha_up_save_user_library(uuid,bigint,jsonb,jsonb) to service_role;

notify pgrst,'reload schema';
