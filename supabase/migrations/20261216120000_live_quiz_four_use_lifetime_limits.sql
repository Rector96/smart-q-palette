-- Four lifetime Live Quiz uses per free account, tracked separately for hosts and players.
alter table public.profiles add column if not exists free_live_quiz_participations integer not null default 0;
alter table public.quiz_participants add column if not exists free_usage_consumed boolean not null default false;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.profiles'::regclass and conname='profiles_free_live_quiz_participations_nonnegative') then
    alter table public.profiles add constraint profiles_free_live_quiz_participations_nonnegative check (free_live_quiz_participations >= 0);
  end if;
end;
$$;

grant select (free_live_quiz_participations) on public.profiles to authenticated;
grant update (free_live_quiz_used, free_live_quiz_participations) on public.profiles to authenticated;

create or replace function private.guard_profile_privileged_fields()
returns trigger language plpgsql set search_path = '' as $guard$
begin
  -- Live Quiz allowances are admin-only; moderators must not be able to reset their own quotas.
  if (new.free_live_quiz_used is distinct from old.free_live_quiz_used
      or new.free_live_quiz_participations is distinct from old.free_live_quiz_participations) then
    if auth.uid() is null then
      if current_user not in ('service_role','postgres') then
        raise exception 'Only an administrator or trusted server may change Live Quiz allowances' using errcode='42501';
      end if;
    elsif not private.has_role(auth.uid(),'admin'::public.app_role) then
      raise exception 'Administrator access required to change Live Quiz allowances' using errcode='42501';
    end if;
  end if;

  -- Preserve the existing administrator/customer-care permissions for other protected profile fields.
  if (new.is_subscribed is distinct from old.is_subscribed
      or new.subscription_admin_override is distinct from old.subscription_admin_override
      or new.trial_count is distinct from old.trial_count) then
    if auth.uid() is null then
      if current_user not in ('service_role','postgres') then
        raise exception 'Only an administrator or trusted server may change subscription and trial fields' using errcode='42501';
      end if;
    elsif not (private.has_role(auth.uid(),'admin'::public.app_role) or private.has_role(auth.uid(),'moderator'::public.app_role)) then
      raise exception 'Administrator or customer-care access required to change subscription and trial fields' using errcode='42501';
    end if;
  end if;
  return new;
end;
$guard$;

drop trigger if exists profiles_guard_privileged_fields on public.profiles;
create trigger profiles_guard_privileged_fields
before update of is_subscribed,subscription_admin_override,trial_count,free_live_quiz_used,free_live_quiz_participations
on public.profiles for each row execute function private.guard_profile_privileged_fields();

create or replace function private.audit_live_quiz_usage_changes()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and (
     new.free_live_quiz_used is distinct from old.free_live_quiz_used
     or new.free_live_quiz_participations is distinct from old.free_live_quiz_participations
  ) then
    insert into public.admin_audit_logs(actor_user_id,action,target_user_id,details)
    values(auth.uid(),'user.live_quiz_limits_changed',new.user_id,jsonb_build_object(
      'old_host_uses',old.free_live_quiz_used,'new_host_uses',new.free_live_quiz_used,
      'old_participant_uses',old.free_live_quiz_participations,'new_participant_uses',new.free_live_quiz_participations,
      'source',case when auth.uid() is null then 'system' else 'admin' end
    ));
  end if;
  return new;
end;
$$;
revoke all on function private.audit_live_quiz_usage_changes() from public,anon,authenticated;
drop trigger if exists profiles_audit_live_quiz_usage on public.profiles;
create trigger profiles_audit_live_quiz_usage after update of free_live_quiz_used,free_live_quiz_participations
on public.profiles for each row execute function private.audit_live_quiz_usage_changes();

-- A use is consumed by the first saved answer in a room, never by opening a link,
-- entering a waiting room, refreshing, or answering subsequent questions in that room.
create or replace function private.consume_live_quiz_participation()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_already_consumed boolean;
begin
  select coalesce(free_usage_consumed,false) into v_already_consumed
  from public.quiz_participants where room_id=new.room_id and user_id=new.user_id for update;
  if not found then raise exception 'NOT_A_PARTICIPANT'; end if;
  if v_already_consumed then return new; end if;

  update public.profiles
  set free_live_quiz_participations = case when is_subscribed then free_live_quiz_participations else free_live_quiz_participations+1 end
  where user_id=new.user_id and (is_subscribed or free_live_quiz_participations<4);
  if not found then raise exception 'LIVE_QUIZ_PARTICIPANT_LIMIT_REACHED'; end if;

  update public.quiz_participants set free_usage_consumed=true where room_id=new.room_id and user_id=new.user_id;
  return new;
end;
$$;
revoke all on function private.consume_live_quiz_participation() from public,anon,authenticated;

drop trigger if exists quiz_answers_consume_live_quiz_participation on public.quiz_answers;
create trigger quiz_answers_consume_live_quiz_participation before insert on public.quiz_answers
for each row execute function private.consume_live_quiz_participation();
drop trigger if exists quiz_attempt_answers_consume_live_quiz_participation on public.quiz_attempt_answers;
create trigger quiz_attempt_answers_consume_live_quiz_participation before insert on public.quiz_attempt_answers
for each row execute function private.consume_live_quiz_participation();

-- Raise host room creation from two to four in every overload and rematch creation.
do $$
declare r record; v_definition text; v_updated text; v_changed boolean:=false;
begin
  for r in select p.oid,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in ('live_quiz_create_room_internal','live_quiz_rematch_room_internal')
  loop
    v_definition:=pg_get_functiondef(r.oid);
    v_updated:=replace(v_definition,'coalesce(v_profile.free_live_quiz_used, 0) >= 2','coalesce(v_profile.free_live_quiz_used, 0) >= 4');
    v_updated:=replace(v_updated,'coalesce(v_profile.free_live_quiz_used,0)>=2','coalesce(v_profile.free_live_quiz_used,0)>=4');
    if v_updated<>v_definition then execute v_updated; v_changed:=true;
    elsif position('free_live_quiz_used' in v_definition)>0 and (position('>= 2' in v_definition)>0 or position('>=2' in v_definition)>0) then
      raise exception 'Could not safely update Live Quiz host limit in %',r.proname;
    end if;
  end loop;
  if not v_changed then raise exception 'No Live Quiz host quota functions were updated'; end if;
end;
$$;

create or replace function public.admin_reset_live_quiz_limits(_target_user_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null or not private.has_role(auth.uid(),'admin'::public.app_role) then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if _target_user_id is null then raise exception 'A target user is required' using errcode='22004'; end if;
  update public.profiles set free_live_quiz_used=0,free_live_quiz_participations=0 where user_id=_target_user_id;
  if not found then raise exception 'User profile not found' using errcode='P0002'; end if;
  return jsonb_build_object('host_uses',0,'participant_uses',0);
end;
$$;
revoke all on function public.admin_reset_live_quiz_limits(uuid) from public,anon;
grant execute on function public.admin_reset_live_quiz_limits(uuid) to authenticated;
