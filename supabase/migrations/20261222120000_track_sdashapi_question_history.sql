create table if not exists public.user_seen_sdashapi_questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  examination text not null,
  exam_year integer not null,
  subject text not null,
  content_fingerprint text not null,
  seen_at timestamptz not null default now(),
  constraint user_seen_sdashapi_questions_unique
    unique (user_id, examination, exam_year, subject, content_fingerprint)
);

create index if not exists user_seen_sdashapi_questions_lookup_idx
  on public.user_seen_sdashapi_questions (user_id, examination, exam_year, subject);

alter table public.user_seen_sdashapi_questions enable row level security;

revoke all on table public.user_seen_sdashapi_questions from anon, authenticated;
grant all on table public.user_seen_sdashapi_questions to service_role;
