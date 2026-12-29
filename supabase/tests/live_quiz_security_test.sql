begin;

select plan(36);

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
  ('20000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000001', 'Biology', 'group', 1, 30, 'HOSTON1', now() + interval '1 hour', '[]'::jsonb, 'waiting', false, true, 100, true);

insert into public.quiz_participants (room_id, user_id, display_name)
values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'Player One'),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 'Stale Host'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'Host'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', 'Player One'),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000002', 'Player One'),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000003', 'Player Two');

insert into public.quiz_answers (room_id, user_id, question_index, selected_option)
values
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000002', 0, 'A'),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000003', 0, 'B');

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
      and policyname = 'Live quiz members can read room participants'
  ),
  'room members retain participant-list access'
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

select is(
  (select count(*)::bigint from public.quiz_rooms where id = '20000000-0000-0000-0000-000000000005'),
  1::bigint,
  'a participant can read their room'
);

select is(
  (select count(*)::bigint from public.quiz_participants where room_id = '20000000-0000-0000-0000-000000000005'),
  2::bigint,
  'a participant can read the room participant list'
);

select is(
  (select count(*)::bigint from public.quiz_answers where room_id = '20000000-0000-0000-0000-000000000005'),
  1::bigint,
  'a participant can read only their own room answers'
);

select is(
  (select count(*)::bigint from public.quiz_rooms where id = '20000000-0000-0000-0000-000000000004'),
  0::bigint,
  'a participant cannot read another room'
);

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);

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

select is(
  (select count(*)::bigint from public.quiz_rooms where id = '20000000-0000-0000-0000-000000000005'),
  1::bigint,
  'a host can read their room without participating'
);

select is(
  (select count(*)::bigint from public.quiz_participants where room_id = '20000000-0000-0000-0000-000000000005'),
  2::bigint,
  'a host can read their room participant list'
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
