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
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end
$$;

create table if not exists public.workout_sessions (
  id uuid primary key,
  user_id uuid not null,
  program_name text,
  workout_date date not null,
  started_at timestamptz not null,
  finished_at timestamptz
);

create table if not exists public.workout_logs (
  id uuid primary key,
  user_id uuid not null,
  program_name text,
  exercise text not null,
  sets integer,
  reps integer,
  weight_kg numeric,
  workout_date date not null,
  session_id uuid,
  set_number integer,
  workout_session_id uuid,
  created_at timestamptz not null default now()
);

grant usage on schema public to service_role, anon, authenticated;
grant select on public.workout_sessions, public.workout_logs to service_role;
grant insert on public.workout_sessions to service_role;

insert into public.workout_sessions(id,user_id,program_name,workout_date,started_at,finished_at) values
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','Набор массы','2026-12-23','2026-12-23 08:00:00+00','2026-12-23 09:00:00+00'),
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','11111111-1111-4111-8111-111111111111','Сила','2026-12-24','2026-12-24 08:00:00+00','2026-12-24 09:00:00+00'),
('cccccccc-cccc-4ccc-8ccc-cccccccccccc','11111111-1111-4111-8111-111111111111','Активная','2026-12-25','2026-12-25 08:00:00+00',null)
on conflict (id) do nothing;

insert into public.workout_logs(id,user_id,program_name,exercise,sets,reps,weight_kg,workout_date,session_id,set_number,workout_session_id,created_at) values
('10000000-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111','Набор массы','Жим лёжа',1,10,60,'2026-12-23','20000000-0000-4000-8000-000000000001',1,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2026-12-23 08:20:00+00'),
('10000000-0000-4000-8000-000000000002','11111111-1111-4111-8111-111111111111','Набор массы','Жим лёжа',1,8,65,'2026-12-23','20000000-0000-4000-8000-000000000002',2,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','2026-12-23 08:30:00+00'),
('10000000-0000-4000-8000-000000000003','11111111-1111-4111-8111-111111111111','Старая программа','Приседания',1,10,80,'2026-12-22','30000000-0000-4000-8000-000000000001',1,null,'2026-12-22 08:10:00+00'),
('10000000-0000-4000-8000-000000000004','11111111-1111-4111-8111-111111111111','Старая программа','Приседания',1,8,85,'2026-12-22','30000000-0000-4000-8000-000000000001',2,null,'2026-12-22 08:20:00+00'),
('10000000-0000-4000-8000-000000000005','11111111-1111-4111-8111-111111111111','Свободная тренировка','Планка',1,1,null,'2026-12-21',null,1,null,'2026-12-21 08:10:00+00'),
('10000000-0000-4000-8000-000000000006','22222222-2222-4222-8222-222222222222','Чужая тренировка','Жим лёжа',1,5,50,'2026-12-20',null,1,null,'2026-12-20 08:10:00+00')
on conflict (id) do nothing;

SQL

psql -v ON_ERROR_STOP=1 -f supabase/migrations/20261225120000_miniapp_history_legacy_records.sql

psql -v ON_ERROR_STOP=1 <<'SQL'
set role service_role;
do $$
declare
  history jsonb;
  legacy_group jsonb;
  legacy_single jsonb;
begin
  history := public.sasha_up_miniapp_history('11111111-1111-4111-8111-111111111111'::uuid);
  if jsonb_array_length(history) <> 4 then
    raise exception 'Expected 2 completed sessions and 2 legacy groups, got %: %', jsonb_array_length(history), history;
  end if;

  if exists (
    select 1 from jsonb_array_elements(history) item
    where item->>'program_name' = 'Чужая тренировка'
  ) then
    raise exception 'History leaked another user diary entry';
  end if;

  if exists (
    select 1 from jsonb_array_elements(history) item
    where item->>'id' = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  ) then
    raise exception 'Active workout must not appear in completed history';
  end if;

  select item into legacy_group
  from jsonb_array_elements(history) item
  where item->>'id' = 'legacy:30000000-0000-4000-8000-000000000001';
  if legacy_group is null or legacy_group->>'legacy' is distinct from 'true'
     or legacy_group->>'set_count' <> '2'
     or jsonb_array_length(legacy_group->'exercises') <> 1 then
    raise exception 'Legacy grouped diary entry was not reconstructed correctly: %', legacy_group;
  end if;

  select item into legacy_single
  from jsonb_array_elements(history) item
  where item->>'id' = 'legacy:10000000-0000-4000-8000-000000000005';
  if legacy_single is null or legacy_single->>'set_count' <> '1' then
    raise exception 'Legacy row without session_id was not retained: %', legacy_single;
  end if;

  if (select item->>'set_count' from jsonb_array_elements(history) item
      where item->>'id' = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> '2' then
    raise exception 'Current session set aggregation is incorrect';
  end if;

  insert into public.workout_sessions(id,user_id,program_name,workout_date,started_at,finished_at)
  select
    ('dddddddd-dddd-4ddd-8ddd-' || lpad(g.i::text,12,'0'))::uuid,
    '11111111-1111-4111-8111-111111111111'::uuid,
    'Проверка лимита',
    date '2026-12-26',
    timestamptz '2026-12-26 00:00:00+00' + make_interval(mins => g.i),
    timestamptz '2026-12-26 00:30:00+00' + make_interval(mins => g.i)
  from generate_series(1,51) as g(i)
  on conflict (id) do nothing;

  history := public.sasha_up_miniapp_history('11111111-1111-4111-8111-111111111111'::uuid);
  if jsonb_array_length(history) <> 50 then
    raise exception 'History must return exactly the latest 50 items, got %', jsonb_array_length(history);
  end if;
end;
$$;
reset role;

do $$
begin
  if has_function_privilege('anon','public.sasha_up_miniapp_history(uuid)','EXECUTE')
     or has_function_privilege('authenticated','public.sasha_up_miniapp_history(uuid)','EXECUTE') then
    raise exception 'Browser roles unexpectedly can execute the history RPC';
  end if;
  if not has_function_privilege('service_role','public.sasha_up_miniapp_history(uuid)','EXECUTE') then
    raise exception 'service_role cannot execute the history RPC';
  end if;
  if not exists (select 1 from pg_indexes where schemaname='public' and indexname='workout_sessions_history_user_started_idx')
     or not exists (select 1 from pg_indexes where schemaname='public' and indexname='workout_logs_legacy_history_user_date_idx') then
    raise exception 'History supporting indexes are missing';
  end if;
end;
$$;

select 'Mini App history SQL integration checks passed.' as result;
SQL
