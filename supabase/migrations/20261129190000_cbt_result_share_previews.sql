-- Secure public previews for completed ROCKCBT CBT results.
alter table public.result_share_cards
  add column if not exists is_cbt_result boolean not null default false,
  add column if not exists student_name text,
  add column if not exists exam_label text,
  add column if not exists exam_year integer,
  add column if not exists score_percentage numeric(5,2),
  add column if not exists completed_at timestamptz,
  add column if not exists session_id uuid references public.exam_sessions(id) on delete cascade,
  add column if not exists is_revoked boolean not null default false,
  add column if not exists revoked_at timestamptz;

create index if not exists result_share_cards_session_id_idx
  on public.result_share_cards(session_id) where session_id is not null;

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
  if auth.uid() is null then
    raise exception 'Sign in to share your result.';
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

revoke all on function public.create_cbt_result_share_card(uuid, text) from public, anon;
grant execute on function public.create_cbt_result_share_card(uuid, text) to authenticated;

create or replace function public.get_result_share_card(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'first_name', c.first_name,
    'student_name', c.student_name,
    'score', c.score,
    'total_questions', c.total_questions,
    'subject', c.subject,
    'rank_position', c.rank_position,
    'participant_count', c.participant_count,
    'best_score_this_week', c.best_score_this_week,
    'is_cbt_result', c.is_cbt_result,
    'exam_label', c.exam_label,
    'exam_year', c.exam_year,
    'score_percentage', c.score_percentage,
    'completed_at', c.completed_at
  )
  from public.result_share_cards c
  where c.token = p_token
    and c.is_revoked = false
  limit 1;
$$;

revoke all on function public.get_result_share_card(uuid) from public;
grant execute on function public.get_result_share_card(uuid) to anon, authenticated;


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
  order by c.created_at desc
  limit 1;
$$;

revoke all on function public.get_my_cbt_result_share_card(uuid) from public, anon;
grant execute on function public.get_my_cbt_result_share_card(uuid) to authenticated;

create or replace function public.revoke_result_share_card(p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in to manage your shared result.';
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

revoke all on function public.revoke_result_share_card(uuid) from public, anon;
grant execute on function public.revoke_result_share_card(uuid) to authenticated;
