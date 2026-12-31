-- Keep live-quiz rate-limit state private to the database.
-- The SECURITY DEFINER RPC is owned by postgres and is executable only by service_role.
begin;

alter table private.live_quiz_join_rate_limits
  enable row level security;

-- No client or edge runtime role needs direct table access. The rate-limit
-- RPC performs the only application read/write path as its postgres owner.
revoke all on table private.live_quiz_join_rate_limits
  from anon, authenticated, service_role;

commit;
