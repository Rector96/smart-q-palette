-- Coordinate one AI generation job per exam, year and subject.
-- Service-role Edge Functions use this table; clients receive no direct access.
create table if not exists public.ai_question_generation_locks (
  examination text not null check (examination in ('JAMB', 'WAEC', 'NECO')),
  exam_year integer not null check (exam_year between 1900 and 2100),
  subject text not null check (char_length(subject) between 1 and 80),
  claim_token uuid not null,
  lease_expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (examination, exam_year, subject)
);

alter table public.ai_question_generation_locks enable row level security;
revoke all on table public.ai_question_generation_locks from anon, authenticated;
grant all on table public.ai_question_generation_locks to service_role;
