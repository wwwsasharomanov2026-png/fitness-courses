#!/usr/bin/env bash
set -euo pipefail

: "${PGHOST:=127.0.0.1}"
: "${PGPORT:=5432}"
: "${PGUSER:=postgres}"
: "${PGPASSWORD:=postgres}"
: "${PGDATABASE:=postgres}"
export PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE

for attempt in $(seq 1 30); do
  if pg_isready -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" >/dev/null 2>&1; then
    break
  fi
  if [ "$attempt" -eq 30 ]; then
    echo "PostgreSQL did not become ready in time." >&2
    exit 1
  fi
  sleep 1
done

# The Mini App quality workflow runs the cloud-library SQL test first, which
# creates these roles and auth.users. Keep this script independently runnable.
psql -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end
$$;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);
insert into auth.users(id)
values
  ('11111111-1111-4111-8111-111111111111'),
  ('22222222-2222-4222-8222-222222222222')
on conflict do nothing;

create or replace function auth.uid()
returns uuid
language sql
stable
set search_path = ''
as $function$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$function$;

create table if not exists public.workout_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  progress_data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(progress_data) = 'object'),
  updated_at timestamptz not null default now()
);
alter table public.workout_progress enable row level security;

grant usage on schema public, auth to authenticated, service_role;
grant select, insert, update on public.workout_progress to authenticated, service_role;

drop policy if exists workout_progress_test_select_own on public.workout_progress;
drop policy if exists workout_progress_test_insert_own on public.workout_progress;
drop policy if exists workout_progress_test_update_own on public.workout_progress;
create policy workout_progress_test_select_own
  on public.workout_progress for select to authenticated
  using ((select auth.uid()) = user_id);
create policy workout_progress_test_insert_own
  on public.workout_progress for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy workout_progress_test_update_own
  on public.workout_progress for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
SQL

psql -v ON_ERROR_STOP=1 -f supabase/drafts/20261225_atomic_workout_progress_sync.sql

# The website path runs as the authenticated owner and must preserve the
# measurement array even when its incoming snapshot contains stale values.
psql -v ON_ERROR_STOP=1 <<'SQL'
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
select public.form_save_workout_progress(
  '{"programs":{"mass":{"week_1":true}},"sashaUpMeasurements":[{"date":"stale","weight_kg":1}]}'::jsonb
);
reset role;

set role service_role;
select public.sasha_up_miniapp_append_measurement(
  '11111111-1111-4111-8111-111111111111'::uuid, 80, 180, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid
);
select public.sasha_up_miniapp_append_measurement(
  '11111111-1111-4111-8111-111111111111'::uuid, 80, 180, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid
);

-- Reusing an operation ID with a different measurement must be rejected.
do $assert$
declare
  rejected boolean := false;
begin
  begin
    perform public.sasha_up_miniapp_append_measurement(
      '11111111-1111-4111-8111-111111111111'::uuid, 79, 180,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid
    );
  exception when others then
    if sqlerrm = 'Measurement operation ID was reused with different values' then
      rejected := true;
    else
      raise;
    end if;
  end;
  if not rejected then
    raise exception 'Reusing a measurement operation ID with a different payload was accepted';
  end if;
end;
$assert$;
reset role;

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
select public.form_save_workout_progress(
  '{"programs":{"mass":{"week_1":true,"week_2":true}},"sashaUpMeasurements":[{"date":"stale","weight_kg":2}]}'::jsonb
);
reset role;

set role service_role;
select public.sasha_up_miniapp_append_measurement(
  '11111111-1111-4111-8111-111111111111'::uuid, 79.5, 180, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid
);
reset role;

do $$
declare
  saved jsonb;
begin
  select progress_data into saved
  from public.workout_progress
  where user_id = '11111111-1111-4111-8111-111111111111';

  if jsonb_array_length(saved->'sashaUpMeasurements') <> 2 then
    raise exception 'Website save did not preserve Mini App measurements: %', saved;
  end if;
  if (saved->'sashaUpMeasurements'->0->>'weight_kg')::numeric <> 80
     or (saved->'sashaUpMeasurements'->1->>'weight_kg')::numeric <> 79.5 then
    raise exception 'Measurement values changed unexpectedly: %', saved;
  end if;
  if saved->'programs'->'mass'->>'week_2' is distinct from 'true' then
    raise exception 'Website-owned progress was not saved: %', saved;
  end if;
  if has_function_privilege('anon', 'public.sasha_up_miniapp_append_measurement(uuid,numeric,numeric,uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.sasha_up_miniapp_append_measurement(uuid,numeric,numeric,uuid)', 'EXECUTE') then
    raise exception 'Browser roles unexpectedly can call the Mini App append RPC';
  end if;
  if not has_function_privilege('service_role', 'public.sasha_up_miniapp_append_measurement(uuid,numeric,numeric,uuid)', 'EXECUTE') then
    raise exception 'service_role is missing append RPC access';
  end if;
  if (select count(*) from public.sasha_up_measurement_operations
      where user_id = '11111111-1111-4111-8111-111111111111') <> 2 then
    raise exception 'A repeated measurement operation created a duplicate record';
  end if;
  if has_table_privilege('anon', 'public.workout_progress', 'SELECT') then
    raise exception 'anon unexpectedly has workout_progress SELECT access';
  end if;
end;
$$;
SQL

# Exercise an actual overlapping transaction: the site takes the row lock and
# saves an old snapshot while the Mini App append waits, then appends to the
# committed current array instead of overwriting it.
psql -v ON_ERROR_STOP=1 >/tmp/workout-progress-site-transaction.log 2>&1 <<'SQL' &
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
begin;
select progress_data
from public.workout_progress
where user_id = '11111111-1111-4111-8111-111111111111'
for update;
select pg_sleep(2);
select public.form_save_workout_progress(
  '{"siteConcurrentSave":true,"sashaUpMeasurements":[{"date":"stale","weight_kg":3}]}'::jsonb
);
commit;
SQL
site_pid=$!

sleep 0.3
psql -v ON_ERROR_STOP=1 <<'SQL'
set role service_role;
select public.sasha_up_miniapp_append_measurement(
  '11111111-1111-4111-8111-111111111111'::uuid, 78.5, 180, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'::uuid
);
reset role;
SQL
wait "$site_pid"

psql -v ON_ERROR_STOP=1 <<'SQL'
do $assert$
declare
  saved jsonb;
begin
  select progress_data into saved
  from public.workout_progress
  where user_id = '11111111-1111-4111-8111-111111111111';

  if jsonb_array_length(saved->'sashaUpMeasurements') <> 3 then
    raise exception 'Concurrent site/Mini App writes lost a measurement: %', saved;
  end if;
  if (saved->'sashaUpMeasurements'->2->>'weight_kg')::numeric <> 78.5 then
    raise exception 'Concurrent Mini App append was not retained: %', saved;
  end if;
  if saved->>'siteConcurrentSave' is distinct from 'true' then
    raise exception 'Concurrent website update was not retained: %', saved;
  end if;
end;
$assert$;
SQL

# Reverse the lock order: the Mini App appends first while the website submits
# an older snapshot. The website merge must retain the newly appended entry.
psql -v ON_ERROR_STOP=1 >/tmp/workout-progress-miniapp-transaction.log 2>&1 <<'SQL' &
set role service_role;
begin;
select progress_data
from public.workout_progress
where user_id = '11111111-1111-4111-8111-111111111111'
for update;
select pg_sleep(2);
select public.sasha_up_miniapp_append_measurement(
  '11111111-1111-4111-8111-111111111111'::uuid, 77.5, 180, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'::uuid
);
commit;
SQL
miniapp_pid=$!

sleep 0.3
psql -v ON_ERROR_STOP=1 <<'SQL'
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-4111-8111-111111111111';
select public.form_save_workout_progress(
  '{"siteReverseConcurrentSave":true,"sashaUpMeasurements":[{"date":"stale","weight_kg":4}]}'::jsonb
);
reset role;
SQL
wait "$miniapp_pid"

psql -v ON_ERROR_STOP=1 <<'SQL'
do $assert$
begin
  if (select jsonb_array_length(progress_data->'sashaUpMeasurements')
      from public.workout_progress
      where user_id = '11111111-1111-4111-8111-111111111111') <> 4 then
    raise exception 'Reverse-order concurrent writes lost a measurement';
  end if;
  if (select (progress_data->'sashaUpMeasurements'->3->>'weight_kg')::numeric
      from public.workout_progress
      where user_id = '11111111-1111-4111-8111-111111111111') <> 77.5 then
    raise exception 'Reverse-order Mini App append was not retained';
  end if;
  if (select count(*) from public.sasha_up_measurement_operations
      where user_id = '11111111-1111-4111-8111-111111111111') <> 4 then
    raise exception 'Concurrent measurement operations were not recorded exactly once';
  end if;
  if (select progress_data->>'siteReverseConcurrentSave'
      from public.workout_progress
      where user_id = '11111111-1111-4111-8111-111111111111') is distinct from 'true' then
    raise exception 'Reverse-order website update was not retained';
  end if;
end;
$assert$;
SQL

psql -v ON_ERROR_STOP=1 <<'SQL'
select 'Atomic workout progress SQL integration checks passed.' as result;
SQL
