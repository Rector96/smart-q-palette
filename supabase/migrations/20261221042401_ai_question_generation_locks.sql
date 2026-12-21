-- Short-lived server-only locks prevent multiple students from paying for
-- duplicate AI generation for the same exam, year, and subject.
create table if not exists public.ai_question_generation_locks (
  examination text not null check (examination in ('JAMB', 'WAEC', 'NECO')),
  exam_year integer not null check (exam_year between 1900 and 2100),
  subject text not null check (length(subject) between 1 and 80),
  claim_token uuid not null,
  lease_expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (examination, exam_year, subject)
);

alter table public.ai_question_generation_locks enable row level security;
revoke all on table public.ai_question_generation_locks from anon, authenticated;
grant all on table public.ai_question_generation_locks to service_role;

comment on table public.ai_question_generation_locks is
  'Short-lived server-only locks preventing duplicate AI question generation for the same exam, year, and subject.';
