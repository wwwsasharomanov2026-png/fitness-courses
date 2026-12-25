-- Draft only. Do not apply to production until separately reviewed and approved.
-- Opaque Telegram Mini App sessions with atomic refresh-token rotation.

create table if not exists public.sasha_up_miniapp_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  telegram_user_id bigint not null check (telegram_user_id > 0),
  access_token_hash text not null unique
    check (access_token_hash ~ '^[0-9a-f]{64}$'),
  current_refresh_token_hash text not null unique
    check (current_refresh_token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  access_expires_at timestamptz not null,
  idle_expires_at timestamptz not null,
  absolute_expires_at timestamptz not null,
  revoked_at timestamptz,
  revoke_reason text,
  refresh_generation bigint not null default 0 check (refresh_generation >= 0),
  constraint sasha_up_session_expiry_order
    check (created_at <= access_expires_at
       and created_at <= idle_expires_at
       and created_at <= absolute_expires_at
       and idle_expires_at <= absolute_expires_at)
);

create index if not exists sasha_up_miniapp_sessions_user_active_idx
  on public.sasha_up_miniapp_sessions(user_id, absolute_expires_at)
  where revoked_at is null;

create table if not exists public.sasha_up_miniapp_refresh_tokens (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  session_id uuid not null references public.sasha_up_miniapp_sessions(id) on delete cascade,
  generation bigint not null check (generation >= 0),
  issued_at timestamptz not null default now(),
  consumed_at timestamptz,
  unique (session_id, generation)
);

create index if not exists sasha_up_miniapp_refresh_tokens_session_idx
  on public.sasha_up_miniapp_refresh_tokens(session_id, generation desc);

alter table public.sasha_up_miniapp_sessions enable row level security;
alter table public.sasha_up_miniapp_refresh_tokens enable row level security;

revoke all on table public.sasha_up_miniapp_sessions from public, anon, authenticated;
revoke all on table public.sasha_up_miniapp_refresh_tokens from public, anon, authenticated;
grant select, insert, update, delete on table public.sasha_up_miniapp_sessions to service_role;
grant select, insert, update, delete on table public.sasha_up_miniapp_refresh_tokens to service_role;

create or replace function public.sasha_up_miniapp_create_session(
  p_user_id uuid,
  p_telegram_user_id bigint,
  p_access_token_hash text,
  p_refresh_token_hash text,
  p_access_expires_at timestamptz,
  p_idle_expires_at timestamptz,
  p_absolute_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_session_id uuid;
begin
  if p_user_id is null or p_telegram_user_id is null or p_telegram_user_id <= 0
     or p_access_token_hash !~ '^[0-9a-f]{64}$'
     or p_refresh_token_hash !~ '^[0-9a-f]{64}$'
     or p_access_token_hash = p_refresh_token_hash then
    raise exception 'invalid_session_input' using errcode = '22023';
  end if;

  if p_access_expires_at <= now()
     or p_access_expires_at > now() + interval '20 minutes'
     or p_idle_expires_at <= now()
     or p_idle_expires_at > now() + interval '24 hours'
     or p_absolute_expires_at <= now()
     or p_absolute_expires_at > now() + interval '24 hours'
     or p_access_expires_at > p_absolute_expires_at
     or p_idle_expires_at > p_absolute_expires_at then
    raise exception 'invalid_session_expiry' using errcode = '22023';
  end if;

  insert into public.sasha_up_miniapp_sessions (
    user_id, telegram_user_id, access_token_hash, current_refresh_token_hash,
    access_expires_at, idle_expires_at, absolute_expires_at
  ) values (
    p_user_id, p_telegram_user_id, p_access_token_hash, p_refresh_token_hash,
    p_access_expires_at, p_idle_expires_at, p_absolute_expires_at
  )
  returning id into v_session_id;

  insert into public.sasha_up_miniapp_refresh_tokens(token_hash, session_id, generation)
  values (p_refresh_token_hash, v_session_id, 0);

  return jsonb_build_object('ok', true, 'session_id', v_session_id);
end;
$function$;

create or replace function public.sasha_up_miniapp_rotate_session(
  p_session_id uuid,
  p_old_refresh_token_hash text,
  p_new_access_token_hash text,
  p_new_refresh_token_hash text,
  p_access_expires_at timestamptz,
  p_idle_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_session public.sasha_up_miniapp_sessions%rowtype;
  v_token public.sasha_up_miniapp_refresh_tokens%rowtype;
  v_now timestamptz := now();
begin
  if p_session_id is null
     or p_old_refresh_token_hash !~ '^[0-9a-f]{64}$'
     or p_new_access_token_hash !~ '^[0-9a-f]{64}$'
     or p_new_refresh_token_hash !~ '^[0-9a-f]{64}$'
     or p_new_access_token_hash = p_new_refresh_token_hash then
    raise exception 'invalid_refresh_input' using errcode = '22023';
  end if;

  select * into v_session
  from public.sasha_up_miniapp_sessions
  where id = p_session_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'invalid_session');
  end if;

  select * into v_token
  from public.sasha_up_miniapp_refresh_tokens
  where token_hash = p_old_refresh_token_hash
    and session_id = p_session_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'invalid_refresh');
  end if;

  if v_token.consumed_at is not null then
    update public.sasha_up_miniapp_sessions
    set revoked_at = coalesce(revoked_at, v_now),
        revoke_reason = coalesce(revoke_reason, 'refresh_token_reuse')
    where id = p_session_id;
    return jsonb_build_object('ok', false, 'reason', 'refresh_reuse_detected');
  end if;

  if v_session.revoked_at is not null
     or v_session.idle_expires_at <= v_now
     or v_session.absolute_expires_at <= v_now
     or v_session.current_refresh_token_hash <> p_old_refresh_token_hash then
    return jsonb_build_object('ok', false, 'reason', 'session_expired');
  end if;

  if p_new_access_token_hash = v_session.access_token_hash
     or p_new_refresh_token_hash = p_old_refresh_token_hash
     or p_access_expires_at <= v_now
     or p_access_expires_at > v_now + interval '20 minutes'
     or p_idle_expires_at <= v_now
     or p_idle_expires_at > v_now + interval '24 hours'
     or p_access_expires_at > v_session.absolute_expires_at
     or p_idle_expires_at > v_session.absolute_expires_at then
    raise exception 'invalid_rotated_session_expiry_or_token' using errcode = '22023';
  end if;

  update public.sasha_up_miniapp_refresh_tokens
  set consumed_at = v_now
  where token_hash = p_old_refresh_token_hash
    and consumed_at is null;

  if not found then
    update public.sasha_up_miniapp_sessions
    set revoked_at = coalesce(revoked_at, v_now),
        revoke_reason = coalesce(revoke_reason, 'refresh_token_reuse')
    where id = p_session_id;
    return jsonb_build_object('ok', false, 'reason', 'refresh_reuse_detected');
  end if;

  insert into public.sasha_up_miniapp_refresh_tokens(
    token_hash, session_id, generation
  ) values (
    p_new_refresh_token_hash, p_session_id, v_session.refresh_generation + 1
  );

  update public.sasha_up_miniapp_sessions
  set access_token_hash = p_new_access_token_hash,
      current_refresh_token_hash = p_new_refresh_token_hash,
      access_expires_at = p_access_expires_at,
      idle_expires_at = least(p_idle_expires_at, absolute_expires_at),
      last_used_at = v_now,
      refresh_generation = refresh_generation + 1
  where id = p_session_id;

  return jsonb_build_object(
    'ok', true,
    'session_id', p_session_id,
    'user_id', v_session.user_id,
    'access_expires_at', p_access_expires_at,
    'idle_expires_at', least(p_idle_expires_at, v_session.absolute_expires_at),
    'absolute_expires_at', v_session.absolute_expires_at,
    'refresh_generation', v_session.refresh_generation + 1
  );
end;
$function$;

create or replace function public.sasha_up_miniapp_revoke_session(
  p_session_id uuid,
  p_reason text default 'user_logout'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_session_id is null then
    raise exception 'invalid_session_id' using errcode = '22023';
  end if;

  update public.sasha_up_miniapp_sessions
  set revoked_at = coalesce(revoked_at, now()),
      revoke_reason = coalesce(revoke_reason, left(coalesce(p_reason, 'user_logout'), 64))
  where id = p_session_id;

  return jsonb_build_object('ok', true);
end;
$function$;

revoke all on function public.sasha_up_miniapp_create_session(uuid,bigint,text,text,timestamptz,timestamptz,timestamptz) from public, anon, authenticated;
revoke all on function public.sasha_up_miniapp_rotate_session(uuid,text,text,text,timestamptz,timestamptz) from public, anon, authenticated;
revoke all on function public.sasha_up_miniapp_revoke_session(uuid,text) from public, anon, authenticated;
grant execute on function public.sasha_up_miniapp_create_session(uuid,bigint,text,text,timestamptz,timestamptz,timestamptz) to service_role;
grant execute on function public.sasha_up_miniapp_rotate_session(uuid,text,text,text,timestamptz,timestamptz) to service_role;
grant execute on function public.sasha_up_miniapp_revoke_session(uuid,text) to service_role;
