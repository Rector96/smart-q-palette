-- ROCKCBT Learning Hub: core content, bookmarks, and media storage.
-- Interactive quiz and resource data are stored with each article as validated JSONB
-- to keep the first release simple and avoid unnecessary tables.

create table if not exists public.blog_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint blog_categories_name_not_blank check (length(trim(name)) > 0),
  constraint blog_categories_slug_format check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$')
);

insert into public.blog_categories (name, slug, description, display_order)
values
  ('JAMB Preparation', 'jamb-preparation', 'Practical guidance and practice strategies for JAMB candidates.', 1),
  ('WAEC & NECO', 'waec-neco', 'Preparation guides and subject support for WAEC and NECO candidates.', 2),
  ('Subject Masterclass', 'subject-masterclass', 'Clear explanations and focused lessons across examination subjects.', 3),
  ('Study Skills', 'study-skills', 'Study routines, revision methods, memory techniques and exam confidence.', 4),
  ('Admission & Student Guide', 'admission-student-guide', 'Helpful guidance for admission planning and student life.', 5),
  ('Free Learning Resources', 'free-learning-resources', 'Downloadable study aids, checklists and revision resources.', 6)
on conflict (slug) do update
set
  name = excluded.name,
  description = excluded.description,
  display_order = excluded.display_order;

create table if not exists public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.blog_categories(id) on delete set null,
  title text not null,
  slug text not null unique,
  excerpt text not null default '',
  content_markdown text not null default '',
  status text not null default 'draft'
    check (status in ('draft', 'published', 'archived')),
  featured boolean not null default false,
  author_name text not null default 'ROCKCBT Editorial Team',
  reviewer_name text,
  reviewed_at timestamptz,
  cover_image_path text,
  cover_image_alt text,
  seo_title text,
  seo_description text,
  canonical_url text,
  tags text[] not null default '{}',
  reading_time_minutes integer not null default 1
    check (reading_time_minutes between 1 and 240),
  interactive_quiz jsonb,
  resources jsonb not null default '[]'::jsonb
    check (jsonb_typeof(resources) = 'array'),
  published_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint blog_posts_title_not_blank check (length(trim(title)) > 0),
  constraint blog_posts_slug_format check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint blog_posts_author_not_blank check (length(trim(author_name)) > 0),
  constraint blog_posts_quiz_object check (
    interactive_quiz is null or jsonb_typeof(interactive_quiz) = 'object'
  ),
  constraint blog_posts_publish_date_required check (
    status <> 'published' or published_at is not null
  )
);

create index if not exists blog_posts_publication_idx
  on public.blog_posts (published_at desc)
  where status = 'published';

create index if not exists blog_posts_category_publication_idx
  on public.blog_posts (category_id, published_at desc)
  where status = 'published';

create index if not exists blog_posts_featured_idx
  on public.blog_posts (featured, published_at desc)
  where status = 'published';

-- Keep editorial timestamps accurate even when updates come from SQL or admin tools.
drop trigger if exists blog_categories_set_updated_at on public.blog_categories;
create trigger blog_categories_set_updated_at
  before update on public.blog_categories
  for each row execute function private.set_updated_at();

drop trigger if exists blog_posts_set_updated_at on public.blog_posts;
create trigger blog_posts_set_updated_at
  before update on public.blog_posts
  for each row execute function private.set_updated_at();

create table if not exists public.blog_bookmarks (
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid not null references public.blog_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create index if not exists blog_bookmarks_post_idx
  on public.blog_bookmarks (post_id);

alter table public.blog_categories enable row level security;
alter table public.blog_posts enable row level security;
alter table public.blog_bookmarks enable row level security;

revoke all on public.blog_categories from anon, authenticated;
revoke all on public.blog_posts from anon, authenticated;
revoke all on public.blog_bookmarks from anon, authenticated;

grant select on public.blog_categories to anon, authenticated;
grant select, insert, update, delete on public.blog_categories to authenticated;
grant select on public.blog_posts to anon, authenticated;
grant insert, update, delete on public.blog_posts to authenticated;
grant select, insert, delete on public.blog_bookmarks to authenticated;

drop policy if exists blog_categories_public_read_anon on public.blog_categories;
create policy blog_categories_public_read_anon
  on public.blog_categories for select
  to anon
  using (is_active);

drop policy if exists blog_categories_public_read_authenticated on public.blog_categories;
create policy blog_categories_public_read_authenticated
  on public.blog_categories for select
  to authenticated
  using (is_active or (select public.is_current_user_admin()));

drop policy if exists blog_categories_admin_manage on public.blog_categories;
create policy blog_categories_admin_manage
  on public.blog_categories for all
  to authenticated
  using ((select public.is_current_user_admin()))
  with check ((select public.is_current_user_admin()));

drop policy if exists blog_posts_public_read_anon on public.blog_posts;
create policy blog_posts_public_read_anon
  on public.blog_posts for select
  to anon
  using (status = 'published' and published_at <= now());

drop policy if exists blog_posts_public_read_authenticated on public.blog_posts;
create policy blog_posts_public_read_authenticated
  on public.blog_posts for select
  to authenticated
  using (
    (status = 'published' and published_at <= now())
    or (select public.is_current_user_admin())
  );

drop policy if exists blog_posts_admin_insert on public.blog_posts;
create policy blog_posts_admin_insert
  on public.blog_posts for insert
  to authenticated
  with check ((select public.is_current_user_admin()));

drop policy if exists blog_posts_admin_update on public.blog_posts;
create policy blog_posts_admin_update
  on public.blog_posts for update
  to authenticated
  using ((select public.is_current_user_admin()))
  with check ((select public.is_current_user_admin()));

drop policy if exists blog_posts_admin_delete on public.blog_posts;
create policy blog_posts_admin_delete
  on public.blog_posts for delete
  to authenticated
  using ((select public.is_current_user_admin()));

drop policy if exists blog_bookmarks_read_own on public.blog_bookmarks;
create policy blog_bookmarks_read_own
  on public.blog_bookmarks for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists blog_bookmarks_insert_own on public.blog_bookmarks;
create policy blog_bookmarks_insert_own
  on public.blog_bookmarks for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.blog_posts p
      where p.id = post_id
        and p.status = 'published'
        and p.published_at <= now()
    )
  );

drop policy if exists blog_bookmarks_delete_own on public.blog_bookmarks;
create policy blog_bookmarks_delete_own
  on public.blog_bookmarks for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- Public article images. Upload and management remain administrator-only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'blog-images',
  'blog-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists blog_images_admin_read on storage.objects;
create policy blog_images_admin_read
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'blog-images'
    and (storage.foldername(name))[1] = 'posts'
    and (select public.is_current_user_admin())
  );

drop policy if exists blog_images_admin_upload on storage.objects;
create policy blog_images_admin_upload
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'blog-images'
    and (storage.foldername(name))[1] = 'posts'
    and (select public.is_current_user_admin())
  );

drop policy if exists blog_images_admin_update on storage.objects;
create policy blog_images_admin_update
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'blog-images'
    and (storage.foldername(name))[1] = 'posts'
    and (select public.is_current_user_admin())
  )
  with check (
    bucket_id = 'blog-images'
    and (storage.foldername(name))[1] = 'posts'
    and (select public.is_current_user_admin())
  );

drop policy if exists blog_images_admin_delete on storage.objects;
create policy blog_images_admin_delete
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'blog-images'
    and (storage.foldername(name))[1] = 'posts'
    and (select public.is_current_user_admin())
  );
