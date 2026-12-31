-- Do not expose other participants' live scores until they submit.
create or replace function private.is_live_quiz_member(
  p_room_id uuid,
  p_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    p_user_id = (select auth.uid())
    and exists (
      select 1
      from public.quiz_participants p
      where p.room_id = p_room_id
        and p.user_id = p_user_id
        and p.left_at is null
    );
$$;

revoke all on function private.is_live_quiz_member(uuid, uuid)
  from public, anon;
grant execute on function private.is_live_quiz_member(uuid, uuid)
  to authenticated, service_role;
create or replace function private.is_live_quiz_host(p_room_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
  p_user_id = (select auth.uid())
  and exists (
    select 1
    from public.quiz_rooms room
    where room.id = p_room_id
      and room.host_id = p_user_id
  );
$$;

revoke all on function private.is_live_quiz_host(uuid, uuid)
  from public, anon;
grant execute on function private.is_live_quiz_host(uuid, uuid)
  to authenticated, service_role;

drop policy if exists "Live quiz members can read room participants"
  on public.quiz_participants;
drop policy if exists "Live quiz learners can read their own participant row"
  on public.quiz_participants;
create policy "Live quiz learners can read their own participant row"
on public.quiz_participants
for select to authenticated
using (
  private.is_live_quiz_member(room_id, (select auth.uid()))
  and user_id = (select auth.uid())
);

drop policy if exists "Live quiz hosts can read room participants"
  on public.quiz_participants;
create policy "Live quiz hosts can read room participants"
on public.quiz_participants
for select to authenticated
using (
  private.is_live_quiz_host(room_id, (select auth.uid()))
  and is_submitted
);

drop policy if exists "Players can read only their own submitted answers"
  on public.quiz_answers;
create policy "Players can read only their own submitted answers"
on public.quiz_answers
for select to authenticated
using (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.quiz_participants participant
    where participant.room_id = quiz_answers.room_id
      and participant.user_id = (select auth.uid())
      and participant.is_submitted
  )
);

create or replace function public.live_quiz_finalize_room_scores_internal(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.quiz_answers
  set is_correct = false,
      points_awarded = 0
  where room_id = p_room_id;
  update public.quiz_answers answer
  set is_correct = upper(coalesce(answer.selected_option, '')) = answer_key.correct_answer,
      points_awarded = case
        when upper(coalesce(answer.selected_option, '')) = answer_key.correct_answer then 10
        else 0
      end
  from private.quiz_room_answer_keys answer_key
  where answer.room_id = p_room_id
    and answer_key.room_id = answer.room_id
    and answer_key.question_index = answer.question_index;

  update public.quiz_participants participant
  set score = coalesce((
    select sum(answer.points_awarded)::integer
    from public.quiz_answers answer
    where answer.room_id = p_room_id
      and answer.user_id = participant.user_id
  ), 0)
  where participant.room_id = p_room_id;
end;
$$;

revoke all on function public.live_quiz_finalize_room_scores_internal(uuid)
  from public, anon, authenticated;
grant execute on function public.live_quiz_finalize_room_scores_internal(uuid)
  to service_role;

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
  if p_user_id is null or v_room.host_id is distinct from p_user_id then
    raise exception 'HOST_ONLY';
  end if;
  if v_room.status = 'ended' then
    return jsonb_build_object('status', 'ended', 'already_ended', true);
  end if;
  if v_room.status <> 'live' then raise exception 'ROOM_NOT_LIVE'; end if;
  if v_room.started_at is null
     or clock_timestamp() < v_room.started_at + make_interval(secs => v_room.duration_seconds) then
    raise exception 'QUIZ_TIME_NOT_EXPIRED';
  end if;

  perform public.live_quiz_finalize_room_scores_internal(p_room_id);

  update public.quiz_rooms
  set status = 'ended',
      ended_at = clock_timestamp(),
      is_locked = true,
      updated_at = now()
  where id = p_room_id;

  return jsonb_build_object('status', 'ended', 'expired', true);
end;
$$;

revoke all on function public.live_quiz_finalize_expired_room_internal(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.live_quiz_finalize_expired_room_internal(uuid, uuid)
  to service_role;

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
  select * into v_room
  from public.quiz_rooms
  where id = p_room_id
  for update;

  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.host_id = p_user_id
     and not coalesce(v_room.host_participates, false) then
    raise exception 'HOST_PARTICIPATION_DISABLED';
  end if;
  if v_room.status <> 'live' then raise exception 'ROOM_NOT_LIVE'; end if;
  if p_question_index < 0 or p_question_index >= v_room.num_questions then
    raise exception 'INVALID_QUESTION_INDEX';
  end if;

  select * into v_participant
  from public.quiz_participants
  where room_id = p_room_id and user_id = p_user_id
  for update;

  if not found then raise exception 'NOT_A_PARTICIPANT'; end if;
  if v_participant.left_at is not null then raise exception 'PARTICIPANT_LEFT'; end if;
  if v_participant.is_submitted then raise exception 'QUIZ_ALREADY_SUBMITTED'; end if;

  if v_room.started_at is null
     or clock_timestamp() >= v_room.started_at + make_interval(secs => v_room.duration_seconds) then
    return jsonb_build_object('quiz_expired', true);
  end if;

  v_selected := upper(nullif(trim(p_selected_option), ''));
  if v_selected not in ('A', 'B', 'C', 'D', 'E') then v_selected := null; end if;
  if v_selected = 'E'
     and nullif(trim(v_room.questions -> p_question_index ->> 'option_e'), '') is null then
    v_selected := null;
  end if;

  v_elapsed := greatest(
    0,
    floor(extract(epoch from (clock_timestamp() - v_room.started_at)))::integer
  );

  insert into public.quiz_answers (
    room_id, user_id, question_index, selected_option, time_taken,
    is_correct, points_awarded, answered_at
  )
  values (
    p_room_id, p_user_id, p_question_index, v_selected,
    least(v_elapsed, v_room.duration_seconds), false, 0, clock_timestamp()
  )
  on conflict (room_id, user_id, question_index)
  do update set
    selected_option = excluded.selected_option,
    time_taken = excluded.time_taken,
    answered_at = clock_timestamp(),
    is_correct = false,
    points_awarded = 0;

  return jsonb_build_object(
    'saved', true,
    'question_index', p_question_index,
    'selected_option', v_selected
  );
end;
$$;

revoke all on function public.live_quiz_save_answer_internal(uuid, uuid, integer, text)
  from public, anon, authenticated;
grant execute on function public.live_quiz_save_answer_internal(uuid, uuid, integer, text)
  to service_role;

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
  if v_room.host_id = p_user_id
     and not coalesce(v_room.host_participates, false) then
    raise exception 'HOST_PARTICIPATION_DISABLED';
  end if;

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
  if v_participant.left_at is not null then raise exception 'PARTICIPANT_LEFT'; end if;
  if v_room.status <> 'live' then raise exception 'ROOM_NOT_LIVE'; end if;

  if v_room.started_at is null
     or clock_timestamp() >= v_room.started_at + make_interval(secs => v_room.duration_seconds) then
    raise exception 'QUIZ_TIME_EXPIRED';
  end if;

  update public.quiz_answers
  set is_correct = false,
      points_awarded = 0
  where room_id = p_room_id
    and user_id = p_user_id;
  update public.quiz_answers answer
  set is_correct = upper(coalesce(answer.selected_option, '')) = answer_key.correct_answer,
      points_awarded = case
        when upper(coalesce(answer.selected_option, '')) = answer_key.correct_answer then 10
        else 0
      end
  from private.quiz_room_answer_keys answer_key
  where answer.room_id = p_room_id
    and answer.user_id = p_user_id
    and answer_key.room_id = answer.room_id
    and answer_key.question_index = answer.question_index;

  select coalesce(sum(points_awarded), 0)::integer
  into v_score
  from public.quiz_answers
  where room_id = p_room_id and user_id = p_user_id;

  update public.quiz_participants
  set score = v_score,
      is_submitted = true,
      submitted_at = clock_timestamp()
  where room_id = p_room_id and user_id = p_user_id;

  select bool_and(is_submitted)
  into v_all_submitted
  from public.quiz_participants
  where room_id = p_room_id and left_at is null;

  return jsonb_build_object(
    'submitted', true,
    'score', v_score,
    'all_submitted', coalesce(v_all_submitted, false)
  );
end;
$$;

revoke all on function public.live_quiz_finalize_participant_internal(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.live_quiz_finalize_participant_internal(uuid, uuid)
  to service_role;

create or replace function public.live_quiz_leave_participant_internal(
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
  v_already_left boolean;
begin
  if p_user_id is null or p_room_id is null then
    raise exception 'INVALID_ROOM_DETAILS';
  end if;

  select * into v_room
  from public.quiz_rooms
  where id = p_room_id
  for update;

  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.host_id = p_user_id then raise exception 'HOST_CANNOT_LEAVE'; end if;

  select * into v_participant
  from public.quiz_participants
  where room_id = p_room_id and user_id = p_user_id
  for update;

  if not found then raise exception 'NOT_A_PARTICIPANT'; end if;
  v_already_left := v_participant.left_at is not null;

  update public.quiz_participants
  set left_at = coalesce(left_at, clock_timestamp()),
      is_connected = false
  where room_id = p_room_id and user_id = p_user_id;

  return jsonb_build_object(
    'left', true,
    'already_left', v_already_left,
    'room_ended', v_room.status = 'ended'
  );
end;
$$;

revoke all on function public.live_quiz_leave_participant_internal(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.live_quiz_leave_participant_internal(uuid, uuid)
  to service_role;

create or replace function public.live_quiz_advance_room_internal(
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
  v_next integer;
begin
  select * into v_room
  from public.quiz_rooms
  where id = p_room_id
  for update;

  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if p_user_id is null or v_room.host_id is distinct from p_user_id then
    raise exception 'HOST_ONLY';
  end if;
  if v_room.status <> 'live' then raise exception 'ROOM_NOT_LIVE'; end if;

  if v_room.started_at is null
     or clock_timestamp() >= v_room.started_at + make_interval(secs => v_room.duration_seconds) then
    perform public.live_quiz_finalize_room_scores_internal(p_room_id);
    update public.quiz_rooms
    set status = 'ended',
        ended_at = clock_timestamp(),
        is_locked = true,
        updated_at = now()
    where id = p_room_id;
    return jsonb_build_object('status', 'ended', 'quiz_expired', true);
  end if;

  if v_room.reveal_until is not null and clock_timestamp() < v_room.reveal_until then
    raise exception 'REVEAL_PERIOD_ACTIVE';
  end if;

  v_next := v_room.current_question_index + 1;
  if v_next >= v_room.num_questions then
    return jsonb_build_object(
      'status', 'live',
      'current_question_index', v_room.current_question_index,
      'quiz_complete', true
    );
  end if;

  update public.quiz_rooms
  set current_question_index = v_next,
      question_started_at = clock_timestamp(),
      reveal_until = null,
      updated_at = now()
  where id = p_room_id;

  return jsonb_build_object('status', 'live', 'current_question_index', v_next);
end;
$$;

revoke all on function public.live_quiz_advance_room_internal(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.live_quiz_advance_room_internal(uuid, uuid)
  to service_role;

create or replace function public.live_quiz_host_analytics_internal(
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
  v_analytics jsonb;
begin
  select * into v_room
  from public.quiz_rooms
  where id = p_room_id;

  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if p_user_id is null or v_room.host_id is distinct from p_user_id then
    raise exception 'HOST_ONLY';
  end if;
  if v_room.status not in ('live', 'ended') then raise exception 'QUIZ_NOT_LIVE'; end if;

  with submitted_participants as (
    select participant.user_id, participant.display_name, participant.score, participant.submitted_at
    from public.quiz_participants participant
    where participant.room_id = p_room_id
      and participant.is_submitted
      and (
        participant.user_id <> v_room.host_id
        or coalesce(v_room.host_participates, false)
      )
  ),
  question_data as (
    select
      (question.ordinality - 1)::integer as question_index,
      question.item,
      coalesce(nullif(trim(question.item->>'topic'), ''), 'Other / topic not tagged') as topic
    from jsonb_array_elements(v_room.questions) with ordinality as question(item, ordinality)
  ),
  participant_topics as (
    select
      participant.user_id,
      question.topic,
      count(*)::integer as total,
      count(*) filter (where answer.selected_option is not null)::integer as answered,
      count(*) filter (where answer.is_correct)::integer as correct
    from submitted_participants participant
    cross join question_data question
    left join public.quiz_answers answer
      on answer.room_id = p_room_id
      and answer.user_id = participant.user_id
      and answer.question_index = question.question_index
    group by participant.user_id, question.topic
  ),
  participant_summaries as (
    select
      participant.user_id,
      participant.display_name,
      participant.score,
      coalesce(sum(topic.correct), 0)::integer as correct,
      coalesce(sum(topic.total), 0)::integer as total,
      coalesce(sum(topic.answered), 0)::integer as answered,
      case
        when v_room.started_at is null or participant.submitted_at is null then null
        else least(
          coalesce(v_room.duration_seconds, 0),
          greatest(
            0,
            floor(extract(epoch from (participant.submitted_at - v_room.started_at)))::integer
          )
        )
      end as time_used_seconds
    from submitted_participants participant
    left join participant_topics topic on topic.user_id = participant.user_id
    group by
      participant.user_id,
      participant.display_name,
      participant.score,
      participant.submitted_at
  ),
  cohort_topics as (
    select
      topic.topic,
      sum(topic.correct)::integer as correct,
      sum(topic.total)::integer as total,
      sum(topic.answered)::integer as answered,
      count(distinct topic.user_id)::integer as participants
    from participant_topics topic
    group by topic.topic
  )
  select jsonb_build_object(
    'participants',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'user_id', participant.user_id,
          'display_name', participant.display_name,
          'score', participant.score,
          'correct', participant.correct,
          'incorrect', participant.answered - participant.correct,
          'total', participant.total,
          'answered', participant.answered,
          'unanswered', participant.total - participant.answered,
          'accuracy', case when participant.total > 0
            then round(100.0 * participant.correct / participant.total)::integer
            else 0
          end,
          'time_used_seconds', participant.time_used_seconds,
          'topics',
          coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'topic', topic.topic,
                'correct', topic.correct,
                'total', topic.total,
                'answered', topic.answered,
                'accuracy', case when topic.total > 0
                  then round(100.0 * topic.correct / topic.total)::integer
                  else 0
                end
              )
              order by
                case when topic.total > 0 then round(100.0 * topic.correct / topic.total)::integer else 0 end,
                topic.topic
            )
            from participant_topics topic
            where topic.user_id = participant.user_id
          ), '[]'::jsonb),
          'question_review',
          coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'question_index', question.question_index,
                'topic', question.topic,
                'question_text', question.item->>'question_text',
                'passage', question.item->>'passage',
                'diagram_url', question.item->>'diagram_url',
                'options', jsonb_strip_nulls(jsonb_build_object(
                  'A', question.item->>'option_a',
                  'B', question.item->>'option_b',
                  'C', question.item->>'option_c',
                  'D', question.item->>'option_d',
                  'E', nullif(question.item->>'option_e', '')
                )),
                'selected_option', answer.selected_option,
                'correct_answer', answer_key.correct_answer,
                'is_correct', coalesce(answer.is_correct, false),
                'answered', answer.selected_option is not null,
                'explanation', answer_key.explanation,
                'exam_hint', answer_key.exam_hint
              )
              order by question.question_index
            )
            from question_data question
            left join public.quiz_answers answer
              on answer.room_id = p_room_id
              and answer.user_id = participant.user_id
              and answer.question_index = question.question_index
            left join private.quiz_room_answer_keys answer_key
              on answer_key.room_id = p_room_id
              and answer_key.question_index = question.question_index
          ), '[]'::jsonb)
        )
        order by participant.score desc, participant.display_name
      )
      from participant_summaries participant
    ), '[]'::jsonb),
    'topics',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'topic', topic.topic,
          'correct', topic.correct,
          'total', topic.total,
          'answered', topic.answered,
          'accuracy', case when topic.total > 0
            then round(100.0 * topic.correct / topic.total)::integer
            else 0
          end,
          'participants', topic.participants
        )
        order by
          case when topic.total > 0 then round(100.0 * topic.correct / topic.total)::integer else 0 end,
          topic.topic
      )
      from cohort_topics topic
    ), '[]'::jsonb)
  ) into v_analytics;

  return v_analytics;
end;
$$;

revoke all on function public.live_quiz_host_analytics_internal(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.live_quiz_host_analytics_internal(uuid, uuid)
  to service_role;