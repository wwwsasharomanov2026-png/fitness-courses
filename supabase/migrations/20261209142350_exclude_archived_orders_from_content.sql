-- Archived test orders must not grant access to paid program content.
drop policy if exists "admins and paid users read program content" on public.program_content;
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
        and orders.archived_at is null
    )
  );
