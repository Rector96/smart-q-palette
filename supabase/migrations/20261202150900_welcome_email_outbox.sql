-- Queue one welcome email for each account created after this migration.
-- The outbox is private: only the service role can read or update delivery state.
create table public.welcome_email_outbox (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  created_at timestamptz not null default now(),
  sending_at timestamptz,
  sent_at timestamptz,
  resend_message_id text,
  last_error text
);

alter table public.welcome_email_outbox enable row level security;
revoke all on table public.welcome_email_outbox from public, anon, authenticated;
grant all on table public.welcome_email_outbox to service_role;

create or replace function public.enqueue_welcome_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.welcome_email_outbox (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.enqueue_welcome_email() from public, anon, authenticated;

create trigger on_auth_user_created_welcome_email
  after insert on auth.users
  for each row
  execute function public.enqueue_welcome_email();
