begin;

create extension if not exists pgtap with schema extensions;

create temp table live_quiz_participant_submit_test_ids (
  host_id uuid not null,
  player_id uuid not null,
  room_id uuid not null
) on commit drop;

insert into live_quiz_participant_submit_test_ids
values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid());

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_user_meta_data, created_at, updated_at
)
select host_id, 'authenticated', 'authenticated',
       'submit-host-' || host_id::text || '@example.test', '',
       clock_timestamp(), '{}'::jsonb, now(), now()
from live_quiz_participant_submit_test_ids
union all
select player_id, 'authenticated', 'authenticated',
       'submit-player-' || player_id::text || '@example.test', '',
       clock_timestamp(), '{}'::jsonb, now(), now()
from live_quiz_participant_submit_test_ids;

insert into public.quiz_rooms (
  id, host_id, subject, game_mode, num_questions, time_per_question,
  room_code, status, questions, expires_at, session_mode, duration_seconds,
  started_at, is_locked, host_participates
)
select room_id, host_id, 'Test', 'group', 1, 30,
       'SU' || substr(replace(room_id::text, '-', ''), 1, 8),
       'live', '[{"option_a":"A","option_b":"B"}]'::jsonb,
       now() + interval '2 hours', 'live', 600,
       clock_timestamp() - interval '30 seconds', false, false
from live_quiz_participant_submit_test_ids;

-- Host is deliberately not a participant; there is exactly one player.
insert into public.quiz_participants (
  room_id, user_id, display_name, score, is_connected, is_submitted
)
select room_id, player_id, 'Only player', 0, true, false
from live_quiz_participant_submit_test_ids;

insert into private.quiz_room_answer_keys (room_id, question_index, correct_answer)
select room_id, 0, 'A'
from live_quiz_participant_submit_test_ids;

insert into public.quiz_answers (
  room_id, user_id, question_index, selected_option, is_correct, points_awarded
)
select room_id, player_id, 0, 'A', false, 0
from live_quiz_participant_submit_test_ids;

create temp table live_quiz_participant_submit_result on commit drop as
select public.live_quiz_finalize_participant_internal(player_id, room_id) as result
from live_quiz_participant_submit_test_ids;

select plan(5);

select is(
  (select result ->> 'submitted' from live_quiz_participant_submit_result),
  'true',
  'the participant submission succeeds'
);

select is(
  (select p.is_submitted
   from public.quiz_participants p, live_quiz_participant_submit_test_ids t
   where p.room_id = t.room_id and p.user_id = t.player_id),
  true,
  'the submitting participant is finalized'
);

select is(
  (select p.score
   from public.quiz_participants p, live_quiz_participant_submit_test_ids t
   where p.room_id = t.room_id and p.user_id = t.player_id),
  10,
  'the participant score is calculated'
);

select is(
  (select r.status
   from public.quiz_rooms r, live_quiz_participant_submit_test_ids t
   where r.id = t.room_id),
  'live',
  'the room remains live after its only participant submits while the host is not playing'
);

select ok(
  (select r.ended_at is null and not r.is_locked
   from public.quiz_rooms r, live_quiz_participant_submit_test_ids t
   where r.id = t.room_id),
  'participant submission does not lock or end the room'
);

select * from finish();

rollback;
