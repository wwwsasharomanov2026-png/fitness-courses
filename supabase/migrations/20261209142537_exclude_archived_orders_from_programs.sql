-- Archived test orders must not grant access to unpublished program metadata.
drop policy if exists "published programs and paid owners visible" on public.programs;
create policy "published programs and paid owners visible"
  on public.programs
  for select
  to authenticated
  using (
    is_published = true
    or public.is_form_admin()
    or exists (
      select 1
      from public.orders
      where orders.user_id = (select auth.uid())
        and orders.program_id = programs.id
        and orders.status = 'paid'
        and orders.archived_at is null
    )
  );
