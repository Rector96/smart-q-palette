-- SECURITY DEFINER result-card RPCs bypass table RLS. Require a live,
-- non-anonymized authenticated session inside each student-owned RPC.

create or replace function public.create_cbt_result_share_card(
  p_session_id uuid,
  p_student_name text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.exam_sessions%rowtype;
  v_name text;
  v_token uuid;
begin
  if not private.is_active_auth_session() then
    raise exception 'An active student account is required.' using errcode = '42501';
  end if;

  v_name := left(trim(regexp_replace(coalesce(p_student_name, ''), '\s+', ' ', 'g')), 80);
  if v_name !~ '^[[:alpha:]][[:alpha:]'' .-]{1,79}$' then
    raise exception 'Enter a valid name for your result card.';
  end if;

  select * into v_session
  from public.exam_sessions
  where id = p_session_id
    and user_id = auth.uid()
    and completed = true;

  if not found then
    raise exception 'Only your completed CBT results can be shared.';
  end if;

  if v_session.total_questions < 1
     or v_session.correct_answers < 0
     or v_session.correct_answers > v_session.total_questions then
    raise exception 'This CBT result is incomplete or invalid.';
  end if;

  insert into public.result_share_cards (
    user_id, first_name, student_name, score, total_questions, subject,
    exam_label, exam_year, score_percentage, completed_at, session_id, is_cbt_result
  )
  values (
    auth.uid(),
    left(split_part(v_name, ' ', 1), 32),
    v_name,
    v_session.correct_answers,
    v_session.total_questions,
    left(array_to_string(v_session.subjects, ', '), 100),
    left(coalesce(nullif(trim(v_session.examination), ''), initcap(v_session.mode)), 80),
    v_session.exam_year,
    round(v_session.score_percentage, 2),
    v_session.completed_at,
    v_session.id,
    true
  )
  returning token into v_token;

  return v_token;
end;
$$;

create or replace function public.create_result_share_card(
  p_first_name text,
  p_score integer,
  p_total_questions integer,
  p_subject text,
  p_rank_position integer,
  p_participant_count integer,
  p_best_score_this_week integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_first_name text;
  v_subject text;
  v_token uuid;
begin
  if not private.is_active_auth_session() then
    raise exception 'An active student account is required.' using errcode = '42501';
  end if;

  v_first_name := split_part(
    left(regexp_replace(trim(coalesce(p_first_name, '')), '[^[:alpha:] -]', '', 'g'), 32),
    ' ',
    1
  );
  v_subject := left(trim(coalesce(p_subject, '')), 100);

  if trim(coalesce(p_first_name, '')) !~ '^[[:alpha:]][[:alpha:]'' -]{0,31}$'
     or v_first_name = '' or v_subject = ''
     or p_score < 0 or p_total_questions < 1 or p_score > p_total_questions
     or (p_rank_position is null) <> (p_participant_count is null)
     or (p_rank_position is not null and (p_rank_position < 1 or p_participant_count < p_rank_position))
     or (p_best_score_this_week is not null and p_best_score_this_week not between 0 and 100) then
    raise exception 'The quiz result is incomplete or invalid.';
  end if;

  insert into public.result_share_cards (
    user_id, first_name, score, total_questions, subject, rank_position, participant_count, best_score_this_week
  )
  values (
    auth.uid(), v_first_name, p_score, p_total_questions, v_subject,
    p_rank_position, p_participant_count, p_best_score_this_week
  )
  returning token into v_token;

  return v_token;
end;
$$;

create or replace function public.get_my_cbt_result_share_card(p_session_id uuid)
returns table(token uuid, created_at timestamptz, is_revoked boolean, student_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.token, c.created_at, c.is_revoked, coalesce(c.student_name, c.first_name)
  from public.result_share_cards c
  where c.session_id = p_session_id
    and c.user_id = auth.uid()
    and c.is_cbt_result = true
    and private.is_active_auth_session()
  order by c.created_at desc
  limit 1;
$$;

create or replace function public.revoke_result_share_card(p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
begin
  if not private.is_active_auth_session() then
    raise exception 'An active student account is required.' using errcode = '42501';
  end if;

  update public.result_share_cards
  set is_revoked = true, revoked_at = clock_timestamp()
  where token = p_token
    and user_id = auth.uid()
    and is_cbt_result = true
    and is_revoked = false;

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;


-- Public links remain usable only while their card is explicitly active.
-- This function is intentionally callable without authentication for sharing.
create or replace function public.get_result_share_card(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'first_name', c.first_name,
    'score', c.score,
    'total_questions', c.total_questions,
    'subject', c.subject,
    'rank_position', c.rank_position,
    'participant_count', c.participant_count,
    'best_score_this_week', c.best_score_this_week
  )
  from public.result_share_cards c
  where c.token = p_token
    and c.is_revoked = false
  limit 1;
$$;

revoke all on function public.get_result_share_card(uuid) from public;
grant execute on function public.get_result_share_card(uuid) to anon, authenticated;
