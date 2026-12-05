create or replace function public.live_quiz_expire_due_rooms_internal()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room record;
  v_result jsonb;
  v_finalized integer := 0;
begin
  for v_room in
    select r.id, r.host_id
    from public.quiz_rooms r
    where r.status = 'live'
      and r.session_mode = 'live'
      and r.started_at is not null
      and clock_timestamp() >= r.started_at + make_interval(secs => r.duration_seconds)
    order by r.started_at
    for update skip locked
  loop
    v_result := public.live_quiz_finalize_expired_room_internal(
      v_room.host_id,
      v_room.id
    );

    if coalesce((v_result ->> 'expired')::boolean, false) then
      v_finalized := v_finalized + 1;
    end if;
  end loop;

  return v_finalized;
end;
$$;

revoke all on function public.live_quiz_expire_due_rooms_internal()
from public, anon, authenticated, service_role;

do $$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select jobid
    from cron.job
    where database = current_database()
      and command = 'select public.live_quiz_expire_due_rooms_internal();'
  loop
    perform cron.unschedule(v_job_id);
  end loop;

  perform cron.schedule(
    'live-quiz-automatic-expiry',
    '* * * * *',
    'select public.live_quiz_expire_due_rooms_internal();'
  );
end;
$$;
