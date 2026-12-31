-- Restore the live, submitted-player host report contract expected by QuizRoom.
-- Only submitted players are included; answer keys remain private behind this
-- service-role-only RPC. Reports can be read while the room is live or ended.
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

-- Write presence using the authenticated identity from the JWT. This avoids
-- PostgREST upsert RLS conflicts while never accepting a caller-supplied user ID.
create or replace function public.set_own_online_presence(
  p_display_name text,
  p_current_page text,
  p_current_subject text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode = '42501';
  end if;

  insert into public.online_presence (
    user_id, display_name, current_page, current_subject, last_seen
  )
  values (
    v_user_id,
    coalesce(nullif(trim(p_display_name), ''), 'Anonymous'),
    nullif(trim(p_current_page), ''),
    nullif(trim(p_current_subject), ''),
    clock_timestamp()
  )
  on conflict (user_id) do update
  set display_name = excluded.display_name,
      current_page = excluded.current_page,
      current_subject = excluded.current_subject,
      last_seen = excluded.last_seen;
end;
$$;

revoke all on function public.set_own_online_presence(text, text, text)
  from public, anon;
grant execute on function public.set_own_online_presence(text, text, text)
  to authenticated;
