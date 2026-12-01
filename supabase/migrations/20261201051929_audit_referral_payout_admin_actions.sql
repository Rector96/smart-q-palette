-- Record administrator actions that approve or reconcile referral payouts.
-- Audit entries use the existing admin-only audit log and never store OTPs or secrets.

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
    'user.personal_data_anonymized',
    'referral_withdrawal_otp_approved',
    'referral_withdrawal_transfer_verified'
  ]::text[]));
