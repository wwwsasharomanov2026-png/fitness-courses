-- Preserve access for existing buyers when a program is unpublished.
-- Guests still see published programs only; authenticated users see drafts only
-- when they are admins or have a paid order for that exact program.

begin;

drop policy if exists "published programs and admin programs visible" on public.programs;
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
        and orders.status = 'paid' and orders.archived_at is null
    )
  );

commit;
