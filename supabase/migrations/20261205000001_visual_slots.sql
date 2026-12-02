-- ===========================================================================
-- Visuals Studio — per-slot art direction for the cover and each chapter
-- Idempotent: safe to run after the magazine visuals migration.
-- ===========================================================================

alter table public.ebook_projects
  add column if not exists visual_style text not null default 'editorial_photo',
  add column if not exists cover_image_source text;

alter table public.ebook_chapters
  add column if not exists feature_image_style text,
  add column if not exists feature_image_prompt text,
  add column if not exists feature_image_source text;

comment on column public.ebook_projects.visual_style is
  'Default art direction for new visual slots: editorial_illustration, editorial_photo, or minimal_object.';
comment on column public.ebook_projects.cover_image_source is
  'Where the current cover art came from: flux, pexels, upload, or typographic.';
comment on column public.ebook_chapters.feature_image_style is
  'Art direction last used for this chapter slot, so Regenerate repeats the chosen look.';
comment on column public.ebook_chapters.feature_image_prompt is
  'Optional custom scene prompt for this chapter slot; blank means the chapter-tailored default.';
comment on column public.ebook_chapters.feature_image_source is
  'Where this chapter banner came from: flux, pexels, upload, or typographic.';
