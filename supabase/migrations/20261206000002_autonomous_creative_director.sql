-- ===========================================================================
-- Kwyre — Autonomous Creative Director & Chapter Visuals Array
-- Ensures all visual columns exist cleanly for both projects and chapters.
-- Idempotent.
-- ===========================================================================

alter table public.ebook_projects
  add column if not exists cover_image_url text,
  add column if not exists cover_image_source text,
  add column if not exists cover_image_prompt text,
  add column if not exists visual_style text not null default 'editorial_photo',
  add column if not exists art_direction_json jsonb;

alter table public.ebook_chapters
  add column if not exists hero_image_url text,
  add column if not exists hero_image_source text,
  add column if not exists chapter_visuals_json jsonb not null default '[]'::jsonb;

comment on column public.ebook_projects.cover_image_prompt is
  'Art-directed prompt used by the Autonomous Creative Director to render the cover.';
comment on column public.ebook_chapters.hero_image_url is
  'Primary chapter hero image data URI compressed via sharp.';
comment on column public.ebook_chapters.hero_image_source is
  'Source provider for the primary chapter hero image (flux, pixabay, unsplash, pollinations, typographic).';
comment on column public.ebook_chapters.chapter_visuals_json is
  'Ordered JSON array of autonomous inline chapter visuals ({ id, afterHeadingIndex, source, kind, dataUrl, caption, attribution }).';
