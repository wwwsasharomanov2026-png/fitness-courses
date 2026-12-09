begin;

-- All application objects in this trigger are schema-qualified; no search path is needed.
alter function public.form_set_order_amount_from_program()
  set search_path = '';

commit;
