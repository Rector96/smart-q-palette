begin;

select plan(68);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('10000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'live-host@example.test', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('10000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'live-player-one@example.test', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('10000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'live-player-two@example.test', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('10000000-0000-0000-0000-000000000004', 'authenticated', 'authenticated', 'live-player-new@example.test', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('10000000-0000-0000-0000-000000000005', 'authenticated', 'authenticated', 'live-outsider@example.test', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now());

-- The active-session restrictive policy requires a profile and a matching
-- auth.sessions row referenced by the JWT session_id claim. Profiles are
-- created by the auth.users trigger; seed deterministic sessions for tests.
insert into auth.sessions (id, user_id)
values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002'),
  ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('30000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000004'),
  ('30000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000005');

insert into public.quiz_rooms (
  id, host_id, subject, game_mode, num_questions, time_per_question,
  room_code, expires_at, questions, status, is_locked, allow_late_join,
  max_participants, host_participates
)
values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Biology', 'group', 1, 30, 'LOCK01', now() + interval '1 hour', '[]'::jsonb, 'waiting', true, true, 100, false),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Biology', 'group', 1, 30, 'LATE01', now() + interval '1 hour', '[]'::jsonb, 'live', false, false, 100, false),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'Biology', 'group', 1, 30, 'FULL01', now() + interval '1 hour', '[]'::jsonb, 'waiting', false, true, 2, true),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 'Biology', 'group', 1, 30, 'OPEN01', now() + interval '1 hour', '[]'::jsonb, 'waiting', false, true, 100, false),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', 'Biology', 'group', 1, 30, 'MEMBER01', now() + interval '1 hour', '[]'::jsonb, 'live', false, true, 100, false),
  ('20000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001', 'Biology', 'group', 1, 30, 'EXPIRE1', now() - interval '1 minute', '[]'::jsonb, 'live', false, true, 100, false),
  ('20000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000001', 'Biology', 'group', 1, 30, 'HOSTON1', now() + interval '1 hour', '[]'::jsonb, 'waiting', false, true, 100, true),
  ('20000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000001', 'Biology', 'group', 1, 30, 'LEAVE01', now() + interval '1 hour', '[]'::jsonb, 'live', false, true, 100, false),
  ('20000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000001', 'Biology', 'group', 2, 30, 'REPORT1', now() + interval '1 hour',
    '[{"question_text":"Question one","topic":"Cells","option_a":"A","option_b":"B","option_c":"C","option_d":"D"},{"question_text":"Question two","topic":"Genetics","option_a":"A","option_b":"B","option_c":"C","option_d":"D"}]'::jsonb,
    'live', false, true, 100, false);

insert into public.quiz_participants (room_id, user_id, display_name)
values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'Player One'),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 'Stale Host'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'Host'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', 'Player One'),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000002', 'Player One'),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000003', 'Player Two'),
  ('20000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000004', 'Leaving Player'),
  ('20000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000002', 'Report Player One'),
  ('20000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000003', 'Report Player Two');

update public.quiz_rooms
set started_at = now() - interval '30 seconds',
    duration_seconds = 600
where room_code = 'LEAVE01';

update public.quiz_rooms
set started_at = now() - interval '30 seconds',
    duration_seconds = 600
where room_code = 'REPORT1';

update public.quiz_participants
set score = 25
where room_id = '20000000-0000-0000-0000-000000000008'
  and user_id = '10000000-0000-0000-0000-000000000004';

update public.quiz_participants
set score = 10,
    is_submitted = true,
    submitted_at = now()
where room_id = '20000000-0000-0000-0000-000000000005'
  and user_id = '10000000-0000-0000-0000-000000000003';

insert into public.quiz_answers (room_id, user_id, question_index, selected_option)
values
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 0, 'A'),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000002', 0, 'A'),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000003', 0, 'B'),
  ('20000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000004', 0, 'A'),
  ('20000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000002', 0, 'A'),
  ('20000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000002', 1, 'B'),
  ('20000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000003', 0, 'B');

insert into public.quiz_answers (
  room_id, user_id, question_index, selected_option, is_correct, points_awarded
)
values (
  '20000000-0000-0000-0000-000000000008',
  '10000000-0000-0000-0000-000000000004',
  1, 'B', true, 50
);
insert into private.quiz_room_answer_keys (
  room_id, question_index, correct_answer, explanation, exam_hint
)
values
  ('20000000-0000-0000-0000-000000000008', 0, 'A', 'Leave room explanation', 'Leave room hint'),
  ('20000000-0000-0000-0000-000000000009', 0, 'A', 'First explanation', 'First hint'),
  ('20000000-0000-0000-0000-000000000009', 1, 'C', 'Second explanation', 'Second hint');

select ok(
  not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename in ('quiz_rooms', 'quiz_participants', 'quiz_answers')
      and cmd = 'SELECT'
      and lower(trim(both '()' from replace(coalesce(qual, ''), ' ', ''))) = 'true'
  ),
  'Live Quiz SELECT policies are not unconditionally permissive'
);

select ok(
  exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'quiz_rooms'
      and policyname = 'Live quiz members can read their room'
  ),
  'room members retain room access'
);

select ok(
  exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'quiz_rooms'
      and policyname = 'Live quiz hosts can read their room'
  ),
  'hosts can read rooms they own'
);

select ok(
  exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'quiz_participants'
      and policyname = 'Live quiz learners can read their own participant row'
  ),
  'learners can read their own participant row'
);

select ok(
  exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'quiz_participants'
      and policyname = 'Live quiz hosts can read room participants'
  ),
  'hosts can read participant lists for their rooms'
);

select ok(
  exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'quiz_answers'
      and policyname = 'Players can read only their own submitted answers'
  ),
  'players retain access to their own answers'
);

select ok(
  not has_table_privilege('authenticated', 'private.quiz_room_answer_keys', 'SELECT'),
  'authenticated users cannot read private answer keys'
);

select ok(
  not has_table_privilege('anon', 'private.live_quiz_join_rate_limits', 'SELECT')
  and not has_table_privilege('authenticated', 'private.live_quiz_join_rate_limits', 'SELECT')
  and not has_table_privilege('service_role', 'private.live_quiz_join_rate_limits', 'SELECT'),
  'client and service roles cannot directly read rate-limit state'
);

select ok(
  not has_table_privilege('anon', 'public.quiz_rooms', 'SELECT')
  and not has_table_privilege('anon', 'public.quiz_participants', 'SELECT')
  and not has_table_privilege('anon', 'public.quiz_answers', 'SELECT'),
  'anonymous users cannot read Live Quiz tables'
);

select ok(
  has_table_privilege('authenticated', 'public.quiz_rooms', 'SELECT')
  and has_table_privilege('authenticated', 'public.quiz_participants', 'SELECT')
  and has_table_privilege('authenticated', 'public.quiz_answers', 'SELECT'),
  'authenticated table reads remain available subject to RLS'
);

select ok(
  not has_function_privilege(
    'anon',
    'public.live_quiz_join_room_internal(uuid,text,text)',
    'EXECUTE'
  )
  and not has_function_privilege(
    'authenticated',
    'public.live_quiz_join_room_internal(uuid,text,text)',
    'EXECUTE'
  )
  and has_function_privilege(
    'service_role',
    'public.live_quiz_join_room_internal(uuid,text,text)',
    'EXECUTE'
  )
  and not has_function_privilege(
    'anon',
    'public.live_quiz_check_join_rate_limit_internal(uuid,text)',
    'EXECUTE'
  )
  and not has_function_privilege(
    'authenticated',
    'public.live_quiz_check_join_rate_limit_internal(uuid,text)',
    'EXECUTE'
  )
  and has_function_privilege(
    'service_role',
    'public.live_quiz_check_join_rate_limit_internal(uuid,text)',
    'EXECUTE'
  ),
  'join and rate-limit RPCs remain service-role only'
);

select throws_ok(
  $$select public.live_quiz_join_room_internal('10000000-0000-0000-0000-000000000004', 'LOCK01', 'New Player')$$,
  'P0001',
  'ROOM_LOCKED',
  'locked rooms reject new participants'
);

select throws_ok(
  $$select public.live_quiz_join_room_internal('10000000-0000-0000-0000-000000000004', 'LATE01', 'New Player')$$,
  'P0001',
  'LATE_JOIN_DISABLED',
  'live rooms reject late joins when disabled'
);

select throws_ok(
  $$select public.live_quiz_join_room_internal('10000000-0000-0000-0000-000000000004', 'FULL01', 'New Player')$$,
  'P0001',
  'ROOM_FULL',
  'full rooms reject additional participants'
);

select throws_ok(
  $$select public.live_quiz_join_room_internal('10000000-0000-0000-0000-000000000004', 'EXPIRE1', 'New Player')$$,
  'P0001',
  'ROOM_UNAVAILABLE',
  'expired rooms reject new participants'
);

select throws_ok(
  $$select public.live_quiz_join_room_internal('10000000-0000-0000-0000-000000000001', 'OPEN01', 'Host')$$,
  'P0001',
  'HOST_PARTICIPATION_DISABLED',
  'hosts cannot join as players when host participation is disabled'
);

select throws_ok(
  $$select public.live_quiz_save_answer_internal('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000004', 0, 'A')$$,
  'P0001',
  'HOST_PARTICIPATION_DISABLED',
  'stale host participant rows cannot bypass disabled participation when saving answers'
);

select throws_ok(
  $$select public.live_quiz_finalize_participant_internal('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000004')$$,
  'P0001',
  'HOST_PARTICIPATION_DISABLED',
  'stale host participant rows cannot bypass disabled participation when submitting'
);

select is(
  public.live_quiz_join_room_internal('10000000-0000-0000-0000-000000000001', 'HOSTON1', 'Host')->>'already_joined',
  'false',
  'hosts can join as players when host participation is enabled'
);

select is(
  (
    select count(*)::bigint
    from public.quiz_participants
    where room_id = '20000000-0000-0000-0000-000000000007'
      and user_id = '10000000-0000-0000-0000-000000000001'
  ),
  1::bigint,
  'enabled host participation creates a participant record'
);

select is(
  public.live_quiz_join_room_internal('10000000-0000-0000-0000-000000000002', 'LOCK01', 'Player One')->>'already_joined',
  'true',
  'existing participants can reconnect to a locked room'
);

select is(
  (public.live_quiz_leave_participant_internal(
    '10000000-0000-0000-0000-000000000004',
    '20000000-0000-0000-0000-000000000008'
  )->>'left')::boolean,
  true,
  'a participant can leave before submitting'
);

select is(
  (public.live_quiz_leave_participant_internal(
    '10000000-0000-0000-0000-000000000004',
    '20000000-0000-0000-0000-000000000008'
  )->>'already_left')::boolean,
  true,
  'a repeated leave is reported as already left'
);

select ok(
  exists (
    select 1
    from public.quiz_participants
    where room_id = '20000000-0000-0000-0000-000000000008'
      and user_id = '10000000-0000-0000-0000-000000000004'
      and left_at is not null
      and not is_connected
      and score = 25
      and not is_submitted
  )
  and exists (
    select 1 from public.quiz_rooms
    where id = '20000000-0000-0000-0000-000000000008'
      and status = 'live'
  ),
  'leaving preserves score and submission state without ending the room'
);

select is(
  (
    select count(*)::bigint
    from public.quiz_answers
    where room_id = '20000000-0000-0000-0000-000000000008'
      and user_id = '10000000-0000-0000-0000-000000000004'
  ),
  2::bigint,
  'leaving preserves saved answers'
);

select is(
  (public.live_quiz_leave_participant_internal(
    '10000000-0000-0000-0000-000000000004',
    '20000000-0000-0000-0000-000000000008'
  )->>'already_left')::boolean,
  true,
  'leaving is idempotent'
);

select throws_ok(
  $$select public.live_quiz_save_answer_internal('10000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000008', 0, 'B')$$,
  'P0001',
  'PARTICIPANT_LEFT',
  'a participant cannot submit answers after leaving'
);

select is(
  (select status from public.quiz_rooms where id = '20000000-0000-0000-0000-000000000008'),
  'live',
  'participant departure does not complete the room'
);

select throws_ok(
  $$select public.live_quiz_leave_participant_internal('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000008')$$,
  'P0001',
  'HOST_CANNOT_LEAVE',
  'the host cannot leave through the participant leave action'
);

select is(
  jsonb_array_length(public.live_quiz_host_analytics_internal(
    '10000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000009'
  )->'participants'),
  0,
  'host reports exclude participants who have not submitted'
);

insert into public.quiz_answers (
  room_id, user_id, question_index, selected_option, is_correct, points_awarded
)
values (
  '20000000-0000-0000-0000-000000000009',
  '10000000-0000-0000-0000-000000000002',
  2, 'A', true, 50
);
select is(
  (public.live_quiz_finalize_participant_internal(
    '10000000-0000-0000-0000-000000000002',
    '20000000-0000-0000-0000-000000000009'
  )->>'all_submitted')::boolean,
  false,
  'submitting one participant does not complete a room with another active player'
);

select is(
  (select status from public.quiz_rooms where id = '20000000-0000-0000-0000-000000000009'),
  'live',
  'participant submission leaves the room live'
);

select ok(
  exists (
    select 1
    from public.quiz_answers
    where room_id = '20000000-0000-0000-0000-000000000009'
      and user_id = '10000000-0000-0000-0000-000000000002'
      and question_index = 2
      and not is_correct
      and points_awarded = 0
  ),
  'participant submission clears stale points on answers without an answer key'
);

select is(
  jsonb_array_length(public.live_quiz_host_analytics_internal(
    '10000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000009'
  )->'participants'),
  1,
  'the host receives a live report only after a participant submits'
);

select is(
  (
    select jsonb_build_object(
      'score', participant->>'score',
      'correct', participant->>'correct',
      'incorrect', participant->>'incorrect',
      'total', participant->>'total',
      'answered', participant->>'answered',
      'unanswered', participant->>'unanswered',
      'accuracy', participant->>'accuracy'
    )
    from jsonb_array_elements(public.live_quiz_host_analytics_internal(
      '10000000-0000-0000-0000-000000000001',
      '20000000-0000-0000-0000-000000000009'
    )->'participants') participant
    limit 1
  ),
  '{"score":"10","correct":"1","incorrect":"1","total":"2","answered":"2","unanswered":"0","accuracy":"50"}'::jsonb,
  'live participant reports include score and complete question counts'
);

select ok(
  (
    select (participant->>'time_used_seconds')::integer >= 0
    from jsonb_array_elements(public.live_quiz_host_analytics_internal(
      '10000000-0000-0000-0000-000000000001',
      '20000000-0000-0000-0000-000000000009'
    )->'participants') participant
    limit 1
  ),
  'live participant reports include time used'
);

select is(
  (
    select participant->'question_review'->0->>'correct_answer'
    from jsonb_array_elements(public.live_quiz_host_analytics_internal(
      '10000000-0000-0000-0000-000000000001',
      '20000000-0000-0000-0000-000000000009'
    )->'participants') participant
    limit 1
  ),
  'A',
  'host question review includes answer keys only for submitted participants'
);

select is(
  (public.live_quiz_finalize_participant_internal(
    '10000000-0000-0000-0000-000000000003',
    '20000000-0000-0000-0000-000000000009'
  )->>'all_submitted')::boolean,
  true,
  'all-submitted state is reported without ending the room'
);

select is(
  (select status from public.quiz_rooms where id = '20000000-0000-0000-0000-000000000009'),
  'live',
  'all participants submitting does not automatically end the room'
);

select is(
  jsonb_array_length(public.live_quiz_host_analytics_internal(
    '10000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000009'
  )->'participants'),
  2,
  'the host can review all submitted participants before room completion'
);

select ok(
  has_function_privilege(
    'service_role',
    'public.live_quiz_host_analytics_internal(uuid,uuid)',
    'EXECUTE'
  )
  and not has_function_privilege(
    'authenticated',
    'public.live_quiz_host_analytics_internal(uuid,uuid)',
    'EXECUTE'
  )
  and not has_function_privilege(
    'anon',
    'public.live_quiz_host_analytics_internal(uuid,uuid)',
    'EXECUTE'
  ),
  'host analytics RPC remains service-role only'
);

select throws_ok(
  $$select public.live_quiz_host_analytics_internal('10000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000009')$$,
  'P0001',
  'HOST_ONLY',
  'host analytics rejects callers who do not own the room'
);

select throws_ok(
  $$select public.live_quiz_end_room_internal('10000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000009')$$,
  'P0001',
  'HOST_ONLY',
  'a non-host cannot end another user''s room'
);

select is(
  public.live_quiz_end_room_internal(
    '10000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000009'
  )->>'status',
  'ended',
  'the host can explicitly end a room after participant submissions'
);

select is(
  public.live_quiz_end_room_internal(
    '10000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000008'
  )->>'status',
  'ended',
  'the host can explicitly end a room after a participant leaves'
);

select ok(
  exists (
    select 1
    from public.quiz_participants
    where room_id = '20000000-0000-0000-0000-000000000008'
      and user_id = '10000000-0000-0000-0000-000000000004'
      and score = 10
      and not is_submitted
      and left_at is not null
  ),
  'room finalization scores saved answers without marking a leaver submitted'
);

select ok(
  exists (
    select 1
    from public.quiz_answers
    where room_id = '20000000-0000-0000-0000-000000000008'
      and user_id = '10000000-0000-0000-0000-000000000004'
      and question_index = 1
      and not is_correct
      and points_awarded = 0
  ),
  'room finalization clears stale points on answers without an answer key'
);

select is(
  jsonb_array_length(public.live_quiz_host_analytics_internal(
    '10000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-000000000008'
  )->'participants'),
  0,
  'host reports continue to exclude unsubmitted participants after room completion'
);

select is(
  public.live_quiz_join_room_internal('10000000-0000-0000-0000-000000000004', 'OPEN01', 'New Player')->>'already_joined',
  'false',
  'eligible participants can join an open room'
);

do $$
declare
  v_attempt integer;
begin
  for v_attempt in 1..9 loop
    perform public.live_quiz_check_join_rate_limit_internal(
      '10000000-0000-0000-0000-000000000005'::uuid,
      'join'
    );
  end loop;
end;
$$;

select is(
  (public.live_quiz_check_join_rate_limit_internal('10000000-0000-0000-0000-000000000005'::uuid, 'get')->>'allowed')::boolean,
  true,
  'get requests have an independent counter after join attempts'
);

select is(
  (public.live_quiz_check_join_rate_limit_internal('10000000-0000-0000-0000-000000000005'::uuid, 'join')->>'allowed')::boolean,
  true,
  'the tenth join is allowed even after a get request'
);

select is(
  (public.live_quiz_check_join_rate_limit_internal('10000000-0000-0000-0000-000000000005'::uuid, 'join')->>'allowed')::boolean,
  false,
  'the eleventh join is blocked'
);

do $$
declare
  v_attempt integer;
begin
  for v_attempt in 1..58 loop
    perform public.live_quiz_check_join_rate_limit_internal(
      '10000000-0000-0000-0000-000000000005'::uuid,
      'get'
    );
  end loop;
end;
$$;

select is(
  public.live_quiz_check_join_rate_limit_internal(
    '10000000-0000-0000-0000-000000000005'::uuid,
    'get'
  ),
  '{"allowed": true, "retry_after_seconds": 0}'::jsonb,
  'the sixtieth get is allowed independently of join attempts'
);

select is(
  (public.live_quiz_check_join_rate_limit_internal('10000000-0000-0000-0000-000000000005'::uuid, 'get')->>'allowed')::boolean,
  false,
  'the sixty-first get is blocked'
);

select throws_ok(
  $$select public.live_quiz_check_join_rate_limit_internal('10000000-0000-0000-0000-000000000005'::uuid, 'invalid')$$,
  'P0001',
  'INVALID_RATE_LIMIT_ACTION',
  'invalid rate-limit actions are rejected'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-000000000002","role":"authenticated","aud":"authenticated","session_id":"30000000-0000-0000-0000-000000000002"}', true);

select diag(format(
  'RLS debug: current_user=%s, session_user=%s, auth.uid=%s, claim.sub=%s, claims=%s',
  current_user,
  session_user,
  coalesce(auth.uid()::text, 'NULL'),
  coalesce(current_setting('request.jwt.claim.sub', true), 'NULL'),
  coalesce(current_setting('request.jwt.claims', true), 'NULL')
));
select diag(coalesce((
  select string_agg(
    format(
      '%s.%s | command=%s | permissive=%s | roles=%s | qual=%s | with_check=%s',
      tablename,
      policyname,
      cmd,
      permissive,
      roles::text,
      coalesce(qual, 'NULL'),
      coalesce(with_check, 'NULL')
    ),
    E'\\n'
  )
  from pg_policies
  where schemaname = 'public'
    and tablename in ('quiz_rooms', 'quiz_participants', 'quiz_answers')
    and cmd in ('SELECT', 'ALL')
), 'No SELECT/ALL policies found'));

select diag(format(
  'RLS helper debug: private schema usage=%s, room table SELECT=%s, member helper=%s, host helper=%s, member fixture rows=%s, host fixture rows=%s',
  has_schema_privilege(current_user, 'private', 'USAGE'),
  has_table_privilege(current_user, 'public.quiz_rooms', 'SELECT'),
  private.is_live_quiz_member('20000000-0000-0000-0000-000000000005'::uuid, auth.uid()),
  private.is_live_quiz_host('20000000-0000-0000-0000-000000000005'::uuid, auth.uid()),
  (select count(*) from public.quiz_participants where room_id = '20000000-0000-0000-0000-000000000005'),
  (select count(*) from public.quiz_rooms where id = '20000000-0000-0000-0000-000000000005')
));
select diag(format(
  'RLS table flags: rooms enabled=%s forced=%s; participants enabled=%s forced=%s; answers enabled=%s forced=%s',
  (select relrowsecurity from pg_class where oid='public.quiz_rooms'::regclass),
  (select relforcerowsecurity from pg_class where oid='public.quiz_rooms'::regclass),
  (select relrowsecurity from pg_class where oid='public.quiz_participants'::regclass),
  (select relforcerowsecurity from pg_class where oid='public.quiz_participants'::regclass),
  (select relrowsecurity from pg_class where oid='public.quiz_answers'::regclass),
  (select relforcerowsecurity from pg_class where oid='public.quiz_answers'::regclass)
));

select is(
  (select count(*)::bigint from public.quiz_rooms where id = '20000000-0000-0000-0000-000000000005'),
  1::bigint,
  'a participant can read their room'
);

select is(
  (select count(*)::bigint from public.quiz_participants where room_id = '20000000-0000-0000-0000-000000000005'),
  1::bigint,
  'a participant can read their own participant row'
);

select is(
  (select count(*)::bigint
   from public.quiz_participants
   where room_id = '20000000-0000-0000-0000-000000000005'
     and user_id <> auth.uid()),
  0::bigint,
  'a participant cannot read another participant row, even after submission'
);

select is(
  (select count(*)::bigint from public.quiz_answers where room_id = '20000000-0000-0000-0000-000000000005'),
  0::bigint,
  'an unsubmitted participant cannot read scored answer records directly'
);

select is(
  (select count(*)::bigint from public.quiz_rooms where id = '20000000-0000-0000-0000-000000000004'),
  0::bigint,
  'a participant cannot read another room'
);

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-000000000003","role":"authenticated","aud":"authenticated","session_id":"30000000-0000-0000-0000-000000000003"}', true);

select is(
  (select count(*)::bigint
   from public.quiz_answers
   where room_id = '20000000-0000-0000-0000-000000000005'),
  1::bigint,
  'a submitted participant can read only their own answer records'
);

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-000000000005","role":"authenticated","aud":"authenticated","session_id":"30000000-0000-0000-0000-000000000005"}', true);

select is(
  (select count(*)::bigint from public.quiz_rooms where id = '20000000-0000-0000-0000-000000000005'),
  0::bigint,
  'a nonparticipant cannot read the room'
);

select is(
  (select count(*)::bigint from public.quiz_participants where room_id = '20000000-0000-0000-0000-000000000005'),
  0::bigint,
  'a nonparticipant cannot read participant records'
);

select is(
  (select count(*)::bigint from public.quiz_answers where room_id = '20000000-0000-0000-0000-000000000005'),
  0::bigint,
  'a nonparticipant cannot read answer records'
);

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated","aud":"authenticated","session_id":"30000000-0000-0000-0000-000000000001"}', true);

select is(
  (select count(*)::bigint from public.quiz_rooms where id = '20000000-0000-0000-0000-000000000005'),
  1::bigint,
  'a host can read their room without participating'
);

select is(
  (select count(*)::bigint from public.quiz_participants where room_id = '20000000-0000-0000-0000-000000000005'),
  1::bigint,
  'a host can read submitted participant rows but not unsubmitted scores'
);

select ok(
  exists (
    select 1
    from public.quiz_participants
    where room_id = '20000000-0000-0000-0000-000000000003'
      and user_id = '10000000-0000-0000-0000-000000000001'
      and not is_submitted
  )
  and not exists (
    select 1
    from public.quiz_participants
    where room_id = '20000000-0000-0000-0000-000000000003'
      and user_id <> '10000000-0000-0000-0000-000000000001'
  )
  and not exists (
    select 1
    from public.quiz_answers
    where room_id = '20000000-0000-0000-0000-000000000003'
  ),
  'a participating host can read only their own row and cannot read scored answers through table access'
);

select is(
  (select count(*)::bigint
   from public.quiz_answers
   where room_id = '20000000-0000-0000-0000-000000000005'),
  0::bigint,
  'a host who is not playing cannot read participant answer records'
);

reset role;
select * from finish();

rollback;
