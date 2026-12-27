create or replace function public.live_quiz_finalize_room_scores_internal(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.quiz_answers a
  set is_correct = (upper(coalesce(a.selected_option, '')) = k.correct_answer),
      points_awarded = case
        when upper(coalesce(a.selected_option, '')) = k.correct_answer then 10
        else 0
      end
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
end;
$$;

revoke all on function public.live_quiz_finalize_room_scores_internal(uuid)
  from public, anon, authenticated;
grant execute on function public.live_quiz_finalize_room_scores_internal(uuid)
  to service_role;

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
  select * into v_room
  from public.quiz_rooms
  where id = p_room_id
  for update;

  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.host_id <> p_user_id then raise exception 'HOST_ONLY'; end if;
  if v_room.status = 'ended' then
    perform public.live_quiz_finalize_room_scores_internal(p_room_id);
    return jsonb_build_object('status', 'ended', 'already_ended', true);
  end if;

  perform public.live_quiz_finalize_room_scores_internal(p_room_id);

  update public.quiz_rooms
  set status = 'ended',
      ended_at = clock_timestamp(),
      is_locked = true,
      paused_at = null,
      paused_remaining_seconds = null,
      paused_duration_remaining_seconds = null,
      paused_reveal_remaining_seconds = null,
      updated_at = now()
  where id = p_room_id;

  return jsonb_build_object('status', 'ended');
end;
$$;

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
  if v_room.host_id <> p_user_id then raise exception 'HOST_ONLY'; end if;
  if v_room.status <> 'live' then raise exception 'ROOM_NOT_LIVE'; end if;

  if v_room.started_at is null
     or clock_timestamp() >= v_room.started_at + make_interval(secs => v_room.duration_seconds) then
    perform public.live_quiz_finalize_room_scores_internal(p_room_id);
    update public.quiz_rooms
    set status = 'ended', ended_at = clock_timestamp(), is_locked = true, updated_at = now()
    where id = p_room_id;
    return jsonb_build_object('status', 'ended', 'quiz_expired', true);
  end if;

  if v_room.reveal_until is not null and clock_timestamp() < v_room.reveal_until then
    raise exception 'REVEAL_PERIOD_ACTIVE';
  end if;

  v_next := v_room.current_question_index + 1;
  if v_next >= v_room.num_questions then
    perform public.live_quiz_finalize_room_scores_internal(p_room_id);
    update public.quiz_rooms
    set status = 'ended', ended_at = clock_timestamp(), is_locked = true, updated_at = now()
    where id = p_room_id;
    return jsonb_build_object('status', 'ended');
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

revoke all on function public.live_quiz_end_room_internal(uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.live_quiz_advance_room_internal(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.live_quiz_end_room_internal(uuid, uuid)
  to service_role;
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
  if v_room.host_id <> p_user_id then raise exception 'HOST_ONLY'; end if;
  if v_room.status <> 'ended' then raise exception 'QUIZ_NOT_ENDED'; end if;

  with question_topics as (
    select
      (question.ordinality - 1)::integer as question_index,
      coalesce(nullif(trim(question.item->>'topic'), ''), 'Other / topic not tagged') as topic
    from jsonb_array_elements(v_room.questions) with ordinality as question(item, ordinality)
  ),
  participant_topics as (
    select
      participant.user_id,
      topic.topic,
      count(*)::integer as total,
      (count(answer.id) filter (
        where answer.id is not null and answer.selected_option is not null
      ))::integer as answered,
      (count(answer.id) filter (
        where answer.id is not null and answer.is_correct
      ))::integer as correct
    from public.quiz_participants participant
    cross join question_topics topic
    left join public.quiz_answers answer
      on answer.room_id = p_room_id
      and answer.user_id = participant.user_id
      and answer.question_index = topic.question_index
    where participant.room_id = p_room_id
    group by participant.user_id, topic.topic
  ),
  participant_summaries as (
    select
      participant.user_id,
      participant.display_name,
      participant.score,
      coalesce(sum(topic.correct), 0)::integer as correct,
      coalesce(sum(topic.total), 0)::integer as total,
      coalesce(sum(topic.answered), 0)::integer as answered
    from public.quiz_participants participant
    left join participant_topics topic on topic.user_id = participant.user_id
    where participant.room_id = p_room_id
    group by participant.user_id, participant.display_name, participant.score
  ),
  cohort_topics as (
    select
      topic.topic,
      sum(topic.correct)::integer as correct,
      sum(topic.total)::integer as total,
      sum(topic.answered)::integer as answered,
      count(*)::integer as participants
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
          'total', participant.total,
          'answered', participant.answered,
          'accuracy', case when participant.total > 0
            then round(100.0 * participant.correct / participant.total)::integer
            else 0
          end,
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
