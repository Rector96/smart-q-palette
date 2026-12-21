-- Track question provenance independently from editorial verification notes.
alter table public.questions
  add column if not exists question_source text not null default 'question_bank';

alter table public.questions
  drop constraint if exists questions_question_source_check;

alter table public.questions
  add constraint questions_question_source_check
  check (question_source in ('question_bank', 'ai_generated', 'teacher_contributed', 'open_resource'));

comment on column public.questions.question_source is
  'Provenance of the question content. AI-generated practice is distinct from authenticated past-paper content.';
