-- Recalculate every saved answer, including answers without a matching key.
-- Missing keys always produce false and zero points.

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

  select bool_and(is_submitted)
  into v_all_submitted
  from public.quiz_participants
  where room_id = p_room_id;

  if coalesce(v_all_submitted, false) then
    update public.quiz_rooms
    set
      status = 'ended',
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


create or replace function public.live_quiz_finalize_expired_room_internal(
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
begin
  select * into v_room
  from public.quiz_rooms
  where id = p_room_id
  for update;

  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.host_id <> p_user_id then raise exception 'HOST_ONLY'; end if;

  if v_room.status = 'ended' then
    return jsonb_build_object('status', 'ended', 'already_ended', true);
  end if;

  if v_room.status <> 'live' then raise exception 'ROOM_NOT_LIVE'; end if;

  if v_room.started_at is null
     or clock_timestamp() < v_room.started_at + make_interval(secs => v_room.duration_seconds) then
    raise exception 'QUIZ_TIME_NOT_EXPIRED';
  end if;

  -- Recalculate only participants who have not already submitted.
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
    join public.quiz_participants p
      on p.room_id = a2.room_id
     and p.user_id = a2.user_id
     and p.is_submitted = false
    left join private.quiz_room_answer_keys k
      on k.room_id = a2.room_id
     and k.question_index = a2.question_index
    where a2.room_id = p_room_id
  ) scoring
  where a.id = scoring.id;

  -- Previously submitted participants retain their finalized scores.
  update public.quiz_participants p
  set
    score = coalesce((
      select sum(a.points_awarded)::integer
      from public.quiz_answers a
      where a.room_id = p_room_id
        and a.user_id = p.user_id
    ), 0),
    is_submitted = true,
    submitted_at = coalesce(p.submitted_at, clock_timestamp())
  where p.room_id = p_room_id
    and p.is_submitted = false;

  update public.quiz_rooms
  set
    status = 'ended',
    ended_at = clock_timestamp(),
    is_locked = true,
    updated_at = now()
  where id = p_room_id;

  return jsonb_build_object('status', 'ended', 'expired', true);
end;
$$;

revoke all on function public.live_quiz_finalize_participant_internal(uuid, uuid)
from public, anon, authenticated;

revoke all on function public.live_quiz_finalize_expired_room_internal(uuid, uuid)
from public, anon, authenticated;

grant execute on function public.live_quiz_finalize_participant_internal(uuid, uuid)
to service_role;

grant execute on function public.live_quiz_finalize_expired_room_internal(uuid, uuid)
to service_role;