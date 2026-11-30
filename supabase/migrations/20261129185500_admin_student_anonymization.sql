-- Preserve ROCKCBT learning and financial history while removing a student's personal details.
-- This RPC is intentionally callable only by the trusted Edge Function service role.

alter table public.profiles
  add column if not exists anonymized_at timestamptz;

alter table public.admin_audit_logs
  drop constraint if exists admin_audit_logs_action_check;

alter table public.admin_audit_logs
  add constraint admin_audit_logs_action_check
  check (action = any (array[
    'user.subscription_changed',
    'user.trials_reset',
    'manual_payment_verified',
    'support_agent_granted',
    'support_agent_revoked',
    'user.personal_data_anonymized'
  ]::text[]));

create or replace function public.admin_anonymize_student(
  _target_user_id uuid,
  _actor_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_count integer;
  v_bank_count integer;
  v_quiz_count integer;
  v_share_count integer;
  v_already_anonymized boolean;
begin
  if _target_user_id is null or _actor_user_id is null then
    raise exception 'A target student and administrator are required' using errcode = '22004';
  end if;
  if _target_user_id = _actor_user_id then
    raise exception 'Administrators cannot anonymize their own account' using errcode = '42501';
  end if;
  -- The caller is restricted to service_role; verify the actor explicitly here.
  -- private.has_role() relies on auth.uid(), which is null for service-role RPC calls.
  if not exists (
    select 1 from public.user_roles
    where user_id = _actor_user_id and role = 'admin'::public.app_role
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users where id = _target_user_id) then
    raise exception 'The account no longer exists' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from public.user_roles
    where user_id = _target_user_id
      and role in ('admin'::public.app_role, 'moderator'::public.app_role)
  ) then
    raise exception 'Staff accounts cannot be anonymized through student account removal' using errcode = '42501';
  end if;

  -- Lock the profile row so simultaneous admin retries cannot create duplicate audit events.
  select coalesce(p.anonymized_at is not null, false)
    into v_already_anonymized
    from public.profiles as p
   where p.user_id = _target_user_id
   for update;

  update public.profiles
     set full_name = 'Deleted student',
         email = null,
         anonymized_at = coalesce(anonymized_at, now()),
         updated_at = now()
   where user_id = _target_user_id;
  get diagnostics v_profile_count = row_count;
  if v_profile_count = 0 then
    raise exception 'Student profile not found; no account data was changed' using errcode = 'P0002';
  end if;

  update public.referral_profiles
     set signup_full_name = 'Deleted student',
         withdrawals_blocked = true,
         withdrawals_block_reason = 'Account anonymized',
         withdrawals_blocked_at = now(),
         withdrawals_blocked_by = _actor_user_id,
         withdrawals_block_source = 'admin'
   where user_id = _target_user_id;

  -- Keep bank-account rows because historical withdrawals reference them.
  -- Remove destination details and recipient codes instead of deleting the rows.
  update public.referral_bank_accounts
     set bank_code = 'REMOVED',
         bank_name = 'Removed',
         account_name = 'Deleted student',
         account_number_masked = 'REMOVED',
         paystack_recipient_code = 'ANON-' || id::text,
         is_verified = false,
         updated_at = now()
   where user_id = _target_user_id;
  get diagnostics v_bank_count = row_count;

  update public.quiz_participants
     set display_name = 'Deleted student'
   where user_id = _target_user_id;
  get diagnostics v_quiz_count = row_count;

  update public.quiz_class_members
     set display_name = 'Deleted student'
   where student_id = _target_user_id;


  -- Revoke public result cards so old shared URLs cannot display the student's name.
  update public.result_share_cards
     set first_name = 'Deleted',
         student_name = 'Deleted student',
         is_revoked = true,
         revoked_at = coalesce(revoked_at, now())
   where user_id = _target_user_id;
  get diagnostics v_share_count = row_count;

  -- Keep analytics as aggregate events, without a user or referral identifier.
  update public.share_analytics_events
     set user_id = null,
         referral_code = null
   where user_id = _target_user_id;

  -- Preserve audit actions, actors and timestamps, but redact arbitrary JSON details
  -- that may contain copied names, emails or other personal information.
  update public.admin_audit_logs
     set details = jsonb_build_object(
       'redacted', true,
       'reason', 'Personal details anonymized'
     )
   where target_user_id = _target_user_id;

  -- Preserve referral audit entries and timestamps while removing identifying notes.
  update public.referral_admin_audit
     set reason = 'Student account anonymized by administrator'
   where target_user_id = _target_user_id;

  if not v_already_anonymized then
    insert into public.admin_audit_logs (
      actor_user_id, action, target_user_id, details
    ) values (
    _actor_user_id,
    'user.personal_data_anonymized',
    _target_user_id,
    jsonb_build_object(
      'profile_rows', v_profile_count,
      'bank_accounts_scrubbed', v_bank_count,
      'quiz_participants_anonymized', v_quiz_count,
      'result_cards_revoked', v_share_count,
      'exam_statistics_retained', true,
      'payment_and_refund_records_retained', true,
      'referral_ledger_retained', true
    )
    );
  end if;

  return jsonb_build_object(
    'success', true,
    'already_anonymized', v_already_anonymized,
    'profile_rows', v_profile_count,
    'bank_accounts_scrubbed', v_bank_count,
    'quiz_participants_anonymized', v_quiz_count,
    'result_cards_revoked', v_share_count
  );
end;
$$;

revoke all on function public.admin_anonymize_student(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_anonymize_student(uuid, uuid) to service_role;
