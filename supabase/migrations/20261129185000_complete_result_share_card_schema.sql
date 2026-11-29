-- Bring the result-card schema created by the original migration up to the
-- shape already used by the CBT result-card RPCs and anonymization workflow.
-- IF NOT EXISTS keeps this safe for databases where these columns were added earlier.

alter table public.result_share_cards
  add column if not exists is_cbt_result boolean not null default false,
  add column if not exists student_name text,
  add column if not exists exam_label text,
  add column if not exists exam_year integer,
  add column if not exists score_percentage numeric,
  add column if not exists completed_at timestamptz,
  add column if not exists session_id uuid references public.exam_sessions(id) on delete set null,
  add column if not exists is_revoked boolean not null default false,
  add column if not exists revoked_at timestamptz;

create index if not exists result_share_cards_user_session_created_idx
  on public.result_share_cards(user_id, session_id, created_at desc)
  where is_cbt_result = true;
