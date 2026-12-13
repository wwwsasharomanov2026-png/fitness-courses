-- Draft migration for SASHA UP Telegram Mini App.
-- Not applied to the live database.
create table if not exists public.sasha_up_miniapp_set_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_set_id uuid not null,
  workout_session_id uuid not null references public.workout_sessions(id) on delete cascade,
  workout_log_id uuid references public.workout_logs(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, client_set_id)
);
alter table public.sasha_up_miniapp_set_events enable row level security;

create table if not exists public.sasha_up_notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  training boolean not null default true,
  achievements boolean not null default true,
  habits boolean not null default true,
  messages boolean not null default true,
  quiet_hours_start time,
  quiet_hours_end time,
  timezone text not null default 'Europe/Madrid',
  updated_at timestamptz not null default now()
);
alter table public.sasha_up_notification_preferences enable row level security;

-- Access is intended only through the Telegram-validated server-side Edge Function.
-- No anon/authenticated table policies are created in this migration.
