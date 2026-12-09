-- Harden role checks and admin RPCs without weakening existing row-level access.
-- Apply to the live Supabase project after reviewing this change.

begin;

-- Let a signed-in user read only their own role row. No write policy is added.
grant select on table public.user_roles to authenticated;
drop policy if exists "users read own role" on public.user_roles;
create policy "users read own role"
  on public.user_roles
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Public program listing must not call the admin-only role helper.
-- Admins retain access to unpublished programs through "admins manage programs".
drop policy if exists "published programs are visible" on public.programs;
create policy "published programs are visible"
  on public.programs
  for select
  to anon, authenticated
  using (is_published = true);

-- This helper only checks the caller's own role row, so it does not need
-- SECURITY DEFINER. RLS on user_roles enforces the row boundary.
create or replace function public.is_form_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select exists (
    select 1
    from public.user_roles
    where user_id = (select auth.uid())
      and role = 'admin'
  );
$function$;

revoke all on function public.is_form_admin() from public, anon;
grant execute on function public.is_form_admin() to authenticated;

-- The admin RPCs already validate the caller and all input. Their table
-- grants and admin-only RLS policies are sufficient; they must not bypass RLS.
alter function public.admin_get_program_content(uuid) security invoker;
alter function public.admin_get_program_content(uuid) set search_path = '';
alter function public.admin_save_program_content(uuid, jsonb) security invoker;
alter function public.admin_save_program_content(uuid, jsonb) set search_path = '';

revoke all on function public.admin_get_program_content(uuid) from public, anon;
revoke all on function public.admin_save_program_content(uuid, jsonb) from public, anon;
grant execute on function public.admin_get_program_content(uuid) to authenticated;
grant execute on function public.admin_save_program_content(uuid, jsonb) to authenticated;

-- Correct the latent typo in the fallback status. The order trigger still
-- enforces pending on every client insert.
alter table public.orders alter column status set default 'pending';

commit;
