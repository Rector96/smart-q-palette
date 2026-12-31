-- Allow participants to leave an active Live Quiz before submitting.
-- Preserve saved answers and score; departed participants cannot submit further answers.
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
