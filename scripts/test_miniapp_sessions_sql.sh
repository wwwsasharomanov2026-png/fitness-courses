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

psql -v ON_ERROR_STOP=1 -f supabase/drafts/20261225_sasha_up_miniapp_sessions.sql

psql -v ON_ERROR_STOP=1 <<'SQL'
set role service_role;
do $$
declare
  created jsonb;
  rotated jsonb;
  replayed jsonb;
  created_second jsonb;
  revoked jsonb;
  sid uuid;
  sid_second uuid;
  row_data record;
begin
  created := public.sasha_up_miniapp_create_session(
    '11111111-1111-4111-8111-111111111111'::uuid,
    700000001,
    repeat('a', 64),
    repeat('b', 64),
    now() + interval '10 minutes',
    now() + interval '12 hours',
    now() + interval '24 hours'
  );
  if created->>'ok' is distinct from 'true' then
    raise exception 'Session creation failed: %', created;
  end if;
  sid := (created->>'session_id')::uuid;

  rotated := public.sasha_up_miniapp_rotate_session(
    sid, repeat('b', 64), repeat('c', 64), repeat('d', 64),
    now() + interval '10 minutes', now() + interval '12 hours'
  );
  if rotated->>'ok' is distinct from 'true'
     or (rotated->>'refresh_generation')::bigint <> 1
     or rotated->>'user_id' <> '11111111-1111-4111-8111-111111111111' then
    raise exception 'Atomic refresh rotation failed: %', rotated;
  end if;

  replayed := public.sasha_up_miniapp_rotate_session(
    sid, repeat('b', 64), repeat('e', 64), repeat('f', 64),
    now() + interval '10 minutes', now() + interval '12 hours'
  );
  if replayed->>'ok' is distinct from 'false'
     or replayed->>'reason' is distinct from 'refresh_reuse_detected' then
    raise exception 'Refresh-token replay was not detected: %', replayed;
  end if;

  select revoked_at, revoke_reason into row_data
  from public.sasha_up_miniapp_sessions where id = sid;
  if row_data.revoked_at is null or row_data.revoke_reason <> 'refresh_token_reuse' then
    raise exception 'Replay did not revoke the session';
  end if;

  created_second := public.sasha_up_miniapp_create_session(
    '11111111-1111-4111-8111-111111111111'::uuid,
    700000001,
    repeat('1', 64),
    repeat('2', 64),
    now() + interval '10 minutes',
    now() + interval '12 hours',
    now() + interval '24 hours'
  );
  sid_second := (created_second->>'session_id')::uuid;
  revoked := public.sasha_up_miniapp_revoke_session(sid_second, 'test_logout');
  if revoked->>'ok' is distinct from 'true' then
    raise exception 'Explicit session revoke failed: %', revoked;
  end if;
  select revoked_at, revoke_reason into row_data
  from public.sasha_up_miniapp_sessions where id = sid_second;
  if row_data.revoked_at is null or row_data.revoke_reason <> 'test_logout' then
    raise exception 'Explicit revoke was not persisted';
  end if;
end;
$$;
reset role;

do $$
begin
  if not (select relrowsecurity from pg_class where oid='public.sasha_up_miniapp_sessions'::regclass)
     or not (select relrowsecurity from pg_class where oid='public.sasha_up_miniapp_refresh_tokens'::regclass) then
    raise exception 'RLS is not enabled on session tables';
  end if;

  if has_table_privilege('anon','public.sasha_up_miniapp_sessions','SELECT')
     or has_table_privilege('authenticated','public.sasha_up_miniapp_sessions','SELECT')
     or has_table_privilege('anon','public.sasha_up_miniapp_refresh_tokens','SELECT')
     or has_table_privilege('authenticated','public.sasha_up_miniapp_refresh_tokens','SELECT') then
    raise exception 'Browser roles unexpectedly have session table access';
  end if;

  if has_function_privilege('anon','public.sasha_up_miniapp_create_session(uuid,bigint,text,text,timestamptz,timestamptz,timestamptz)','EXECUTE')
     or has_function_privilege('authenticated','public.sasha_up_miniapp_create_session(uuid,bigint,text,text,timestamptz,timestamptz,timestamptz)','EXECUTE')
     or has_function_privilege('anon','public.sasha_up_miniapp_rotate_session(uuid,text,text,text,timestamptz,timestamptz)','EXECUTE')
     or has_function_privilege('authenticated','public.sasha_up_miniapp_rotate_session(uuid,text,text,text,timestamptz,timestamptz)','EXECUTE')
     or has_function_privilege('anon','public.sasha_up_miniapp_revoke_session(uuid,text)','EXECUTE')
     or has_function_privilege('authenticated','public.sasha_up_miniapp_revoke_session(uuid,text)','EXECUTE') then
    raise exception 'Browser roles unexpectedly can execute session RPCs';
  end if;

  if not has_function_privilege('service_role','public.sasha_up_miniapp_create_session(uuid,bigint,text,text,timestamptz,timestamptz,timestamptz)','EXECUTE')
     or not has_function_privilege('service_role','public.sasha_up_miniapp_rotate_session(uuid,text,text,text,timestamptz,timestamptz)','EXECUTE')
     or not has_function_privilege('service_role','public.sasha_up_miniapp_revoke_session(uuid,text)','EXECUTE') then
    raise exception 'service_role is missing session RPC privileges';
  end if;
end;
$$;

select 'Telegram Mini App session SQL integration checks passed.' as result;
SQL
