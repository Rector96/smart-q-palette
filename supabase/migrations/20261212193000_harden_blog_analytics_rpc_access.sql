-- Keep article analytics RPCs invoker-scoped and enforce access with RLS.
-- This avoids broad SECURITY DEFINER privileges for browser-callable functions.

drop policy if exists blog_post_views_admin_read on public.blog_post_views;
create policy blog_post_views_admin_read
  on public.blog_post_views
  for select
  to authenticated
  using ((select public.is_current_user_admin()));

drop policy if exists blog_post_views_record_published on public.blog_post_views;
create policy blog_post_views_record_published
  on public.blog_post_views
  for insert
  to anon, authenticated
  with check (
    exists (
      select 1
      from public.blog_posts as p
      where p.id = post_id
        and p.status = 'published'
        and p.published_at is not null
        and p.published_at <= now()
    )
  );

grant insert on public.blog_post_views to anon, authenticated;
grant select on public.blog_post_views to authenticated;

create or replace function public.record_blog_post_view(
  p_post_id uuid,
  p_session_id uuid
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  inserted_count integer;
begin
  if p_post_id is null or p_session_id is null then
    return false;
  end if;

  insert into public.blog_post_views (post_id, session_id, viewed_on)
  values (p_post_id, p_session_id, (pg_catalog.now() at time zone 'utc')::date)
  on conflict (post_id, session_id, viewed_on) do nothing;

  get diagnostics inserted_count = row_count;
  return inserted_count = 1;
end;
$$;

create or replace function public.get_blog_post_view_counts()
returns table (
  post_id uuid,
  views_total bigint,
  views_7d bigint,
  views_30d bigint,
  last_viewed_at timestamptz
)
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrator access required'
      using errcode = '42501';
  end if;

  return query
  select
    v.post_id,
    pg_catalog.count(*)::bigint as views_total,
    pg_catalog.count(*) filter (
      where v.viewed_on >= (pg_catalog.now() at time zone 'utc')::date - 6
    )::bigint as views_7d,
    pg_catalog.count(*) filter (
      where v.viewed_on >= (pg_catalog.now() at time zone 'utc')::date - 29
    )::bigint as views_30d,
    pg_catalog.max(v.created_at) as last_viewed_at
  from public.blog_post_views as v
  group by v.post_id;
end;
$$;

revoke all on function public.record_blog_post_view(uuid, uuid) from public;
revoke all on function public.record_blog_post_view(uuid, uuid) from anon, authenticated;
grant execute on function public.record_blog_post_view(uuid, uuid) to anon, authenticated;

revoke all on function public.get_blog_post_view_counts() from public;
revoke all on function public.get_blog_post_view_counts() from anon, authenticated;
grant execute on function public.get_blog_post_view_counts() to authenticated;
