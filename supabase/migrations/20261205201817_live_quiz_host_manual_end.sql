create or replace function public.live_quiz_end_room_internal(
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
  select *
  into v_room
  from public.quiz_rooms
  where id = p_room_id
  for update;

  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  if v_room.host_id <> p_user_id then
    raise exception 'HOST_ONLY';
  end if;

  if v_room.status = 'ended' then
    return jsonb_build_object(
      'status', 'ended',
      'already_ended', true
    );
  end if;

  if v_room.status <> 'live' then
    raise exception 'ROOM_NOT_LIVE';
  end if;

  -- Recalculate every answer. Missing answer keys must never preserve
  -- a stale score or correctness value.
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
  ) scoring
  where a.id = scoring.id;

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
  where p.room_id = p_room_id;

  update public.quiz_rooms
  set
    status = 'ended',
    ended_at = clock_timestamp(),
    is_locked = true,
    paused_at = null,
    paused_remaining_seconds = null,
    paused_duration_remaining_seconds = null,
    paused_reveal_remaining_seconds = null,
    updated_at = now()
  where id = p_room_id;

  return jsonb_build_object(
    'status', 'ended',
    'manually_ended', true
  );
end;
$$;

revoke all on function public.live_quiz_end_room_internal(uuid, uuid)
from public, anon, authenticated, service_role;

grant execute on function public.live_quiz_end_room_internal(uuid, uuid)
to service_role;