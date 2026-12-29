-- Four lifetime Live Quiz participation uses per free account.
-- Host room-creation limits are intentionally unchanged.

alter table public.profiles
  add column if not exists free_live_quiz_participations integer not null default 0;

alter table public.quiz_participants
  add column if not exists free_usage_consumed boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.profiles'::regclass
      and conname='profiles_free_live_quiz_participations_nonnegative'
  ) then
    alter table public.profiles
      add constraint profiles_free_live_quiz_participations_nonnegative
      check (free_live_quiz_participations >= 0);
  end if;
end;
$$;

grant select (free_live_quiz_participations) on public.profiles to authenticated;
grant update (free_live_quiz_participations) on public.profiles to authenticated;

-- Clients may update participant presence, but cannot forge or clear the quota idempotency flag.
create or replace function private.guard_live_quiz_participant_usage_flag()
returns trigger language plpgsql set search_path = '' as $participant_guard$
begin
  if TG_OP = 'INSERT' then
    if coalesce(new.free_usage_consumed,false)
       and current_user not in ('service_role','postgres') then
      raise exception 'Only the trusted server may set the Live Quiz usage flag' using errcode='42501';
    end if;
  elsif new.free_usage_consumed is distinct from old.free_usage_consumed
        and current_user not in ('service_role','postgres') then
    raise exception 'Only the trusted server may change the Live Quiz usage flag' using errcode='42501';
  end if;
  return new;
end;
$participant_guard$;
revoke all on function private.guard_live_quiz_participant_usage_flag() from public,anon,authenticated;

drop trigger if exists quiz_participants_guard_usage_flag on public.quiz_participants;
create trigger quiz_participants_guard_usage_flag
  before insert or update on public.quiz_participants
  for each row execute function private.guard_live_quiz_participant_usage_flag();

create or replace function private.guard_profile_privileged_fields()
returns trigger language plpgsql set search_path = '' as $guard$
begin
  -- Only administrators and trusted server functions may change the participant allowance.
  if new.free_live_quiz_participations is distinct from old.free_live_quiz_participations
     and current_user not in ('service_role','postgres')
     and (auth.uid() is null or not private.has_role(auth.uid(),'admin'::public.app_role)) then
    raise exception 'Administrator or trusted server access required to change Live Quiz participant allowances' using errcode='42501';
  end if;

  -- Preserve existing administrator/customer-care permissions for other protected profile fields.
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
  before update of is_subscribed,subscription_admin_override,trial_count,free_live_quiz_participations
  on public.profiles
  for each row execute function private.guard_profile_privileged_fields();

create or replace function private.audit_live_quiz_participation_resets()
returns trigger language plpgsql security definer set search_path = '' as $audit$
begin
  if auth.uid() is not null
     and old.free_live_quiz_participations > 0
     and new.free_live_quiz_participations = 0 then
    insert into public.admin_audit_logs(actor_user_id,action,target_user_id,details)
    values(
      auth.uid(),
      'user.live_quiz_participations_reset',
      new.user_id,
      jsonb_build_object(
        'old_participant_uses',old.free_live_quiz_participations,
        'new_participant_uses',new.free_live_quiz_participations,
        'source','admin'
      )
    );
  end if;
  return new;
end;
$audit$;
revoke all on function private.audit_live_quiz_participation_resets() from public,anon,authenticated;

drop trigger if exists profiles_audit_live_quiz_participation_resets on public.profiles;
create trigger profiles_audit_live_quiz_participation_resets
  after update of free_live_quiz_participations on public.profiles
  for each row execute function private.audit_live_quiz_participation_resets();

-- Count one play on the participant's first saved answer in a room. Opening a link,
-- joining a waiting room, refreshing, or answering more questions in the same room is free.
create or replace function private.consume_live_quiz_participation()
returns trigger language plpgsql security definer set search_path = '' as $consume$
declare
  v_already_consumed boolean;
  v_host_id uuid;
begin
  select p.free_usage_consumed, r.host_id
    into v_already_consumed, v_host_id
    from public.quiz_participants p
    join public.quiz_rooms r on r.id=p.room_id
    where p.room_id=new.room_id and p.user_id=new.user_id
    for update of p;

  if not found then raise exception 'NOT_A_PARTICIPANT'; end if;
  if v_already_consumed then return new; end if;

  -- A room creator is not charged for participating in their own room.
  if v_host_id = new.user_id then
    update public.quiz_participants
      set free_usage_consumed=true
      where room_id=new.room_id and user_id=new.user_id;
    return new;
  end if;

  update public.profiles
    set free_live_quiz_participations =
      case when is_subscribed then free_live_quiz_participations
           else free_live_quiz_participations+1 end
    where user_id=new.user_id
      and (is_subscribed or free_live_quiz_participations<4);

  if not found then
    raise exception 'LIVE_QUIZ_PARTICIPANT_LIMIT_REACHED';
  end if;

  update public.quiz_participants
    set free_usage_consumed=true
    where room_id=new.room_id and user_id=new.user_id;

  return new;
end;
$consume$;
revoke all on function private.consume_live_quiz_participation() from public,anon,authenticated;

drop trigger if exists quiz_answers_consume_live_quiz_participation on public.quiz_answers;
create trigger quiz_answers_consume_live_quiz_participation
  before insert or update on public.quiz_answers
  for each row execute function private.consume_live_quiz_participation();

drop trigger if exists quiz_attempt_answers_consume_live_quiz_participation on public.quiz_attempt_answers;
create trigger quiz_attempt_answers_consume_live_quiz_participation
  before insert or update on public.quiz_attempt_answers
  for each row execute function private.consume_live_quiz_participation();

create or replace function public.admin_reset_live_quiz_participations(_target_user_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $reset$
begin
  if auth.uid() is null
     or not private.has_role(auth.uid(),'admin'::public.app_role) then
    raise exception 'Administrator access required' using errcode='42501';
  end if;

  if _target_user_id is null then
    raise exception 'A target user is required' using errcode='22004';
  end if;

  update public.profiles
    set free_live_quiz_participations=0
    where user_id=_target_user_id;

  if not found then
    raise exception 'User profile not found' using errcode='P0002';
  end if;

  return jsonb_build_object('participant_uses',0);
end;
$reset$;

revoke all on function public.admin_reset_live_quiz_participations(uuid) from public,anon;
grant execute on function public.admin_reset_live_quiz_participations(uuid) to authenticated;
