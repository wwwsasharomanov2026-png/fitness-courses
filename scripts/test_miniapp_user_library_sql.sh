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

psql -v ON_ERROR_STOP=1 <<'SQL'
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key);
grant usage on schema public to service_role;
grant usage on schema auth to service_role;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111');
SQL

psql -v ON_ERROR_STOP=1 -f supabase/drafts/20261225_sasha_up_user_library.sql

psql -v ON_ERROR_STOP=1 <<'SQL'
set role service_role;
do $$
declare
  first_save jsonb;
  second_save jsonb;
  stale_save jsonb;
begin
  first_save := public.sasha_up_save_user_library(
    '11111111-1111-4111-8111-111111111111'::uuid,
    0,
    '[{"id":"custom-first","name":"First","exercises":[{"name":"Squat","sets":3,"reps":"10","unit":"","rest":60,"raw":"Squat"}],"updated_at":"2026-12-25T10:00:00Z"}]'::jsonb,
    '["Squat"]'::jsonb
  );
  if first_save->>'ok' is distinct from 'true' or (first_save->>'revision')::bigint <> 1 then
    raise exception 'Initial library insert failed: %', first_save;
  end if;

  second_save := public.sasha_up_save_user_library(
    '11111111-1111-4111-8111-111111111111'::uuid,
    1,
    '[{"id":"custom-second","name":"Second","exercises":[{"name":"Push-up","sets":4,"reps":"8","unit":"","rest":45,"raw":"Push-up"}],"updated_at":"2026-12-25T10:01:00Z"}]'::jsonb,
    '["Push-up"]'::jsonb
  );
  if second_save->>'ok' is distinct from 'true' or (second_save->>'revision')::bigint <> 2 then
    raise exception 'Revision update failed: %', second_save;
  end if;

  stale_save := public.sasha_up_save_user_library(
    '11111111-1111-4111-8111-111111111111'::uuid,
    1,
    '[]'::jsonb,
    '[]'::jsonb
  );
  if stale_save->>'conflict' is distinct from 'true'
     or (stale_save->>'revision')::bigint <> 2
     or stale_save->'user_library'->'favorite_exercises'->>0 <> 'Push-up' then
    raise exception 'Stale write was not safely rejected: %', stale_save;
  end if;
end;
$$;
reset role;

do $$
declare
  rls_enabled boolean;
begin
  select relrowsecurity into rls_enabled
  from pg_catalog.pg_class
  where oid = 'public.sasha_up_user_library'::regclass;
  if not rls_enabled then raise exception 'RLS is not enabled'; end if;
  if has_table_privilege('anon', 'public.sasha_up_user_library', 'SELECT')
     or has_table_privilege('authenticated', 'public.sasha_up_user_library', 'SELECT') then
    raise exception 'Browser roles unexpectedly have table access';
  end if;
  if not has_table_privilege('service_role', 'public.sasha_up_user_library', 'SELECT') then
    raise exception 'service_role is missing table access';
  end if;
  if has_function_privilege('anon', 'public.sasha_up_save_user_library(uuid,bigint,jsonb,jsonb)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.sasha_up_save_user_library(uuid,bigint,jsonb,jsonb)', 'EXECUTE') then
    raise exception 'Browser roles unexpectedly have RPC access';
  end if;
  if not has_function_privilege('service_role', 'public.sasha_up_save_user_library(uuid,bigint,jsonb,jsonb)', 'EXECUTE') then
    raise exception 'service_role is missing RPC access';
  end if;
  if (select revision from public.sasha_up_user_library where user_id='11111111-1111-4111-8111-111111111111') <> 2 then
    raise exception 'Stale request changed the persisted revision';
  end if;
  if (select favorite_exercises->>0 from public.sasha_up_user_library where user_id='11111111-1111-4111-8111-111111111111') <> 'Push-up' then
    raise exception 'Stale request overwrote the latest library';
  end if;
end;
$$;

select 'Mini App cloud library SQL integration checks passed.' as result;
SQL
