-- Preserve participant history while allowing players to leave an active room.
alter table public.quiz_participants
  add column if not exists left_at timestamptz;

-- A player who has left cannot continue submitting answers.
create or replace function public.live_quiz_save_answer_internal(
  p_user_id uuid,
  p_room_id uuid,
  p_question_index integer,
  p_selected_option text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.quiz_rooms%rowtype;
  v_participant public.quiz_participants%rowtype;
  v_selected text;
  v_elapsed integer;
begin
  select * into v_room
  from public.quiz_rooms
  where id = p_room_id
  for update;

  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.status <> 'live' then raise exception 'ROOM_NOT_LIVE'; end if;
  if p_question_index < 0 or p_question_index >= v_room.num_questions then
    raise exception 'INVALID_QUESTION_INDEX';
  end if;

  select * into v_participant
  from public.quiz_participants
  where room_id = p_room_id and user_id = p_user_id
  for update;

  if not found then raise exception 'NOT_A_PARTICIPANT'; end if;
  if v_participant.left_at is not null then raise exception 'PARTICIPANT_LEFT'; end if;
  if v_participant.is_submitted then raise exception 'QUIZ_ALREADY_SUBMITTED'; end if;

  if v_room.started_at is null
     or clock_timestamp() >= v_room.started_at + make_interval(secs => v_room.duration_seconds) then
    return jsonb_build_object('quiz_expired', true);
  end if;

  v_selected := upper(nullif(trim(p_selected_option), ''));
  if v_selected not in ('A','B','C','D','E') then v_selected := null; end if;

  if v_selected = 'E'
     and nullif(trim(v_room.questions -> p_question_index ->> 'option_e'), '') is null then
    v_selected := null;
  end if;

  v_elapsed := greatest(
    0,
    floor(extract(epoch from (clock_timestamp() - v_room.started_at)))::integer
  );

  insert into public.quiz_answers
    (room_id, user_id, question_index, selected_option, time_taken, is_correct, points_awarded, answered_at)
  values
    (p_room_id, p_user_id, p_question_index, v_selected,
     least(v_elapsed, v_room.duration_seconds), false, 0, clock_timestamp())
  on conflict (room_id, user_id, question_index)
  do update set
    selected_option = excluded.selected_option,
    time_taken = excluded.time_taken,
    answered_at = clock_timestamp(),
    is_correct = false,
    points_awarded = 0;

  return jsonb_build_object(
    'saved', true,
    'question_index', p_question_index,
    'selected_option', v_selected
  );
end;
$$;

-- Finalize a player while counting only players who have not left
-- when deciding whether the live room should end.
create or replace function public.live_quiz_finalize_participant_internal(
  p_user_id uuid,
  p_room_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.quiz_rooms%rowtype;
  v_participant public.quiz_participants%rowtype;
  v_score integer;
  v_all_submitted boolean;
  v_active_count integer;
begin
  select * into v_room
  from public.quiz_rooms
  where id = p_room_id
  for update;

  if not found then raise exception 'ROOM_NOT_FOUND'; end if;

  select * into v_participant
  from public.quiz_participants
  where room_id = p_room_id and user_id = p_user_id
  for update;

  if not found then raise exception 'NOT_A_PARTICIPANT'; end if;
  if v_participant.is_submitted then
    return jsonb_build_object(
      'submitted', true,
      'already_submitted', true,
      'score', v_participant.score
    );
  end if;

  if v_participant.left_at is not null then raise exception 'PARTICIPANT_LEFT'; end if;
  if v_room.status <> 'live' then raise exception 'ROOM_NOT_LIVE'; end if;

  if v_room.started_at is null
     or clock_timestamp() >= v_room.started_at + make_interval(secs => v_room.duration_seconds) then
    raise exception 'QUIZ_TIME_EXPIRED';
  end if;

  update public.quiz_answers a
  set is_correct = (upper(coalesce(a.selected_option, '')) = k.correct_answer),
      points_awarded = case
        when upper(coalesce(a.selected_option, '')) = k.correct_answer then 10
        else 0
      end
  from private.quiz_room_answer_keys k
  where a.room_id = p_room_id
    and a.user_id = p_user_id
    and k.room_id = a.room_id
    and k.question_index = a.question_index;

  select coalesce(sum(points_awarded), 0)::integer
  into v_score
  from public.quiz_answers
  where room_id = p_room_id and user_id = p_user_id;

  update public.quiz_participants
  set score = v_score,
      is_submitted = true,
      submitted_at = clock_timestamp()
  where room_id = p_room_id and user_id = p_user_id;

  select count(*)::integer
  into v_active_count
  from public.quiz_participants
  where room_id = p_room_id and left_at is null;

  select bool_and(is_submitted)
  into v_all_submitted
  from public.quiz_participants
  where room_id = p_room_id and left_at is null;

  if v_active_count > 0 and coalesce(v_all_submitted, false) then
    update public.quiz_rooms
    set status = 'ended',
        ended_at = clock_timestamp(),
        is_locked = true,
        updated_at = now()
    where id = p_room_id;
  end if;

  return jsonb_build_object(
    'submitted', true,
    'score', v_score,
    'all_submitted', coalesce(v_all_submitted, false)
  );
end;
$$;

-- Preserve the existing secured join checks. A departed player cannot
-- re-enter the same room, and departed rows do not consume active capacity.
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
  v_existing_left_at timestamptz;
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

  if v_room.host_id = p_user_id
     and not coalesce(v_room.host_participates, false) then
    raise exception 'HOST_PARTICIPATION_DISABLED';
  end if;

  select p.left_at
  into v_existing_left_at
  from public.quiz_participants p
  where p.room_id = v_room.id and p.user_id = p_user_id;

  v_existing := found;

  if v_existing then
    if v_existing_left_at is not null then
      raise exception 'PARTICIPANT_LEFT';
    end if;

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

  select count(*)::integer
  into v_count
  from public.quiz_participants p
  where p.room_id = v_room.id
    and p.left_at is null;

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

-- Mark a participant as departed without deleting their score or answers.
-- Recheck the active-player completion quorum after the departure.
create or replace function public.live_quiz_leave_participant_internal(
  p_user_id uuid,
  p_room_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.quiz_rooms%rowtype;
  v_participant public.quiz_participants%rowtype;
  v_active_count integer;
  v_all_submitted boolean;
  v_already_left boolean := false;
begin
  if p_user_id is null or p_room_id is null then
    raise exception 'INVALID_ROOM_DETAILS';
  end if;

  select * into v_room
  from public.quiz_rooms
  where id = p_room_id
  for update;

  if not found then raise exception 'ROOM_NOT_FOUND'; end if;

  if v_room.host_id = p_user_id then
    raise exception 'HOST_CANNOT_LEAVE';
  end if;

  select * into v_participant
  from public.quiz_participants
  where room_id = p_room_id and user_id = p_user_id
  for update;

  if not found then raise exception 'NOT_A_PARTICIPANT'; end if;
  if not v_participant.is_submitted then
    raise exception 'QUIZ_NOT_SUBMITTED';
  end if;
  if v_participant.left_at is not null then
    v_already_left := true;
  else
    update public.quiz_participants
    set left_at = clock_timestamp(),
        is_connected = false
    where room_id = p_room_id and user_id = p_user_id;
  end if;

  select count(*)::integer
  into v_active_count
  from public.quiz_participants
  where room_id = p_room_id and left_at is null;

  select bool_and(is_submitted)
  into v_all_submitted
  from public.quiz_participants
  where room_id = p_room_id and left_at is null;

  if v_room.status = 'live'
     and v_active_count > 0
     and coalesce(v_all_submitted, false) then
    update public.quiz_rooms
    set status = 'ended',
        ended_at = clock_timestamp(),
        is_locked = true,
        updated_at = now()
    where id = p_room_id;

    v_room.status := 'ended';
  end if;

  return jsonb_build_object(
    'left', true,
    'already_left', v_already_left,
    'room_ended', v_room.status = 'ended'
  );
end;
$$;

revoke all on function public.live_quiz_leave_participant_internal(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.live_quiz_leave_participant_internal(uuid, uuid)
  to service_role;
