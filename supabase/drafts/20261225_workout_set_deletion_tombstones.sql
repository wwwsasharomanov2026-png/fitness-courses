alter table public.sasha_up_miniapp_set_events add column deleted_at timestamptz, add column deleted_log_id uuid;
update public.sasha_up_miniapp_set_events set deleted_at=now() where workout_log_id is null;
create index sasha_up_set_events_log_lookup_idx on public.sasha_up_miniapp_set_events(workout_log_id) where workout_log_id is not null;
create index sasha_up_set_events_deleted_lookup_idx on public.sasha_up_miniapp_set_events(user_id,workout_session_id,deleted_log_id) where deleted_log_id is not null;
create table public.sasha_up_miniapp_set_deletions (
 user_id uuid not null references auth.users(id) on delete cascade,
 workout_session_id uuid not null references public.workout_sessions(id) on delete cascade,
 workout_log_id uuid not null,deleted_at timestamptz not null default now(),primary key(user_id,workout_session_id,workout_log_id));
alter table public.sasha_up_miniapp_set_deletions enable row level security;
revoke all on public.sasha_up_miniapp_set_deletions from public,anon,authenticated,service_role;
create function public.sasha_up_mark_deleted_miniapp_set() returns trigger language plpgsql security definer set search_path = '' as $function$
begin
 update public.sasha_up_miniapp_set_events set deleted_at=coalesce(deleted_at,now()),deleted_log_id=coalesce(deleted_log_id,old.id),workout_log_id=null
 where workout_log_id=old.id and user_id=old.user_id and workout_session_id is not distinct from old.workout_session_id;
 return old;
end;$function$;
revoke all on function public.sasha_up_mark_deleted_miniapp_set() from public,anon,authenticated,service_role;
create trigger workout_logs_mark_miniapp_set_deleted before delete on public.workout_logs for each row execute function public.sasha_up_mark_deleted_miniapp_set();
create or replace function public.sasha_up_miniapp_save_set(p_user_id uuid,p_client_set_id uuid,p_workout_session_id uuid,p_exercise text,p_set_number integer,p_reps integer,p_weight_kg numeric)
returns jsonb language plpgsql security invoker set search_path = '' as $function$
declare v_event public.sasha_up_miniapp_set_events%rowtype;v_session public.workout_sessions%rowtype;v_log public.workout_logs%rowtype;v_inserted integer := 0;
begin
 if p_user_id is null or p_client_set_id is null or p_workout_session_id is null or p_exercise is null or char_length(trim(p_exercise)) not between 1 and 120 or p_set_number is null or p_set_number not between 1 and 30 or p_reps is null or p_reps not between 1 and 100 or (p_weight_kg is not null and (p_weight_kg::text in ('NaN','Infinity','-Infinity') or p_weight_kg<0 or p_weight_kg>2000)) then raise exception 'Invalid set data';end if;
 select * into v_session from public.workout_sessions where id=p_workout_session_id and user_id=p_user_id for update;
 if not found then return jsonb_build_object('status','not_found');end if;
 if v_session.finished_at is null then
  insert into public.sasha_up_miniapp_set_events(user_id,client_set_id,workout_session_id) values(p_user_id,p_client_set_id,p_workout_session_id) on conflict(user_id,client_set_id) do nothing;
  get diagnostics v_inserted = row_count;
 end if;
 select * into v_event from public.sasha_up_miniapp_set_events where user_id=p_user_id and client_set_id=p_client_set_id for update;
 if not found then return jsonb_build_object('status','finished');end if;
 if v_event.workout_session_id is distinct from p_workout_session_id then return jsonb_build_object('status','conflict');end if;
 if v_event.deleted_at is not null or (v_inserted=0 and v_event.workout_log_id is null) then return jsonb_build_object('deleted',true);end if;
 if v_inserted=0 then
  select * into v_log from public.workout_logs where id=v_event.workout_log_id and user_id=p_user_id and workout_session_id=p_workout_session_id;
  if not found then return jsonb_build_object('deleted',true);end if;
  if v_log.exercise is distinct from trim(p_exercise) or v_log.set_number is distinct from p_set_number or v_log.reps is distinct from p_reps or v_log.weight_kg is distinct from p_weight_kg then return jsonb_build_object('status','conflict');end if;
  return jsonb_build_object('id',v_log.id,'exercise',v_log.exercise,'set_number',v_log.set_number,'reps',v_log.reps,'weight_kg',v_log.weight_kg);
 end if;
 insert into public.workout_logs(user_id,program_name,exercise,sets,reps,weight_kg,workout_date,session_id,set_number,workout_session_id) values(p_user_id,v_session.program_name,trim(p_exercise),1,p_reps,p_weight_kg,v_session.workout_date,p_client_set_id,p_set_number,p_workout_session_id) returning * into v_log;
 update public.sasha_up_miniapp_set_events set workout_log_id=v_log.id where id=v_event.id;
 return jsonb_build_object('id',v_log.id,'exercise',v_log.exercise,'set_number',v_log.set_number,'reps',v_log.reps,'weight_kg',v_log.weight_kg);
end;$function$;
revoke all on function public.sasha_up_miniapp_save_set(uuid,uuid,uuid,text,integer,integer,numeric) from public,anon,authenticated,service_role;
grant execute on function public.sasha_up_miniapp_save_set(uuid,uuid,uuid,text,integer,integer,numeric) to service_role;
create function public.sasha_up_miniapp_delete_set(p_user_id uuid,p_workout_session_id uuid,p_workout_log_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $function$
declare v_session public.workout_sessions%rowtype;v_deleted uuid;
begin
 if p_user_id is null or p_workout_session_id is null or p_workout_log_id is null then return jsonb_build_object('status','not_found');end if;
 select * into v_session from public.workout_sessions where id=p_workout_session_id and user_id=p_user_id for update;
 if not found then return jsonb_build_object('status','not_found');end if;
 if exists(select 1 from public.sasha_up_miniapp_set_deletions where user_id=p_user_id and workout_session_id=p_workout_session_id and workout_log_id=p_workout_log_id) or exists(select 1 from public.sasha_up_miniapp_set_events where user_id=p_user_id and workout_session_id=p_workout_session_id and deleted_log_id=p_workout_log_id) then return jsonb_build_object('status','already_deleted');end if;
 if v_session.finished_at is not null then return jsonb_build_object('status','finished');end if;
 delete from public.workout_logs where id=p_workout_log_id and user_id=p_user_id and workout_session_id=p_workout_session_id returning id into v_deleted;
 if not found then
  if exists(select 1 from public.sasha_up_miniapp_set_events where user_id=p_user_id and workout_session_id=p_workout_session_id and deleted_log_id=p_workout_log_id) then return jsonb_build_object('status','already_deleted');end if;
  return jsonb_build_object('status','not_found');
 end if;
 insert into public.sasha_up_miniapp_set_deletions(user_id,workout_session_id,workout_log_id) values(p_user_id,p_workout_session_id,v_deleted);
 return jsonb_build_object('status','deleted');
end;$function$;
revoke all on function public.sasha_up_miniapp_delete_set(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.sasha_up_miniapp_delete_set(uuid,uuid,uuid) to service_role;
notify pgrst,'reload schema';
