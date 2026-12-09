-- Prevent duplicate active orders when checkout is submitted from multiple tabs or retried concurrently.
-- Rejected and archived orders remain available in history and do not block a new purchase.

begin;

create unique index if not exists orders_one_active_purchase_per_user_program_idx
  on public.orders (user_id, program_id)
  where archived_at is null
    and status in ('pending', 'paid');

comment on index public.orders_one_active_purchase_per_user_program_idx is
  'Allows at most one active pending or paid order per user and program.';

commit;
