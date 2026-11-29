-- The Edge Function uses the service role, which bypasses RLS. Bind its
-- destructive action to the administrator's still-live Auth session so a
-- signed-out administrator cannot reuse an otherwise unexpired JWT.

create or replace function public.admin_anonymize_student_with_session(
  _target_user_id uuid,
  _actor_user_id uuid,
  _actor_session_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if _actor_session_id is null then
    raise exception 'An active administrator session is required' using errcode = '42501';
  end if;

  -- Hold the session row lock through the anonymization transaction. A
  -- concurrent sign-out/session revocation must wait until this operation ends.
  perform 1
    from auth.sessions
   where id = _actor_session_id
     and user_id = _actor_user_id
   for key share;

  if not found then
    raise exception 'The administrator session is no longer active' using errcode = '42501';
  end if;

  return public.admin_anonymize_student(_target_user_id, _actor_user_id);
end;
$$;

revoke all on function public.admin_anonymize_student_with_session(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.admin_anonymize_student_with_session(uuid, uuid, uuid)
  to service_role;


-- Verify the administrator session before the Edge Function contacts Paystack.
-- The final anonymization RPC repeats this check and locks the session row.
create or replace function public.admin_assert_anonymization_session(
  _actor_user_id uuid,
  _actor_session_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if _actor_user_id is null or _actor_session_id is null then
    raise exception 'An active administrator session is required' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.user_roles
    where user_id = _actor_user_id and role = 'admin'
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  if not exists (
    select 1 from auth.sessions
    where id = _actor_session_id and user_id = _actor_user_id
  ) then
    raise exception 'The administrator session is no longer active' using errcode = '42501';
  end if;

  return true;
end;
$$;

revoke all on function public.admin_assert_anonymization_session(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.admin_assert_anonymization_session(uuid, uuid)
  to service_role;
