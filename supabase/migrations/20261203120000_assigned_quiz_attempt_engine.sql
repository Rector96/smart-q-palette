-- ROCKCBT Assigned Quiz: independent, server-timed student attempts.
-- This migration is additive. Existing live quiz scoring and room RPCs are unchanged.


create or replace function public.quiz_assigned_create_internal(
  p_user_id uuid,
  p_title text,
  p_subject text,
  p_questions jsonb,
  p_answer_keys jsonb,
  p_duration_seconds integer,
  p_assignment_deadline timestamptz,
  p_class_id uuid default null,
  p_max_participants integer default 100,
  p_allow_late_join boolean default false,
  p_quiz_type text default 'general',
  p_examination text default null,
  p_exam_year integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $
declare
  v_room_id uuid;
  v_room_code text;
  v_count integer;
  v_index integer;
  v_question jsonb;
  v_key jsonb;
  v_answer text;
  v_item jsonb;
begin
  if p_user_id is null or nullif(trim(p_title), '') is null
     or char_length(trim(p_title)) > 120
     or nullif(trim(p_subject), '') is null then
    raise exception 'INVALID_ASSIGNMENT_DETAILS';
  end if;
  if p_duration_seconds not between 60 and 86400
     or p_assignment_deadline is null
     or p_assignment_deadline <= clock_timestamp()
     or p_assignment_deadline > clock_timestamp() + interval '90 days'
     or p_max_participants not between 2 and 1000 then
    raise exception 'INVALID_ASSIGNMENT_SETTINGS';
  end if;
  if p_quiz_type not in ('general','examination') then
    raise exception 'INVALID_QUIZ_TYPE';
  end if;
  if p_quiz_type = 'examination' then
    if p_examination not in ('JAMB','WAEC','NECO')
       or p_exam_year is null
       or p_exam_year < 1980
       or p_exam_year > extract(year from current_date)::integer then
      raise exception 'INVALID_EXAMINATION_DETAILS';
    end if;
  elsif p_examination is not null or p_exam_year is not null then
    raise exception 'INVALID_EXAMINATION_DETAILS';
  end if;
  if p_class_id is not null and not exists (
    select 1 from public.quiz_classes c
    where c.id = p_class_id and c.owner_id = p_user_id
  ) then
    raise exception 'CLASS_NOT_OWNED';
  end if;
  if jsonb_typeof(p_questions) <> 'array'
     or jsonb_typeof(p_answer_keys) <> 'array' then
    raise exception 'INVALID_QUESTION_PAYLOAD';
  end if;
  v_count := jsonb_array_length(p_questions);
  if v_count < 1 or v_count > 100
     or jsonb_array_length(p_answer_keys) <> v_count then
    raise exception 'INVALID_QUESTION_COUNT';
  end if;

  for v_index in 0..v_count - 1 loop
    v_question := p_questions -> v_index;
    v_key := p_answer_keys -> v_index;
    if jsonb_typeof(v_question) <> 'object'
       or jsonb_typeof(v_key) <> 'object'
       or (v_key->>'question_index') is null
       or (v_key->>'question_index') !~ '^[0-9]+
  p_user_id uuid,
  p_room_id uuid,
  p_display_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.quiz_rooms%rowtype;
  v_attempt public.quiz_attempts%rowtype;
  v_member boolean;
  v_count integer;
  v_now timestamptz := clock_timestamp();
  v_deadline timestamptz;
  v_duration integer;
begin
  if p_user_id is null or p_room_id is null then
    raise exception 'INVALID_ATTEMPT_REQUEST';
  end if;

  select * into v_room
  from public.quiz_rooms
  where id = p_room_id
  for update;

  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.session_mode <> 'assigned' then raise exception 'NOT_AN_ASSIGNED_QUIZ'; end if;
  if v_room.status not in ('waiting', 'live') or v_room.is_locked then raise exception 'ASSIGNMENT_CLOSED'; end if;
  if v_room.assignment_deadline is null or v_room.assignment_deadline <= v_now then
    raise exception 'ASSIGNMENT_DEADLINE_PASSED';
  end if;
  if v_room.expires_at <= v_now then raise exception 'ASSIGNMENT_EXPIRED'; end if;

  if v_room.class_id is not null then
    select exists (
      select 1 from public.quiz_classes c
      where c.id = v_room.class_id and c.owner_id = p_user_id
    ) or exists (
      select 1 from public.quiz_class_members m
      where m.class_id = v_room.class_id and m.student_id = p_user_id
    ) into v_member;
    if not coalesce(v_member, false) then raise exception 'NOT_ASSIGNED_TO_CLASS'; end if;
  elsif not coalesce(v_room.allow_late_join, true) then
    raise exception 'REGISTRATION_CLOSED';
  end if;

  select * into v_attempt
  from public.quiz_attempts
  where room_id = p_room_id and user_id = p_user_id
  for update;

  if found then
    if v_attempt.status = 'waiting' then
      v_deadline := least(v_now + make_interval(secs => v_attempt.duration_seconds), v_room.assignment_deadline);
      update public.quiz_attempts
      set status = 'in_progress', started_at = v_now, deadline_at = v_deadline, updated_at = v_now
      where id = v_attempt.id
      returning * into v_attempt;
    elsif v_attempt.status = 'in_progress' and v_attempt.deadline_at <= v_now then
      update public.quiz_attempts
      set status = 'expired', submitted_at = v_now, updated_at = v_now
      where id = v_attempt.id
      returning * into v_attempt;
    end if;
    return jsonb_build_object(
      'attempt_id', v_attempt.id,
      'status', v_attempt.status,
      'started_at', v_attempt.started_at,
      'deadline_at', v_attempt.deadline_at,
      'duration_seconds', v_attempt.duration_seconds,
      'total_questions', v_attempt.total_questions
    );
  end if;

  select count(*) into v_count
  from public.quiz_attempts
  where room_id = p_room_id and status <> 'expired';

  if v_count >= v_room.max_participants then raise exception 'ASSIGNMENT_FULL'; end if;

  v_duration := greatest(1, least(
    v_room.duration_seconds,
    floor(extract(epoch from (v_room.assignment_deadline - v_now)))::integer
  ));
  if v_duration < 60 then raise exception 'ASSIGNMENT_TOO_LATE_TO_START'; end if;

  v_deadline := least(v_now + make_interval(secs => v_duration), v_room.assignment_deadline);

  insert into public.quiz_attempts (
    room_id, user_id, duration_seconds, started_at, deadline_at,
    status, total_questions
  ) values (
    p_room_id, p_user_id, v_duration, v_now, v_deadline,
    'in_progress', v_room.num_questions
  ) returning * into v_attempt;

  insert into public.quiz_participants (room_id, user_id, display_name)
  values (p_room_id, p_user_id, coalesce(nullif(trim(p_display_name), ''), 'Student'))
  on conflict (room_id, user_id) do nothing;

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'status', v_attempt.status,
    'started_at', v_attempt.started_at,
    'deadline_at', v_attempt.deadline_at,
    'duration_seconds', v_attempt.duration_seconds,
    'total_questions', v_attempt.total_questions
  );
end;
$$;

create or replace function public.quiz_assigned_submit_answer_internal(
  p_user_id uuid,
  p_attempt_id uuid,
  p_question_index integer,
  p_selected_option text,
  p_is_flagged boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempt public.quiz_attempts%rowtype;
  v_key private.quiz_room_answer_keys%rowtype;
  v_existing public.quiz_attempt_answers%rowtype;
  v_selected text;
  v_correct boolean;
  v_now timestamptz := clock_timestamp();
begin
  select * into v_attempt
  from public.quiz_attempts
  where id = p_attempt_id and user_id = p_user_id
  for update;

  if not found then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  if v_attempt.status <> 'in_progress' then raise exception 'ATTEMPT_NOT_ACTIVE'; end if;
  if v_attempt.deadline_at is null or v_attempt.deadline_at <= v_now then
    update public.quiz_attempts
    set status = 'expired', submitted_at = v_now, updated_at = v_now
    where id = v_attempt.id;
    return jsonb_build_object('saved', false, 'status', 'expired', 'error', 'ATTEMPT_DEADLINE_PASSED');
  end if;
  if p_question_index is null or p_question_index < 0
     or p_question_index >= v_attempt.total_questions then
    raise exception 'INVALID_QUESTION_INDEX';
  end if;

  select * into v_existing
  from public.quiz_attempt_answers
  where attempt_id = v_attempt.id and question_index = p_question_index;

  if found then
    return jsonb_build_object(
      'already_answered', true,
      'selected_option', v_existing.selected_option,
      'is_flagged', v_existing.is_flagged
    );
  end if;

  v_selected := upper(nullif(trim(p_selected_option), ''));
  if v_selected not in ('A','B','C','D','E') then v_selected := null; end if;

  select * into v_key
  from private.quiz_room_answer_keys
  where room_id = v_attempt.room_id and question_index = p_question_index;

  if not found then raise exception 'ANSWER_KEY_NOT_FOUND'; end if;

  v_correct := v_selected is not null and v_selected = v_key.correct_answer;

  insert into public.quiz_attempt_answers (
    attempt_id, room_id, user_id, question_index, selected_option,
    is_correct, points_awarded, time_taken, is_flagged, answered_at
  ) values (
    v_attempt.id, v_attempt.room_id, p_user_id, p_question_index, v_selected,
    v_correct, case when v_correct then 10 else 0 end,
    greatest(0, floor(extract(epoch from (v_now - v_attempt.started_at)))::integer),
    coalesce(p_is_flagged, false), v_now
  )
  on conflict (attempt_id, question_index) do update
  set selected_option = excluded.selected_option,
      is_correct = excluded.is_correct,
      points_awarded = excluded.points_awarded,
      is_flagged = excluded.is_flagged,
      answered_at = excluded.answered_at;

  return jsonb_build_object(
    'already_answered', false,
    'saved', true,
    'selected_option', v_selected,
    'is_flagged', coalesce(p_is_flagged, false),
    'question_index', p_question_index
  );
end;
$$;

create or replace function public.quiz_assigned_finalize_attempt_internal(
  p_user_id uuid,
  p_attempt_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempt public.quiz_attempts%rowtype;
  v_score integer;
  v_answered integer;
  v_now timestamptz := clock_timestamp();
  v_final_status text;
begin
  select * into v_attempt
  from public.quiz_attempts
  where id = p_attempt_id and user_id = p_user_id
  for update;

  if not found then raise exception 'ATTEMPT_NOT_FOUND'; end if;

  if v_attempt.status in ('submitted', 'expired') then
    return jsonb_build_object(
      'attempt_id', v_attempt.id,
      'status', v_attempt.status,
      'score', v_attempt.score,
      'total_questions', v_attempt.total_questions
    );
  end if;

  if v_attempt.status <> 'in_progress' then raise exception 'ATTEMPT_NOT_ACTIVE'; end if;

  select coalesce(sum(points_awarded), 0), count(*)
  into v_score, v_answered
  from public.quiz_attempt_answers
  where attempt_id = v_attempt.id;

  v_final_status := case
    when v_attempt.deadline_at is not null and v_attempt.deadline_at <= v_now then 'expired'
    else 'submitted'
  end;

  update public.quiz_attempts
  set status = v_final_status,
      score = v_score,
      submitted_at = v_now,
      updated_at = v_now
  where id = v_attempt.id
  returning * into v_attempt;

  update public.quiz_participants
  set score = v_score,
      is_submitted = true,
      submitted_at = v_now
  where room_id = v_attempt.room_id and user_id = p_user_id;

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'status', v_attempt.status,
    'score', v_attempt.score,
    'answered_questions', v_answered,
    'total_questions', v_attempt.total_questions
  );
end;
$$;

revoke all on function public.quiz_assigned_start_attempt_internal(uuid,uuid,text)
  from public, anon, authenticated;
revoke all on function public.quiz_assigned_submit_answer_internal(uuid,uuid,integer,text,boolean)
  from public, anon, authenticated;
revoke all on function public.quiz_assigned_finalize_attempt_internal(uuid,uuid)
  from public, anon, authenticated;

grant execute on function public.quiz_assigned_start_attempt_internal(uuid,uuid,text) to service_role;
grant execute on function public.quiz_assigned_submit_answer_internal(uuid,uuid,integer,text,boolean) to service_role;
grant execute on function public.quiz_assigned_finalize_attempt_internal(uuid,uuid) to service_role;

comment on function public.quiz_assigned_start_attempt_internal(uuid,uuid,text) is
  'Starts or resumes one server-timed assigned quiz attempt for its authenticated student.';
comment on function public.quiz_assigned_submit_answer_internal(uuid,uuid,integer,text,boolean) is
  'Saves one immutable assigned quiz answer without exposing answer correctness.';
comment on function public.quiz_assigned_finalize_attempt_internal(uuid,uuid) is
  'Finalizes an assigned attempt and calculates its score exclusively on the server.';

       or (v_key->>'question_index')::integer <> v_index then
      raise exception 'INVALID_QUESTION_PAYLOAD';
    end if;
    v_answer := upper(coalesce(v_key->>'correct_answer',''));
    if v_answer not in ('A','B','C','D','E')
       or nullif(trim(v_question->>('option_' || lower(v_answer))), '') is null
       or nullif(trim(v_question->>'question_text'), '') is null
       or nullif(trim(v_question->>'option_a'), '') is null
       or nullif(trim(v_question->>'option_b'), '') is null
       or nullif(trim(v_question->>'option_c'), '') is null
       or nullif(trim(v_question->>'option_d'), '') is null then
      raise exception 'INVALID_QUESTION_PAYLOAD';
    end if;
  end loop;

  loop
    v_room_code := 'A' || (floor(random() * 90000)::integer + 10000)::text;
    exit when not exists (select 1 from public.quiz_rooms r where r.room_code = v_room_code);
  end loop;

  insert into public.quiz_rooms (
    host_id, subject, game_mode, num_questions, time_per_question,
    duration_seconds, room_code, questions, expires_at, quiz_type,
    examination, exam_year, title, session_mode, answer_reveal_mode,
    assignment_deadline, max_participants, min_participants,
    allow_late_join, host_participates, class_id, status
  ) values (
    p_user_id, trim(p_subject), 'group', v_count, 30,
    p_duration_seconds, v_room_code, p_questions,
    p_assignment_deadline + interval '7 days', p_quiz_type,
    case when p_quiz_type = 'examination' then p_examination else null end,
    case when p_quiz_type = 'examination' then p_exam_year else null end,
    trim(p_title), 'assigned', 'after_quiz',
    p_assignment_deadline, p_max_participants, 1,
    coalesce(p_allow_late_join,false), false, p_class_id, 'waiting'
  ) returning id into v_room_id;

  for v_item in select value from jsonb_array_elements(p_answer_keys)
  loop
    insert into private.quiz_room_answer_keys (
      room_id, question_index, correct_answer, explanation, exam_hint
    ) values (
      v_room_id,
      (v_item->>'question_index')::integer,
      upper(v_item->>'correct_answer'),
      nullif(v_item->>'explanation',''),
      nullif(v_item->>'exam_hint','')
    );
  end loop;

  return jsonb_build_object(
    'id', v_room_id,
    'room_code', v_room_code,
    'status', 'waiting',
    'session_mode', 'assigned',
    'assignment_deadline', p_assignment_deadline,
    'num_questions', v_count
  );
end;
$;

revoke all on function public.quiz_assigned_create_internal(uuid,text,text,jsonb,jsonb,integer,timestamptz,uuid,integer,boolean,text,text,integer)
  from public, anon, authenticated, service_role;
grant execute on function public.quiz_assigned_create_internal(uuid,text,text,jsonb,jsonb,integer,timestamptz,uuid,integer,boolean,text,text,integer)
  to service_role;

create or replace function public.quiz_assigned_start_attempt_internal(
  p_user_id uuid,
  p_room_id uuid,
  p_display_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.quiz_rooms%rowtype;
  v_attempt public.quiz_attempts%rowtype;
  v_member boolean;
  v_count integer;
  v_now timestamptz := clock_timestamp();
  v_deadline timestamptz;
  v_duration integer;
begin
  if p_user_id is null or p_room_id is null then
    raise exception 'INVALID_ATTEMPT_REQUEST';
  end if;

  select * into v_room
  from public.quiz_rooms
  where id = p_room_id
  for update;

  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.session_mode <> 'assigned' then raise exception 'NOT_AN_ASSIGNED_QUIZ'; end if;
  if v_room.status not in ('waiting', 'live') or v_room.is_locked then raise exception 'ASSIGNMENT_CLOSED'; end if;
  if v_room.assignment_deadline is null or v_room.assignment_deadline <= v_now then
    raise exception 'ASSIGNMENT_DEADLINE_PASSED';
  end if;
  if v_room.expires_at <= v_now then raise exception 'ASSIGNMENT_EXPIRED'; end if;

  if v_room.class_id is not null then
    select exists (
      select 1 from public.quiz_classes c
      where c.id = v_room.class_id and c.owner_id = p_user_id
    ) or exists (
      select 1 from public.quiz_class_members m
      where m.class_id = v_room.class_id and m.student_id = p_user_id
    ) into v_member;
    if not coalesce(v_member, false) then raise exception 'NOT_ASSIGNED_TO_CLASS'; end if;
  elsif not coalesce(v_room.allow_late_join, true) then
    raise exception 'REGISTRATION_CLOSED';
  end if;

  select * into v_attempt
  from public.quiz_attempts
  where room_id = p_room_id and user_id = p_user_id
  for update;

  if found then
    if v_attempt.status = 'waiting' then
      v_deadline := least(v_now + make_interval(secs => v_attempt.duration_seconds), v_room.assignment_deadline);
      update public.quiz_attempts
      set status = 'in_progress', started_at = v_now, deadline_at = v_deadline, updated_at = v_now
      where id = v_attempt.id
      returning * into v_attempt;
    elsif v_attempt.status = 'in_progress' and v_attempt.deadline_at <= v_now then
      update public.quiz_attempts
      set status = 'expired', submitted_at = v_now, updated_at = v_now
      where id = v_attempt.id
      returning * into v_attempt;
    end if;
    return jsonb_build_object(
      'attempt_id', v_attempt.id,
      'status', v_attempt.status,
      'started_at', v_attempt.started_at,
      'deadline_at', v_attempt.deadline_at,
      'duration_seconds', v_attempt.duration_seconds,
      'total_questions', v_attempt.total_questions
    );
  end if;

  select count(*) into v_count
  from public.quiz_attempts
  where room_id = p_room_id and status <> 'expired';

  if v_count >= v_room.max_participants then raise exception 'ASSIGNMENT_FULL'; end if;

  v_duration := greatest(1, least(
    v_room.duration_seconds,
    floor(extract(epoch from (v_room.assignment_deadline - v_now)))::integer
  ));
  if v_duration < 60 then raise exception 'ASSIGNMENT_TOO_LATE_TO_START'; end if;

  v_deadline := least(v_now + make_interval(secs => v_duration), v_room.assignment_deadline);

  insert into public.quiz_attempts (
    room_id, user_id, duration_seconds, started_at, deadline_at,
    status, total_questions
  ) values (
    p_room_id, p_user_id, v_duration, v_now, v_deadline,
    'in_progress', v_room.num_questions
  ) returning * into v_attempt;

  insert into public.quiz_participants (room_id, user_id, display_name)
  values (p_room_id, p_user_id, coalesce(nullif(trim(p_display_name), ''), 'Student'))
  on conflict (room_id, user_id) do nothing;

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'status', v_attempt.status,
    'started_at', v_attempt.started_at,
    'deadline_at', v_attempt.deadline_at,
    'duration_seconds', v_attempt.duration_seconds,
    'total_questions', v_attempt.total_questions
  );
end;
$$;

create or replace function public.quiz_assigned_submit_answer_internal(
  p_user_id uuid,
  p_attempt_id uuid,
  p_question_index integer,
  p_selected_option text,
  p_is_flagged boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempt public.quiz_attempts%rowtype;
  v_key private.quiz_room_answer_keys%rowtype;
  v_existing public.quiz_attempt_answers%rowtype;
  v_selected text;
  v_correct boolean;
  v_now timestamptz := clock_timestamp();
begin
  select * into v_attempt
  from public.quiz_attempts
  where id = p_attempt_id and user_id = p_user_id
  for update;

  if not found then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  if v_attempt.status <> 'in_progress' then raise exception 'ATTEMPT_NOT_ACTIVE'; end if;
  if v_attempt.deadline_at is null or v_attempt.deadline_at <= v_now then
    update public.quiz_attempts
    set status = 'expired', submitted_at = v_now, updated_at = v_now
    where id = v_attempt.id;
    return jsonb_build_object('saved', false, 'status', 'expired', 'error', 'ATTEMPT_DEADLINE_PASSED');
  end if;
  if p_question_index is null or p_question_index < 0
     or p_question_index >= v_attempt.total_questions then
    raise exception 'INVALID_QUESTION_INDEX';
  end if;

  select * into v_existing
  from public.quiz_attempt_answers
  where attempt_id = v_attempt.id and question_index = p_question_index;

  if found then
    return jsonb_build_object(
      'already_answered', true,
      'selected_option', v_existing.selected_option,
      'is_flagged', v_existing.is_flagged
    );
  end if;

  v_selected := upper(nullif(trim(p_selected_option), ''));
  if v_selected not in ('A','B','C','D','E') then v_selected := null; end if;

  select * into v_key
  from private.quiz_room_answer_keys
  where room_id = v_attempt.room_id and question_index = p_question_index;

  if not found then raise exception 'ANSWER_KEY_NOT_FOUND'; end if;

  v_correct := v_selected is not null and v_selected = v_key.correct_answer;

  insert into public.quiz_attempt_answers (
    attempt_id, room_id, user_id, question_index, selected_option,
    is_correct, points_awarded, time_taken, is_flagged, answered_at
  ) values (
    v_attempt.id, v_attempt.room_id, p_user_id, p_question_index, v_selected,
    v_correct, case when v_correct then 10 else 0 end,
    greatest(0, floor(extract(epoch from (v_now - v_attempt.started_at)))::integer),
    coalesce(p_is_flagged, false), v_now
  )
  on conflict (attempt_id, question_index) do update
  set selected_option = excluded.selected_option,
      is_correct = excluded.is_correct,
      points_awarded = excluded.points_awarded,
      is_flagged = excluded.is_flagged,
      answered_at = excluded.answered_at;

  return jsonb_build_object(
    'already_answered', false,
    'saved', true,
    'selected_option', v_selected,
    'is_flagged', coalesce(p_is_flagged, false),
    'question_index', p_question_index
  );
end;
$$;

create or replace function public.quiz_assigned_finalize_attempt_internal(
  p_user_id uuid,
  p_attempt_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempt public.quiz_attempts%rowtype;
  v_score integer;
  v_answered integer;
  v_now timestamptz := clock_timestamp();
  v_final_status text;
begin
  select * into v_attempt
  from public.quiz_attempts
  where id = p_attempt_id and user_id = p_user_id
  for update;

  if not found then raise exception 'ATTEMPT_NOT_FOUND'; end if;

  if v_attempt.status in ('submitted', 'expired') then
    return jsonb_build_object(
      'attempt_id', v_attempt.id,
      'status', v_attempt.status,
      'score', v_attempt.score,
      'total_questions', v_attempt.total_questions
    );
  end if;

  if v_attempt.status <> 'in_progress' then raise exception 'ATTEMPT_NOT_ACTIVE'; end if;

  select coalesce(sum(points_awarded), 0), count(*)
  into v_score, v_answered
  from public.quiz_attempt_answers
  where attempt_id = v_attempt.id;

  v_final_status := case
    when v_attempt.deadline_at is not null and v_attempt.deadline_at <= v_now then 'expired'
    else 'submitted'
  end;

  update public.quiz_attempts
  set status = v_final_status,
      score = v_score,
      submitted_at = v_now,
      updated_at = v_now
  where id = v_attempt.id
  returning * into v_attempt;

  update public.quiz_participants
  set score = v_score,
      is_submitted = true,
      submitted_at = v_now
  where room_id = v_attempt.room_id and user_id = p_user_id;

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'status', v_attempt.status,
    'score', v_attempt.score,
    'answered_questions', v_answered,
    'total_questions', v_attempt.total_questions
  );
end;
$$;

revoke all on function public.quiz_assigned_start_attempt_internal(uuid,uuid,text)
  from public, anon, authenticated;
revoke all on function public.quiz_assigned_submit_answer_internal(uuid,uuid,integer,text,boolean)
  from public, anon, authenticated;
revoke all on function public.quiz_assigned_finalize_attempt_internal(uuid,uuid)
  from public, anon, authenticated;

grant execute on function public.quiz_assigned_start_attempt_internal(uuid,uuid,text) to service_role;
grant execute on function public.quiz_assigned_submit_answer_internal(uuid,uuid,integer,text,boolean) to service_role;
grant execute on function public.quiz_assigned_finalize_attempt_internal(uuid,uuid) to service_role;

comment on function public.quiz_assigned_start_attempt_internal(uuid,uuid,text) is
  'Starts or resumes one server-timed assigned quiz attempt for its authenticated student.';
comment on function public.quiz_assigned_submit_answer_internal(uuid,uuid,integer,text,boolean) is
  'Saves one immutable assigned quiz answer without exposing answer correctness.';
comment on function public.quiz_assigned_finalize_attempt_internal(uuid,uuid) is
  'Finalizes an assigned attempt and calculates its score exclusively on the server.';
