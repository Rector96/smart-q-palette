-- Atomic exam-start completion: create the session and persist the recovery
-- response in the same PostgreSQL transaction.
begin;

create or replace function public.create_idempotent_cbt_exam_session(
  p_user_id uuid,
  p_request_id uuid,
  p_claim_token uuid,
  p_mode text,
  p_subjects text[],
  p_examination text,
  p_exam_year integer,
  p_question_map jsonb,
  p_subject_question_counts jsonb,
  p_allowed_duration_seconds integer,
  p_response_questions jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_created jsonb;
  v_session jsonb;
  v_session_id uuid;
  v_response jsonb;
  v_request public.exam_start_requests%rowtype;
begin
  select * into v_request
  from public.exam_start_requests
  where user_id = p_user_id and provider = 'local'
    and request_id = p_request_id
  for update;

  if not found or v_request.status <> 'preparing'
     or v_request.lease_expires_at <= now()
     or v_request.claim_token is distinct from p_claim_token then
    raise exception 'Exam-start reservation is not active' using errcode = '55000';
  end if;

  v_created := public.create_cbt_exam_session_with_settings(
    p_user_id, p_mode, p_subjects, p_examination, p_exam_year,
    p_question_map, p_subject_question_counts, p_allowed_duration_seconds
  );

  if v_created ? 'error' then
    update public.exam_start_requests
    set status = 'failed', lease_expires_at = now(), claim_token = null,
        last_error = left(v_created->>'error', 500), updated_at = now()
    where id = v_request.id;
    return v_created;
  end if;

  v_session := v_created->'session';
  v_session_id := (v_session->>'id')::uuid;
  v_response := jsonb_build_object(
    'session', v_session,
    'questions', p_response_questions
  );

  update public.exam_start_requests
  set status = 'completed', session_id = v_session_id, response = v_response,
      completed_at = now(), lease_expires_at = now(), claim_token = null,
      last_error = null, updated_at = now()
  where id = v_request.id;

  return v_response;
end;
$function$;

revoke all on function public.create_idempotent_cbt_exam_session(
  uuid, uuid, uuid, text, text[], text, integer, jsonb, jsonb, integer, jsonb
) from public, anon, authenticated;
grant execute on function public.create_idempotent_cbt_exam_session(
  uuid, uuid, uuid, text, text[], text, integer, jsonb, jsonb, integer, jsonb
) to service_role;

create or replace function public.create_idempotent_sdashapi_exam_session(
  p_user_id uuid,
  p_request_id uuid,
  p_claim_token uuid,
  p_mode text,
  p_examination text,
  p_exam_year integer,
  p_subjects text[],
  p_subject_question_counts jsonb,
  p_questions jsonb,
  p_duration_seconds integer,
  p_response_template jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_created jsonb;
  v_session_id uuid;
  v_response jsonb;
  v_request public.exam_start_requests%rowtype;
begin
  select * into v_request
  from public.exam_start_requests
  where user_id = p_user_id and provider = 'sdashapi'
    and request_id = p_request_id
  for update;

  if not found or v_request.status <> 'preparing'
     or v_request.lease_expires_at <= now()
     or v_request.claim_token is distinct from p_claim_token then
    raise exception 'Exam-start reservation is not active' using errcode = '55000';
  end if;

  v_created := public.create_sdashapi_multi_subject_exam_session(
    p_user_id, p_mode, p_examination, p_exam_year, p_subjects,
    p_subject_question_counts, p_questions, p_duration_seconds
  );

  if coalesce((v_created->>'ok')::boolean, false) is not true
     or nullif(v_created->>'session_id', '') is null then
    raise exception 'SdashAPI session creation returned an invalid result';
  end if;

  v_session_id := (v_created->>'session_id')::uuid;
  v_response := jsonb_set(
    p_response_template,
    '{sessionId}',
    to_jsonb(v_session_id::text),
    true
  );

  update public.exam_start_requests
  set status = 'completed', session_id = v_session_id, response = v_response,
      completed_at = now(), lease_expires_at = now(), claim_token = null,
      last_error = null, updated_at = now()
  where id = v_request.id;

  return v_response;
end;
$function$;

revoke all on function public.create_idempotent_sdashapi_exam_session(
  uuid, uuid, uuid, text, text, integer, text[], jsonb, jsonb, integer, jsonb
) from public, anon, authenticated;
grant execute on function public.create_idempotent_sdashapi_exam_session(
  uuid, uuid, uuid, text, text, integer, text[], jsonb, jsonb, integer, jsonb
) to service_role;

commit;
