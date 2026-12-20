-- Add editable presentation settings for blog cover images.
alter table public.blog_posts
  add column if not exists cover_image_width integer not null default 100,
  add column if not exists cover_image_alignment text not null default 'center',
  add column if not exists cover_image_caption text;

alter table public.blog_posts
  drop constraint if exists blog_posts_cover_image_width_check,
  add constraint blog_posts_cover_image_width_check
    check (cover_image_width in (25, 50, 75, 100)),
  drop constraint if exists blog_posts_cover_image_alignment_check,
  add constraint blog_posts_cover_image_alignment_check
    check (cover_image_alignment in ('left', 'center', 'right'));
