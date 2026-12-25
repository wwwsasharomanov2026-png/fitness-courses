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
create table public.sasha_up_fitness_knowledge (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  title text not null,
  content text not null,
  keywords text[] not null default '{}',
  priority integer not null default 100,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.sasha_up_fitness_knowledge(category,title,content,keywords,priority,is_active)
values ('supplements','Креатин','Старая краткая заметка.',array['креатин','моногидрат'],40,true);
SQL

psql -v ON_ERROR_STOP=1 -f supabase/drafts/20261225_fitness_knowledge_expansion.sql
psql -v ON_ERROR_STOP=1 <<'SQL'
do $$
declare
  item_count integer;
  creatine_text text;
begin
  select count(*) into item_count
  from public.sasha_up_fitness_knowledge
  where title in (
    'Креатин',
    'Белок и протеин',
    'Тренировки для женщин',
    'Кроссфит и масштабирование нагрузки',
    'Снижение нагрузки и разгрузочная неделя'
  );
  if item_count <> 5 then
    raise exception 'Expected five knowledge records after first run, got %', item_count;
  end if;

  select content into creatine_text
  from public.sasha_up_fitness_knowledge
  where title='Креатин' and category='supplements';
  if lower(creatine_text) not like lower('%20 г в сутки 5–7 дней%')
     or lower(creatine_text) not like lower('%3–5 г ежедневно%')
     or lower(creatine_text) not like lower('%загрузка необязательна%') then
    raise exception 'Creatine protocol content is incomplete';
  end if;
end;
$$;
SQL

psql -v ON_ERROR_STOP=1 -f supabase/drafts/20261225_fitness_knowledge_expansion.sql
psql -v ON_ERROR_STOP=1 <<'SQL'
do $$
declare
  item_count integer;
begin
  select count(*) into item_count
  from public.sasha_up_fitness_knowledge
  where title in (
    'Креатин',
    'Белок и протеин',
    'Тренировки для женщин',
    'Кроссфит и масштабирование нагрузки',
    'Снижение нагрузки и разгрузочная неделя'
  );
  if item_count <> 5 then
    raise exception 'Draft is not idempotent: expected five records after rerun, got %', item_count;
  end if;
end;
$$;

select 'Fitness knowledge expansion SQL checks passed.' as result;
SQL
