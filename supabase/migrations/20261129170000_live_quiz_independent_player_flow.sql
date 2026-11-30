-- Independent player progression and explicit participant submission for Live Quiz.
alter table public.quiz_participants
  add column if not exists is_submitted boolean not null default false,
  add column if not exists submitted_at timestamptz;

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
  select * into v_room from public.quiz_rooms where id = p_room_id for update;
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

  v_elapsed := greatest(0, floor(extract(epoch from (clock_timestamp() - v_room.started_at)))::integer);

  insert into public.quiz_answers
    (room_id, user_id, question_index, selected_option, time_taken, is_correct, points_awarded, answered_at)
  values
    (p_room_id, p_user_id, p_question_index, v_selected, least(v_elapsed, v_room.duration_seconds), false, 0, clock_timestamp())
  on conflict (room_id, user_id, question_index)
  do update set
    selected_option = excluded.selected_option,
    time_taken = excluded.time_taken,
    answered_at = clock_timestamp(),
    is_correct = false,
    points_awarded = 0;

  return jsonb_build_object('saved', true, 'question_index', p_question_index, 'selected_option', v_selected);
end;
$$;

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
  select * into v_room from public.quiz_rooms where id = p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;

  select * into v_participant
  from public.quiz_participants
  where room_id = p_room_id and user_id = p_user_id
  for update;
  if not found then raise exception 'NOT_A_PARTICIPANT'; end if;

  if v_participant.is_submitted then
    return jsonb_build_object('submitted', true, 'already_submitted', true, 'score', v_participant.score);
  end if;
  if v_room.status <> 'live' then raise exception 'ROOM_NOT_LIVE'; end if;
  if v_room.started_at is null
     or clock_timestamp() >= v_room.started_at + make_interval(secs => v_room.duration_seconds) then
    raise exception 'QUIZ_TIME_EXPIRED';
  end if;

  update public.quiz_answers a
  set is_correct = (upper(coalesce(a.selected_option, '')) = k.correct_answer),
      points_awarded = case when upper(coalesce(a.selected_option, '')) = k.correct_answer then 10 else 0 end
  from private.quiz_room_answer_keys k
  where a.room_id = p_room_id
    and a.user_id = p_user_id
    and k.room_id = a.room_id
    and k.question_index = a.question_index;

  select coalesce(sum(points_awarded), 0)::integer into v_score
  from public.quiz_answers
  where room_id = p_room_id and user_id = p_user_id;

  update public.quiz_participants
  set score = v_score, is_submitted = true, submitted_at = clock_timestamp()
  where room_id = p_room_id and user_id = p_user_id;

  select bool_and(is_submitted) into v_all_submitted
  from public.quiz_participants
  where room_id = p_room_id;

  if coalesce(v_all_submitted, false) then
    update public.quiz_rooms
    set status = 'ended', ended_at = clock_timestamp(), is_locked = true, updated_at = now()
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
  select * into v_room from public.quiz_rooms where id = p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.host_id <> p_user_id then raise exception 'HOST_ONLY'; end if;
  if v_room.status = 'ended' then return jsonb_build_object('status', 'ended', 'already_ended', true); end if;
  if v_room.status <> 'live' then raise exception 'ROOM_NOT_LIVE'; end if;
  if v_room.started_at is null
     or clock_timestamp() < v_room.started_at + make_interval(secs => v_room.duration_seconds) then
    raise exception 'QUIZ_TIME_NOT_EXPIRED';
  end if;

  update public.quiz_answers a
  set is_correct = (upper(coalesce(a.selected_option, '')) = k.correct_answer),
      points_awarded = case when upper(coalesce(a.selected_option, '')) = k.correct_answer then 10 else 0 end
  from private.quiz_room_answer_keys k
  where a.room_id = p_room_id
    and k.room_id = a.room_id
    and k.question_index = a.question_index;

  update public.quiz_participants p
  set score = coalesce((
        select sum(a.points_awarded)::integer
        from public.quiz_answers a
        where a.room_id = p_room_id and a.user_id = p.user_id
      ), 0),
      is_submitted = true,
      submitted_at = coalesce(p.submitted_at, clock_timestamp())
  where p.room_id = p_room_id;

  update public.quiz_rooms
  set status = 'ended', ended_at = clock_timestamp(), is_locked = true, updated_at = now()
  where id = p_room_id;

  return jsonb_build_object('status', 'ended', 'expired', true);
end;
$$;

revoke all on function public.live_quiz_save_answer_internal(uuid,uuid,integer,text) from public, anon, authenticated;
revoke all on function public.live_quiz_finalize_participant_internal(uuid,uuid) from public, anon, authenticated;
revoke all on function public.live_quiz_finalize_expired_room_internal(uuid,uuid) from public, anon, authenticated;
grant execute on function public.live_quiz_save_answer_internal(uuid,uuid,integer,text) to service_role;
grant execute on function public.live_quiz_finalize_participant_internal(uuid,uuid) to service_role;
grant execute on function public.live_quiz_finalize_expired_room_internal(uuid,uuid) to service_role;
