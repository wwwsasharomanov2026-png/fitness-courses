-- Enforce the manual payment state machine at the database boundary.
-- Admin RLS remains the authorization gate; this trigger prevents stale/replayed
-- updates and edits to the financial identity of an existing order.
create or replace function public.form_guard_order_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.archived_at is not null then
    raise exception 'Archived orders are immutable';
  end if;

  if new.id is distinct from old.id
     or new.user_id is distinct from old.user_id
     or new.program_id is distinct from old.program_id
     or new.amount is distinct from old.amount
     or new.currency is distinct from old.currency
     or new.created_at is distinct from old.created_at
     or new.archived_at is distinct from old.archived_at then
    raise exception 'Order identity and price fields are immutable';
  end if;

  if old.status <> 'pending' then
    raise exception 'Only pending orders can change status';
  end if;

  if new.status not in ('paid', 'rejected') then
    raise exception 'Pending orders can only become paid or rejected';
  end if;

  if new.status = 'paid' then
    if new.confirmed_at is null
       or new.confirmed_by is distinct from auth.uid() then
      raise exception 'Paid orders require confirmation by the current administrator';
    end if;
  elsif new.confirmed_at is not null or new.confirmed_by is not null then
    raise exception 'Rejected orders cannot carry payment confirmation metadata';
  end if;

  return new;
end;
$$;

revoke all on function public.form_guard_order_update() from public, anon, authenticated;

drop trigger if exists orders_guard_update on public.orders;
create trigger orders_guard_update
before update on public.orders
for each row execute function public.form_guard_order_update();

comment on function public.form_guard_order_update() is
  'Allows only pending-to-paid/rejected transitions; locks archived orders and immutable order identity/price fields.';
