-- Keep AI practice content distinct from authentic question-bank material.
alter table public.questions
  add column if not exists question_source text not null default 'question_bank';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.questions'::regclass
      and conname = 'questions_question_source_check'
  ) then
    alter table public.questions
      add constraint questions_question_source_check
      check (question_source in ('question_bank', 'ai_generated', 'teacher_contributed', 'open_resource'));
  end if;
end
$$;

comment on column public.questions.question_source is
  'Provenance of the question content. AI-generated practice is distinct from authenticated past-paper content.';
