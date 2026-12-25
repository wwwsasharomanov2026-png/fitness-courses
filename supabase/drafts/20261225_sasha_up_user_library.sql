-- SASHA UP per-account Mini App library.
-- Draft only: apply after review; never run automatically against production.

create table if not exists public.sasha_up_user_library (
  user_id uuid primary key references auth.users(id) on delete cascade,
  custom_workout_plans jsonb not null default '[]'::jsonb,
  favorite_exercises jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  constraint sasha_up_user_library_plans_array
    check (jsonb_typeof(custom_workout_plans) = 'array'),
  constraint sasha_up_user_library_favorites_array
    check (jsonb_typeof(favorite_exercises) = 'array'),
  constraint sasha_up_user_library_payload_size
    check (octet_length(custom_workout_plans::text) + octet_length(favorite_exercises::text) <= 100000),
  constraint sasha_up_user_library_plans_count
    check (case when jsonb_typeof(custom_workout_plans) = 'array' then jsonb_array_length(custom_workout_plans) <= 50 else false end),
  constraint sasha_up_user_library_favorites_count
    check (case when jsonb_typeof(favorite_exercises) = 'array' then jsonb_array_length(favorite_exercises) <= 100 else false end)
);

alter table public.sasha_up_user_library enable row level security;

-- This table is accessed only through the Telegram-authenticated Edge Function.
-- The service role bypasses RLS; no browser role receives table privileges.
revoke all on table public.sasha_up_user_library from public, anon, authenticated;
grant select, insert, update, delete on table public.sasha_up_user_library to service_role;

comment on table public.sasha_up_user_library is
  'Private per-account Mini App plans and exercise favorites; access via Telegram-validated Edge Function only.';
