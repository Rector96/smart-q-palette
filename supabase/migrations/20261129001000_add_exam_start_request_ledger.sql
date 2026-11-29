-- Durable idempotency ledger for exam-start requests.
-- Edge Functions claim before doing work and atomically complete the ledger
-- in the same database transaction that creates the corresponding session.
begin;

create table if not exists public.exam_start_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('local', 'sdashapi')),
  request_id uuid not null,
  request_fingerprint text not null check (length(request_fingerprint) between 32 and 128),
  status text not null default 'preparing'
    check (status in ('preparing', 'completed', 'failed')),
  lease_expires_at timestamptz not null default (now() + interval '2 minutes'),
  session_id uuid,
  response jsonb,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (user_id, provider, request_id),
  check (
    (status = 'completed' and session_id is not null and response is not null and completed_at is not null)
    or status <> 'completed'
  )
);

create index if not exists exam_start_requests_user_recent_idx
  on public.exam_start_requests (user_id, updated_at desc);

alter table public.exam_start_requests enable row level security;
revoke all on public.exam_start_requests from public, anon, authenticated;
grant select, insert, update, delete on public.exam_start_requests to service_role;

create or replace function public.reserve_exam_start_request(
  p_user_id uuid,
  p_provider text,
  p_request_id uuid,
  p_request_fingerprint text,
  p_lease_seconds integer default 120
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_request public.exam_start_requests%rowtype;
begin
  if p_user_id is null or p_request_id is null
     or p_provider not in ('local', 'sdashapi')
     or p_request_fingerprint is null
     or length(p_request_fingerprint) not between 32 and 128
     or p_lease_seconds not between 30 and 600 then
    raise exception 'Invalid exam-start request reservation' using errcode = '22023';
  end if;

  insert into public.exam_start_requests (
    user_id, provider, request_id, request_fingerprint, lease_expires_at
  )
  values (
    p_user_id, p_provider, p_request_id, p_request_fingerprint,
    now() + make_interval(secs => p_lease_seconds)
  )
  on conflict (user_id, provider, request_id) do nothing;

  select * into v_request
  from public.exam_start_requests
  where user_id = p_user_id
    and provider = p_provider
    and request_id = p_request_id
  for update;

  if v_request.request_fingerprint <> p_request_fingerprint then
    return jsonb_build_object('status', 'conflict');
  end if;

  if v_request.status = 'completed' then
    return jsonb_build_object(
      'status', 'completed',
      'session_id', v_request.session_id,
      'response', v_request.response
    );
  end if;

  if v_request.status = 'preparing' and v_request.lease_expires_at > now() then
    return jsonb_build_object('status', 'in_progress');
  end if;

  update public.exam_start_requests
  set status = 'preparing',
      lease_expires_at = now() + make_interval(secs => p_lease_seconds),
      session_id = null,
      response = null,
      last_error = null,
      completed_at = null,
      updated_at = now()
  where id = v_request.id;

  return jsonb_build_object('status', 'claimed');
end;
$function$;

create or replace function public.complete_exam_start_request(
  p_user_id uuid,
  p_provider text,
  p_request_id uuid,
  p_session_id uuid,
  p_response jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_request public.exam_start_requests%rowtype;
  v_owned boolean := false;
begin
  if p_user_id is null or p_request_id is null or p_session_id is null
     or p_provider not in ('local', 'sdashapi')
     or jsonb_typeof(p_response) is distinct from 'object' then
    raise exception 'Invalid completed exam-start request' using errcode = '22023';
  end if;

  if p_provider = 'local' then
    select exists (
      select 1 from public.exam_sessions
      where id = p_session_id and user_id = p_user_id
    ) into v_owned;
  else
    select exists (
      select 1 from public.sdashapi_exam_sessions
      where id = p_session_id and user_id = p_user_id
    ) into v_owned;
  end if;

  if not v_owned then
    raise exception 'Exam session does not belong to this user' using errcode = '42501';
  end if;

  select * into v_request
  from public.exam_start_requests
  where user_id = p_user_id
    and provider = p_provider
    and request_id = p_request_id
  for update;

  if not found then
    raise exception 'Exam-start reservation not found' using errcode = 'P0002';
  end if;

  if v_request.status = 'completed' then
    if v_request.session_id <> p_session_id then
      raise exception 'Exam-start request was already completed' using errcode = '23505';
    end if;
    return jsonb_build_object('status', 'completed', 'session_id', v_request.session_id,
      'response', v_request.response);
  end if;

  update public.exam_start_requests
  set status = 'completed',
      session_id = p_session_id,
      response = p_response,
      completed_at = now(),
      lease_expires_at = now(),
      last_error = null,
      updated_at = now()
  where id = v_request.id;

  return jsonb_build_object('status', 'completed', 'session_id', p_session_id,
    'response', p_response);
end;
$function$;

create or replace function public.fail_exam_start_request(
  p_user_id uuid,
  p_provider text,
  p_request_id uuid,
  p_error text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update public.exam_start_requests
  set status = 'failed',
      last_error = left(coalesce(p_error, 'Exam start failed'), 500),
      lease_expires_at = now(),
      updated_at = now()
  where user_id = p_user_id
    and provider = p_provider
    and request_id = p_request_id
    and status = 'preparing';
end;
$function$;

revoke all on function public.reserve_exam_start_request(uuid, text, uuid, text, integer)
  from public, anon, authenticated;
revoke all on function public.complete_exam_start_request(uuid, text, uuid, uuid, jsonb)
  from public, anon, authenticated;
revoke all on function public.fail_exam_start_request(uuid, text, uuid, text)
  from public, anon, authenticated;

grant execute on function public.reserve_exam_start_request(uuid, text, uuid, text, integer)
  to service_role;
grant execute on function public.complete_exam_start_request(uuid, text, uuid, uuid, jsonb)
  to service_role;
grant execute on function public.fail_exam_start_request(uuid, text, uuid, text)
  to service_role;


-- Fenced reservation API: every reclaimed lease receives a fresh ownership token.
alter table public.exam_start_requests
  add column if not exists claim_token uuid;

create or replace function public.reserve_exam_start_request_v2(
  p_user_id uuid, p_provider text, p_request_id uuid,
  p_request_fingerprint text, p_claim_token uuid, p_lease_seconds integer default 180
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_request public.exam_start_requests%rowtype;
begin
  if p_user_id is null or p_request_id is null or p_claim_token is null
     or p_provider not in ('local', 'sdashapi')
     or p_request_fingerprint is null
     or length(p_request_fingerprint) not between 32 and 128
     or p_lease_seconds not between 30 and 600 then
    raise exception 'Invalid exam-start reservation' using errcode = '22023';
  end if;

  insert into public.exam_start_requests (
    user_id, provider, request_id, request_fingerprint, lease_expires_at, claim_token
  ) values (
    p_user_id, p_provider, p_request_id, p_request_fingerprint,
    now() + make_interval(secs => p_lease_seconds), p_claim_token
  ) on conflict (user_id, provider, request_id) do nothing;

  select * into v_request from public.exam_start_requests
  where user_id = p_user_id and provider = p_provider and request_id = p_request_id
  for update;

  if v_request.request_fingerprint <> p_request_fingerprint then
    return jsonb_build_object('status', 'conflict');
  end if;
  if v_request.status = 'completed' then
    return jsonb_build_object('status', 'completed', 'session_id', v_request.session_id,
      'response', v_request.response);
  end if;
  -- The row may have been inserted by this call. Its fresh token proves
  -- this invocation owns the initial claim; do not mistake it for another worker.
  if v_request.status = 'preparing'
     and v_request.claim_token = p_claim_token then
    return jsonb_build_object('status', 'claimed', 'claim_token', p_claim_token);
  end if;

  if v_request.status = 'preparing' and v_request.lease_expires_at > now() then
    return jsonb_build_object('status', 'in_progress');
  end if;

  update public.exam_start_requests
  set status = 'preparing', lease_expires_at = now() + make_interval(secs => p_lease_seconds),
      claim_token = p_claim_token, session_id = null, response = null,
      last_error = null, completed_at = null, updated_at = now()
  where id = v_request.id;

  return jsonb_build_object('status', 'claimed', 'claim_token', p_claim_token);
end;
$function$;

revoke all on function public.reserve_exam_start_request_v2(uuid, text, uuid, text, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.reserve_exam_start_request_v2(uuid, text, uuid, text, uuid, integer)
  to service_role;

commit;
