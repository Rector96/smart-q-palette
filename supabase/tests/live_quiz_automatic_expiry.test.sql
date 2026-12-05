begin;

create extension if not exists pgtap with schema extensions;

create temp table live_quiz_expiry_test_ids (
  host_id uuid not null,
  submitted_player_id uuid not null,
  outsider_id uuid not null,
  room_id uuid not null,
  assigned_room_id uuid not null,
  submitted_at timestamptz not null
) on commit drop;

insert into live_quiz_expiry_test_ids
values (
  gen_random_uuid(),
  gen_random_uuid(),
  gen_random_uuid(),
  gen_random_uuid(),
  gen_random_uuid(),
  clock_timestamp() - interval '30 minutes'
);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_user_meta_data, created_at, updated_at
)
select host_id, 'authenticated', 'authenticated',
       'expiry-host-' || host_id::text || '@example.test', '',
       clock_timestamp(), '{}'::jsonb, now(), now()
from live_quiz_expiry_test_ids
union all
select submitted_player_id, 'authenticated', 'authenticated',
       'expiry-submitted-' || submitted_player_id::text || '@example.test', '',
       clock_timestamp(), '{}'::jsonb, now(), now()
from live_quiz_expiry_test_ids
union all
select outsider_id, 'authenticated', 'authenticated',
       'expiry-outsider-' || outsider_id::text || '@example.test', '',
       clock_timestamp(), '{}'::jsonb, now(), now()
from live_quiz_expiry_test_ids;

insert into public.quiz_rooms (
  id, host_id, subject, game_mode, num_questions, time_per_question,
  room_code, status, questions, expires_at, session_mode, duration_seconds,
  started_at, is_locked
)
select room_id, host_id, 'Test', 'group', 2, 30,
       'EX' || substr(replace(room_id::text, '-', ''), 1, 8),
       'live', '[]'::jsonb, now() + interval '2 hours', 'live', 60,
       clock_timestamp() - interval '90 seconds', false
from live_quiz_expiry_test_ids;

insert into public.quiz_rooms (
  id, host_id, subject, game_mode, num_questions, time_per_question,
  room_code, status, questions, expires_at, session_mode, duration_seconds,
  assignment_deadline, started_at, is_locked
)
select assigned_room_id, host_id, 'Test', 'group', 1, 30,
       'AX' || substr(replace(assigned_room_id::text, '-', ''), 1, 8),
       'live', '[]'::jsonb, now() + interval '2 hours', 'assigned', 60,
       now() - interval '1 hour', clock_timestamp() - interval '90 seconds', false
from live_quiz_expiry_test_ids;

insert into public.quiz_participants (
  room_id, user_id, display_name, score, is_connected, is_submitted, submitted_at
)
select room_id, host_id, 'Disconnected host', 0, false, false, null
from live_quiz_expiry_test_ids
union all
select room_id, submitted_player_id, 'Already submitted', 77, true, true, submitted_at
from live_quiz_expiry_test_ids;

insert into private.quiz_room_answer_keys (room_id, question_index, correct_answer)
select room_id, 0, 'A'
from live_quiz_expiry_test_ids;

insert into public.quiz_answers (
  room_id, user_id, question_index, selected_option, is_correct, points_awarded
)
select room_id, host_id, 0, 'A', true, 15
from live_quiz_expiry_test_ids
union all
select room_id, host_id, 1, 'A', true, 15
from live_quiz_expiry_test_ids
union all
select room_id, submitted_player_id, 0, 'B', false, 0
from live_quiz_expiry_test_ids;

select plan(12);

select is(
  public.live_quiz_expire_due_rooms_internal(),
  1,
  'the scheduler finalizes one expired live room'
);

select is(
  (select status from public.quiz_rooms, live_quiz_expiry_test_ids
   where quiz_rooms.id = live_quiz_expiry_test_ids.room_id),
  'ended',
  'the expired room is ended'
);

select ok(
  (select p.is_submitted and p.score = 10 and not p.is_connected
   from public.quiz_participants p, live_quiz_expiry_test_ids f
   where p.room_id = f.room_id and p.user_id = f.host_id),
  'a disconnected host participant is finalized and scored from saved answers'
);

select is(
  (select a.points_awarded
   from public.quiz_answers a, live_quiz_expiry_test_ids f
   where a.room_id = f.room_id and a.user_id = f.host_id and a.question_index = 1),
  0,
  'an answer without a key awards no points'
);

select is(
  (select a.is_correct
   from public.quiz_answers a, live_quiz_expiry_test_ids f
   where a.room_id = f.room_id and a.user_id = f.host_id and a.question_index = 1),
  false,
  'an answer without a key is not correct'
);

select is(
  (select p.score
   from public.quiz_participants p, live_quiz_expiry_test_ids f
   where p.room_id = f.room_id and p.user_id = f.submitted_player_id),
  77,
  'an already-submitted participant retains their finalized score'
);

select is(
  (select p.submitted_at
   from public.quiz_participants p, live_quiz_expiry_test_ids f
   where p.room_id = f.room_id and p.user_id = f.submitted_player_id),
  (select submitted_at from live_quiz_expiry_test_ids),
  'an already-submitted participant retains their submission time'
);

select is(
  public.live_quiz_expire_due_rooms_internal(),
  0,
  'repeated scheduler execution does not finalize the room twice'
);

select is(
  (public.live_quiz_finalize_expired_room_internal(
    (select host_id from live_quiz_expiry_test_ids),
    (select room_id from live_quiz_expiry_test_ids)
  ) ->> 'already_ended')::boolean,
  true,
  'the room finalizer is idempotent'
);

select is(
  (select status from public.quiz_rooms, live_quiz_expiry_test_ids
   where quiz_rooms.id = live_quiz_expiry_test_ids.assigned_room_id),
  'live',
  'the expiry scheduler does not finalize assigned rooms'
);

select throws_ok(
  format(
    'select public.live_quiz_finalize_expired_room_internal(%L::uuid, %L::uuid)',
    (select outsider_id from live_quiz_expiry_test_ids),
    (select room_id from live_quiz_expiry_test_ids)
  ),
  'P0001',
  'HOST_ONLY',
  'a non-host cannot directly finalize a room'
);

select is(
  (select count(*)::integer
   from cron.job
   where database = current_database()
     and command = 'select public.live_quiz_expire_due_rooms_internal();'),
  1,
  'exactly one automatic expiry cron job is scheduled'
);

select * from finish();

rollback;
