-- Participant submission must never end a live room.
-- The host controls room-wide ending through live_quiz_end_room_internal;
-- the scheduled expiry path remains responsible for deadline-based ending.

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

  if v_room.status <> 'live' then raise exception 'ROOM_NOT_LIVE'; end if;

  if v_room.started_at is null
     or clock_timestamp() >= v_room.started_at + make_interval(secs => v_room.duration_seconds) then
    raise exception 'QUIZ_TIME_EXPIRED';
  end if;

  -- Score this participant's saved answers only. A missing answer key
  -- always produces false/zero rather than preserving stale scoring.
  update public.quiz_answers a
  set
    is_correct = coalesce(
      scoring.correct_answer = upper(coalesce(a.selected_option, '')),
      false
    ),
    points_awarded = case
      when scoring.correct_answer is not null
       and scoring.correct_answer = upper(coalesce(a.selected_option, ''))
      then 10
      else 0
    end
  from (
    select a2.id, k.correct_answer
    from public.quiz_answers a2
    left join private.quiz_room_answer_keys k
      on k.room_id = a2.room_id
     and k.question_index = a2.question_index
    where a2.room_id = p_room_id
      and a2.user_id = p_user_id
  ) scoring
  where a.id = scoring.id;

  select coalesce(sum(points_awarded), 0)::integer
  into v_score
  from public.quiz_answers
  where room_id = p_room_id
    and user_id = p_user_id;

  update public.quiz_participants
  set
    score = v_score,
    is_submitted = true,
    submitted_at = clock_timestamp()
  where room_id = p_room_id
    and user_id = p_user_id;

  -- Intentionally do not update quiz_rooms here, even when this was
  -- the final/only participant. Only the host's explicit end action or
  -- automatic duration expiry may end the room.

  return jsonb_build_object(
    'submitted', true,
    'score', v_score
  );
end;
$$;

revoke all on function public.live_quiz_finalize_participant_internal(uuid, uuid)
from public, anon, authenticated;

grant execute on function public.live_quiz_finalize_participant_internal(uuid, uuid)
to service_role;
