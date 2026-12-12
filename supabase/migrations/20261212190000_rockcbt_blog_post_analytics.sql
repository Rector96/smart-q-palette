-- Privacy-conscious Learning Hub article view counts.
-- A browser session is counted once per published article per database day.
-- No account identity, email, IP address, or user-agent is stored.

create table if not exists public.blog_post_views (
  id bigint generated always as identity primary key,
  post_id uuid not null references public.blog_posts(id) on delete cascade,
  session_id uuid not null,
  viewed_on date not null default current_date,
  created_at timestamptz not null default now(),
  constraint blog_post_views_post_session_day_unique unique (post_id, session_id, viewed_on)
);

create index if not exists blog_post_views_post_day_idx
  on public.blog_post_views (post_id, viewed_on desc);

alter table public.blog_post_views enable row level security;

-- No direct table access from browser roles. Access is mediated by narrowly
-- scoped RPCs below; RLS remains enabled as defense in depth.
revoke all on table public.blog_post_views from anon, authenticated;
revoke all on sequence public.blog_post_views_id_seq from anon, authenticated;

create or replace function public.record_blog_post_view(
  p_post_id uuid,
  p_session_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_count integer;
begin
  if p_post_id is null or p_session_id is null then
    return false;
  end if;

  if not exists (
    select 1
    from public.blog_posts as p
    where p.id = p_post_id
      and p.status = 'published'
      and p.published_at is not null
      and p.published_at <= pg_catalog.now()
  ) then
    return false;
  end if;

  insert into public.blog_post_views (post_id, session_id, viewed_on)
  values (p_post_id, p_session_id, (pg_catalog.now() at time zone 'utc')::date)
  on conflict (post_id, session_id, viewed_on) do nothing;

  get diagnostics inserted_count = row_count;
  return inserted_count = 1;
end;
$$;

revoke all on function public.record_blog_post_view(uuid, uuid) from public;
revoke all on function public.record_blog_post_view(uuid, uuid) from anon, authenticated;
grant execute on function public.record_blog_post_view(uuid, uuid) to anon, authenticated;

create or replace function public.get_blog_post_view_counts()
returns table (
  post_id uuid,
  views_total bigint,
  views_7d bigint,
  views_30d bigint,
  last_viewed_at timestamptz
)
language plpgsql
security definer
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

revoke all on function public.get_blog_post_view_counts() from public;
revoke all on function public.get_blog_post_view_counts() from anon, authenticated;
grant execute on function public.get_blog_post_view_counts() to authenticated;
