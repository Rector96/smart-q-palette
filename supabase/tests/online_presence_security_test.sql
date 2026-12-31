begin;

select plan(2);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values (
  '91000000-0000-0000-0000-000000000001',
  'authenticated',
  'authenticated',
  'presence-rpc@example.test',
  '',
  now(),
  '{}'::jsonb,
  '{}'::jsonb,
  now(),
  now()
);

insert into auth.sessions (id, user_id)
values (
  '92000000-0000-0000-0000-000000000001',
  '91000000-0000-0000-0000-000000000001'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '91000000-0000-0000-0000-000000000001', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"91000000-0000-0000-0000-000000000001","role":"authenticated","aud":"authenticated","session_id":"92000000-0000-0000-0000-000000000001"}',
  true
);

select lives_ok(
  $$select public.set_own_online_presence('Presence Test', 'live-quiz', 'Biology')$$,
  'authenticated users can upsert presence using their JWT identity'
);

select ok(
  has_function_privilege('authenticated', 'public.set_own_online_presence(text,text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.set_own_online_presence(text,text,text)', 'EXECUTE')
  and not has_function_privilege('public', 'public.set_own_online_presence(text,text,text)', 'EXECUTE'),
  'presence write RPC is restricted to authenticated users'
);

rollback;
