-- Persist SdashAPI questions in ROCKCBT's canonical question bank.
-- Imports happen inside the existing idempotent exam-start transaction, so a
-- successful SdashAPI exam start cannot lose its bank-import step.

alter table public.questions
  add column if not exists source_provider text,
  add column if not exists provider_question_id text,
  add column if not exists content_fingerprint text generated always as (
    md5(
      lower(
        regexp_replace(
          concat_ws(
            E'\n',
            question_text,
            coalesce(passage, ''),
            coalesce(option_a, ''),
            coalesce(option_b, ''),
            coalesce(option_c, ''),
            coalesce(option_d, ''),
            coalesce(option_e, ''),
            correct_answer
          ),
          '\s+',
          ' ',
          'g'
        )
      )
    )
  ) stored;

alter table public.questions
  add constraint questions_source_provider_check
  check (source_provider is null or source_provider = 'sdashapi');

create unique index if not exists questions_sdashapi_provider_identity_uidx
  on public.questions (examination, year, lower(subject), provider_question_id)
  where source_provider = 'sdashapi' and provider_question_id is not null;

create unique index if not exists questions_sdashapi_content_identity_uidx
  on public.questions (examination, year, lower(subject), content_fingerprint)
  where source_provider = 'sdashapi' and content_fingerprint is not null;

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
set search_path to ''
as $function$
declare
  v_created jsonb;
  v_session_id uuid;
  v_response jsonb;
  v_request public.exam_start_requests%rowtype;
  v_question jsonb;
  v_options jsonb;
  v_question_text text;
  v_answer text;
  v_fingerprint text;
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

  -- Validate and import each complete provider question before creating the
  -- session. Existing local/AI questions are also checked by content identity.
  for v_question in
    select value from jsonb_array_elements(coalesce(p_questions, '[]'::jsonb))
  loop
    v_question_text := btrim(coalesce(v_question->>'question', ''));
    v_options := coalesce(v_question->'options', '{}'::jsonb);
    v_answer := upper(btrim(coalesce(v_question->>'answer', '')));

    if v_question_text = ''
       or v_answer not in ('A', 'B', 'C', 'D', 'E')
       or nullif(btrim(coalesce(v_options->>v_answer, '')), '') is null
       or nullif(btrim(coalesce(v_options->>'A', '')), '') is null
       or nullif(btrim(coalesce(v_options->>'B', '')), '') is null
       or nullif(btrim(coalesce(v_options->>'C', '')), '') is null
       or nullif(btrim(coalesce(v_options->>'D', '')), '') is null
       or nullif(btrim(coalesce(v_question->>'id', '')), '') is null then
      continue;
    end if;

    v_fingerprint := md5(
      lower(
        regexp_replace(
          concat_ws(
            E'\n',
            v_question_text,
            coalesce(v_question->>'passage', ''),
            coalesce(v_options->>'A', ''),
            coalesce(v_options->>'B', ''),
            coalesce(v_options->>'C', ''),
            coalesce(v_options->>'D', ''),
            coalesce(v_options->>'E', ''),
            v_answer
          ),
          '\s+',
          ' ',
          'g'
        )
      )
    );

    insert into public.questions (
      subject,
      topic,
      year,
      difficulty,
      question_text,
      option_a,
      option_b,
      option_c,
      option_d,
      option_e,
      correct_answer,
      explanation,
      passage,
      examination,
      answer_status,
      verification_notes,
      is_published,
      question_source,
      diagram_url,
      source_provider,
      provider_question_id
    )
    select
      lower(coalesce(nullif(v_question->>'subject', ''), 'general')),
      coalesce(nullif(btrim(v_question->>'topic'), ''), 'General'),
      p_exam_year,
      'medium',
      v_question_text,
      btrim(v_options->>'A'),
      btrim(v_options->>'B'),
      btrim(v_options->>'C'),
      btrim(v_options->>'D'),
      nullif(btrim(v_options->>'E'), ''),
      v_answer,
      nullif(btrim(v_question->>'solution'), ''),
      nullif(btrim(v_question->>'passage'), ''),
      p_examination,
      'UNVERIFIED',
      'Imported from SdashAPI. Pending answer and content review before publication.',
      false,
      'question_bank',
      nullif(btrim(v_question->>'image'), ''),
      'sdashapi',
      btrim(v_question->>'id')
    where not exists (
      select 1
      from public.questions existing
      where upper(coalesce(existing.examination, '')) = upper(p_examination)
        and existing.year = p_exam_year
        and lower(existing.subject) = lower(coalesce(nullif(v_question->>'subject', ''), 'general'))
        and existing.content_fingerprint = v_fingerprint
    )
    on conflict do nothing;
  end loop;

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

-- Preserve the existing service-role-only execution boundary.
revoke all on function public.create_idempotent_sdashapi_exam_session(
  uuid, uuid, uuid, text, text, integer, text[], jsonb, jsonb, integer, jsonb
) from public, anon, authenticated;
grant execute on function public.create_idempotent_sdashapi_exam_session(
  uuid, uuid, uuid, text, text, integer, text[], jsonb, jsonb, integer, jsonb
) to service_role;
