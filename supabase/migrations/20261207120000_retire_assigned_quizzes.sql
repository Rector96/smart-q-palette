-- Retire assigned-quiz RPCs without changing shared Live Quiz tables or payment/exam flows.
drop function if exists public.quiz_assigned_create_internal(uuid,text,text,jsonb,jsonb,integer,timestamptz,uuid,integer,boolean,text,text,integer);
drop function if exists public.quiz_assigned_start_attempt_internal(uuid,uuid,text);
drop function if exists public.quiz_assigned_submit_answer_internal(uuid,uuid,integer,text,boolean);
drop function if exists public.quiz_assigned_finalize_attempt_internal(uuid,uuid);
