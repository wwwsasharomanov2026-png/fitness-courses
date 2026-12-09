-- Preserve test orders as an auditable history without treating them as live purchases.
alter table public.orders add column if not exists archived_at timestamptz;
comment on column public.orders.archived_at is 'When set, the order is retained for history but excluded from active orders and purchase access.';
-- The owner confirmed that all orders currently in this test database are test records.
update public.orders set archived_at = now() where archived_at is null;
create index if not exists orders_archived_created_idx on public.orders (archived_at, created_at desc);
