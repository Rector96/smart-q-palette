drop policy if exists "Anyone can view quiz rooms" on public.quiz_rooms;
drop policy if exists "Anyone can view participants" on public.quiz_participants;
drop policy if exists "Anyone can view answers in room" on public.quiz_answers;

create policy "Live quiz hosts can read their room"
on public.quiz_rooms
for select to authenticated
using (host_id = (select auth.uid()));

create policy "Live quiz hosts can read room participants"
on public.quiz_participants
for select to authenticated
using (
  exists (
    select 1
    from public.quiz_rooms room
    where room.id = quiz_participants.room_id
      and room.host_id = (select auth.uid())
  )
);

revoke all on public.quiz_rooms, public.quiz_participants, public.quiz_answers
  from public, anon, authenticated;
grant select on public.quiz_rooms, public.quiz_participants, public.quiz_answers
  to authenticated;

-- Per-account, per-action windows throttle room-code enumeration across Edge instances.
create table private.live_quiz_join_rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('join', 'get')),
  window_started_at timestamptz not null,
  attempts integer not null check (attempts > 0),
  primary key (user_id, action)
);

revoke all on private.live_quiz_join_rate_limits
  from public, anon, authenticated, service_role;

create or replace function public.live_quiz_check_join_rate_limit_internal(
  p_user_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_window_started_at timestamptz;
  v_attempts integer;
  v_limit integer;
begin
  if p_user_id is null then raise exception 'INVALID_USER'; end if;
  if p_action is null or p_action not in ('join', 'get') then
    raise exception 'INVALID_RATE_LIMIT_ACTION';
  end if;
  v_limit := case when p_action = 'join' then 10 else 60 end;

  insert into private.live_quiz_join_rate_limits as current_limit
    (user_id, action, window_started_at, attempts)
  values (p_user_id, p_action, v_now, 1)
  on conflict (user_id, action) do update
  set window_started_at = case
        when current_limit.window_started_at <= v_now - interval '1 minute' then v_now
        else current_limit.window_started_at
      end,
      attempts = case
        when current_limit.window_started_at <= v_now - interval '1 minute' then 1
        else least(current_limit.attempts + 1, v_limit + 1)
      end
  returning window_started_at, attempts
    into v_window_started_at, v_attempts;

  return jsonb_build_object(
    'allowed', v_attempts <= v_limit,
    'retry_after_seconds', case
      when v_attempts > v_limit then greatest(
        1,
        ceil(extract(epoch from (v_window_started_at + interval '1 minute' - v_now)))::integer
      )
      else 0
    end
  );
end;
$$;

revoke all on function public.live_quiz_check_join_rate_limit_internal(uuid, text)
  from public, anon, authenticated;
grant execute on function public.live_quiz_check_join_rate_limit_internal(uuid, text)
  to service_role;

create or replace function public.live_quiz_join_room_internal(
  p_user_id uuid,
  p_room_code text,
  p_display_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.quiz_rooms%rowtype;
  v_existing boolean;
  v_count integer;
begin
  if p_user_id is null or nullif(trim(p_room_code), '') is null then
    raise exception 'INVALID_ROOM_DETAILS';
  end if;

  select * into v_room
  from public.quiz_rooms
  where room_code = upper(trim(p_room_code))
  for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.status = 'ended' or v_room.expires_at <= now() then
    raise exception 'ROOM_UNAVAILABLE';
  end if;

  -- A host may join as a player only when participation was enabled
  -- during room creation. Enforce this before the existing-member shortcut.
  if v_room.host_id = p_user_id
     and not coalesce(v_room.host_participates, false) then
    raise exception 'HOST_PARTICIPATION_DISABLED';
  end if;

  select exists(
    select 1
    from public.quiz_participants p
    where p.room_id = v_room.id and p.user_id = p_user_id
  ) into v_existing;
  if v_existing then
    return jsonb_build_object(
      'id', v_room.id,
      'room_code', v_room.room_code,
      'already_joined', true
    );
  end if;

  if coalesce(v_room.is_locked, false) then
    raise exception 'ROOM_LOCKED';
  end if;
  if v_room.status in ('live', 'paused')
     and not coalesce(v_room.allow_late_join, true) then
    raise exception 'LATE_JOIN_DISABLED';
  end if;

  select count(*) into v_count
  from public.quiz_participants p
  where p.room_id = v_room.id;

  if v_count >= least(
       coalesce(v_room.max_participants, 1000),
       case when v_room.game_mode = 'duel' then 2 else 1000 end
     ) then
    raise exception 'ROOM_FULL';
  end if;

  insert into public.quiz_participants(room_id, user_id, display_name)
  values (
    v_room.id,
    p_user_id,
    coalesce(nullif(trim(p_display_name), ''), 'Player')
  );

  return jsonb_build_object(
    'id', v_room.id,
    'room_code', v_room.room_code,
    'already_joined', false
  );
end;
$$;

revoke all on function public.live_quiz_join_room_internal(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.live_quiz_join_room_internal(uuid, text, text)
  to service_role;
