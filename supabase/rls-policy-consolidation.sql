-- Consolidate overlapping permissive policies while preserving paid-content and admin workflows.
-- Admins retain read access and required writes; order deletion is no longer granted by RLS.

begin;

-- Orders: one read policy, one admin update policy, and existing own-pending insert policy.
drop policy if exists "admins read all orders" on public.orders;
drop policy if exists "admins update orders" on public.orders;
drop policy if exists "users read own orders" on public.orders;

create policy "users and admins read orders"
  on public.orders for select to authenticated
  using ((select auth.uid()) = user_id or public.is_form_admin());

create policy "admins update orders"
  on public.orders for update to authenticated
  using (public.is_form_admin())
  with check (public.is_form_admin());

-- Program content: one read policy for paid customers and admins; admin writes stay explicit.
drop policy if exists "admins manage program content" on public.program_content;
drop policy if exists "paid users read program content" on public.program_content;

create policy "admins and paid users read program content"
  on public.program_content for select to authenticated
  using (
    public.is_form_admin()
    or exists (
      select 1
      from public.orders
      where orders.user_id = (select auth.uid())
        and orders.program_id = program_content.program_id
        and orders.status = 'paid'
    )
  );

create policy "admins insert program content"
  on public.program_content for insert to authenticated
  with check (public.is_form_admin());

create policy "admins update program content"
  on public.program_content for update to authenticated
  using (public.is_form_admin())
  with check (public.is_form_admin());

create policy "admins delete program content"
  on public.program_content for delete to authenticated
  using (public.is_form_admin());

-- Programs: anonymous visitors see published rows; authenticated admins also see drafts.
drop policy if exists "admins manage programs" on public.programs;
drop policy if exists "published programs are visible" on public.programs;

create policy "published programs visible to guests"
  on public.programs for select to anon
  using (is_published = true);

create policy "published programs and admin programs visible"
  on public.programs for select to authenticated
  using (is_published = true or public.is_form_admin());

create policy "admins insert programs"
  on public.programs for insert to authenticated
  with check (public.is_form_admin());

create policy "admins update programs"
  on public.programs for update to authenticated
  using (public.is_form_admin())
  with check (public.is_form_admin());

create policy "admins delete programs"
  on public.programs for delete to authenticated
  using (public.is_form_admin());

commit;
