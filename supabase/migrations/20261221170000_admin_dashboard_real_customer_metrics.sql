-- Admin overview counts only active student accounts, not anonymized accounts or staff.
-- Paid customers require a successful, non-fully-refunded payment; subscription overrides
-- are intentionally excluded because they do not prove that a customer paid.
create or replace function public.admin_dashboard_customer_metrics()
returns table (
  total_customers bigint,
  paid_customers bigint,
  today_signups bigint,
  total_sessions bigint,
  completed_sessions bigint,
  today_sessions bigint
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not (
    private.has_role(auth.uid(), 'admin'::public.app_role)
    or private.has_role(auth.uid(), 'moderator'::public.app_role)
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  return query
  with eligible_students as (
    select p.user_id, p.created_at
    from public.profiles p
    where p.anonymized_at is null
      and not exists (
        select 1
        from public.user_roles ur
        where ur.user_id = p.user_id
          and ur.role in ('admin'::public.app_role, 'moderator'::public.app_role)
      )
  )
  select
    (select count(*) from eligible_students),
    (
      select count(distinct pay.user_id)
      from public.payments pay
      join eligible_students student on student.user_id = pay.user_id
      where pay.status in ('success', 'refunded')
        and pay.amount::numeric - coalesce(pay.refunded_amount_kobo, 0)::numeric / 100 > 0
    ),
    (
      select count(*)
      from eligible_students student
      where student.created_at >= (
        date_trunc('day', now() at time zone 'Africa/Lagos')
        at time zone 'Africa/Lagos'
      )
    ),
    (
      select count(*)
      from public.exam_sessions session
      join eligible_students student on student.user_id = session.user_id
    ),
    (
      select count(*)
      from public.exam_sessions session
      join eligible_students student on student.user_id = session.user_id
      where session.completed = true
    ),
    (
      select count(*)
      from public.exam_sessions session
      join eligible_students student on student.user_id = session.user_id
      where session.started_at >= (
        date_trunc('day', now() at time zone 'Africa/Lagos')
        at time zone 'Africa/Lagos'
      )
    );
end;
$$;

revoke all on function public.admin_dashboard_customer_metrics() from public, anon;
grant execute on function public.admin_dashboard_customer_metrics() to authenticated;
