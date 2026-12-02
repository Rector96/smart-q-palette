-- Private, idempotent outbox for verified financial email events.
create table public.financial_email_outbox (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  event_type text not null check (event_type in (
    'payment_receipt',
    'referral_commission',
    'referral_reward_reversed',
    'withdrawal_status',
    'refund_receipt'
  )),
  user_id uuid not null references auth.users(id) on delete cascade,
  reference_id text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending','sending','sent','failed','skipped')),
  attempts integer not null default 0 check (attempts >= 0),
  created_at timestamptz not null default now(),
  sending_at timestamptz,
  sent_at timestamptz,
  resend_message_id text,
  last_error text
);

create index financial_email_outbox_pending_idx
  on public.financial_email_outbox (created_at)
  where status in ('pending','failed');

alter table public.financial_email_outbox enable row level security;
revoke all on table public.financial_email_outbox from public, anon, authenticated;
grant all on table public.financial_email_outbox to service_role;

create or replace function private.queue_financial_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_reference_id text;
  v_event_key text;
  v_event_type text;
  v_payload jsonb := '{}'::jsonb;
begin
  if tg_table_name = 'payments' then
    if new.status = 'success' and new.verified_at is not null then
      if tg_op = 'INSERT' or old.status is distinct from 'success' then
        v_user_id := new.user_id;
        v_reference_id := new.id::text;
        v_event_key := 'payment-receipt:' || new.id::text;
        v_event_type := 'payment_receipt';
      end if;
    end if;
  elsif tg_table_name = 'paystack_refund_events' then
    select p.user_id into v_user_id
    from public.payments p where p.id = new.payment_id;
    v_reference_id := new.paystack_refund_id;
    v_event_key := 'refund-receipt:' || new.paystack_refund_id;
    v_event_type := 'refund_receipt';
    v_payload := jsonb_build_object('payment_id', new.payment_id);
  elsif tg_table_name = 'referral_wallet_transactions' then
    if new.reference_type = 'referral_reward'
       and new.transaction_type in ('reward_available','recovery_applied') then
      v_user_id := new.user_id;
      v_reference_id := new.reference_id::text;
      v_event_key := 'referral-commission:' || new.reference_id::text;
      v_event_type := 'referral_commission';
    end if;
  elsif tg_table_name = 'referral_rewards' then
    if new.status = 'reversed'
       and (tg_op = 'INSERT' or old.status is distinct from 'reversed') then
      v_user_id := new.referrer_user_id;
      v_reference_id := new.id::text;
      v_event_key := 'referral-reward-reversed:' || new.id::text;
      v_event_type := 'referral_reward_reversed';
    end if;
  elsif tg_table_name = 'referral_withdrawals' then
    if new.status in ('success','failed','reversed')
       and (tg_op = 'INSERT' or old.status is distinct from new.status) then
      v_user_id := new.user_id;
      v_reference_id := new.id::text;
      v_event_key := 'withdrawal:' || new.id::text || ':' || new.status;
      v_event_type := 'withdrawal_status';
    end if;
  end if;

  if v_user_id is not null and v_event_key is not null then
    insert into public.financial_email_outbox
      (event_key, event_type, user_id, reference_id, payload)
    values
      (v_event_key, v_event_type, v_user_id, v_reference_id, v_payload)
    on conflict (event_key) do nothing;
  end if;

  return new;
end;
$$;

revoke all on function private.queue_financial_email() from public, anon, authenticated;

create trigger payments_queue_financial_receipt
  after insert or update of status on public.payments
  for each row execute function private.queue_financial_email();

create trigger paystack_refunds_queue_financial_receipt
  after insert on public.paystack_refund_events
  for each row execute function private.queue_financial_email();

create trigger referral_wallet_queue_commission_email
  after insert on public.referral_wallet_transactions
  for each row execute function private.queue_financial_email();

create trigger referral_rewards_queue_reversal_email
  after update of status on public.referral_rewards
  for each row execute function private.queue_financial_email();

create trigger referral_withdrawals_queue_status_email
  after insert or update of status on public.referral_withdrawals
  for each row execute function private.queue_financial_email();
