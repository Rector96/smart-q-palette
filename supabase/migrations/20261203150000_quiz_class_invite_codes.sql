-- Add invitation codes so teachers can create classes and students can join safely.
alter table public.quiz_classes
  add column if not exists invite_code text;

update public.quiz_classes
set invite_code = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
where invite_code is null;

alter table public.quiz_classes
  alter column invite_code set not null;

create unique index if not exists quiz_classes_invite_code_uidx
  on public.quiz_classes(invite_code);

comment on column public.quiz_classes.invite_code is
  'Shareable invitation code used by authenticated students to join a teacher-owned class.';
