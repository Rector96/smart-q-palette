create or replace function public.admin_payment_totals()
returns table (net_revenue numeric, refunds numeric)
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
  select
    coalesce(sum(p.amount::numeric - coalesce(p.refunded_amount_kobo, 0)::numeric / 100), 0),
    coalesce(sum(coalesce(p.refunded_amount_kobo, 0)::numeric / 100), 0)
  from public.payments p
  where p.status in ('success', 'refunded');
end;
$$;
revoke all on function public.admin_payment_totals() from public, anon;
grant execute on function public.admin_payment_totals() to authenticated;

create or replace function public.admin_question_counts()
returns table (subject text, year integer, examination text, total bigint)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.has_role(auth.uid(), 'admin'::public.app_role) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  return query
  select q.subject::text, q.year::integer, q.examination::text, count(*)::bigint
  from public.questions q
  group by q.subject, q.year, q.examination
  order by q.subject, q.examination, q.year;
end;
$$;
revoke all on function public.admin_question_counts() from public, anon;
grant execute on function public.admin_question_counts() to authenticated;
