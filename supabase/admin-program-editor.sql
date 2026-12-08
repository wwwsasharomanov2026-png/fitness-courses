-- SASHA ROMANOV × FORM — защищённый редактор программ
-- Выполни этот файл ОДИН РАЗ в Supabase → SQL Editor.
-- Доступ к функциям имеют только вошедшие администраторы, для которых is_form_admin() возвращает true.
begin;
create or replace function public.admin_get_program_content(p_program_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_content jsonb;
begin
  if auth.uid() is null or not public.is_form_admin() then
    raise exception 'Недостаточно прав для просмотра содержания программ' using errcode = '42501';
  end if;
  select pc.content into v_content from public.program_content pc where pc.program_id = p_program_id;
  return v_content;
end;
$$;
create or replace function public.admin_save_program_content(p_program_id uuid, p_content jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_week jsonb; v_bullet jsonb;
begin
  if auth.uid() is null or not public.is_form_admin() then
    raise exception 'Недостаточно прав для изменения программ' using errcode = '42501';
  end if;
  if not exists (select 1 from public.programs p where p.id = p_program_id) then
    raise exception 'Программа не найдена' using errcode = 'P0002';
  end if;
  if p_content is null or jsonb_typeof(p_content) is distinct from 'object' then
    raise exception 'Содержание должно быть JSON-объектом' using errcode = '22023';
  end if;
  if jsonb_typeof(p_content->'tag') is distinct from 'string' or length(trim(p_content->>'tag')) not between 1 and 100 then
    raise exception 'Метка программы должна содержать от 1 до 100 символов' using errcode = '22023';
  end if;
  if jsonb_typeof(p_content->'bullets') is distinct from 'array' or jsonb_array_length(p_content->'bullets') not between 1 and 8 then
    raise exception 'Нужно указать от 1 до 8 пунктов состава программы' using errcode = '22023';
  end if;
  for v_bullet in select value from jsonb_array_elements(p_content->'bullets') loop
    if jsonb_typeof(v_bullet) is distinct from 'string' or length(trim(v_bullet #>> '{}')) not between 1 and 180 then
      raise exception 'Каждый пункт должен содержать от 1 до 180 символов' using errcode = '22023';
    end if;
  end loop;
  if jsonb_typeof(p_content->'weeks') is distinct from 'array' or jsonb_array_length(p_content->'weeks') <> 4 then
    raise exception 'Программа должна содержать ровно четыре недели' using errcode = '22023';
  end if;
  for v_week in select value from jsonb_array_elements(p_content->'weeks') loop
    if jsonb_typeof(v_week) is distinct from 'array'
       or jsonb_array_length(v_week) <> 2
       or jsonb_typeof(v_week->0) is distinct from 'string'
       or jsonb_typeof(v_week->1) is distinct from 'string'
       or length(trim(v_week->>0)) not between 1 and 120
       or length(trim(v_week->>1)) not between 1 and 20000 then
      raise exception 'Каждая неделя должна содержать название и текст плана' using errcode = '22023';
    end if;
  end loop;
  update public.program_content set content = p_content where program_id = p_program_id;
  if not found then
    insert into public.program_content (program_id, content) values (p_program_id, p_content);
  end if;
  return p_content;
end;
$$;
revoke all on function public.admin_get_program_content(uuid) from public, anon;
revoke all on function public.admin_save_program_content(uuid, jsonb) from public, anon;
grant execute on function public.admin_get_program_content(uuid) to authenticated;
grant execute on function public.admin_save_program_content(uuid, jsonb) to authenticated;
commit;
