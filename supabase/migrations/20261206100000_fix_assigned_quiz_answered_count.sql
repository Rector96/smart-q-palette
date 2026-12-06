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

  if not found then
    raise exception 'ATTEMPT_NOT_FOUND';
  end if;

  if v_attempt.status in ('submitted', 'expired') then
    select count(selected_option)
    into v_answered
    from public.quiz_attempt_answers
    where attempt_id = v_attempt.id;

    return jsonb_build_object(
      'attempt_id', v_attempt.id,
      'status', v_attempt.status,
      'score', v_attempt.score,
      'answered_questions', v_answered,
      'total_questions', v_attempt.total_questions
    );
  end if;

  if v_attempt.status <> 'in_progress' then
    raise exception 'ATTEMPT_NOT_ACTIVE';
  end if;

  select
    coalesce(sum(points_awarded), 0),
    count(selected_option)
  into v_score, v_answered
  from public.quiz_attempt_answers
  where attempt_id = v_attempt.id;

  v_final_status := case
    when v_attempt.deadline_at is not null and v_attempt.deadline_at <= v_now then 'expired'
    else 'submitted'
  end;

  update public.quiz_attempts
  set
    status = v_final_status,
    score = v_score,
    submitted_at = v_now,
    updated_at = v_now
  where id = v_attempt.id
  returning * into v_attempt;

  update public.quiz_participants
  set
    score = v_score,
    is_submitted = true,
    submitted_at = v_now
  where room_id = v_attempt.room_id
    and user_id = p_user_id;

  return jsonb_build_object(
    'attempt_id', v_attempt.id,
    'status', v_attempt.status,
    'score', v_attempt.score,
    'answered_questions', v_answered,
    'total_questions', v_attempt.total_questions
  );
end;
$$;
