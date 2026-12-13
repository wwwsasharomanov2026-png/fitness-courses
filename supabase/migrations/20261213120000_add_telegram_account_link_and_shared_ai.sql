-- Shared identity and conversation foundation for SASHA UP website + Telegram.
begin;

create table if not exists public.sasha_up_telegram_link_codes (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  check (expires_at > created_at)
);
create index if not exists sasha_up_telegram_link_codes_user_idx
  on public.sasha_up_telegram_link_codes(user_id, created_at desc);

create table if not exists public.sasha_up_telegram_accounts (
  telegram_user_id bigint primary key,
  chat_id bigint not null unique,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  linked_at timestamptz not null default now()
);
create table if not exists public.sasha_up_member_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  goal text,
  experience text,
  training_place text,
  preferred_days text,
  notes text,
  updated_at timestamptz not null default now()
);
create table if not exists public.sasha_up_ai_conversations (
  user_id uuid primary key references auth.users(id) on delete cascade,
  messages jsonb not null default '[]'::jsonb
    check (jsonb_typeof(messages) = 'array')
    check (octet_length(messages::text) <= 100000),
  updated_at timestamptz not null default now()
);

alter table public.sasha_up_telegram_link_codes enable row level security;
alter table public.sasha_up_telegram_accounts enable row level security;
alter table public.sasha_up_member_profiles enable row level security;
alter table public.sasha_up_ai_conversations enable row level security;
revoke all on public.sasha_up_telegram_link_codes from public, anon, authenticated;
revoke all on public.sasha_up_telegram_accounts from public, anon, authenticated;
revoke all on public.sasha_up_member_profiles from public, anon, authenticated;
revoke all on public.sasha_up_ai_conversations from public, anon, authenticated;

-- The Telegram Edge Function uses the service role for its server-side sync.
grant select, update on public.sasha_up_telegram_link_codes to service_role;
grant select, insert, update on public.sasha_up_telegram_accounts to service_role;
grant select, insert, update on public.sasha_up_member_profiles to service_role;
grant select, insert, update on public.sasha_up_ai_conversations to service_role;

-- The signed-in website may read only the current member's own profile.
grant select on public.sasha_up_member_profiles to authenticated;
drop policy if exists sasha_up_member_profiles_select_own on public.sasha_up_member_profiles;
create policy sasha_up_member_profiles_select_own
  on public.sasha_up_member_profiles
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.create_sasha_up_telegram_link_code(p_code text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_code is null or p_code !~ '^[0-9a-f]{48}$' then raise exception 'Invalid link code'; end if;
  delete from public.sasha_up_telegram_link_codes
    where user_id = v_user_id or expires_at < now() or consumed_at is not null;
  insert into public.sasha_up_telegram_link_codes(token_hash,user_id,expires_at)
    values (encode(extensions.digest(p_code,'sha256'),'hex'),v_user_id,now()+interval '10 minutes');
end;
$$;
revoke all on function public.create_sasha_up_telegram_link_code(text) from public, anon;
grant execute on function public.create_sasha_up_telegram_link_code(text) to authenticated;
commit;
